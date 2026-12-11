import {
  ContractCurrencyCode,
  Product,
  QuotationActivityLog,
  QuotationComparisonOffer,
  QuotationContractDraft,
  QuotationExtraCharges,
  QuotationItem,
  QuotationPricingBreakdown,
  QuotationProductGroup,
  QuotationStatus,
  QuotationSystemSpec,
  QuotationTemplateBundle,
  QuotationVersionRecord,
  SavedContract,
  SavedQuotation,
} from '../types';
import { initialProducts } from '../mockData';

export function roundMoney(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export type NormalizedQuotationStatus =
  | 'draft'
  | 'pending'
  | 'sent'
  | 'negotiation'
  | 'accepted'
  | 'converted'
  | 'rejected'
  | 'expired'
  | 'cancelled';

export function normalizeQuotationStatus(status?: QuotationStatus): NormalizedQuotationStatus {
  if (!status) return 'draft';
  if (status === 'approved') return 'accepted';
  return status;
}

export function getQuotationExpiryDate(dateStr: string | undefined, validityDays = 15): string {
  const safeDays = Math.max(1, Math.round(Number(validityDays) || 15));
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || '').trim());
  const base = match
    ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
    : new Date();
  if (Number.isNaN(base.getTime())) {
    return new Date(Date.now() + safeDays * 86400000).toISOString().split('T')[0];
  }
  base.setUTCDate(base.getUTCDate() + safeDays);
  return base.toISOString().split('T')[0];
}

export function isQuotationExpired(
  q: Pick<SavedQuotation, 'date' | 'validityDays' | 'status'>,
  todayIso = new Date().toISOString().split('T')[0]
): boolean {
  const norm = normalizeQuotationStatus(q.status);
  if (norm === 'expired') return true;
  if (norm === 'accepted' || norm === 'converted' || norm === 'rejected' || norm === 'cancelled') {
    return false;
  }
  if (!q.date) return false;
  const expiryDate = getQuotationExpiryDate(q.date, q.validityDays);
  return expiryDate < todayIso;
}

export function getEffectiveQuotationStatus(
  q: Pick<SavedQuotation, 'date' | 'validityDays' | 'status'>,
  todayIso = new Date().toISOString().split('T')[0]
): NormalizedQuotationStatus {
  const norm = normalizeQuotationStatus(q.status);
  if (norm !== 'accepted' && norm !== 'converted' && norm !== 'rejected' && norm !== 'cancelled') {
    if (isQuotationExpired(q, todayIso)) return 'expired';
  }
  return norm;
}

export function isQuotationLockedForDirectEdit(status?: QuotationStatus): boolean {
  const norm = normalizeQuotationStatus(status);
  return norm === 'accepted' || norm === 'converted';
}

export function canConvertQuotationToContract(
  q: SavedQuotation,
  savedContracts: SavedContract[] = [],
  todayIso = new Date().toISOString().split('T')[0]
): { allowed: boolean; reason?: string } {
  const norm = normalizeQuotationStatus(q.status);
  if (norm === 'converted' || q.convertedContractId) {
    const existing = savedContracts.find(
      (c) => c.id === q.convertedContractId || c.state.quotationId === q.id
    );
    const numLabel = q.convertedContractNumber || existing?.state.contractNumber || '';
    return {
      allowed: false,
      reason: `تم تحويل عرض السعر هذا مسبقاً إلى عقد${numLabel ? ` رقم (${numLabel})` : ''}، ولا يمكن تكرار التحويل.`,
    };
  }
  const linked = savedContracts.find((c) => c.state.quotationId === q.id);
  if (linked) {
    return {
      allowed: false,
      reason: `يوجد عقد مرتبط مسبقاً بهذا العرض برقم (${linked.state.contractNumber}).`,
    };
  }
  if (isQuotationExpired(q, todayIso)) {
    return {
      allowed: false,
      reason: 'انتهت صلاحية عرض السعر. يرجى تجديد الصلاحية عبر إنشاء نسخة جديدة واعتمادها قبل التحويل لعقد.',
    };
  }
  if (norm !== 'accepted') {
    return {
      allowed: false,
      reason: 'يجب اعتماد العرض («مقبول / معتمد») قبل تحويله إلى عقد.',
    };
  }
  return { allowed: true };
}

export function generateUniqueQuotationNumber(
  existingQuotations: Array<{ quotationNumber?: string }>,
  year = new Date().getFullYear()
): string {
  const existingSet = new Set(
    existingQuotations.map((q) => String(q.quotationNumber || '').trim().toUpperCase()).filter(Boolean)
  );
  let maxSeq = 1000;
  existingSet.forEach((num) => {
    const match = /(\d{3,6})$/.exec(num);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > maxSeq) maxSeq = parsed;
    }
  });
  let seq = maxSeq + 1;
  let candidate = `RW-QT-${year}-${seq}`;
  while (existingSet.has(candidate.toUpperCase())) {
    seq += 1;
    candidate = `RW-QT-${year}-${seq}`;
  }
  return candidate;
}

export interface QuotationStatusMeta {
  key: NormalizedQuotationStatus;
  label: string;
  shortLabel: string;
  dotColorClass: string;
  badgeClass: string;
  columnHeaderClass: string;
}

export const QUOTATION_STATUS_META: Record<NormalizedQuotationStatus, QuotationStatusMeta> = {
  draft: {
    key: 'draft',
    label: 'مسودة',
    shortLabel: 'مسودة',
    dotColorClass: 'bg-sky-500',
    badgeClass: 'bg-sky-500/15 text-sky-400 border-sky-500/35',
    columnHeaderClass: 'border-sky-500/35 bg-sky-500/10 text-sky-300',
  },
  pending: {
    key: 'pending',
    label: 'قيد المراجعة / معلق',
    shortLabel: 'معلق',
    dotColorClass: 'bg-amber-500',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    columnHeaderClass: 'border-amber-500/35 bg-amber-500/10 text-amber-300',
  },
  sent: {
    key: 'sent',
    label: 'مرسل للعميل',
    shortLabel: 'مرسل',
    dotColorClass: 'bg-violet-500',
    badgeClass: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
    columnHeaderClass: 'border-violet-500/35 bg-violet-500/10 text-violet-300',
  },
  negotiation: {
    key: 'negotiation',
    label: 'قيد التفاوض',
    shortLabel: 'تفاوض',
    dotColorClass: 'bg-orange-500',
    badgeClass: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
    columnHeaderClass: 'border-orange-500/35 bg-orange-500/10 text-orange-300',
  },
  accepted: {
    key: 'accepted',
    label: 'مقبول / معتمد',
    shortLabel: 'معتمد',
    dotColorClass: 'bg-emerald-500',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    columnHeaderClass: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300',
  },
  converted: {
    key: 'converted',
    label: 'محول لعقد',
    shortLabel: 'محول لعقد',
    dotColorClass: 'bg-slate-400',
    badgeClass: 'bg-slate-700/60 text-slate-200 border-slate-600',
    columnHeaderClass: 'border-slate-600/50 bg-slate-800/70 text-slate-200',
  },
  rejected: {
    key: 'rejected',
    label: 'مرفوض',
    shortLabel: 'مرفوض',
    dotColorClass: 'bg-rose-500',
    badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
    columnHeaderClass: 'border-rose-500/35 bg-rose-500/10 text-rose-300',
  },
  expired: {
    key: 'expired',
    label: 'منتهي الصلاحية',
    shortLabel: 'منتهي',
    dotColorClass: 'bg-yellow-600',
    badgeClass: 'bg-yellow-500/15 text-yellow-300 border-yellow-500/35',
    columnHeaderClass: 'border-yellow-500/35 bg-yellow-500/10 text-yellow-300',
  },
  cancelled: {
    key: 'cancelled',
    label: 'ملغي',
    shortLabel: 'ملغي',
    dotColorClass: 'bg-slate-500',
    badgeClass: 'bg-slate-800 text-slate-400 border-slate-700',
    columnHeaderClass: 'border-slate-700 bg-slate-900 text-slate-400',
  },
};

export const KANBAN_COLUMNS: NormalizedQuotationStatus[] = [
  'draft',
  'pending',
  'sent',
  'negotiation',
  'accepted',
  'converted',
  'rejected',
  'expired',
];

export const ALLOWED_QUOTATION_TRANSITIONS: Record<
  NormalizedQuotationStatus,
  NormalizedQuotationStatus[]
> = {
  draft: ['pending', 'sent', 'cancelled'],
  pending: ['sent', 'negotiation', 'accepted', 'rejected', 'expired', 'cancelled'],
  sent: ['pending', 'negotiation', 'accepted', 'rejected', 'expired', 'cancelled'],
  negotiation: ['pending', 'accepted', 'rejected', 'expired', 'cancelled'],
  accepted: ['converted', 'negotiation', 'cancelled'],
  converted: [],
  rejected: ['pending', 'negotiation', 'cancelled'],
  expired: ['pending', 'sent', 'negotiation', 'cancelled'],
  cancelled: ['draft'],
};

export function validateQuotationTransition(
  fromStatus: QuotationStatus | undefined,
  toStatus: NormalizedQuotationStatus
): { allowed: boolean; reason?: string } {
  const from = normalizeQuotationStatus(fromStatus);
  if (from === toStatus) return { allowed: true };
  if (from === 'draft' && toStatus === 'converted') {
    return {
      allowed: false,
      reason:
        'لا يمكن تحويل العرض من «مسودة» إلى «محول لعقد» مباشرة. يرجى تمريره أولاً عبر: مرسل للعميل ← مقبول / معتمد.',
    };
  }
  const allowedTargets = ALLOWED_QUOTATION_TRANSITIONS[from] || [];
  if (!allowedTargets.includes(toStatus)) {
    return {
      allowed: false,
      reason: `الانتقال من «${QUOTATION_STATUS_META[from].label}» إلى «${QUOTATION_STATUS_META[toStatus].label}» غير مسموح وفق مسار العمل المعتمد.`,
    };
  }
  return { allowed: true };
}

export const DEFAULT_QUOTATION_NOTES = [
  'الأسعار تشمل التوريد والتركيب.',
  'يشمل الفحص والتشغيل.',
  'يشمل جميع مستلزمات الربط والحماية.',
  'يخضع التنفيذ للكشف الفني النهائي في الموقع.',
].join('\n');

const LEGACY_PRELIMINARY_NOTE_RE =
  /عرض\s+سعر\s+أولي\s*[—–-]?\s*قابل\s+للتعديل\s+والمراجعة\s+حسب\s+رغبة\s+العميل\.?/i;

export function sanitizeQuotationNotes(rawNotes: string | undefined): string {
  if (!rawNotes) return '';
  return rawNotes
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !LEGACY_PRELIMINARY_NOTE_RE.test(line))
    .join('\n');
}

export const BMS_SELL_PRICE_ILS = 3360;
export const CABINET_SELL_PRICE_ILS = 7200;

export interface ReadyCapacityPreset {
  kw: number;
  label: string;
  panels: number;
  panelW: number;
  panelPrice: number;
  inverter: string;
  inverterPrice: number;
  phase: '1-Phase' | '3-Phase';
  batteryType: 'High Voltage' | 'Low Voltage' | 'None';
  batteryModel: string;
  batteries: number;
  batteryPrice: number;
  bms: number;
  cabinet: number;
  steel: number;
  breakers: number;
  profit: number;
  total: number;
}

export const READY_CAPACITY_PRESETS: ReadyCapacityPreset[] = [
  { kw: 6, label: 'نظام 6kW', panels: 10, panelW: 620, panelPrice: 385, inverter: 'SUN-5K-OG01LP1-EU-AM2 (5kW / 1 فاز)', inverterPrice: 1265, phase: '1-Phase', batteryType: 'Low Voltage', batteryModel: 'Deye SE-F5 PLUS (5kWh)', batteries: 1, batteryPrice: 3480, bms: 0, cabinet: 0, steel: 1600, breakers: 1005, profit: 2000, total: 13200 },
  { kw: 8, label: 'نظام 8kW', panels: 13, panelW: 620, panelPrice: 385, inverter: 'SUN-8KSG05LP1-EU-SM2 (8kW / 1 فاز)', inverterPrice: 4140, phase: '1-Phase', batteryType: 'Low Voltage', batteryModel: 'Deye SE-F5 PLUS + Pack (10kWh)', batteries: 2, batteryPrice: 3120, bms: 0, cabinet: 0, steel: 2100, breakers: 1215, profit: 2800, total: 21500 },
  { kw: 10, label: 'نظام 10kW', panels: 16, panelW: 620, panelPrice: 385, inverter: 'SUN-10KSG02LP1-EU-AM3 (10kW / 1 فاز)', inverterPrice: 6900, phase: '1-Phase', batteryType: 'Low Voltage', batteryModel: 'LVTOPSUN LVTS-512314-G4 (16kWh)', batteries: 0, batteryPrice: 2760, bms: 0, cabinet: 1, steel: 2500, breakers: 1440, profit: 2800, total: 27000 },
  { kw: 16, label: 'نظام 16kW', panels: 26, panelW: 620, panelPrice: 385, inverter: 'SUN-16K-SG01LP1-EU (16kW / 1 فاز)', inverterPrice: 9200, phase: '1-Phase', batteryType: 'Low Voltage', batteryModel: 'LVTOPSUN 16kWh + SE-F5 Pack (21kWh)', batteries: 1, batteryPrice: 2760, bms: 0, cabinet: 1, steel: 3200, breakers: 1630, profit: 3500, total: 37500 },
  { kw: 20, label: 'نظام 20kW', panels: 32, panelW: 620, panelPrice: 385, inverter: 'SUN-20K-SG05LP3-EU-SM2 (20kW / 3 فاز)', inverterPrice: 10350, phase: '3-Phase', batteryType: 'Low Voltage', batteryModel: 'Deye LV 4×5kWh (20kWh)', batteries: 4, batteryPrice: 2940, bms: 0, cabinet: 0, steel: 4000, breakers: 2070, profit: 4500, total: 45000 },
  { kw: 25, label: 'نظام 25kW', panels: 40, panelW: 620, panelPrice: 385, inverter: 'SUN-25K-SG01HP3-EU-AM2 HV (3 فاز)', inverterPrice: 9200, phase: '3-Phase', batteryType: 'High Voltage', batteryModel: 'Deye BOS-G Pro (25kWh)', batteries: 5, batteryPrice: 3360, bms: 1, cabinet: 0, steel: 4800, breakers: 2440, profit: 5500, total: 57500 },
  { kw: 30, label: 'نظام 30kW', panels: 48, panelW: 620, panelPrice: 385, inverter: 'SUN-30K-SG02HP3-EU-AM3 HV (3 فاز)', inverterPrice: 12650, phase: '3-Phase', batteryType: 'High Voltage', batteryModel: 'Deye BOS-G Pro (30kWh)', batteries: 6, batteryPrice: 3360, bms: 1, cabinet: 0, steel: 5600, breakers: 2750, profit: 6500, total: 69500 },
  { kw: 40, label: 'نظام 40kW', panels: 65, panelW: 620, panelPrice: 385, inverter: 'SUN-50KSG01HP3-EU-BM4 HV (3 فاز)', inverterPrice: 17250, phase: '3-Phase', batteryType: 'High Voltage', batteryModel: 'Deye BOS-G Pro (40kWh)', batteries: 8, batteryPrice: 3360, bms: 1, cabinet: 0, steel: 7000, breakers: 3485, profit: 7500, total: 90500 },
  { kw: 50, label: 'نظام 50kW', panels: 80, panelW: 620, panelPrice: 385, inverter: 'SUN-50KSG01HP3-EU-BM4 HV (3 فاز)', inverterPrice: 17250, phase: '3-Phase', batteryType: 'High Voltage', batteryModel: 'Deye BOS-G Pro (50kWh)', batteries: 10, batteryPrice: 3360, bms: 1, cabinet: 0, steel: 8400, breakers: 4090, profit: 9500, total: 107000 },
  { kw: 60, label: 'نظام 60kW', panels: 96, panelW: 620, panelPrice: 385, inverter: '2× SUN-30K-SG02HP3-EU-AM3 HV (3 فاز)', inverterPrice: 25300, phase: '3-Phase', batteryType: 'High Voltage', batteryModel: 'Deye BOS-G Pro (60kWh)', batteries: 12, batteryPrice: 3360, bms: 2, cabinet: 0, steel: 9800, breakers: 4900, profit: 11000, total: 135000 },
];

