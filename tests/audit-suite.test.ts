import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import {
  BUILTIN_QUOTATION_BUNDLES,
  READY_CAPACITY_PRESETS,
  buildContractDraftFromQuotation,
  canConvertQuotationToContract,
  cloneSolarOffer,
  computeGroupFinancials,
  computeItemLineFinancials,
  computeQuotationTotals,
  convertIlsCurrencyAmount,
  createOfferFromPreset,
  generateUniqueQuotationNumber,
  getEffectiveQuotationStatus,
  instantiateQuotationBundle,
  isQuotationLockedForDirectEdit,
  normalizeOfferBatteries,
  recalculateSolarOption,
  resolveQuotationFinancials,
  summarizeQuotationSystem,
  sumQuotationExtraCharges,
} from '../src/services/quotationWorkflow.js';
import { initialProducts } from '../src/mockData.js';
import {
  computeReservedQtyByProductId,
  getProductAvailability,
} from '../src/services/inventoryReservation.js';
import {
  buildContractPaymentSchedule,
  generateUniqueContractNumber,
  recalculateContractMilestonesAndSummary,
} from '../src/utils/contractCalculator.js';
import { parseAndValidateExcelBuffer } from '../src/utils/excelProductImport.js';
import { extractBearerToken, verifyFirebaseRequestActor } from '../server/firebaseAuthGuard.js';
import type { Product, SavedContract, SavedQuotation, Supplier } from '../src/types.js';

test('computeItemLineFinancials handles percent, fixed discount, and negative clamping', () => {
  const pctItem = computeItemLineFinancials({
    productId: 'p1',
    name: 'Jinko 620W',
    qty: 10,
    price: 400,
    discountPercent: 10,
  });
  assert.equal(pctItem.grossTotal, 4000);
  assert.equal(pctItem.discountAmount, 400);
  assert.equal(pctItem.netTotal, 3600);

  const fixedClamp = computeItemLineFinancials({
    productId: 'p2',
    name: 'Cable',
    qty: -5,
    price: -100,
    discountAmount: 500,
  });
  assert.equal(fixedClamp.qty, 0);
  assert.equal(fixedClamp.unitPrice, 0);
  assert.equal(fixedClamp.netTotal, 0);
});

test('computeQuotationTotals & resolveQuotationFinancials support extraCharges and VAT modes accurately', () => {
  const items = [
    { productId: 'p1', name: 'Panel', qty: 10, price: 500, discountPercent: 10 }, // net 4500
    { productId: 'p2', name: 'Inverter', qty: 1, price: 3500 }, // net 3500
  ];
  const excl = computeQuotationTotals(items, 500, 'exclusive', 16, 1000);
  assert.equal(excl.itemsGrossTotal, 8500);
  assert.equal(excl.itemsDiscountTotal, 500);
  assert.equal(excl.itemsSellTotal, 8000);
  assert.equal(excl.extraChargesTotal, 1000);
  assert.equal(excl.rawSubTotal, 9000);
  assert.equal(excl.netAfterDiscount, 8500);
  assert.equal(excl.taxAmount, 1360);
  assert.equal(excl.totalAmount, 9860);

  const incl = computeQuotationTotals(items, 500, 'inclusive', 16, 1000);
  assert.equal(incl.totalAmount, 8500);
  assert.equal(incl.subTotal, 7327.59);
  assert.equal(incl.taxAmount, 1172.41);

  const noTax = resolveQuotationFinancials(
    {
      items,
      discount: 500,
      taxMode: 'none',
      extraCharges: { installation: 600, transport: 200, labor: 200, other: 0 },
    },
    16
  );
  assert.equal(noTax.extraChargesTotal, 1000);
  assert.equal(noTax.taxAmount, 0);
  assert.equal(noTax.finalTotal, 8500);
});

test('convertIlsCurrencyAmount converts ILS to USD and JOD cleanly', () => {
  assert.equal(convertIlsCurrencyAmount(3650, 'USD', 3.65, 5.15), 1000);
  assert.equal(convertIlsCurrencyAmount(5150, 'JOD', 3.65, 5.15), 1000);
  assert.equal(convertIlsCurrencyAmount(3650, 'ILS'), 3650);
});

