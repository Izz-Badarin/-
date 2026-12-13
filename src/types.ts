export type ProjectStatus = 'survey' | 'quotation' | 'active' | 'installed' | 'warranty' | 'canceled';

export type OfficialCurrencyCode = 'ILS' | 'USD' | 'JOD';

export interface CompanyManager {
  name: string;
  phone: string;
}

export type PricingMethod = 'margin' | 'markup';

export type CustomerPricingTier =
  | 'retail'
  | 'contractor'
  | 'wholesale'
  | 'large_project'
  | 'repeat';

export type PricingRuleSource =
  | 'manual_override'
  | 'project_rule'
  | 'customer_rule'
  | 'product_rule'
  | 'category_rule'
  | 'company_default';

export type PricingCategoryKey =
  | 'panels'
  | 'inverters'
  | 'batteries'
  | 'breakers'
  | 'cables'
  | 'mounting'
  | 'installation'
  | 'labor'
  | 'accessories'
  | 'packages'
  | 'wind';

export type LandedCostAllocationMethod = 'value' | 'quantity' | 'weight' | 'manual';

export interface LandedCostBreakdown {
  supplierPurchasePrice: number;
  purchaseCurrency: ContractCurrencyCode;
  exchangeRateAtPurchase: number;
  internationalShipping: number;
  customsClearance: number;
  localTransport: number;
  insurance: number;
  importHandling: number;
  otherExpense: number;
  allocationMethod: LandedCostAllocationMethod;
  allocatedLandedCostPerUnit: number;
  effectiveLandedCostIls: number;
  calculatedAtIso: string;
}

export interface CategoryPricingRule {
  method?: PricingMethod;
  percent: number;
  minMarginPercent?: number;
}

export interface RolePricingPermissionConfig {
  canViewCostsAndProfit: boolean;
  canChangePricingMethod: boolean;
  canOverrideMinPrice: boolean;
  canApproveExceptions: boolean;
  maxDiscountPercent: number;
  maxManualReductionPercent: number;
}

export interface InstallationCalcRules {
  baseSetupCostIls: number;
  costPerKwIls: number;
  costPerPanelIls: number;
  costPerBatteryIls: number;
  roofMultiplier: number;
  groundMultiplier: number;
  highComplexityMultiplier: number;
  cableCostPerMeterIls: number;
  transportCostPerKmIls: number;
}

export interface CompanyPricingSettings {
  defaultMethod: PricingMethod;
  defaultMarginPercent: number;
  defaultMarkupPercent: number;
  minAllowedMarginPercent: number;
  categoryRules: Partial<Record<PricingCategoryKey, CategoryPricingRule>>;
  customerTierDiscounts: Record<CustomerPricingTier, number>;
  rolePermissions: Partial<Record<UserRole, RolePricingPermissionConfig>>;
  installationRules: InstallationCalcRules;
}

export interface PricingRuleOverride {
  method?: PricingMethod;
  percent?: number;
}

export type QuotationApprovalStatus =
  | 'not_required'
  | 'none'
  | 'pending_approval'
  | 'approved'
  | 'rejected';

export interface PricingComplianceViolation {
  code:
    | 'below_min_selling_price'
    | 'below_min_margin'
    | 'discount_exceeds_limit'
    | 'unauthorized_reduction';
  messageAr: string;
  messageEn: string;
  expectedMin?: number;
  actualValue?: number;
}

export interface PricingComplianceEvaluation {
  isCompliant: boolean;
  requiresApproval: boolean;
  violations: PricingComplianceViolation[];
  minSellingPriceIls: number;
  currentSellingBeforeTaxIls: number;
  actualMarginPercent: number;
  discountPercent: number;
}

export interface CustomerRoiAssumptions {
  monthlyConsumptionKwh: number;
  electricityTariffIls: number;
  monthlyBillIls?: number;
  systemKwp: number;
  regionPeakSunHours: number;
  systemLossPercent: number;
  selfConsumptionPercent: number;
  exportTariffIls: number;
  systemPriceIls: number;
  annualOmCostIls: number;
  annualDegradationPercent: number;
  batteryTotalKwh: number;
  batteryUsableFraction?: number;
  analysisYears: number;
  regionLabel?: string;
}

export interface AppSettings {
  companyNameAr: string;
  companyNameEn: string;
  taglineAr: string;
  taglineEn: string;
  locationAr: string;
  locationEn: string;
  agentsAr: string;
  agentsEn: string;
  managers: CompanyManager[];
  logoDataUrl: string;
  officialCurrency: OfficialCurrencyCode;
  ilsPerUsd: number;
  ilsPerJod: number;
  vatRate: number;
  displayDensity: 'comfortable' | 'compact';
  allowUncappedInputs: boolean;
  showPriceWarnings: boolean;
  showEngineeringWarnings: boolean;
  convertDisplayByRate: boolean;
  theme?: string;
  suppliersDirectory?: ContractSupplierDirectoryItem[];
  customWaTemplates?: CustomWhatsAppTemplateRecord[];
  expiryAlertWindowDays?: number;
  waScheduleConfig?: WaScheduleConfig;
  waReminderLogs?: Record<string, WaReminderLogEntry>;
  readAlertIds?: string[];
  dismissedAlertIds?: string[];
  publicSiteConfig?: PublicSiteConfig;
  pricingConfig?: CompanyPricingSettings;
  pricingPermissions?: Partial<Record<UserRole, RolePricingPermissionConfig>>;
  installationCalcRules?: InstallationCalcRules;
}

export interface Currency {
  code: string;
  name: string;
  symbol: string;
  rateToUSD: number;
}

export interface Partner {
  id: string;
  name: string;
  role?: string;
  sharePercentage: number; // نسبة الحصة %
  investedCapital: number; // رأس المال المستثمر (بالعملة الأساسية - شيكل)
  phone: string;
  notes: string;
}

export type PartnerMovementType =
  | 'capital_deposit'
  | 'withdrawal'
  | 'profit_payout'
  | 'expense_paid_by_partner'
  | 'reimbursement';

export type FundAccountType = 'cashbox' | 'bank' | 'partner_pocket';

export interface PartnerMovement {
  id: string;
  date: string;
  partnerId: string;
  partnerName: string;
  type: PartnerMovementType;
  fundAccount: FundAccountType;
  amount: number;
  description: string;
  relatedExpenseId?: string;
  recordedBy?: string;
}

export interface Client {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  balance: number;
  clientType: 'residential' | 'commercial' | 'industrial';
  pricingTier?: CustomerPricingTier;
  customDiscountPercent?: number;
  taxNumber?: string;
  notes?: string;
  attachments?: Array<{ id: string; title: string; url: string; uploadedAt: string }>;
}

export interface SupplierTransactionItem {
  productId?: string;
  catalogId?: string;
  name: string;
  qty: number;
  unitCost: number;
}