export const LEGACY_SERVICE_ITEM_IDS = new Set([
  'srv-steel-install',
  'srv-breakers',
  'srv-extra',
  'srv-engineering-margin',
]);

export function hasLegacyServiceItems(items: QuotationItem[] | undefined): boolean {
  return Boolean(items && items.some((it) => LEGACY_SERVICE_ITEM_IDS.has(it.productId)));
}

export function splitLegacyServiceItems(
  items: QuotationItem[] | undefined,
  existingPricing?: QuotationPricingBreakdown
): {
  equipmentItems: QuotationItem[];
  steelCost: number;
  breakersCost: number;
  extraCosts: number;
  profitCost: number;
  detectedPricingMode: 'sell_prices' | 'cost_plus';
} {
  const list = items || [];
  const equipmentItems = list.filter((it) => !LEGACY_SERVICE_ITEM_IDS.has(it.productId));
  const legacySteel = list.find((it) => it.productId === 'srv-steel-install');
  const legacyBreakers = list.find((it) => it.productId === 'srv-breakers');
  const legacyExtra = list.find((it) => it.productId === 'srv-extra');
  const legacyMargin = list.find((it) => it.productId === 'srv-engineering-margin');

  const steelCost = Math.max(
    0,
    existingPricing?.steelAndInstallation ??
      (legacySteel ? (Number(legacySteel.qty) || 1) * (Number(legacySteel.price) || 0) : 0)
  );
  const breakersCost = Math.max(
    0,
    existingPricing?.breakersAndAccessories ??
      (legacyBreakers ? (Number(legacyBreakers.qty) || 1) * (Number(legacyBreakers.price) || 0) : 0)
  );
  const extraCosts = Math.max(
    0,
    existingPricing?.extraCosts ??
      (legacyExtra ? (Number(legacyExtra.qty) || 1) * (Number(legacyExtra.price) || 0) : 0)
  );
  const profitCost = Math.max(
    0,
    existingPricing?.profit ??
      (legacyMargin ? (Number(legacyMargin.qty) || 1) * (Number(legacyMargin.price) || 0) : 0)
  );

  const detectedPricingMode =
    existingPricing?.pricingMode ||
    (hasLegacyServiceItems(list) ? 'cost_plus' : 'sell_prices');

  return {
    equipmentItems,
    steelCost,
    breakersCost,
    extraCosts,
    profitCost,
    detectedPricingMode,
  };
}

export function computeItemLineFinancials(item: QuotationItem): {
  qty: number;
  unitPrice: number;
  grossTotal: number;
  discountAmount: number;
  netTotal: number;
} {
  const qty = Math.max(0, Number(item.qty) || 0);
  const unitPrice = Math.max(0, Number(item.price) || 0);
  const grossTotal = roundMoney(qty * unitPrice);
  const rawDiscAmt = Number(item.discountAmount);
  const rawDiscPct = Number(item.discountPercent);
  let discountAmount = 0;
  if (Number.isFinite(rawDiscAmt) && rawDiscAmt > 0) {
    discountAmount = roundMoney(Math.min(grossTotal, rawDiscAmt));
  } else if (Number.isFinite(rawDiscPct) && rawDiscPct > 0) {
    const clampedPct = Math.min(100, Math.max(0, rawDiscPct));
    discountAmount = roundMoney((grossTotal * clampedPct) / 100);
  }
  const netTotal = roundMoney(Math.max(0, grossTotal - discountAmount));
  return { qty, unitPrice, grossTotal, discountAmount, netTotal };
}

export function sumQuotationExtraCharges(extra?: QuotationExtraCharges): number {
  if (!extra) return 0;
  return roundMoney(
    Math.max(0, Number(extra.installation) || 0) +
      Math.max(0, Number(extra.transport) || 0) +
      Math.max(0, Number(extra.labor) || 0) +
      Math.max(0, Number(extra.other) || 0)
  );
}

export const QUOTATION_CURRENCY_META: Record<
  ContractCurrencyCode,
  { label: string; symbol: string; defaultRate: number }
> = {
  ILS: { label: 'شيكل (₪)', symbol: '₪', defaultRate: 1 },
  USD: { label: 'دولار ($)', symbol: '$', defaultRate: 3.65 },
  JOD: { label: 'دينار أردني (د.أ)', symbol: 'د.أ', defaultRate: 5.15 },
};

export function convertIlsCurrencyAmount(
  amountIls: number,
  currency: ContractCurrencyCode = 'ILS',
  ilsPerUsd = 3.65,
  ilsPerJod = 5.15
): number {
  const safeIls = Number(amountIls) || 0;
  if (currency === 'USD') return roundMoney(safeIls / (ilsPerUsd > 0 ? ilsPerUsd : 3.65));
  if (currency === 'JOD') return roundMoney(safeIls / (ilsPerJod > 0 ? ilsPerJod : 5.15));
  return roundMoney(safeIls);
}

export function computeGroupDiscountAmount(
  groupSubtotal: number,
  group?: Pick<QuotationProductGroup, 'discountPercent' | 'discountAmount'>
): number {
  const safeSub = roundMoney(Math.max(0, Number(groupSubtotal) || 0));
  if (!group || safeSub <= 0) return 0;
  const rawAmt = Number(group.discountAmount);
  const rawPct = Number(group.discountPercent);
  if (Number.isFinite(rawAmt) && rawAmt > 0) {
    return roundMoney(Math.min(safeSub, rawAmt));
  }
  if (Number.isFinite(rawPct) && rawPct > 0) {
    const clampedPct = Math.min(100, Math.max(0, rawPct));
    return roundMoney((safeSub * clampedPct) / 100);
  }
  return 0;
}

export function computeGroupFinancials(
  items: QuotationItem[],
  groups?: QuotationProductGroup[]
): {
  byGroupId: Record<string, { subtotal: number; discountAmount: number; netTotal: number; itemCount: number }>;
  groupsDiscountTotal: number;
  rawSubTotal: number;
  netSubTotalAfterGroupDiscounts: number;
} {
  let rawSubTotal = 0;
  for (const item of items || []) {
    const line = computeItemLineFinancials(item);
    rawSubTotal = roundMoney(rawSubTotal + line.netTotal);
  }

  const byGroupId: Record<
    string,
    { subtotal: number; discountAmount: number; netTotal: number; itemCount: number }
  > = {};
  if (!groups || groups.length === 0) {
    return {
      byGroupId,
      groupsDiscountTotal: 0,
      rawSubTotal,
      netSubTotalAfterGroupDiscounts: rawSubTotal,
    };
  }

  const groupIds = new Set(groups.map((g) => g.id));
  for (const g of groups) {
    byGroupId[g.id] = { subtotal: 0, discountAmount: 0, netTotal: 0, itemCount: 0 };
  }

  for (const item of items || []) {
    if (!item.groupId || !groupIds.has(item.groupId)) continue;
    const line = computeItemLineFinancials(item);
    byGroupId[item.groupId].subtotal = roundMoney(byGroupId[item.groupId].subtotal + line.netTotal);
    byGroupId[item.groupId].itemCount += 1;
  }

  let groupsDiscountTotal = 0;
  for (const g of groups) {
    const entry = byGroupId[g.id];
    const disc = computeGroupDiscountAmount(entry.subtotal, g);
    entry.discountAmount = disc;
    entry.netTotal = roundMoney(Math.max(0, entry.subtotal - disc));
    groupsDiscountTotal = roundMoney(groupsDiscountTotal + disc);
  }

  const netSubTotalAfterGroupDiscounts = roundMoney(Math.max(0, rawSubTotal - groupsDiscountTotal));
  return { byGroupId, groupsDiscountTotal, rawSubTotal, netSubTotalAfterGroupDiscounts };
}

export function computeQuotationTotals(
  items: QuotationItem[],
  discountIls: number,
  taxMode: 'exclusive' | 'inclusive' | 'none',
  vatRatePercent: number,
  extraBeforeDiscountIls = 0,
  groups?: QuotationProductGroup[]
) {
  let itemsGrossTotal = 0;
  let itemsDiscountTotal = 0;
  let itemsSellTotal = 0;
  for (const item of items || []) {
    const line = computeItemLineFinancials(item);
    itemsGrossTotal = roundMoney(itemsGrossTotal + line.grossTotal);
    itemsDiscountTotal = roundMoney(itemsDiscountTotal + line.discountAmount);
    itemsSellTotal = roundMoney(itemsSellTotal + line.netTotal);
  }
  const { groupsDiscountTotal } = computeGroupFinancials(items || [], groups);
  const safeExtras = roundMoney(Math.max(0, Number(extraBeforeDiscountIls) || 0));
  const rawSubTotal = roundMoney(Math.max(0, itemsSellTotal - groupsDiscountTotal + safeExtras));
  const clampedDiscount = roundMoney(Math.min(rawSubTotal, Math.max(0, Number(discountIls) || 0)));
  const netAfterDiscount = roundMoney(Math.max(0, rawSubTotal - clampedDiscount));
  const taxRate = Math.max(0, Number(vatRatePercent ?? 16) || 0) / 100;

  let subTotal = netAfterDiscount;
  let taxAmount = 0;
  let totalAmount = netAfterDiscount;

  if (taxMode === 'exclusive') {
    taxAmount = roundMoney(netAfterDiscount * taxRate);
    totalAmount = roundMoney(netAfterDiscount + taxAmount);
  } else if (taxMode === 'inclusive' && taxRate > 0) {
    subTotal = roundMoney(netAfterDiscount / (1 + taxRate));
    taxAmount = roundMoney(netAfterDiscount - subTotal);
    totalAmount = netAfterDiscount;
  }

  return {
    itemsGrossTotal,
    itemsDiscountTotal,
    groupsDiscountTotal,
    itemsSellTotal,
    extraChargesTotal: safeExtras,
    rawSubTotal,
    discount: clampedDiscount,
    netAfterDiscount,
    subTotal,
    taxAmount,
    totalAmount,
  };
}

export function computeTaxFromGrossBeforeDiscount(
  grossBeforeDiscountIls: number,
  discountIls: number,
  taxMode: 'exclusive' | 'inclusive' | 'none',
  vatRatePercent: number
) {
  const rawSubTotal = roundMoney(Math.max(0, Number(grossBeforeDiscountIls) || 0));
  const discount = roundMoney(Math.min(rawSubTotal, Math.max(0, Number(discountIls) || 0)));
  const netAfterDiscount = roundMoney(Math.max(0, rawSubTotal - discount));
  const taxRate = Math.max(0, Number(vatRatePercent ?? 16) || 0) / 100;

  let subTotal = netAfterDiscount;
  let taxAmount = 0;
  let finalTotal = netAfterDiscount;

  if (taxMode === 'exclusive') {
    taxAmount = roundMoney(netAfterDiscount * taxRate);
    finalTotal = roundMoney(netAfterDiscount + taxAmount);
  } else if (taxMode === 'inclusive' && taxRate > 0) {
    subTotal = roundMoney(netAfterDiscount / (1 + taxRate));
    taxAmount = roundMoney(netAfterDiscount - subTotal);
    finalTotal = netAfterDiscount;
  }

  return {
    rawSubTotal,
    discount,
    netAfterDiscount,
    subTotal,
    taxAmount,
    finalTotal,
  };
}

export function getPrimaryComparisonOffer(
  offers?: QuotationComparisonOffer[]
): QuotationComparisonOffer | undefined {
  if (!offers || offers.length === 0) return undefined;
  return offers.find((o) => o.isRecommended) || offers[0];
}

export function buildAutoProjectTitle(params: {
  isComparisonOffer?: boolean;
  comparisonOffers?: QuotationComparisonOffer[];
  totalKwp?: number;
  totalBatteryKwh?: number;
  systemType?: 'On-Grid' | 'Hybrid' | 'Off-Grid' | string;
  phaseType?: '1-Phase' | '3-Phase' | string;
}): string {
  if (params.isComparisonOffer && params.comparisonOffers && params.comparisonOffers.length > 0) {
    const parts = params.comparisonOffers.slice(0, 4).map((o) => {
      const cap = o.capacityKw > 0 ? `${o.capacityKw}kW` : '';
      const stor = o.batteryKwh > 0 ? `${o.batteryKwh}kWh` : 'بدون تخزين';
      return cap ? `${cap} (${stor})` : stor;
    });
    const extra = params.comparisonOffers.length > 4 ? ` +${params.comparisonOffers.length - 4}` : '';
    return `مقارنة ${params.comparisonOffers.length} أنظمة شمسية: ${parts.join(' / ')}${extra}`;
  }

  const kwp = Number(params.totalKwp) || 0;
  const batteryKwh = Number(params.totalBatteryKwh) || 0;
  const phaseLabel =
    params.phaseType === '3-Phase' ? '3 فاز' : params.phaseType === '1-Phase' ? '1 فاز' : '';
  const typeLabel =
    params.systemType === 'On-Grid'
      ? 'أون-جريد'
      : params.systemType === 'Off-Grid'
        ? 'أوف-جريد'
        : 'هجينة';

  if (kwp <= 0 && batteryKwh <= 0) {
    return 'منظومة طاقة شمسية متكاملة';
  }
  const capPart = kwp > 0 ? ` ${kwp} kWp` : '';
  const storagePart =
    batteryKwh > 0 ? ` مع تخزين ${batteryKwh} kWh` : ' بدون بطاريات تخزين';
  const phasePart = phaseLabel ? ` (${phaseLabel})` : '';
  return `منظومة طاقة شمسية ${typeLabel}${capPart}${storagePart}${phasePart}`.trim();
}