test('quotation & contract numbers are strictly unique even with gaps or duplicates', () => {
  const qtNum = generateUniqueQuotationNumber(
    [
      { quotationNumber: 'RW-QT-2026-1001' },
      { quotationNumber: 'RW-QT-2026-1005' },
      { quotationNumber: 'RW-QT-2025-1005' },
    ],
    2026
  );
  assert.equal(qtNum, 'RW-QT-2026-1006');

  const ctNum = generateUniqueContractNumber(
    [
      { state: { contractNumber: 'RW-2026-1001' } as SavedContract['state'] },
      { state: { contractNumber: 'RW-2026-1012' } as SavedContract['state'] },
    ],
    2026
  );
  assert.equal(ctNum, 'RW-2026-1013');
});

test('quotation locking, expiry detection, and duplicate contract conversion guard work properly', () => {
  assert.equal(isQuotationLockedForDirectEdit('approved'), true);
  assert.equal(isQuotationLockedForDirectEdit('accepted'), true);
  assert.equal(isQuotationLockedForDirectEdit('converted'), true);
  assert.equal(isQuotationLockedForDirectEdit('draft'), false);

  const expiredQuote: SavedQuotation = {
    id: 'q-exp',
    quotationNumber: 'RW-QT-2026-1002',
    date: '2026-01-01',
    validityDays: 10,
    clientName: 'عميل تجريبي',
    clientPhone: '0599123456',
    clientAddress: 'الخليل',
    projectName: 'نظام شمسي تجريبي',
    taxMode: 'inclusive',
    discount: 0,
    notes: '',
    status: 'sent',
    items: [{ productId: 'p1', name: 'Panel', qty: 2, price: 500 }],
    updatedAt: '2026-01-01T10:00:00Z',
  };
  assert.equal(getEffectiveQuotationStatus(expiredQuote, '2026-02-01'), 'expired');
  assert.equal(canConvertQuotationToContract(expiredQuote, [], '2026-02-01').allowed, false);

  const approvedQuote: SavedQuotation = {
    ...expiredQuote,
    id: 'q-ok',
    date: '2026-05-01',
    validityDays: 30,
    status: 'approved',
  };
  assert.equal(canConvertQuotationToContract(approvedQuote, [], '2026-05-10').allowed, true);

  const linkedContract = {
    id: 'c-1',
    savedAt: '2026-05-10T10:00:00Z',
    updatedAt: '2026-05-10T10:00:00Z',
    state: { quotationId: 'q-ok', contractNumber: 'RW-2026-1001' },
  } as unknown as SavedContract;
  const dupGuard = canConvertQuotationToContract(approvedQuote, [linkedContract], '2026-05-10');
  assert.equal(dupGuard.allowed, false);
});

test('buildContractPaymentSchedule & recalculateContractMilestonesAndSummary track presets, payments, and overdue status', () => {
  const milestones = buildContractPaymentSchedule({
    contractTotal: 10000,
    preset: '40_40_20',
    baseDateIso: '2026-01-01',
  });
  assert.equal(milestones.length, 3);
  assert.equal(milestones[0].amount, 4000);
  assert.equal(milestones[1].amount, 4000);
  assert.equal(milestones[2].amount, 2000);

  const summary = recalculateContractMilestonesAndSummary(
    {
      contractTotal: 10000,
      paymentMilestones: milestones,
      paymentHistory: [
        {
          id: 'pay-1',
          date: '2026-01-01',
          amount: 4000,
          method: 'cash',
          milestoneId: milestones[0].id,
        },
        {
          id: 'pay-2',
          date: '2026-01-10',
          amount: 1000,
          method: 'bank_transfer',
          milestoneId: milestones[1].id,
        },
      ],
    },
    '2026-03-01'
  );
  assert.equal(summary.paidAmount, 5000);
  assert.equal(summary.remainingBalance, 5000);
  assert.equal(summary.milestones[0].status, 'paid');
  assert.equal(summary.milestones[1].status, 'overdue');
  assert.equal(summary.milestones[2].status, 'overdue');
  assert.equal(summary.overdueCount, 2);
  assert.equal(summary.overdueAmount, 5000);
});