export type SupplierPaymentMethod = 'cash' | 'bank_transfer' | 'cheque' | 'credit';

export interface SupplierTransaction {
  id: string;
  supplierId: string;
  date: string;
  type: 'purchase' | 'payment' | 'return';
  description: string;
  amount: number;
  referenceNumber: string;
  paymentMethod?: SupplierPaymentMethod;
  checkNumber?: string;
  dueDate?: string;
  bankName?: string;
  items?: SupplierTransactionItem[];
  stockUpdated?: boolean;
}

export interface SupplierOperationPayload {
  supplierId: string;
  date: string;
  type: 'purchase' | 'payment' | 'return';
  referenceNumber: string;
  description: string;
  amountIls: number;
  paymentMethod: SupplierPaymentMethod;
  checkNumber?: string;
  dueDate?: string;
  bankName?: string;
  items?: SupplierTransactionItem[];
  updateWarehouseStock?: boolean;
}

export type PaymentTermType = 'cash' | 'cheque' | 'credit';

export interface Supplier {
  id: string;
  name: string;
  companyName?: string;
  contactPerson: string;
  phone: string;
  email: string;
  address?: string;
  notes?: string;
  status?: 'active' | 'archived';
  balance: number;
  country: string;
  paymentTerm?: PaymentTermType;
  paymentDays?: number;
  transactions?: SupplierTransaction[];
}

export interface ExpenseRecord {
  id: string;
  date: string;
  category: 'transport' | 'tools' | 'salaries' | 'office' | 'fuel' | 'maintenance' | 'other';
  amount: number;
  description: string;
  paymentMethod: 'cash' | 'bank_transfer';
  recordedBy: string;
  paidSource?: 'cashbox' | 'bank' | 'partner';
  paidByPartnerId?: string;
  paidByPartnerName?: string;
}

export interface DailySale {
  id: string;
  date: string;
  invoiceNumber: string;
  clientId?: string;
  clientName: string;
  projectName: string;
  amount: number;
  tax: number;
  paymentMethod: 'cash' | 'bank_transfer' | 'check' | 'credit';
  status: 'paid' | 'partial' | 'unpaid' | 'canceled';
  salesRep: string;
  collectedTo?: 'cashbox' | 'bank' | 'receivable';
  notes?: string;
  cancelReason?: string;
  canceledAt?: string;
  editedAt?: string;
}

export interface SolarSystemPackage {
  id: string;
  name: string;
  capacityKW: number;
  price: number;
  description: string;
  components: string[];
  warrantyYears: number;
  targetAudience: 'سكني' | 'تجاري' | 'زراعي';
  imageUrl?: string;
  isActive?: boolean;
}

export interface MaintenanceTicket {
  id: string;
  clientName: string;
  clientPhone: string;
  systemInfo: string;
  issueDescription: string;
  status: 'open' | 'in_progress' | 'resolved';
  priority: 'normal' | 'urgent';
  date: string;
  technician: string;
  projectId?: string;
  productId?: string;
  serialNumber?: string;
  warrantyEndDate?: string;
}

export interface TechnicianPayroll {
  id: string;
  technicianName: string;
  projectName: string;
  amount: number;
  date: string;
  status: 'paid' | 'pending';
}

export interface CheckRecord {
  id: string;
  checkNumber: string;
  bankName: string;
  amount: number;
  dueDate: string;
  drawerName: string;
  clientId?: string;
  supplierId?: string;
  settledJournalId?: string;
  type: 'incoming' | 'outgoing';
  status: 'pending' | 'cleared' | 'bounced' | 'canceled';
  contractId?: string;
  notes?: string;
}

export type QuotationItemStatus =
  | 'selected'
  | 'modified'
  | 'low_stock'
  | 'out_of_stock'
  | 'reserved'
  | 'delivered';

export interface QuotationProductGroup {
  id: string;
  title: string;
  description?: string;
  discountPercent?: number;
  discountAmount?: number;
  notes?: string;
  collapsed?: boolean;
  order: number;
}

export interface QuotationItem {
  productId: string;
  sku?: string;
  name: string;
  description?: string;
  specs?: string;
  unit?: string;
  warranty?: string;
  qty: number;
  price: number;
  discountPercent?: number;
  discountAmount?: number;
  groupId?: string;
  variantId?: string;
  variantLabel?: string;
  notes?: string;
  isCustom?: boolean;
  costPriceSnapshot?: number;
  sellingPriceSnapshot?: number;
  status?: QuotationItemStatus;
  category?: Product['category'];
  brand?: string;
  model?: string;
}

export type QuotationTemplateType = 'compact' | 'professional' | 'executive';

export type QuotationStatus =
  | 'draft'
  | 'pending'
  | 'awaiting_approval'
  | 'sent'
  | 'negotiation'
  | 'accepted'
  | 'converted'
  | 'rejected'
  | 'expired'
  | 'cancelled'
  | 'approved';

export interface QuotationExtraCharges {
  installation?: number;
  transport?: number;
  labor?: number;
  other?: number;
}

export type ComparisonBosCategory =
  | 'dc_breakers'
  | 'ac_breakers'
  | 'distribution_boards'
  | 'protection'
  | 'cables'
  | 'connectors'
  | 'mounting'
  | 'iron_metal'
  | 'installation_materials'
  | 'labor'
  | 'transport'
  | 'accessories';

export interface ComparisonInverterEntry {
  id: string;
  productId?: string;
  brand?: string;
  model: string;
  powerKw: number;
  quantity: number;
  unitPriceIls: number;
  phase?: '1-Phase' | '3-Phase';
}

export interface ComparisonPanelEntry {
  id: string;
  productId?: string;
  brand?: string;
  model?: string;
  powerW: number;
  quantity: number;
  unitPriceIls: number;
}

export type ComparisonComponentLockKey = 'inverter' | 'panels' | 'batteries' | 'bos';

export type ValidationSeverity = 'valid' | 'warning' | 'invalid' | 'unverified';

export interface OfferValidationIssue {
  id: string;
  severity: Exclude<ValidationSeverity, 'valid'>;
  code:
    | 'battery_voltage_mismatch'
    | 'bms_required_missing'
    | 'mppt_voltage_exceeded'
    | 'dc_ac_ratio_out_of_range'
    | 'parallel_not_supported'
    | 'parallel_limit_exceeded'
    | 'insufficient_stock'
    | 'inactive_product'
    | 'missing_specs'
    | 'topology_mismatch'
    | 'below_min_price';
  component: 'inverter' | 'panels' | 'batteries' | 'bos' | 'pricing' | 'general';
  messageAr: string;
  messageEn: string;
  productId?: string;
}

export interface OfferValidationReport {
  status: ValidationSeverity;
  issues: OfferValidationIssue[];
  dcAcRatio: number;
  totalInverterKw: number;
  totalPvKwp: number;
  totalBatteryKwh: number;
  hasStockShortage: boolean;
  checkedAtIso: string;
}