export function resolveQuotationFinancials(
  quotation: Pick<
    SavedQuotation,
    'items' | 'groups' | 'discount' | 'taxMode' | 'pricing' | 'extraCharges' | 'isComparisonOffer' | 'comparisonOffers'
  >,
  vatRatePercent: number
) {
  const items = quotation.items || [];
  const groups = quotation.groups;
  const discount = Math.max(0, Number(quotation.discount) || 0);
  const taxMode = quotation.taxMode || 'inclusive';
  const pr = quotation.pricing;
  const extraChargesTotal = sumQuotationExtraCharges(quotation.extraCharges);
  const primaryOffer =
    quotation.isComparisonOffer && quotation.comparisonOffers?.length
      ? getPrimaryComparisonOffer(quotation.comparisonOffers)
      : undefined;

  if (quotation.isComparisonOffer && quotation.comparisonOffers?.length && items.length === 0) {
    const finalTotal = roundMoney(Math.max(0, Number(primaryOffer?.finalPriceIls) || 0));
    const rawSub = roundMoney(
      Math.max(finalTotal, Number(primaryOffer?.beforeDiscountPriceIls) || finalTotal)
    );
    const effDiscount = roundMoney(
      Math.max(discount, Number(primaryOffer?.discountIls) || Math.max(0, rawSub - finalTotal))
    );
    const taxCalc = computeTaxFromGrossBeforeDiscount(rawSub, effDiscount, taxMode, vatRatePercent);
    return {
      itemsDiscountTotal: 0,
      groupsDiscountTotal: 0,
      extraChargesTotal: 0,
      rawSubTotal: rawSub,
      discount: effDiscount,
      subTotal: taxCalc.subTotal,
      taxAmount: taxCalc.taxAmount,
      finalTotal,
    };
  }

  const containsLegacySrv = hasLegacyServiceItems(items);
  const overheadFromPricing = roundMoney(
    Math.max(0, Number(pr?.steelAndInstallation) || 0) +
      Math.max(0, Number(pr?.breakersAndAccessories) || 0) +
      Math.max(0, Number(pr?.extraCosts) || 0)
  );
  const combinedOverhead = roundMoney(overheadFromPricing + extraChargesTotal);

  if (pr?.pricingMode === 'cost_plus') {
    const grossBeforeDiscount = roundMoney(
      Math.max(0, Number(pr.materials) || 0) +
        combinedOverhead +
        Math.max(0, Number(pr.profit) || 0)
    );
    const taxCalc = computeTaxFromGrossBeforeDiscount(
      grossBeforeDiscount,
      discount,
      taxMode,
      vatRatePercent
    );
    return {
      itemsDiscountTotal: 0,
      groupsDiscountTotal: 0,
      extraChargesTotal,
      rawSubTotal: taxCalc.rawSubTotal,
      discount: taxCalc.discount,
      subTotal: taxCalc.subTotal,
      taxAmount: taxCalc.taxAmount,
      finalTotal: taxCalc.finalTotal,
    };
  }

  if (items.length > 0) {
    // Avoid double-counting if legacy srv-* items are already inside items[]
    const extraOverheads = roundMoney((containsLegacySrv ? 0 : overheadFromPricing) + extraChargesTotal);
    const totals = computeQuotationTotals(items, discount, taxMode, vatRatePercent, extraOverheads, groups);
    return {
      itemsDiscountTotal: totals.itemsDiscountTotal,
      groupsDiscountTotal: totals.groupsDiscountTotal,
      extraChargesTotal,
      rawSubTotal: totals.rawSubTotal,
      discount: totals.discount,
      subTotal: totals.subTotal,
      taxAmount: totals.taxAmount,
      finalTotal: totals.totalAmount,
    };
  }

  if (pr && pr.totalPrice > 0) {
    const grossBeforeDiscount = roundMoney(
      (Math.max(0, Number(pr.materials) || 0) +
        overheadFromPricing +
        Math.max(0, Number(pr.profit) || 0) ||
        pr.totalPrice) + extraChargesTotal
    );
    const taxCalc = computeTaxFromGrossBeforeDiscount(
      grossBeforeDiscount,
      discount,
      taxMode,
      vatRatePercent
    );
    return {
      itemsDiscountTotal: 0,
      groupsDiscountTotal: 0,
      extraChargesTotal,
      rawSubTotal: taxCalc.rawSubTotal,
      discount: taxCalc.discount,
      subTotal: taxCalc.subTotal,
      taxAmount: taxCalc.taxAmount,
      finalTotal: taxCalc.finalTotal,
    };
  }

  const emptyTotals = computeQuotationTotals([], discount, taxMode, vatRatePercent, combinedOverhead);
  return {
    itemsDiscountTotal: 0,
    groupsDiscountTotal: 0,
    extraChargesTotal,
    rawSubTotal: emptyTotals.rawSubTotal,
    discount: emptyTotals.discount,
    subTotal: emptyTotals.subTotal,
    taxAmount: emptyTotals.taxAmount,
    finalTotal: emptyTotals.totalAmount,
  };
}

export function computePricingFromBreakdown(
  pricing: Omit<QuotationPricingBreakdown, 'totalPrice'>
): QuotationPricingBreakdown {
  const materials = Math.max(0, Number(pricing.materials) || 0);
  const steelAndInstallation = Math.max(0, Number(pricing.steelAndInstallation) || 0);
  const breakersAndAccessories = Math.max(0, Number(pricing.breakersAndAccessories) || 0);
  const extraCosts = Math.max(0, Number(pricing.extraCosts) || 0);
  const profit = Math.max(0, Number(pricing.profit) || 0);
  const totalPrice = materials + steelAndInstallation + breakersAndAccessories + extraCosts + profit;
  return {
    materials,
    steelAndInstallation,
    breakersAndAccessories,
    extraCosts,
    profit,
    totalPrice,
    ...(pricing.pricingMode ? { pricingMode: pricing.pricingMode } : {}),
  };
}

export function calculateMaterialCost(items: QuotationItem[], products: Product[]): number {
  return (items || []).reduce((sum, item) => {
    const qty = Math.max(0, Number(item.qty) || 0);
    const prod = products.find((p) => p.id === item.productId);
    const unitPurchaseCost =
      typeof item.costPriceSnapshot === 'number' && item.costPriceSnapshot >= 0
        ? item.costPriceSnapshot
        : prod
          ? Number(prod.costPrice || prod.supplierPrice || 0)
          : Math.max(0, Number(item.price) || 0) * 0.78;
    return sum + unitPurchaseCost * qty;
  }, 0);
}

export function calculateSellingPrice(items: QuotationItem[]): number {
  return (items || []).reduce((sum, item) => {
    const qty = Math.max(0, Number(item.qty) || 0);
    const unitSelling =
      typeof item.sellingPriceSnapshot === 'number' && item.sellingPriceSnapshot > 0
        ? Number(item.price) || item.sellingPriceSnapshot
        : Math.max(0, Number(item.price) || 0);
    return sum + unitSelling * qty;
  }, 0);
}

export function calculateProjectCost(params: {
  items: QuotationItem[];
  products: Product[];
  steelCost?: number;
  protectionCost?: number;
  extraCost?: number;
}): number {
  const materialsCost = calculateMaterialCost(params.items, params.products);
  const steel = Math.max(0, Number(params.steelCost) || 0);
  const protection = Math.max(0, Number(params.protectionCost) || 0);
  const extra = Math.max(0, Number(params.extraCost) || 0);
  return Math.round(materialsCost + steel + protection + extra);
}

export function calculateProfit(finalPrice: number, projectCost: number): number {
  return Math.round((Number(finalPrice) || 0) - (Number(projectCost) || 0));
}

export function calculateProfitMargin(profit: number, finalPrice: number): number {
  const total = Number(finalPrice) || 0;
  if (total <= 0) return 0;
  return Number((((Number(profit) || 0) / total) * 100).toFixed(1));
}

export const DEFAULT_KWH_TARIFF_ILS = 0.75;
export const MONTHLY_KWH_PER_KWP = 161.3;

export function computeSolarArrayKwp(
  panelCount?: number | null,
  panelPowerW?: number | null,
  fallbackCapacityKw = 0
): number {
  const count = Math.max(0, Number(panelCount) || 0);
  if (count > 0) {
    const watt = Math.max(100, Number(panelPowerW) || 620);
    return Number(((count * watt) / 1000).toFixed(2));
  }
  return Math.max(0, Number(fallbackCapacityKw) || 0);
}

export function estimateMonthlyKwhFromPanels(
  panelCount?: number | null,
  panelPowerW?: number | null,
  fallbackCapacityKw = 0
): number {
  const arrayKwp = computeSolarArrayKwp(panelCount, panelPowerW, fallbackCapacityKw);
  return Math.round(arrayKwp * MONTHLY_KWH_PER_KWP);
}

export function summarizeQuotationSystem(
  quotation: Pick<
    SavedQuotation,
    | 'items'
    | 'groups'
    | 'systemSpec'
    | 'pricing'
    | 'discount'
    | 'taxMode'
    | 'extraCharges'
    | 'kwhTariffIls'
    | 'bmsCountOverride'
    | 'cabinetCountOverride'
    | 'phaseTypeOverride'
    | 'isComparisonOffer'
    | 'comparisonOffers'
  >,
  products: Product[],
  vatRate = 16
) {
  const financials = resolveQuotationFinancials(quotation, vatRate);
  const tariffIls =
    typeof quotation.kwhTariffIls === 'number' && quotation.kwhTariffIls > 0
      ? quotation.kwhTariffIls
      : DEFAULT_KWH_TARIFF_ILS;

  if (!quotation.systemSpec && quotation.items.length === 0 && quotation.isComparisonOffer && quotation.comparisonOffers?.length) {
    const primary = getPrimaryComparisonOffer(quotation.comparisonOffers)!;
    const finalPrice = Math.max(0, Number(primary.finalPriceIls) || 0);
    const profit = quotation.pricing?.profit ?? Math.round(finalPrice * 0.18);
    const totalCost = Math.max(0, finalPrice - profit);
    const marginPercent = finalPrice > 0 ? Math.round((profit / finalPrice) * 100) : 0;
    const totalArrayKwp = computeSolarArrayKwp(
      primary.panelCount,
      primary.panelPowerW,
      primary.capacityKw
    );
    const expectedMonthlyKwh = estimateMonthlyKwhFromPanels(
      primary.panelCount,
      primary.panelPowerW,
      primary.capacityKw
    );
    const expectedAnnualKwh = expectedMonthlyKwh * 12;
    const expectedMonthlySavingsIls = Math.round(expectedMonthlyKwh * tariffIls);
    const expectedAnnualSavingsIls = expectedMonthlySavingsIls * 12;
    const paybackYears =
      expectedAnnualSavingsIls > 0
        ? Number((finalPrice / expectedAnnualSavingsIls).toFixed(1))
        : 0;

    return {
      panelCount: Math.max(0, Number(primary.panelCount) || 0),
      panelPower: Math.max(0, Number(primary.panelPowerW) || 620),
      panelLabel: `${primary.panelBrand || 'Jinko'} ${primary.panelPowerW ? `${primary.panelPowerW}W` : ''}`.trim(),
      totalKwp: totalArrayKwp,
      inverterLabel: primary.inverterLabel || 'غير محدد',
      inverterBrand: '',
      inverterModel: primary.inverterLabel || '',
      inverterPowerKw: Math.max(0, Number(primary.capacityKw) || 0),
      batteryCount: primary.batteryKwh > 0 ? Math.max(1, Math.round(primary.batteryKwh / 5)) : 0,
      batteryType: primary.batteryKwh > 0 ? 'High Voltage' : 'None',
      batteryUnitKwh: 5,
      totalBatteryKwh: Math.max(0, Number(primary.batteryKwh) || 0),
      bmsCount: primary.bmsCount || 0,
      cabinetCount: primary.cabinetCount || 0,
      systemType: primary.systemType || 'Hybrid',
      phaseType: quotation.phaseTypeOverride || primary.phaseType || '3-Phase',
      finalPrice,
      totalCost,
      profit,
      marginPercent,
      expectedMonthlyKwh,
      expectedAnnualKwh,
      expectedMonthlySavingsIls,
      expectedAnnualSavingsIls,
      paybackYears,
    };
  }

  const spec = quotation.systemSpec;
  const equipmentItems = (quotation.items || []).filter(
    (it) => !LEGACY_SERVICE_ITEM_IDS.has(it.productId)
  );

  // Use systemSpec alone ONLY when there are no editable equipment items yet
  if (spec && equipmentItems.length === 0) {
    const panelCount = Math.max(0, Number(spec.panel?.quantity) || 0);
    const panelPower = Math.max(0, Number(spec.panel?.power) || 0);
    const totalKwp = Number(((panelCount * panelPower) / 1000).toFixed(2));
    const batteryCount =
      spec.battery?.type === 'None' ? 0 : Math.max(0, Number(spec.battery?.quantity) || 0);
    const totalBatteryKwh = Number(
      (
        batteryCount * Math.max(0, Number(spec.battery?.capacityPerBattery) || 0) +
        (spec.storageCabinet?.quantity || 0) * 16
      ).toFixed(1)
    );
    const inverterLabel =
      [spec.inverter?.brand, spec.inverter?.model].filter(Boolean).join(' ').trim() ||
      (spec.inverter?.powerKw ? `${spec.inverter.powerKw}kW` : 'غير محدد');

    const finalPrice = financials.finalTotal;
    const overhead =
      Math.max(0, Number(quotation.pricing?.steelAndInstallation) || 0) +
      Math.max(0, Number(quotation.pricing?.breakersAndAccessories) || 0) +
      Math.max(0, Number(quotation.pricing?.extraCosts) || 0);
    const matCost = Math.max(0, Number(quotation.pricing?.materials) || 0);
    const totalCost = matCost + overhead > 0 ? Math.round(matCost + overhead) : Math.max(0, finalPrice - (quotation.pricing?.profit ?? Math.round(finalPrice * 0.22)));
    const revenueBeforeExclusiveVat = quotation.taxMode === 'exclusive' ? financials.subTotal : finalPrice;
    const profit = Math.round(revenueBeforeExclusiveVat - totalCost);
    const marginPercent = calculateProfitMargin(profit, revenueBeforeExclusiveVat);

    const effectiveKwp = computeSolarArrayKwp(panelCount, panelPower, spec.inverter?.powerKw || 0);
    const expectedMonthlyKwh = estimateMonthlyKwhFromPanels(panelCount, panelPower, spec.inverter?.powerKw || 0);
    const expectedAnnualKwh = expectedMonthlyKwh * 12;
    const expectedMonthlySavingsIls = Math.round(expectedMonthlyKwh * tariffIls);
    const expectedAnnualSavingsIls = expectedMonthlySavingsIls * 12;
    const paybackYears =
      expectedAnnualSavingsIls > 0
        ? Number((finalPrice / expectedAnnualSavingsIls).toFixed(1))
        : 0;

    return {
      panelCount,
      panelPower,
      panelLabel: `${spec.panel?.brand || 'Jinko'} ${panelPower ? `${panelPower}W` : ''}`.trim(),
      totalKwp: effectiveKwp,
      inverterLabel,
      inverterBrand: spec.inverter?.brand || '',
      inverterModel: spec.inverter?.model || '',
      inverterPowerKw: spec.inverter?.powerKw || 0,
      batteryCount,
      batteryType: spec.battery?.type || 'None',
      batteryUnitKwh: spec.battery?.capacityPerBattery || 0,
      totalBatteryKwh,
      bmsCount:
        typeof quotation.bmsCountOverride === 'number'
          ? quotation.bmsCountOverride
          : spec.bms?.quantity || 0,
      cabinetCount:
        typeof quotation.cabinetCountOverride === 'number'
          ? quotation.cabinetCountOverride
          : spec.storageCabinet?.quantity || 0,
      systemType: spec.systemType || 'Hybrid',
      phaseType: quotation.phaseTypeOverride || spec.phaseType || '3-Phase',
      finalPrice,
      totalCost,
      profit,
      marginPercent,
      expectedMonthlyKwh,
      expectedAnnualKwh,
      expectedMonthlySavingsIls,
      expectedAnnualSavingsIls,
      paybackYears,
    };
  }

  let panelCount = 0;
  let panelPower = 0;
  let panelBrand = '';
  let batteryCount = 0;
  let totalBatteryKwh = 0;
  let inverterLabel = '';
  let inverterPowerKw = 0;
  let bmsCount = 0;
  let cabinetCount = 0;

  equipmentItems.forEach((it) => {
    const qty = Math.max(0, Number(it.qty) || 0);
    const prod = products.find((p) => p.id === it.productId);
    const nameLower = `${it.name || ''} ${it.description || ''} ${prod?.model || ''} ${prod?.specs || ''}`.toLowerCase();
    const category = it.category || prod?.category || '';

    if (category === 'panels' || /لوح|ألواح|solar\s*panel|jinko|longi|trina|canadian/i.test(nameLower)) {
      if (it.productId.startsWith('sys-') && it.productId !== 'sys-panel') {
        const match = it.name.match(/(\d+)\s*لوح/);
        panelCount += match ? Number(match[1]) * qty : qty;
      } else {
        panelCount += qty;
      }
      if (!panelBrand) panelBrand = it.brand || prod?.brand || 'Jinko';
      const wMatch =
        nameLower.match(/(\d{3,4})\s*(?:w|واط)/i) ||
        nameLower.match(/(?:^|\s)([3-9]\d{2})(?:\s|$)/);
      if (wMatch && !panelPower) panelPower = Number(wMatch[1]);
    }

    if (/cabinet|خزانة/i.test(nameLower) || it.productId === 'sys-cabinet') {
      cabinetCount += qty;
      const kwhCabMatch = nameLower.match(/(\d+(?:\.\d+)?)\s*kwh/i);
      totalBatteryKwh += (kwhCabMatch ? Number(kwhCabMatch[1]) : 16) * qty;
      return;
    }

    if (/\bbms\b|إدارة البطاريات/i.test(nameLower) || it.productId === 'sys-bms') {
      bmsCount += qty;
      return;
    }

    if (category === 'batteries' || /بطاري|ليثيوم|lithium|gel|battery/i.test(nameLower)) {
      if (it.productId.startsWith('sys-') && it.productId !== 'sys-battery') {
        const match = it.name.match(/(\d+)\s*بطار/);
        batteryCount += match ? Number(match[1]) * qty : qty;
      } else {
        batteryCount += qty;
      }
      const kwhMatch = nameLower.match(/(\d+(?:\.\d+)?)\s*kwh/i);
      if (kwhMatch) {
        totalBatteryKwh += Number(kwhMatch[1]) * qty;
      } else if (spec?.battery?.capacityPerBattery) {
        totalBatteryKwh += Number(spec.battery.capacityPerBattery) * qty;
      } else {
        totalBatteryKwh += 5 * qty;
      }
      const bmsMatch = nameLower.match(/(\d+)\s*bms/i);
      if (bmsMatch) bmsCount += Number(bmsMatch[1]);
      const cabMatch = nameLower.match(/(\d+)\s*خزانة/i);
      if (cabMatch) cabinetCount += Number(cabMatch[1]);
    }

    if (
      category === 'inverters' ||
      /انفيرتر|إنفيرتر|انفرتر|عاكس|inverter|deye|growatt|huawei|solis|sungrow/i.test(nameLower)
    ) {
      if (!inverterLabel) {
        inverterLabel = prod
          ? prod.brand
            ? `${prod.brand} ${prod.model || prod.name}`
            : prod.name
          : it.name.replace(/^العاكس\s*\(Inverter\):\s*/i, '').trim();
      }
      const kwMatch = nameLower.match(/(\d+(?:\.\d+)?)\s*(?:kw|كيلو)/i);
      if (kwMatch && !inverterPowerKw) inverterPowerKw = Number(kwMatch[1]);
    }
  });

  if (!panelPower && spec?.panel?.power) panelPower = spec.panel.power;
  if (!panelBrand && spec?.panel?.brand) panelBrand = spec.panel.brand;
  if (!inverterPowerKw && spec?.inverter?.powerKw) inverterPowerKw = spec.inverter.powerKw;

  const finalPrice = financials.finalTotal;
  const revenueBeforeExclusiveVat = quotation.taxMode === 'exclusive' ? financials.subTotal : finalPrice;
  const estMaterialCost = calculateMaterialCost(equipmentItems, products);
  const legacySrvOverhead = hasLegacyServiceItems(quotation.items)
    ? (quotation.items || []).reduce((s, it) => {
        if (it.productId === 'srv-steel-install' || it.productId === 'srv-breakers' || it.productId === 'srv-extra') {
          return s + Math.max(0, (Number(it.qty) || 0) * (Number(it.price) || 0));
        }
        return s;
      }, 0)
    : 0;
  const extraOverhead =
    Math.max(
      legacySrvOverhead,
      Math.max(0, Number(quotation.pricing?.steelAndInstallation) || 0) +
        Math.max(0, Number(quotation.pricing?.breakersAndAccessories) || 0) +
        Math.max(0, Number(quotation.pricing?.extraCosts) || 0)
    );
  const hasRealCost = estMaterialCost > 0 || extraOverhead > 0;
  const computedCost = Math.round(estMaterialCost + extraOverhead);
  const totalCost = hasRealCost
    ? computedCost
    : Math.max(0, Math.round(revenueBeforeExclusiveVat - (quotation.pricing?.profit ?? revenueBeforeExclusiveVat * 0.22)));
  const profit = hasRealCost
    ? Math.round(revenueBeforeExclusiveVat - totalCost)
    : Math.round(quotation.pricing?.profit ?? revenueBeforeExclusiveVat * 0.22);
  const marginPercent = calculateProfitMargin(profit, revenueBeforeExclusiveVat);

  const totalKwp = computeSolarArrayKwp(panelCount, panelPower || 620, inverterPowerKw);
  const expectedMonthlyKwh = estimateMonthlyKwhFromPanels(panelCount, panelPower || 620, inverterPowerKw);
  const expectedAnnualKwh = expectedMonthlyKwh * 12;
  const expectedMonthlySavingsIls = Math.round(expectedMonthlyKwh * tariffIls);
  const expectedAnnualSavingsIls = expectedMonthlySavingsIls * 12;
  const paybackYears =
    expectedAnnualSavingsIls > 0
      ? Number((finalPrice / expectedAnnualSavingsIls).toFixed(1))
      : 0;

  const detectedThreePhase =
    equipmentItems.some((it) => /3\s*فاز|3-phase|3p/i.test(`${it.name} ${it.description || ''}`)) ||
    inverterPowerKw >= 18;

  const detectedBatteryType: 'High Voltage' | 'Low Voltage' | 'None' =
    batteryCount === 0 && cabinetCount === 0
      ? 'None'
      : equipmentItems.some((it) => /high\s*voltage|\bhv\b|bos-g/i.test(`${it.name} ${it.description || ''}`)) ||
          spec?.battery?.type === 'High Voltage'
        ? 'High Voltage'
        : 'Low Voltage';

  return {
    panelCount,
    panelPower: panelPower || 620,
    panelLabel: `${panelBrand || 'ألواح شمسية'} ${panelPower ? `${panelPower}W` : ''}`.trim(),
    totalKwp,
    inverterLabel: inverterLabel || 'غير محدد',
    inverterBrand: spec?.inverter?.brand || '',
    inverterModel: inverterLabel || spec?.inverter?.model || '',
    inverterPowerKw,
    batteryCount,
    batteryType: detectedBatteryType,
    batteryUnitKwh:
      batteryCount > 0 && totalBatteryKwh > 0
        ? Number((totalBatteryKwh / Math.max(1, batteryCount + cabinetCount)).toFixed(1))
        : 5,
    totalBatteryKwh: Number(totalBatteryKwh.toFixed(1)),
    bmsCount: typeof quotation.bmsCountOverride === 'number' ? quotation.bmsCountOverride : bmsCount,
    cabinetCount:
      typeof quotation.cabinetCountOverride === 'number' ? quotation.cabinetCountOverride : cabinetCount,
    systemType:
      batteryCount > 0 || cabinetCount > 0
        ? 'Hybrid'
        : spec?.systemType === 'Off-Grid'
          ? 'Off-Grid'
          : 'On-Grid',
    phaseType:
      quotation.phaseTypeOverride ||
      spec?.phaseType ||
      (detectedThreePhase ? '3-Phase' : '1-Phase'),
    finalPrice,
    totalCost,
    profit,
    marginPercent,
    expectedMonthlyKwh,
    expectedAnnualKwh,
    expectedMonthlySavingsIls,
    expectedAnnualSavingsIls,
    paybackYears,
  };
}

