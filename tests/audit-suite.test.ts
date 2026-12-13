import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import * as XLSX from 'xlsx';
import {
  BUILTIN_QUOTATION_BUNDLES,
  READY_CAPACITY_PRESETS,
  buildContractDraftFromQuotation,
  canConvertQuotationToContract,
  cloneSolarOffer,
  computeComparisonOffersBaselineDeltas,
  computeGroupFinancials,
  computeItemLineFinancials,
  computeQuotationTotals,
  computeSolarArrayKwp,
  convertIlsCurrencyAmount,
  createOfferFromPreset,
  extractItemsFromComparisonOffer,
  generateUniqueQuotationNumber,
  getEffectiveQuotationStatus,
  instantiateQuotationBundle,
  isQuotationLockedForDirectEdit,
  normalizeOfferBatteries,
  normalizeOfferInverters,
  normalizeOfferPanels,
  recalculateSolarOption,
  resolveQuotationFinancials,
  summarizeQuotationSystem,
  sumQuotationExtraCharges,
} from '../src/services/quotationWorkflow.js';
import {
  DEFAULT_ENERGY_SETTINGS,
  STANDARD_PRESET_CAPACITIES,
} from '../src/services/energySettingsService.js';
import { generateDynamicSolarPreset } from '../src/services/presetGenerator.js';
import { validateSolarOfferConfiguration } from '../src/services/compatibilityValidator.js';
import {
  restoreOfferTechnicalName,
  syncOfferNames,
} from '../src/services/systemNamingEngine.js';
import {
  instantiateOptionFromTemplate,
  saveOptionTemplate,
} from '../src/services/optionTemplateService.js';
import { applyBulkEditToOffers } from '../src/components/quotation/BulkEditToolbar.js';
import { findCompatibleStockReplacements } from '../src/components/quotation/StockReplacementPopover.js';
import {
  aggregateProfitabilityMetrics,
  computeInstallationEstimate,
  computeLandedCostBatchAllocation,
  computeSellingPriceFromCost,
  computeSevenStagePricing,
  DEFAULT_INSTALLATION_CALC_RULES,
  evaluateQuotationPricingCompliance,
  generatePricingScenarioTable,
  resolveEffectivePricingRule,
} from '../src/services/pricingEngine.js';
import { computeCustomerRoiReport } from '../src/services/roiEngine.js';
import { initialProducts } from '../src/mockData.js';
import {
  buildContractReservationsForState,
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
import {
  clearEnergyConsultantCacheForTests,
  clearGeminiModelVerificationCacheForTests,
  DEFAULT_GEMINI_FALLBACK_MODEL,
  DEFAULT_GEMINI_PRIMARY_MODEL,
  isDeprecatedGeminiModelId,
  resolveGeminiFallbackModels,
  resolveGeminiModelChain,
  resolveGeminiPrimaryModel,
  resolveVerifiedGeminiModelChain,
  verifyConfiguredGeminiModels,
} from '../server/energyConsultant.js';
import { resetGuardQuotaForTests } from '../server/energyConsultantGuard.js';
import {
  checkDistributedFixedWindow,
  getRateLimiterBackendMode,
  resetRateLimiterForTests,
} from '../server/rateLimiter.js';
import { createApiApp } from '../server.js';
import vercelHealthHandler from '../api/health.js';
import vercelSearchImageHandler from '../api/products/search-image.js';
import vercelGenerateProductImageHandler from '../api/ai/generate-product-image.js';
import vercelEnergyConsultantHandler from '../api/ai/energy-consultant.js';
import vercelFinancialConsultantHandler from '../api/ai/financial-consultant.js';
import vercelAiLogsHandler from '../api/ai/logs.js';
import vercelAiUsageLogsHandler from '../api/ai/usage-logs.js';
import vercelKnowledgeBaseHandler from '../api/ai/knowledge-base.js';
import vercelKnowledgeBaseDeleteHandler from '../api/ai/knowledge-base/[id].js';
import type {
  EnergySettings,
  Product,
  QuotationComparisonOffer,
  SavedContract,
  SavedQuotation,
  Supplier,
} from '../src/types.js';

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

test('pricingEngine distinguishes Margin vs Markup and excludes VAT from profit across 7 stages', () => {
  assert.equal(computeSellingPriceFromCost(20000, 'margin', 20), 25000);
  assert.equal(computeSellingPriceFromCost(20000, 'markup', 20), 24000);

  const exclVat = computeSevenStagePricing({
    actualCostIls: 20000,
    method: 'margin',
    targetPercent: 20,
    discountIls: 1000,
    taxMode: 'exclusive',
    vatRatePercent: 16,
  });
  assert.equal(exclVat.actualCostIls, 20000);
  assert.equal(exclVat.targetProfitIls, 5000);
  assert.equal(exclVat.sellingBeforeDiscountIls, 25000);
  assert.equal(exclVat.discountIls, 1000);
  assert.equal(exclVat.sellingAfterDiscountIls, 24000);
  assert.equal(exclVat.taxIls, 3840);
  assert.equal(exclVat.finalCustomerAmountIls, 27840);
  // VAT (3840) must NOT inflate company profit (24000 - 20000 = 4000)
  assert.equal(exclVat.actualProfitIls, 4000);

  const scenarios = generatePricingScenarioTable({
    actualCostIls: 10000,
    method: 'markup',
    percentages: [15, 20, 25, 30],
    taxMode: 'none',
    vatRatePercent: 16,
  });
  assert.equal(scenarios.length, 4);
  assert.equal(scenarios[1].sellingBeforeDiscountIls, 12000);
});

test('resolveEffectivePricingRule obeys strict 6-level hierarchy', () => {
  const manual = resolveEffectivePricingRule({
    manualOverride: { method: 'markup', percent: 33 },
    projectRule: { method: 'margin', percent: 26 },
    customerCustomRule: { method: 'margin', percent: 22 },
    productRule: { method: 'margin', percent: 18 },
    category: 'panels',
  });
  assert.equal(manual.source, 'manual_override');
  assert.equal(manual.percent, 33);

  const project = resolveEffectivePricingRule({
    projectRule: { method: 'margin', percent: 26 },
    customerTier: 'wholesale',
    productRule: { method: 'margin', percent: 18 },
    category: 'panels',
  });
  assert.equal(project.source, 'project_rule');
  assert.equal(project.percent, 26);

  const customer = resolveEffectivePricingRule({
    customerTier: 'contractor',
    productRule: { method: 'margin', percent: 18 },
    category: 'panels',
  });
  assert.equal(customer.source, 'customer_rule');

  const product = resolveEffectivePricingRule({
    productRule: { method: 'markup', percent: 28 },
    category: 'panels',
  });
  assert.equal(product.source, 'product_rule');
  assert.equal(product.percent, 28);

  const category = resolveEffectivePricingRule({ category: 'inverters' });
  assert.equal(category.source, 'category_rule');

  const fallback = resolveEffectivePricingRule({});
  assert.equal(fallback.source, 'company_default');
});

test('computeLandedCostBatchAllocation reconciles total landed cost across all allocation modes without double counting', () => {
  const lines = [
    { id: 'l1', name: 'Panel 620W', quantity: 20, supplierUnitPrice: 100, weightKg: 32, manualExpenseShareIls: 1500 },
    { id: 'l2', name: 'Inverter 12kW', quantity: 2, supplierUnitPrice: 1500, weightKg: 45, manualExpenseShareIls: 500 },
  ];
  const expenses = {
    internationalShipping: 1000,
    customsClearance: 600,
    localTransport: 200,
    insurance: 100,
    importHandling: 100,
    otherExpense: 0,
  };

  for (const method of ['value', 'quantity', 'weight', 'manual'] as const) {
    const batch = computeLandedCostBatchAllocation({
      lines,
      expenses,
      allocationMethod: method,
      purchaseCurrency: 'USD',
      exchangeRateToIls: 3.65,
    });
    // (20*100 + 2*1500) * 3.65 = 5000 * 3.65 = 18250 supplier purchase; 2000 import expenses => 20250 total
    assert.equal(batch.totalSupplierPurchaseIls, 18250);
    assert.equal(batch.totalImportExpensesIls, 2000);
    assert.equal(batch.totalLandedBatchCostIls, 20250);
    const sumAllocatedExp = batch.lines.reduce((s, l) => s + l.allocatedImportExpenseTotalIls, 0);
    assert.equal(Math.round(sumAllocatedExp * 100) / 100, 2000);
  }
});

test('pricing compliance & approval guard block conversion until approved by management', () => {
  const compliance = evaluateQuotationPricingCompliance({
    actualCostIls: 20000,
    sellingBeforeDiscountIls: 25000,
    discountIls: 5000,
    sellingAfterDiscountBeforeTaxIls: 20000,
    actorRole: 'editor',
  });
  assert.equal(compliance.isCompliant, false);
  assert.equal(compliance.requiresApproval, true);
  assert.ok(compliance.violations.some((v) => v.code === 'below_min_margin'));
  assert.ok(compliance.violations.some((v) => v.code === 'discount_exceeds_limit'));

  const awaitingQuote: SavedQuotation = {
    id: 'q-wait',
    quotationNumber: 'RW-QT-2026-3001',
    date: '2026-05-10',
    validityDays: 30,
    clientName: 'عميل اختبار',
    clientPhone: '0599000111',
    clientAddress: 'الخليل',
    projectName: 'نظام 10kW',
    taxMode: 'none',
    discount: 5000,
    notes: '',
    status: 'awaiting_approval',
    approvalStatus: 'pending_approval',
    pricingCompliance: compliance,
    lockedExchangeRate: 3.65,
    items: [{ productId: 'p1', name: 'System', qty: 1, price: 25000 }],
    updatedAt: '2026-05-10T10:00:00Z',
  };
  assert.equal(canConvertQuotationToContract(awaitingQuote, [], '2026-05-15').allowed, false);

  const approvedOverrideQuote: SavedQuotation = {
    ...awaitingQuote,
    status: 'approved',
    approvalStatus: 'approved',
  };
  assert.equal(canConvertQuotationToContract(approvedOverrideQuote, [], '2026-05-15').allowed, true);
  assert.equal(approvedOverrideQuote.lockedExchangeRate, 3.65);
});

test('comparison offers compute unit metrics & baseline cost deltas and installation calculator works', () => {
  const p10 = READY_CAPACITY_PRESETS.find((p) => p.kw === 10)!;
  const p16 = READY_CAPACITY_PRESETS.find((p) => p.kw === 16)!;
  const o1 = recalculateSolarOption({ ...createOfferFromPreset(p10, 1, initialProducts), isRecommended: true }, initialProducts);
  const o2 = recalculateSolarOption(createOfferFromPreset(p16, 2, initialProducts), initialProducts);

  assert.ok((o1.sellingPricePerKwIls || 0) > 0);
  assert.ok((o1.batterySellingPricePerKwhIls || 0) > 0);

  const compared = computeComparisonOffersBaselineDeltas([o1, o2]);
  assert.equal(compared[0].costDeltaVsBaselineIls, 0);
  assert.ok((compared[1].costDeltaVsBaselineIls || 0) !== 0);

  const installEst = computeInstallationEstimate(DEFAULT_INSTALLATION_CALC_RULES, {
    inverterKw: 10,
    panelCount: 16,
    batteryCount: 2,
    mountingType: 'roof',
    complexity: 'standard',
    cableLengthMeters: 50,
    transportDistanceKm: 40,
  });
  assert.equal(installEst.cablesCostIls, 900);
  assert.equal(installEst.transportCostIls, 160);
  assert.ok(installEst.installationLaborTotalIls > 0);
});

test('aggregateProfitabilityMetrics separates Estimated, Expected, Contracted, and Realized profit', () => {
  const quotes: SavedQuotation[] = [
    {
      id: 'q-est',
      quotationNumber: 'RW-QT-2026-4001',
      date: '2026-05-01',
      validityDays: 30,
      clientName: 'عميل 1',
      clientPhone: '05991',
      clientAddress: 'الخليل',
      projectName: 'عرض مسودة',
      taxMode: 'none',
      discount: 0,
      notes: '',
      status: 'draft',
      items: [{ productId: 'p1', name: 'Sys', qty: 1, price: 10000, costPriceSnapshot: 8000 }],
      updatedAt: '2026-05-01T10:00:00Z',
    },
    {
      id: 'q-exp',
      quotationNumber: 'RW-QT-2026-4002',
      date: '2026-05-02',
      validityDays: 30,
      clientName: 'عميل 2',
      clientPhone: '05992',
      clientAddress: 'رام الله',
      projectName: 'عرض معتمد',
      taxMode: 'none',
      discount: 0,
      notes: '',
      status: 'approved',
      items: [{ productId: 'p2', name: 'Sys', qty: 1, price: 20000, costPriceSnapshot: 15000 }],
      updatedAt: '2026-05-02T10:00:00Z',
    },
  ];
  const contracts = [
    {
      id: 'ct-1',
      updatedAt: '2026-05-03T10:00:00Z',
      state: {
        contractNumber: 'RW-2026-4003',
        contractDate: '2026-05-03',
        clientName: 'عميل 3',
        contractTotal: 30000,
        taxMode: 'none',
        contractStatus: 'active',
        smartPricingSnapshot: { totalCost: 22000, finalPrice: 30000 },
      },
    },
  ] as unknown as SavedContract[];
  const invoices = [
    {
      id: 'inv-1',
      invoiceNumber: 'INV-4004',
      clientName: 'عميل 4',
      issueDate: '2026-05-04',
      subTotal: 10000,
      taxAmount: 1600,
      totalAmount: 11600,
      status: 'paid',
      contractId: 'ct-1',
    },
  ];

  const agg = aggregateProfitabilityMetrics({
    quotations: quotes,
    savedContracts: contracts,
    invoices: invoices as any,
    dailySales: [],
    products: initialProducts,
    filters: { datePreset: 'all' },
  });

  assert.equal(agg.estimatedDraftProfitIls, 2000);
  assert.equal(agg.expectedApprovedProfitIls, 5000);
  assert.equal(agg.contractedProfitIls, 8000);
  assert.ok(agg.realizedProfitIls > 0);
});

test('computeCustomerRoiReport validates required inputs and avoids double counting solar + battery savings', () => {
  const blocked = computeCustomerRoiReport({
    monthlyConsumptionKwh: 0,
    electricityTariffIls: 0.75,
    systemKwp: 10,
    regionPeakSunHours: 5.4,
    systemLossPercent: 14,
    selfConsumptionPercent: 55,
    exportTariffIls: 0.35,
    systemPriceIls: 35000,
    annualOmCostIls: 300,
    annualDegradationPercent: 0.5,
    batteryTotalKwh: 15,
    analysisYears: 15,
  });
  assert.equal(blocked.isValid, false);
  assert.ok(blocked.missingFields.some((f) => f.key === 'monthlyConsumptionKwh'));

  const valid = computeCustomerRoiReport({
    monthlyConsumptionKwh: 900,
    electricityTariffIls: 0.75,
    systemKwp: 10,
    regionPeakSunHours: 5.4,
    systemLossPercent: 14,
    selfConsumptionPercent: 55,
    exportTariffIls: 0.35,
    systemPriceIls: 35000,
    annualOmCostIls: 300,
    annualDegradationPercent: 0.5,
    batteryTotalKwh: 15,
    analysisYears: 15,
  });
  assert.equal(valid.isValid, true);
  // Direct + Battery Shifted + Exported must reconcile to Year 1 Annual Generation (zero double counting)
  const allocatedSum =
    valid.directSelfConsumedKwh + valid.batteryShiftedKwh + valid.exportedSurplusKwh;
  assert.ok(Math.abs(allocatedSum - valid.estimatedAnnualGenerationKwh) < 1);
  assert.ok(valid.directSelfConsumedKwh + valid.batteryShiftedKwh <= valid.annualConsumptionKwh + 0.1);
  assert.ok(valid.simplePaybackYears > 0);
});

// =========================================================
// Advanced Flexible Solar System Configurator Test Suite
// =========================================================

const configuratorInventoryFixture: Product[] = [
  {
    id: 'cfg-inv-10-hv',
    name: 'Deye 10kW Hybrid 3-Phase HV',
    sku: 'INV-DEYE-10HV',
    category: 'inverters',
    brand: 'Deye',
    model: 'SUN-10K-SG01HP3',
    specs: '10 kW 3-Phase Hybrid HV',
    technicalSpecs: {
      ratedPowerKw: 10,
      phase: '3-Phase',
      supportedSystemTypes: ['Hybrid', 'On-Grid', 'Off-Grid'],
      supportedBatteryVoltage: 'HV',
      parallelSupported: true,
      maxParallelUnits: 4,
      mpptCount: 2,
      maxPvVoltage: 1000,
      specVerificationStatus: 'verified',
    },
    unit: 'قطعة',
    costPrice: 5200,
    sellingPrice: 7000,
    stockQty: 6,
    minLimit: 1,
    serialNumbers: [],
    supplierName: 'Rawafid Supplier',
    supplierPrice: 5200,
    active: true,
  },
  {
    id: 'cfg-inv-6-lv',
    name: 'Deye 6kW Hybrid 1-Phase LV',
    sku: 'INV-DEYE-6LV',
    category: 'inverters',
    brand: 'Deye',
    model: 'SUN-6K-SG03LP1',
    specs: '6 kW 1-Phase Hybrid LV',
    technicalSpecs: {
      ratedPowerKw: 6,
      phase: '1-Phase',
      supportedSystemTypes: ['Hybrid', 'Off-Grid'],
      supportedBatteryVoltage: 'LV',
      parallelSupported: true,
      maxParallelUnits: 2,
      mpptCount: 2,
      maxPvVoltage: 500,
      specVerificationStatus: 'verified',
    },
    unit: 'قطعة',
    costPrice: 3100,
    sellingPrice: 4300,
    stockQty: 4,
    minLimit: 1,
    serialNumbers: [],
    supplierName: 'Rawafid Supplier',
    supplierPrice: 3100,
    active: true,
  },
  {
    id: 'cfg-inv-ongrid-15',
    name: 'Solis 15kW On-Grid 3-Phase',
    sku: 'INV-SOLIS-15',
    category: 'inverters',
    brand: 'Solis',
    model: 'S5-GR3P15K',
    specs: '15 kW 3-Phase On-Grid',
    technicalSpecs: {
      ratedPowerKw: 15,
      phase: '3-Phase',
      supportedSystemTypes: ['On-Grid'],
      supportedBatteryVoltage: 'None',
      parallelSupported: false,
      mpptCount: 2,
      maxPvVoltage: 1100,
      specVerificationStatus: 'verified',
    },
    unit: 'قطعة',
    costPrice: 3600,
    sellingPrice: 5100,
    stockQty: 5,
    minLimit: 1,
    serialNumbers: [],
    supplierName: 'Rawafid Supplier',
    supplierPrice: 3600,
    active: true,
  },
  {
    id: 'cfg-inv-unverified',
    name: 'Generic 8kW Unverified Inverter',
    sku: 'INV-GEN-8',
    category: 'inverters',
    brand: 'Generic',
    model: 'GEN-8K',
    specs: '8 kW',
    unit: 'قطعة',
    costPrice: 2800,
    sellingPrice: 3900,
    stockQty: 0,
    minLimit: 1,
    serialNumbers: [],
    supplierName: 'Rawafid Supplier',
    supplierPrice: 2800,
    active: true,
  },
  {
    id: 'cfg-pan-620',
    name: 'Jinko Tiger Neo 620W',
    sku: 'PAN-JK-620',
    category: 'panels',
    brand: 'Jinko',
    model: 'JKM620N',
    specs: '620W N-Type',
    technicalSpecs: {
      wattage: 620,
      voc: 52.4,
      vmp: 44.2,
      isc: 15.1,
      specVerificationStatus: 'verified',
    },
    unit: 'لوح',
    costPrice: 255,
    sellingPrice: 375,
    stockQty: 120,
    minLimit: 10,
    serialNumbers: [],
    supplierName: 'Rawafid Supplier',
    supplierPrice: 255,
    active: true,
  },
  {
    id: 'cfg-pan-580',
    name: 'LONGi Hi-MO 580W',
    sku: 'PAN-LG-580',
    category: 'panels',
    brand: 'LONGi',
    model: 'LR5-72HGD-580M',
    specs: '580W Bifacial',
    technicalSpecs: {
      wattage: 580,
      voc: 51.2,
      vmp: 42.9,
      isc: 14.3,
      specVerificationStatus: 'verified',
    },
    unit: 'لوح',
    costPrice: 240,
    sellingPrice: 350,
    stockQty: 80,
    minLimit: 10,
    serialNumbers: [],
    supplierName: 'Rawafid Supplier',
    supplierPrice: 240,
    active: true,
  },
  {
    id: 'cfg-bat-hv-5',
    name: 'Dyness HV 5.12kWh Module',
    sku: 'BAT-DYN-5HV',
    category: 'batteries',
    brand: 'Dyness',
    model: 'Tower-T5',
    specs: '5.12 kWh High Voltage',
    technicalSpecs: {
      capacityKwh: 5,
      batteryVoltageClass: 'HV',
      bmsRequired: true,
      specVerificationStatus: 'verified',
    },
    unit: 'بطارية',
    costPrice: 2200,
    sellingPrice: 2950,
    stockQty: 20,
    minLimit: 2,
    serialNumbers: [],
    supplierName: 'Rawafid Supplier',
    supplierPrice: 2200,
    active: true,
  },
  {
    id: 'cfg-bat-lv-5',
    name: 'Pylontech US5000 5kWh LV',
    sku: 'BAT-PYL-5LV',
    category: 'batteries',
    brand: 'Pylontech',
    model: 'US5000',
    specs: '5 kWh Low Voltage 48V',
    technicalSpecs: {
      capacityKwh: 5,
      batteryVoltageClass: 'LV',
      bmsRequired: false,
      specVerificationStatus: 'verified',
    },
    unit: 'بطارية',
    costPrice: 2100,
    sellingPrice: 2800,
    stockQty: 12,
    minLimit: 2,
    serialNumbers: [],
    supplierName: 'Rawafid Supplier',
    supplierPrice: 2100,
    active: true,
  },
  {
    id: 'mts-bat-bms-hv',
    name: 'High Voltage BMS Control Box',
    sku: 'BMS-HV-01',
    category: 'batteries',
    brand: 'Dyness',
    model: 'BDU-HV',
    specs: 'HV BMS',
    unit: 'قطعة',
    costPrice: 700,
    sellingPrice: 1000,
    stockQty: 10,
    minLimit: 1,
    serialNumbers: [],
    supplierName: 'Rawafid Supplier',
    supplierPrice: 700,
    active: true,
  },
  {
    id: 'cfg-bos-spd',
    name: 'Suntree DC SPD 1000V',
    sku: 'BOS-SPD-1000',
    category: 'breakers',
    brand: 'Suntree',
    model: 'SUP2-PV',
    specs: 'DC Surge Protection',
    unit: 'قطعة',
    costPrice: 75,
    sellingPrice: 130,
    stockQty: 40,
    minLimit: 5,
    serialNumbers: [],
    supplierName: 'Rawafid Supplier',
    supplierPrice: 75,
    active: true,
  },
];

test('multi-inverter & multi-panel array math separates PV kWp from Inverter AC kW', () => {
  const offer: QuotationComparisonOffer = {
    id: 'cmp-multi-1',
    label: 'الخيار 1',
    title: '',
    systemType: 'Hybrid',
    phaseType: '3-Phase',
    capacityKw: 0,
    panelCount: 0,
    panelPowerW: 620,
    panelBrand: 'Jinko',
    panelUnitPriceIls: 375,
    panels: [
      {
        id: 'pan-1',
        productId: 'cfg-pan-620',
        brand: 'Jinko',
        model: 'JKM620N',
        powerW: 620,
        quantity: 10,
        unitPriceIls: 375,
      },
      {
        id: 'pan-2',
        productId: 'cfg-pan-580',
        brand: 'LONGi',
        model: '580M',
        powerW: 580,
        quantity: 10,
        unitPriceIls: 350,
      },
    ],
    inverterProductId: 'cfg-inv-10-hv',
    inverterBrand: 'Deye',
    inverterModel: 'SUN-10K-SG01HP3',
    inverterPowerKw: 10,
    inverterQty: 1,
    inverterUnitPriceIls: 7000,
    inverterLabel: 'Deye 10kW',
    inverters: [
      {
        id: 'inv-1',
        productId: 'cfg-inv-10-hv',
        brand: 'Deye',
        model: 'SUN-10K-SG01HP3',
        powerKw: 10,
        quantity: 1,
        unitPriceIls: 7000,
        phase: '3-Phase',
      },
      {
        id: 'inv-2',
        productId: 'cfg-inv-6-lv',
        brand: 'Deye',
        model: 'SUN-6K-SG03LP1',
        powerKw: 6,
        quantity: 1,
        unitPriceIls: 4300,
        phase: '1-Phase',
      },
    ],
    batteryType: 'High Voltage',
    batteries: [
      {
        id: 'bat-1',
        productId: 'cfg-bat-hv-5',
        brand: 'Dyness',
        model: 'Tower-T5',
        type: 'High Voltage',
        quantity: 4,
        capacityPerBatteryKwh: 5,
        unitPriceIls: 2950,
      },
    ],
    batterySummary: '',
    batteryKwh: 0,
    bmsCount: 1,
    bmsUnitPriceIls: 1000,
    warrantySummary: '10 سنوات',
    expectedMonthlyKwh: 0,
    expectedMonthlySavingsIls: 0,
    finalPriceIls: 0,
  };

  // (10*620 + 10*580)/1000 = 12.0 kWp PV DC vs (10 + 6) = 16 kW AC inverters
  assert.equal(computeSolarArrayKwp(10, 620) + computeSolarArrayKwp(10, 580), 12);
  const recalculated = recalculateSolarOption(offer, configuratorInventoryFixture, {
    editedField: 'components',
  });
  assert.equal(recalculated.capacityKw, 12);
  assert.equal(recalculated.panelCount, 20);
  assert.equal(recalculated.inverterPowerKw, 16);
  assert.equal(recalculated.batteryQuantity, 4);
  assert.equal(recalculated.batteryKwh, 20); // 4 × 5 kWh
  assert.equal(normalizeOfferInverters(recalculated).length, 2);
  assert.equal(normalizeOfferPanels(recalculated).length, 2);
  assert.equal(normalizeOfferBatteries(recalculated).qtyCapTextEn, '4 Batteries × 5 kWh = 20 kWh');
});

test('generateDynamicSolarPreset generates all 8 standard capacities (6–30 kW), On-Grid battery-free, closest fallback notice, and preserves locked components', () => {
  assert.deepEqual([...STANDARD_PRESET_CAPACITIES], [6, 8, 10, 12, 16, 20, 25, 30]);

  // 10 kW Hybrid exact match
  const hybrid10 = generateDynamicSolarPreset({
    capacityKw: 10,
    topology: 'Hybrid',
    products: configuratorInventoryFixture,
    energySettings: DEFAULT_ENERGY_SETTINGS,
  });
  assert.equal(hybrid10.inverterProductId, 'cfg-inv-10-hv');
  assert.ok(hybrid10.panelCount >= 16);
  assert.ok(hybrid10.batteryKwh > 0);
  assert.ok(hybrid10.finalPriceIls > (hybrid10.totalSystemCostIls || 0));

  // 16 kW On-Grid must be strictly battery-free and explain closest inverter fallback (15kW vs 16kW)
  const onGrid16 = generateDynamicSolarPreset({
    capacityKw: 16,
    topology: 'On-Grid',
    products: configuratorInventoryFixture,
    energySettings: DEFAULT_ENERGY_SETTINGS,
  });
  assert.equal(onGrid16.batteryType, 'None');
  assert.equal(onGrid16.batteryKwh, 0);
  assert.equal(onGrid16.inverterProductId, 'cfg-inv-ongrid-15');
  assert.ok(onGrid16.presetAdjustmentNotice && onGrid16.presetAdjustmentNotice.length > 0);

  // enforceInStockOnly skips 0-stock cfg-inv-unverified for 8 kW preset
  const strictStockSettings: EnergySettings = {
    ...DEFAULT_ENERGY_SETTINGS,
    presetRules: {
      ...DEFAULT_ENERGY_SETTINGS.presetRules!,
      enforceInStockOnly: true,
    },
  };
  const hybrid8Strict = generateDynamicSolarPreset({
    capacityKw: 8,
    topology: 'Hybrid',
    products: configuratorInventoryFixture,
    energySettings: strictStockSettings,
  });
  assert.notEqual(hybrid8Strict.inverterProductId, 'cfg-inv-unverified');

  // Lock preservation on regeneration
  const lockedOffer: QuotationComparisonOffer = {
    ...hybrid10,
    lockedComponents: ['batteries'],
    batteries: [
      {
        id: 'locked-bat',
        productId: 'cfg-bat-hv-5',
        brand: 'Dyness',
        model: 'Tower-T5',
        type: 'High Voltage',
        quantity: 6,
        capacityPerBatteryKwh: 5,
        unitPriceIls: 2950,
      },
    ],
  };
  const regeneratedWithLock = generateDynamicSolarPreset({
    capacityKw: 20,
    topology: 'Hybrid',
    products: configuratorInventoryFixture,
    energySettings: DEFAULT_ENERGY_SETTINGS,
    preserveLocksFrom: lockedOffer,
  });
  assert.equal(regeneratedWithLock.batteryKwh, 30); // 6 × 5 kWh preserved!
});

test('syncOfferNames & restoreOfferTechnicalName maintain automatic technical names alongside editable commercial names', () => {
  const base = generateDynamicSolarPreset({
    capacityKw: 10,
    topology: 'Hybrid',
    products: configuratorInventoryFixture,
    lang: 'ar',
  });
  assert.ok(base.technicalName && base.technicalName.includes('10kW'));
  assert.ok(base.technicalNameEn && base.technicalNameEn.includes('Hybrid'));
  assert.equal(base.commercialName, base.technicalName);

  // Custom commercial name must persist while technicalName updates when components change
  const customized = syncOfferNames({
    ...base,
    commercialName: 'الباقة الماسية للعائلة',
    title: 'الباقة الماسية للعائلة',
    isCommercialNameCustom: true,
    panels: [
      {
        id: 'p-edit',
        productId: 'cfg-pan-580',
        brand: 'LONGi',
        model: '580M',
        powerW: 580,
        quantity: 20,
        unitPriceIls: 350,
      },
    ],
  });
  assert.equal(customized.commercialName, 'الباقة الماسية للعائلة');
  assert.ok(customized.technicalName?.includes('11.6 kWp'));

  const restored = restoreOfferTechnicalName(customized, 'ar');
  assert.equal(restored.isCommercialNameCustom, false);
  assert.equal(restored.commercialName, restored.technicalName);
});

test('validateSolarOfferConfiguration catches HV/LV mismatch, missing BMS, parallel limits, Voc limits, missing specs (unverified), and stock shortages without silent auto-swaps', () => {
  const base = generateDynamicSolarPreset({
    capacityKw: 10,
    topology: 'Hybrid',
    products: configuratorInventoryFixture,
    energySettings: DEFAULT_ENERGY_SETTINGS,
  });

  // 1. HV inverter + LV battery => invalid, and offer remains untouched
  const mismatchedVoltageOffer: QuotationComparisonOffer = {
    ...base,
    batteryType: 'Low Voltage',
    batteries: [
      {
        id: 'lv-1',
        productId: 'cfg-bat-lv-5',
        brand: 'Pylontech',
        model: 'US5000',
        type: 'Low Voltage',
        quantity: 2,
        capacityPerBatteryKwh: 5,
        unitPriceIls: 2800,
      },
    ],
  };
  const vMismatch = validateSolarOfferConfiguration(
    mismatchedVoltageOffer,
    configuratorInventoryFixture,
    DEFAULT_ENERGY_SETTINGS
  );
  assert.equal(vMismatch.status, 'invalid');
  assert.ok(vMismatch.issues.some((i) => i.code === 'battery_voltage_mismatch'));
  assert.equal(mismatchedVoltageOffer.batteries?.[0]?.productId, 'cfg-bat-lv-5');

  // 2. HV battery missing BMS => invalid
  const missingBmsOffer: QuotationComparisonOffer = {
    ...base,
    bmsCount: 0,
  };
  const vBms = validateSolarOfferConfiguration(missingBmsOffer, configuratorInventoryFixture);
  assert.equal(vBms.status, 'invalid');
  assert.ok(vBms.issues.some((i) => i.code === 'bms_required_missing'));

  // 3. Multi-inverter exceeding maxParallelUnits (6kW LV maxParallelUnits = 2)
  const overParallelOffer: QuotationComparisonOffer = {
    ...base,
    inverters: [
      {
        id: 'p-inv',
        productId: 'cfg-inv-6-lv',
        brand: 'Deye',
        model: 'SUN-6K-SG03LP1',
        powerKw: 6,
        quantity: 3,
        unitPriceIls: 4300,
        phase: '1-Phase',
      },
    ],
    inverterPowerKw: 18,
    inverterQty: 3,
    bmsCount: 0,
    batteries: [],
    batteryType: 'None',
  };
  const vParallel = validateSolarOfferConfiguration(overParallelOffer, configuratorInventoryFixture);
  assert.equal(vParallel.status, 'invalid');
  assert.ok(vParallel.issues.some((i) => i.code === 'parallel_limit_exceeded'));

  // 4. Unverified product specs => unverified status (never guessed)
  const unverifiedOffer: QuotationComparisonOffer = {
    ...base,
    inverterProductId: 'cfg-inv-unverified',
    inverters: [
      {
        id: 'unv-inv',
        productId: 'cfg-inv-unverified',
        brand: 'Generic',
        model: 'GEN-8K',
        powerKw: 8,
        quantity: 1,
        unitPriceIls: 3900,
        phase: '1-Phase',
      },
    ],
    batteries: [],
    batteryType: 'None',
    bmsCount: 0,
  };
  const vUnverified = validateSolarOfferConfiguration(unverifiedOffer, configuratorInventoryFixture);
  assert.ok(vUnverified.issues.some((i) => i.code === 'missing_specs'));
  assert.notEqual(vUnverified.status, 'valid');

  // 5. Stock shortage when reservation leaves fewer units
  const vShortage = validateSolarOfferConfiguration(
    base,
    configuratorInventoryFixture,
    DEFAULT_ENERGY_SETTINGS,
    { 'cfg-inv-10-hv': 6 } // all 6 reserved => 0 available
  );
  assert.equal(vShortage.hasStockShortage, true);
  assert.ok(vShortage.issues.some((i) => i.code === 'insufficient_stock'));
});

test('power features: findCompatibleStockReplacements, applyBulkEditToOffers (locks), option templates price refresh, and baseline deltas work accurately', async () => {
  const opt1 = generateDynamicSolarPreset({
    capacityKw: 10,
    topology: 'Hybrid',
    products: configuratorInventoryFixture,
    energySettings: DEFAULT_ENERGY_SETTINGS,
    indexNum: 1,
  });
  const opt2 = generateDynamicSolarPreset({
    capacityKw: 12,
    topology: 'Hybrid',
    products: configuratorInventoryFixture,
    energySettings: DEFAULT_ENERGY_SETTINGS,
    indexNum: 2,
  });

  // Lock panels on opt1 so bulk edit skips opt1 panels while updating opt2
  const opt1Locked: QuotationComparisonOffer = {
    ...opt1,
    lockedComponents: ['panels'],
  };

  const bulkResult = applyBulkEditToOffers(
    [opt1Locked, opt2],
    [opt1Locked.id, opt2.id],
    configuratorInventoryFixture,
    {
      panelProductId: 'cfg-pan-580',
      pricingMethod: 'markup',
      targetProfitPercent: 28,
    },
    {
      energySettings: DEFAULT_ENERGY_SETTINGS,
      taxMode: 'inclusive',
      vatRatePercent: 16,
    }
  );
  assert.equal(bulkResult.updatedCount, 2);
  assert.equal(bulkResult.skippedLocksNotice.length, 1);
  assert.equal(bulkResult.offers[0].panelProductId, 'cfg-pan-620'); // untouched due to lock
  assert.equal(bulkResult.offers[1].panelProductId, 'cfg-pan-580'); // updated
  assert.equal(bulkResult.offers[1].pricingMethod, 'markup');

  // Stock replacements exclude inactive, 0-stock, and wrong-voltage batteries
  const batAlts = findCompatibleStockReplacements('cfg-bat-hv-5', 'batteries', configuratorInventoryFixture);
  assert.equal(batAlts.some((p) => p.id === 'cfg-bat-lv-5'), false); // LV excluded when source is HV
  const panelAlts = findCompatibleStockReplacements('cfg-pan-620', 'panels', configuratorInventoryFixture);
  assert.ok(panelAlts.some((p) => p.id === 'cfg-pan-580'));

  // Option template save + instantiate with refreshed inventory prices + missing product reporting
  const tpl = await saveOptionTemplate({
    name: 'باقة 10kW قياسية',
    offer: opt1,
    createdBy: 'test-engineer',
  });
  const updatedInventory = configuratorInventoryFixture.map((p) =>
    p.id === 'cfg-inv-10-hv' ? { ...p, sellingPrice: 8200 } : p
  );
  const inst = instantiateOptionFromTemplate(tpl, updatedInventory, {
    indexNum: 3,
    refreshProductPricesFromInventory: true,
    taxMode: 'inclusive',
    vatRatePercent: 16,
  });
  assert.equal(inst.offer.inverterUnitPriceIls, 8200);
  assert.equal(inst.missingProducts.length, 0);

  // Baseline delta calculations
  const deltas = computeComparisonOffersBaselineDeltas(bulkResult.offers, bulkResult.offers[0].id);
  assert.equal(deltas[0].priceDeltaVsBaselineIls, 0);
  assert.equal(
    deltas[1].priceDeltaVsBaselineIls,
    Math.round(bulkResult.offers[1].finalPriceIls - bulkResult.offers[0].finalPriceIls)
  );
});

test('recalculateSolarOption excludes VAT from profit across inclusive/exclusive/none tax modes and contract extraction separates bos-* from warehouse reservations', () => {
  const base = generateDynamicSolarPreset({
    capacityKw: 10,
    topology: 'Hybrid',
    products: configuratorInventoryFixture,
    energySettings: DEFAULT_ENERGY_SETTINGS,
  });

  const withBosAndTax = recalculateSolarOption(
    {
      ...base,
      customExtraItems: [
        {
          id: 'bos-1',
          productId: 'cfg-bos-spd',
          name: 'Suntree DC SPD 1000V',
          category: 'breakers',
          bosCategory: 'protection',
          unit: 'قطعة',
          quantity: 2,
          unitPriceIls: 130,
        },
        {
          id: 'bos-cust-labor',
          name: 'أعمال حديد ورفع معدات مخصصة',
          category: 'service',
          bosCategory: 'iron_metal',
          unit: 'خدمة',
          isCustom: true,
          quantity: 1,
          unitPriceIls: 950,
        },
      ],
    },
    configuratorInventoryFixture,
    {
      editedField: 'finalPrice',
      targetFinalPriceIls: 46400, // 40,000 net + 6,400 VAT (16%)
      taxMode: 'inclusive',
      vatRatePercent: 16,
    }
  );
  const cost = withBosAndTax.totalSystemCostIls || 0;
  // Revenue before tax is 46400 / 1.16 = 40000 -> profit must equal 40000 - cost (VAT excluded)
  assert.ok(Math.abs((withBosAndTax.profitAmountIls || 0) - (40000 - cost)) <= 2);

  // Extract items & build contract draft from quotation
  const extracted = extractItemsFromComparisonOffer(withBosAndTax, configuratorInventoryFixture);
  assert.ok(extracted.some((i) => i.productId === 'cfg-inv-10-hv'));
  assert.ok(extracted.some((i) => i.productId === 'cfg-bos-spd'));
  assert.ok(extracted.some((i) => i.productId === 'bos-cust-labor'));

  const quote: SavedQuotation = {
    id: 'q-cmp-contract',
    quotationNumber: 'QT-2026-9099',
    date: '2026-06-01',
    validityDays: 15,
    clientName: 'عميل تجريبي',
    clientPhone: '0599000000',
    clientAddress: 'الخليل - فلسطين',
    projectName: 'مشروع اختبار',
    taxMode: 'inclusive',
    discount: 0,
    notes: '',
    status: 'approved',
    isComparisonOffer: true,
    comparisonOffers: [withBosAndTax],
    items: extracted,
    updatedAt: '2026-06-01T00:00:00Z',
  };
  const draft = buildContractDraftFromQuotation(quote, 16, undefined, configuratorInventoryFixture);
  assert.ok(draft.items.some((w) => w.productId === 'cfg-inv-10-hv'));
  assert.ok(draft.items.some((w) => w.productId === 'cfg-bos-spd'));
  assert.ok(draft.items.some((w) => w.productId === 'bos-cust-labor'));

  // Custom non-inventory BOS items (bos-*) remain visible in quote/contract lines without creating fake warehouse reservations
  const reservations = buildContractReservationsForState(
    'c-cmp-test',
    {
      selectedItems: [],
      selectedWarehouseProducts: draft.items.map((qi) => ({
        productId: qi.productId || '',
        name: qi.name,
        unit: qi.unit || 'قطعة',
        qty: qi.qty,
        unitCostPrice: qi.costPriceSnapshot || qi.price,
        unitSellingPrice: qi.price,
      })),
    },
    configuratorInventoryFixture,
    []
  );
  assert.ok(reservations.some((r) => r.productId === 'cfg-inv-10-hv'));
  assert.ok(reservations.some((r) => r.productId === 'cfg-bos-spd'));
  assert.equal(
    reservations.some((r) => r.productId === 'bos-cust-labor'),
    false
  );
});

// =========================================================
// Phase 1 Security, RBAC & Model Configuration Tests
// =========================================================

interface MockUserSpec {
  email: string;
  role: 'user' | 'viewer' | 'editor' | 'admin' | 'super_admin';
  emailVerified?: boolean;
  disabled?: boolean;
}

const TOKEN_USERS: Record<string, MockUserSpec> = {
  'test-token-basic-user-0001': { email: 'guest-account@example.com', role: 'user', emailVerified: true },
  'test-token-viewer-role-0002': { email: 'viewer.staff@example.com', role: 'viewer', emailVerified: true },
  'test-token-editor-role-0003': { email: 'editor.staff@example.com', role: 'editor', emailVerified: true },
  'test-token-admin-role-0004': { email: 'admin.staff@example.com', role: 'admin', emailVerified: true },
  'test-token-unverified-0005': { email: 'unverified.staff@example.com', role: 'admin', emailVerified: false },
};

function snapshotCacheFiles(relPaths: string[]): Array<{ abs: string; content: string | null }> {
  return relPaths.map((rel) => {
    const abs = path.resolve(process.cwd(), rel);
    return {
      abs,
      content: fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null,
    };
  });
}

function restoreCacheFiles(snaps: Array<{ abs: string; content: string | null }>): void {
  for (const snap of snaps) {
    if (snap.content === null) {
      if (fs.existsSync(snap.abs)) fs.unlinkSync(snap.abs);
    } else {
      fs.mkdirSync(path.dirname(snap.abs), { recursive: true });
      fs.writeFileSync(snap.abs, snap.content, 'utf8');
    }
  }
}

function createMockVercelRes() {
  const headers: Record<string, string> = {};
  let statusCode = 200;
  let body: any = null;
  const res = {
    setHeader(name: string, val: string) {
      headers[name.toLowerCase()] = val;
      return res;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: any) {
      body = payload;
      return res;
    },
    get statusCode() {
      return statusCode;
    },
    get body() {
      return body;
    },
    get headers() {
      return headers;
    },
  };
  return res;
}

test('Gemini model chain reads env overrides cleanly and never defaults to retired experimental models', () => {
  const prevPrimary = process.env.GEMINI_MODEL;
  const prevFallback = process.env.GEMINI_FALLBACK_MODEL;
  const prevFallbacks = process.env.GEMINI_FALLBACK_MODELS;
  try {
    delete process.env.GEMINI_MODEL;
    delete process.env.GEMINI_FALLBACK_MODEL;
    delete process.env.GEMINI_FALLBACK_MODELS;

    assert.equal(resolveGeminiPrimaryModel(), DEFAULT_GEMINI_PRIMARY_MODEL);
    assert.deepEqual(resolveGeminiFallbackModels(), [DEFAULT_GEMINI_FALLBACK_MODEL]);
    assert.deepEqual(resolveGeminiModelChain(), [
      DEFAULT_GEMINI_PRIMARY_MODEL,
      DEFAULT_GEMINI_FALLBACK_MODEL,
    ]);
    assert.equal(resolveGeminiModelChain().includes('gemini-3.1-flash-lite'), false);

    process.env.GEMINI_MODEL = 'gemini-custom-primary';
    process.env.GEMINI_FALLBACK_MODELS = 'gemini-fallback-a, gemini-custom-primary, gemini-fallback-b';
    assert.equal(resolveGeminiPrimaryModel(), 'gemini-custom-primary');
    assert.deepEqual(resolveGeminiFallbackModels(), ['gemini-fallback-a', 'gemini-fallback-b']);
    assert.deepEqual(resolveGeminiModelChain(), [
      'gemini-custom-primary',
      'gemini-fallback-a',
      'gemini-fallback-b',
    ]);
  } finally {
    if (prevPrimary === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = prevPrimary;
    if (prevFallback === undefined) delete process.env.GEMINI_FALLBACK_MODEL;
    else process.env.GEMINI_FALLBACK_MODEL = prevFallback;
    if (prevFallbacks === undefined) delete process.env.GEMINI_FALLBACK_MODELS;
    else process.env.GEMINI_FALLBACK_MODELS = prevFallbacks;
  }
});

test('Express API enforces Firebase auth & RBAC on AI, image, log, and internal ERP routes and supports Gemini fallback', async () => {
  const cacheSnaps = snapshotCacheFiles([
    '.cache/ai-logs.json',
    '.cache/ai-usage-logs.json',
    '.cache/inventory-api-state.json',
  ]);
  const prevDisableListen = process.env.RAWAFID_DISABLE_AUTO_LISTEN;
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const prevGeminiModel = process.env.GEMINI_MODEL;
  const prevGeminiFallbacks = process.env.GEMINI_FALLBACK_MODELS;
  const originalFetch = globalThis.fetch;

  process.env.RAWAFID_DISABLE_AUTO_LISTEN = 'true';
  process.env.GEMINI_API_KEY = 'AIzaSyTestFakeCredentialTokenForUnitSuite1234';
  process.env.GEMINI_MODEL = 'gemini-primary-test-model';
  process.env.GEMINI_FALLBACK_MODELS = 'gemini-fallback-test-model';

  const geminiCalledModels: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    if (url.startsWith('http://127.0.0.1:') || url.startsWith('http://localhost:')) {
      return originalFetch(input, init);
    }

    if (url.includes('identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      const parsed = JSON.parse(String(init?.body || '{}')) as { idToken?: string };
      const spec = parsed.idToken ? TOKEN_USERS[parsed.idToken] : undefined;
      if (!spec) {
        return new Response(JSON.stringify({ error: { message: 'INVALID_ID_TOKEN' } }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          users: [
            {
              localId: `uid-${spec.role}`,
              email: spec.email,
              emailVerified: spec.emailVerified ?? true,
              displayName: `Test ${spec.role}`,
              disabled: spec.disabled ?? false,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('firestore.googleapis.com/v1/') && url.includes('/documents/user_directory/')) {
      const encodedEmail = url.split('/documents/user_directory/')[1]?.split('?')[0] || '';
      const targetEmail = decodeURIComponent(encodedEmail).toLowerCase();
      const matched = Object.values(TOKEN_USERS).find((u) => u.email.toLowerCase() === targetEmail);
      return new Response(
        JSON.stringify({
          fields: {
            role: { stringValue: matched?.role || 'user' },
            status: { stringValue: 'active' },
            fullName: { stringValue: `Test ${matched?.role || 'user'}` },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('api.openverse.org/')) {
      return new Response(
        JSON.stringify({
          results: [
            {
              url: 'https://images.example.com/deye-inverter.jpg',
              thumbnail: 'https://images.example.com/deye-inverter-thumb.jpg',
              title: 'Deye Hybrid Inverter',
              width: 800,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('commons.wikimedia.org/')) {
      return new Response(JSON.stringify({ query: { pages: {} } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    if (url.includes('image.pollinations.ai/')) {
      const jpegBytes = new Uint8Array(1024).fill(0xab);
      jpegBytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10], 0);
      return new Response(jpegBytes, {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      });
    }

    if (url.includes('generativelanguage.googleapis.com/')) {
      if (url.includes('/models?') || url.endsWith('/models')) {
        return new Response(
          JSON.stringify({
            models: [
              { name: 'models/gemini-primary-test-model', supportedActions: ['generateContent'] },
              { name: 'models/gemini-fallback-test-model', supportedActions: ['generateContent'] },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      const modelMatch = url.match(/models\/([^/:?]+)/);
      const modelName = modelMatch?.[1] || 'unknown';
      geminiCalledModels.push(modelName);
      if (modelName === 'gemini-primary-test-model') {
        return new Response(
          JSON.stringify({ error: { code: 404, message: 'Model unavailable', status: 'NOT_FOUND' } }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const isFinancial = String(init?.body || '').includes('executiveSummary');
      const jsonPayload = isFinancial
        ? {
            executiveSummary: 'السيولة مستقرة مع هامش ربح إيجابي.',
            cashFlowHealthScore: 82,
            cashFlowAssessment: 'التدفق النقدي جيد ومستقر.',
            profitMarginInsights: [
              { title: 'تحسين هامش العواكس', detail: 'ضبط خصومات الجملة.', estimatedImpact: '+3%' },
            ],
            inventoryOptimization: [
              { itemOrCategory: 'الألواح', action: 'إعادة طلب', reason: 'حركة بيع مرتفعة' },
            ],
            sevenDayActionPlan: ['مراجعة فواتير الموردين المستحقة'],
          }
        : {
            englishPhotoPrompt: 'clean commercial studio photo of hybrid solar inverter on dark background',
            suggestedSpecsAr: 'عاكس هجين عالي الكفاءة بقدرة 10 كيلوواط',
          };

      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: { parts: [{ text: JSON.stringify(jsonPayload) }] },
              finishReason: 'STOP',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    throw new Error(`Unexpected external fetch during test: ${url}`);
  }) as typeof globalThis.fetch;

  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const reqJson = async (
    route: string,
    method: 'GET' | 'POST',
    token?: string,
    payload?: Record<string, unknown>
  ) => {
    const resp = await fetch(`${baseUrl}${route}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}),
    });
    const data = await resp.json().catch(() => ({}));
    return { status: resp.status, data };
  };

  try {
    // 1. /api/health returns ok without leaking keySource or raw error detail
    const healthRes = await reqJson('/api/health', 'GET');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.data.ok, true);
    assert.equal('keySource' in (healthRes.data.aiMonitor || {}), false);

    // 2. Unauthenticated requests -> 401 across all secured endpoints
    for (const [method, route, body] of [
      ['GET', '/api/ai/logs'],
      ['POST', '/api/ai/logs', { provider: 'local', status: 'fallback', responseTime: 10 }],
      ['GET', '/api/ai/usage-logs'],
      ['POST', '/api/ai/usage-logs', { requestCount: 1, charCount: 10, status: 'success', provider: 'gemini-free-tier', mode: 'chat' }],
      ['POST', '/api/products/search-image', { name: 'Deye 10kW', category: 'inverters' }],
      ['POST', '/api/ai/generate-product-image', { name: 'Deye 10kW', category: 'inverters' }],
      ['POST', '/api/ai/financial-consultant', { focusArea: 'all', currency: 'ILS' }],
      ['GET', '/api/suppliers'],
      ['GET', '/api/products'],
      ['GET', '/api/products/mts-inv-5k/price-history'],
    ] as const) {
      const r = await reqJson(route, method, undefined, body ? { ...body } : undefined);
      assert.equal(r.status, 401, `Expected 401 for unauthenticated ${method} ${route}`);
    }

    // Unverified email token -> 401
    const unverifiedRes = await reqJson('/api/ai/financial-consultant', 'POST', 'test-token-unverified-0005', {});
    assert.equal(unverifiedRes.status, 401);

    // 3. Insufficient role -> 403
    assert.equal((await reqJson('/api/products', 'GET', 'test-token-basic-user-0001')).status, 403);
    assert.equal((await reqJson('/api/ai/logs', 'POST', 'test-token-basic-user-0001', { provider: 'local' })).status, 403);
    assert.equal((await reqJson('/api/ai/logs', 'GET', 'test-token-viewer-role-0002')).status, 403);
    assert.equal((await reqJson('/api/ai/usage-logs', 'GET', 'test-token-editor-role-0003')).status, 403);
    assert.equal(
      (await reqJson('/api/products/search-image', 'POST', 'test-token-viewer-role-0002', { name: 'Panel' })).status,
      403
    );
    assert.equal(
      (await reqJson('/api/ai/generate-product-image', 'POST', 'test-token-viewer-role-0002', { name: 'Panel' })).status,
      403
    );
    assert.equal(
      (await reqJson('/api/ai/financial-consultant', 'POST', 'test-token-editor-role-0003', { focusArea: 'all' })).status,
      403
    );

    // 4. Viewer authorized reads and pinned-identity log writes -> 200
    const productsRes = await reqJson('/api/products', 'GET', 'test-token-viewer-role-0002');
    assert.equal(productsRes.status, 200);
    assert.equal(productsRes.data.ok, true);

    const suppliersRes = await reqJson('/api/suppliers', 'GET', 'test-token-viewer-role-0002');
    assert.equal(suppliersRes.status, 200);
    assert.equal(suppliersRes.data.ok, true);

    const logWriteRes = await reqJson('/api/ai/logs', 'POST', 'test-token-viewer-role-0002', {
      provider: 'gemini',
      status: 'success',
      responseTime: 42,
      userId: 'spoofed-someone-else@evil.com',
    });
    assert.equal(logWriteRes.status, 200);
    assert.equal(logWriteRes.data.log.userId, 'viewer.staff@example.com');

    const usageWriteRes = await reqJson('/api/ai/usage-logs', 'POST', 'test-token-viewer-role-0002', {
      userLabel: 'spoofed-label@evil.com',
      requestCount: 1,
      charCount: 30,
      status: 'success',
      provider: 'gemini-free-tier',
      mode: 'chat',
    });
    assert.equal(usageWriteRes.status, 200);
    assert.equal(usageWriteRes.data.log.userLabel, 'viewer.staff@example.com');

    // 5. Editor authorized image search & AI product image generation (with Gemini primary->fallback)
    const searchRes = await reqJson('/api/products/search-image', 'POST', 'test-token-editor-role-0003', {
      name: 'Deye 10kW',
      brand: 'Deye',
      category: 'inverters',
    });
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.data.ok, true);
    assert.ok(Array.isArray(searchRes.data.candidates) && searchRes.data.candidates.length > 0);

    const genImgRes = await reqJson('/api/ai/generate-product-image', 'POST', 'test-token-editor-role-0003', {
      name: 'Deye 10kW Hybrid',
      brand: 'Deye',
      category: 'inverters',
    });
    assert.equal(genImgRes.status, 200);
    assert.ok(String(genImgRes.data.imageUrl || '').startsWith('data:image/jpeg;base64,'));
    assert.equal(genImgRes.data.provider, 'gemini+pollinations-flux');

    // 6. Admin authorized log reads & financial consultant with Gemini fallback chain verification
    const adminLogsRes = await reqJson('/api/ai/logs', 'GET', 'test-token-admin-role-0004');
    assert.equal(adminLogsRes.status, 200);
    assert.ok(Array.isArray(adminLogsRes.data.logs));

    const adminUsageRes = await reqJson('/api/ai/usage-logs', 'GET', 'test-token-admin-role-0004');
    assert.equal(adminUsageRes.status, 200);
    assert.ok(Array.isArray(adminUsageRes.data.logs));

    clearGeminiModelVerificationCacheForTests();
    geminiCalledModels.length = 0;
    const finRes = await reqJson('/api/ai/financial-consultant', 'POST', 'test-token-admin-role-0004', {
      focusArea: 'all',
      currency: 'ILS',
      metrics: { totalRevenueIls: 50000, netCashFlowIls: 12000 },
    });
    assert.equal(finRes.status, 200);
    assert.equal(finRes.data.modelUsed, 'gemini-fallback-test-model');
    assert.deepEqual(geminiCalledModels, ['gemini-primary-test-model', 'gemini-fallback-test-model']);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    globalThis.fetch = originalFetch;
    if (prevDisableListen === undefined) delete process.env.RAWAFID_DISABLE_AUTO_LISTEN;
    else process.env.RAWAFID_DISABLE_AUTO_LISTEN = prevDisableListen;
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;
    if (prevGeminiModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = prevGeminiModel;
    if (prevGeminiFallbacks === undefined) delete process.env.GEMINI_FALLBACK_MODELS;
    else process.env.GEMINI_FALLBACK_MODELS = prevGeminiFallbacks;
    restoreCacheFiles(cacheSnaps);
  }
});

test('Vercel serverless handlers enforce Firebase auth & RBAC and sanitize /api/health', async () => {
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const originalFetch = globalThis.fetch;
  resetRateLimiterForTests();
  clearGeminiModelVerificationCacheForTests();
  process.env.GEMINI_API_KEY = 'AIzaSyTestFakeCredentialTokenForUnitSuite1234';

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    if (url.includes('identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      const parsed = JSON.parse(String(init?.body || '{}')) as { idToken?: string };
      const spec = parsed.idToken ? TOKEN_USERS[parsed.idToken] : undefined;
      if (!spec) {
        return new Response(JSON.stringify({ error: { message: 'INVALID_ID_TOKEN' } }), { status: 400 });
      }
      return new Response(
        JSON.stringify({
          users: [
            {
              localId: `uid-${spec.role}`,
              email: spec.email,
              emailVerified: spec.emailVerified ?? true,
              displayName: `Test ${spec.role}`,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('firestore.googleapis.com/v1/') && url.includes('/documents/user_directory/')) {
      const encodedEmail = url.split('/documents/user_directory/')[1]?.split('?')[0] || '';
      const targetEmail = decodeURIComponent(encodedEmail).toLowerCase();
      const matched = Object.values(TOKEN_USERS).find((u) => u.email.toLowerCase() === targetEmail);
      return new Response(
        JSON.stringify({ fields: { role: { stringValue: matched?.role || 'user' }, status: { stringValue: 'active' } } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('api.openverse.org/')) {
      return new Response(
        JSON.stringify({
          results: [{ url: 'https://images.example.com/panel.jpg', thumbnail: 'https://images.example.com/panel-t.jpg', width: 800 }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('commons.wikimedia.org/')) {
      return new Response(JSON.stringify({ query: { pages: {} } }), { status: 200 });
    }

    if (url.includes('image.pollinations.ai/')) {
      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), {
        status: 200,
        headers: { 'Content-Type': 'image/jpeg' },
      });
    }

    if (url.includes('generativelanguage.googleapis.com/')) {
      if (url.includes('/models?') || url.endsWith('/models')) {
        return new Response(
          JSON.stringify({
            models: [
              { name: 'models/gemini-4-hydrogen', supportedActions: ['generateContent'] },
              { name: 'models/gemini-3.5-flash-lite', supportedActions: ['generateContent'] },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      englishPhotoPrompt: 'clean studio photo of solar panel',
                      suggestedSpecsAr: 'لوح شمسي أحادي البلورة',
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    throw new Error(`Unexpected external fetch in Vercel test: ${url}`);
  }) as typeof globalThis.fetch;

  try {
    // Health handler hides keySource
    const healthRes = createMockVercelRes();
    await vercelHealthHandler({}, healthRes);
    assert.equal(healthRes.statusCode, 200);
    assert.equal(healthRes.body.ok, true);
    assert.equal('keySource' in (healthRes.body.aiMonitor || {}), false);

    // Search image: 401 unauthenticated, 403 viewer, 200 editor
    const s401 = createMockVercelRes();
    await vercelSearchImageHandler({ method: 'POST', headers: {}, body: { name: 'Jinko 620W' } }, s401);
    assert.equal(s401.statusCode, 401);

    const s403 = createMockVercelRes();
    await vercelSearchImageHandler(
      { method: 'POST', headers: { authorization: 'Bearer test-token-viewer-role-0002' }, body: { name: 'Jinko 620W' } },
      s403
    );
    assert.equal(s403.statusCode, 403);

    const s200 = createMockVercelRes();
    await vercelSearchImageHandler(
      { method: 'POST', headers: { authorization: 'Bearer test-token-editor-role-0003' }, body: { name: 'Jinko 620W' } },
      s200
    );
    assert.equal(s200.statusCode, 200);
    assert.equal(s200.body.ok, true);

    // Generate product image: 401 unauthenticated, 403 viewer, 200 editor
    const g401 = createMockVercelRes();
    await vercelGenerateProductImageHandler({ method: 'POST', headers: {}, body: { name: 'Jinko 620W' } }, g401);
    assert.equal(g401.statusCode, 401);

    const g403 = createMockVercelRes();
    await vercelGenerateProductImageHandler(
      { method: 'POST', headers: { authorization: 'Bearer test-token-viewer-role-0002' }, body: { name: 'Jinko 620W' } },
      g403
    );
    assert.equal(g403.statusCode, 403);

    const g200 = createMockVercelRes();
    await vercelGenerateProductImageHandler(
      { method: 'POST', headers: { authorization: 'Bearer test-token-editor-role-0003' }, body: { name: 'Jinko 620W', category: 'panels' } },
      g200
    );
    assert.equal(g200.statusCode, 200);
    assert.ok(String(g200.body.imageUrl || '').startsWith('data:image/jpeg;base64,'));
  } finally {
    globalThis.fetch = originalFetch;
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;
  }
});

// =========================================================
// Phase 1.1 Production Readiness Verification Tests
// =========================================================

test('Gemini runtime model verification rejects deprecated/invalid models and selects live-supported models', async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  const prevPrimary = process.env.GEMINI_MODEL;
  const prevFallbacks = process.env.GEMINI_FALLBACK_MODELS;
  const originalFetch = globalThis.fetch;

  clearGeminiModelVerificationCacheForTests();
  try {
    // 1. Deprecated models blocked synchronously even if placed in env
    process.env.GEMINI_MODEL = 'gemini-1.5-flash';
    process.env.GEMINI_FALLBACK_MODELS = 'gemini-2.0-flash, gemini-3.1-flash-lite, gemini-3.5-flash-lite';
    assert.equal(isDeprecatedGeminiModelId('gemini-1.5-flash'), true);
    assert.equal(resolveGeminiPrimaryModel(), DEFAULT_GEMINI_PRIMARY_MODEL);
    assert.deepEqual(resolveGeminiFallbackModels(), ['gemini-3.5-flash-lite']);

    // 2. Live API verification drops unsupported bogus model and keeps verified live model
    process.env.GEMINI_API_KEY = 'AIzaSyTestFakeCredentialTokenForUnitSuite1234';
    process.env.GEMINI_MODEL = 'gemini-nonexistent-99';
    process.env.GEMINI_FALLBACK_MODELS = 'gemini-fallback-test-model';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('generativelanguage.googleapis.com/') && url.includes('/models')) {
        return new Response(
          JSON.stringify({
            models: [
              {
                name: 'models/gemini-fallback-test-model',
                supportedActions: ['generateContent'],
              },
              {
                name: 'models/gemini-embedding-2',
                supportedActions: ['embedContent'],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      throw new Error(`Unexpected fetch during model verification test: ${url}`);
    }) as typeof globalThis.fetch;

    const summary = await verifyConfiguredGeminiModels({ forceRefresh: true });
    assert.equal(summary.status, 'partial');
    assert.deepEqual(summary.verifiedModels, ['gemini-fallback-test-model']);
    assert.ok(summary.rejectedModels.includes('gemini-nonexistent-99'));

    const chain = await resolveVerifiedGeminiModelChain();
    assert.deepEqual(chain, ['gemini-fallback-test-model']);

    // 3. /api/health?verifyModels=1 exposes sanitized modelVerification & rateLimiterBackend
    const hRes = createMockVercelRes();
    await vercelHealthHandler({ query: { verifyModels: '1' } }, hRes);
    assert.equal(hRes.statusCode, 200);
    assert.equal(hRes.body.rateLimiterBackend, 'in-memory-instance');
    assert.equal(hRes.body.aiMonitor.modelVerification.status, 'partial');
    assert.equal('keySource' in (hRes.body.aiMonitor || {}), false);
  } finally {
    clearGeminiModelVerificationCacheForTests();
    globalThis.fetch = originalFetch;
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
    if (prevPrimary === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = prevPrimary;
    if (prevFallbacks === undefined) delete process.env.GEMINI_FALLBACK_MODELS;
    else process.env.GEMINI_FALLBACK_MODELS = prevFallbacks;
  }
});

test('Distributed rate limiter enforces limits in-memory and via Upstash Redis REST when configured', async () => {
  const prevUrl = process.env.UPSTASH_REDIS_REST_URL;
  const prevToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const originalFetch = globalThis.fetch;

  resetRateLimiterForTests();
  try {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    assert.equal(getRateLimiterBackendMode(), 'in-memory-instance');

    const mem1 = await checkDistributedFixedWindow({
      namespace: 'unit-mem',
      key: 'user-a',
      maxHits: 2,
      windowMs: 60_000,
    });
    assert.equal(mem1.allowed, true);
    assert.equal(mem1.backend, 'in-memory-instance');

    const mem2 = await checkDistributedFixedWindow({
      namespace: 'unit-mem',
      key: 'user-a',
      maxHits: 2,
      windowMs: 60_000,
    });
    assert.equal(mem2.allowed, true);

    const mem3 = await checkDistributedFixedWindow({
      namespace: 'unit-mem',
      key: 'user-a',
      maxHits: 2,
      windowMs: 60_000,
    });
    assert.equal(mem3.allowed, false);

    // Mock Upstash Redis REST pipeline
    process.env.UPSTASH_REDIS_REST_URL = 'https://mock-upstash.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'mock-upstash-token-secret';
    assert.equal(getRateLimiterBackendMode(), 'upstash-redis-rest');

    let upstashCounter = 0;
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('https://mock-upstash.upstash.io/set/')) {
        return new Response(JSON.stringify({ result: 'OK' }), { status: 200 });
      }
      if (url.startsWith('https://mock-upstash.upstash.io/pipeline')) {
        upstashCounter += 1;
        return new Response(JSON.stringify([{ result: upstashCounter }, { result: 1 }]), {
          status: 200,
        });
      }
      throw new Error(`Unexpected fetch in rateLimiter test: ${url}`);
    }) as typeof globalThis.fetch;

    const u1 = await checkDistributedFixedWindow({
      namespace: 'unit-redis',
      key: 'user-b',
      maxHits: 1,
      windowMs: 60_000,
      cooldownMs: 2000,
    });
    assert.equal(u1.allowed, true);
    assert.equal(u1.backend, 'upstash-redis-rest');

    const u2 = await checkDistributedFixedWindow({
      namespace: 'unit-redis',
      key: 'user-b',
      maxHits: 1,
      windowMs: 60_000,
      cooldownMs: 2000,
    });
    assert.equal(u2.allowed, false);
    assert.equal(u2.backend, 'upstash-redis-rest');
  } finally {
    resetRateLimiterForTests();
    globalThis.fetch = originalFetch;
    if (prevUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL;
    else process.env.UPSTASH_REDIS_REST_URL = prevUrl;
    if (prevToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN;
    else process.env.UPSTASH_REDIS_REST_TOKEN = prevToken;
  }
});

test('All new Vercel serverless handlers enforce RBAC, Firestore REST persistence, and AI fallback cleanly', async () => {
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const prevGeminiModel = process.env.GEMINI_MODEL;
  const prevGeminiFallbacks = process.env.GEMINI_FALLBACK_MODELS;
  const originalFetch = globalThis.fetch;

  clearGeminiModelVerificationCacheForTests();
  clearEnergyConsultantCacheForTests();
  resetGuardQuotaForTests();
  resetRateLimiterForTests();

  process.env.GEMINI_API_KEY = 'AIzaSyTestFakeCredentialTokenForUnitSuite1234';
  process.env.GEMINI_MODEL = 'gemini-primary-test-model';
  process.env.GEMINI_FALLBACK_MODELS = 'gemini-fallback-test-model';

  const firestoreAuditCommits: Array<any> = [];
  const firestoreAiLogs: Array<Record<string, any>> = [];
  const firestoreAiUsageLogs: Array<Record<string, any>> = [];
  const firestoreKbStore = new Map<string, { fields: Record<string, any> }>([
    [
      'kb-pub-1',
      {
        fields: {
          id: { stringValue: 'kb-pub-1' },
          workspaceId: { stringValue: 'rawafid-main' },
          category: { stringValue: 'deye' },
          title: { stringValue: 'مقال منشور' },
          content: { stringValue: 'محتوى منشور حول إنفرترات Deye.' },
          keywords: { arrayValue: { values: [{ stringValue: 'deye' }] } },
          isPublished: { booleanValue: true },
          sortOrder: { integerValue: '10' },
          createdAt: { timestampValue: '2026-01-01T00:00:00Z' },
        },
      },
    ],
    [
      'kb-draft-2',
      {
        fields: {
          id: { stringValue: 'kb-draft-2' },
          workspaceId: { stringValue: 'rawafid-main' },
          category: { stringValue: 'faq' },
          title: { stringValue: 'مسودة غير منشورة' },
          content: { stringValue: 'محتوى داخلي للمحررين فقط.' },
          keywords: { arrayValue: { values: [{ stringValue: 'draft' }] } },
          isPublished: { booleanValue: false },
          sortOrder: { integerValue: '20' },
          createdAt: { timestampValue: '2026-01-01T00:00:00Z' },
        },
      },
    ],
  ]);

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

    if (url.includes('identitytoolkit.googleapis.com/v1/accounts:lookup')) {
      const parsed = JSON.parse(String(init?.body || '{}')) as { idToken?: string };
      const spec = parsed.idToken ? TOKEN_USERS[parsed.idToken] : undefined;
      if (!spec) {
        return new Response(JSON.stringify({ error: { message: 'INVALID_ID_TOKEN' } }), { status: 400 });
      }
      return new Response(
        JSON.stringify({
          users: [
            {
              localId: `uid-${spec.role}`,
              email: spec.email,
              emailVerified: spec.emailVerified ?? true,
              displayName: `Test ${spec.role}`,
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('firestore.googleapis.com/v1/') && url.includes('/documents/user_directory/')) {
      const encodedEmail = url.split('/documents/user_directory/')[1]?.split('?')[0] || '';
      const targetEmail = decodeURIComponent(encodedEmail).toLowerCase();
      const matched = Object.values(TOKEN_USERS).find((u) => u.email.toLowerCase() === targetEmail);
      return new Response(
        JSON.stringify({ fields: { role: { stringValue: matched?.role || 'user' }, status: { stringValue: 'active' } } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (url.includes('firestore.googleapis.com/v1/') && url.includes(':runQuery')) {
      const parsed = JSON.parse(String(init?.body || '{}')) as {
        structuredQuery?: { from?: Array<{ collectionId?: string }>; where?: any };
      };
      const col = parsed.structuredQuery?.from?.[0]?.collectionId;
      if (col === 'ai_logs') {
        return new Response(
          JSON.stringify(
            firestoreAiLogs.map((fields) => ({ document: { fields } }))
          ),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (col === 'ai_usage_logs') {
        return new Response(
          JSON.stringify(
            firestoreAiUsageLogs.map((fields) => ({ document: { fields } }))
          ),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (col === 'solar_knowledge_base') {
        const onlyPublished = Boolean(parsed.structuredQuery?.where);
        const rows = Array.from(firestoreKbStore.values()).filter((doc) =>
          onlyPublished ? doc.fields.isPublished?.booleanValue === true : true
        );
        return new Response(
          JSON.stringify(rows.map((document) => ({ document }))),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
    }

    if (url.includes('firestore.googleapis.com/v1/') && url.includes(':commit')) {
      const parsed = JSON.parse(String(init?.body || '{}')) as { writes?: Array<any> };
      for (const write of parsed.writes || []) {
        const docName = String(write?.update?.name || write?.delete || '');
        if (docName.includes('/erp_audit_logs/')) {
          firestoreAuditCommits.push(write.update?.fields || {});
        } else if (docName.includes('/ai_logs/')) {
          firestoreAiLogs.unshift(write.update?.fields || {});
        } else if (docName.includes('/ai_usage_logs/')) {
          firestoreAiUsageLogs.unshift(write.update?.fields || {});
        } else if (docName.includes('/solar_knowledge_base/')) {
          const id = docName.split('/').pop() || '';
          if (write.delete) {
            firestoreKbStore.delete(id);
          } else if (write.update?.fields) {
            firestoreKbStore.set(id, {
              fields: {
                ...write.update.fields,
                createdAt:
                  write.update.fields.createdAt || { timestampValue: '2026-06-01T00:00:00Z' },
              },
            });
          }
        }
      }
      return new Response(JSON.stringify({ commitResults: [] }), { status: 200 });
    }

    if (
      url.includes('firestore.googleapis.com/v1/') &&
      url.includes('/documents/solar_knowledge_base/') &&
      init?.method === 'DELETE'
    ) {
      const targetId = decodeURIComponent(url.split('/documents/solar_knowledge_base/')[1] || '');
      firestoreKbStore.delete(targetId);
      return new Response(JSON.stringify({}), { status: 200 });
    }

    if (url.includes('generativelanguage.googleapis.com/')) {
      if (url.includes('/models?') || url.endsWith('/models')) {
        return new Response(
          JSON.stringify({
            models: [
              {
                name: 'models/gemini-primary-test-model',
                supportedActions: ['generateContent'],
              },
              {
                name: 'models/gemini-fallback-test-model',
                supportedActions: ['generateContent'],
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      const modelMatch = url.match(/models\/([^/:?]+)/);
      const modelName = modelMatch?.[1] || '';
      if (modelName === 'gemini-primary-test-model') {
        return new Response(
          JSON.stringify({ error: { code: 404, message: 'Model not found', status: 'NOT_FOUND' } }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const bodyText = String(init?.body || '');
      const isFinancial = bodyText.includes('executiveSummary');
      const payload = isFinancial
        ? {
            executiveSummary: 'تحليل مالي مستقر عبر Vercel.',
            cashFlowHealthScore: 86,
            cashFlowAssessment: 'السيولة إيجابية.',
            profitMarginInsights: [
              { title: 'تحسين هامش الألواح', detail: 'تثبيت حد أدنى للربح.', estimatedImpact: '+2.5%' },
            ],
            inventoryOptimization: [
              { itemOrCategory: 'إنفرترات Deye', action: 'مراقبة الطلب', reason: 'دوران سريع' },
            ],
            sevenDayActionPlan: ['مراجعة الدفعات المستحقة'],
          }
        : {
            summary: 'تم اختيار منظومة هجينة 10kW مناسبة لاستهلاكك اليومي.',
            sections: [
              { title: 'تفاصيل التوصية', bullets: ['16 لوح Jinko', 'إنفرتر Deye 10kW'] },
            ],
          };

      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] }, finishReason: 'STOP' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }

    throw new Error(`Unexpected external fetch in Phase 1.1 Vercel suite: ${url}`);
  }) as typeof globalThis.fetch;

  try {
    // 1. /api/ai/financial-consultant: 401 unauth, 403 viewer & editor (writes audit log), 200 admin with fallback
    const f401 = createMockVercelRes();
    await vercelFinancialConsultantHandler({ method: 'POST', headers: {}, body: {} }, f401);
    assert.equal(f401.statusCode, 401);

    const f403Viewer = createMockVercelRes();
    await vercelFinancialConsultantHandler(
      { method: 'POST', headers: { authorization: 'Bearer test-token-viewer-role-0002' }, body: {} },
      f403Viewer
    );
    assert.equal(f403Viewer.statusCode, 403);

    const f403Editor = createMockVercelRes();
    await vercelFinancialConsultantHandler(
      { method: 'POST', headers: { authorization: 'Bearer test-token-editor-role-0003' }, body: {} },
      f403Editor
    );
    assert.equal(f403Editor.statusCode, 403);
    assert.equal(firestoreAuditCommits.length, 2);
    assert.equal(firestoreAuditCommits[0].operationType?.stringValue, 'permission_denied');

    const f200Admin = createMockVercelRes();
    await vercelFinancialConsultantHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer test-token-admin-role-0004' },
        body: { focusArea: 'all', currency: 'ILS', metrics: { totalRevenueIls: 100000 } },
      },
      f200Admin
    );
    assert.equal(f200Admin.statusCode, 200);
    assert.equal(f200Admin.body.modelUsed, 'gemini-fallback-test-model');
    assert.equal(f200Admin.body.cashFlowHealthScore, 86);

    // 2. /api/ai/logs: 401 unauth, 403 viewer GET, 200 viewer POST (pinned userId), 200 admin GET
    const l401 = createMockVercelRes();
    await vercelAiLogsHandler({ method: 'GET', headers: {} }, l401);
    assert.equal(l401.statusCode, 401);

    const l403User = createMockVercelRes();
    await vercelAiLogsHandler(
      { method: 'POST', headers: { authorization: 'Bearer test-token-basic-user-0001' }, body: { provider: 'local' } },
      l403User
    );
    assert.equal(l403User.statusCode, 403);

    const l403ViewerGet = createMockVercelRes();
    await vercelAiLogsHandler(
      { method: 'GET', headers: { authorization: 'Bearer test-token-viewer-role-0002' } },
      l403ViewerGet
    );
    assert.equal(l403ViewerGet.statusCode, 403);

    const l200Post = createMockVercelRes();
    await vercelAiLogsHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer test-token-viewer-role-0002' },
        body: { provider: 'gemini', status: 'success', responseTime: 125, userId: 'spoofed@evil.com' },
      },
      l200Post
    );
    assert.equal(l200Post.statusCode, 200);
    assert.equal(l200Post.body.log.userId, 'viewer.staff@example.com');

    const l200AdminGet = createMockVercelRes();
    await vercelAiLogsHandler(
      { method: 'GET', headers: { authorization: 'Bearer test-token-admin-role-0004' } },
      l200AdminGet
    );
    assert.equal(l200AdminGet.statusCode, 200);
    assert.equal(l200AdminGet.body.logs.length, 1);

    // 3. /api/ai/usage-logs: 401 unauth, 403 editor GET, 200 viewer POST, 200 admin GET
    const u401 = createMockVercelRes();
    await vercelAiUsageLogsHandler({ method: 'POST', headers: {}, body: {} }, u401);
    assert.equal(u401.statusCode, 401);

    const u403Editor = createMockVercelRes();
    await vercelAiUsageLogsHandler(
      { method: 'GET', headers: { authorization: 'Bearer test-token-editor-role-0003' } },
      u403Editor
    );
    assert.equal(u403Editor.statusCode, 403);

    const u200Post = createMockVercelRes();
    await vercelAiUsageLogsHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer test-token-viewer-role-0002' },
        body: {
          userLabel: 'spoofed@evil.com',
          requestCount: 1,
          charCount: 45,
          status: 'success',
          provider: 'gemini-free-tier',
          mode: 'chat',
        },
      },
      u200Post
    );
    assert.equal(u200Post.statusCode, 200);
    assert.equal(u200Post.body.log.userLabel, 'viewer.staff@example.com');

    const u200AdminGet = createMockVercelRes();
    await vercelAiUsageLogsHandler(
      { method: 'GET', headers: { authorization: 'Bearer test-token-admin-role-0004' } },
      u200AdminGet
    );
    assert.equal(u200AdminGet.statusCode, 200);
    assert.equal(u200AdminGet.body.logs.length, 1);

    // 4. /api/ai/knowledge-base & /api/ai/knowledge-base/[id]
    const kbAnonGet = createMockVercelRes();
    await vercelKnowledgeBaseHandler({ method: 'GET', headers: {} }, kbAnonGet);
    assert.equal(kbAnonGet.statusCode, 200);
    assert.equal(kbAnonGet.body.articles.length, 1); // published only

    const kbEditorGet = createMockVercelRes();
    await vercelKnowledgeBaseHandler(
      { method: 'GET', headers: { authorization: 'Bearer test-token-editor-role-0003' } },
      kbEditorGet
    );
    assert.equal(kbEditorGet.statusCode, 200);
    assert.equal(kbEditorGet.body.articles.length, 2); // published + draft

    const kb403Viewer = createMockVercelRes();
    await vercelKnowledgeBaseHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer test-token-viewer-role-0002' },
        body: { article: { id: 'kb-new', title: 'Test', content: 'Content' } },
      },
      kb403Viewer
    );
    assert.equal(kb403Viewer.statusCode, 403);

    const kbEditorSave = createMockVercelRes();
    await vercelKnowledgeBaseHandler(
      {
        method: 'POST',
        headers: { authorization: 'Bearer test-token-editor-role-0003' },
        body: {
          article: {
            id: 'kb-pub-1',
            category: 'deye',
            title: 'مقال محدث',
            content: 'محتوى محدث حول إنفرترات Deye.',
            isPublished: true,
            sortOrder: 5,
          },
        },
      },
      kbEditorSave
    );
    assert.equal(kbEditorSave.statusCode, 200);
    assert.equal(kbEditorSave.body.articles[0].title, 'مقال محدث');

    const kbDel403 = createMockVercelRes();
    await vercelKnowledgeBaseDeleteHandler(
      {
        method: 'DELETE',
        headers: { authorization: 'Bearer test-token-editor-role-0003' },
        query: { id: 'kb-draft-2' },
      },
      kbDel403
    );
    assert.equal(kbDel403.statusCode, 403);

    const kbDel200 = createMockVercelRes();
    await vercelKnowledgeBaseDeleteHandler(
      {
        method: 'DELETE',
        headers: { authorization: 'Bearer test-token-admin-role-0004' },
        query: { id: 'kb-draft-2' },
      },
      kbDel200
    );
    assert.equal(kbDel200.statusCode, 200);
    assert.equal(kbDel200.body.articles.some((a: any) => a.id === 'kb-draft-2'), false);

    // 5. /api/ai/energy-consultant on Vercel logs to Firestore & handles validation
    const ec400 = createMockVercelRes();
    await vercelEnergyConsultantHandler(
      { method: 'POST', headers: { host: 'rawafid.vercel.app' }, body: { question: 'hi' } },
      ec400
    );
    assert.equal(ec400.statusCode, 400);

    const ec200 = createMockVercelRes();
    await vercelEnergyConsultantHandler(
      {
        method: 'POST',
        headers: { host: 'rawafid.vercel.app' },
        body: {
          question: 'اشرح لي تفاصيل المنظومة المقترحة لمنزلي وكيفية الاستفادة منها؟',
          language: 'ar',
          mode: 'explain',
          calculatorContext: {
            systemType: 'hybrid',
            monthlyKwh: 900,
            estimatedKw: 10,
            panelsCount: 16,
            panelWatt: 620,
            recommendedInverter: 'Deye 10kW',
            batteryKwh: 20,
          },
          clientSessionId: 'guest_session_test_1234',
        },
      },
      ec200
    );
    assert.equal(ec200.statusCode, 200);
    assert.equal(ec200.body.providerId, 'gemini-free-tier');
    assert.ok(firestoreAiLogs.length >= 2);
    assert.ok(firestoreAiUsageLogs.length >= 2);
  } finally {
    clearGeminiModelVerificationCacheForTests();
    clearEnergyConsultantCacheForTests();
    resetGuardQuotaForTests();
    resetRateLimiterForTests();
    globalThis.fetch = originalFetch;
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;
    if (prevGeminiModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = prevGeminiModel;
    if (prevGeminiFallbacks === undefined) delete process.env.GEMINI_FALLBACK_MODELS;
    else process.env.GEMINI_FALLBACK_MODELS = prevGeminiFallbacks;
  }
});