export interface ComparisonBatteryEntry {
  id: string;
  productId?: string;
  brand?: string;
  model: string;
  type?: 'High Voltage' | 'Low Voltage' | 'Storage Cabinet';
  quantity: number;
  capacityPerBatteryKwh: number;
  unitPriceIls: number;
}

export interface ComparisonExtraItem {
  id: string;
  productId?: string;
  name: string;
  category?: 'panels' | 'inverters' | 'batteries' | 'mounting' | 'breakers' | 'cables' | 'accessories' | 'service' | string;
  bosCategory?: ComparisonBosCategory;
  unit?: string;
  isCustom?: boolean;
  quantity: number;
  unitPriceIls: number;
}

export interface QuotationSystemSpec {
  mode: 'ready' | 'custom';
  readySystemId?: string;
  readySystemName?: string;
  systemType: 'On-Grid' | 'Hybrid' | 'Off-Grid';
  phaseType: '1-Phase' | '3-Phase';
  panel: {
    productId?: string;
    brand: string;
    model?: string;
    power: number;
    quantity: number;
    unitPrice: number;
  };
  inverter: {
    productId?: string;
    brand: string;
    model: string;
    powerKw: number;
    quantity: number;
    unitPrice: number;
  };
  battery: {
    productId?: string;
    brand?: string;
    type: 'High Voltage' | 'Low Voltage' | 'None';
    model: string;
    quantity: number;
    capacityPerBattery: number;
    unitPrice: number;
  };
  batteries?: ComparisonBatteryEntry[];
  extraItems?: ComparisonExtraItem[];
  bms: {
    productId?: string;
    quantity: number;
    unitPrice: number;
  };
  storageCabinet: {
    productId?: string;
    quantity: number;
    unitPrice: number;
  };
}

export type QuotationPricingMode = 'sell_prices' | 'cost_plus';

export interface QuotationPricingBreakdown {
  materials: number;
  steelAndInstallation: number;
  breakersAndAccessories: number;
  cablesCost?: number;
  installationAndLaborCost?: number;
  extraCosts: number;
  profit: number;
  totalPrice: number;
  pricingMode?: QuotationPricingMode;
  pricingMethod?: PricingMethod;
  targetProfitPercent?: number;
  appliedRuleSource?: PricingRuleSource;
  marginPercent?: number;
  markupPercent?: number;
}

export interface QuotationComparisonOffer {
  id: string;
  label: string;
  title: string;
  technicalName?: string;
  technicalNameEn?: string;
  commercialName?: string;
  isCommercialNameCustom?: boolean;
  systemType: 'On-Grid' | 'Hybrid' | 'Off-Grid';
  phaseType: '1-Phase' | '3-Phase';
  capacityKw: number;
  panelProductId?: string;
  panelCount: number;
  panelPowerW: number;
  panelBrand: string;
  panelModel?: string;
  panelUnitPriceIls?: number;
  panels?: ComparisonPanelEntry[];
  inverterProductId?: string;
  inverterBrand?: string;
  inverterModel?: string;
  inverterPowerKw?: number;
  inverterQty?: number;
  inverterUnitPriceIls?: number;
  inverterLabel: string;
  inverters?: ComparisonInverterEntry[];
  batteryType?: 'High Voltage' | 'Low Voltage' | 'None';
  batteryProductId?: string;
  batteryBrand?: string;
  batteryModel?: string;
  batteryQuantity?: number;
  batteryCapacityKwh?: number;
  batteryUnitPriceIls?: number;
  batteries?: ComparisonBatteryEntry[];
  batterySummary: string;
  batteryKwh: number;
  bmsCount?: number;
  bmsUnitPriceIls?: number;
  cabinetCount?: number;
  cabinetUnitPriceIls?: number;
  customExtraItems?: ComparisonExtraItem[];
  materialsCostIls?: number;
  ironAndMountingCostIls?: number;
  breakersAndAccessoriesCostIls?: number;
  cablesCostIls?: number;
  installationAndLaborCostIls?: number;
  additionalCostsIls?: number;
  totalSystemCostIls?: number;
  profitAmountIls?: number;
  profitPercentage?: number;
  markupPercentage?: number;
  pricingMethod?: PricingMethod;
  targetProfitPercent?: number;
  appliedPricingRuleSource?: PricingRuleSource;
  sellingPricePerKwIls?: number;
  costPerKwIls?: number;
  batterySellingPricePerKwhIls?: number;
  batteryCostPerKwhIls?: number;
  minSellingPriceIls?: number;
  costDeltaVsBaselineIls?: number;
  priceDeltaVsBaselineIls?: number;
  profitDeltaVsBaselineIls?: number;
  kwhDeltaVsBaseline?: number;
  kwpDeltaVsBaseline?: number;
  pricePerKwhIls?: number;
  warrantySummary: string;
  keySpecsSummary?: string;
  systemBenefits?: string[];
  expectedMonthlyKwh: number;
  expectedMonthlySavingsIls: number;
  finalPriceIls: number;
  beforeDiscountPriceIls?: number;
  discountIls?: number;
  isRecommended?: boolean;
  notes?: string;
  lockedComponents?: ComparisonComponentLockKey[];
  presetSourceCapacityKw?: number;
  presetAdjustmentNotice?: string;
  validationReport?: OfferValidationReport;
}

export interface QuotationVersionRecord {
  version: number;
  status: QuotationStatus;
  changeReason?: string;
  customer: {
    name: string;
    phone: string;
    location: string;
    email?: string;
  };
  projectName: string;
  system?: QuotationSystemSpec;
  pricing?: QuotationPricingBreakdown;
  items: QuotationItem[];
  groups?: QuotationProductGroup[];
  discount: number;
  taxMode: 'exclusive' | 'inclusive' | 'none';
  currency?: ContractCurrencyCode;
  exchangeRate?: number;
  validityDays?: number;
  extraCharges?: QuotationExtraCharges;
  paymentTerms?: string;
  deliveryTerms?: string;
  notes: string;
  templateType?: QuotationTemplateType;
  documentLang?: 'ar' | 'en';
  preparedBy?: string;
  reviewedBy?: string;
  systemDescription?: string;
  showItemPrices?: boolean;
  isComparisonOffer?: boolean;
  comparisonOffers?: QuotationComparisonOffer[];
  createdAt: string;
  createdBy: string;
}

export interface QuotationActivityLog {
  id: string;
  action: string;
  details: string;
  actor: string;
  oldStatus?: QuotationStatus;
  newStatus?: QuotationStatus;
  version?: number;
  timestampIso: string;
}

