import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  WORKSPACE_ID,
} from '../firebase';
import {
  AppSettings,
  AuditLogRecord,
  ContractEquipmentItem,
  ContractWizardTemplate,
  Currency,
  Partner,
  Product,
  PublicSiteConfig,
  SavedContract,
  SavedQuotation,
  SolarSystemPackage,
  Supplier,
} from '../types';
import { shouldUpgradeCatalogImage } from '../utils/productThumbnails';

export const ERP_COLLECTIONS = {
  projects: 'erp_projects',
  products: 'erp_products',
  clients: 'erp_clients',
  suppliers: 'erp_suppliers',
  invoices: 'erp_invoices',
  dailySales: 'erp_daily_sales',
  expenses: 'erp_expenses',
  checks: 'erp_checks',
  payrolls: 'erp_payrolls',
  tickets: 'erp_tickets',
  solarSystems: 'erp_solar_systems',
  currencies: 'erp_currencies',
  partners: 'erp_partners',
  partnerMovements: 'erp_partner_movements',
  journalEntries: 'erp_journal_entries',
  contractCatalog: 'erp_contract_catalog',
  savedContracts: 'erp_saved_contracts',
  contractAttachments: 'erp_contract_attachments',
  dailyGoals: 'erp_daily_goals',
  quotations: 'erp_quotations',
  wizardTemplates: 'erp_wizard_templates',
  optionTemplates: 'erp_option_templates',
  auditLogs: 'erp_audit_logs',
} as const;

export type ErpCollectionName = (typeof ERP_COLLECTIONS)[keyof typeof ERP_COLLECTIONS];

// Cache original Firestore server createdAt Timestamps per collection/docId so updates satisfy `d.createdAt == existing().createdAt`
const createdAtRegistry = new Map<string, Timestamp>();
const docWriteQueues = new Map<string, Promise<void>>();

function regKey(colName: string, docId: string): string {
  return `${colName}::${docId}`;
}

function enqueueDocWrite(key: string, task: () => Promise<void>): Promise<void> {
  const prev = docWriteQueues.get(key) || Promise.resolve();
  const next = prev.catch(() => {}).then(task);
  const tracked = next.finally(() => {
    if (docWriteQueues.get(key) === tracked) {
      docWriteQueues.delete(key);
    }
  });
  docWriteQueues.set(key, tracked);
  return next;
}

export function normalizeDocId(rawId: string): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9._\-]/g, '_')
    .slice(0, 120);
  return cleaned || `doc-${Date.now()}`;
}

export function stripUndefinedDeep<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (value instanceof Timestamp) return value;
  if (Array.isArray(value)) {
    return value
      .filter((v) => v !== undefined)
      .map((v) => stripUndefinedDeep(v)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

const META_MARKER_RE = /\n?\[\[meta:(\{[^\n]*\})\]\]\s*$/;

function packMetaIntoTextField(baseText: unknown, meta: Record<string, unknown>): string {
  const cleanText = typeof baseText === 'string' ? baseText.replace(META_MARKER_RE, '').trimEnd() : '';
  const hasAny = Object.keys(meta).length > 0;
  if (!hasAny) return cleanText;
  const serialized = JSON.stringify(meta);
  return cleanText ? `${cleanText}\n[[meta:${serialized}]]` : `[[meta:${serialized}]]`;
}

function unpackMetaFromTextField(rawText: unknown): { text: string; meta: Record<string, unknown> } {
  const str = typeof rawText === 'string' ? rawText : '';
  const m = str.match(META_MARKER_RE);
  if (!m) return { text: str, meta: {} };
  let meta: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(m[1]);
    if (parsed && typeof parsed === 'object') meta = parsed as Record<string, unknown>;
  } catch {
    meta = {};
  }
  const text = str.replace(META_MARKER_RE, '').trimEnd();
  return { text, meta };
}

const legacySchemaCollections = new Set<ErpCollectionName>();

function isPermissionDeniedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '').toLowerCase() : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    code === 'permission-denied' ||
    code.endsWith('/permission-denied') ||
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions')
  );
}

