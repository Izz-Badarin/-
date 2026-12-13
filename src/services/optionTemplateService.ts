import {
  CompanyPricingSettings,
  EnergySettings,
  Product,
  QuotationComparisonOffer,
  SavedOptionTemplateRecord,
} from '../types';
import { auth } from '../firebase';
import {
  deleteErpDoc,
  ERP_COLLECTIONS,
  subscribeErpCollection,
  upsertErpDoc,
} from './firestoreErp';
import {
  cloneSolarOffer,
  DEFAULT_KWH_TARIFF_ILS,
  normalizeOfferBatteries,
  normalizeOfferInverters,
  normalizeOfferPanels,
  recalculateSolarOption,
  resolveLiveProductSellingPrice,
  resolveProductByIdOrName,
} from './quotationWorkflow';
import { syncOfferNames } from './systemNamingEngine';
import { validateSolarOfferConfiguration } from './compatibilityValidator';

const OPTION_TEMPLATES_LOCAL_KEY = 'rawafid_option_templates_v1';

export function loadLocalOptionTemplates(): SavedOptionTemplateRecord[] {
  try {
    const raw = window.localStorage.getItem(OPTION_TEMPLATES_LOCAL_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function persistLocalOptionTemplates(list: SavedOptionTemplateRecord[]): void {
  try {
    window.localStorage.setItem(OPTION_TEMPLATES_LOCAL_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export function subscribeOptionTemplates(
  onUpdate: (templates: SavedOptionTemplateRecord[]) => void
): () => void {
  const localInitial = loadLocalOptionTemplates();
  if (localInitial.length > 0) {
    onUpdate(localInitial);
  }
  return subscribeErpCollection<SavedOptionTemplateRecord>(
    ERP_COLLECTIONS.optionTemplates,
    (items) => {
      const sorted = [...items].sort((a, b) =>
        (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '')
      );
      persistLocalOptionTemplates(sorted);
      onUpdate(sorted);
    },
    () => {
      onUpdate(loadLocalOptionTemplates());
    }
  );
}

export async function saveOptionTemplate(
  params: {
    name: string;
    description?: string;
    offer: QuotationComparisonOffer;
    tags?: string[];
    createdBy?: string;
  }
): Promise<SavedOptionTemplateRecord> {
  const nowIso = new Date().toISOString();
  const id = `opt-tpl-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const snapshot = cloneSolarOffer(params.offer, {
    id: `tpl-snap-${Date.now()}`,
    isRecommended: false,
  });

  const record: SavedOptionTemplateRecord = {
    id,
    name: params.name.trim() || snapshot.commercialName || snapshot.title,
    nameEn: snapshot.technicalNameEn,
    description: params.description?.trim() || snapshot.technicalName,
    systemType: snapshot.systemType,
    phaseType: snapshot.phaseType,
    capacityKw: snapshot.capacityKw,
    offerSnapshot: snapshot,
    tags: params.tags || [snapshot.systemType, snapshot.phaseType, `${snapshot.capacityKw}kWp`],
    createdBy: params.createdBy,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const existing = loadLocalOptionTemplates();
  persistLocalOptionTemplates([record, ...existing]);

  if (typeof window !== 'undefined' && auth.currentUser) {
    try {
      await upsertErpDoc(
        ERP_COLLECTIONS.optionTemplates,
        id,
        record as unknown as Record<string, unknown>,
        params.createdBy
      );
    } catch {
      // Local fallback already persisted
    }
  }

  return record;
}

export async function deleteOptionTemplate(templateId: string): Promise<void> {
  const next = loadLocalOptionTemplates().filter((t) => t.id !== templateId);
  persistLocalOptionTemplates(next);
  if (typeof window !== 'undefined' && auth.currentUser) {
    try {
      await deleteErpDoc(ERP_COLLECTIONS.optionTemplates, templateId);
    } catch {
      // Local fallback already updated
    }
  }
}

export interface InstantiatedOptionTemplateResult {
  offer: QuotationComparisonOffer;
  missingProducts: string[];
  inactiveProducts: string[];
}

export function instantiateOptionFromTemplate(
  template: SavedOptionTemplateRecord,
  products: Product[],
  options: {
    indexNum?: number;
    refreshProductPricesFromInventory?: boolean;
    pricingConfig?: CompanyPricingSettings;
    energySettings?: EnergySettings;
    reservedByProductId?: Record<string, number>;
    kwhTariffIls?: number;
    taxMode?: 'exclusive' | 'inclusive' | 'none';
    vatRatePercent?: number;
    lang?: 'ar' | 'en';
  } = {}
): InstantiatedOptionTemplateResult {
  const {
    indexNum = 1,
    refreshProductPricesFromInventory = true,
    pricingConfig,
    energySettings,
    reservedByProductId = {},
    kwhTariffIls = DEFAULT_KWH_TARIFF_ILS,
    taxMode = 'none',
    vatRatePercent = 16,
    lang = 'ar',
  } = options;

  const missingProducts: string[] = [];
  const inactiveProducts: string[] = [];

  const cloned = cloneSolarOffer(template.offerSnapshot, {
    id: `cmp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    label: `الخيار ${indexNum}`,
    isRecommended: indexNum === 1,
  });

  const inspectProd = (pid: string | undefined, fallbackLabel: string): Product | undefined => {
    if (!pid) return undefined;
    const found = resolveProductByIdOrName(products, pid);
    if (!found) {
      missingProducts.push(fallbackLabel);
      return undefined;
    }
    if (found.active === false) {
      inactiveProducts.push(found.name);
    }
    return found;
  };

  const panels = normalizeOfferPanels(cloned).map((p) => {
    const prod = inspectProd(p.productId, `${p.brand || ''} ${p.model || 'لوح شمسي'}`.trim());
    if (refreshProductPricesFromInventory && prod) {
      return {
        ...p,
        unitPriceIls: resolveLiveProductSellingPrice(products, prod.id, p.unitPriceIls),
      };
    }
    return p;
  });

  const inverters = normalizeOfferInverters(cloned).map((inv) => {
    const prod = inspectProd(inv.productId, `${inv.brand || ''} ${inv.model}`.trim());
    if (refreshProductPricesFromInventory && prod) {
      return {
        ...inv,
        unitPriceIls: resolveLiveProductSellingPrice(products, prod.id, inv.unitPriceIls),
      };
    }
    return inv;
  });

  const batMeta = normalizeOfferBatteries(cloned);
  const batteries = batMeta.entries.map((b) => {
    const prod = inspectProd(b.productId, `${b.brand || ''} ${b.model}`.trim());
    if (refreshProductPricesFromInventory && prod) {
      return {
        ...b,
        unitPriceIls: resolveLiveProductSellingPrice(products, prod.id, b.unitPriceIls),
      };
    }
    return b;
  });

  const customExtraItems = (cloned.customExtraItems || []).map((it) => {
    const prod = inspectProd(it.productId, it.name);
    if (refreshProductPricesFromInventory && prod) {
      return {
        ...it,
        unitPriceIls: resolveLiveProductSellingPrice(products, prod.id, it.unitPriceIls),
      };
    }
    return it;
  });

  const withRefreshedEquipment: QuotationComparisonOffer = {
    ...cloned,
    panels,
    panelUnitPriceIls: panels[0]?.unitPriceIls ?? cloned.panelUnitPriceIls,
    inverters,
    inverterUnitPriceIls: inverters[0]?.unitPriceIls ?? cloned.inverterUnitPriceIls,
    batteries,
    batteryUnitPriceIls: batteries[0]?.unitPriceIls ?? cloned.batteryUnitPriceIls,
    customExtraItems,
  };

  const recalculated = recalculateSolarOption(withRefreshedEquipment, products, {
    editedField: 'components',
    kwhTariffIls,
    taxMode,
    vatRatePercent,
    minAllowedMarginPercent: pricingConfig?.minAllowedMarginPercent,
  });

  const named = syncOfferNames(recalculated, lang);
  named.validationReport = validateSolarOfferConfiguration(
    named,
    products,
    energySettings,
    reservedByProductId
  );

  return {
    offer: named,
    missingProducts: Array.from(new Set(missingProducts)),
    inactiveProducts: Array.from(new Set(inactiveProducts)),
  };
}