export interface SavedQuotation {
  id: string;
  quotationNumber: string;
  date: string;
  validityDays: number;
  clientId?: string;
  clientName: string;
  clientPhone: string;
  clientAddress: string;
  clientEmail?: string;
  projectName: string;
  currency?: ContractCurrencyCode;
  exchangeRate?: number;
  taxMode: 'exclusive' | 'inclusive' | 'none';
  discount: number;
  extraCharges?: QuotationExtraCharges;
  paymentTerms?: string;
  deliveryTerms?: string;
  warrantyTerms?: string;
  notes: string;
  internalNotes?: string;
  items: QuotationItem[];
  groups?: QuotationProductGroup[];
  status?: QuotationStatus;
  assignedEngineer?: string;
  currentVersion?: number;
  systemSpec?: QuotationSystemSpec;
  pricing?: QuotationPricingBreakdown;
  versions?: QuotationVersionRecord[];
  activityLogs?: QuotationActivityLog[];
  isArchived?: boolean;
  archivedAt?: string;
  approvedAt?: string;
  approvedBy?: string;
  convertedContractId?: string;
  convertedContractNumber?: string;
  templateType?: QuotationTemplateType;
  documentLang?: 'ar' | 'en';
  preparedBy?: string;
  reviewedBy?: string;
  companyPhone?: string;
  companyEmail?: string;
  companyWebsite?: string;
  systemDescription?: string;
  monthlyBillIls?: number;
  kwhTariffIls?: number;
  bmsCountOverride?: number;
  cabinetCountOverride?: number;
  phaseTypeOverride?: '1-Phase' | '3-Phase';
  showItemPrices?: boolean;
  isComparisonOffer?: boolean;
  comparisonOffers?: QuotationComparisonOffer[];
  pricingMethod?: PricingMethod;
  targetProfitPercent?: number;
  appliedPricingRuleSource?: PricingRuleSource;
  customerPricingTier?: CustomerPricingTier;
  projectRulePercent?: number;
  projectRuleMethod?: PricingMethod;
  projectPricingRule?: PricingRuleOverride;
  approvalStatus?: QuotationApprovalStatus;
  approvalRequestedBy?: string;
  approvalRequestedAt?: string;
  approvalReason?: string;
  rejectionReason?: string;
  lockedExchangeRate?: number;
  pricingCompliance?: PricingComplianceEvaluation;
  roiAssumptions?: CustomerRoiAssumptions;
  salesRep?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt: string;
}

