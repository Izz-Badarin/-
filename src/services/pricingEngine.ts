import {
  AppSettings,
  ContractCurrencyCode,
  Currency,
  CustomerPricingTier,
  DailySale,
  InstallationCalcRules,
  Invoice,
  LandedCostAllocationMethod,
  PricingCategoryKey,
  PricingComplianceEvaluation,
  PricingComplianceViolation,
  PricingMethod,
  PricingRuleSource,
  Product,
  QuotationComparisonOffer,
  RolePricingPermissionConfig,
  SavedContract,
  SavedQuotation,
  UserRole,
  CompanyPricingSettings,
} from '../types';

export function roundPricingMoney(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export function roundPricingPercent(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export const DEFAULT_INSTALLATION_CALC_RULES: InstallationCalcRules = {
  baseSetupCostIls: 600,
  costPerKwIls: 180,
  costPerPanelIls: 45,
  costPerBatteryIls: 220,
  roofMultiplier: 1,
  groundMultiplier: 1.25,
  highComplexityMultiplier: 1.2,
  cableCostPerMeterIls: 18,
  transportCostPerKmIls: 4,
};

export const DEFAULT_ROLE_PRICING_PERMISSIONS: Record<UserRole, RolePricingPermissionConfig> = {
  super_admin: {
    canViewCostsAndProfit: true,
    canChangePricingMethod: true,
    canOverrideMinPrice: true,
    canApproveExceptions: true,
    maxDiscountPercent: 100,
    maxManualReductionPercent: 100,
  },
  admin: {
    canViewCostsAndProfit: true,
    canChangePricingMethod: true,
    canOverrideMinPrice: true,
    canApproveExceptions: true,
    maxDiscountPercent: 25,
    maxManualReductionPercent: 20,
  },
  editor: {
    canViewCostsAndProfit: true,
    canChangePricingMethod: true,
    canOverrideMinPrice: false,
    canApproveExceptions: false,
    maxDiscountPercent: 10,
    maxManualReductionPercent: 5,
  },
  viewer: {
    canViewCostsAndProfit: false,
    canChangePricingMethod: false,
    canOverrideMinPrice: false,
    canApproveExceptions: false,
    maxDiscountPercent: 0,
    maxManualReductionPercent: 0,
  },
  user: {
    canViewCostsAndProfit: false,
    canChangePricingMethod: false,
    canOverrideMinPrice: false,
    canApproveExceptions: false,
    maxDiscountPercent: 0,
    maxManualReductionPercent: 0,
  },
};

export const DEFAULT_COMPANY_PRICING_SETTINGS: CompanyPricingSettings = {
  defaultMethod: 'margin',
  defaultMarginPercent: 20,
  defaultMarkupPercent: 25,
  minAllowedMarginPercent: 10,
  categoryRules: {
    panels: { method: 'margin', percent: 14, minMarginPercent: 8 },
    inverters: { method: 'margin', percent: 18, minMarginPercent: 10 },
    batteries: { method: 'margin', percent: 20, minMarginPercent: 12 },
    breakers: { method: 'markup', percent: 20, minMarginPercent: 10 },
    cables: { method: 'markup', percent: 18, minMarginPercent: 10 },
    mounting: { method: 'markup', percent: 20, minMarginPercent: 10 },
    installation: { method: 'margin', percent: 22, minMarginPercent: 12 },
    labor: { method: 'margin', percent: 20, minMarginPercent: 10 },
    accessories: { method: 'markup', percent: 22, minMarginPercent: 12 },
    packages: { method: 'margin', percent: 18, minMarginPercent: 10 },
    wind: { method: 'margin', percent: 18, minMarginPercent: 10 },
  },
  customerTierDiscounts: {
    retail: 0,
    contractor: 5,
    wholesale: 8,
    large_project: 7,
    repeat: 3,
  },
  rolePermissions: DEFAULT_ROLE_PRICING_PERMISSIONS,
  installationRules: DEFAULT_INSTALLATION_CALC_RULES,
};

export function getEffectiveCompanyPricingSettings(
  settings?: AppSettings
): CompanyPricingSettings {
  const custom = settings?.pricingConfig;
  const customRoles = settings?.pricingPermissions || custom?.rolePermissions;
  const customInstall = settings?.installationCalcRules || custom?.installationRules;

  return {
    defaultMethod: custom?.defaultMethod === 'markup' ? 'markup' : 'margin',
    defaultMarginPercent:
      typeof custom?.defaultMarginPercent === 'number' && custom.defaultMarginPercent >= 0
        ? custom.defaultMarginPercent
        : DEFAULT_COMPANY_PRICING_SETTINGS.defaultMarginPercent,
    defaultMarkupPercent:
      typeof custom?.defaultMarkupPercent === 'number' && custom.defaultMarkupPercent >= 0
        ? custom.defaultMarkupPercent
        : DEFAULT_COMPANY_PRICING_SETTINGS.defaultMarkupPercent,
    minAllowedMarginPercent:
      typeof custom?.minAllowedMarginPercent === 'number' && custom.minAllowedMarginPercent >= 0
        ? custom.minAllowedMarginPercent
        : DEFAULT_COMPANY_PRICING_SETTINGS.minAllowedMarginPercent,
    categoryRules: {
      ...DEFAULT_COMPANY_PRICING_SETTINGS.categoryRules,
      ...(custom?.categoryRules || {}),
    },
    customerTierDiscounts: {
      ...DEFAULT_COMPANY_PRICING_SETTINGS.customerTierDiscounts,
      ...(custom?.customerTierDiscounts || {}),
    },
    rolePermissions: {
      ...DEFAULT_ROLE_PRICING_PERMISSIONS,
      ...(customRoles || {}),
      super_admin: DEFAULT_ROLE_PRICING_PERMISSIONS.super_admin,
      viewer: {
        ...DEFAULT_ROLE_PRICING_PERMISSIONS.viewer,
        ...(customRoles?.viewer || {}),
        canViewCostsAndProfit: false,
        canOverrideMinPrice: false,
        canApproveExceptions: false,
      },
      user: {
        ...DEFAULT_ROLE_PRICING_PERMISSIONS.user,
        ...(customRoles?.user || {}),
        canViewCostsAndProfit: false,
        canOverrideMinPrice: false,
        canApproveExceptions: false,
      },
    },
    installationRules: {
      ...DEFAULT_INSTALLATION_CALC_RULES,
      ...(customInstall || {}),
    },
  };
}

export function getRolePricingPermissions(
  role?: UserRole | string | null,
  settings?: AppSettings
): RolePricingPermissionConfig {
  const effective = getEffectiveCompanyPricingSettings(settings);
  const normalizedRole: UserRole =
    role === 'super_admin' || role === 'admin' || role === 'editor' || role === 'viewer'
      ? role
      : 'user';
  if (normalizedRole === 'super_admin') {
    return DEFAULT_ROLE_PRICING_PERMISSIONS.super_admin;
  }
  return (
    effective.rolePermissions[normalizedRole] ||
    DEFAULT_ROLE_PRICING_PERMISSIONS[normalizedRole] ||
    DEFAULT_ROLE_PRICING_PERMISSIONS.user
  );
}

/**
 * Computes Selling Price (before tax/discount) from Actual Cost using either:
 * - Gross Profit Margin: Price = Cost / (1 - Margin% / 100)  [e.g., 20,000 @ 20% = 25,000]
 * - Markup on Cost:      Price = Cost * (1 + Markup% / 100) [e.g., 20,000 @ 20% = 24,000]
 */
export function computeSellingPriceFromCost(
  costIls: number,
  method: PricingMethod,
  percent: number
): number {
  const safeCost = Math.max(0, Number(costIls) || 0);
  const safePct = Math.max(0, Number(percent) || 0);
  if (safeCost <= 0) return 0;

  if (method === 'margin') {
    const clampedMargin = Math.min(99.5, safePct);
    const denom = 1 - clampedMargin / 100;
    return denom > 0 ? roundPricingMoney(safeCost / denom) : safeCost;
  }
  return roundPricingMoney(safeCost * (1 + safePct / 100));
}

export function computeMarginPercent(sellingBeforeTaxIls: number, actualCostIls: number): number {
  const sell = Number(sellingBeforeTaxIls) || 0;
  const cost = Number(actualCostIls) || 0;
  if (sell <= 0) return 0;
  return roundPricingPercent(((sell - cost) / sell) * 100);
}

export function computeMarkupPercent(sellingBeforeTaxIls: number, actualCostIls: number): number {
  const sell = Number(sellingBeforeTaxIls) || 0;
  const cost = Number(actualCostIls) || 0;
  if (cost <= 0) return 0;
  return roundPricingPercent(((sell - cost) / cost) * 100);
}

export interface SevenStagePricingSummary {
  actualCostIls: number;
  targetProfitIls: number;
  sellingBeforeDiscountIls: number;
  discountIls: number;
  sellingAfterDiscountIls: number;
  taxIls: number;
  finalCustomerAmountIls: number;
  actualProfitIls: number;
  actualMarginPercent: number;
  actualMarkupPercent: number;
}

/**
 * Centralized 7-stage solar pricing summary.
 * Strictly separates Actual Cost, Target Profit, Selling Before Discount,
 * Discount, Selling After Discount (Net Revenue), Tax (Excluded from Profit), and Final Customer Amount.
 */
export function computeSevenStagePricing(params: {
  actualCostIls: number;
  method: PricingMethod;
  targetPercent: number;
  discountIls?: number;
  taxMode: 'exclusive' | 'inclusive' | 'none';
  vatRatePercent: number;
  explicitSellingBeforeDiscountIls?: number;
}): SevenStagePricingSummary {
  const actualCostIls = roundPricingMoney(Math.max(0, Number(params.actualCostIls) || 0));
  const computedSellingBeforeDiscount =
    typeof params.explicitSellingBeforeDiscountIls === 'number' &&
    params.explicitSellingBeforeDiscountIls >= 0
      ? roundPricingMoney(params.explicitSellingBeforeDiscountIls)
      : computeSellingPriceFromCost(actualCostIls, params.method, params.targetPercent);

  const targetProfitIls = roundPricingMoney(computedSellingBeforeDiscount - actualCostIls);
  const discountIls = roundPricingMoney(
    Math.min(computedSellingBeforeDiscount, Math.max(0, Number(params.discountIls) || 0))
  );
  const netCustomerInputAfterDiscount = roundPricingMoney(
    Math.max(0, computedSellingBeforeDiscount - discountIls)
  );
  const taxRate = Math.max(0, Number(params.vatRatePercent) || 0) / 100;

  let sellingAfterDiscountIls = netCustomerInputAfterDiscount;
  let taxIls = 0;
  let finalCustomerAmountIls = netCustomerInputAfterDiscount;

  if (params.taxMode === 'exclusive' && taxRate > 0) {
    taxIls = roundPricingMoney(netCustomerInputAfterDiscount * taxRate);
    finalCustomerAmountIls = roundPricingMoney(netCustomerInputAfterDiscount + taxIls);
  } else if (params.taxMode === 'inclusive' && taxRate > 0) {
    sellingAfterDiscountIls = roundPricingMoney(netCustomerInputAfterDiscount / (1 + taxRate));
    taxIls = roundPricingMoney(netCustomerInputAfterDiscount - sellingAfterDiscountIls);
    finalCustomerAmountIls = netCustomerInputAfterDiscount;
  }

  // Tax is NEVER included in company profit
  const actualProfitIls = roundPricingMoney(sellingAfterDiscountIls - actualCostIls);
  const actualMarginPercent = computeMarginPercent(sellingAfterDiscountIls, actualCostIls);
  const actualMarkupPercent = computeMarkupPercent(sellingAfterDiscountIls, actualCostIls);

  return {
    actualCostIls,
    targetProfitIls,
    sellingBeforeDiscountIls: computedSellingBeforeDiscount,
    discountIls,
    sellingAfterDiscountIls,
    taxIls,
    finalCustomerAmountIls,
    actualProfitIls,
    actualMarginPercent,
    actualMarkupPercent,
  };
}

export const PRICING_RULE_SOURCE_LABELS: Record<
  PricingRuleSource,
  { ar: string; en: string }
> = {
  manual_override: { ar: 'تعديل يدوي مخصص', en: 'Manual Quotation Override' },
  project_rule: { ar: 'قاعدة تسعير المشروع', en: 'Project Pricing Rule' },
  customer_rule: { ar: 'قاعدة شريحة العميل', en: 'Customer Tier Rule' },
  product_rule: { ar: 'قاعدة المنتج المخصصة', en: 'Product Pricing Rule' },
  category_rule: { ar: 'قاعدة الفئة المعتمدة', en: 'Category Pricing Rule' },
  company_default: { ar: 'إعدادات الشركة الافتراضية', en: 'Company Default Pricing' },
};

export interface ResolvePricingRuleInputs {
  settings?: AppSettings;
  manualOverride?: { method: PricingMethod; percent: number } | null;
  projectRule?: { method?: PricingMethod; percent?: number } | null;
  customerTier?: CustomerPricingTier;
  customerCustomRule?: { method?: PricingMethod; percent?: number; discountPercent?: number } | null;
  productRule?: { method?: PricingMethod; percent?: number } | null;
  category?: PricingCategoryKey;
}

export interface ResolvedPricingRuleResult {
  method: PricingMethod;
  percent: number;
  discountPercent: number;
  source: PricingRuleSource;
  labelAr: string;
  labelEn: string;
  suggestedTierDiscountPercent: number;
}

/**
 * Strict 6-level Pricing Rule Hierarchy:
 * 1. Explicit authorized manual override on quotation
 * 2. Project-specific rule
 * 3. Customer-specific rule
 * 4. Product-specific rule
 * 5. Category-specific rule
 * 6. Company default pricing settings
 */
export function resolveEffectivePricingRule(
  inputs: ResolvePricingRuleInputs
): ResolvedPricingRuleResult {
  const cfg = getEffectiveCompanyPricingSettings(inputs.settings);
  const tierDiscount = inputs.customerTier
    ? Number(cfg.customerTierDiscounts[inputs.customerTier] || 0)
    : 0;
  const customDiscount =
    typeof inputs.customerCustomRule?.discountPercent === 'number' &&
    Number.isFinite(inputs.customerCustomRule.discountPercent) &&
    inputs.customerCustomRule.discountPercent > 0
      ? inputs.customerCustomRule.discountPercent
      : tierDiscount;

  if (
    inputs.manualOverride &&
    Number.isFinite(inputs.manualOverride.percent) &&
    inputs.manualOverride.percent >= 0
  ) {
    return {
      method: inputs.manualOverride.method,
      percent: inputs.manualOverride.percent,
      discountPercent: customDiscount,
      source: 'manual_override',
      labelAr: PRICING_RULE_SOURCE_LABELS.manual_override.ar,
      labelEn: PRICING_RULE_SOURCE_LABELS.manual_override.en,
      suggestedTierDiscountPercent: tierDiscount,
    };
  }

  if (
    inputs.projectRule &&
    typeof inputs.projectRule.percent === 'number' &&
    Number.isFinite(inputs.projectRule.percent) &&
    inputs.projectRule.percent >= 0
  ) {
    return {
      method: inputs.projectRule.method || cfg.defaultMethod,
      percent: inputs.projectRule.percent,
      discountPercent: customDiscount,
      source: 'project_rule',
      labelAr: PRICING_RULE_SOURCE_LABELS.project_rule.ar,
      labelEn: PRICING_RULE_SOURCE_LABELS.project_rule.en,
      suggestedTierDiscountPercent: tierDiscount,
    };
  }

  if (
    inputs.customerCustomRule &&
    typeof inputs.customerCustomRule.percent === 'number' &&
    Number.isFinite(inputs.customerCustomRule.percent) &&
    inputs.customerCustomRule.percent >= 0
  ) {
    return {
      method: inputs.customerCustomRule.method || cfg.defaultMethod,
      percent: inputs.customerCustomRule.percent,
      discountPercent: customDiscount,
      source: 'customer_rule',
      labelAr: PRICING_RULE_SOURCE_LABELS.customer_rule.ar,
      labelEn: PRICING_RULE_SOURCE_LABELS.customer_rule.en,
      suggestedTierDiscountPercent: tierDiscount,
    };
  }

  if (
    inputs.customerTier &&
    inputs.customerTier !== 'retail' &&
    typeof cfg.customerTierDiscounts[inputs.customerTier] === 'number'
  ) {
    const basePct =
      cfg.defaultMethod === 'margin' ? cfg.defaultMarginPercent : cfg.defaultMarkupPercent;
    const adjustedPct = Math.max(
      cfg.minAllowedMarginPercent,
      roundPricingPercent(basePct - tierDiscount * 0.5)
    );
    return {
      method: cfg.defaultMethod,
      percent: adjustedPct,
      discountPercent: tierDiscount,
      source: 'customer_rule',
      labelAr: PRICING_RULE_SOURCE_LABELS.customer_rule.ar,
      labelEn: PRICING_RULE_SOURCE_LABELS.customer_rule.en,
      suggestedTierDiscountPercent: tierDiscount,
    };
  }

  if (
    inputs.productRule &&
    typeof inputs.productRule.percent === 'number' &&
    Number.isFinite(inputs.productRule.percent) &&
    inputs.productRule.percent >= 0
  ) {
    return {
      method: inputs.productRule.method || cfg.defaultMethod,
      percent: inputs.productRule.percent,
      discountPercent: customDiscount,
      source: 'product_rule',
      labelAr: PRICING_RULE_SOURCE_LABELS.product_rule.ar,
      labelEn: PRICING_RULE_SOURCE_LABELS.product_rule.en,
      suggestedTierDiscountPercent: tierDiscount,
    };
  }

  if (inputs.category && cfg.categoryRules[inputs.category]) {
    const catRule = cfg.categoryRules[inputs.category]!;
    return {
      method: catRule.method || cfg.defaultMethod,
      percent: catRule.percent,
      discountPercent: customDiscount,
      source: 'category_rule',
      labelAr: PRICING_RULE_SOURCE_LABELS.category_rule.ar,
      labelEn: PRICING_RULE_SOURCE_LABELS.category_rule.en,
      suggestedTierDiscountPercent: tierDiscount,
    };
  }

  return {
    method: cfg.defaultMethod,
    percent: cfg.defaultMethod === 'markup' ? cfg.defaultMarkupPercent : cfg.defaultMarginPercent,
    discountPercent: customDiscount,
    source: 'company_default',
    labelAr: PRICING_RULE_SOURCE_LABELS.company_default.ar,
    labelEn: PRICING_RULE_SOURCE_LABELS.company_default.en,
    suggestedTierDiscountPercent: tierDiscount,
  };
}

export interface LandedCostBatchLineInput {
  id: string;
  name: string;
  quantity: number;
  supplierUnitPrice: number;
  weightKg?: number;
  manualExpenseShareIls?: number;
}

export interface LandedCostExpenseInputs {
  internationalShipping: number;
  customsClearance: number;
  localTransport: number;
  insurance: number;
  importHandling: number;
  otherExpense: number;
}

export interface LandedCostBatchLineOutput {
  id: string;
  name: string;
  quantity: number;
  supplierUnitPriceIls: number;
  allocatedImportExpenseTotalIls: number;
  allocatedImportExpensePerUnitIls: number;
  effectiveLandedUnitCostIls: number;
  totalLineLandedCostIls: number;
}

export interface LandedCostBatchAllocationResult {
  purchaseCurrency: ContractCurrencyCode;
  exchangeRateToIls: number;
  totalSupplierPurchaseIls: number;
  totalImportExpensesIls: number;
  totalLandedBatchCostIls: number;
  allocationMethod: LandedCostAllocationMethod;
  lines: LandedCostBatchLineOutput[];
}

export function getCurrencyExchangeRateToIls(
  currency: ContractCurrencyCode,
  settings?: AppSettings,
  currencies?: Currency[],
  overrideRate?: number
): number {
  if (currency === 'ILS') return 1;
  if (typeof overrideRate === 'number' && Number.isFinite(overrideRate) && overrideRate > 0) {
    return overrideRate;
  }
  if (currency === 'USD') {
    const fromStore = currencies?.find((c) => c.code === 'ILS')?.rateToUSD;
    return fromStore && fromStore > 0 ? fromStore : settings?.ilsPerUsd || 3.65;
  }
  if (currency === 'JOD') {
    return settings?.ilsPerJod || 5.15;
  }
  return 1;
}

/**
 * Allocates import/shipping/customs landed cost expenses across shipment lines
 * without double-counting the original supplier purchase price.
 */
export function computeLandedCostBatchAllocation(params: {
  lines: LandedCostBatchLineInput[];
  expenses: LandedCostExpenseInputs;
  allocationMethod: LandedCostAllocationMethod;
  purchaseCurrency?: ContractCurrencyCode;
  exchangeRateToIls?: number;
}): LandedCostBatchAllocationResult {
  const purchaseCurrency = params.purchaseCurrency || 'ILS';
  const fx =
    purchaseCurrency === 'ILS'
      ? 1
      : Math.max(0.01, Number(params.exchangeRateToIls) || (purchaseCurrency === 'USD' ? 3.65 : 5.15));

  const totalImportExpensesIls = roundPricingMoney(
    Math.max(0, Number(params.expenses.internationalShipping) || 0) +
      Math.max(0, Number(params.expenses.customsClearance) || 0) +
      Math.max(0, Number(params.expenses.localTransport) || 0) +
      Math.max(0, Number(params.expenses.insurance) || 0) +
      Math.max(0, Number(params.expenses.importHandling) || 0) +
      Math.max(0, Number(params.expenses.otherExpense) || 0)
  );

  const normalized = params.lines.map((l) => {
    const qty = Math.max(0, Number(l.quantity) || 0);
    const unitSupplierIls = roundPricingMoney(Math.max(0, Number(l.supplierUnitPrice) || 0) * fx);
    const lineValueIls = roundPricingMoney(qty * unitSupplierIls);
    const totalWeightKg = Math.max(0, Number(l.weightKg) || 0) * qty;
    const manualShareIls = Math.max(0, Number(l.manualExpenseShareIls) || 0);
    return {
      ...l,
      qty,
      unitSupplierIls,
      lineValueIls,
      totalWeightKg,
      manualShareIls,
    };
  });

  const totalSupplierPurchaseIls = roundPricingMoney(
    normalized.reduce((s, l) => s + l.lineValueIls, 0)
  );
  const totalQty = normalized.reduce((s, l) => s + l.qty, 0);
  const totalWeight = normalized.reduce((s, l) => s + l.totalWeightKg, 0);
  const totalManual = normalized.reduce((s, l) => s + l.manualShareIls, 0);

  let allocatedSum = 0;
  const outputLines: LandedCostBatchLineOutput[] = normalized.map((line, index) => {
    let ratio = 0;
    if (params.allocationMethod === 'manual') {
      ratio = totalManual > 0 ? line.manualShareIls / totalManual : 1 / Math.max(1, normalized.length);
    } else if (params.allocationMethod === 'quantity') {
      ratio = totalQty > 0 ? line.qty / totalQty : 1 / Math.max(1, normalized.length);
    } else if (params.allocationMethod === 'weight') {
      ratio =
        totalWeight > 0
          ? line.totalWeightKg / totalWeight
          : totalSupplierPurchaseIls > 0
            ? line.lineValueIls / totalSupplierPurchaseIls
            : 1 / Math.max(1, normalized.length);
    } else {
      ratio =
        totalSupplierPurchaseIls > 0
          ? line.lineValueIls / totalSupplierPurchaseIls
          : totalQty > 0
            ? line.qty / totalQty
            : 1 / Math.max(1, normalized.length);
    }

    const isLast = index === normalized.length - 1;
    const allocatedLineExpense =
      normalized.length === 0
        ? 0
        : isLast
          ? roundPricingMoney(Math.max(0, totalImportExpensesIls - allocatedSum))
          : roundPricingMoney(totalImportExpensesIls * ratio);
    allocatedSum = roundPricingMoney(allocatedSum + allocatedLineExpense);

    const perUnitExpense =
      line.qty > 0 ? roundPricingMoney(allocatedLineExpense / line.qty) : 0;
    const effectiveUnitCost = roundPricingMoney(line.unitSupplierIls + perUnitExpense);
    const totalLineLanded = roundPricingMoney(line.lineValueIls + allocatedLineExpense);

    return {
      id: line.id,
      name: line.name,
      quantity: line.qty,
      supplierUnitPriceIls: line.unitSupplierIls,
      allocatedImportExpenseTotalIls: allocatedLineExpense,
      allocatedImportExpensePerUnitIls: perUnitExpense,
      effectiveLandedUnitCostIls: effectiveUnitCost,
      totalLineLandedCostIls: totalLineLanded,
    };
  });

  return {
    purchaseCurrency,
    exchangeRateToIls: fx,
    totalSupplierPurchaseIls,
    totalImportExpensesIls,
    totalLandedBatchCostIls: roundPricingMoney(totalSupplierPurchaseIls + totalImportExpensesIls),
    allocationMethod: params.allocationMethod,
    lines: outputLines,
  };
}

export interface InstallationEstimateInput {
  inverterKw: number;
  panelCount: number;
  batteryCount: number;
  mountingType: 'roof' | 'ground';
  complexity: 'standard' | 'high';
  cableLengthMeters: number;
  transportDistanceKm: number;
}

export interface InstallationEstimateResult {
  baseCostIls: number;
  kwCostIls: number;
  panelLaborIls: number;
  batteryLaborIls: number;
  complexityFactor: number;
  mountingMultiplier: number;
  cablesCostIls: number;
  transportCostIls: number;
  installationLaborTotalIls: number;
  grandTotalIls: number;
}

export function computeInstallationEstimate(
  rules: InstallationCalcRules,
  input: InstallationEstimateInput
): InstallationEstimateResult {
  const kw = Math.max(0, Number(input.inverterKw) || 0);
  const panels = Math.max(0, Number(input.panelCount) || 0);
  const batteries = Math.max(0, Number(input.batteryCount) || 0);
  const cableM = Math.max(0, Number(input.cableLengthMeters) || 0);
  const distKm = Math.max(0, Number(input.transportDistanceKm) || 0);

  const baseCostIls = roundPricingMoney(Math.max(0, rules.baseSetupCostIls));
  const kwCostIls = roundPricingMoney(kw * Math.max(0, rules.costPerKwIls));
  const panelLaborIls = roundPricingMoney(panels * Math.max(0, rules.costPerPanelIls));
  const batteryLaborIls = roundPricingMoney(batteries * Math.max(0, rules.costPerBatteryIls));
  const mountingMultiplier =
    input.mountingType === 'ground'
      ? Math.max(0.5, rules.groundMultiplier || 1.25)
      : Math.max(0.5, rules.roofMultiplier || 1);
  const complexityFactor =
    input.complexity === 'high' ? Math.max(1, rules.highComplexityMultiplier || 1.2) : 1;

  const installationLaborTotalIls = roundPricingMoney(
    (baseCostIls + kwCostIls + panelLaborIls + batteryLaborIls) *
      mountingMultiplier *
      complexityFactor
  );
  const cablesCostIls = roundPricingMoney(cableM * Math.max(0, rules.cableCostPerMeterIls));
  const transportCostIls = roundPricingMoney(distKm * Math.max(0, rules.transportCostPerKmIls));

  return {
    baseCostIls,
    kwCostIls,
    panelLaborIls,
    batteryLaborIls,
    complexityFactor,
    mountingMultiplier,
    cablesCostIls,
    transportCostIls,
    installationLaborTotalIls,
    grandTotalIls: roundPricingMoney(installationLaborTotalIls + cablesCostIls + transportCostIls),
  };
}

export interface PricingScenarioRow extends SevenStagePricingSummary {
  method: PricingMethod;
  targetPercent: number;
  label: string;
}

export function generatePricingScenarioTable(params: {
  actualCostIls: number;
  method: PricingMethod;
  percentages?: number[];
  discountIls?: number;
  taxMode: 'exclusive' | 'inclusive' | 'none';
  vatRatePercent: number;
}): PricingScenarioRow[] {
  const percents =
    params.percentages && params.percentages.length > 0 ? params.percentages : [15, 20, 25, 30];
  return percents.map((pct) => {
    const summary = computeSevenStagePricing({
      actualCostIls: params.actualCostIls,
      method: params.method,
      targetPercent: pct,
      discountIls: params.discountIls,
      taxMode: params.taxMode,
      vatRatePercent: params.vatRatePercent,
    });
    return {
      ...summary,
      method: params.method,
      targetPercent: pct,
      label: `${pct}%`,
    };
  });
}

export function evaluateQuotationPricingCompliance(params: {
  actualCostIls: number;
  sellingBeforeDiscountIls: number;
  discountIls: number;
  sellingAfterDiscountBeforeTaxIls: number;
  minSellingPriceFloorIls?: number;
  standardSellingPriceIls?: number;
  settings?: AppSettings;
  actorRole?: UserRole | string;
}): PricingComplianceEvaluation {
  const cfg = getEffectiveCompanyPricingSettings(params.settings);
  const rolePerms = getRolePricingPermissions(params.actorRole, params.settings);

  const actualCost = Math.max(0, Number(params.actualCostIls) || 0);
  const sellingBeforeDiscount = Math.max(0, Number(params.sellingBeforeDiscountIls) || 0);
  const discount = Math.max(0, Number(params.discountIls) || 0);
  const netSellingBeforeTax = Math.max(0, Number(params.sellingAfterDiscountBeforeTaxIls) || 0);

  const marginFloorPrice =
    actualCost > 0 ? computeSellingPriceFromCost(actualCost, 'margin', cfg.minAllowedMarginPercent) : 0;
  const minSellingPriceIls = roundPricingMoney(
    Math.max(Number(params.minSellingPriceFloorIls) || 0, marginFloorPrice)
  );
  const actualMarginPercent = computeMarginPercent(netSellingBeforeTax, actualCost);
  const discountPercent =
    sellingBeforeDiscount > 0
      ? roundPricingPercent((discount / sellingBeforeDiscount) * 100)
      : 0;

  const violations: PricingComplianceViolation[] = [];

  if (minSellingPriceIls > 0 && netSellingBeforeTax + 0.01 < minSellingPriceIls) {
    violations.push({
      code: 'below_min_selling_price',
      messageAr: `السعر الصافي (${netSellingBeforeTax.toLocaleString()} ₪) أقل من الحد الأدنى المعتمد للبيع (${minSellingPriceIls.toLocaleString()} ₪).`,
      messageEn: `Net price (${netSellingBeforeTax.toLocaleString()}) is below minimum allowed selling price (${minSellingPriceIls.toLocaleString()}).`,
      expectedMin: minSellingPriceIls,
      actualValue: netSellingBeforeTax,
    });
  }

  if (actualCost > 0 && actualMarginPercent + 0.05 < cfg.minAllowedMarginPercent) {
    violations.push({
      code: 'below_min_margin',
      messageAr: `نسبة هامش الربح (${actualMarginPercent}%) أقل من الحد الأدنى للشركة (${cfg.minAllowedMarginPercent}%).`,
      messageEn: `Profit margin (${actualMarginPercent}%) is below minimum allowed (${cfg.minAllowedMarginPercent}%).`,
      expectedMin: cfg.minAllowedMarginPercent,
      actualValue: actualMarginPercent,
    });
  }

  if (discountPercent > rolePerms.maxDiscountPercent + 0.05) {
    violations.push({
      code: 'discount_exceeds_limit',
      messageAr: `نسبة الخصم (${discountPercent}%) تتجاوز الصلاحية الممنوحة للدور (${rolePerms.maxDiscountPercent}%).`,
      messageEn: `Discount (${discountPercent}%) exceeds role limit (${rolePerms.maxDiscountPercent}%).`,
      expectedMin: rolePerms.maxDiscountPercent,
      actualValue: discountPercent,
    });
  }

  if (
    typeof params.standardSellingPriceIls === 'number' &&
    params.standardSellingPriceIls > 0 &&
    netSellingBeforeTax < params.standardSellingPriceIls
  ) {
    const reductionPct = roundPricingPercent(
      ((params.standardSellingPriceIls - netSellingBeforeTax) / params.standardSellingPriceIls) * 100
    );
    if (
      !rolePerms.canOverrideMinPrice &&
      reductionPct > rolePerms.maxManualReductionPercent + 0.05
    ) {
      violations.push({
        code: 'unauthorized_reduction',
        messageAr: `التخفيض اليدوي (${reductionPct}%) يتجاوز حد التخفيض المسموح (${rolePerms.maxManualReductionPercent}%).`,
        messageEn: `Manual price reduction (${reductionPct}%) exceeds role cap (${rolePerms.maxManualReductionPercent}%).`,
        expectedMin: rolePerms.maxManualReductionPercent,
        actualValue: reductionPct,
      });
    }
  }

  return {
    isCompliant: violations.length === 0,
    requiresApproval: violations.length > 0,
    violations,
    minSellingPriceIls,
    currentSellingBeforeTaxIls: roundPricingMoney(netSellingBeforeTax),
    actualMarginPercent,
    discountPercent,
  };
}

export interface ProfitabilityDashboardFilters {
  datePreset: 'all' | 'today' | 'week' | 'month' | 'year' | 'custom';
  startDate?: string;
  endDate?: string;
  quotationStatus?: string;
  currency?: string;
  clientId?: string;
  employee?: string;
  category?: string;
  minCapacityKw?: number;
  maxCapacityKw?: number;
}

export interface ProfitabilityRecordItem {
  id: string;
  refNumber: string;
  sourceType: 'quotation' | 'contract' | 'sale';
  stage: 'estimated_draft' | 'expected_approved' | 'contracted' | 'realized';
  date: string;
  clientId?: string;
  clientName: string;
  projectName: string;
  employee: string;
  currency: ContractCurrencyCode;
  capacityKw: number;
  category: string;
  revenueBeforeTaxIls: number;
  actualCostIls: number;
  profitIls: number;
  marginPercent: number;
  markupPercent: number;
  statusLabel: string;
  isBelowMinPrice: boolean;
  isBelowTargetMargin: boolean;
}

export interface ProfitabilityDashboardMetrics {
  estimatedDraftProfitIls: number;
  expectedApprovedProfitIls: number;
  contractedProfitIls: number;
  realizedProfitIls: number;
  estimatedRevenueIls: number;
  expectedRevenueIls: number;
  contractedRevenueIls: number;
  realizedRevenueIls: number;
  totalRevenueIls: number;
  totalCostIls: number;
  totalProfitIls: number;
  averageMarginPercent: number;
  averageMarkupPercent: number;
  belowTargetMarginCount: number;
  belowMinSellingPriceCount: number;
  records: ProfitabilityRecordItem[];
  topProfitable: ProfitabilityRecordItem[];
  lowOrNegativeProfit: ProfitabilityRecordItem[];
  trendSeries: Array<{
    period: string;
    draftProfit: number;
    expectedProfit: number;
    contractedProfit: number;
    realizedProfit: number;
    revenue: number;
    cost: number;
    marginPercent: number;
  }>;
  categoryBreakdown: Array<{
    category: string;
    revenue: number;
    cost: number;
    profit: number;
    marginPercent: number;
    count: number;
  }>;
}

function getQuotationOfferMetrics(
  q: SavedQuotation,
  products: Product[],
  vatRate: number
): {
  revenueBeforeTaxIls: number;
  actualCostIls: number;
  profitIls: number;
  capacityKw: number;
  category: string;
  isBelowMinPrice: boolean;
} {
  const offers = q.comparisonOffers || [];
  const primary: QuotationComparisonOffer | undefined =
    offers.find((o) => o.isRecommended) || offers[0];
  const vatDiv = q.taxMode === 'inclusive' && vatRate > 0 ? 1 + vatRate / 100 : 1;

  if (primary && (q.items || []).length === 0) {
    const revBeforeTax = roundPricingMoney((Number(primary.finalPriceIls) || 0) / vatDiv);
    const cost = Math.max(0, Number(primary.totalSystemCostIls) || 0);
    const profit = roundPricingMoney(revBeforeTax - cost);
    const minPrice = Number(primary.minSellingPriceIls) || 0;
    const multiPanelsKw =
      primary.panels && primary.panels.length > 0
        ? Number(
            (
              primary.panels.reduce(
                (sum, p) => sum + Math.max(0, Number(p.quantity) || 0) * Math.max(0, Number(p.powerW) || 0),
                0
              ) / 1000
            ).toFixed(2)
          )
        : 0;
    const derivedKw =
      multiPanelsKw > 0
        ? multiPanelsKw
        : Number(primary.capacityKw) ||
          Number((((Number(primary.panelCount) || 0) * (Number(primary.panelPowerW) || 0)) / 1000).toFixed(2));
    return {
      revenueBeforeTaxIls: revBeforeTax,
      actualCostIls: cost,
      profitIls: profit,
      capacityKw: derivedKw,
      category: primary.systemType || 'Hybrid',
      isBelowMinPrice: minPrice > 0 && revBeforeTax < minPrice,
    };
  }

  let itemsCost = 0;
  let itemsRev = 0;
  let minFloor = 0;
  const prodMap = new Map(products.map((p) => [p.id, p]));
  for (const it of q.items || []) {
    const qty = Math.max(0, Number(it.qty) || 0);
    const unitSell = Math.max(0, Number(it.price) || 0);
    const prod = prodMap.get(it.productId);
    const unitCost =
      Number(it.costPriceSnapshot) > 0
        ? Number(it.costPriceSnapshot)
        : Number(prod?.costPrice || prod?.supplierPrice || 0);
    const lineDisc =
      Number(it.discountAmount) > 0
        ? Number(it.discountAmount)
        : qty * unitSell * ((Number(it.discountPercent) || 0) / 100);
    itemsRev += Math.max(0, qty * unitSell - lineDisc);
    itemsCost += qty * unitCost;
    if (prod?.minSellingPrice && prod.minSellingPrice > 0) {
      minFloor += qty * prod.minSellingPrice;
    }
  }
  const extra =
    Math.max(0, Number(q.extraCharges?.installation) || 0) +
    Math.max(0, Number(q.extraCharges?.transport) || 0) +
    Math.max(0, Number(q.extraCharges?.labor) || 0) +
    Math.max(0, Number(q.extraCharges?.other) || 0) +
    Math.max(0, Number(q.pricing?.steelAndInstallation) || 0) +
    Math.max(0, Number(q.pricing?.breakersAndAccessories) || 0) +
    Math.max(0, Number(q.pricing?.cablesCost) || 0) +
    Math.max(0, Number(q.pricing?.installationAndLaborCost) || 0) +
    Math.max(0, Number(q.pricing?.extraCosts) || 0);

  const grossBeforeDiscount =
    q.pricing?.pricingMode === 'cost_plus'
      ? Math.max(0, Number(q.pricing.materials) || 0) + extra + Math.max(0, Number(q.pricing.profit) || 0)
      : itemsRev + extra;
  const afterDisc = Math.max(0, grossBeforeDiscount - Math.max(0, Number(q.discount) || 0));
  const revBeforeTax = roundPricingMoney(afterDisc / vatDiv);
  const actualCost = roundPricingMoney(
    (q.pricing?.pricingMode === 'cost_plus'
      ? Math.max(0, Number(q.pricing.materials) || 0)
      : itemsCost) + extra
  );
  const profit = roundPricingMoney(revBeforeTax - actualCost);

  const panelKw =
    ((Number(q.systemSpec?.panel?.quantity) || 0) * (Number(q.systemSpec?.panel?.power) || 0)) / 1000;
  return {
    revenueBeforeTaxIls: revBeforeTax,
    actualCostIls: actualCost,
    profitIls: profit,
    capacityKw: Number((panelKw || Number(q.systemSpec?.inverter?.powerKw) || 0).toFixed(2)),
    category: q.systemSpec?.systemType || 'Solar System',
    isBelowMinPrice:
      Boolean(q.pricingCompliance?.violations.some((v) => v.code === 'below_min_selling_price')) ||
      (minFloor > 0 && revBeforeTax < minFloor),
  };
}

function isDateWithinPreset(
  isoDate: string | undefined,
  filters: ProfitabilityDashboardFilters,
  now = new Date()
): boolean {
  if (!isoDate) return filters.datePreset === 'all';
  const clean = isoDate.slice(0, 10);
  if (filters.datePreset === 'all') return true;
  const target = new Date(`${clean}T00:00:00`);
  if (Number.isNaN(target.getTime())) return true;
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (filters.datePreset === 'today') {
    return target >= todayStart;
  }
  if (filters.datePreset === 'week') {
    const weekStart = new Date(todayStart);
    weekStart.setDate(weekStart.getDate() - 7);
    return target >= weekStart;
  }
  if (filters.datePreset === 'month') {
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    return target >= monthStart;
  }
  if (filters.datePreset === 'year') {
    const yearStart = new Date(now.getFullYear(), 0, 1);
    return target >= yearStart;
  }
  if (filters.datePreset === 'custom') {
    if (filters.startDate && clean < filters.startDate) return false;
    if (filters.endDate && clean > filters.endDate) return false;
  }
  return true;
}

export function aggregateProfitabilityMetrics(params: {
  quotations: SavedQuotation[];
  savedContracts: SavedContract[];
  invoices: Invoice[];
  dailySales: DailySale[];
  products: Product[];
  settings?: AppSettings;
  filters: ProfitabilityDashboardFilters;
}): ProfitabilityDashboardMetrics {
  const cfg = getEffectiveCompanyPricingSettings(params.settings);
  const vatRate = Number(params.settings?.vatRate ?? 16) || 16;
  const records: ProfitabilityRecordItem[] = [];
  const convertedQuotationIds = new Set<string>();

  for (const c of params.savedContracts) {
    if (c.state.quotationId) convertedQuotationIds.add(c.state.quotationId);
  }

  for (const q of params.quotations) {
    if (q.isArchived) continue;
    const st = q.status || 'draft';
    if (st === 'rejected' || st === 'cancelled' || st === 'expired') continue;

    const stage: ProfitabilityRecordItem['stage'] =
      st === 'converted' || convertedQuotationIds.has(q.id)
        ? 'contracted'
        : st === 'accepted' || st === 'approved'
          ? 'expected_approved'
          : 'estimated_draft';

    const m = getQuotationOfferMetrics(q, params.products, vatRate);
    const marginPercent = computeMarginPercent(m.revenueBeforeTaxIls, m.actualCostIls);
    const markupPercent = computeMarkupPercent(m.revenueBeforeTaxIls, m.actualCostIls);

    records.push({
      id: q.id,
      refNumber: q.quotationNumber,
      sourceType: 'quotation',
      stage,
      date: q.date,
      clientId: q.clientId,
      clientName: q.clientName,
      projectName: q.projectName || q.quotationNumber,
      employee: q.preparedBy || q.salesRep || q.assignedEngineer || q.createdBy || 'غير محدد',
      currency: q.currency || 'ILS',
      capacityKw: m.capacityKw,
      category: m.category,
      revenueBeforeTaxIls: m.revenueBeforeTaxIls,
      actualCostIls: m.actualCostIls,
      profitIls: m.profitIls,
      marginPercent,
      markupPercent,
      statusLabel: st,
      isBelowMinPrice: m.isBelowMinPrice,
      isBelowTargetMargin:
        m.actualCostIls > 0 && marginPercent < cfg.minAllowedMarginPercent,
    });
  }

  // Add standalone Contracts that weren't created from a tracked quotation
  for (const sc of params.savedContracts) {
    if (sc.state.contractStatus === 'canceled' || sc.state.contractStatus === 'archived') continue;
    if (sc.state.quotationId && params.quotations.some((q) => q.id === sc.state.quotationId)) {
      continue;
    }
    const smart = sc.state.smartPricingSnapshot;
    const revBeforeTax = roundPricingMoney(
      sc.state.taxMode === 'inclusive' && vatRate > 0
        ? sc.state.contractTotal / (1 + vatRate / 100)
        : sc.state.contractTotal
    );
    const cost = smart?.totalCost ? Math.max(0, smart.totalCost) : roundPricingMoney(revBeforeTax * 0.8);
    const profit = roundPricingMoney(revBeforeTax - cost);
    const marginPercent = computeMarginPercent(revBeforeTax, cost);
    const markupPercent = computeMarkupPercent(revBeforeTax, cost);

    records.push({
      id: sc.id,
      refNumber: sc.state.contractNumber,
      sourceType: 'contract',
      stage: 'contracted',
      date: sc.state.contractDate,
      clientId: sc.state.clientId,
      clientName: sc.state.clientName,
      projectName: `عقد ${sc.state.contractNumber}`,
      employee: sc.state.assignedEngineer || 'إدارة العقود',
      currency: sc.state.currency || 'ILS',
      capacityKw: 0,
      category: sc.state.contractType || 'turnkey',
      revenueBeforeTaxIls: revBeforeTax,
      actualCostIls: cost,
      profitIls: profit,
      marginPercent,
      markupPercent,
      statusLabel: sc.state.contractStatus || 'active',
      isBelowMinPrice: false,
      isBelowTargetMargin: cost > 0 && marginPercent < cfg.minAllowedMarginPercent,
    });
  }

  // Realized profit from paid invoices (using contract cost ratio or settled amount)
  const contractCostRatioById = new Map<string, number>();
  for (const sc of params.savedContracts) {
    const snap = sc.state.smartPricingSnapshot;
    if (snap && snap.finalPrice > 0 && snap.totalCost > 0) {
      contractCostRatioById.set(sc.id, Math.min(1.1, snap.totalCost / snap.finalPrice));
    }
  }
  for (const inv of params.invoices) {
    if (inv.status !== 'paid') continue;
    const ratio = inv.contractId ? contractCostRatioById.get(inv.contractId) ?? 0.8 : 0.8;
    const revBeforeTax = roundPricingMoney(inv.subTotal > 0 ? inv.subTotal : inv.totalAmount);
    const cost = roundPricingMoney(revBeforeTax * ratio);
    const profit = roundPricingMoney(revBeforeTax - cost);
    const marginPercent = computeMarginPercent(revBeforeTax, cost);
    const markupPercent = computeMarkupPercent(revBeforeTax, cost);
    records.push({
      id: inv.id,
      refNumber: inv.invoiceNumber,
      sourceType: 'sale',
      stage: 'realized',
      date: inv.issueDate,
      clientId: inv.clientId,
      clientName: inv.clientName,
      projectName: `فاتورة ${inv.invoiceNumber}`,
      employee: 'المبيعات',
      currency: 'ILS',
      capacityKw: 0,
      category: 'Realized Invoice',
      revenueBeforeTaxIls: revBeforeTax,
      actualCostIls: cost,
      profitIls: profit,
      marginPercent,
      markupPercent,
      statusLabel: inv.status,
      isBelowMinPrice: false,
      isBelowTargetMargin: cost > 0 && marginPercent < cfg.minAllowedMarginPercent,
    });
  }

  const filtered = records.filter((r) => {
    if (!isDateWithinPreset(r.date, params.filters)) return false;
    if (
      params.filters.quotationStatus &&
      params.filters.quotationStatus !== 'all' &&
      r.statusLabel !== params.filters.quotationStatus
    ) {
      return false;
    }
    if (
      params.filters.currency &&
      params.filters.currency !== 'all' &&
      r.currency !== params.filters.currency
    ) {
      return false;
    }
    if (
      params.filters.clientId &&
      params.filters.clientId !== 'all' &&
      r.clientId !== params.filters.clientId &&
      r.clientName !== params.filters.clientId
    ) {
      return false;
    }
    if (
      params.filters.employee &&
      params.filters.employee !== 'all' &&
      r.employee !== params.filters.employee
    ) {
      return false;
    }
    if (
      params.filters.category &&
      params.filters.category !== 'all' &&
      r.category !== params.filters.category
    ) {
      return false;
    }
    if (
      typeof params.filters.minCapacityKw === 'number' &&
      params.filters.minCapacityKw > 0 &&
      r.capacityKw < params.filters.minCapacityKw
    ) {
      return false;
    }
    if (
      typeof params.filters.maxCapacityKw === 'number' &&
      params.filters.maxCapacityKw > 0 &&
      r.capacityKw > params.filters.maxCapacityKw
    ) {
      return false;
    }
    return true;
  });

  let estimatedDraftProfitIls = 0;
  let expectedApprovedProfitIls = 0;
  let contractedProfitIls = 0;
  let realizedProfitIls = 0;
  let estimatedRevenueIls = 0;
  let expectedRevenueIls = 0;
  let contractedRevenueIls = 0;
  let realizedRevenueIls = 0;
  let totalRevenueIls = 0;
  let totalCostIls = 0;
  let belowTargetMarginCount = 0;
  let belowMinSellingPriceCount = 0;

  const periodMap = new Map<
    string,
    {
      period: string;
      draftProfit: number;
      expectedProfit: number;
      contractedProfit: number;
      realizedProfit: number;
      revenue: number;
      cost: number;
    }
  >();
  const catMap = new Map<
    string,
    { category: string; revenue: number; cost: number; profit: number; count: number }
  >();

  for (const r of filtered) {
    if (r.stage === 'estimated_draft') {
      estimatedDraftProfitIls += r.profitIls;
      estimatedRevenueIls += r.revenueBeforeTaxIls;
    } else if (r.stage === 'expected_approved') {
      expectedApprovedProfitIls += r.profitIls;
      expectedRevenueIls += r.revenueBeforeTaxIls;
    } else if (r.stage === 'contracted') {
      contractedProfitIls += r.profitIls;
      contractedRevenueIls += r.revenueBeforeTaxIls;
    } else if (r.stage === 'realized') {
      realizedProfitIls += r.profitIls;
      realizedRevenueIls += r.revenueBeforeTaxIls;
    }

    totalRevenueIls += r.revenueBeforeTaxIls;
    totalCostIls += r.actualCostIls;
    if (r.isBelowTargetMargin) belowTargetMarginCount += 1;
    if (r.isBelowMinPrice) belowMinSellingPriceCount += 1;

    const periodKey = (r.date || '2026-01').slice(0, 7);
    const pRow = periodMap.get(periodKey) || {
      period: periodKey,
      draftProfit: 0,
      expectedProfit: 0,
      contractedProfit: 0,
      realizedProfit: 0,
      revenue: 0,
      cost: 0,
    };
    if (r.stage === 'estimated_draft') pRow.draftProfit += r.profitIls;
    if (r.stage === 'expected_approved') pRow.expectedProfit += r.profitIls;
    if (r.stage === 'contracted') pRow.contractedProfit += r.profitIls;
    if (r.stage === 'realized') pRow.realizedProfit += r.profitIls;
    pRow.revenue += r.revenueBeforeTaxIls;
    pRow.cost += r.actualCostIls;
    periodMap.set(periodKey, pRow);

    const catRow = catMap.get(r.category) || {
      category: r.category,
      revenue: 0,
      cost: 0,
      profit: 0,
      count: 0,
    };
    catRow.revenue += r.revenueBeforeTaxIls;
    catRow.cost += r.actualCostIls;
    catRow.profit += r.profitIls;
    catRow.count += 1;
    catMap.set(r.category, catRow);
  }

  const totalProfitIls = roundPricingMoney(totalRevenueIls - totalCostIls);
  const averageMarginPercent = computeMarginPercent(totalRevenueIls, totalCostIls);
  const averageMarkupPercent = computeMarkupPercent(totalRevenueIls, totalCostIls);

  const trendSeries = Array.from(periodMap.values())
    .sort((a, b) => a.period.localeCompare(b.period))
    .map((p) => ({
      period: p.period,
      draftProfit: roundPricingMoney(p.draftProfit),
      expectedProfit: roundPricingMoney(p.expectedProfit),
      contractedProfit: roundPricingMoney(p.contractedProfit),
      realizedProfit: roundPricingMoney(p.realizedProfit),
      revenue: roundPricingMoney(p.revenue),
      cost: roundPricingMoney(p.cost),
      marginPercent: computeMarginPercent(p.revenue, p.cost),
    }));

  const categoryBreakdown = Array.from(catMap.values()).map((c) => ({
    ...c,
    revenue: roundPricingMoney(c.revenue),
    cost: roundPricingMoney(c.cost),
    profit: roundPricingMoney(c.profit),
    marginPercent: computeMarginPercent(c.revenue, c.cost),
  }));

  const sortedDesc = [...filtered].sort((a, b) => b.profitIls - a.profitIls);
  const sortedAsc = [...filtered].sort((a, b) => a.marginPercent - b.marginPercent);

  return {
    estimatedDraftProfitIls: roundPricingMoney(estimatedDraftProfitIls),
    expectedApprovedProfitIls: roundPricingMoney(expectedApprovedProfitIls),
    contractedProfitIls: roundPricingMoney(contractedProfitIls),
    realizedProfitIls: roundPricingMoney(realizedProfitIls),
    estimatedRevenueIls: roundPricingMoney(estimatedRevenueIls),
    expectedRevenueIls: roundPricingMoney(expectedRevenueIls),
    contractedRevenueIls: roundPricingMoney(contractedRevenueIls),
    realizedRevenueIls: roundPricingMoney(realizedRevenueIls),
    totalRevenueIls: roundPricingMoney(totalRevenueIls),
    totalCostIls: roundPricingMoney(totalCostIls),
    totalProfitIls,
    averageMarginPercent,
    averageMarkupPercent,
    belowTargetMarginCount,
    belowMinSellingPriceCount,
    records: filtered,
    topProfitable: sortedDesc.slice(0, 8),
    lowOrNegativeProfit: sortedAsc.filter((r) => r.isBelowTargetMargin || r.profitIls <= 0 || r.isBelowMinPrice).slice(0, 8),
    trendSeries,
    categoryBreakdown,
  };
}