function serializeErpDocForFirestore(
  colName: ErpCollectionName,
  rawId: string,
  item: Record<string, unknown>,
  actorEmail?: string,
  overrideCreatedAt?: Timestamp,
  forceLegacySchema?: boolean
): { docId: string; payload: Record<string, unknown> } {
  const docId = normalizeDocId(rawId);
  const clean = stripUndefinedDeep({ ...item }) as Record<string, unknown>;
  const useLegacySchema = Boolean(forceLegacySchema || legacySchemaCollections.has(colName));

  // Pack UI extension fields cleanly inside permitted schema fields
  if (colName === ERP_COLLECTIONS.projects) {
    const meta: Record<string, unknown> = {};
    if (clean.isArchived === true) meta.a = 1;
    if (typeof clean.archivedAt === 'string' && clean.archivedAt) meta.at = clean.archivedAt.slice(0, 64);
    clean.notes = packMetaIntoTextField(clean.notes, meta);
    delete clean.isArchived;
    delete clean.archivedAt;
  }

  if (colName === ERP_COLLECTIONS.solarSystems) {
    const meta: Record<string, unknown> = {};
    if (clean.isActive === false) meta.active = 0;
    clean.description = packMetaIntoTextField(clean.description, meta);
    delete clean.isActive;
  }

  if (colName === ERP_COLLECTIONS.products) {
    const meta: Record<string, unknown> = {};
    if (clean.isPopular === true) meta.pop = 1;
    if (typeof clean.nameEn === 'string' && clean.nameEn.trim()) meta.ne = clean.nameEn.trim().slice(0, 220);
    if (typeof clean.subcategory === 'string' && clean.subcategory.trim()) meta.sub = clean.subcategory.trim().slice(0, 120);
    if (typeof clean.barcode === 'string' && clean.barcode.trim()) meta.bc = clean.barcode.trim().slice(0, 100);
    if (typeof clean.wholesalePrice === 'number' && Number.isFinite(clean.wholesalePrice)) meta.wp = clean.wholesalePrice;
    if (typeof clean.minSellingPrice === 'number' && Number.isFinite(clean.minSellingPrice)) meta.msp = clean.minSellingPrice;
    if (typeof clean.recommendedSellingPrice === 'number' && Number.isFinite(clean.recommendedSellingPrice)) meta.rsp = clean.recommendedSellingPrice;
    if (typeof clean.standardSellingPrice === 'number' && Number.isFinite(clean.standardSellingPrice)) meta.ssp = clean.standardSellingPrice;
    if (typeof clean.defaultDiscountPercent === 'number' && Number.isFinite(clean.defaultDiscountPercent)) meta.ddp = clean.defaultDiscountPercent;
    if (typeof clean.costCurrency === 'string' && clean.costCurrency) meta.cc = clean.costCurrency;
    if (typeof clean.exchangeRateAtPurchase === 'number' && Number.isFinite(clean.exchangeRateAtPurchase)) meta.fxp = clean.exchangeRateAtPurchase;
    if (typeof clean.supplierPurchasePrice === 'number' && Number.isFinite(clean.supplierPurchasePrice)) meta.spp = clean.supplierPurchasePrice;
    if (clean.landedCostBreakdown && typeof clean.landedCostBreakdown === 'object') meta.lcb = clean.landedCostBreakdown;
    if (typeof clean.pricingRuleMethod === 'string' && clean.pricingRuleMethod) meta.prm = clean.pricingRuleMethod;
    if (typeof clean.pricingRulePercent === 'number' && Number.isFinite(clean.pricingRulePercent)) meta.prp = clean.pricingRulePercent;
    if (Array.isArray(clean.variants) && clean.variants.length > 0) meta.var = clean.variants.slice(0, 25);
    if (clean.technicalSpecs && typeof clean.technicalSpecs === 'object') meta.ts = clean.technicalSpecs;
    if (useLegacySchema) {
      if (typeof clean.supplierId === 'string' && clean.supplierId.trim()) {
        meta.sid = clean.supplierId.trim().slice(0, 120);
      }
      if (typeof clean.profitPercentage === 'number' && Number.isFinite(clean.profitPercentage)) {
        meta.pp = clean.profitPercentage;
      }
      if (typeof clean.warranty === 'string' && clean.warranty.trim()) {
        meta.war = clean.warranty.trim().slice(0, 200);
      }
      if (typeof clean.active === 'boolean') {
        meta.act = clean.active ? 1 : 0;
      }
      delete clean.supplierId;
      delete clean.profitPercentage;
      delete clean.warranty;
      delete clean.active;
    }
    if (Object.keys(meta).length > 0 || typeof clean.specs === 'string') {
      const packed = packMetaIntoTextField(clean.specs, meta);
      if (packed) clean.specs = packed;
      else delete clean.specs;
    }
    delete clean.isPopular;
    delete clean.nameEn;
    delete clean.subcategory;
    delete clean.barcode;
    delete clean.wholesalePrice;
    delete clean.minSellingPrice;
    delete clean.recommendedSellingPrice;
    delete clean.standardSellingPrice;
    delete clean.defaultDiscountPercent;
    delete clean.costCurrency;
    delete clean.exchangeRateAtPurchase;
    delete clean.supplierPurchasePrice;
    delete clean.landedCostBreakdown;
    delete clean.pricingRuleMethod;
    delete clean.pricingRulePercent;
    delete clean.variants;
    delete clean.technicalSpecs;
  }

  if (colName === ERP_COLLECTIONS.clients) {
    const meta: Record<string, unknown> = {};
    if (typeof clean.taxNumber === 'string' && clean.taxNumber.trim()) meta.tax = clean.taxNumber.trim().slice(0, 80);
    if (typeof clean.notes === 'string' && clean.notes.trim()) meta.nt = clean.notes.trim().slice(0, 1000);
    if (typeof clean.pricingTier === 'string' && clean.pricingTier) meta.pt = clean.pricingTier;
    if (typeof clean.customDiscountPercent === 'number' && Number.isFinite(clean.customDiscountPercent)) meta.cdp = clean.customDiscountPercent;
    if (Array.isArray(clean.attachments) && clean.attachments.length > 0) meta.att = clean.attachments.slice(0, 10);
    if (Object.keys(meta).length > 0 || typeof clean.address === 'string') {
      clean.address = packMetaIntoTextField(clean.address || '', meta);
    }
    delete clean.taxNumber;
    delete clean.notes;
    delete clean.pricingTier;
    delete clean.customDiscountPercent;
    delete clean.attachments;
  }

  if (colName === ERP_COLLECTIONS.suppliers && useLegacySchema) {
    const meta: Record<string, unknown> = {};
    if (typeof clean.status === 'string' && clean.status) {
      meta.st = clean.status;
    }
    if (typeof clean.address === 'string' && clean.address.trim()) {
      meta.addr = clean.address.trim().slice(0, 240);
    }
    if (typeof clean.notes === 'string' && clean.notes.trim()) {
      meta.nt = clean.notes.trim().slice(0, 800);
    }
    const baseCountry =
      typeof clean.country === 'string' && clean.country.trim()
        ? clean.country
        : typeof clean.address === 'string' && clean.address.trim()
          ? clean.address.trim()
          : 'فلسطين';
    const packed = packMetaIntoTextField(baseCountry, meta);
    if (packed) clean.country = packed;
    delete clean.status;
    delete clean.address;
    delete clean.notes;
  }

  if (colName === ERP_COLLECTIONS.quotations) {
    const meta: Record<string, unknown> = {};
    if (typeof clean.status === 'string' && clean.status) meta.s = clean.status;
    if (typeof clean.assignedEngineer === 'string' && clean.assignedEngineer.trim()) {
      meta.e = clean.assignedEngineer.trim().slice(0, 120);
    }
    if (typeof clean.clientEmail === 'string' && clean.clientEmail.trim()) {
      meta.em = clean.clientEmail.trim().slice(0, 160);
    }
    if (typeof clean.currentVersion === 'number' && Number.isFinite(clean.currentVersion)) {
      meta.v = Math.max(1, Math.round(clean.currentVersion));
    }
    if (clean.isArchived === true) meta.arch = 1;
    if (typeof clean.archivedAt === 'string' && clean.archivedAt) {
      meta.archAt = clean.archivedAt.slice(0, 64);
    }
    if (typeof clean.convertedContractId === 'string' && clean.convertedContractId) {
      meta.cid = clean.convertedContractId.slice(0, 120);
    }
    if (typeof clean.convertedContractNumber === 'string' && clean.convertedContractNumber) {
      meta.cnum = clean.convertedContractNumber.slice(0, 120);
    }
    if (typeof clean.createdBy === 'string' && clean.createdBy) {
      meta.cb = clean.createdBy.slice(0, 140);
    }
    if (typeof clean.createdAt === 'string' && clean.createdAt) {
      meta.ca = clean.createdAt.slice(0, 64);
    }
    if (clean.systemSpec && typeof clean.systemSpec === 'object') {
      meta.sys = clean.systemSpec;
    }
    if (clean.pricing && typeof clean.pricing === 'object') {
      meta.pr = clean.pricing;
    }
    if (Array.isArray(clean.versions) && clean.versions.length > 0) {
      meta.ver = clean.versions.slice(-15).map((v: Record<string, unknown>) => {
        if (!v || typeof v !== 'object' || !Array.isArray(v.comparisonOffers)) return v;
        return {
          ...v,
          comparisonOffers: v.comparisonOffers.slice(0, 12).map((co: Record<string, unknown>) => {
            if (!co || typeof co !== 'object') return co;
            const trimmed = { ...co };
            delete trimmed.validationReport;
            return trimmed;
          }),
        };
      });
    }
    if (Array.isArray(clean.activityLogs) && clean.activityLogs.length > 0) {
      meta.log = clean.activityLogs.slice(0, 50);
    }
    if (typeof clean.templateType === 'string' && clean.templateType) {
      meta.tmpl = clean.templateType;
    }
    if (typeof clean.preparedBy === 'string' && clean.preparedBy.trim()) {
      meta.prep = clean.preparedBy.trim().slice(0, 120);
    }
    if (typeof clean.reviewedBy === 'string' && clean.reviewedBy.trim()) {
      meta.rev = clean.reviewedBy.trim().slice(0, 120);
    }
    if (typeof clean.companyPhone === 'string' && clean.companyPhone.trim()) {
      meta.cph = clean.companyPhone.trim().slice(0, 80);
    }
    if (typeof clean.companyEmail === 'string' && clean.companyEmail.trim()) {
      meta.cem = clean.companyEmail.trim().slice(0, 160);
    }
    if (typeof clean.companyWebsite === 'string' && clean.companyWebsite.trim()) {
      meta.cwb = clean.companyWebsite.trim().slice(0, 200);
    }
    if (typeof clean.systemDescription === 'string' && clean.systemDescription.trim()) {
      meta.sdesc = clean.systemDescription.trim().slice(0, 1500);
    }
    if (typeof clean.monthlyBillIls === 'number' && Number.isFinite(clean.monthlyBillIls)) {
      meta.mbill = clean.monthlyBillIls;
    }
    if (typeof clean.kwhTariffIls === 'number' && Number.isFinite(clean.kwhTariffIls)) {
      meta.tariff = clean.kwhTariffIls;
    }
    if (typeof clean.bmsCountOverride === 'number' && Number.isFinite(clean.bmsCountOverride)) {
      meta.bmsOv = clean.bmsCountOverride;
    }
    if (typeof clean.cabinetCountOverride === 'number' && Number.isFinite(clean.cabinetCountOverride)) {
      meta.cabOv = clean.cabinetCountOverride;
    }
    if (typeof clean.phaseTypeOverride === 'string' && clean.phaseTypeOverride) {
      meta.phOv = clean.phaseTypeOverride;
    }
    if (clean.showItemPrices === true) {
      meta.sip = 1;
    }
    if (clean.isComparisonOffer === true) {
      meta.cmp = 1;
    }
    if (Array.isArray(clean.comparisonOffers) && clean.comparisonOffers.length > 0) {
      meta.offers = clean.comparisonOffers.slice(0, 12);
    }
    if (typeof clean.currency === 'string' && clean.currency) {
      meta.cur = clean.currency;
    }
    if (typeof clean.exchangeRate === 'number' && Number.isFinite(clean.exchangeRate)) {
      meta.fx = clean.exchangeRate;
    }
    if (clean.extraCharges && typeof clean.extraCharges === 'object') {
      meta.xchg = clean.extraCharges;
    }
    if (typeof clean.paymentTerms === 'string' && clean.paymentTerms.trim()) {
      meta.pterm = clean.paymentTerms.trim().slice(0, 600);
    }
    if (typeof clean.deliveryTerms === 'string' && clean.deliveryTerms.trim()) {
      meta.dterm = clean.deliveryTerms.trim().slice(0, 600);
    }
    if (typeof clean.warrantyTerms === 'string' && clean.warrantyTerms.trim()) {
      meta.wterm = clean.warrantyTerms.trim().slice(0, 600);
    }
    if (typeof clean.approvedAt === 'string' && clean.approvedAt) {
      meta.appAt = clean.approvedAt.slice(0, 64);
    }
    if (typeof clean.approvedBy === 'string' && clean.approvedBy) {
      meta.appBy = clean.approvedBy.slice(0, 140);
    }
    if (Array.isArray(clean.groups) && clean.groups.length > 0) {
      meta.grps = clean.groups.slice(0, 30);
    }
    if (typeof clean.internalNotes === 'string' && clean.internalNotes.trim()) {
      meta.inotes = clean.internalNotes.trim().slice(0, 1500);
    }
    if (clean.documentLang === 'en' || clean.documentLang === 'ar') {
      meta.dlang = clean.documentLang;
    }
    if (typeof clean.pricingMethod === 'string' && clean.pricingMethod) {
      meta.pm = clean.pricingMethod;
    }
    if (typeof clean.targetProfitPercent === 'number' && Number.isFinite(clean.targetProfitPercent)) {
      meta.tpp = clean.targetProfitPercent;
    }
    if (typeof clean.appliedPricingRuleSource === 'string' && clean.appliedPricingRuleSource) {
      meta.prs = clean.appliedPricingRuleSource;
    }
    if (typeof clean.customerPricingTier === 'string' && clean.customerPricingTier) {
      meta.cpt = clean.customerPricingTier;
    }
    if (typeof clean.projectRulePercent === 'number' && Number.isFinite(clean.projectRulePercent)) {
      meta.prp = clean.projectRulePercent;
    }
    if (typeof clean.projectRuleMethod === 'string' && clean.projectRuleMethod) {
      meta.prm = clean.projectRuleMethod;
    }
    if (typeof clean.approvalStatus === 'string' && clean.approvalStatus) {
      meta.as = clean.approvalStatus;
    }
    if (typeof clean.approvalRequestedBy === 'string' && clean.approvalRequestedBy) {
      meta.arb = clean.approvalRequestedBy.slice(0, 140);
    }
    if (typeof clean.approvalRequestedAt === 'string' && clean.approvalRequestedAt) {
      meta.ara = clean.approvalRequestedAt.slice(0, 64);
    }
    if (typeof clean.approvalReason === 'string' && clean.approvalReason.trim()) {
      meta.ar = clean.approvalReason.trim().slice(0, 600);
    }
    if (typeof clean.rejectionReason === 'string' && clean.rejectionReason.trim()) {
      meta.rr = clean.rejectionReason.trim().slice(0, 600);
    }
    if (typeof clean.lockedExchangeRate === 'number' && Number.isFinite(clean.lockedExchangeRate)) {
      meta.fxLock = clean.lockedExchangeRate;
    }
    if (clean.pricingCompliance && typeof clean.pricingCompliance === 'object') {
      meta.pc = clean.pricingCompliance;
    }
    if (clean.roiAssumptions && typeof clean.roiAssumptions === 'object') {
      meta.roi = clean.roiAssumptions;
    }
    if (typeof clean.salesRep === 'string' && clean.salesRep.trim()) {
      meta.srep = clean.salesRep.trim().slice(0, 120);
    }
    clean.notes = packMetaIntoTextField(clean.notes, meta);
    delete clean.status;
    delete clean.assignedEngineer;
    delete clean.clientEmail;
    delete clean.currentVersion;
    delete clean.isArchived;
    delete clean.archivedAt;
    delete clean.convertedContractId;
    delete clean.convertedContractNumber;
    delete clean.createdBy;
    delete clean.systemSpec;
    delete clean.pricing;
    delete clean.versions;
    delete clean.activityLogs;
    delete clean.templateType;
    delete clean.preparedBy;
    delete clean.reviewedBy;
    delete clean.companyPhone;
    delete clean.companyEmail;
    delete clean.companyWebsite;
    delete clean.systemDescription;
    delete clean.monthlyBillIls;
    delete clean.kwhTariffIls;
    delete clean.bmsCountOverride;
    delete clean.cabinetCountOverride;
    delete clean.phaseTypeOverride;
    delete clean.showItemPrices;
    delete clean.isComparisonOffer;
    delete clean.comparisonOffers;
    delete clean.currency;
    delete clean.exchangeRate;
    delete clean.extraCharges;
    delete clean.paymentTerms;
    delete clean.deliveryTerms;
    delete clean.warrantyTerms;
    delete clean.approvedAt;
    delete clean.approvedBy;
    delete clean.groups;
    delete clean.internalNotes;
    delete clean.documentLang;
    delete clean.pricingMethod;
    delete clean.targetProfitPercent;
    delete clean.appliedPricingRuleSource;
    delete clean.customerPricingTier;
    delete clean.projectRulePercent;
    delete clean.projectRuleMethod;
    delete clean.approvalStatus;
    delete clean.approvalRequestedBy;
    delete clean.approvalRequestedAt;
    delete clean.approvalReason;
    delete clean.rejectionReason;
    delete clean.lockedExchangeRate;
    delete clean.pricingCompliance;
    delete clean.roiAssumptions;
    delete clean.salesRep;
  }

  // Map domain string ISO fields away from Firestore server Timestamp fields
  if (colName === ERP_COLLECTIONS.savedContracts || colName === ERP_COLLECTIONS.quotations) {
    clean.updatedAtIso =
      typeof clean.updatedAt === 'string' && clean.updatedAt.trim()
        ? clean.updatedAt.trim().slice(0, 64)
        : new Date().toISOString();
  }
  if (colName === ERP_COLLECTIONS.wizardTemplates || colName === ERP_COLLECTIONS.optionTemplates) {
    clean.createdAtIso =
      typeof clean.createdAt === 'string' && clean.createdAt.trim()
        ? clean.createdAt.trim().slice(0, 64)
        : new Date().toISOString();
  }

  delete clean.createdAt;
  delete clean.updatedAt;

  const existingCreatedAt = overrideCreatedAt || createdAtRegistry.get(regKey(colName, docId));

  const payload: Record<string, unknown> = {
    ...clean,
    id: docId,
    workspaceId: WORKSPACE_ID,
    ...(actorEmail ? { updatedBy: actorEmail.slice(0, 160) } : {}),
    createdAt: existingCreatedAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  return { docId, payload };
}

function deserializeErpDocFromFirestore<T>(
  colName: ErpCollectionName,
  docId: string,
  raw: Record<string, unknown>
): T {
  if (raw.createdAt instanceof Timestamp) {
    createdAtRegistry.set(regKey(colName, docId), raw.createdAt);
  }

  const copy: Record<string, unknown> = { ...raw };
  delete copy.workspaceId;
  delete copy.updatedBy;
  delete copy.createdAt;
  delete copy.updatedAt;

  if (colName === ERP_COLLECTIONS.projects) {
    const { text, meta } = unpackMetaFromTextField(copy.notes);
    copy.notes = text;
    if (meta.a === 1) copy.isArchived = true;
    if (typeof meta.at === 'string') copy.archivedAt = meta.at;
  }

  if (colName === ERP_COLLECTIONS.solarSystems) {
    const { text, meta } = unpackMetaFromTextField(copy.description);
    copy.description = text;
    if (meta.active === 0) copy.isActive = false;
  }

  if (colName === ERP_COLLECTIONS.products) {
    const { text, meta } = unpackMetaFromTextField(copy.specs);
    copy.specs = text || undefined;
    if (meta.pop === 1) copy.isPopular = true;
    if (typeof meta.ne === 'string') copy.nameEn = meta.ne;
    if (typeof meta.sub === 'string') copy.subcategory = meta.sub;
    if (typeof meta.bc === 'string') copy.barcode = meta.bc;
    if (typeof meta.wp === 'number') copy.wholesalePrice = meta.wp;
    if (typeof meta.msp === 'number') copy.minSellingPrice = meta.msp;
    if (typeof meta.rsp === 'number') copy.recommendedSellingPrice = meta.rsp;
    if (typeof meta.ssp === 'number') copy.standardSellingPrice = meta.ssp;
    if (typeof meta.ddp === 'number') copy.defaultDiscountPercent = meta.ddp;
    if (typeof meta.cc === 'string') copy.costCurrency = meta.cc;
    if (typeof meta.fxp === 'number') copy.exchangeRateAtPurchase = meta.fxp;
    if (typeof meta.spp === 'number') copy.supplierPurchasePrice = meta.spp;
    if (meta.lcb && typeof meta.lcb === 'object') copy.landedCostBreakdown = meta.lcb;
    if (typeof meta.prm === 'string') copy.pricingRuleMethod = meta.prm;
    if (typeof meta.prp === 'number') copy.pricingRulePercent = meta.prp;
    if (Array.isArray(meta.var)) copy.variants = meta.var;
    if (meta.ts && typeof meta.ts === 'object') copy.technicalSpecs = meta.ts;
    if (typeof meta.sid === 'string' && !copy.supplierId) copy.supplierId = meta.sid;
    if (typeof meta.pp === 'number' && copy.profitPercentage === undefined) copy.profitPercentage = meta.pp;
    if (typeof meta.war === 'string' && !copy.warranty) copy.warranty = meta.war;
    if (typeof meta.act === 'number' && copy.active === undefined) copy.active = meta.act !== 0;
  }

  if (colName === ERP_COLLECTIONS.clients) {
    const { text, meta } = unpackMetaFromTextField(copy.address);
    copy.address = text;
    if (typeof meta.tax === 'string') copy.taxNumber = meta.tax;
    if (typeof meta.nt === 'string') copy.notes = meta.nt;
    if (typeof meta.pt === 'string') copy.pricingTier = meta.pt;
    if (typeof meta.cdp === 'number') copy.customDiscountPercent = meta.cdp;
    if (Array.isArray(meta.att)) copy.attachments = meta.att;
  }

  if (colName === ERP_COLLECTIONS.suppliers) {
    const { text, meta } = unpackMetaFromTextField(copy.country);
    copy.country = text || undefined;
    if (typeof meta.st === 'string' && !copy.status) copy.status = meta.st;
    if (typeof meta.addr === 'string' && !copy.address) copy.address = meta.addr;
    if (typeof meta.nt === 'string' && !copy.notes) copy.notes = meta.nt;
  }

  if (colName === ERP_COLLECTIONS.quotations) {
    const { text, meta } = unpackMetaFromTextField(copy.notes);
    copy.notes = text
      .split(/\n+/)
      .map((l) => l.trim())
      .filter((l) => l && !/عرض\s+سعر\s+أولي\s*[—–-]?\s*قابل\s+للتعديل\s+والمراجعة\s+حسب\s+رغبة\s+العميل\.?/i.test(l))
      .join('\n');
    if (typeof meta.s === 'string') copy.status = meta.s;
    if (typeof meta.e === 'string') copy.assignedEngineer = meta.e;
    if (typeof meta.em === 'string') copy.clientEmail = meta.em;
    if (typeof meta.v === 'number') copy.currentVersion = meta.v;
    if (meta.arch === 1) copy.isArchived = true;
    if (typeof meta.archAt === 'string') copy.archivedAt = meta.archAt;
    if (typeof meta.cid === 'string') copy.convertedContractId = meta.cid;
    if (typeof meta.cnum === 'string') copy.convertedContractNumber = meta.cnum;
    if (typeof meta.cb === 'string') copy.createdBy = meta.cb;
    if (typeof meta.ca === 'string') copy.createdAt = meta.ca;
    else if (raw.createdAt instanceof Timestamp) {
      copy.createdAt = raw.createdAt.toDate().toISOString();
    }
    if (meta.sys && typeof meta.sys === 'object') copy.systemSpec = meta.sys;
    if (meta.pr && typeof meta.pr === 'object') copy.pricing = meta.pr;
    if (Array.isArray(meta.ver)) copy.versions = meta.ver;
    if (Array.isArray(meta.log)) copy.activityLogs = meta.log;
    if (typeof meta.tmpl === 'string') copy.templateType = meta.tmpl;
    if (typeof meta.prep === 'string') copy.preparedBy = meta.prep;
    if (typeof meta.rev === 'string') copy.reviewedBy = meta.rev;
    if (typeof meta.cph === 'string') copy.companyPhone = meta.cph;
    if (typeof meta.cem === 'string') copy.companyEmail = meta.cem;
    if (typeof meta.cwb === 'string') copy.companyWebsite = meta.cwb;
    if (typeof meta.sdesc === 'string') copy.systemDescription = meta.sdesc;
    if (typeof meta.mbill === 'number') copy.monthlyBillIls = meta.mbill;
    if (typeof meta.tariff === 'number') copy.kwhTariffIls = meta.tariff;
    if (typeof meta.bmsOv === 'number') copy.bmsCountOverride = meta.bmsOv;
    if (typeof meta.cabOv === 'number') copy.cabinetCountOverride = meta.cabOv;
    if (typeof meta.phOv === 'string') copy.phaseTypeOverride = meta.phOv;
    if (meta.sip === 1) copy.showItemPrices = true;
    if (meta.cmp === 1) copy.isComparisonOffer = true;
    if (Array.isArray(meta.offers)) copy.comparisonOffers = meta.offers;
    if (typeof meta.cur === 'string') copy.currency = meta.cur;
    if (typeof meta.fx === 'number') copy.exchangeRate = meta.fx;
    if (meta.xchg && typeof meta.xchg === 'object') copy.extraCharges = meta.xchg;
    if (typeof meta.pterm === 'string') copy.paymentTerms = meta.pterm;
    if (typeof meta.dterm === 'string') copy.deliveryTerms = meta.dterm;
    if (typeof meta.wterm === 'string') copy.warrantyTerms = meta.wterm;
    if (typeof meta.appAt === 'string') copy.approvedAt = meta.appAt;
    if (typeof meta.appBy === 'string') copy.approvedBy = meta.appBy;
    if (Array.isArray(meta.grps)) copy.groups = meta.grps;
    if (typeof meta.inotes === 'string') copy.internalNotes = meta.inotes;
    if (meta.dlang === 'en' || meta.dlang === 'ar') copy.documentLang = meta.dlang;
    if (typeof meta.pm === 'string') copy.pricingMethod = meta.pm;
    if (typeof meta.tpp === 'number') copy.targetProfitPercent = meta.tpp;
    if (typeof meta.prs === 'string') copy.appliedPricingRuleSource = meta.prs;
    if (typeof meta.cpt === 'string') copy.customerPricingTier = meta.cpt;
    if (typeof meta.prp === 'number') copy.projectRulePercent = meta.prp;
    if (typeof meta.prm === 'string') copy.projectRuleMethod = meta.prm;
    if (typeof meta.as === 'string') copy.approvalStatus = meta.as;
    if (typeof meta.arb === 'string') copy.approvalRequestedBy = meta.arb;
    if (typeof meta.ara === 'string') copy.approvalRequestedAt = meta.ara;
    if (typeof meta.ar === 'string') copy.approvalReason = meta.ar;
    if (typeof meta.rr === 'string') copy.rejectionReason = meta.rr;
    if (typeof meta.fxLock === 'number') copy.lockedExchangeRate = meta.fxLock;
    if (meta.pc && typeof meta.pc === 'object') copy.pricingCompliance = meta.pc;
    if (meta.roi && typeof meta.roi === 'object') copy.roiAssumptions = meta.roi;
    if (typeof meta.srep === 'string') copy.salesRep = meta.srep;
  }

  if (colName === ERP_COLLECTIONS.savedContracts || colName === ERP_COLLECTIONS.quotations) {
    if (typeof copy.updatedAtIso === 'string') {
      copy.updatedAt = copy.updatedAtIso;
    } else if (raw.updatedAt instanceof Timestamp) {
      copy.updatedAt = raw.updatedAt.toDate().toISOString();
    } else {
      copy.updatedAt = new Date().toISOString();
    }
    delete copy.updatedAtIso;
  }

  if (colName === ERP_COLLECTIONS.wizardTemplates || colName === ERP_COLLECTIONS.optionTemplates) {
    if (typeof copy.createdAtIso === 'string') {
      copy.createdAt = copy.createdAtIso;
    } else if (raw.createdAt instanceof Timestamp) {
      copy.createdAt = raw.createdAt.toDate().toISOString();
    } else {
      copy.createdAt = new Date().toISOString();
    }
    delete copy.createdAtIso;
  }

  if (colName === ERP_COLLECTIONS.currencies) {
    delete copy.id;
  }

  return copy as T;
}

export function subscribeErpCollection<T>(
  colName: ErpCollectionName,
  onData: (items: T[], meta: { fromServer: boolean; empty: boolean }) => void,
  onError?: (err: Error) => void
): () => void {
  const q = query(
    collection(db, colName),
    where('workspaceId', '==', WORKSPACE_ID)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) =>
        deserializeErpDocFromFirestore<T>(
          colName,
          d.id,
          d.data() as Record<string, unknown>
        )
      );
      onData(list, {
        fromServer: !snapshot.metadata.fromCache,
        empty: snapshot.empty,
      });
    },
    (err) => {
      if (onError) {
        onError(err);
      } else {
        handleFirestoreError(err, OperationType.LIST, colName);
      }
    }
  );
}