export interface QuotationTemplateBundle {
  id: string;
  name: string;
  description?: string;
  category?:
    | 'off-grid'
    | 'residential'
    | 'hybrid'
    | 'commercial'
    | 'industrial'
    | 'agricultural'
    | 'protection'
    | 'custom';
  defaultProjectName?: string;
  systemDescription?: string;
  isBuiltIn?: boolean;
  groups: QuotationProductGroup[];
  items: QuotationItem[];
  taxMode?: 'exclusive' | 'inclusive' | 'none';
  discount?: number;
  extraCharges?: QuotationExtraCharges;
  paymentTerms?: string;
  deliveryTerms?: string;
  warrantyTerms?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type ProductConnectionType = 'أون-جريد' | 'أوف-جريد' | 'هجين';
export type ProductStockAvailability = 'متوفر' | 'غير متوفر' | 'طلب مسبق';

export interface ProductVariant {
  id: string;
  label: string;
  sku?: string;
  sellingPrice?: number;
  costPrice?: number;
  stockQty?: number;
  specs?: string;
}

export interface ProductTechnicalSpecs {
  // Panels
  wattage?: number;
  voc?: number;
  vmp?: number;
  isc?: number;
  // Inverters
  ratedPowerKw?: number;
  phase?: '1-Phase' | '3-Phase';
  supportedSystemTypes?: SmartSystemArchitecture[];
  supportedBatteryVoltage?: BatteryVoltageClass | 'Any' | 'None';
  mpptCount?: number;
  maxPvVoltage?: number;
  maxPanelsPerString?: number;
  minDcAcRatio?: number;
  maxDcAcRatio?: number;
  parallelSupported?: boolean;
  maxParallelUnits?: number;
  // Batteries
  capacityKwh?: number;
  batteryVoltageClass?: BatteryVoltageClass;
  nominalVoltageV?: number;
  bmsRequired?: boolean;
  minBatteryUnits?: number;
  maxBatteryUnits?: number;
  maxInverterKwSupported?: number;
  // BOS / Protection / Cables
  maxCurrentA?: number;
  voltageRatingV?: number;
  specVerificationStatus?: 'verified' | 'inferred' | 'unverified';
}

export interface Product {
  id: string;
  name: string;
  nameEn?: string;
  category: 'panels' | 'inverters' | 'batteries' | 'wind' | 'breakers' | 'cables' | 'mounting' | 'accessories';
  subcategory?: string;
  brand: string;
  model: string;
  connectionType?: ProductConnectionType;
  stockAvailability?: ProductStockAvailability;
  costPrice: number;
  sellingPrice: number;
  wholesalePrice?: number;
  minSellingPrice?: number;
  recommendedSellingPrice?: number;
  standardSellingPrice?: number;
  defaultDiscountPercent?: number;
  costCurrency?: ContractCurrencyCode;
  exchangeRateAtPurchase?: number;
  supplierPurchasePrice?: number;
  landedCostBreakdown?: LandedCostBreakdown;
  pricingRuleMethod?: PricingMethod;
  pricingRulePercent?: number;
  stockQty: number;
  minLimit: number;
  unit: string;
  serialNumbers: string[];
  supplierId?: string;
  supplierName: string;
  supplierPrice: number;
  profitPercentage?: number;
  warranty?: string;
  active?: boolean;
  imageUrl?: string;
  thumbnailUrl?: string;
  galleryImages?: string[];
  specs?: string;
  sku?: string;
  barcode?: string;
  isPopular?: boolean;
  variants?: ProductVariant[];
  technicalSpecs?: ProductTechnicalSpecs;
}

export interface ProjectMaterial {
  productId: string;
  productName: string;
  quantity: number;
  unitCost: number;
}

export interface PaymentMilestone {
  id: string;
  title: string;
  amount: number;
  dueDate: string;
  status: 'paid' | 'pending' | 'overdue';
  paymentMethod?: 'cash' | 'bank_transfer' | 'check';
}

export interface Project {
  id: string;
  clientId: string;
  clientName: string;
  clientPhone: string;
  clientAddress: string;
  gpsLocation?: string;
  projectName: string;
  status: ProjectStatus;
  totalContractValue: number;
  startDate: string;
  endDate?: string;
  assignedEngineer: string;
  materials: ProjectMaterial[];
  milestones: PaymentMilestone[];
  sitePhotos: string[];
  notes: string;
  contractId?: string;
  stockDeducted?: boolean;
  cogsJournalId?: string;
  isArchived?: boolean;
  archivedAt?: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  projectId?: string;
  clientId?: string;
  clientName: string;
  issueDate: string;
  dueDate: string;
  subTotal: number;
  taxAmount: number;
  totalAmount: number;
  status: 'unpaid' | 'partial' | 'paid' | 'canceled';
  contractId?: string;
  paidJournalId?: string;
  notes?: string;
  cancelReason?: string;
  canceledAt?: string;
  editedAt?: string;
  items: { description: string; qty: number; price: number; total: number }[];
}

export interface JournalEntry {
  id: string;
  date: string;
  description: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
}

export type ContractType = 'supply' | 'turnkey' | 'maintenance';
export type MaintenanceReason = 'renewal' | 'external';
export type ContractCurrencyCode = 'ILS' | 'USD' | 'JOD';
export type PowerType = 'none' | 'solar_w' | 'inverter_kw' | 'wind_kw';
export type ContractPowerSourceType = 'grid' | 'battery' | 'hybrid';
export type ContractMountingSurface =
  | 'concrete_roof'
  | 'metal_roof'
  | 'tile_roof'
  | 'ground'
  | 'supply_only';

export interface ContractAccessoryLine {
  id: string;
  category: 'حديد وهيكل معدني' | 'كوابل وتمديدات' | 'إكسسوارات تثبيت وحماية';
  name: string;
  unit: string;
  qty: number;
  unitCost: number;
  notes?: string;
}

export interface ContractEquipmentSupplier {
  supplierId: string;
  name: string;
  cost: number;
  term: PaymentTermType;
  days: number;
}

export type BatteryVoltageClass = 'HV' | 'LV';
export type SmartSiteType = 'home' | 'farm' | 'factory' | 'company' | 'commercial' | 'water_well';
export type SmartSystemArchitecture = 'On-Grid' | 'Hybrid' | 'Off-Grid';

export interface EnergyPanelModel {
  id: string;
  brand: string;
  model: string;
  wattage: number;
  voc?: number;
  vmp?: number;
  purchasePrice: number;
  sellingPrice: number;
  warrantyYears?: number;
  isDefault?: boolean;
}

export interface EnergyInverterModel {
  id: string;
  brand: string;
  model: string;
  powerKw: number;
  systemSupport: SmartSystemArchitecture | 'All';
  batteryVoltageClass: BatteryVoltageClass | 'None' | 'Any';
  phase: '1p' | '3p';
  mpptCount: number;
  maxPanelsPerString: number;
  purchasePrice: number;
  sellingPrice: number;
  warrantyYears?: number;
}

export interface EnergyBatteryModel {
  id: string;
  manufacturer: string;
  model: string;
  voltageClass: BatteryVoltageClass;
  capacityKwh: number;
  voltageV: number;
  purchasePrice: number;
  sellingPrice: number;
  warrantyYears?: number;
}

export interface EnergyProductionConfig {
  peakSunHours: number;
  performanceRatio: number;
  monthlyDays: number;
  annualDays: number;
  annualProductionPerKw: number;
}

export interface EnergyProfitRules {
  targetMarginPercent: number;
  accessoriesPerPanelCost: number;
  mountingPerKwCost: number;
  laborPerKwCost: number;
  hvCombinerBmsCost: number;
  lvProtectionCost: number;
}

export interface EnergyCalculationCoefficients {
  designOversizeFactor: number;
  dodPercent: number;
  batteryEfficiency: number;
  defaultBackupHours: number;
  nightLoadRatioBySite: Record<SmartSiteType, number>;
  panelsPerStringMin: number;
  panelsPerStringMax: number;
  hvThresholdKw: number;
  annualTariffEscalationPercent: number;
}

export interface PresetCapacityRule {
  capacityKw: number;
  enabled: boolean;
  defaultSystemType: SmartSystemArchitecture;
  preferredPhase: '1-Phase' | '3-Phase';
  targetDcAcRatio: number;
  minDcAcRatio: number;
  maxDcAcRatio: number;
  defaultBatteryKwh: number;
  allowBatteryFree: boolean;
  preferredInverterBrand?: string;
  preferredInverterProductId?: string;
  preferredPanelProductId?: string;
  preferredBatteryProductId?: string;
  defaultIronMountingPerKwIls?: number;
  defaultBreakersProtectionIls?: number;
  defaultCablesPerPanelIls?: number;
  defaultInstallationPerKwIls?: number;
}

export interface PresetRulesConfig {
  capacities: PresetCapacityRule[];
  globalMinDcAcRatio: number;
  globalMaxDcAcRatio: number;
  allowInverterStackingForPresets: boolean;
  enforceInStockOnly: boolean;
}

export interface SavedOptionTemplateRecord {
  id: string;
  name: string;
  nameEn?: string;
  description?: string;
  systemType: SmartSystemArchitecture;
  phaseType: '1-Phase' | '3-Phase';
  capacityKw: number;
  offerSnapshot: QuotationComparisonOffer;
  tags?: string[];
  createdBy?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface EnergySettings {
  id: string;
  workspaceId: string;
  defaultKwhPrice: number;
  defaultPanelWattage: number;
  panelModels: EnergyPanelModel[];
  inverterModels: EnergyInverterModel[];
  batteryModels: EnergyBatteryModel[];
  production: EnergyProductionConfig;
  profitRules: EnergyProfitRules;
  coefficients: EnergyCalculationCoefficients;
  presetRules?: PresetRulesConfig;
  updatedAtIso?: string;
  updatedBy?: string;
}

export interface PublicEnergyPanelModel {
  id: string;
  brand: string;
  model: string;
  wattage: number;
  sellingPrice: number;
  warrantyYears?: number;
  isDefault?: boolean;
}

export interface PublicEnergyInverterModel {
  id: string;
  brand: string;
  model: string;
  powerKw: number;
  systemSupport: SmartSystemArchitecture | 'All';
  batteryVoltageClass: BatteryVoltageClass | 'None' | 'Any';
  phase: '1p' | '3p';
  mpptCount: number;
  maxPanelsPerString: number;
  sellingPrice: number;
  warrantyYears?: number;
}

export interface PublicEnergyBatteryModel {
  id: string;
  manufacturer: string;
  model: string;
  voltageClass: BatteryVoltageClass;
  capacityKwh: number;
  voltageV: number;
  sellingPrice: number;
  warrantyYears?: number;
}

export interface PublicEnergySettingsSnapshot {
  defaultKwhPrice: number;
  defaultPanelWattage: number;
  panelModels: PublicEnergyPanelModel[];
  inverterModels: PublicEnergyInverterModel[];
  batteryModels: PublicEnergyBatteryModel[];
  production: EnergyProductionConfig;
  profitRules: EnergyProfitRules;
  coefficients: EnergyCalculationCoefficients;
}

export interface ContractEquipmentItem {
  id: string;
  category: string;
  name: string;
  warranty: string;
  power: number;
  powerType: PowerType;
  voltageClass?: BatteryVoltageClass;
  linkedProductId?: string;
  suppliers: ContractEquipmentSupplier[];
}

export interface ContractSupplierDirectoryItem {
  id: string;
  name: string;
  companyName?: string;
  contactPerson?: string;
  phone?: string;
  term: PaymentTermType;
  days: number;
}

export interface ContractSelectedItem {
  eqId: string;
  qty: number;
  supplierId: string;
}

export type ContractLifecycleStatus =
  | 'draft'
  | 'pending_approval'
  | 'active'
  | 'in_progress'
  | 'completed'
  | 'canceled'
  | 'expired'
  | 'archived';

export type ContractExecutionStage =
  | 'new'
  | 'awaiting_payment'
  | 'supplying'
  | 'installing'
  | 'inspecting'
  | 'completed';

export type ContractMilestoneStatus = 'unpaid' | 'partial' | 'paid' | 'overdue';

export interface ContractPaymentMilestone {
  id: string;
  title: string;
  percentage: number;
  amount: number;
  paidAmount: number;
  dueDate: string;
  status: ContractMilestoneStatus;
  notes?: string;
}

export interface ContractPaymentRecord {
  id: string;
  date: string;
  amount: number;
  method: 'cash' | 'bank_transfer' | 'check' | 'credit';
  milestoneId?: string;
  reference?: string;
  recordedBy?: string;
  notes?: string;
}

export interface InventoryReservationRecord {
  id: string;
  productId: string;
  contractId: string;
  contractNumber?: string;
  quantity: number;
  status: 'reserved' | 'released' | 'consumed';
  createdAt: string;
  updatedAt?: string;
}

export interface ContractWarehouseProductLine {
  productId: string;
  sku?: string;
  name: string;
  unit: string;
  qty: number;
  unitCostPrice: number;
  unitSellingPrice: number;
  discountAmount?: number;
  warranty?: string;
}

export interface ContractSmartPricingResult {
  panelCount: number;
  materialsCost: number;
  materialsPurchaseCost: number;
  steelMountingCost: number;
  breakersAccessoriesCost: number;
  additionalCosts: number;
  totalCost: number;
  profitValue: number;
  paymentMethod: 'cash' | 'cheques';
  priceMode: 'auto' | 'manual';
  autoCalculatedPrice: number;
  finalPrice: number;
  profitMarginPercent: number;
  netProfit: number;
}

export interface ContractState {
  contractType: ContractType;
  currency: ContractCurrencyCode;
  copies: number;
  contractNumber: string;
  contractDate: string;
  signingLocation: string;
  clientName: string;
  clientId: string;
  clientPhone: string;
  clientAddress: string;
  visitsPerYear: number;
  maintStart: string;
  maintEnd: string;
  maintRenew: string;
  installationDate?: string;
  freeMaintMonths?: number;
  maintenanceReason?: MaintenanceReason;
  linkedInstallContract?: string;
  annualMaintFee?: number;
  isCompanionMaintenance?: boolean;
  mountingSurface?: ContractMountingSurface;
  cableDistanceMeters?: number;
  clientCashPercent?: number;
  targetMarginPercent?: number;
  laborCost?: number;
  includeAppendix2?: boolean;
  appendix2Items?: ContractAccessoryLine[];
  contractTotal: number;
  taxMode: 'inclusive' | 'exclusive';
  downPayment: number;
  installmentsCount: number;
  paymentNotes: string;
  executionDays?: number;
  warrantySummary?: string;
  customTerms?: string;
  clientNeedsSummary?: string;
  selectedItems: ContractSelectedItem[];
  powerType?: ContractPowerSourceType;
  voltageClass?: BatteryVoltageClass;
  batteryWarrantyEndDate?: string;
  contractStatus?: ContractLifecycleStatus;
  archivedAt?: string;
  assignedEngineer?: string;
  expiryDate?: string;
  renewalAlertDays?: number;
  panelCountOverride?: number;
  steelMountingCost?: number;
  breakersAccessoriesCost?: number;
  additionalCosts?: number;
  pricingPaymentMethod?: 'cash' | 'cheques';
  priceMode?: 'auto' | 'manual';
  defaultProfitOverride?: number;
  selectedWarehouseProducts?: ContractWarehouseProductLine[];
  smartPricingSnapshot?: ContractSmartPricingResult;
  quotationId?: string;
  quotationNumber?: string;
  quotationVersion?: number;
  discount?: number;
  extraCharges?: QuotationExtraCharges;
  paymentSchedulePreset?: '100_upfront' | '50_50' | '40_40_20' | '30_40_30' | 'custom';
  paymentMilestones?: ContractPaymentMilestone[];
  paymentHistory?: ContractPaymentRecord[];
  termsConfig?: {
    deliveryTerms?: string;
    warrantyClause?: string;
    penaltyClause?: string;
  };
  executionStatus?: 'pending' | 'in_progress' | 'completed';
  executionStage?: ContractExecutionStage;
  inventoryReservations?: InventoryReservationRecord[];
}

export interface ContractWizardTemplate {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  isBuiltIn?: boolean;
  contractType: ContractType;
  siteType: 'residential' | 'commercial' | 'industrial' | 'agricultural';
  targetKw: number;
  phaseType: '1p' | '3p';
  voltageClass?: BatteryVoltageClass;
  batteryOption: 'none' | '16kwh' | '32kwh' | '48kwh';
  includeWind: boolean;
  includeProtectionAndMounting: boolean;
  mountingSurface: ContractMountingSurface;
  priorityNeed: 'bill_saving' | 'backup_power' | 'off_grid' | 'agricultural_pump';
  currency: ContractCurrencyCode;
  taxMode: 'inclusive' | 'exclusive';
  downPaymentPercent: number;
  clientCashPercent?: number;
  targetMarginPercent?: number;
  cableDistanceMeters?: number;
  installmentsCount: number;
  executionDays: number;
  warrantyYears: number;
  freeMaintMonths?: number;
  maintenanceReason?: MaintenanceReason;
  paymentNotes: string;
  customTerms: string;
  selectedItems: ContractSelectedItem[];
}

export interface SavedContract {
  id: string;
  updatedAt: string;
  state: ContractState;
}

export type ContractAttachmentCategory = 'scanned_contract' | 'site_photo' | 'other';

export interface ContractAttachment {
  id: string;
  title: string;
  category: ContractAttachmentCategory;
  contractNumber?: string;
  clientName?: string;
  dataUrl: string;
  mimeType: string;
  uploadedAt: string;
  notes?: string;
}

export type ManagedUserRole = 'super_admin' | 'admin' | 'editor' | 'viewer';
export type UserRole = ManagedUserRole | 'user';
export type UserStatus = 'active' | 'disabled';

export interface ManagedUserRecord {
  id: string;
  email: string;
  fullName: string;
  role: ManagedUserRole;
  status: UserStatus;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: UserRole;
  status: UserStatus;
  workspaceId: string;
  isBootstrap?: boolean;
}

export interface QuotationContractDraft {
  quotationId?: string;
  quotationNumber?: string;
  quotationVersion?: number;
  clientId?: string;
  clientName: string;
  clientPhone?: string;
  clientAddress?: string;
  clientEmail?: string;
  projectName: string;
  totalAmountIls: number;
  items: QuotationItem[];
  voltageClass?: BatteryVoltageClass;
  systemType?: SmartSystemArchitecture;
  stringConfig?: string;
  accessoriesSummary?: string[];
  systemSpec?: QuotationSystemSpec;
  comparisonOffer?: QuotationComparisonOffer;
  pricing?: QuotationPricingBreakdown;
  discount?: number;
  taxMode?: 'exclusive' | 'inclusive' | 'none';
  currency?: ContractCurrencyCode;
  exchangeRate?: number;
  extraCharges?: QuotationExtraCharges;
  paymentTerms?: string;
  deliveryTerms?: string;
  warrantyTerms?: string;
  notes?: string;
  nonce: number;
}

export type DailyGoalRole = 'technician' | 'sales' | 'all';
export type DailyGoalCategory =
  | 'installation'
  | 'maintenance'
  | 'sales_target'
  | 'collection'
  | 'follow_up';
export type DailyGoalStatus = 'pending' | 'achieved';

export interface DailyGoal {
  id: string;
  date: string;
  dueDate?: string;
  deadline?: string;
  title: string;
  assigneeName: string;
  teamRole: DailyGoalRole;
  category: DailyGoalCategory;
  targetValue?: number;
  unitLabel?: string;
  status: DailyGoalStatus;
  achievedAt?: string;
  notes?: string;
}

export interface ExpiringContractAlert {
  contractId: string;
  contractNumber: string;
  contractType: ContractType;
  clientName: string;
  clientPhone?: string;
  expiryDate: string;
  daysRemaining: number;
  contractTotal: number;
  currency: ContractCurrencyCode;
}

export interface WaScheduleConfig {
  enabled: boolean;
  triggerDaysBefore: number;
  sendTime: string;
  repeatEveryDays: number;
  templateKey: 'friendly' | 'urgent' | 'maintenance';
}

export interface WaReminderLogEntry {
  lastSentAt: string;
  sentCount: number;
  lastPhone: string;
}

export interface CustomWhatsAppTemplateRecord {
  id: string;
  name: string;
  description: string;
  mode: 'concise_pdf' | 'organized_summary' | 'scanned_copy' | 'renewal_notice' | 'full_table';
  body: string;
  isCustom?: boolean;
}

export type BackupRestoreScope =
  | 'all'
  | 'contracts'
  | 'inventory'
  | 'financials'
  | 'settings_site'
  | 'users';

export interface ErpBackupSnapshot {
  version: string;
  exportedAt: string;
  companyName?: string;
  settings?: AppSettings;
  userDirectory?: ManagedUserRecord[];
  projects: Project[];
  clients: Client[];
  suppliers: Supplier[];
  ledgerEntries: JournalEntry[];
  products: Product[];
  invoices: Invoice[];
  dailySales: DailySale[];
  expenses: ExpenseRecord[];
  checks: CheckRecord[];
  payrolls: TechnicianPayroll[];
  tickets: MaintenanceTicket[];
  solarSystems: SolarSystemPackage[];
  currencies: Currency[];
  partners: Partner[];
  partnerMovements: PartnerMovement[];
  savedContracts: SavedContract[];
  contractCatalog: ContractEquipmentItem[];
  contractAttachments: ContractAttachment[];
  dailyGoals: DailyGoal[];
  quotations: SavedQuotation[];
  wizardTemplates: ContractWizardTemplate[];
  suppliersDirectory: ContractSupplierDirectoryItem[];
}

export type PublicStockStatus = 'available' | 'low' | 'on_order' | 'out_of_stock';

export interface PublicProductItem {
  id: string;
  name: string;
  category: Product['category'];
  brand: string;
  model: string;
  connectionType?: ProductConnectionType;
  stockAvailability?: ProductStockAvailability;
  specs?: string;
  unit: string;
  stockStatus: PublicStockStatus;
  imageUrl?: string;
  thumbnailUrl?: string;
  galleryImages?: string[];
  sku?: string;
}

export interface PublicSolarSystemItem {
  id: string;
  name: string;
  capacityKW: number;
  description: string;
  components: string[];
  warrantyYears: number;
  targetAudience: 'سكني' | 'تجاري' | 'زراعي';
  imageUrl?: string;
}

export interface PublicProjectShowcaseItem {
  id: string;
  projectName: string;
  status: Exclude<ProjectStatus, 'canceled'>;
  assignedEngineer?: string;
  startDate?: string;
  sitePhotos: string[];
  equipmentHighlights: string[];
  summary?: string;
}

export interface PublicCompanyInfo {
  companyNameAr: string;
  companyNameEn: string;
  taglineAr: string;
  taglineEn: string;
  locationAr: string;
  locationEn: string;
  agentsAr: string;
  agentsEn: string;
  managers: CompanyManager[];
  logoDataUrl?: string;
  officialCurrency: OfficialCurrencyCode;
  ilsPerUsd: number;
  ilsPerJod: number;
  theme?: string;
}

export interface PublicServiceCardConfig {
  id: string;
  tag: string;
  title: string;
  description: string;
  imageUrl?: string;
}

export interface PublicAdvantageConfig {
  index: string;
  title: string;
  description: string;
}

export interface PublicAgencyConfig {
  name: string;
  note: string;
}

export interface PublicValueConfig {
  id: string;
  title: string;
  description: string;
}

export interface PublicOfficeConfig {
  id: string;
  name: string;
  address: string;
  phone?: string;
  whatsappNumber?: string;
  hours?: string;
}

export interface PublicStatConfig {
  id: string;
  value: string;
  label: string;
  note?: string;
}

export interface PublicCertificationConfig {
  id: string;
  code: string;
  title: string;
  issuer: string;
  description?: string;
}

export interface PublicTestimonialConfig {
  id: string;
  author: string;
  sector: string;
  quote: string;
  clientLabel?: string;
  location?: string;
  systemSize?: string;
}

export interface PublicFaqConfig {
  id: string;
  question: string;
  answer: string;
}

export type PublicInquiryStatus = 'new' | 'contacted' | 'quoted' | 'closed';

export interface PublicHeroSlideConfig {
  id: string;
  badge?: string;
  title: string;
  subtitle: string;
  caption?: string;
  imageUrl?: string;
  ctaLabel?: string;
  targetSection?: string;
}

export interface PublicCustomSectionConfig {
  id: string;
  tag?: string;
  title: string;
  body: string;
  imageUrl?: string;
  ctaLabel?: string;
  targetSection?: string;
  placement?: 'home' | 'after_services' | 'before_contact';
}

export interface PublicSiteConfig {
  promoEnabled?: boolean;
  promoBadge?: string;
  promoText?: string;
  promoCtaLabel?: string;