test('parseAndValidateExcelBuffer rejects duplicate SKU within file, negative prices, and flags existing SKU matches', () => {
  const suppliers: Supplier[] = [
    {
      id: 's1',
      name: 'مورد الطاقة',
      contactPerson: 'مسؤول المبيعات',
      phone: '0599000000',
      email: 'sup@example.com',
      balance: 0,
      country: 'فلسطين',
    },
  ];
  const existingProducts: Product[] = [
    {
      id: 'prod-1',
      sku: 'INV-EXIST-1',
      name: 'Existing Inverter',
      category: 'inverters',
      brand: 'Deye',
      model: 'M1',
      specs: '',
      costPrice: 5000,
      sellingPrice: 6000,
      stockQty: 5,
      minLimit: 1,
      unit: 'جهاز',
      serialNumbers: [],
      supplierName: 'مورد الطاقة',
      supplierPrice: 5000,
    },
  ];
  const rows = [
    {
      sku: 'INV-EXIST-1',
      supplier_name: 'مورد الطاقة',
      category: 'inverter',
      brand: 'Deye',
      product_name: 'Existing SKU Update',
      model: 'M1',
      purchase_price: 5500,
      quantity: 3,
    },
    {
      sku: 'BAT-NEG-1',
      supplier_name: 'مورد الطاقة',
      category: 'battery',
      brand: 'Deye',
      product_name: 'Negative Price',
      model: 'B1',
      purchase_price: -100,
      quantity: 2,
    },
    {
      sku: 'PAN-NEW-1',
      supplier_name: 'مورد الطاقة',
      category: 'solar_panel',
      brand: 'Jinko',
      product_name: 'Jinko 620W',
      model: 'JK620',
      purchase_price: 350,
      selling_price: 420,
      quantity: 10,
    },
    {
      sku: 'PAN-NEW-1',
      supplier_name: 'مورد الطاقة',
      category: 'solar_panel',
      brand: 'Jinko',
      product_name: 'Jinko 620W Dup',
      model: 'JK620-DUP',
      purchase_price: 350,
      selling_price: 420,
      quantity: 5,
    },
  ];
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Products');
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

  const preview = parseAndValidateExcelBuffer(buf, 'import.xlsx', existingProducts, suppliers);
  assert.equal(preview.validCount, 1);
  assert.equal(preview.warningCount, 1);
  assert.equal(preview.errorCount, 2);
  assert.equal(preview.rows[0].status, 'warning');
  assert.equal(preview.rows[0].isDuplicate, true);
  assert.equal(preview.rows[1].status, 'error');
  assert.equal(preview.rows[2].status, 'valid');
  assert.equal(preview.rows[3].status, 'error');
});

test('firebaseAuthGuard rejects missing Bearer tokens and ignores spoofed custom headers', async () => {
  assert.equal(extractBearerToken({}), null);
  assert.equal(extractBearerToken({ authorization: 'Basic abc' }), null);

  const spoofed = await verifyFirebaseRequestActor({
    headers: {
      'x-firebase-uid': 'fake-admin',
      'x-user-email': 'eng.izzbadarin@gmail.com',
      'x-user-role': 'super_admin',
    },
  });
  assert.equal(spoofed.authenticated, false);
});

test('computeGroupFinancials & computeQuotationTotals aggregate per-group discounts accurately', () => {
  const groups = [
    { id: 'grp-1', title: 'Solar Panels', order: 0, discountPercent: 10 },
    { id: 'grp-2', title: 'Inverter & Storage', order: 1, discountAmount: 500 },
  ];
  const items = [
    { productId: 'p1', name: 'Panel 620W', qty: 10, price: 400, groupId: 'grp-1' }, // 4000 -> -400
    { productId: 'p2', name: 'Inverter 10kW', qty: 1, price: 5000, groupId: 'grp-2' }, // 5000 -> -500
  ];

  const grouped = computeGroupFinancials(items, groups);
  assert.equal(grouped.rawSubTotal, 9000);
  assert.equal(grouped.groupsDiscountTotal, 900);
  assert.equal(grouped.netSubTotalAfterGroupDiscounts, 8100);
  assert.equal(grouped.byGroupId['grp-1'].netTotal, 3600);
  assert.equal(grouped.byGroupId['grp-2'].netTotal, 4500);

  const totals = computeQuotationTotals(items, 100, 'inclusive', 16, 400, groups);
  assert.equal(totals.groupsDiscountTotal, 900);
  assert.equal(totals.rawSubTotal, 8500);
  assert.equal(totals.totalAmount, 8400);
});