export async function upsertErpDoc(
  colName: ErpCollectionName,
  rawId: string,
  item: Record<string, unknown>,
  actorEmail?: string
): Promise<void> {
  const docId = normalizeDocId(rawId);
  const queueKey = regKey(colName, docId);
  return enqueueDocWrite(queueKey, async () => {
    const ref = doc(db, colName, docId);
    let existingCreatedAt = createdAtRegistry.get(queueKey);

    if (!existingCreatedAt) {
      try {
        const serverSnap = await getDocFromServer(ref);
        if (serverSnap.exists()) {
          const data = serverSnap.data() as Record<string, unknown>;
          if (data?.createdAt instanceof Timestamp) {
            existingCreatedAt = data.createdAt;
            createdAtRegistry.set(queueKey, existingCreatedAt);
          }
        }
      } catch {
        try {
          const cacheSnap = await getDoc(ref);
          if (cacheSnap.exists()) {
            const data = cacheSnap.data() as Record<string, unknown>;
            if (data?.createdAt instanceof Timestamp) {
              existingCreatedAt = data.createdAt;
              createdAtRegistry.set(queueKey, existingCreatedAt);
            }
          }
        } catch {
          // Proceed with create timestamp if unreadable
        }
      }
    }

    const { payload } = serializeErpDocForFirestore(
      colName,
      docId,
      item,
      actorEmail,
      existingCreatedAt
    );

    const recordCreatedAt = async () => {
      if (!existingCreatedAt) {
        try {
          const createdSnap = await getDocFromServer(ref);
          const createdTs = createdSnap.data()?.createdAt;
          if (createdTs instanceof Timestamp) {
            createdAtRegistry.set(queueKey, createdTs);
          }
        } catch {
          // Will populate from onSnapshot
        }
      }
    };

    try {
      await setDoc(ref, payload);
      await recordCreatedAt();
    } catch (err) {
      if (
        (colName === ERP_COLLECTIONS.products || colName === ERP_COLLECTIONS.suppliers) &&
        isPermissionDeniedError(err) &&
        !legacySchemaCollections.has(colName)
      ) {
        legacySchemaCollections.add(colName);
        const { payload: legacyPayload } = serializeErpDocForFirestore(
          colName,
          docId,
          item,
          actorEmail,
          existingCreatedAt,
          true
        );
        try {
          await setDoc(ref, legacyPayload);
          await recordCreatedAt();
          return;
        } catch (retryErr) {
          handleFirestoreError(retryErr, OperationType.WRITE, `${colName}/${docId}`);
        }
      }
      handleFirestoreError(err, OperationType.WRITE, `${colName}/${docId}`);
    }
  });
}