  heroEyebrow?: string;
  heroTitle?: string;
  heroSubtitle?: string;
  heroImageUrl?: string;
  heroImageCaption?: string;
  heroPrimaryCta?: string;
  heroSecondaryCta?: string;
  heroMetric4Value?: string;
  heroMetric4Label?: string;
  heroSlides?: PublicHeroSlideConfig[];
  customSections?: PublicCustomSectionConfig[];
  hiddenSectionIds?: string[];

  publicCompanyNameAr?: string;
  publicLocationAr?: string;
  publicAgentsAr?: string;
  publicTaglineAr?: string;
  publicLogoDataUrl?: string;

  aboutTag?: string;
  aboutTitle?: string;
  aboutText?: string;
  aboutSecondaryText?: string;

  visionTitle?: string;
  visionText?: string;
  missionTitle?: string;
  missionText?: string;

  valuesTag?: string;
  valuesTitle?: string;
  values?: PublicValueConfig[];

  promiseTitle?: string;
  promiseText?: string;

  stats?: PublicStatConfig[];
  certificationsTitle?: string;
  certifications?: PublicCertificationConfig[];
  testimonialsTitle?: string;
  testimonials?: PublicTestimonialConfig[];
  faqTitle?: string;
  faqs?: PublicFaqConfig[];