test('buildContractDraftFromQuotation preserves currency, discounts, extraCharges, and commercial terms', () => {
  const quote: SavedQuotation = {
    id: 'q-draft-1',
    quotationNumber: 'RW-QT-2026-2001',
    date: '2026-05-01',
    validityDays: 30,
    clientId: 'cli-1',
    clientName: 'شركة النخيل',
    clientPhone: '0599112233',
    clientAddress: 'رام الله',
    projectName: 'محطة 20kW',
    taxMode: 'exclusive',
    currency: 'USD',
    exchangeRate: 3.65,
    discount: 500,
    extraCharges: { installation: 1200, transport: 300, labor: 0, other: 0 },
    paymentTerms: '50% مقدمة + 50% عند التشغيل',
    deliveryTerms: 'التسليم خلال 7 أيام عمل',
    warrantyTerms: 'كفالة 10 سنوات على الألواح و5 سنوات على العاكس',
    notes: 'يشمل الفحص الميداني',
    status: 'accepted',
    currentVersion: 1,
    items: [
      { productId: 'p-1', name: 'Inverter', qty: 1, price: 8000, sku: 'INV-20K', unit: 'قطعة' },
    ],
    updatedAt: '2026-05-01T10:00:00Z',
  };

  const draft = buildContractDraftFromQuotation(quote, 16);
  assert.equal(draft.quotationId, 'q-draft-1');
  assert.equal(draft.currency, 'USD');
  assert.equal(draft.discount, 500);
  assert.equal(draft.taxMode, 'exclusive');
  assert.equal(draft.paymentTerms, '50% مقدمة + 50% عند التشغيل');
  assert.equal(draft.deliveryTerms, 'التسليم خلال 7 أيام عمل');
  assert.equal(draft.warrantyTerms, 'كفالة 10 سنوات على الألواح و5 سنوات على العاكس');
  assert.deepEqual(draft.extraCharges, { installation: 1200, transport: 300, labor: 0, other: 0 });
  // (8000 + 1500 - 500) * 1.16 = 9000 * 1.16 = 10440
  assert.equal(draft.totalAmountIls, 10440);
  assert.equal(draft.items.length, 1);
  assert.equal(draft.items[0].sku, 'INV-20K');
});

test('computeReservedQtyByProductId & getProductAvailability compute physical minus active reservations', () => {
  const products: Product[] = [
    {
      id: 'prod-pan',
      sku: 'PAN-620',
      name: 'Jinko 620W',
      category: 'panels',
      brand: 'Jinko',
      model: '620W',
      specs: '',
      costPrice: 300,
      sellingPrice: 400,
      stockQty: 30,
      minLimit: 5,
      unit: 'لوح',
      serialNumbers: [],
      supplierName: 'مورد',
      supplierPrice: 300,
    },
  ];
  const contracts = [
    {
      id: 'c-active',
      updatedAt: '2026-05-01T10:00:00Z',
      state: {
        contractStatus: 'active',
        executionStage: 'installing',
        selectedItems: [],
        selectedWarehouseProducts: [
          { productId: 'prod-pan', name: 'Jinko 620W', unit: 'لوح', qty: 18, unitCostPrice: 300, unitSellingPrice: 400 },
        ],
      },
    },
    {
      id: 'c-canceled',
      updatedAt: '2026-05-01T10:00:00Z',
      state: {
        contractStatus: 'canceled',
        selectedItems: [],
        selectedWarehouseProducts: [
          { productId: 'prod-pan', name: 'Jinko 620W', unit: 'لوح', qty: 10, unitCostPrice: 300, unitSellingPrice: 400 },
        ],
      },
    },
    {
      id: 'c-completed',
      updatedAt: '2026-05-01T10:00:00Z',
      state: {
        contractStatus: 'active',
        executionStage: 'completed',
        selectedItems: [],
        selectedWarehouseProducts: [
          { productId: 'prod-pan', name: 'Jinko 620W', unit: 'لوح', qty: 5, unitCostPrice: 300, unitSellingPrice: 400 },
        ],
      },
    },
  ] as unknown as SavedContract[];

  const reserved = computeReservedQtyByProductId(contracts, [], [], products);
  assert.equal(reserved['prod-pan'], 18);

  const avail = getProductAvailability(products[0], reserved);
  assert.equal(avail.stockQty, 30);
  assert.equal(avail.reservedQty, 18);
  assert.equal(avail.availableQty, 12);
  assert.equal(avail.tier, 'low_stock');

  // Excluding active contract returns full stock available
  const reservedExcluded = computeReservedQtyByProductId(contracts, [], [], products, 'c-active');
  const fullAvail = getProductAvailability(products[0], reservedExcluded);
  assert.equal(fullAvail.availableQty, 30);
  assert.equal(fullAvail.tier, 'available');
});