export interface QuotationInternalCostingBreakdown {
  panelsPrice: number;
  inverterPrice: number;
  batteriesPrice: number;
  steelAndInstallation: number;
  breakersAndAccessories: number;
  extraCosts: number;
  totalCost: number;
  profit: number;
  marginPercent: number;
  finalPrice: number;
}

export function computeQuotationInternalCosting(
  quotation: Pick<
    SavedQuotation,
    | 'items'
    | 'groups'
    | 'systemSpec'
    | 'pricing'
    | 'discount'
    | 'taxMode'
    | 'extraCharges'
    | 'kwhTariffIls'
    | 'bmsCountOverride'
    | 'cabinetCountOverride'
    | 'phaseTypeOverride'
    | 'isComparisonOffer'
    | 'comparisonOffers'
  >,
  products: Product[],
  vatRate = 16
): QuotationInternalCostingBreakdown {
  const sys = summarizeQuotationSystem(quotation, products, vatRate);
  const spec = quotation.systemSpec;
  const pr = quotation.pricing;
  const equipmentItems = (quotation.items || []).filter(
    (it) => !LEGACY_SERVICE_ITEM_IDS.has(it.productId)
  );

  let panelsPrice = 0;
  let inverterPrice = 0;
  let batteriesPrice = 0;
  let itemSteel = 0;
  let itemBreakers = 0;
  let itemExtra = 0;

  if (equipmentItems.length === 0 && spec) {
    panelsPrice = Math.max(0, (Number(spec.panel?.quantity) || 0) * (Number(spec.panel?.unitPrice) || 0));
    inverterPrice = Math.max(0, (Number(spec.inverter?.quantity) || 1) * (Number(spec.inverter?.unitPrice) || 0));
    batteriesPrice =
      spec.battery?.type !== 'None'
        ? Math.max(0, (Number(spec.battery?.quantity) || 0) * (Number(spec.battery?.unitPrice) || 0))
        : 0;
  }

  equipmentItems.forEach((it) => {
    const lineTotal = Math.max(0, (Number(it.qty) || 0) * (Number(it.price) || 0));
    const prod = products.find((p) => p.id === it.productId);
    const cat = it.category || prod?.category || '';
    const txt = `${it.name || ''} ${it.description || ''}`.toLowerCase();

    if (cat === 'panels' || /لوح|ألواح|solar\s*panel|jinko|longi|trina|canadian/i.test(txt)) {
      panelsPrice += lineTotal;
    } else if (cat === 'inverters' || /انفيرتر|إنفيرتر|انفرتر|عاكس|inverter|deye|growatt|huawei|solis/i.test(txt)) {
      inverterPrice += lineTotal;
    } else if (cat === 'batteries' || /بطاري|ليثيوم|lithium|battery|bess|\bbms\b|cabinet|خزانة/i.test(txt)) {
      batteriesPrice += lineTotal;
    } else if (cat === 'mounting' || /هيكل|هياكل|حديد|تثبيت|mounting|steel/i.test(txt)) {
      itemSteel += lineTotal;
    } else if (cat === 'breakers' || cat === 'cables' || cat === 'accessories' || /قاطع|قواطع|حماية|كوابل|كابل|مستلزمات|spd|breaker/i.test(txt)) {
      itemBreakers += lineTotal;
    } else {
      itemExtra += lineTotal;
    }
  });

  const steelAndInstallation =
    typeof pr?.steelAndInstallation === 'number' && pr.steelAndInstallation > 0
      ? pr.steelAndInstallation
      : itemSteel;
  const breakersAndAccessories =
    typeof pr?.breakersAndAccessories === 'number' && pr.breakersAndAccessories > 0
      ? pr.breakersAndAccessories
      : itemBreakers;
  const extraCosts =
    typeof pr?.extraCosts === 'number' && pr.extraCosts > 0
      ? pr.extraCosts
      : itemExtra;

  return {
    panelsPrice: Math.round(panelsPrice),
    inverterPrice: Math.round(inverterPrice),
    batteriesPrice: Math.round(batteriesPrice),
    steelAndInstallation: Math.round(steelAndInstallation),
    breakersAndAccessories: Math.round(breakersAndAccessories),
    extraCosts: Math.round(extraCosts),
    totalCost: Math.round(sys.totalCost),
    profit: Math.round(sys.profit),
    marginPercent: sys.marginPercent,
    finalPrice: Math.round(sys.finalPrice),
  };
}

export function buildEquipmentItemsFromSpec(spec: QuotationSystemSpec): QuotationItem[] {
  const items: QuotationItem[] = [];
  if (spec.panel.quantity > 0) {
    items.push({
      productId: spec.panel.productId || 'sys-panel',
      name: `الألواح الشمسية (${spec.panel.brand} ${spec.panel.power}W)`,
      description: `ألواح شمسية ماركة ${spec.panel.brand} بقدرة ${spec.panel.power} واط ذات كفاءة وعمر تشغيلي عالي`,
      warranty: '12 سنة مصنعية + 25 سنة كفالة إنتاج',
      qty: spec.panel.quantity,
      price: spec.panel.unitPrice,
      costPriceSnapshot: spec.panel.unitPrice,
      sellingPriceSnapshot: spec.panel.unitPrice,
      category: 'panels',
      brand: spec.panel.brand,
      model: `${spec.panel.power}W`,
    });
  }
  if (spec.inverter.quantity > 0) {
    items.push({
      productId: spec.inverter.productId || 'sys-inverter',
      name: `العاكس (Inverter): ${spec.inverter.brand} ${spec.inverter.model}`.trim(),
      description: `انفيرتر ماركة ${spec.inverter.brand || 'Deye'} بقدرة ${spec.inverter.powerKw || 10} كيلوواط (${spec.phaseType === '3-Phase' ? '3 فاز' : '1 فاز'})`,
      warranty: '5 سنوات على الانفيرتر',
      qty: spec.inverter.quantity,
      price: spec.inverter.unitPrice,
      costPriceSnapshot: spec.inverter.unitPrice,
      sellingPriceSnapshot: spec.inverter.unitPrice,
      category: 'inverters',
      brand: spec.inverter.brand,
      model: spec.inverter.model,
    });
  }
  if (spec.battery.type !== 'None' && spec.battery.quantity > 0) {
    items.push({
      productId: spec.battery.productId || 'sys-battery',
      name: `البطاريات (${spec.battery.type === 'High Voltage' ? 'HV' : 'LV'}): ${spec.battery.model}`.trim(),
      description: `بطارية تخزين ليثيوم (${spec.battery.type}) بسعة ${spec.battery.capacityPerBattery}kWh للوحدة`,
      warranty: '5 سنوات للبطارية',
      qty: spec.battery.quantity,
      price: spec.battery.unitPrice,
      costPriceSnapshot: spec.battery.unitPrice,
      sellingPriceSnapshot: spec.battery.unitPrice,
      category: 'batteries',
      model: spec.battery.model,
    });
  }
  if (spec.bms.quantity > 0 && spec.bms.unitPrice > 0) {
    items.push({
      productId: 'sys-bms',
      name: 'وحدة تحكم وإدارة البطاريات (BMS HV)',
      description: 'وحدة تحكم ذكية لإدارة شحن وتفريغ وحماية البطاريات عالية الفولتية',
      warranty: '5 سنوات',
      qty: spec.bms.quantity,
      price: spec.bms.unitPrice,
      costPriceSnapshot: spec.bms.unitPrice,
      sellingPriceSnapshot: spec.bms.unitPrice,
      category: 'batteries',
    });
  }
  if (spec.storageCabinet.quantity > 0 && spec.storageCabinet.unitPrice > 0) {
    items.push({
      productId: 'sys-cabinet',
      name: 'خزانة تخزين البطاريات (Storage Cabinet 16kWh)',
      description: 'خزانة مخصصة لتجميع وحماية البطاريات وتنظيم التمديدات بسعة 16kWh',
      warranty: '5 سنوات',
      qty: spec.storageCabinet.quantity,
      price: spec.storageCabinet.unitPrice,
      costPriceSnapshot: spec.storageCabinet.unitPrice,
      sellingPriceSnapshot: spec.storageCabinet.unitPrice,
      category: 'batteries',
    });
  }
  return items;
}

export function buildItemsFromSystemAndPricing(
  spec: QuotationSystemSpec,
  _pricing: QuotationPricingBreakdown
): QuotationItem[] {
  return buildEquipmentItemsFromSpec(spec);
}

export function buildQuotationVersionSnapshot(
  q: SavedQuotation,
  versionNo: number,
  actor: string,
  changeReason = 'إنشاء / تحديث نسخة العرض'
): QuotationVersionRecord {
  return {
    version: versionNo,
    status: normalizeQuotationStatus(q.status),
    changeReason,
    customer: {
      name: q.clientName,
      phone: q.clientPhone,
      location: q.clientAddress,
      email: q.clientEmail,
    },
    projectName: q.projectName,
    system: q.systemSpec ? JSON.parse(JSON.stringify(q.systemSpec)) : undefined,
    pricing: q.pricing ? { ...q.pricing } : undefined,
    items: q.items.map((it) => ({ ...it })),
    groups: q.groups ? q.groups.map((g) => ({ ...g })) : undefined,
    discount: q.discount,
    taxMode: q.taxMode,
    currency: q.currency,
    exchangeRate: q.exchangeRate,
    validityDays: q.validityDays,
    extraCharges: q.extraCharges ? { ...q.extraCharges } : undefined,
    paymentTerms: q.paymentTerms,
    deliveryTerms: q.deliveryTerms,
    notes: q.notes,
    templateType: q.templateType,
    documentLang: q.documentLang,
    preparedBy: q.preparedBy,
    reviewedBy: q.reviewedBy,
    systemDescription: q.systemDescription,
    showItemPrices: q.showItemPrices,
    isComparisonOffer: q.isComparisonOffer,
    comparisonOffers: q.comparisonOffers ? q.comparisonOffers.map((o) => ({ ...o })) : undefined,
    createdAt: new Date().toISOString(),
    createdBy: actor || q.assignedEngineer || 'الإدارة',
  };
}