  servicesSectionTag?: string;
  servicesSectionTitle?: string;
  servicesSectionSubtitle?: string;
  servicesCards?: PublicServiceCardConfig[];
  agencies?: PublicAgencyConfig[];

  systemsSectionTag?: string;
  systemsSectionTitle?: string;
  systemsSectionSubtitle?: string;
  hiddenSystemIds?: string[];
  deletedSystemIds?: string[];
  systemImages?: Record<string, string>;

  productsSectionTag?: string;
  productsSectionTitle?: string;
  productsSectionSubtitle?: string;
  hiddenProductIds?: string[];
  outOfStockProductIds?: string[];

  projectsSectionTag?: string;
  projectsSectionTitle?: string;
  projectsSectionSubtitle?: string;
  hiddenProjectIds?: string[];
  advantagesTitle?: string;
  advantages?: PublicAdvantageConfig[];

  calculatorTitle?: string;
  calculatorSubtitle?: string;
  aiConsultantTitle?: string;
  aiConsultantSubtitle?: string;
  aiKnowledgeNotes?: string;
  contactTag?: string;
  contactTitle?: string;
  contactSubtitle?: string;
  whatsappNumber?: string;
  contactEmail?: string;
  officesTitle?: string;
  offices?: PublicOfficeConfig[];
  inquiryEmails?: string[];
  footerNote?: string;
}

export interface PublicShowcaseSnapshot {
  workspaceId: string;
  company: PublicCompanyInfo;
  siteConfig?: PublicSiteConfig;
  energySettings?: PublicEnergySettingsSnapshot;
  products: PublicProductItem[];
  solarSystems: PublicSolarSystemItem[];
  projects: PublicProjectShowcaseItem[];
  publishedAt: string;
}

export interface PublicInquiryPayload {
  name: string;
  company?: string;
  phone: string;
  city?: string;
  notes?: string;
  itemsSummary: string[];
}

export type AiUsageStatus =
  | 'success'
  | 'rate_limited'
  | 'cooldown'
  | 'domain_blocked'
  | 'validation_rejected'
  | 'fallback'
  | 'error';

export interface AiUsageLog {
  id: string;
  workspaceId: string;
  timestampIso: string;
  userLabel: string;
  requestCount: number;
  charCount: number;
  status: AiUsageStatus;
  provider:
    | 'gemini-free-tier'
    | 'groq'
    | 'local-knowledge-engine'
    | 'openai-compatible-free'
    | 'cache'
    | 'guard';
  mode: 'explain' | 'chat';
  systemType?: string;
  errorReason?: string;
}

export type AiLogProvider = 'gemini' | 'groq' | 'local' | 'cache' | 'guard';
export type AiLogStatus = 'success' | 'fallback' | 'cache_hit' | 'rate_limited' | 'error';

export interface AiLogRecord {
  id: string;
  workspaceId: string;
  timestampIso: string;
  provider: AiLogProvider;
  status: AiLogStatus;
  error: string;
  responseTime: number;
  userId: string;
}

export type SolarKnowledgeCategory =
  | 'solar_article'
  | 'deye'
  | 'jinko'
  | 'hv_battery'
  | 'faq';

export interface SolarKnowledgeArticle {
  id: string;
  workspaceId: string;
  category: SolarKnowledgeCategory;
  title: string;
  content: string;
  keywords: string[];
  isPublished: boolean;
  sortOrder: number;
}

export type AuditEntityType =
  | 'product'
  | 'price'
  | 'inventory'
  | 'supplier'
  | 'quotation'
  | 'user'
  | 'security';

export type AuditOperationType =
  | 'create'
  | 'update'
  | 'delete'
  | 'archive'
  | 'price_change'
  | 'pricing_override'
  | 'approval_requested'
  | 'approval_granted'
  | 'approval_rejected'
  | 'stock_added'
  | 'stock_deducted'
  | 'stock_reserved'
  | 'reservation_released'
  | 'stock_reset'
  | 'excel_import'
  | 'role_change'
  | 'permission_denied'
  | 'validation_failed';

export interface AuditLogRecord {
  id: string;
  entityType: AuditEntityType;
  entityId: string;
  entityName: string;
  operationType: AuditOperationType;
  fieldChanged?: string;
  oldValue?: string;
  newValue?: string;
  oldPurchasePrice?: number;
  newPurchasePrice?: number;
  oldSalePrice?: number;
  newSalePrice?: number;
  oldProfitPercentage?: number;
  newProfitPercentage?: number;
  quantityDelta?: number;
  supplierName?: string;
  reason?: string;
  performedBy: string;
  performedByName?: string;
  performedByRole?: string;
  timestampIso: string;
  status?: 'success' | 'failed';
}

export interface ExcelImportPreviewRow {
  rowNumber: number;
  sku?: string;
  barcode?: string;
  supplierName: string;
  supplierId?: string;
  rawCategory: string;
  category: Product['category'];
  subcategory?: string;
  brand: string;
  productName: string;
  productNameEn?: string;
  model: string;
  unit?: string;
  purchasePrice: number;
  profitPercentage: number;
  sellingPrice: number;
  wholesalePrice?: number;
  minSellingPrice?: number;
  quantity: number;
  warranty: string;
  status: 'valid' | 'warning' | 'error';
  errors: string[];
  warnings: string[];
  isDuplicate: boolean;
  existingProductId?: string;
  missingSupplier: boolean;
}

export interface ExcelImportPreviewResult {
  fileName: string;
  totalRows: number;
  validCount: number;
  warningCount: number;
  errorCount: number;
  missingColumns: string[];
  missingSupplierNames: string[];
  fileError?: string;
  rows: ExcelImportPreviewRow[];
  canExecute: boolean;
}