test('BUILTIN_QUOTATION_BUNDLES cover diverse solar categories and reference real catalog products', () => {
  const catalogById = new Map(initialProducts.map((p) => [p.id, p]));
  const categories = new Set(BUILTIN_QUOTATION_BUNDLES.map((b) => b.category));

  assert.ok(BUILTIN_QUOTATION_BUNDLES.length >= 12);
  for (const requiredCat of ['off-grid', 'residential', 'hybrid', 'commercial', 'industrial', 'agricultural', 'protection'] as const) {
    assert.ok(categories.has(requiredCat), `Missing template category: ${requiredCat}`);
  }

  for (const bundle of BUILTIN_QUOTATION_BUNDLES) {
    assert.ok(bundle.groups.length >= 2, `${bundle.id} should have at least 2 groups`);
    assert.ok(bundle.items.length >= 5, `${bundle.id} should have at least 5 items`);
    const groupIds = new Set(bundle.groups.map((g) => g.id));

    for (const item of bundle.items) {
      assert.equal(item.isCustom, false, `${bundle.id} item ${item.productId} must link to catalog`);
      const catalogProd = catalogById.get(item.productId);
      assert.ok(catalogProd, `Catalog product not found: ${item.productId}`);
      assert.ok(item.qty > 0);
      assert.ok(item.price > 0);
      assert.equal(item.sku, catalogProd.sku);
      assert.ok(item.groupId && groupIds.has(item.groupId), `Invalid groupId on ${item.productId}`);
    }

    const extras = sumQuotationExtraCharges(bundle.extraCharges);
    const totals = computeQuotationTotals(
      bundle.items,
      bundle.discount || 0,
      bundle.taxMode || 'inclusive',
      16,
      extras,
      bundle.groups
    );
    assert.ok(totals.totalAmount > extras, `${bundle.id} totalAmount should exceed extras`);
  }
});

test('instantiateQuotationBundle remaps groupIds and syncs live catalog prices and stock status', () => {
  const bundle = BUILTIN_QUOTATION_BUNDLES.find((b) => b.id === 'bundle-home-5kw-sef5');
  assert.ok(bundle);

  const liveProducts: Product[] = initialProducts.map((p) => {
    if (p.id === 'mts-inv-5k') {
      return { ...p, sellingPrice: 1400, costPrice: 1150, stockQty: 1 };
    }
    if (p.id === 'mts-pan-jasolar-595') {
      return { ...p, sellingPrice: 330, stockQty: 5 };
    }
    return p;
  });

  const inst = instantiateQuotationBundle(bundle, liveProducts, { 'mts-inv-5k': 1 });
  const originalGroupIds = new Set(bundle.groups.map((g) => g.id));
  const newGroupIds = new Set(inst.groups.map((g) => g.id));

  for (const gId of newGroupIds) {
    assert.equal(originalGroupIds.has(gId), false, 'Instantiated groupIds must be fresh');
  }

  const inv = inst.items.find((it) => it.productId === 'mts-inv-5k');
  assert.ok(inv);
  assert.equal(inv.price, 1400);
  assert.equal(inv.costPriceSnapshot, 1150);
  assert.equal(inv.status, 'out_of_stock');

  const panel = inst.items.find((it) => it.productId === 'mts-pan-jasolar-595');
  assert.ok(panel);
  assert.equal(panel.price, 330);
  assert.equal(panel.status, 'low_stock');
  assert.ok(panel.groupId && newGroupIds.has(panel.groupId));
});