export function appendQuotationLog(
  logs: QuotationActivityLog[] | undefined,
  entry: Omit<QuotationActivityLog, 'id' | 'timestampIso'>
): QuotationActivityLog[] {
  const newLog: QuotationActivityLog = {
    ...entry,
    id: `qlog-${Date.now()}-${Math.floor(Math.random() * 999)}`,
    timestampIso: new Date().toISOString(),
  };
  return [newLog, ...(logs || [])].slice(0, 50);
}

export function ensureQuotationVersionsInitialized(
  q: SavedQuotation,
  defaultActor = 'الإدارة'
): SavedQuotation {
  const ver = Math.max(1, Number(q.currentVersion) || 1);
  const versions =
    q.versions && q.versions.length > 0
      ? q.versions
      : [buildQuotationVersionSnapshot(q, ver, q.createdBy || q.assignedEngineer || defaultActor, 'الإصدار الأول للعرض')];
  const activityLogs =
    q.activityLogs && q.activityLogs.length > 0
      ? q.activityLogs
      : [
          {
            id: `qlog-init-${q.id}`,
            action: 'إنشاء العرض',
            details: `تم إنشاء عرض السعر ${q.quotationNumber} (V${ver})`,
            actor: q.createdBy || q.assignedEngineer || defaultActor,
            newStatus: normalizeQuotationStatus(q.status),
            version: ver,
            timestampIso: q.createdAt || q.updatedAt || new Date().toISOString(),
          },
        ];

  return {
    ...q,
    status: normalizeQuotationStatus(q.status),
    currentVersion: ver,
    versions,
    activityLogs,
    createdAt: q.createdAt || q.updatedAt || new Date().toISOString(),
    createdBy: q.createdBy || q.assignedEngineer || defaultActor,
  };
}

export type VersionDiffType = 'unchanged' | 'modified' | 'added' | 'removed';

export interface VersionComparisonRow {
  key: string;
  label: string;
  values: Array<{ version: number; display: string; rawNum?: number; diff: VersionDiffType }>;
}

export function buildVersionComparisonMatrix(
  versions: QuotationVersionRecord[],
  products: Product[],
  formatMoney: (ils: number) => string,
  vatRate = 16
): VersionComparisonRow[] {
  if (versions.length === 0) return [];
  const sorted = [...versions].sort((a, b) => a.version - b.version);

  const summaries = sorted.map((v) => ({
    version: v.version,
    statusLabel: QUOTATION_STATUS_META[normalizeQuotationStatus(v.status)].label,
    summary: summarizeQuotationSystem(
      {
        items: v.items,
        groups: v.groups,
        systemSpec: v.system,
        pricing: v.pricing,
        discount: v.discount,
        taxMode: v.taxMode,
        extraCharges: v.extraCharges,
      },
      products,
      vatRate
    ),
    steel: v.pricing?.steelAndInstallation ?? 0,
    breakers: v.pricing?.breakersAndAccessories ?? 0,
    profit: v.pricing?.profit ?? 0,
  }));

  const classifyDiff = (
    idx: number,
    currDisplay: string,
    currNum: number | undefined,
    prevDisplay: string,
    prevNum: number | undefined
  ): VersionDiffType => {
    if (idx === 0) return 'unchanged';
    if (currDisplay === prevDisplay) return 'unchanged';
    if (typeof currNum === 'number' && typeof prevNum === 'number') {
      if (prevNum === 0 && currNum > 0) return 'added';
      if (prevNum > 0 && currNum === 0) return 'removed';
      return 'modified';
    }
    if ((!prevDisplay || prevDisplay === '—' || prevDisplay === 'غير محدد') && currDisplay) return 'added';
    if (prevDisplay && (!currDisplay || currDisplay === '—' || currDisplay === 'غير محدد')) return 'removed';
    return 'modified';
  };

  const makeRow = (
    key: string,
    label: string,
    getter: (s: (typeof summaries)[number]) => { display: string; rawNum?: number }
  ): VersionComparisonRow => {
    const vals = summaries.map((s) => getter(s));
    return {
      key,
      label,
      values: vals.map((v, idx) => ({
        version: summaries[idx].version,
        display: v.display,
        rawNum: v.rawNum,
        diff: idx === 0 ? 'unchanged' : classifyDiff(idx, v.display, v.rawNum, vals[idx - 1].display, vals[idx - 1].rawNum),
      })),
    };
  };

  return [
    makeRow('panelsQty', 'عدد الألواح', (s) => ({
      display: `${s.summary.panelCount} لوح`,
      rawNum: s.summary.panelCount,
    })),
    makeRow('panelType', 'نوع اللوح', (s) => ({
      display: s.summary.panelLabel || '—',
    })),
    makeRow('inverter', 'الانفيرتر', (s) => ({
      display: s.summary.inverterLabel,
    })),
    makeRow('batteries', 'البطاريات', (s) => ({
      display:
        s.summary.batteryCount > 0
          ? `${s.summary.batteryCount} (${s.summary.totalBatteryKwh} kWh)`
          : '0',
      rawNum: s.summary.batteryCount,
    })),
    makeRow('steel', 'الحديد والتثبيت', (s) => ({
      display: formatMoney(s.steel),
      rawNum: s.steel,
    })),
    makeRow('breakers', 'القواطع والمستلزمات', (s) => ({
      display: formatMoney(s.breakers),
      rawNum: s.breakers,
    })),
    makeRow('profit', 'الربح التقديري', (s) => ({
      display: formatMoney(s.profit || s.summary.profit),
      rawNum: s.profit || s.summary.profit,
    })),
    makeRow('total', 'الإجمالي النهائي', (s) => ({
      display: formatMoney(s.summary.finalPrice),
      rawNum: s.summary.finalPrice,
    })),
    makeRow('status', 'حالة العرض', (s) => ({
      display: s.statusLabel,
    })),
  ];
}

export function buildContractDraftFromQuotation(
  q: SavedQuotation,
  vatRate = 16,
  overrideVersionNo?: number
): QuotationContractDraft {
  const chosenVer =
    overrideVersionNo && q.versions
      ? q.versions.find((v) => v.version === overrideVersionNo)
      : q.versions?.find((v) => v.version === (q.currentVersion || 1));

  const items = chosenVer?.items && chosenVer.items.length > 0 ? chosenVer.items : q.items;
  const discount = chosenVer ? chosenVer.discount : q.discount;
  const taxMode = chosenVer ? chosenVer.taxMode : q.taxMode;
  const pricing = chosenVer?.pricing || q.pricing;
  const systemSpec = chosenVer?.system || q.systemSpec;
  const notes = chosenVer ? chosenVer.notes : q.notes;
  const financials = resolveQuotationFinancials(
    {
      items,
      discount,
      taxMode,
      pricing,
      extraCharges: chosenVer?.extraCharges ?? q.extraCharges,
      isComparisonOffer: chosenVer?.isComparisonOffer ?? q.isComparisonOffer,
      comparisonOffers: chosenVer?.comparisonOffers ?? q.comparisonOffers,
    },
    vatRate
  );
  const totalAmountIls = roundMoney(financials.finalTotal);

  return {
    quotationId: q.id,
    quotationNumber: q.quotationNumber,
    quotationVersion: chosenVer?.version || q.currentVersion || 1,
    clientId: q.clientId || undefined,
    clientName: chosenVer?.customer.name || q.clientName || 'عميل جديد',
    clientPhone: chosenVer?.customer.phone || q.clientPhone || undefined,
    clientAddress: chosenVer?.customer.location || q.clientAddress || undefined,
    clientEmail: chosenVer?.customer.email || q.clientEmail || undefined,
    projectName: chosenVer?.projectName || q.projectName || `منظومة عرض رقم ${q.quotationNumber}`,
    totalAmountIls,
    items: items.map((it) => ({ ...it })),
    voltageClass:
      systemSpec?.battery?.type === 'High Voltage'
        ? 'HV'
        : systemSpec?.battery?.type === 'Low Voltage'
          ? 'LV'
          : undefined,
    systemType: systemSpec?.systemType,
    systemSpec,
    pricing,
    discount,
    taxMode,
    currency: chosenVer?.currency ?? q.currency,
    exchangeRate: chosenVer?.exchangeRate ?? q.exchangeRate,
    extraCharges: chosenVer?.extraCharges ?? q.extraCharges,
    paymentTerms: chosenVer?.paymentTerms ?? q.paymentTerms,
    deliveryTerms: chosenVer?.deliveryTerms ?? q.deliveryTerms,
    warrantyTerms: q.warrantyTerms,
    notes: [
      notes,
      chosenVer?.paymentTerms || q.paymentTerms ? `شروط الدفع: ${chosenVer?.paymentTerms || q.paymentTerms}` : '',
      chosenVer?.deliveryTerms || q.deliveryTerms ? `شروط التسليم والتركيب: ${chosenVer?.deliveryTerms || q.deliveryTerms}` : '',
    ]
      .filter(Boolean)
      .join('\n'),
    nonce: Date.now(),
  };
}

// ---------- Quotation Productivity Persistence Helpers (Favorites, Recents, Draft Autosave & Reusable Templates) ----------

export const FAVORITE_PRODUCTS_STORAGE_KEY = 'rawafid_favorite_products_v1';
export const RECENT_PRODUCTS_STORAGE_KEY = 'rawafid_recent_products_v1';
export const QUOTATION_DRAFT_STORAGE_KEY = 'rawafid_quotation_draft_v1';
export const QUOTATION_TEMPLATES_STORAGE_KEY = 'rawafid_quotation_templates_v1';

