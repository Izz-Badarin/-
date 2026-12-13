import {
  ContractEquipmentItem,
  ContractState,
  InventoryReservationRecord,
  Product,
  Project,
  SavedContract,
} from '../types';

export type StockAvailabilityTier = 'available' | 'low_stock' | 'critical' | 'out_of_stock';

export interface ProductAvailabilityInfo {
  stockQty: number;
  reservedQty: number;
  availableQty: number;
  tier: StockAvailabilityTier;
  badgeText: string;
  badgeClass: string;
}

export function matchCatalogItemToProduct(
  eq: ContractEquipmentItem | undefined,
  products: Product[]
): Product | undefined {
  if (!eq) return undefined;
  if (eq.linkedProductId) {
    const byId = products.find((p) => p.id === eq.linkedProductId);
    if (byId) return byId;
  }
  const byDirectId = products.find((p) => p.id === eq.id);
  if (byDirectId) return byDirectId;

  const eqName = eq.name.trim().toLowerCase();
  return products.find((p) => {
    const pName = p.name.trim().toLowerCase();
    const full = `${p.brand || ''} ${p.model || ''}`.trim().toLowerCase();
    return pName === eqName || (full.length > 3 && eqName.includes(full));
  });
}

export function buildContractReservationsForState(
  contractId: string,
  state: Pick<ContractState, 'selectedItems' | 'selectedWarehouseProducts'> & { contractNumber?: string },
  products: Product[],
  catalog: ContractEquipmentItem[],
  status: InventoryReservationRecord['status'] = 'reserved'
): InventoryReservationRecord[] {
  const qtyByProduct = new Map<string, number>();

  for (const line of state.selectedWarehouseProducts || []) {
    if (!line.productId || line.qty <= 0) continue;
    if (line.productId.startsWith('bos-') || line.productId.startsWith('cmp-extra-')) continue;
    qtyByProduct.set(
      line.productId,
      (qtyByProduct.get(line.productId) || 0) + Math.max(0, Number(line.qty) || 0)
    );
  }

  for (const item of state.selectedItems || []) {
    if (item.qty <= 0) continue;
    const eq = catalog.find((c) => c.id === item.eqId);
    const linked =
      matchCatalogItemToProduct(eq, products) || products.find((p) => p.id === item.eqId);
    if (!linked) continue;
    qtyByProduct.set(
      linked.id,
      (qtyByProduct.get(linked.id) || 0) + Math.max(0, Number(item.qty) || 0)
    );
  }

  const nowIso = new Date().toISOString();
  const records: InventoryReservationRecord[] = [];
  qtyByProduct.forEach((quantity, productId) => {
    if (quantity > 0) {
      records.push({
        id: `res-${contractId}-${productId}`,
        productId,
        contractId,
        ...(state.contractNumber ? { contractNumber: state.contractNumber } : {}),
        quantity,
        status,
        createdAt: nowIso,
        updatedAt: nowIso,
      });
    }
  });
  return records;
}

export function computeReservedQtyByProductId(
  savedContracts: SavedContract[] = [],
  projects: Project[] = [],
  catalog: ContractEquipmentItem[] = [],
  products: Product[] = [],
  excludeContractId?: string
): Record<string, number> {
  const reserved: Record<string, number> = {};

  const deductedContractIds = new Set<string>();
  for (const proj of projects) {
    if (proj.stockDeducted && proj.contractId && proj.status !== 'canceled') {
      deductedContractIds.add(proj.contractId);
    }
  }

  for (const sc of savedContracts) {
    if (!sc?.state) continue;
    if (excludeContractId && sc.id === excludeContractId) continue;

    const lifecycle = sc.state.contractStatus || 'active';
    if (lifecycle !== 'active') continue;
    if (sc.state.executionStage === 'completed') continue;
    if (deductedContractIds.has(sc.id)) continue;

    const explicitReservations = sc.state.inventoryReservations;
    if (Array.isArray(explicitReservations) && explicitReservations.length > 0) {
      for (const rec of explicitReservations) {
        if (rec.status !== 'reserved') continue;
        const q = Math.max(0, Number(rec.quantity) || 0);
        if (q > 0 && rec.productId) {
          reserved[rec.productId] = (reserved[rec.productId] || 0) + q;
        }
      }
      continue;
    }

    const derived = buildContractReservationsForState(
      sc.id,
      sc.state,
      products,
      catalog,
      'reserved'
    );
    for (const rec of derived) {
      reserved[rec.productId] = (reserved[rec.productId] || 0) + rec.quantity;
    }
  }

  return reserved;
}

export function getProductAvailability(
  product: Pick<Product, 'id' | 'stockQty'>,
  reservedByProductId: Record<string, number> = {}
): ProductAvailabilityInfo {
  const stockQty = Math.max(0, Number(product.stockQty) || 0);
  const reservedQty = Math.max(0, Number(reservedByProductId[product.id]) || 0);
  const availableQty = Math.max(0, stockQty - reservedQty);

  if (availableQty === 0) {
    return {
      stockQty,
      reservedQty,
      availableQty,
      tier: 'out_of_stock',
      badgeText: 'نفذ من المخزون',
      badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
    };
  }
  if (availableQty <= 4) {
    return {
      stockQty,
      reservedQty,
      availableQty,
      tier: 'critical',
      badgeText: 'كمية محدودة',
      badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
    };
  }
  if (availableQty <= 20) {
    return {
      stockQty,
      reservedQty,
      availableQty,
      tier: 'low_stock',
      badgeText: 'كمية منخفضة',
      badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    };
  }
  return {
    stockQty,
    reservedQty,
    availableQty,
    tier: 'available',
    badgeText: 'متوفر',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  };
}

export function updateContractReservationStatus(
  contracts: SavedContract[],
  contractId: string,
  nextStatus: InventoryReservationRecord['status'],
  extraStatePatch?: Partial<ContractState>
): SavedContract[] {
  const nowIso = new Date().toISOString();
  return contracts.map((sc) => {
    if (sc.id !== contractId) return sc;
    const existingRes = sc.state.inventoryReservations || [];
    const nextRes = existingRes.map((r) => ({ ...r, status: nextStatus, updatedAt: nowIso }));
    return {
      ...sc,
      updatedAt: nowIso,
      state: {
        ...sc.state,
        ...extraStatePatch,
        inventoryReservations: nextRes,
      },
    };
  });
}