test('recalculateSolarOption dynamically updates battery qty x cap, custom extra items, costs, and discount', () => {
  const preset10k = READY_CAPACITY_PRESETS.find((p) => p.kw === 10);
  assert.ok(preset10k);

  // Start from preset and switch to 4 x 5 kWh = 20 kWh
  const baseOffer = createOfferFromPreset(preset10k, 1, initialProducts);
  const fourByFive = recalculateSolarOption(
    {
      ...baseOffer,
      batteries: [
        {
          id: 'b-1',
          productId: 'mts-bat-se-f5',
          brand: 'Deye',
          model: 'SE-F5 Pro-L (5kWh)',
          type: 'Low Voltage',
          quantity: 4,
          capacityPerBatteryKwh: 5,
          unitPriceIls: 3100,
        },
      ],
    },
    initialProducts
  );
  assert.equal(fourByFive.batteryQuantity, 4);
  assert.equal(fourByFive.batteryCapacityKwh, 5);
  assert.equal(fourByFive.batteryKwh, 20);
  const meta20 = normalizeOfferBatteries(fourByFive);
  assert.equal(meta20.totalUnits, 4);
  assert.equal(meta20.primaryUnitKwh, 5);
  assert.equal(meta20.totalKwh, 20);

  // Increment battery qty 4 -> 6 (30 kWh): materials, total cost, and final price must increase by 2 * 3100 = 6200
  const sixByFive = recalculateSolarOption(
    {
      ...fourByFive,
      batteries: fourByFive.batteries!.map((b) => ({ ...b, quantity: 6 })),
    },
    initialProducts
  );
  assert.equal(sixByFive.batteryQuantity, 6);
  assert.equal(sixByFive.batteryKwh, 30);
  assert.equal(sixByFive.materialsCostIls! - fourByFive.materialsCostIls!, 6200);
  assert.equal(sixByFive.totalSystemCostIls! - fourByFive.totalSystemCostIls!, 6200);
  assert.equal(sixByFive.finalPriceIls - fourByFive.finalPriceIls, 6200);

  // Add a custom extra item -> cost & final price increase; deleting it removes cost completely
  const withExtra = recalculateSolarOption(
    {
      ...sixByFive,
      customExtraItems: [
        { id: 'ex-1', name: 'مانع صواعق إضافي', quantity: 2, unitPriceIls: 450 },
      ],
    },
    initialProducts
  );
  assert.equal(withExtra.materialsCostIls! - sixByFive.materialsCostIls!, 900);
  assert.equal(withExtra.finalPriceIls - sixByFive.finalPriceIls, 900);

  const afterDeleteExtra = recalculateSolarOption(
    { ...withExtra, customExtraItems: [] },
    initialProducts
  );
  assert.equal(afterDeleteExtra.materialsCostIls, sixByFive.materialsCostIls);
  assert.equal(afterDeleteExtra.finalPriceIls, sixByFive.finalPriceIls);

  // Edit installation/labor cost and apply discount -> totalSystemCostIls, profit, and finalPriceIls synchronize
  const withInstallAndDisc = recalculateSolarOption(
    {
      ...afterDeleteExtra,
      installationAndLaborCostIls: (afterDeleteExtra.installationAndLaborCostIls || 0) + 1500,
    },
    initialProducts
  );
  assert.equal(withInstallAndDisc.totalSystemCostIls! - afterDeleteExtra.totalSystemCostIls!, 1500);
  assert.equal(withInstallAndDisc.finalPriceIls - afterDeleteExtra.finalPriceIls, 1500);

  const discounted = recalculateSolarOption(
    withInstallAndDisc,
    initialProducts,
    { editedField: 'discount', targetDiscountIls: 1000 }
  );
  assert.equal(discounted.discountIls, 1000);
  assert.equal(discounted.beforeDiscountPriceIls, withInstallAndDisc.finalPriceIls);
  assert.equal(discounted.finalPriceIls, withInstallAndDisc.finalPriceIls - 1000);
  assert.equal(discounted.profitAmountIls, discounted.finalPriceIls - (discounted.totalSystemCostIls || 0));
});

test('multi-battery configuration & cloneSolarOffer keep options isolated and report exact battery breakdown', () => {
  const preset16k = READY_CAPACITY_PRESETS.find((p) => p.kw === 16);
  assert.ok(preset16k);

  const option1 = createOfferFromPreset(preset16k, 1, initialProducts);
  const bm1 = normalizeOfferBatteries(option1);
  assert.equal(bm1.entries.length, 2);
  assert.equal(bm1.totalUnits, 2);
  assert.equal(bm1.totalKwh, 21); // 1 x 16 kWh + 1 x 5 kWh

  const option2 = cloneSolarOffer(option1, { id: 'cmp-clone-2', label: 'الخيار 2' });
  option2.batteries![0].quantity = 2; // mutating clone must NOT mutate option1
  option2.customExtraItems!.push({
    id: 'ex-2',
    name: 'نقل خاص',
    quantity: 1,
    unitPriceIls: 800,
  });
  const recalc2 = recalculateSolarOption(option2, initialProducts);

  assert.equal(normalizeOfferBatteries(option1).totalKwh, 21);
  assert.equal(option1.customExtraItems?.length || 0, 0);
  assert.equal(normalizeOfferBatteries(recalc2).totalKwh, 37); // 2 x 16 + 1 x 5

  const sysSummary = summarizeQuotationSystem(
    {
      isComparisonOffer: true,
      comparisonOffers: [recalc2],
      items: [],
      taxMode: 'inclusive',
      discount: 0,
    },
    initialProducts,
    16
  );
  assert.equal(sysSummary.batteryCount, 3);
  assert.equal(sysSummary.totalBatteryKwh, 37);
  assert.equal(sysSummary.batteryLines?.length, 2);
});