export async function deleteErpDoc(
  colName: ErpCollectionName,
  rawId: string
): Promise<void> {
  const docId = normalizeDocId(rawId);
  const queueKey = regKey(colName, docId);
  return enqueueDocWrite(queueKey, async () => {
    const ref = doc(db, colName, docId);
    try {
      await deleteDoc(ref);
      createdAtRegistry.delete(queueKey);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${colName}/${docId}`);
    }
  });
}

export async function syncErpCollectionDiff<T extends Record<string, any>>(
  colName: ErpCollectionName,
  prevList: T[],
  nextList: T[],
  options: {
    actorEmail?: string;
    canEdit: boolean;
    canDelete: boolean;
    getId?: (item: T) => string;
  }
): Promise<void> {
  const getId = options.getId || ((item: T) => String(item.id || ''));
  const prevMap = new Map<string, T>();
  prevList.forEach((item) => {
    const k = normalizeDocId(getId(item));
    if (k) prevMap.set(k, item);
  });

  const nextMap = new Map<string, T>();
  nextList.forEach((item) => {
    const k = normalizeDocId(getId(item));
    if (k) nextMap.set(k, item);
  });

  const toUpsert: Array<{ id: string; item: T }> = [];
  const toDelete: string[] = [];

  nextMap.forEach((nextItem, id) => {
    const prevItem = prevMap.get(id);
    if (!prevItem || JSON.stringify(prevItem) !== JSON.stringify(nextItem)) {
      toUpsert.push({ id, item: nextItem });
    }
  });

  prevMap.forEach((_prevItem, id) => {
    if (!nextMap.has(id)) {
      toDelete.push(id);
    }
  });

  if (options.canEdit && toUpsert.length > 0) {
    await Promise.all(
      toUpsert.map(({ id, item }) =>
        upsertErpDoc(colName, id, item, options.actorEmail)
      )
    );
  }

  if (options.canDelete && toDelete.length > 0) {
    await Promise.all(toDelete.map((id) => deleteErpDoc(colName, id)));
  }
}

export async function batchSeedErpCollection<T extends Record<string, any>>(
  colName: ErpCollectionName,
  items: T[],
  options: {
    actorEmail?: string;
    getId?: (item: T) => string;
  }
): Promise<void> {
  if (items.length === 0) return;
  const getId = options.getId || ((item: T) => String(item.id || ''));
  const snap = await getDocs(
    query(collection(db, colName), where('workspaceId', '==', WORKSPACE_ID))
  );
  if (!snap.empty) return;

  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += 400) {
    chunks.push(items.slice(i, i + 400));
  }

  for (const chunk of chunks) {
    const commitChunk = async (forceLegacy?: boolean) => {
      const batch = writeBatch(db);
      for (const item of chunk) {
        const { docId, payload } = serializeErpDocForFirestore(
          colName,
          getId(item),
          item,
          options.actorEmail,
          undefined,
          forceLegacy
        );
        batch.set(doc(db, colName, docId), payload);
      }
      await batch.commit();
    };

    try {
      await commitChunk();
    } catch (err) {
      if (
        (colName === ERP_COLLECTIONS.products || colName === ERP_COLLECTIONS.suppliers) &&
        isPermissionDeniedError(err) &&
        !legacySchemaCollections.has(colName)
      ) {
        legacySchemaCollections.add(colName);
        await commitChunk(true);
      } else {
        throw err;
      }
    }
  }
}

export async function clearErpCollection(
  colName: ErpCollectionName
): Promise<void> {
  const snap = await getDocs(
    query(collection(db, colName), where('workspaceId', '==', WORKSPACE_ID))
  );
  if (snap.empty) return;

  const docs = snap.docs;
  for (let i = 0; i < docs.length; i += 400) {
    const batch = writeBatch(db);
    docs.slice(i, i + 400).forEach((d) => {
      batch.delete(d.ref);
      createdAtRegistry.delete(regKey(colName, d.id));
    });
    await batch.commit();
  }
}

export async function seedInitialWorkspaceDataIfNeeded(params: {
  actorEmail: string;
  products: Product[];
  suppliers: Supplier[];
  solarSystems: SolarSystemPackage[];
  currencies: Currency[];
  partners: Partner[];
  contractCatalog: ContractEquipmentItem[];
}): Promise<void> {
  try {
    await Promise.all([
      batchSeedErpCollection(ERP_COLLECTIONS.products, params.products, {
        actorEmail: params.actorEmail,
      }),
      batchSeedErpCollection(ERP_COLLECTIONS.suppliers, params.suppliers, {
        actorEmail: params.actorEmail,
      }),
      batchSeedErpCollection(ERP_COLLECTIONS.solarSystems, params.solarSystems, {
        actorEmail: params.actorEmail,
      }),
      batchSeedErpCollection(ERP_COLLECTIONS.currencies, params.currencies, {
        actorEmail: params.actorEmail,
        getId: (c) => c.code,
      }),
      batchSeedErpCollection(ERP_COLLECTIONS.partners, params.partners, {
        actorEmail: params.actorEmail,
      }),
      batchSeedErpCollection(ERP_COLLECTIONS.contractCatalog, params.contractCatalog, {
        actorEmail: params.actorEmail,
      }),
    ]);
  } catch (err) {
    console.warn('Initial ERP seed check skipped:', err);
  }
}

export async function seedMissingSupplierCatalog(params: {
  actorEmail: string;
  supplier: Supplier;
  products: Product[];
  forceMissingItems?: boolean;
}): Promise<{ supplierAdded: boolean; productsAdded: number; productsUpdated?: number; error?: string }> {
  let supplierAdded = false;
  let productsAdded = 0;
  let productsUpdated = 0;

  try {
    const [supSnap, prodSnap] = await Promise.all([
      getDocs(query(collection(db, ERP_COLLECTIONS.suppliers), where('workspaceId', '==', WORKSPACE_ID))),
      getDocs(query(collection(db, ERP_COLLECTIONS.products), where('workspaceId', '==', WORKSPACE_ID))),
    ]);

    const existingSupIds = new Set<string>();
    const existingSupNames = new Set<string>();
    supSnap.docs.forEach((d) => {
      existingSupIds.add(d.id);
      const data = d.data() as Record<string, unknown>;
      const n = String(data.name || '').trim().toLowerCase();
      const cn = String(data.companyName || '').trim().toLowerCase();
      if (n) existingSupNames.add(n);
      if (cn) existingSupNames.add(cn);
    });

    const targetSupId = normalizeDocId(params.supplier.id);
    const targetSupName = (params.supplier.name || '').trim().toLowerCase();
    const targetSupCompany = (params.supplier.companyName || '').trim().toLowerCase();
    const hasSupplier =
      existingSupIds.has(targetSupId) ||
      (targetSupName && existingSupNames.has(targetSupName)) ||
      (targetSupCompany && existingSupNames.has(targetSupCompany));

    const existingProdById = new Map<string, { product: Product; createdAt?: Timestamp }>();
    const existingProdBySku = new Map<string, { docId: string; product: Product; createdAt?: Timestamp }>();

    prodSnap.docs.forEach((d) => {
      const raw = d.data() as Record<string, unknown>;
      const deserialized = deserializeErpDocFromFirestore<Product>(
        ERP_COLLECTIONS.products,
        d.id,
        raw
      );
      const createdAtTs = raw.createdAt instanceof Timestamp ? raw.createdAt : undefined;
      existingProdById.set(d.id, { product: deserialized, createdAt: createdAtTs });
      const sku = String(deserialized.sku || '').trim().toLowerCase();
      if (sku) {
        existingProdBySku.set(sku, { docId: d.id, product: deserialized, createdAt: createdAtTs });
      }
    });

    const missingProducts: Product[] = [];
    const productsToUpgrade: Array<{ docId: string; product: Product; createdAt?: Timestamp }> = [];

    for (const seedProd of params.products) {
      const pId = normalizeDocId(seedProd.id);
      const pSku = (seedProd.sku || '').trim().toLowerCase();
      const matched =
        existingProdById.get(pId) || (pSku ? existingProdBySku.get(pSku) : undefined);

      if (!matched) {
        missingProducts.push(seedProd);
        continue;
      }

      const existing = matched.product;
      const targetDocId = normalizeDocId(existing.id || pId);
      const needsNameUpgrade = existing.name.trim() !== seedProd.name.trim();
      const needsModelUpgrade =
        Boolean(seedProd.model) && (existing.model || '').trim() !== seedProd.model.trim();
      const needsSpecsUpgrade =
        Boolean(seedProd.specs) && (existing.specs || '').trim() !== (seedProd.specs || '').trim();
      const needsImageUpgrade = shouldUpgradeCatalogImage(existing.imageUrl, seedProd.imageUrl);

      if (needsNameUpgrade || needsModelUpgrade || needsSpecsUpgrade || needsImageUpgrade) {
        productsToUpgrade.push({
          docId: targetDocId,
          createdAt: matched.createdAt,
          product: {
            ...existing,
            id: targetDocId,
            name: seedProd.name,
            model: seedProd.model || existing.model,
            specs: seedProd.specs || existing.specs,
            ...(needsImageUpgrade && seedProd.imageUrl
              ? {
                  imageUrl: seedProd.imageUrl,
                  thumbnailUrl: seedProd.thumbnailUrl || seedProd.imageUrl,
                }
              : {}),
          },
        });
      }
    }

    if (hasSupplier && missingProducts.length === 0 && productsToUpgrade.length === 0) {
      return { supplierAdded: false, productsAdded: 0, productsUpdated: 0 };
    }

    const commitCatalogBatch = async (forceLegacy?: boolean) => {
      const ops: Array<{ refId: string; col: ErpCollectionName; payload: Record<string, unknown>; kind: 'sup' | 'add' | 'upd' }> = [];

      if (!hasSupplier) {
        const { docId, payload } = serializeErpDocForFirestore(
          ERP_COLLECTIONS.suppliers,
          params.supplier.id,
          params.supplier as unknown as Record<string, unknown>,
          params.actorEmail,
          undefined,
          forceLegacy
        );
        ops.push({ refId: docId, col: ERP_COLLECTIONS.suppliers, payload, kind: 'sup' });
      }

      for (const prod of missingProducts) {
        const { docId, payload } = serializeErpDocForFirestore(
          ERP_COLLECTIONS.products,
          prod.id,
          prod as unknown as Record<string, unknown>,
          params.actorEmail,
          undefined,
          forceLegacy
        );
        ops.push({ refId: docId, col: ERP_COLLECTIONS.products, payload, kind: 'add' });
      }

      for (const upd of productsToUpgrade) {
        const { docId, payload } = serializeErpDocForFirestore(
          ERP_COLLECTIONS.products,
          upd.docId,
          upd.product as unknown as Record<string, unknown>,
          params.actorEmail,
          upd.createdAt,
          forceLegacy
        );
        ops.push({ refId: docId, col: ERP_COLLECTIONS.products, payload, kind: 'upd' });
      }

      const CHUNK_SIZE = 400;
      let sAdded = false;
      let pAdded = 0;
      let pUpdated = 0;

      for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
        const slice = ops.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        for (const op of slice) {
          batch.set(doc(db, op.col, op.refId), op.payload);
        }
        await batch.commit();
        for (const op of slice) {
          if (op.kind === 'sup') sAdded = true;
          else if (op.kind === 'add') pAdded += 1;
          else if (op.kind === 'upd') pUpdated += 1;
        }
      }

      supplierAdded = sAdded;
      productsAdded = pAdded;
      productsUpdated = pUpdated;
    };

    try {
      await commitCatalogBatch();
    } catch (commitErr) {
      if (isPermissionDeniedError(commitErr)) {
        legacySchemaCollections.add(ERP_COLLECTIONS.suppliers);
        legacySchemaCollections.add(ERP_COLLECTIONS.products);
        await commitCatalogBatch(true);
      } else {
        throw commitErr;
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`Supplier catalog sync notice (${params.supplier.name}):`, err);
    return { supplierAdded: false, productsAdded: 0, productsUpdated: 0, error: msg };
  }

  return { supplierAdded, productsAdded, productsUpdated };
}

export const seedMissingMatahtAlshamsCatalog = seedMissingSupplierCatalog;

export async function seedMissingSolarSystemsCatalog(params: {
  actorEmail: string;
  systems: SolarSystemPackage[];
  removeLegacyIds?: string[];
}): Promise<{ addedCount: number; removedLegacyCount: number; error?: string }> {
  let addedCount = 0;
  let removedLegacyCount = 0;

  try {
    const snap = await getDocs(
      query(collection(db, ERP_COLLECTIONS.solarSystems), where('workspaceId', '==', WORKSPACE_ID))
    );

    const existingIds = new Set<string>();
    snap.docs.forEach((d) => existingIds.add(d.id));

    const missingSystems = params.systems.filter((s) => !existingIds.has(normalizeDocId(s.id)));
    const legacyToRemove = (params.removeLegacyIds || []).filter((id) =>
      existingIds.has(normalizeDocId(id))
    );

    if (missingSystems.length === 0 && legacyToRemove.length === 0) {
      return { addedCount: 0, removedLegacyCount: 0 };
    }

    const batch = writeBatch(db);
    for (const sys of missingSystems) {
      const { docId, payload } = serializeErpDocForFirestore(
        ERP_COLLECTIONS.solarSystems,
        sys.id,
        sys as unknown as Record<string, unknown>,
        params.actorEmail
      );
      batch.set(doc(db, ERP_COLLECTIONS.solarSystems, docId), payload);
      addedCount += 1;
    }

    for (const legId of legacyToRemove) {
      const docId = normalizeDocId(legId);
      batch.delete(doc(db, ERP_COLLECTIONS.solarSystems, docId));
      createdAtRegistry.delete(regKey(ERP_COLLECTIONS.solarSystems, docId));
      removedLegacyCount += 1;
    }

    await batch.commit();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('Ready solar systems sync notice:', err);
    return { addedCount: 0, removedLegacyCount: 0, error: msg };
  }

  return { addedCount, removedLegacyCount };
}

// Workspace Settings & Public Site Config Sync
let settingsCreatedAt: Timestamp | null = null;
let publicConfigCreatedAt: Timestamp | null = null;

export function subscribeWorkspaceSettings(
  onData: (settings: Partial<AppSettings> | null) => void,
  onError?: (err: Error) => void
): () => void {
  const ref = doc(db, 'workspace_settings', 'main');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      if (data.createdAt instanceof Timestamp) {
        settingsCreatedAt = data.createdAt;
      }
      const clean = { ...data };
      delete clean.workspaceId;
      delete clean.updatedBy;
      delete clean.createdAt;
      delete clean.updatedAt;
      onData(clean as Partial<AppSettings>);
    },
    (err) => {
      if (onError) onError(err);
      else console.warn('Workspace settings subscription warning:', err);
    }
  );
}

export async function saveWorkspaceSettingsDoc(
  settings: AppSettings,
  actorEmail?: string
): Promise<void> {
  return enqueueDocWrite('workspace_settings::main', async () => {
    const ref = doc(db, 'workspace_settings', 'main');
    if (!settingsCreatedAt) {
      try {
        const snap = await getDocFromServer(ref);
        const ts = snap.data()?.createdAt;
        if (ts instanceof Timestamp) settingsCreatedAt = ts;
      } catch {
        // Ignore if new or offline
      }
    }
    const clean = stripUndefinedDeep({ ...settings }) as Record<string, unknown>;
    try {
      await setDoc(ref, {
        ...clean,
        workspaceId: WORKSPACE_ID,
        ...(actorEmail ? { updatedBy: actorEmail.slice(0, 160) } : {}),
        createdAt: settingsCreatedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (!settingsCreatedAt) {
        try {
          const snap = await getDocFromServer(ref);
          const ts = snap.data()?.createdAt;
          if (ts instanceof Timestamp) settingsCreatedAt = ts;
        } catch {
          // Will populate from onSnapshot
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'workspace_settings/main');
    }
  });
}

export function subscribePublicSiteConfigDoc(
  onData: (config: PublicSiteConfig | null) => void
): () => void {
  const ref = doc(db, 'public_site_config', 'main');
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      if (data.createdAt instanceof Timestamp) {
        publicConfigCreatedAt = data.createdAt;
      }
      if (data.publicSiteConfig && typeof data.publicSiteConfig === 'object') {
        onData(data.publicSiteConfig as PublicSiteConfig);
      } else {
        onData(null);
      }
    },
    (err) => {
      console.warn('Public site config subscription warning:', err);
    }
  );
}

export async function savePublicSiteConfigDoc(
  publicSiteConfig: PublicSiteConfig,
  actorEmail?: string
): Promise<void> {
  return enqueueDocWrite('public_site_config::main', async () => {
    const ref = doc(db, 'public_site_config', 'main');
    if (!publicConfigCreatedAt) {
      try {
        const snap = await getDocFromServer(ref);
        const ts = snap.data()?.createdAt;
        if (ts instanceof Timestamp) publicConfigCreatedAt = ts;
      } catch {
        // Ignore if new or offline
      }
    }
    const clean = stripUndefinedDeep(publicSiteConfig);
    try {
      await setDoc(ref, {
        workspaceId: WORKSPACE_ID,
        publicSiteConfig: clean,
        ...(actorEmail ? { updatedBy: actorEmail.slice(0, 160) } : {}),
        createdAt: publicConfigCreatedAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (!publicConfigCreatedAt) {
        try {
          const snap = await getDocFromServer(ref);
          const ts = snap.data()?.createdAt;
          if (ts instanceof Timestamp) publicConfigCreatedAt = ts;
        } catch {
          // Will populate from onSnapshot
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'public_site_config/main');
    }
  });
}

export async function appendErpAuditLog(
  entry: AuditLogRecord,
  actorEmail?: string
): Promise<void> {
  const docId = normalizeDocId(entry.id);
  const performedBySafe = String(entry.performedBy || actorEmail || 'system@rawafid.ps')
    .trim()
    .slice(0, 160);
  const cleanEntry = stripUndefinedDeep({
    id: docId,
    workspaceId: WORKSPACE_ID,
    entityType: entry.entityType,
    entityId: String(entry.entityId || docId).trim().slice(0, 160) || docId,
    entityName: String(entry.entityName || 'سجل نظام').trim().slice(0, 260) || 'سجل نظام',
    operationType: entry.operationType,
    fieldChanged: entry.fieldChanged ? String(entry.fieldChanged).slice(0, 160) : undefined,
    oldValue: entry.oldValue !== undefined ? String(entry.oldValue).slice(0, 500) : undefined,
    newValue: entry.newValue !== undefined ? String(entry.newValue).slice(0, 500) : undefined,
    oldPurchasePrice: entry.oldPurchasePrice,
    newPurchasePrice: entry.newPurchasePrice,
    oldSalePrice: entry.oldSalePrice,
    newSalePrice: entry.newSalePrice,
    oldProfitPercentage: entry.oldProfitPercentage,
    newProfitPercentage: entry.newProfitPercentage,
    quantityDelta: entry.quantityDelta,
    supplierName: entry.supplierName ? String(entry.supplierName).slice(0, 200) : undefined,
    reason: entry.reason ? String(entry.reason).slice(0, 500) : undefined,
    performedBy: performedBySafe,
    performedByName: entry.performedByName
      ? String(entry.performedByName).slice(0, 180)
      : undefined,
    performedByRole: entry.performedByRole
      ? String(entry.performedByRole).slice(0, 60)
      : undefined,
    timestampIso: String(entry.timestampIso || new Date().toISOString()).slice(0, 64),
    status: entry.status || 'success',
    ...(actorEmail ? { updatedBy: actorEmail.slice(0, 160) } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, ERP_COLLECTIONS.auditLogs, docId), cleanEntry);
  } catch (err) {
    console.warn(`Audit log persistence skipped for ${docId}:`, err);
  }
}

export type ErpSyncedSnapshot = {
  savedContracts?: SavedContract[];
  quotations?: SavedQuotation[];
  wizardTemplates?: ContractWizardTemplate[];
};