function canUseStorage(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function getFavoriteProductIds(): string[] {
  if (!canUseStorage()) return [];
  try {
    const raw = window.localStorage.getItem(FAVORITE_PRODUCTS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleFavoriteProductId(productId: string): string[] {
  const prev = getFavoriteProductIds();
  const next = prev.includes(productId)
    ? prev.filter((id) => id !== productId)
    : [productId, ...prev].slice(0, 60);
  if (canUseStorage()) {
    try {
      window.localStorage.setItem(FAVORITE_PRODUCTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function getRecentProductIds(): string[] {
  if (!canUseStorage()) return [];
  try {
    const raw = window.localStorage.getItem(RECENT_PRODUCTS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function recordRecentProductId(productId: string): string[] {
  if (!productId) return getRecentProductIds();
  const prev = getRecentProductIds();
  const next = [productId, ...prev.filter((id) => id !== productId)].slice(0, 24);
  if (canUseStorage()) {
    try {
      window.localStorage.setItem(RECENT_PRODUCTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}

export function loadQuotationBuilderDraft<T>(): T | null {
  if (!canUseStorage()) return null;
  try {
    const raw = window.localStorage.getItem(QUOTATION_DRAFT_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function saveQuotationBuilderDraft<T>(draft: T): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(QUOTATION_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // ignore storage quota errors
  }
}

export function clearQuotationBuilderDraft(): void {
  if (!canUseStorage()) return;
  try {
    window.localStorage.removeItem(QUOTATION_DRAFT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

const CATALOG_BY_ID = new Map<string, Product>(initialProducts.map((p) => [p.id, p]));

function productToTemplateItem(
  productId: string,
  qty: number,
  groupId?: string,
  overrides?: Partial<QuotationItem>
): QuotationItem {
  const prod = CATALOG_BY_ID.get(productId);
  if (!prod) {
    throw new Error(`Missing catalog product for quotation template: ${productId}`);
  }
  const costSnapshot = Number(prod.costPrice || prod.supplierPrice || 0);
  const sellingSnapshot = Number(prod.sellingPrice || 0);
  return {
    productId: prod.id,
    sku: prod.sku,
    name: prod.brand ? `${prod.brand} - ${prod.name}` : prod.name,
    description: prod.specs || (prod.model ? `موديل ${prod.model}` : ''),
    specs: prod.specs,
    unit: prod.unit || 'قطعة',
    warranty: prod.warranty || 'سنة',
    qty,
    price: sellingSnapshot,
    discountPercent: prod.defaultDiscountPercent || 0,
    costPriceSnapshot: costSnapshot,
    sellingPriceSnapshot: sellingSnapshot,
    status: 'selected',
    category: prod.category,
    brand: prod.brand,
    model: prod.model,
    groupId,
    isCustom: false,
    ...overrides,
  };
}

export const BUILTIN_QUOTATION_BUNDLES: QuotationTemplateBundle[] = [
  // ── 1. أنظمة أوف-جريد مستقلة (Off-Grid) ─────────────────────────────
  {
    id: 'bundle-offgrid-1-2kw',
    name: 'باقة أوف-جريد اقتصادية 1.2kW (طوارئ ومزارع صغيرة)',
    description: 'نظام مستقل عن الشبكة من صنفين ألواح Jinko 635W مع عاكس 1.2kW وبطارية ليثيوم Deye 5kWh',
    category: 'off-grid',
    defaultProjectName: 'منظومة أوف-جريد مستقلة 1.2kW + تخزين 5kWh',
    systemDescription: 'منظومة أوف-جريد مستقلة بقدرة 1.2kW مع مصفوفة 1.27 kWp وتخزين ليثيوم 5kWh شاملة القواطع والتمديدات',
    isBuiltIn: true,
    taxMode: 'inclusive',
    discount: 0,
    extraCharges: { installation: 650, transport: 150, labor: 0, other: 0 },
    paymentTerms: '50% دفعة أولى عند توقيع العرض، 50% عند التركيب والتشغيل.',
    deliveryTerms: 'التوريد والتركيب والتشغيل خلال 2 إلى 3 أيام عمل.',
    warrantyTerms: 'ضمان 12/25 سنة للألواح، 5 سنوات للبطارية، وسنة للانفيرتر المستقل.',
    groups: [
      { id: 'grp-panels', title: 'الألواح الشمسية (1.27 kWp)', order: 0 },
      { id: 'grp-power', title: 'العاكس المستقل والتخزين', order: 1 },
      { id: 'grp-bos', title: 'الحماية والكوابل ومرابط التثبيت', order: 2 },
    ],
    items: [
      productToTemplateItem('sm-pan-jk635', 2, 'grp-panels'),
      productToTemplateItem('sm-inv-1-2k', 1, 'grp-power'),
      productToTemplateItem('sm-bat-dy-lv5', 1, 'grp-power'),
      productToTemplateItem('sm-brk-pv-a20', 1, 'grp-bos'),
      productToTemplateItem('sm-brk-box-4', 1, 'grp-bos'),
      productToTemplateItem('sm-cbl-6mm', 25, 'grp-bos'),
      productToTemplateItem('sm-cbl-car', 1, 'grp-bos'),
      productToTemplateItem('sm-mnt-endclmp', 4, 'grp-bos'),
      productToTemplateItem('sm-mnt-midclmp', 2, 'grp-bos'),
      productToTemplateItem('sm-mnt-hilti', 12, 'grp-bos'),
      productToTemplateItem('sm-acc-mc4-50', 4, 'grp-bos'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bundle-offgrid-2-4kw',
    name: 'باقة أوف-جريد شاليه ومزرعة 2.4kW + تخزين 5kWh',
    description: 'تشغيل إنارة وثلاجة وأجهزة منزلية خفيفة في المواقع بدون كهرباء باستخدام 4 ألواح 635W',
    category: 'off-grid',
    defaultProjectName: 'منظومة أوف-جريد شاليه/مزرعة 2.4kW',
    systemDescription: 'نظام أوف-جريد 2.4kW بقدرة ألواح 2.54 kWp وبطارية ليثيوم Deye 5kWh مع حماية SPD وتأريض',
    isBuiltIn: true,
    taxMode: 'inclusive',
    discount: 0,
    extraCharges: { installation: 900, transport: 200, labor: 0, other: 0 },
    paymentTerms: '50% دفعة أولى عند التأكيد، 50% عند التشغيل والتسليم.',
    deliveryTerms: 'التوريد والتركيب خلال 3 إلى 4 أيام عمل.',
    warrantyTerms: 'ضمان 12/25 سنة للألواح، 5 سنوات للبطارية، وسنة للانفيرتر.',
    groups: [
      { id: 'grp-panels', title: 'الألواح الشمسية (2.54 kWp)', order: 0 },
      { id: 'grp-power', title: 'العاكس المستقل والبطارية', order: 1 },
      { id: 'grp-bos', title: 'القواطع والكوابل والتثبيت', order: 2 },
    ],
    items: [
      productToTemplateItem('sm-pan-jk635', 4, 'grp-panels'),
      productToTemplateItem('sm-inv-2-4k', 1, 'grp-power'),
      productToTemplateItem('sm-bat-dy-lv5', 1, 'grp-power'),
      productToTemplateItem('sm-brk-pv-a20', 1, 'grp-bos'),
      productToTemplateItem('sm-brk-spd-1p', 1, 'grp-bos'),
      productToTemplateItem('sm-brk-box-6', 1, 'grp-bos'),
      productToTemplateItem('sm-cbl-6mm', 40, 'grp-bos'),
      productToTemplateItem('sm-cbl-gnd10', 15, 'grp-bos'),
      productToTemplateItem('sm-cbl-car', 1, 'grp-bos'),
      productToTemplateItem('sm-mnt-endclmp', 4, 'grp-bos'),
      productToTemplateItem('sm-mnt-midclmp', 6, 'grp-bos'),
      productToTemplateItem('sm-mnt-hilti', 20, 'grp-bos'),
      productToTemplateItem('sm-acc-mc4-50', 6, 'grp-bos'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },

  // ── 2. الباقات المنزلية الهجينة (Residential 1-Phase 5kW — 8kW) ────────
  {
    id: 'bundle-home-5kw-sef5',
    name: 'باقة منزلية اقتصادية 5kW هجين + بطارية Deye 5kWh',
    description: '8 ألواح JA Solar 595W مع عاكس Deye 5kW وبطارية SE-F5 PLUS وطقم حماية ATS 1 فاز كامل',
    category: 'residential',
    defaultProjectName: 'منظومة منزلية هجينة 5kW + تخزين 5kWh',
    systemDescription: 'نظام شمسي هجين 5kW (1 فاز) بقدرة ألواح 4.76 kWp وبطارية Deye SE-F5 PLUS 5kWh شامل لوحة ATS وحماية متكاملة',
    isBuiltIn: true,
    taxMode: 'inclusive',
    discount: 0,
    extraCharges: { installation: 1500, transport: 200, labor: 0, other: 0 },
    paymentTerms: '50% دفعة أولى عند توقيع العرض، 40% عند توريد المعدات، 10% عند التسليم والتشغيل.',
    deliveryTerms: 'التوريد والتركيب والتشغيل خلال 4 إلى 6 أيام عمل.',
    warrantyTerms: 'ضمان 12 سنة مصنعية و25 سنة أداء للألواح، و5 سنوات لانفيرتر وبطارية Deye.',
    groups: [
      { id: 'grp-panels', title: 'الألواح الشمسية (4.76 kWp)', order: 0 },
      { id: 'grp-power', title: 'الانفيرتر الهجين والبطارية', order: 1 },
      { id: 'grp-protection', title: 'لوحة القواطع والحماية والتأريض', order: 2 },
      { id: 'grp-cables-mnt', title: 'الكوابل ومرابط التثبيت', order: 3 },
    ],
    items: [
      productToTemplateItem('mts-pan-jasolar-595', 8, 'grp-panels'),
      productToTemplateItem('mts-inv-5k', 1, 'grp-power'),
      productToTemplateItem('mts-bat-lv-sef5plus', 1, 'grp-power'),
      productToTemplateItem('sm-brk-ats-1p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-pv-a20', 2, 'grp-protection'),
      productToTemplateItem('sm-brk-spd-1p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-tmr-1p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-box-12', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-bus-153', 1, 'grp-protection'),
      productToTemplateItem('sm-cbl-6mm', 60, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-gnd10', 20, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-cond20', 1, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-endclmp', 4, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-midclmp', 14, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-hilti', 32, 'grp-cables-mnt'),
      productToTemplateItem('sm-acc-mc4-50', 8, 'grp-cables-mnt'),
      productToTemplateItem('sm-acc-lug6', 10, 'grp-cables-mnt'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bundle-home-6-6kw-hybrid',
    name: 'باقة منزلية متوازنة 6.6kW هجين + تخزين 10kWh',
    description: '10 ألواح Jinko 620W ثنائية الوجه مع عاكس Deye 6.6kW وبطاريتي Deye 5kWh (10kWh)',
    category: 'residential',
    defaultProjectName: 'منظومة منزلية هجينة 6.6kW + تخزين 10kWh',
    systemDescription: 'نظام منزلي هجين 6.6kW مع 10 ألواح Jinko 620W Bifacial وسعة تخزين 10kWh (2×5kWh) شامل قواطع ATS 1P والحماية',
    isBuiltIn: true,
    taxMode: 'inclusive',
    discount: 0,
    extraCharges: { installation: 1800, transport: 250, labor: 0, other: 0 },
    paymentTerms: '50% دفعة أولى عند توقيع العرض، 40% عند التوريد، 10% عند التسليم والتشغيل.',
    deliveryTerms: 'التوريد والتركيب والتشغيل خلال 5 إلى 7 أيام عمل.',
    warrantyTerms: 'ضمان 12/25 سنة للألواح، و5 سنوات لانفيرتر وبطاريات Deye.',
    groups: [
      { id: 'grp-panels', title: 'الألواح الشمسية (6.20 kWp)', order: 0 },
      { id: 'grp-power', title: 'العاكس الهجين والتخزين (10kWh)', order: 1 },
      { id: 'grp-protection', title: 'الحماية ولوحة التوزيع', order: 2 },
      { id: 'grp-cables-mnt', title: 'الكوابل والتثبيت', order: 3 },
    ],
    items: [
      productToTemplateItem('mts-pan-jinko-620', 10, 'grp-panels'),
      productToTemplateItem('sm-inv-dy-6-6k', 1, 'grp-power'),
      productToTemplateItem('sm-bat-dy-lv5', 2, 'grp-power'),
      productToTemplateItem('sm-brk-ats-1p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-pv-a25', 2, 'grp-protection'),
      productToTemplateItem('sm-brk-spd-1p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-tmr-1p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-box-12', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-bus-153', 1, 'grp-protection'),
      productToTemplateItem('sm-cbl-6mm', 80, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-gnd10', 25, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-50mm', 6, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-cond25', 1, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-endclmp', 4, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-midclmp', 18, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-hilti', 40, 'grp-cables-mnt'),
      productToTemplateItem('sm-acc-mc4-50', 10, 'grp-cables-mnt'),
      productToTemplateItem('sm-acc-tie40', 2, 'grp-cables-mnt'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bundle-home-8kw-xpers10',
    name: 'باقة منزلية متكاملة 8kW هجين + بطارية Xpers 10kWh',
    description: '13 لوح Jinko 635W N-Type مع عاكس Deye 8kW وبطارية 10kWh وحماية كاملة 1 فاز',
    category: 'residential',
    defaultProjectName: 'منظومة منزلية هجينة 8kW + تخزين 10kWh',
    systemDescription: 'منظومة 8kW بقدرة ألواح 8.26 kWp مع عاكس Deye 8kW وبطارية Xpers 10kWh شاملة الحماية والتأريض والتمديدات',
    isBuiltIn: true,
    taxMode: 'inclusive',
    discount: 0,
    extraCharges: { installation: 2100, transport: 250, labor: 0, other: 0 },
    paymentTerms: '50% دفعة أولى، 40% عند التوريد، 10% عند التسليم والتشغيل.',
    deliveryTerms: 'التوريد والتركيب خلال 5 إلى 7 أيام عمل.',
    warrantyTerms: 'ضمان 12/25 سنة للألواح و5 سنوات للعاكس والبطارية.',
    groups: [
      { id: 'grp-panels', title: 'الألواح الشمسية (8.26 kWp)', order: 0 },
      { id: 'grp-power', title: 'العاكس الهجين والتخزين (10kWh)', order: 1 },
      { id: 'grp-protection', title: 'الحماية ولوحات التوزيع', order: 2 },
      { id: 'grp-cables-mnt', title: 'الكوابل ومرابط التثبيت', order: 3 },
    ],
    items: [
      productToTemplateItem('sm-pan-jk635', 13, 'grp-panels'),
      productToTemplateItem('mts-inv-8k', 1, 'grp-power'),
      productToTemplateItem('sm-bat-xp-10k', 1, 'grp-power'),
      productToTemplateItem('sm-brk-ats-1p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-pv-a25', 2, 'grp-protection'),
      productToTemplateItem('sm-brk-spd-1p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-tmr-1p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-box-12', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-box-2020', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-bus-153', 1, 'grp-protection'),
      productToTemplateItem('sm-cbl-6mm', 100, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-gnd10', 25, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-50mm', 8, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-endclmp', 8, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-midclmp', 22, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-hilti', 48, 'grp-cables-mnt'),
      productToTemplateItem('sm-acc-mc4-50', 12, 'grp-cables-mnt'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },

  // ── 3. الباقات الهجينة المتقدمة والفلل (Hybrid 10kW — 16kW) ──────────────
  {
    id: 'bundle-villa-10kw-16kwh',
    name: 'باقة فيلا / منزل كبير 10kW هجين + خزانة تخزين 16kWh',
    description: '16 لوح Jinko 620W مع عاكس Deye 10kW وخزانة LVTOPSUN 16kWh وحماية 26 خط',
    category: 'hybrid',
    defaultProjectName: 'منظومة هجينة للفلل 10kW + خزانة تخزين 16kWh',
    systemDescription: 'نظام هجين 10kW (1 فاز) بقدرة ألواح 9.92 kWp وخزانة بطاريات LVTOPSUN 16kWh لتغطية أحمال التكييف والليل',
    isBuiltIn: true,
    taxMode: 'inclusive',
    discount: 0,
    extraCharges: { installation: 2600, transport: 300, labor: 0, other: 0 },
    paymentTerms: '50% دفعة أولى، 40% عند التوريد، 10% بعد التشغيل والفحص.',
    deliveryTerms: 'مدة التوريد والتركيب من 7 إلى 10 أيام عمل.',
    warrantyTerms: 'ضمان 25 سنة أداء للألواح و5 سنوات للانفيرتر والخزانة.',
    groups: [
      { id: 'grp-panels', title: 'الألواح الشمسية (9.92 kWp)', order: 0 },
      { id: 'grp-power', title: 'الانفيرتر وخزانة التخزين 16kWh', order: 1 },
      { id: 'grp-protection', title: 'لوحة القواطع والحماية', order: 2 },
      { id: 'grp-cables-mnt', title: 'الكوابل ومستلزمات التثبيت', order: 3 },
    ],
    items: [
      productToTemplateItem('mts-pan-jinko-620', 16, 'grp-panels'),
      productToTemplateItem('mts-inv-10k', 1, 'grp-power'),
      productToTemplateItem('mts-bat-cab-lvtopsun', 1, 'grp-power'),
      productToTemplateItem('sm-brk-ats-1p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-pv-a25', 2, 'grp-protection'),
      productToTemplateItem('sm-brk-spd-1p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-tmr-1p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-box-26', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-box-3020', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-bus-204', 1, 'grp-protection'),
      productToTemplateItem('sm-cbl-6mm', 120, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-gnd10', 30, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-50mm', 8, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-cond25', 1, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-endclmp', 8, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-midclmp', 28, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-hilti', 60, 'grp-cables-mnt'),
      productToTemplateItem('sm-acc-mc4-50', 14, 'grp-cables-mnt'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bundle-villa-12kw-3p',
    name: 'باقة فيلا ثلاثية الطور 12kW (3-Phase) + بطارية Deye 16kWh',
    description: '20 لوح Jinko 635W N-Type مع عاكس Deye 12kW 3 فاز وبطارية Deye 16kWh وحماية A360 وATS 100A',
    category: 'hybrid',
    defaultProjectName: 'منظومة ثلاثية الطور 12kW + تخزين 16kWh',
    systemDescription: 'نظام 3 فاز بقدرة 12kW (12.7 kWp ألواح) مع بطارية Deye 16kWh ولوحة تحويل أوتوماتيكي ATS 100A ومنظم A360',
    isBuiltIn: true,
    taxMode: 'inclusive',
    discount: 0,
    extraCharges: { installation: 3200, transport: 350, labor: 0, other: 0 },
    paymentTerms: '50% دفعة أولى، 40% عند التوريد، 10% عند التسليم.',
    deliveryTerms: 'التوريد والتركيب خلال 7 إلى 10 أيام عمل.',
    warrantyTerms: 'ضمان 12/25 سنة للألواح و5 سنوات لانفيرتر وبطارية Deye.',
    groups: [
      { id: 'grp-panels', title: 'الألواح الشمسية (12.70 kWp)', order: 0 },
      { id: 'grp-power', title: 'العاكس 3 فاز وبطارية Deye 16kWh', order: 1 },
      { id: 'grp-protection', title: 'حماية ثلاثية الطور (ATS 100A + A360)', order: 2 },
      { id: 'grp-cables-mnt', title: 'الكوابل والنعال ومرابط التثبيت', order: 3 },
    ],
    items: [
      productToTemplateItem('sm-pan-jk635', 20, 'grp-panels'),
      productToTemplateItem('mts-inv-12k-3p', 1, 'grp-power'),
      productToTemplateItem('sm-bat-dy-16k', 1, 'grp-power'),
      productToTemplateItem('sm-brk-ats-3p-100', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-pv-a25', 2, 'grp-protection'),
      productToTemplateItem('sm-brk-spd-3p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-tmr-3p-a360', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-box-26', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-bus-204', 1, 'grp-protection'),
      productToTemplateItem('sm-cbl-6mm', 140, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-25mm', 20, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-50mm', 8, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-gnd10', 35, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-endclmp', 8, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-midclmp', 36, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-hilti', 72, 'grp-cables-mnt'),
      productToTemplateItem('sm-acc-mc4-50', 16, 'grp-cables-mnt'),
      productToTemplateItem('sm-acc-lug25', 12, 'grp-cables-mnt'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bundle-villa-16kw-1p-21kwh',
    name: 'باقة منزل كبير 16kW (1 فاز) + تخزين موسع 21kWh',
    description: '26 لوح Jinko 620W مع عاكس Deye 16kW 1 فاز + خزانة 16kWh ووحدة SE-F5 Pack 5kWh',
    category: 'hybrid',
    defaultProjectName: 'منظومة هجينة 16kW (1 فاز) + تخزين 21kWh',
    systemDescription: 'منظومة هجينة قوية 16kW 1 فاز بقدرة ألواح 16.12 kWp وسعة تخزين إجمالية 21kWh للفلل والمنازل الكبيرة',
    isBuiltIn: true,
    taxMode: 'inclusive',
    discount: 0,
    extraCharges: { installation: 3500, transport: 400, labor: 0, other: 0 },
    paymentTerms: '50% دفعة أولى، 40% عند التوريد، 10% عند التسليم والتشغيل.',
    deliveryTerms: 'التوريد والتركيب خلال 7 إلى 10 أيام عمل.',
    warrantyTerms: 'ضمان 12/25 سنة للألواح و5 سنوات للعواكس والبطاريات.',
    groups: [
      { id: 'grp-panels', title: 'الألواح الشمسية (16.12 kWp)', order: 0 },
      { id: 'grp-power', title: 'انفيرتر 16kW وتخزين 21kWh', order: 1 },
      { id: 'grp-protection', title: 'الحماية ولوحة القواطع', order: 2 },
      { id: 'grp-cables-mnt', title: 'الكوابل والتثبيت', order: 3 },
    ],
    items: [
      productToTemplateItem('mts-pan-jinko-620', 26, 'grp-panels'),
      productToTemplateItem('mts-inv-16k-1p', 1, 'grp-power'),
      productToTemplateItem('mts-bat-cab-lvtopsun', 1, 'grp-power'),
      productToTemplateItem('mts-bat-pack-sef5', 1, 'grp-power'),
      productToTemplateItem('sm-brk-ats-1p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-pv-a25', 3, 'grp-protection'),
      productToTemplateItem('sm-brk-spd-1p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-tmr-1p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-box-26', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-bus-204', 1, 'grp-protection'),
      productToTemplateItem('sm-cbl-6mm', 160, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-50mm', 12, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-gnd10', 35, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-endclmp', 12, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-midclmp', 46, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-hilti', 88, 'grp-cables-mnt'),
      productToTemplateItem('sm-acc-mc4-50', 20, 'grp-cables-mnt'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },

  // ── 4. الباقات التجارية ثلاثية الطور (Commercial 20kW — 30kW) ──────────
  {
    id: 'bundle-comm-20kw-3p-lv',
    name: 'باقة تجارية 20kW (3 فاز LV) + تخزين 20kWh',
    description: '32 لوح Jinko 620W مع عاكس Deye 20kW 3 فاز و4 بطاريات Deye 5kWh وحماية 3 فاز متكاملة',
    category: 'commercial',
    defaultProjectName: 'محطة تجارية هجينة 20kW (3 فاز)',
    systemDescription: 'نظام تجاري هجين 20kW ثلاثي الطور بقدرة ألواح 19.84 kWp وبطاريات ليثيوم 20kWh مع حماية 3 فاز وكوابل 25mm²',
    isBuiltIn: true,
    taxMode: 'exclusive',
    discount: 0,
    extraCharges: { installation: 4200, transport: 500, labor: 0, other: 0 },
    paymentTerms: '40% دفعة توقيع، 40% عند توريد المعدات، 20% عند التشغيل والفحص.',
    deliveryTerms: 'التوريد والتركيب خلال 8 إلى 12 يوم عمل.',
    warrantyTerms: 'ضمان 12/25 سنة للألواح و5 سنوات للعواكس والبطاريات.',
    groups: [
      { id: 'grp-panels', title: 'مصفوفة الألواح (19.84 kWp)', order: 0 },
      { id: 'grp-power', title: 'عاكس 20kW 3 فاز وتخزين 20kWh', order: 1 },
      { id: 'grp-protection', title: 'الحماية ثلاثية الطور والتحويل', order: 2 },
      { id: 'grp-cables-mnt', title: 'الكوابل وهياكل التثبيت', order: 3 },
    ],
    items: [
      productToTemplateItem('mts-pan-jinko-620', 32, 'grp-panels'),
      productToTemplateItem('mts-inv-20k-3p', 1, 'grp-power'),
      productToTemplateItem('sm-bat-dy-lv5', 4, 'grp-power'),
      productToTemplateItem('sm-brk-ats-3p-100', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-pv-a25', 4, 'grp-protection'),
      productToTemplateItem('sm-brk-spd-3p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-tmr-3p-a360', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-box-26', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-box-3020', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-bus-204', 1, 'grp-protection'),
      productToTemplateItem('sm-cbl-6mm', 200, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-25mm', 30, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-50mm', 14, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-gnd10', 45, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-endclmp', 12, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-midclmp', 58, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-hilti', 100, 'grp-cables-mnt'),
      productToTemplateItem('sm-acc-mc4-50', 24, 'grp-cables-mnt'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bundle-comm-25kw-hv',
    name: 'باقة تجارية جهد عالٍ 25kW (3-Phase HV) + تخزين 25kWh',
    description: '40 لوح Jinko 635W N-Type مع عاكس Deye 25kW HV و5 بطاريات BOS-G Pro مع BMS وحماية 125A',
    category: 'commercial',
    defaultProjectName: 'محطة تجارية جهد عالٍ 25kW (3 فاز HV)',
    systemDescription: 'نظام تجاري جهد عالٍ 25kW ثلاثي الطور بقدرة 25.4 kWp وبطاريات BOS-G Pro 25kWh مع BMS وتحويل أوتوماتيكي 125A',
    isBuiltIn: true,
    taxMode: 'exclusive',
    discount: 0,
    extraCharges: { installation: 4800, transport: 600, labor: 0, other: 0 },
    paymentTerms: '40% دفعة توقيع، 40% عند توريد المعدات، 20% عند التشغيل والتسليم.',
    deliveryTerms: 'التوريد والتركيب خلال 10 إلى 14 يوم عمل.',
    warrantyTerms: 'ضمان 12/25 سنة للألواح، 10 سنوات لبطاريات BOS-G Pro، و5 سنوات للانفيرتر.',
    groups: [
      { id: 'grp-panels', title: 'مصفوفة الألواح (25.40 kWp)', order: 0 },
      { id: 'grp-power', title: 'انفيرتر HV وبطاريات BOS-G Pro 25kWh', order: 1 },
      { id: 'grp-protection', title: 'قواطع 3 فاز 125A والحماية', order: 2 },
      { id: 'grp-cables-mnt', title: 'الكوابل ومستلزمات التثبيت', order: 3 },
    ],
    items: [
      productToTemplateItem('sm-pan-jk635', 40, 'grp-panels'),
      productToTemplateItem('mts-inv-25k-hv', 1, 'grp-power'),
      productToTemplateItem('mts-bat-hv-bosgpro', 5, 'grp-power'),
      productToTemplateItem('mts-bat-bms-hv', 1, 'grp-power'),
      productToTemplateItem('sm-brk-ats-3p-125', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-pv-a25', 4, 'grp-protection'),
      productToTemplateItem('sm-brk-spd-3p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-tmr-3p-a360', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-box-26', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-bus-204', 1, 'grp-protection'),
      productToTemplateItem('sm-cbl-6mm', 240, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-25mm', 35, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-gnd10', 50, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-endclmp', 16, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-midclmp', 72, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-hilti', 120, 'grp-cables-mnt'),
      productToTemplateItem('sm-acc-mc4-50', 30, 'grp-cables-mnt'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bundle-solar-30kw-commercial',
    name: 'باقة تجارية كبرى 30kW ثلاثي الطور (3-Phase HV) + تخزين 30kWh',
    description: '48 لوح Jinko 620W مع عاكس Deye 30kW HV و6 بطاريات BOS-G Pro مع BMS وحماية مزدوجة',
    category: 'commercial',
    defaultProjectName: 'محطة تجارية 30kW ثلاثي الطور (HV)',
    systemDescription: 'مصممة للشركات والمزارع بجهد عالٍ 3 فاز بقدرة 29.76 kWp وتخزين 30kWh شامل مخططات الربط والحماية الكاملة',
    isBuiltIn: true,
    taxMode: 'exclusive',
    discount: 0,
    extraCharges: { installation: 5600, transport: 700, labor: 0, other: 0 },
    paymentTerms: '40% دفعة توقيع، 40% عند توريد المعدات، 20% عند التسليم.',
    deliveryTerms: 'خلال 10 إلى 14 يوم عمل شامل مخططات الربط الهندسية.',
    warrantyTerms: '12/25 سنة للألواح و10 سنوات لبطاريات BOS-G Pro و5 سنوات للانفيرتر.',
    groups: [
      { id: 'grp-panels', title: 'مصفوفة الألواح الشمسية (29.76 kWp)', order: 0 },
      { id: 'grp-power', title: 'انفيرتر 3 فاز ونظام البطاريات 30kWh HV', order: 1 },
      { id: 'grp-protection', title: 'لوحات القواطع والحماية ثلاثية الطور', order: 2 },
      { id: 'grp-cables-mnt', title: 'الكوابل وهياكل التثبيت', order: 3 },
    ],
    items: [
      productToTemplateItem('mts-pan-jinko-620', 48, 'grp-panels'),
      productToTemplateItem('mts-inv-30k-hv', 1, 'grp-power'),
      productToTemplateItem('mts-bat-hv-bosgpro', 6, 'grp-power'),
      productToTemplateItem('mts-bat-bms-hv', 1, 'grp-power'),
      productToTemplateItem('sm-brk-ats-3p-125', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-pv-a25', 6, 'grp-protection'),
      productToTemplateItem('sm-brk-spd-3p', 2, 'grp-protection'),
      productToTemplateItem('sm-brk-tmr-3p-a360', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-box-26', 2, 'grp-protection'),
      productToTemplateItem('sm-brk-bus-204', 2, 'grp-protection'),
      productToTemplateItem('sm-cbl-6mm', 300, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-25mm', 45, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-gnd10', 60, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-endclmp', 16, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-midclmp', 88, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-hilti', 140, 'grp-cables-mnt'),
      productToTemplateItem('sm-acc-mc4-50', 36, 'grp-cables-mnt'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },

  // ── 5. الباقات الصناعية والمشاريع الكبرى (Industrial 50kW — 125kW) ───────
  {
    id: 'bundle-ind-50kw-hv',
    name: 'باقة مصانع ومحطات 50kW (3-Phase HV) + تخزين 50kWh',
    description: '80 لوح Jinko 635W مع عاكس Deye 50kW HV و10 بطاريات BOS-G Pro وBMS وحماية صناعية',
    category: 'industrial',
    defaultProjectName: 'محطة طاقة شمسية صناعية 50kW (HV)',
    systemDescription: 'محطة صناعية 50kW ثلاثية الطور بقدرة 50.8 kWp وتخزين مركزي 50kWh جهد عالٍ شاملة لوحات الحماية والتأريض',
    isBuiltIn: true,
    taxMode: 'exclusive',
    discount: 0,
    extraCharges: { installation: 8400, transport: 1000, labor: 0, other: 0 },
    paymentTerms: '40% دفعة توقيع، 40% عند توريد المعدات، 20% عند التشغيل والفحص.',
    deliveryTerms: 'التوريد والتنفيذ خلال 14 إلى 21 يوم عمل.',
    warrantyTerms: 'ضمان 12/25 سنة للألواح و10 سنوات للبطاريات و5 سنوات للانفيرتر الصناعي.',
    groups: [
      { id: 'grp-panels', title: 'مصفوفة الألواح الصناعية (50.80 kWp)', order: 0 },
      { id: 'grp-power', title: 'انفيرتر 50kW HV وبنك البطاريات 50kWh', order: 1 },
      { id: 'grp-protection', title: 'لوحات القواطع والحماية الصناعية', order: 2 },
      { id: 'grp-cables-mnt', title: 'كوابل القدرة ومرابط الهياكل', order: 3 },
    ],
    items: [
      productToTemplateItem('sm-pan-jk635', 80, 'grp-panels'),
      productToTemplateItem('mts-inv-50k-hv', 1, 'grp-power'),
      productToTemplateItem('mts-bat-hv-bosgpro', 10, 'grp-power'),
      productToTemplateItem('mts-bat-bms-hv', 1, 'grp-power'),
      productToTemplateItem('sm-brk-ats-3p-125', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-pv-a25', 8, 'grp-protection'),
      productToTemplateItem('sm-brk-spd-3p', 2, 'grp-protection'),
      productToTemplateItem('sm-brk-tmr-3p-a360', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-box-26', 2, 'grp-protection'),
      productToTemplateItem('sm-brk-box-3020', 2, 'grp-protection'),
      productToTemplateItem('sm-brk-bus-204', 2, 'grp-protection'),
      productToTemplateItem('sm-cbl-6mm', 450, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-25mm', 60, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-gnd10', 80, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-endclmp', 24, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-midclmp', 144, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-hilti', 200, 'grp-cables-mnt'),
      productToTemplateItem('sm-acc-mc4-50', 50, 'grp-cables-mnt'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bundle-ind-80kw-hv',
    name: 'باقة مصانع ومشاريع استثمارية 80kW (3-Phase HV) + تخزين 60kWh',
    description: '135 لوح JA Solar 595W مع عاكس Deye 80kW HV و12 بطارية BOS-G Pro ووحدتي BMS',
    category: 'industrial',
    defaultProjectName: 'محطة طاقة شمسية صناعية 80kW (HV)',
    systemDescription: 'محطة صناعية كبرى بقدرة 80.3 kWp مع عاكس Deye 80kW HV وتخزين 60kWh مع نظامي BMS وحماية مزدوجة',
    isBuiltIn: true,
    taxMode: 'exclusive',
    discount: 0,
    extraCharges: { installation: 12500, transport: 1500, labor: 0, other: 0 },
    paymentTerms: '40% دفعة توقيع، 40% عند توريد المعدات، 20% عند التشغيل والاختبار.',
    deliveryTerms: 'التوريد والتركيب خلال 21 إلى 30 يوم عمل حسب جاهزية الموقع.',
    warrantyTerms: 'ضمان 12/25 سنة للألواح و10 سنوات للبطاريات و5 سنوات للانفيرتر.',
    groups: [
      { id: 'grp-panels', title: 'مصفوفة الألواح (80.33 kWp)', order: 0 },
      { id: 'grp-power', title: 'انفيرتر 80kW HV وتخزين 60kWh', order: 1 },
      { id: 'grp-protection', title: 'لوحات القواطع والحماية المزدوجة', order: 2 },
      { id: 'grp-cables-mnt', title: 'الكوابل ومستلزمات التثبيت', order: 3 },
    ],
    items: [
      productToTemplateItem('mts-pan-jasolar-595', 135, 'grp-panels'),
      productToTemplateItem('mts-inv-80k-hv', 1, 'grp-power'),
      productToTemplateItem('mts-bat-hv-bosgpro', 12, 'grp-power'),
      productToTemplateItem('mts-bat-bms-hv', 2, 'grp-power'),
      productToTemplateItem('sm-brk-ats-3p-125', 2, 'grp-protection'),
      productToTemplateItem('sm-brk-pv-a25', 12, 'grp-protection'),
      productToTemplateItem('sm-brk-spd-3p', 3, 'grp-protection'),
      productToTemplateItem('sm-brk-tmr-3p-a360', 2, 'grp-protection'),
      productToTemplateItem('sm-brk-box-26', 3, 'grp-protection'),
      productToTemplateItem('sm-brk-bus-204', 3, 'grp-protection'),
      productToTemplateItem('sm-cbl-6mm', 700, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-25mm', 80, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-gnd10', 100, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-endclmp', 32, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-midclmp', 240, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-hilti', 300, 'grp-cables-mnt'),
      productToTemplateItem('sm-acc-mc4-50', 80, 'grp-cables-mnt'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bundle-ind-125kw-hv',
    name: 'باقة مصانع عملاقة 125kW (3-Phase HV) + تخزين 100kWh',
    description: '200 لوح Jinko 635W مع عاكس Deye 125kW HV و20 بطارية BOS-G Pro و3 وحدات BMS',
    category: 'industrial',
    defaultProjectName: 'محطة طاقة شمسية مركزية 125kW (HV)',
    systemDescription: 'مشروع صناعي واستثماري بقدرة 127 kWp مع عاكس Deye 125kW HV وتخزين 100kWh شامل لوحات التوزيع والحماية الصناعية',
    isBuiltIn: true,
    taxMode: 'exclusive',
    discount: 0,
    extraCharges: { installation: 18500, transport: 2200, labor: 0, other: 0 },
    paymentTerms: '35% دفعة توقيع، 45% عند التوريد، 20% عند الفحص والتشغيل التجريبي.',
    deliveryTerms: 'التوريد والتركيب خلال 30 يوم عمل وفق جدول هندسي معتمد.',
    warrantyTerms: 'ضمان 12/25 سنة للألواح و10 سنوات للبطاريات و5 سنوات للانفيرتر.',
    groups: [
      { id: 'grp-panels', title: 'مصفوفة الألواح الكبرى (127 kWp)', order: 0 },
      { id: 'grp-power', title: 'انفيرتر 125kW HV وتخزين 100kWh', order: 1 },
      { id: 'grp-protection', title: 'لوحات القواطع والتحويل الصناعية', order: 2 },
      { id: 'grp-cables-mnt', title: 'كوابل القدرة والوصلات', order: 3 },
    ],
    items: [
      productToTemplateItem('sm-pan-jk635', 200, 'grp-panels'),
      productToTemplateItem('mts-inv-125k-hv', 1, 'grp-power'),
      productToTemplateItem('mts-bat-hv-bosgpro', 20, 'grp-power'),
      productToTemplateItem('mts-bat-bms-hv', 3, 'grp-power'),
      productToTemplateItem('sm-brk-ats-3p-125', 2, 'grp-protection'),
      productToTemplateItem('sm-brk-pv-a25', 16, 'grp-protection'),
      productToTemplateItem('sm-brk-spd-3p', 4, 'grp-protection'),
      productToTemplateItem('sm-brk-tmr-3p-a360', 2, 'grp-protection'),
      productToTemplateItem('sm-brk-box-26', 4, 'grp-protection'),
      productToTemplateItem('sm-brk-bus-204', 4, 'grp-protection'),
      productToTemplateItem('sm-cbl-6mm', 1000, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-25mm', 120, 'grp-cables-mnt'),
      productToTemplateItem('sm-cbl-gnd10', 140, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-endclmp', 48, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-midclmp', 360, 'grp-cables-mnt'),
      productToTemplateItem('sm-mnt-hilti', 420, 'grp-cables-mnt'),
      productToTemplateItem('sm-acc-mc4-50', 120, 'grp-cables-mnt'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },

  // ── 6. باقات زراعية، حماية وتوسعة وإضافات (Agricultural & Protection Kits) ─
  {
    id: 'bundle-agri-pump-15kw',
    name: 'باقة زراعية ومضخات آبار 15kW (3 فاز)',
    description: '24 لوح Jinko 635W مع عاكس Deye 15kW 3 فاز وحماية A360 وSPD لمضخات الري والمزارع',
    category: 'agricultural',
    defaultProjectName: 'منظومة زراعية وتشغيل مضخات 15kW (3 فاز)',
    systemDescription: 'نظام ثلاثي الطور بقدرة 15.24 kWp مصمم لتشغيل مضخات المياه والمزارع مع حماية كاملة وتأريض',
    isBuiltIn: true,
    taxMode: 'inclusive',
    discount: 0,
    extraCharges: { installation: 3200, transport: 450, labor: 0, other: 0 },
    paymentTerms: '50% دفعة أولى، 40% عند التوريد، 10% بعد التجربة الفعلية للمضخة.',
    deliveryTerms: 'التوريد والتركيب خلال 5 إلى 8 أيام عمل.',
    warrantyTerms: 'ضمان 12/25 سنة للألواح و5 سنوات للانفيرتر.',
    groups: [
      { id: 'grp-panels', title: 'مصفوفة الألواح (15.24 kWp)', order: 0 },
      { id: 'grp-power', title: 'عاكس 15kW ثلاثي الطور', order: 1 },
      { id: 'grp-bos', title: 'الحماية ثلاثية الطور والكوابل', order: 2 },
    ],
    items: [
      productToTemplateItem('sm-pan-jk635', 24, 'grp-panels'),
      productToTemplateItem('mts-inv-15k-3p', 1, 'grp-power'),
      productToTemplateItem('sm-brk-ats-3p-100', 1, 'grp-bos'),
      productToTemplateItem('sm-brk-pv-a25', 3, 'grp-bos'),
      productToTemplateItem('sm-brk-spd-3p', 1, 'grp-bos'),
      productToTemplateItem('sm-brk-tmr-3p-a360', 1, 'grp-bos'),
      productToTemplateItem('sm-brk-box-26', 1, 'grp-bos'),
      productToTemplateItem('sm-brk-bus-204', 1, 'grp-bos'),
      productToTemplateItem('sm-cbl-6mm', 160, 'grp-bos'),
      productToTemplateItem('sm-cbl-25mm', 25, 'grp-bos'),
      productToTemplateItem('sm-cbl-gnd10', 35, 'grp-bos'),
      productToTemplateItem('sm-mnt-endclmp', 12, 'grp-bos'),
      productToTemplateItem('sm-mnt-midclmp', 42, 'grp-bos'),
      productToTemplateItem('sm-mnt-hilti', 80, 'grp-bos'),
      productToTemplateItem('sm-acc-mc4-50', 20, 'grp-bos'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bundle-protection-3p-ats',
    name: 'باقة لوحة الحماية والتحويل الأوتوماتيكي 3 فاز (125A ATS)',
    description: 'لوحة قواطع 26 خط متكاملة مع ATS 125A وSPD ومنظم A360 وقواطع DC 25A وقضيب تأريض نحاسي',
    category: 'protection',
    defaultProjectName: 'توريد وتركيب لوحة حماية وتحويل 3 فاز 125A',
    systemDescription: 'طقم لوحة حماية وتحويل أوتوماتيكي 3 فاز بقدرة 125A شامل SPD وتأريض ونعال كبس نحاسية',
    isBuiltIn: true,
    taxMode: 'inclusive',
    discount: 0,
    extraCharges: { installation: 450, transport: 0, labor: 0, other: 0 },
    paymentTerms: 'دفع كامل عند التوريد والتركيب.',
    deliveryTerms: 'خلال 1 إلى 2 يوم عمل.',
    warrantyTerms: 'ضمان سنتين على قواطع ATS وSPD وسنة على منظم الجهد.',
    groups: [
      { id: 'grp-protection', title: 'مكونات لوحة التحويل والحماية', order: 0 },
      { id: 'grp-cables', title: 'الكوابل ومستلزمات الربط والتشطيب', order: 1 },
    ],
    items: [
      productToTemplateItem('sm-brk-ats-3p-125', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-spd-3p', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-tmr-3p-a360', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-pv-a25', 4, 'grp-protection'),
      productToTemplateItem('sm-brk-box-26', 1, 'grp-protection'),
      productToTemplateItem('sm-brk-bus-204', 1, 'grp-protection'),
      productToTemplateItem('sm-cbl-25mm', 15, 'grp-cables'),
      productToTemplateItem('sm-cbl-gnd10', 20, 'grp-cables'),
      productToTemplateItem('sm-acc-lug25', 12, 'grp-cables'),
      productToTemplateItem('sm-acc-lug10', 6, 'grp-cables'),
      productToTemplateItem('sm-acc-trunk', 4, 'grp-cables'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bundle-storage-upgrade-16kwh',
    name: 'باقة توسعة التخزين الليلي 16kWh (LVTOPSUN + كوابل 50mm²)',
    description: 'ترقية الأنظمة الهجينة الحالية بإضافة خزانة تخزين 16kWh كاملة مع كوابل 50mm² ومرابط الأقطاب',
    category: 'protection',
    defaultProjectName: 'ترقية وتوسعة سعة التخزين بقدرة 16kWh',
    systemDescription: 'إضافة خزانة بطاريات LVTOPSUN 16kWh للأنظمة الهجينة القائمة مع كوابل 50mm² ومرابط القطبين والنعال',
    isBuiltIn: true,
    taxMode: 'inclusive',
    discount: 0,
    extraCharges: { installation: 350, transport: 100, labor: 0, other: 0 },
    paymentTerms: '50% عند الطلب، 50% عند الربط والبرمجة.',
    deliveryTerms: 'خلال 2 إلى 3 أيام عمل.',
    warrantyTerms: 'ضمان 5 سنوات على خزانة التخزين والبطاريات.',
    groups: [
      { id: 'grp-storage', title: 'وحدة التخزين الإضافية', order: 0 },
      { id: 'grp-cables', title: 'كوابل البطاريات والمرابط', order: 1 },
    ],
    items: [
      productToTemplateItem('mts-bat-cab-lvtopsun', 1, 'grp-storage'),
      productToTemplateItem('sm-cbl-50mm', 8, 'grp-cables'),
      productToTemplateItem('sm-cbl-car', 1, 'grp-cables'),
      productToTemplateItem('sm-acc-klm-red', 1, 'grp-cables'),
      productToTemplateItem('sm-acc-klm-blu', 1, 'grp-cables'),
      productToTemplateItem('sm-acc-lug25', 6, 'grp-cables'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'bundle-solar-addons-water-light',
    name: 'باقة تسخين المياه والإنارة الخارجية بالطاقة الشمسية',
    description: 'تشمل عنصري تسخين مياه شمسيين + 8 كشافات LED شمسية (قياسي وعالي السطوع) مع التمديدات',
    category: 'protection',
    defaultProjectName: 'باقة سخان مياه شمسي وإنارة خارجية LED',
    systemDescription: 'حزمة إضافية للمنازل والمزارع لتسخين المياه بالطاقة الشمسية وإنارة المساحات الخارجية بكشافات LED شمسية',
    isBuiltIn: true,
    taxMode: 'inclusive',
    discount: 0,
    extraCharges: { installation: 400, transport: 100, labor: 0, other: 0 },
    paymentTerms: 'دفع عند التوريد والتركيب.',
    deliveryTerms: 'خلال 2 إلى 3 أيام عمل.',
    warrantyTerms: 'ضمان سنة على السخانات والكشافات.',
    groups: [
      { id: 'grp-addons', title: 'السخانات والكشافات الشمسية', order: 0 },
      { id: 'grp-cables', title: 'الحماية والعزل والتمديدات', order: 1 },
    ],
    items: [
      productToTemplateItem('sm-acc-htr', 2, 'grp-addons'),
      productToTemplateItem('sm-acc-fld170', 4, 'grp-addons'),
      productToTemplateItem('sm-acc-fld130', 4, 'grp-addons'),
      productToTemplateItem('sm-brk-box-6', 1, 'grp-cables'),
      productToTemplateItem('sm-cbl-6mm', 30, 'grp-cables'),
      productToTemplateItem('sm-acc-tie40', 2, 'grp-cables'),
      productToTemplateItem('sm-acc-bittape', 2, 'grp-cables'),
    ],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
];

export function loadQuotationTemplates(): QuotationTemplateBundle[] {
  const custom: QuotationTemplateBundle[] = [];
  if (canUseStorage()) {
    try {
      const raw = window.localStorage.getItem(QUOTATION_TEMPLATES_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (item && typeof item.id === 'string' && typeof item.name === 'string') {
            custom.push(item as QuotationTemplateBundle);
          }
        }
      }
    } catch {
      // ignore invalid storage payload
    }
  }
  return [...custom, ...BUILTIN_QUOTATION_BUNDLES];
}

export function saveQuotationTemplate(
  template: QuotationTemplateBundle
): QuotationTemplateBundle[] {
  const clean: QuotationTemplateBundle = {
    ...template,
    isBuiltIn: false,
    groups: (template.groups || []).map((g) => ({ ...g })),
    items: (template.items || []).map((it) => ({ ...it })),
    updatedAt: new Date().toISOString(),
  };
  const existingCustom = loadQuotationTemplates().filter((t) => !t.isBuiltIn && t.id !== clean.id);
  const nextCustom = [clean, ...existingCustom].slice(0, 40);
  if (canUseStorage()) {
    try {
      window.localStorage.setItem(QUOTATION_TEMPLATES_STORAGE_KEY, JSON.stringify(nextCustom));
    } catch {
      // ignore storage quota errors
    }
  }
  return [...nextCustom, ...BUILTIN_QUOTATION_BUNDLES];
}

export function deleteQuotationTemplate(id: string): QuotationTemplateBundle[] {
  const nextCustom = loadQuotationTemplates().filter((t) => !t.isBuiltIn && t.id !== id);
  if (canUseStorage()) {
    try {
      window.localStorage.setItem(QUOTATION_TEMPLATES_STORAGE_KEY, JSON.stringify(nextCustom));
    } catch {
      // ignore storage quota errors
    }
  }
  return [...nextCustom, ...BUILTIN_QUOTATION_BUNDLES];
}

export function instantiateQuotationBundle(
  bundle: QuotationTemplateBundle,
  liveProducts?: Product[],
  reservedByProductId?: Record<string, number>
): {
  groups: QuotationProductGroup[];
  items: QuotationItem[];
  extraCharges?: QuotationExtraCharges;
  taxMode?: 'exclusive' | 'inclusive' | 'none';
  discount?: number;
  paymentTerms?: string;
  deliveryTerms?: string;
  warrantyTerms?: string;
  notes?: string;
  defaultProjectName?: string;
  systemDescription?: string;
} {
  const stamp = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const idMap = new Map<string, string>();
  const groups: QuotationProductGroup[] = (bundle.groups || []).map((g, idx) => {
    const newId = `qgrp-${stamp}-${idx}`;
    idMap.set(g.id, newId);
    return {
      ...g,
      id: newId,
      order: idx,
    };
  });

  const liveById = new Map<string, Product>();
  const liveBySku = new Map<string, Product>();
  for (const prod of liveProducts || []) {
    liveById.set(prod.id, prod);
    if (prod.sku) liveBySku.set(prod.sku.trim().toUpperCase(), prod);
  }

  const items: QuotationItem[] = (bundle.items || []).map((it) => {
    const matchedLive =
      !it.isCustom && liveProducts && liveProducts.length > 0
        ? liveById.get(it.productId) ||
          (it.sku ? liveBySku.get(it.sku.trim().toUpperCase()) : undefined)
        : undefined;

    const mappedGroupId = it.groupId ? idMap.get(it.groupId) || it.groupId : undefined;
    if (!matchedLive) {
      return {
        ...it,
        groupId: mappedGroupId,
      };
    }

    const liveCost = Number(matchedLive.costPrice || matchedLive.supplierPrice || 0);
    const liveSell = Number(matchedLive.sellingPrice || 0);
    const hasCustomPriceOverride =
      !bundle.isBuiltIn &&
      Number(it.sellingPriceSnapshot) > 0 &&
      Number(it.price) !== Number(it.sellingPriceSnapshot);

    const reservedQty = reservedByProductId ? Number(reservedByProductId[matchedLive.id] || 0) : 0;
    const availQty = Math.max(0, Number(matchedLive.stockQty || 0) - reservedQty);
    const itemStatus: QuotationItem['status'] =
      availQty <= 0 ? 'out_of_stock' : availQty < Number(it.qty || 1) ? 'low_stock' : 'selected';

    return {
      ...it,
      productId: matchedLive.id,
      sku: matchedLive.sku || it.sku,
      name: matchedLive.brand ? `${matchedLive.brand} - ${matchedLive.name}` : matchedLive.name,
      description:
        matchedLive.specs || (matchedLive.model ? `موديل ${matchedLive.model}` : it.description),
      specs: matchedLive.specs || it.specs,
      unit: matchedLive.unit || it.unit || 'قطعة',
      warranty: matchedLive.warranty || it.warranty,
      price: hasCustomPriceOverride ? it.price : liveSell,
      costPriceSnapshot: liveCost,
      sellingPriceSnapshot: liveSell,
      status: itemStatus,
      category: matchedLive.category,
      brand: matchedLive.brand,
      model: matchedLive.model,
      groupId: mappedGroupId,
    };
  });

  return {
    groups,
    items,
    extraCharges: bundle.extraCharges ? { ...bundle.extraCharges } : undefined,
    taxMode: bundle.taxMode,
    discount: bundle.discount,
    paymentTerms: bundle.paymentTerms,
    deliveryTerms: bundle.deliveryTerms,
    warrantyTerms: bundle.warrantyTerms,
    notes: bundle.notes,
    defaultProjectName: bundle.defaultProjectName,
    systemDescription: bundle.systemDescription,
  };
}

