import {
  ComparisonBatteryEntry,
  ComparisonExtraItem,
  ComparisonInverterEntry,
  ComparisonPanelEntry,
  ContractCurrencyCode,
  PricingMethod,
  PricingRuleSource,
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
import {
  computeMarginPercent,
  computeMarkupPercent,
  computeSellingPriceFromCost,
  computeSevenStagePricing,
} from './pricingEngine';

export function roundMoney(value: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100) / 100;
}

export type NormalizedQuotationStatus =
  | 'draft'
  | 'pending'
  | 'awaiting_approval'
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
  if (norm === 'awaiting_approval' || q.approvalStatus === 'pending_approval') {
    return {
      allowed: false,
      reason: 'هذا العرض بانتظار موافقة الإدارة على استثناء التسعير أو الحد الأدنى للسعر قبل إمكانية اعتماده أو تحويله لعقد.',
    };
  }
  if (q.pricingCompliance?.requiresApproval && q.approvalStatus !== 'approved') {
    return {
      allowed: false,
      reason: 'يوجد تجاوز في شروط التسعير أو الحد الأدنى للربح ويتطلب موافقة الإدارة قبل التحويل لعقد.',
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
  awaiting_approval: {
    key: 'awaiting_approval',
    label: 'بانتظار اعتماد الإدارة',
    shortLabel: 'بانتظار الاعتماد',
    dotColorClass: 'bg-amber-600',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    columnHeaderClass: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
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
  'awaiting_approval',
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
  draft: ['pending', 'awaiting_approval', 'sent', 'cancelled'],
  pending: ['awaiting_approval', 'sent', 'negotiation', 'accepted', 'rejected', 'expired', 'cancelled'],
  awaiting_approval: ['pending', 'accepted', 'rejected', 'cancelled'],
  sent: ['pending', 'awaiting_approval', 'negotiation', 'accepted', 'rejected', 'expired', 'cancelled'],
  negotiation: ['pending', 'awaiting_approval', 'accepted', 'rejected', 'expired', 'cancelled'],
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

export function parsePanelWattageFromProduct(prod?: Product | null, fallback = 620): number {
  if (!prod) return fallback;
  const txt = `${prod.model || ''} ${prod.name || ''} ${prod.specs || ''}`;
  const match = txt.match(/(\d{3,4})\s*(?:w|wp|واط)/i) || txt.match(/(?:^|\s)([3-9]\d{2})(?:\s|$)/);
  const parsed = match ? Number(match[1]) : 0;
  return parsed >= 100 && parsed <= 1500 ? parsed : fallback;
}

export function parseInverterKwFromProduct(prod?: Product | null, fallback = 10): number {
  if (!prod) return fallback;
  const txt = `${prod.model || ''} ${prod.name || ''} ${prod.specs || ''}`;
  const match =
    txt.match(/(\d+(?:\.\d+)?)\s*(?:kw|كيلو)/i) ||
    txt.match(/sun-(\d+(?:\.\d+)?)k/i) ||
    txt.match(/\b(\d+(?:\.\d+)?)k-/i);
  const parsed = match ? Number(match[1]) : 0;
  return parsed > 0 ? parsed : fallback;
}

export function parseInverterPhaseFromProduct(prod?: Product | null): '1-Phase' | '3-Phase' {
  if (!prod) return '1-Phase';
  const txt = `${prod.model || ''} ${prod.name || ''} ${prod.specs || ''}`.toLowerCase();
  if (/3\s*فاز|3-phase|\b3p\b|lp3|hp3|ثلاثي\s*الطور/.test(txt)) return '3-Phase';
  const kw = parseInverterKwFromProduct(prod, 0);
  if (kw >= 20) return '3-Phase';
  return '1-Phase';
}

export function parseBatteryCapacityFromProduct(prod?: Product | null, fallback = 5): number {
  if (!prod) return fallback;
  const txt = `${prod.model || ''} ${prod.name || ''} ${prod.specs || ''}`.toLowerCase();
  const match = txt.match(/(\d+(?:\.\d+)?)\s*kwh/i);
  if (match) {
    const val = Number(match[1]);
    if (val > 0) return val;
  }
  if (/cabinet|خزانة|lvts-512314|16kwh/i.test(txt)) return 16;
  if (/xpers.*10|10k\b/i.test(txt)) return 10;
  return fallback;
}

export function parseBatteryVoltageTypeFromProduct(
  prod?: Product | null
): 'High Voltage' | 'Low Voltage' | 'Storage Cabinet' {
  if (!prod) return 'Low Voltage';
  const txt = `${prod.model || ''} ${prod.name || ''} ${prod.specs || ''}`.toLowerCase();
  if (/cabinet|خزانة|lvts-512314/.test(txt)) return 'Storage Cabinet';
  if (/high\s*voltage|\bhv\b|bos-g|bosg/.test(txt)) return 'High Voltage';
  return 'Low Voltage';
}

export function resolveProductByIdOrName(
  products: Product[],
  productId?: string,
  modelOrName?: string
): Product | undefined {
  const pool = products && products.length > 0 ? products : initialProducts;
  if (productId) {
    const byId = pool.find((p) => p.id === productId);
    if (byId) return byId;
    const fallbackCatalog = initialProducts.find((p) => p.id === productId);
    if (fallbackCatalog) return fallbackCatalog;
  }
  if (modelOrName && modelOrName.trim()) {
    const needle = modelOrName.trim().toLowerCase();
    const byMatch = pool.find((p) => {
      const hay = `${p.brand || ''} ${p.model || ''} ${p.name || ''}`.toLowerCase();
      return hay.includes(needle) || (p.model && needle.includes(p.model.toLowerCase()));
    });
    if (byMatch) return byMatch;
  }
  return undefined;
}

export function resolveLiveProductSellingPrice(
  products: Product[],
  productId: string | undefined,
  fallbackPrice = 0
): number {
  const prod = resolveProductByIdOrName(products, productId);
  if (!prod) return Math.max(0, Number(fallbackPrice) || 0);
  const price = Number(prod.sellingPrice || prod.costPrice || prod.supplierPrice || 0);
  return price > 0 ? price : Math.max(0, Number(fallbackPrice) || 0);
}

export interface PresetBatteryLine {
  productId?: string;
  brand?: string;
  model: string;
  type: 'High Voltage' | 'Low Voltage' | 'Storage Cabinet';
  quantity: number;
  capacityPerBatteryKwh: number;
  unitPriceIls: number;
}

export interface ReadyCapacityPreset {
  kw: number;
  label: string;
  panelProductId?: string;
  panelBrand?: string;
  panels: number;
  panelW: number;
  panelPrice: number;
  inverterProductId?: string;
  inverterBrand?: string;
  inverter: string;
  inverterQty?: number;
  inverterPrice: number;
  phase: '1-Phase' | '3-Phase';
  batteryProductId?: string;
  batteryBrand?: string;
  batteryType: 'High Voltage' | 'Low Voltage' | 'None';
  batteryModel: string;
  batteries: number;
  batteryCapacityKwh?: number;
  batteryPrice: number;
  batteryEntries?: PresetBatteryLine[];
  bms: number;
  cabinet: number;
  steel: number;
  breakers: number;
  cables?: number;
  installation?: number;
  profit: number;
  total: number;
}

export const READY_CAPACITY_PRESETS: ReadyCapacityPreset[] = [
  {
    kw: 6,
    label: 'نظام 6kW',
    panelProductId: 'mts-pan-jinko-620',
    panelBrand: 'Jinko',
    panels: 10,
    panelW: 620,
    panelPrice: 385,
    inverterProductId: 'mts-inv-5k',
    inverterBrand: 'Deye',
    inverter: 'SUN-5K-OG01LP1-EU-AM2 (5kW / 1 فاز)',
    inverterQty: 1,
    inverterPrice: 1265,
    phase: '1-Phase',
    batteryProductId: 'mts-bat-lv-sef5plus',
    batteryBrand: 'Deye',
    batteryType: 'Low Voltage',
    batteryModel: 'SE-F5 PLUS (5kWh)',
    batteries: 1,
    batteryCapacityKwh: 5,
    batteryPrice: 3480,
    batteryEntries: [
      {
        productId: 'mts-bat-lv-sef5plus',
        brand: 'Deye',
        model: 'SE-F5 PLUS',
        type: 'Low Voltage',
        quantity: 1,
        capacityPerBatteryKwh: 5,
        unitPriceIls: 3480,
      },
    ],
    bms: 0,
    cabinet: 0,
    steel: 1600,
    breakers: 1005,
    cables: 0,
    installation: 0,
    profit: 2000,
    total: 13200,
  },
  {
    kw: 8,
    label: 'نظام 8kW',
    panelProductId: 'mts-pan-jinko-620',
    panelBrand: 'Jinko',
    panels: 13,
    panelW: 620,
    panelPrice: 385,
    inverterProductId: 'mts-inv-8k',
    inverterBrand: 'Deye',
    inverter: 'SUN-8KSG05LP1-EU-SM2 (8kW / 1 فاز)',
    inverterQty: 1,
    inverterPrice: 4140,
    phase: '1-Phase',
    batteryProductId: 'mts-bat-lv-sef5plus',
    batteryBrand: 'Deye',
    batteryType: 'Low Voltage',
    batteryModel: 'SE-F5 PLUS + SE-F5 Pack (2×5kWh)',
    batteries: 2,
    batteryCapacityKwh: 5,
    batteryPrice: 3120,
    batteryEntries: [
      {
        productId: 'mts-bat-lv-sef5plus',
        brand: 'Deye',
        model: 'SE-F5 PLUS',
        type: 'Low Voltage',
        quantity: 1,
        capacityPerBatteryKwh: 5,
        unitPriceIls: 3480,
      },
      {
        productId: 'mts-bat-pack-sef5',
        brand: 'Deye',
        model: 'SE-F5 Pack',
        type: 'Low Voltage',
        quantity: 1,
        capacityPerBatteryKwh: 5,
        unitPriceIls: 2760,
      },
    ],
    bms: 0,
    cabinet: 0,
    steel: 2100,
    breakers: 1215,
    cables: 0,
    installation: 0,
    profit: 2800,
    total: 21500,
  },
  {
    kw: 10,
    label: 'نظام 10kW',
    panelProductId: 'mts-pan-jinko-620',
    panelBrand: 'Jinko',
    panels: 16,
    panelW: 620,
    panelPrice: 385,
    inverterProductId: 'mts-inv-10k',
    inverterBrand: 'Deye',
    inverter: 'SUN-10KSG02LP1-EU-AM3 (10kW / 1 فاز)',
    inverterQty: 1,
    inverterPrice: 6900,
    phase: '1-Phase',
    batteryProductId: 'mts-bat-cab-lvtopsun',
    batteryBrand: 'LVTOPSUN',
    batteryType: 'Low Voltage',
    batteryModel: 'LVTS-512314-G4 (16kWh)',
    batteries: 1,
    batteryCapacityKwh: 16,
    batteryPrice: 7200,
    batteryEntries: [
      {
        productId: 'mts-bat-cab-lvtopsun',
        brand: 'LVTOPSUN',
        model: 'LVTS-512314-G4',
        type: 'Storage Cabinet',
        quantity: 1,
        capacityPerBatteryKwh: 16,
        unitPriceIls: 7200,
      },
    ],
    bms: 0,
    cabinet: 0,
    steel: 2500,
    breakers: 1440,
    cables: 0,
    installation: 0,
    profit: 2800,
    total: 27000,
  },
  {
    kw: 16,
    label: 'نظام 16kW',
    panelProductId: 'mts-pan-jinko-620',
    panelBrand: 'Jinko',
    panels: 26,
    panelW: 620,
    panelPrice: 385,
    inverterProductId: 'mts-inv-16k-1p',
    inverterBrand: 'Deye',
    inverter: 'SUN-16K-SG01LP1-EU (16kW / 1 فاز)',
    inverterQty: 1,
    inverterPrice: 9200,
    phase: '1-Phase',
    batteryProductId: 'mts-bat-cab-lvtopsun',
    batteryBrand: 'LVTOPSUN + Deye',
    batteryType: 'Low Voltage',
    batteryModel: 'LVTS-512314-G4 (16kWh) + SE-F5 Pack (5kWh)',
    batteries: 2,
    batteryCapacityKwh: 10.5,
    batteryPrice: 4980,
    batteryEntries: [
      {
        productId: 'mts-bat-cab-lvtopsun',
        brand: 'LVTOPSUN',
        model: 'LVTS-512314-G4',
        type: 'Storage Cabinet',
        quantity: 1,
        capacityPerBatteryKwh: 16,
        unitPriceIls: 7200,
      },
      {
        productId: 'mts-bat-pack-sef5',
        brand: 'Deye',
        model: 'SE-F5 Pack',
        type: 'Low Voltage',
        quantity: 1,
        capacityPerBatteryKwh: 5,
        unitPriceIls: 2760,
      },
    ],
    bms: 0,
    cabinet: 0,
    steel: 3200,
    breakers: 1630,
    cables: 0,
    installation: 0,
    profit: 3500,
    total: 37500,
  },
  {
    kw: 20,
    label: 'نظام 20kW',
    panelProductId: 'mts-pan-jinko-620',
    panelBrand: 'Jinko',
    panels: 32,
    panelW: 620,
    panelPrice: 385,
    inverterProductId: 'mts-inv-20k-3p',
    inverterBrand: 'Deye',
    inverter: 'SUN-20K-SG05LP3-EU-SM2 (20kW / 3 فاز)',
    inverterQty: 1,
    inverterPrice: 10350,
    phase: '3-Phase',
    batteryProductId: 'mts-bat-pack-sef5',
    batteryBrand: 'Deye',
    batteryType: 'Low Voltage',
    batteryModel: 'SE-F5 PLUS + 3× SE-F5 Pack (4×5kWh)',
    batteries: 4,
    batteryCapacityKwh: 5,
    batteryPrice: 2940,
    batteryEntries: [
      {
        productId: 'mts-bat-lv-sef5plus',
        brand: 'Deye',
        model: 'SE-F5 PLUS',
        type: 'Low Voltage',
        quantity: 1,
        capacityPerBatteryKwh: 5,
        unitPriceIls: 3480,
      },
      {
        productId: 'mts-bat-pack-sef5',
        brand: 'Deye',
        model: 'SE-F5 Pack',
        type: 'Low Voltage',
        quantity: 3,
        capacityPerBatteryKwh: 5,
        unitPriceIls: 2760,
      },
    ],
    bms: 0,
    cabinet: 0,
    steel: 4000,
    breakers: 2070,
    cables: 0,
    installation: 0,
    profit: 4500,
    total: 45000,
  },
  {
    kw: 25,
    label: 'نظام 25kW',
    panelProductId: 'mts-pan-jinko-620',
    panelBrand: 'Jinko',
    panels: 40,
    panelW: 620,
    panelPrice: 385,
    inverterProductId: 'mts-inv-25k-hv',
    inverterBrand: 'Deye',
    inverter: 'SUN-25K-SG01HP3-EU-AM2 HV (3 فاز)',
    inverterQty: 1,
    inverterPrice: 9200,
    phase: '3-Phase',
    batteryProductId: 'mts-bat-hv-bosgpro',
    batteryBrand: 'Deye',
    batteryType: 'High Voltage',
    batteryModel: 'BOS-G Pro (5kWh)',
    batteries: 5,
    batteryCapacityKwh: 5,
    batteryPrice: 3360,
    batteryEntries: [
      {
        productId: 'mts-bat-hv-bosgpro',
        brand: 'Deye',
        model: 'BOS-G Pro',
        type: 'High Voltage',
        quantity: 5,
        capacityPerBatteryKwh: 5,
        unitPriceIls: 3360,
      },
    ],
    bms: 1,
    cabinet: 0,
    steel: 4800,
    breakers: 2440,
    cables: 0,
    installation: 0,
    profit: 5500,
    total: 57500,
  },
  {
    kw: 30,
    label: 'نظام 30kW',
    panelProductId: 'mts-pan-jinko-620',
    panelBrand: 'Jinko',
    panels: 48,
    panelW: 620,
    panelPrice: 385,
    inverterProductId: 'mts-inv-30k-hv',
    inverterBrand: 'Deye',
    inverter: 'SUN-30K-SG02HP3-EU-AM3 HV (3 فاز)',
    inverterQty: 1,
    inverterPrice: 12650,
    phase: '3-Phase',
    batteryProductId: 'mts-bat-hv-bosgpro',
    batteryBrand: 'Deye',
    batteryType: 'High Voltage',
    batteryModel: 'BOS-G Pro (5kWh)',
    batteries: 6,
    batteryCapacityKwh: 5,
    batteryPrice: 3360,
    batteryEntries: [
      {
        productId: 'mts-bat-hv-bosgpro',
        brand: 'Deye',
        model: 'BOS-G Pro',
        type: 'High Voltage',
        quantity: 6,
        capacityPerBatteryKwh: 5,
        unitPriceIls: 3360,
      },
    ],
    bms: 1,
    cabinet: 0,
    steel: 5600,
    breakers: 2750,
    cables: 0,
    installation: 0,
    profit: 6500,
    total: 69500,
  },
  {
    kw: 40,
    label: 'نظام 40kW',
    panelProductId: 'mts-pan-jinko-620',
    panelBrand: 'Jinko',
    panels: 65,
    panelW: 620,
    panelPrice: 385,
    inverterProductId: 'mts-inv-50k-hv',
    inverterBrand: 'Deye',
    inverter: 'SUN-50KSG01HP3-EU-BM4 HV (3 فاز)',
    inverterQty: 1,
    inverterPrice: 17250,
    phase: '3-Phase',
    batteryProductId: 'mts-bat-hv-bosgpro',
    batteryBrand: 'Deye',
    batteryType: 'High Voltage',
    batteryModel: 'BOS-G Pro (5kWh)',
    batteries: 8,
    batteryCapacityKwh: 5,
    batteryPrice: 3360,
    batteryEntries: [
      {
        productId: 'mts-bat-hv-bosgpro',
        brand: 'Deye',
        model: 'BOS-G Pro',
        type: 'High Voltage',
        quantity: 8,
        capacityPerBatteryKwh: 5,
        unitPriceIls: 3360,
      },
    ],
    bms: 1,
    cabinet: 0,
    steel: 7000,
    breakers: 3485,
    cables: 0,
    installation: 0,
    profit: 7500,
    total: 90500,
  },
  {
    kw: 50,
    label: 'نظام 50kW',
    panelProductId: 'mts-pan-jinko-620',
    panelBrand: 'Jinko',
    panels: 80,
    panelW: 620,
    panelPrice: 385,
    inverterProductId: 'mts-inv-50k-hv',
    inverterBrand: 'Deye',
    inverter: 'SUN-50KSG01HP3-EU-BM4 HV (3 فاز)',
    inverterQty: 1,
    inverterPrice: 17250,
    phase: '3-Phase',
    batteryProductId: 'mts-bat-hv-bosgpro',
    batteryBrand: 'Deye',
    batteryType: 'High Voltage',
    batteryModel: 'BOS-G Pro (5kWh)',
    batteries: 10,
    batteryCapacityKwh: 5,
    batteryPrice: 3360,
    batteryEntries: [
      {
        productId: 'mts-bat-hv-bosgpro',
        brand: 'Deye',
        model: 'BOS-G Pro',
        type: 'High Voltage',
        quantity: 10,
        capacityPerBatteryKwh: 5,
        unitPriceIls: 3360,
      },
    ],
    bms: 1,
    cabinet: 0,
    steel: 8400,
    breakers: 4090,
    cables: 0,
    installation: 0,
    profit: 9500,
    total: 107000,
  },
  {
    kw: 60,
    label: 'نظام 60kW',
    panelProductId: 'mts-pan-jinko-620',
    panelBrand: 'Jinko',
    panels: 96,
    panelW: 620,
    panelPrice: 385,
    inverterProductId: 'mts-inv-30k-hv',
    inverterBrand: 'Deye',
    inverter: '2× SUN-30K-SG02HP3-EU-AM3 HV (3 فاز)',
    inverterQty: 2,
    inverterPrice: 12650,
    phase: '3-Phase',
    batteryProductId: 'mts-bat-hv-bosgpro',
    batteryBrand: 'Deye',
    batteryType: 'High Voltage',
    batteryModel: 'BOS-G Pro (5kWh)',
    batteries: 12,
    batteryCapacityKwh: 5,
    batteryPrice: 3360,
    batteryEntries: [
      {
        productId: 'mts-bat-hv-bosgpro',
        brand: 'Deye',
        model: 'BOS-G Pro',
        type: 'High Voltage',
        quantity: 12,
        capacityPerBatteryKwh: 5,
        unitPriceIls: 3360,
      },
    ],
    bms: 2,
    cabinet: 0,
    steel: 9800,
    breakers: 4900,
    cables: 0,
    installation: 0,
    profit: 11000,
    total: 135000,
  },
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
      const bm = normalizeOfferBatteries(o);
      const stor = bm.totalKwh > 0 ? bm.qtyCapTextAr : 'بدون تخزين';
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
      Math.max(0, Number(pr?.cablesCost) || 0) +
      Math.max(0, Number(pr?.installationAndLaborCost) || 0) +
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
  const cablesCost = Math.max(0, Number(pricing.cablesCost) || 0);
  const installationAndLaborCost = Math.max(0, Number(pricing.installationAndLaborCost) || 0);
  const extraCosts = Math.max(0, Number(pricing.extraCosts) || 0);
  const profit = Math.max(0, Number(pricing.profit) || 0);
  const totalPrice =
    materials +
    steelAndInstallation +
    breakersAndAccessories +
    cablesCost +
    installationAndLaborCost +
    extraCosts +
    profit;
  return {
    materials,
    steelAndInstallation,
    breakersAndAccessories,
    ...(cablesCost > 0 ? { cablesCost } : {}),
    ...(installationAndLaborCost > 0 ? { installationAndLaborCost } : {}),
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
  cablesCost?: number;
  installationCost?: number;
  extraCost?: number;
}): number {
  const materialsCost = calculateMaterialCost(params.items, params.products);
  const steel = Math.max(0, Number(params.steelCost) || 0);
  const protection = Math.max(0, Number(params.protectionCost) || 0);
  const cables = Math.max(0, Number(params.cablesCost) || 0);
  const installation = Math.max(0, Number(params.installationCost) || 0);
  const extra = Math.max(0, Number(params.extraCost) || 0);
  return Math.round(materialsCost + steel + protection + cables + installation + extra);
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

// =========================================================================
// UNIFIED BATTERY BREAKDOWN & DYNAMIC COMPARISON ENGINE
// =========================================================================

export interface NormalizedOfferBatterySummary {
  entries: ComparisonBatteryEntry[];
  totalUnits: number;
  totalKwh: number;
  primaryBrand: string;
  primaryModel: string;
  primaryUnitKwh: number;
  isMultiModel: boolean;
  summaryTextAr: string;
  summaryTextEn: string;
  qtyCapTextAr: string;
  qtyCapTextEn: string;
}

export function normalizeOfferBatteries(
  offer: Partial<
    Pick<
      QuotationComparisonOffer,
      | 'systemType'
      | 'batteryType'
      | 'batteryProductId'
      | 'batteryBrand'
      | 'batteryModel'
      | 'batteryQuantity'
      | 'batteryCapacityKwh'
      | 'batteryUnitPriceIls'
      | 'batteries'
      | 'batteryKwh'
      | 'batterySummary'
      | 'cabinetCount'
      | 'cabinetUnitPriceIls'
    >
  >
): NormalizedOfferBatterySummary {
  const isNoStorage = offer.batteryType === 'None' && !offer.batteries?.length && !(Number(offer.batteryKwh) > 0) && !(Number(offer.batteryQuantity) > 0);
  let entries: ComparisonBatteryEntry[] = [];

  if (!isNoStorage) {
    if (Array.isArray(offer.batteries) && offer.batteries.length > 0) {
      entries = offer.batteries
        .map((b, i) => ({
          id: b.id || `bat-${i + 1}`,
          productId: b.productId,
          brand: b.brand || 'Deye',
          model: b.model || 'بطارية ليثيوم',
          type: b.type || (offer.batteryType === 'High Voltage' ? 'High Voltage' : 'Low Voltage'),
          quantity: Math.max(0, Number(b.quantity) || 0),
          capacityPerBatteryKwh: Math.max(0, Number(b.capacityPerBatteryKwh) || 0),
          unitPriceIls: Math.max(0, Number(b.unitPriceIls) || 0),
        }))
        .filter((b) => b.quantity > 0);
    } else if ((Number(offer.batteryQuantity) || 0) > 0 && (Number(offer.batteryCapacityKwh) || 0) > 0) {
      entries = [
        {
          id: 'bat-1',
          productId: offer.batteryProductId,
          brand: offer.batteryBrand || (/lvtopsun/i.test(offer.batteryModel || offer.batterySummary || '') ? 'LVTOPSUN' : 'Deye'),
          model: offer.batteryModel || offer.batterySummary || 'بطارية تخزين ليثيوم',
          type: offer.batteryType === 'High Voltage' ? 'High Voltage' : 'Low Voltage',
          quantity: Math.max(0, Number(offer.batteryQuantity) || 0),
          capacityPerBatteryKwh: Math.max(0, Number(offer.batteryCapacityKwh) || 5),
          unitPriceIls: Math.max(0, Number(offer.batteryUnitPriceIls) || 0),
        },
      ];
    } else if ((Number(offer.cabinetCount) || 0) > 0 && !(Number(offer.batteryQuantity) > 0)) {
      const cabQty = Math.max(1, Number(offer.cabinetCount) || 1);
      entries = [
        {
          id: 'bat-cab-1',
          productId: offer.batteryProductId || 'mts-bat-cab-lvtopsun',
          brand: 'LVTOPSUN',
          model: 'LVTS-512314-G4',
          type: 'Storage Cabinet',
          quantity: cabQty,
          capacityPerBatteryKwh: 16,
          unitPriceIls: Math.max(0, Number(offer.cabinetUnitPriceIls) || CABINET_SELL_PRICE_ILS),
        },
      ];
    } else if ((Number(offer.batteryKwh) || 0) > 0) {
      const totalKwhVal = Math.max(0, Number(offer.batteryKwh) || 0);
      const rawHint = `${offer.batteryBrand || ''} ${offer.batteryModel || ''} ${offer.batterySummary || ''}`;
      let unitCap = 5;
      if (/lvtopsun|lvts|16\s*kwh/i.test(rawHint) && totalKwhVal % 16 === 0) {
        unitCap = 16;
      } else if (/xpers|10\s*kwh/i.test(rawHint) && totalKwhVal % 10 === 0) {
        unitCap = 10;
      } else if (totalKwhVal % 5 !== 0) {
        unitCap = totalKwhVal;
      }
      const qty = Math.max(1, Number((totalKwhVal / unitCap).toFixed(2)));
      entries = [
        {
          id: 'bat-legacy-1',
          productId: offer.batteryProductId,
          brand: offer.batteryBrand || (/lvtopsun/i.test(rawHint) ? 'LVTOPSUN' : 'Deye'),
          model: offer.batteryModel || offer.batterySummary || `ليثيوم ${unitCap}kWh`,
          type: offer.batteryType === 'High Voltage' ? 'High Voltage' : unitCap === 16 ? 'Storage Cabinet' : 'Low Voltage',
          quantity: qty,
          capacityPerBatteryKwh: unitCap,
          unitPriceIls: Math.max(0, Number(offer.batteryUnitPriceIls) || 0),
        },
      ];
    }
  }

  const totalUnits = roundMoney(entries.reduce((s, b) => s + b.quantity, 0));
  const totalKwh = Number(
    entries.reduce((s, b) => s + b.quantity * b.capacityPerBatteryKwh, 0).toFixed(1)
  );
  const first = entries[0];
  const primaryBrand = first?.brand || offer.batteryBrand || '';
  const primaryModel = first
    ? [first.brand, first.model].filter(Boolean).join(' ').trim()
    : offer.batteryModel || '';
  const primaryUnitKwh = first ? first.capacityPerBatteryKwh : Number(offer.batteryCapacityKwh) || 0;
  const isMultiModel = entries.length > 1;

  if (entries.length === 0 || totalKwh <= 0) {
    return {
      entries: [],
      totalUnits: 0,
      totalKwh: 0,
      primaryBrand: '',
      primaryModel: '',
      primaryUnitKwh: 0,
      isMultiModel: false,
      summaryTextAr: 'بدون بطاريات',
      summaryTextEn: 'No Batteries',
      qtyCapTextAr: '0 بطارية · 0 kWh',
      qtyCapTextEn: '0 Batteries · 0 kWh',
    };
  }

  const linePartsAr = entries.map(
    (b) => `${b.quantity} × ${b.capacityPerBatteryKwh} kWh (${[b.brand, b.model].filter(Boolean).join(' ')})`
  );
  const linePartsEn = entries.map(
    (b) => `${b.quantity} × ${b.capacityPerBatteryKwh} kWh (${[b.brand, b.model].filter(Boolean).join(' ')})`
  );

  const qtyCapTextAr =
    entries.length === 1
      ? `${first.quantity} ${first.quantity === 1 ? 'بطارية' : 'بطاريات'} × ${first.capacityPerBatteryKwh} kWh = ${totalKwh} kWh`
      : `${entries.map((b) => `${b.quantity}×${b.capacityPerBatteryKwh}kWh`).join(' + ')} = ${totalKwh} kWh (${totalUnits} وحدات)`;
  const qtyCapTextEn =
    entries.length === 1
      ? `${first.quantity} ${first.quantity === 1 ? 'Battery' : 'Batteries'} × ${first.capacityPerBatteryKwh} kWh = ${totalKwh} kWh`
      : `${entries.map((b) => `${b.quantity}×${b.capacityPerBatteryKwh}kWh`).join(' + ')} = ${totalKwh} kWh (${totalUnits} units)`;

  return {
    entries,
    totalUnits,
    totalKwh,
    primaryBrand,
    primaryModel,
    primaryUnitKwh,
    isMultiModel,
    summaryTextAr: linePartsAr.join(' + '),
    summaryTextEn: linePartsEn.join(' + '),
    qtyCapTextAr,
    qtyCapTextEn,
  };
}

export interface RecalculateSolarOptionHints {
  editedField?: 'components' | 'discount' | 'profit' | 'finalPrice' | 'pricingRule';
  targetFinalPriceIls?: number;
  targetProfitAmountIls?: number;
  targetDiscountIls?: number;
  pricingMethod?: PricingMethod;
  targetProfitPercent?: number;
  appliedPricingRuleSource?: PricingRuleSource;
  minAllowedMarginPercent?: number;
  taxMode?: 'exclusive' | 'inclusive' | 'none';
  vatRatePercent?: number;
  refreshProductPricesFromInventory?: boolean;
  kwhTariffIls?: number;
}

export function normalizeOfferPanels(
  offer: Partial<
    Pick<
      QuotationComparisonOffer,
      | 'panels'
      | 'panelProductId'
      | 'panelBrand'
      | 'panelModel'
      | 'panelPowerW'
      | 'panelCount'
      | 'panelUnitPriceIls'
    >
  >
): ComparisonPanelEntry[] {
  if (Array.isArray(offer.panels) && offer.panels.length > 0) {
    return offer.panels
      .map((p, idx) => ({
        id: p.id || `pan-${idx + 1}`,
        productId: p.productId,
        brand: p.brand || offer.panelBrand || 'Jinko',
        model: p.model || offer.panelModel || '',
        powerW: Math.max(50, Number(p.powerW) || Number(offer.panelPowerW) || 620),
        quantity: Math.max(0, Number(p.quantity) || 0),
        unitPriceIls: Math.max(0, Number(p.unitPriceIls) || 0),
      }))
      .filter((p) => p.quantity > 0 || Boolean(p.productId || p.brand || p.model));
  }
  const qty = Math.max(0, Number(offer.panelCount) || 0);
  if (qty <= 0 && !offer.panelProductId && !offer.panelBrand && !offer.panelModel) {
    return [];
  }
  return [
    {
      id: 'pan-1',
      productId: offer.panelProductId,
      brand: offer.panelBrand || 'Jinko',
      model: offer.panelModel || '',
      powerW: Math.max(50, Number(offer.panelPowerW) || 620),
      quantity: qty,
      unitPriceIls: Math.max(0, Number(offer.panelUnitPriceIls) || 0),
    },
  ];
}

export function normalizeOfferInverters(
  offer: Partial<
    Pick<
      QuotationComparisonOffer,
      | 'inverters'
      | 'inverterProductId'
      | 'inverterBrand'
      | 'inverterModel'
      | 'inverterPowerKw'
      | 'inverterQty'
      | 'inverterUnitPriceIls'
      | 'inverterLabel'
      | 'phaseType'
    >
  >
): ComparisonInverterEntry[] {
  if (Array.isArray(offer.inverters) && offer.inverters.length > 0) {
    return offer.inverters
      .map((inv, idx) => ({
        id: inv.id || `inv-${idx + 1}`,
        productId: inv.productId,
        brand: inv.brand || offer.inverterBrand || '',
        model: inv.model || offer.inverterModel || offer.inverterLabel || 'انفيرتر',
        powerKw: Math.max(0, Number(inv.powerKw) || 0),
        quantity: Math.max(0, Number(inv.quantity) || 0),
        unitPriceIls: Math.max(0, Number(inv.unitPriceIls) || 0),
        phase: inv.phase || offer.phaseType,
      }))
      .filter((inv) => inv.quantity > 0 || Boolean(inv.productId || inv.model));
  }
  const qty = Math.max(
    0,
    Number(
      offer.inverterQty ??
        (offer.inverterLabel || offer.inverterModel || offer.inverterProductId || offer.inverterPowerKw ? 1 : 0)
    ) || 0
  );
  if (qty <= 0 && !offer.inverterProductId && !offer.inverterLabel && !offer.inverterModel) {
    return [];
  }
  const fallbackModel =
    offer.inverterModel ||
    offer.inverterLabel ||
    (offer.inverterPowerKw ? `${offer.inverterPowerKw}kW Inverter` : 'Inverter');
  return [
    {
      id: 'inv-1',
      productId: offer.inverterProductId,
      brand: offer.inverterBrand || '',
      model: fallbackModel,
      powerKw: Math.max(0, Number(offer.inverterPowerKw) || 0),
      quantity: qty,
      unitPriceIls: Math.max(0, Number(offer.inverterUnitPriceIls) || 0),
      phase: offer.phaseType,
    },
  ];
}

export function cloneSolarOffer(
  source: QuotationComparisonOffer,
  overrides: Partial<QuotationComparisonOffer> = {}
): QuotationComparisonOffer {
  return {
    ...source,
    panels: source.panels ? source.panels.map((p) => ({ ...p })) : undefined,
    inverters: source.inverters ? source.inverters.map((inv) => ({ ...inv })) : undefined,
    batteries: source.batteries ? source.batteries.map((b) => ({ ...b })) : undefined,
    customExtraItems: source.customExtraItems
      ? source.customExtraItems.map((it) => ({ ...it }))
      : undefined,
    systemBenefits: source.systemBenefits ? [...source.systemBenefits] : undefined,
    lockedComponents: source.lockedComponents ? [...source.lockedComponents] : undefined,
    ...overrides,
  };
}

export function recalculateSolarOption(
  rawOffer: QuotationComparisonOffer,
  products: Product[] = [],
  hints: RecalculateSolarOptionHints = {}
): QuotationComparisonOffer {
  const offer = cloneSolarOffer(rawOffer);
  const tariff =
    typeof hints.kwhTariffIls === 'number' && hints.kwhTariffIls > 0
      ? hints.kwhTariffIls
      : DEFAULT_KWH_TARIFF_ILS;
  const pricingMethod: PricingMethod =
    hints.pricingMethod || offer.pricingMethod || 'margin';
  const appliedPricingRuleSource: PricingRuleSource =
    hints.appliedPricingRuleSource || offer.appliedPricingRuleSource || 'company_default';

  // 1. Multi-panel array normalization, unit price sync & PV array kWp
  let panelEntries = normalizeOfferPanels(offer);
  let panelMinFloorTotal = 0;
  panelEntries = panelEntries.map((entry) => {
    let unitPrice = Math.max(0, Number(entry.unitPriceIls) || 0);
    let powerW = Math.max(50, Number(entry.powerW) || 620);
    let brand = entry.brand || '';
    let model = entry.model || '';
    if (entry.productId) {
      const panelProd = resolveProductByIdOrName(products, entry.productId);
      if (panelProd) {
        if (hints.refreshProductPricesFromInventory || unitPrice <= 0) {
          unitPrice = resolveLiveProductSellingPrice(products, entry.productId, unitPrice);
        }
        if (!entry.powerW) {
          powerW = parsePanelWattageFromProduct(panelProd, powerW);
        }
        if (!brand) brand = panelProd.brand || '';
        if (!model) model = panelProd.model || panelProd.name || '';
        const minSell = Number(panelProd.minSellingPrice) || 0;
        if (minSell > 0) {
          panelMinFloorTotal += Math.max(0, entry.quantity) * minSell;
        }
      }
    }
    return {
      ...entry,
      brand,
      model,
      powerW,
      quantity: Math.max(0, Number(entry.quantity) || 0),
      unitPriceIls: unitPrice,
    };
  });

  const panelCount = panelEntries.reduce((s, p) => s + Math.max(0, p.quantity), 0);
  const totalPanelWatts = panelEntries.reduce(
    (s, p) => s + Math.max(0, p.quantity) * Math.max(50, p.powerW),
    0
  );
  const primaryPanel = panelEntries[0];
  const panelPowerW =
    panelCount > 0
      ? Math.round(totalPanelWatts / panelCount)
      : Math.max(100, Number(offer.panelPowerW) || 620);
  const panelUnitPriceIls =
    primaryPanel
      ? primaryPanel.unitPriceIls
      : Math.max(0, Number(offer.panelUnitPriceIls) || 0);
  const panelsCost = panelEntries.reduce(
    (s, p) => s + Math.max(0, p.quantity) * Math.max(0, p.unitPriceIls),
    0
  );
  const capacityKw =
    panelCount > 0
      ? Number((totalPanelWatts / 1000).toFixed(2))
      : computeSolarArrayKwp(0, panelPowerW, offer.capacityKw);

  // 2. Multi-inverter normalization & unit price sync
  let inverterEntries = normalizeOfferInverters(offer);
  let inverterMinFloorTotal = 0;
  inverterEntries = inverterEntries.map((entry) => {
    let unitPrice = Math.max(0, Number(entry.unitPriceIls) || 0);
    let powerKw = Math.max(0, Number(entry.powerKw) || 0);
    let brand = entry.brand || '';
    let model = entry.model || '';
    let phase = entry.phase;
    if (entry.productId) {
      const invProd = resolveProductByIdOrName(products, entry.productId);
      if (invProd) {
        if (hints.refreshProductPricesFromInventory || unitPrice <= 0) {
          unitPrice = resolveLiveProductSellingPrice(products, entry.productId, unitPrice);
        }
        if (powerKw <= 0) {
          powerKw = parseInverterKwFromProduct(invProd, 10);
        }
        if (!phase) {
          phase = parseInverterPhaseFromProduct(invProd);
        }
        if (!brand) brand = invProd.brand || '';
        if (!model) model = invProd.model || invProd.name || '';
        const minSell = Number(invProd.minSellingPrice) || 0;
        if (minSell > 0) {
          inverterMinFloorTotal += Math.max(0, entry.quantity) * minSell;
        }
      }
    }
    return {
      ...entry,
      brand,
      model,
      powerKw,
      quantity: Math.max(0, Number(entry.quantity) || 0),
      unitPriceIls: unitPrice,
      phase,
    };
  });

  const inverterQty = inverterEntries.reduce((s, inv) => s + Math.max(0, inv.quantity), 0);
  const totalInverterPowerKw = Number(
    inverterEntries.reduce((s, inv) => s + Math.max(0, inv.quantity) * Math.max(0, inv.powerKw), 0).toFixed(2)
  );
  const primaryInverter = inverterEntries[0];
  const inverterUnitPriceIls = primaryInverter
    ? primaryInverter.unitPriceIls
    : Math.max(0, Number(offer.inverterUnitPriceIls) || 0);
  const inverterCost = inverterEntries.reduce(
    (s, inv) => s + Math.max(0, inv.quantity) * Math.max(0, inv.unitPriceIls),
    0
  );
  const formattedInverterLabel =
    inverterEntries.length > 0
      ? inverterEntries
          .map((inv) => {
            const namePart = [inv.brand, inv.model].filter(Boolean).join(' ').trim() || `${inv.powerKw}kW`;
            return inv.quantity > 1 ? `${inv.quantity}× ${namePart}` : namePart;
          })
          .join(' + ')
      : offer.inverterLabel || 'غير محدد';

  // 3. Multi-battery entries normalization & live price sync
  const normalizedBat = normalizeOfferBatteries(offer);
  let batteryMinFloorTotal = 0;
  let batteryEntries: ComparisonBatteryEntry[] = normalizedBat.entries.map((entry) => {
    let unitPrice = Math.max(0, Number(entry.unitPriceIls) || 0);
    if (entry.productId) {
      const batProd = resolveProductByIdOrName(products, entry.productId);
      if (batProd) {
        if (hints.refreshProductPricesFromInventory || unitPrice <= 0) {
          unitPrice = resolveLiveProductSellingPrice(products, entry.productId, unitPrice);
        }
        if (batProd.minSellingPrice && batProd.minSellingPrice > 0) {
          batteryMinFloorTotal += Math.max(0, entry.quantity) * batProd.minSellingPrice;
        }
      }
    }
    return {
      ...entry,
      unitPriceIls: unitPrice,
    };
  });

  if (offer.batteryType === 'None') {
    batteryEntries = [];
    batteryMinFloorTotal = 0;
  }

  const totalBatteryUnits = roundMoney(batteryEntries.reduce((s, b) => s + b.quantity, 0));
  const totalBatteryKwh = Number(
    batteryEntries.reduce((s, b) => s + b.quantity * b.capacityPerBatteryKwh, 0).toFixed(1)
  );
  const primaryBattery = batteryEntries[0];

  // Recompute summary strings from updated batteryEntries
  const batMeta = normalizeOfferBatteries({
    ...offer,
    batteries: batteryEntries,
    batteryQuantity: primaryBattery?.quantity || 0,
    batteryCapacityKwh: primaryBattery?.capacityPerBatteryKwh || 0,
    batteryKwh: totalBatteryKwh,
  });

  // 4. BMS & custom extra items
  const bmsCount = Math.max(0, Number(offer.bmsCount) || 0);
  const bmsUnitPriceIls = Math.max(
    0,
    Number(offer.bmsUnitPriceIls ?? (bmsCount > 0 ? resolveLiveProductSellingPrice(products, 'mts-bat-bms-hv', BMS_SELL_PRICE_ILS) : 0)) || 0
  );
  // Avoid double counting cabinet if storage cabinet is already inside batteryEntries
  const hasCabinetInsideBatteries = batteryEntries.some(
    (b) => b.type === 'Storage Cabinet' || b.productId === 'mts-bat-cab-lvtopsun'
  );
  const cabinetCount = hasCabinetInsideBatteries ? 0 : Math.max(0, Number(offer.cabinetCount) || 0);
  const cabinetUnitPriceIls = Math.max(
    0,
    Number(offer.cabinetUnitPriceIls ?? (cabinetCount > 0 ? resolveLiveProductSellingPrice(products, 'mts-bat-cab-lvtopsun', CABINET_SELL_PRICE_ILS) : 0)) || 0
  );

  const customExtraItems: ComparisonExtraItem[] = (offer.customExtraItems || []).map((item) => {
    let unitPrice = Math.max(0, Number(item.unitPriceIls) || 0);
    if (item.productId && (hints.refreshProductPricesFromInventory || unitPrice <= 0)) {
      unitPrice = resolveLiveProductSellingPrice(products, item.productId, unitPrice);
    }
    return {
      ...item,
      quantity: Math.max(0, Number(item.quantity) || 0),
      unitPriceIls: unitPrice,
    };
  });

  const batteriesOnlyCost = batteryEntries.reduce(
    (s, b) => s + Math.max(0, b.quantity) * Math.max(0, b.unitPriceIls),
    0
  );
  const bmsCost = bmsCount * bmsUnitPriceIls;
  const cabinetCost = cabinetCount * cabinetUnitPriceIls;
  const batteriesCost = batteriesOnlyCost + bmsCost + cabinetCost;
  const extraItemsCost = customExtraItems.reduce(
    (s, it) => s + Math.max(0, it.quantity) * Math.max(0, it.unitPriceIls),
    0
  );

  const hasComponentPricing =
    panelsCost > 0 ||
    inverterCost > 0 ||
    batteriesCost > 0 ||
    extraItemsCost > 0;

  const ironAndMountingCostIls = Math.max(0, Number(offer.ironAndMountingCostIls) || 0);
  const breakersAndAccessoriesCostIls = Math.max(0, Number(offer.breakersAndAccessoriesCostIls) || 0);
  const cablesCostIls = Math.max(0, Number(offer.cablesCostIls) || 0);
  const installationAndLaborCostIls = Math.max(0, Number(offer.installationAndLaborCostIls) || 0);
  const additionalCostsIls = Math.max(0, Number(offer.additionalCostsIls) || 0);

  const materialsCostIls = hasComponentPricing
    ? Math.round(panelsCost + inverterCost + batteriesCost + extraItemsCost)
    : Math.max(0, Number(offer.materialsCostIls) || 0);

  const totalSystemCostIls = Math.round(
    materialsCostIls +
      ironAndMountingCostIls +
      breakersAndAccessoriesCostIls +
      cablesCostIls +
      installationAndLaborCostIls +
      additionalCostsIls
  );

  // 5. Financial synchronization using centralized Margin/Markup + 7-stage model
  const prevTotalCost = Number(offer.totalSystemCostIls);
  const prevBeforeDiscount = Number(offer.beforeDiscountPriceIls);
  const prevFinal = Math.max(0, Number(offer.finalPriceIls) || 0);
  const prevDiscount = Math.max(0, Number(offer.discountIls) || 0);
  const taxMode = hints.taxMode || 'none';
  const vatRatePercent = typeof hints.vatRatePercent === 'number' ? hints.vatRatePercent : 16;

  let discountIls =
    typeof hints.targetDiscountIls === 'number'
      ? Math.max(0, Math.round(hints.targetDiscountIls))
      : prevDiscount;
  let beforeDiscountPriceIls = Number.isFinite(prevBeforeDiscount) && prevBeforeDiscount > 0
    ? prevBeforeDiscount
    : prevFinal + prevDiscount;
  let finalPriceIls = prevFinal;
  let targetProfitPercent =
    typeof hints.targetProfitPercent === 'number'
      ? hints.targetProfitPercent
      : offer.targetProfitPercent;

  if (
    hints.editedField === 'pricingRule' &&
    typeof hints.targetProfitPercent === 'number' &&
    totalSystemCostIls > 0
  ) {
    const stage = computeSevenStagePricing({
      actualCostIls: totalSystemCostIls,
      method: pricingMethod,
      targetPercent: hints.targetProfitPercent,
      discountIls,
      taxMode,
      vatRatePercent,
    });
    beforeDiscountPriceIls = Math.round(stage.sellingBeforeDiscountIls);
    discountIls = Math.round(stage.discountIls);
    finalPriceIls = Math.round(stage.finalCustomerAmountIls);
    targetProfitPercent = hints.targetProfitPercent;
  } else if (hints.editedField === 'finalPrice' && typeof hints.targetFinalPriceIls === 'number') {
    finalPriceIls = Math.max(0, Math.round(hints.targetFinalPriceIls));
    const preTaxNet =
      taxMode === 'exclusive' && vatRatePercent > 0
        ? roundMoney(finalPriceIls / (1 + vatRatePercent / 100))
        : finalPriceIls;
    beforeDiscountPriceIls = Math.round(preTaxNet + discountIls);
  } else if (hints.editedField === 'profit' && typeof hints.targetProfitAmountIls === 'number') {
    const targetProfit = Math.round(hints.targetProfitAmountIls);
    const netAfterDiscount = Math.max(0, totalSystemCostIls + targetProfit);
    beforeDiscountPriceIls = Math.round(netAfterDiscount + discountIls);
    finalPriceIls =
      taxMode === 'exclusive' && vatRatePercent > 0
        ? Math.round(netAfterDiscount * (1 + vatRatePercent / 100))
        : netAfterDiscount;
  } else if (hints.editedField === 'discount') {
    const baseGross = Math.max(0, beforeDiscountPriceIls);
    discountIls = Math.min(baseGross, discountIls);
    const netAfterDiscount = Math.max(0, Math.round(baseGross - discountIls));
    finalPriceIls =
      taxMode === 'exclusive' && vatRatePercent > 0
        ? Math.round(netAfterDiscount * (1 + vatRatePercent / 100))
        : netAfterDiscount;
  } else {
    // Component, quantity, or overhead cost edit
    if (totalSystemCostIls > 0) {
      if (
        typeof hints.targetProfitPercent === 'number' &&
        hints.targetProfitPercent >= 0 &&
        offer.pricingMethod
      ) {
        const stage = computeSevenStagePricing({
          actualCostIls: totalSystemCostIls,
          method: pricingMethod,
          targetPercent: hints.targetProfitPercent,
          discountIls,
          taxMode,
          vatRatePercent,
        });
        beforeDiscountPriceIls = Math.round(stage.sellingBeforeDiscountIls);
        discountIls = Math.min(beforeDiscountPriceIls, Math.round(stage.discountIls));
        finalPriceIls = Math.max(0, Math.round(stage.finalCustomerAmountIls));
      } else {
        const preservedGrossProfit =
          Number.isFinite(prevTotalCost) && prevTotalCost > 0 && beforeDiscountPriceIls > 0
            ? Math.max(0, Math.round(beforeDiscountPriceIls - prevTotalCost))
            : Math.max(0, Number(offer.profitAmountIls) || 0);
        beforeDiscountPriceIls = Math.round(totalSystemCostIls + preservedGrossProfit);
        discountIls = Math.min(beforeDiscountPriceIls, discountIls);
        const netAfterDiscount = Math.max(0, Math.round(beforeDiscountPriceIls - discountIls));
        finalPriceIls =
          taxMode === 'exclusive' && vatRatePercent > 0
            ? Math.round(netAfterDiscount * (1 + vatRatePercent / 100))
            : netAfterDiscount;
      }
    } else {
      beforeDiscountPriceIls = Math.max(0, beforeDiscountPriceIls);
      const netAfterDiscount = Math.max(0, Math.round(beforeDiscountPriceIls - discountIls));
      finalPriceIls =
        taxMode === 'exclusive' && vatRatePercent > 0
          ? Math.round(netAfterDiscount * (1 + vatRatePercent / 100))
          : netAfterDiscount;
    }
  }

  // Exclude tax from internal company profit when taxMode !== 'none'
  const netRevenueBeforeTax =
    (taxMode === 'inclusive' || taxMode === 'exclusive') && vatRatePercent > 0
      ? roundMoney(finalPriceIls / (1 + vatRatePercent / 100))
      : finalPriceIls;
  const profitAmountIls = Math.round(netRevenueBeforeTax - totalSystemCostIls);
  const profitPercentage = computeMarginPercent(netRevenueBeforeTax, totalSystemCostIls);
  const markupPercentage = computeMarkupPercent(netRevenueBeforeTax, totalSystemCostIls);

  const sellingPricePerKwIls =
    capacityKw > 0 ? roundMoney(finalPriceIls / capacityKw) : 0;
  const costPerKwIls =
    capacityKw > 0 ? roundMoney(totalSystemCostIls / capacityKw) : 0;

  // Relevant battery selling price per kWh (falls back to system price/kWh if battery breakdown missing)
  const batteryCostPerKwhIls =
    totalBatteryKwh > 0 ? roundMoney(batteriesCost / totalBatteryKwh) : 0;
  const batteryShareOfMaterials =
    materialsCostIls > 0 ? batteriesCost / materialsCostIls : 0;
  const batteryAllocatedSellingIls =
    batteriesCost > 0 && totalSystemCostIls > 0
      ? roundMoney(batteriesCost + Math.max(0, profitAmountIls) * batteryShareOfMaterials * (materialsCostIls / totalSystemCostIls))
      : 0;
  const batterySellingPricePerKwhIls =
    totalBatteryKwh > 0
      ? batteryAllocatedSellingIls > 0
        ? roundMoney(batteryAllocatedSellingIls / totalBatteryKwh)
        : roundMoney(finalPriceIls / totalBatteryKwh)
      : 0;
  const pricePerKwhIls =
    totalBatteryKwh > 0 ? Number((finalPriceIls / totalBatteryKwh).toFixed(1)) : 0;

  const minMarginFloor =
    typeof hints.minAllowedMarginPercent === 'number'
      ? computeSellingPriceFromCost(totalSystemCostIls, 'margin', hints.minAllowedMarginPercent)
      : 0;
  const componentMinFloor = roundMoney(
    panelMinFloorTotal + inverterMinFloorTotal + batteryMinFloorTotal
  );
  const minSellingPriceIls = roundMoney(Math.max(minMarginFloor, componentMinFloor));

  const expectedMonthlyKwh = estimateMonthlyKwhFromPanels(
    panelCount,
    panelPowerW,
    capacityKw
  );
  const expectedMonthlySavingsIls = Math.round(expectedMonthlyKwh * tariff);

  return {
    ...offer,
    capacityKw,
    panelProductId: primaryPanel?.productId ?? offer.panelProductId,
    panelBrand: primaryPanel?.brand || offer.panelBrand || 'Jinko',
    panelModel:
      panelEntries.length > 1
        ? panelEntries.map((p) => `${p.quantity}×${p.powerW}W`).join(' + ')
        : primaryPanel?.model ?? offer.panelModel,
    panelCount,
    panelPowerW,
    panelUnitPriceIls,
    panels: panelEntries,
    inverterProductId: primaryInverter?.productId ?? offer.inverterProductId,
    inverterBrand: primaryInverter?.brand ?? offer.inverterBrand,
    inverterModel: primaryInverter?.model ?? offer.inverterModel,
    inverterPowerKw:
      totalInverterPowerKw > 0
        ? totalInverterPowerKw
        : Math.max(0, Number(offer.inverterPowerKw || capacityKw) || 0),
    inverterQty,
    inverterUnitPriceIls,
    inverterLabel: formattedInverterLabel,
    inverters: inverterEntries,
    batteryType:
      offer.batteryType === 'None'
        ? 'None'
        : batteryEntries.some((b) => b.type === 'High Voltage')
          ? 'High Voltage'
          : batteryEntries.length > 0
            ? 'Low Voltage'
            : offer.batteryType || 'None',
    batteryProductId: primaryBattery?.productId ?? offer.batteryProductId,
    batteryBrand: primaryBattery?.brand ?? offer.batteryBrand,
    batteryModel: primaryBattery
      ? [primaryBattery.brand, primaryBattery.model].filter(Boolean).join(' ').trim()
      : offer.batteryModel,
    batteryQuantity: totalBatteryUnits,
    batteryCapacityKwh: primaryBattery ? primaryBattery.capacityPerBatteryKwh : 0,
    batteryUnitPriceIls: primaryBattery ? primaryBattery.unitPriceIls : 0,
    batteries: batteryEntries,
    batterySummary: batMeta.summaryTextAr,
    batteryKwh: totalBatteryKwh,
    bmsCount,
    bmsUnitPriceIls,
    cabinetCount: hasCabinetInsideBatteries ? 0 : cabinetCount,
    cabinetUnitPriceIls,
    customExtraItems,
    materialsCostIls,
    ironAndMountingCostIls,
    breakersAndAccessoriesCostIls,
    cablesCostIls,
    installationAndLaborCostIls,
    additionalCostsIls,
    totalSystemCostIls,
    profitAmountIls,
    profitPercentage,
    markupPercentage,
    pricingMethod,
    targetProfitPercent:
      typeof targetProfitPercent === 'number'
        ? targetProfitPercent
        : pricingMethod === 'markup'
          ? markupPercentage
          : profitPercentage,
    appliedPricingRuleSource,
    sellingPricePerKwIls,
    costPerKwIls,
    batterySellingPricePerKwhIls,
    batteryCostPerKwhIls,
    minSellingPriceIls,
    pricePerKwhIls,
    expectedMonthlyKwh,
    expectedMonthlySavingsIls,
    beforeDiscountPriceIls: discountIls > 0 ? beforeDiscountPriceIls : undefined,
    discountIls,
    finalPriceIls,
  };
}

export function computeComparisonOffersBaselineDeltas(
  offers: QuotationComparisonOffer[],
  baselineId?: string
): QuotationComparisonOffer[] {
  if (!offers || offers.length === 0) return [];
  const baseline =
    (baselineId ? offers.find((o) => o.id === baselineId) : undefined) ||
    offers.find((o) => o.isRecommended) ||
    offers[0];
  const baseCost = Number(baseline.totalSystemCostIls) || 0;
  const basePrice = Number(baseline.finalPriceIls) || 0;
  const baseProfit = Number(baseline.profitAmountIls) || 0;
  const baseKwh = Number(baseline.batteryKwh) || 0;
  const baseKwp = Number(baseline.capacityKw) || 0;

  return offers.map((o) => ({
    ...o,
    costDeltaVsBaselineIls:
      baseCost > 0 && typeof o.totalSystemCostIls === 'number'
        ? Math.round(o.totalSystemCostIls - baseCost)
        : 0,
    priceDeltaVsBaselineIls: Math.round((Number(o.finalPriceIls) || 0) - basePrice),
    profitDeltaVsBaselineIls: Math.round((Number(o.profitAmountIls) || 0) - baseProfit),
    kwhDeltaVsBaseline: Number(((Number(o.batteryKwh) || 0) - baseKwh).toFixed(1)),
    kwpDeltaVsBaseline: Number(((Number(o.capacityKw) || 0) - baseKwp).toFixed(2)),
  }));
}

export function createOfferFromPreset(
  preset: ReadyCapacityPreset,
  indexNum: number,
  products: Product[] = [],
  kwhTariffIls = DEFAULT_KWH_TARIFF_ILS,
  options?: { taxMode?: 'exclusive' | 'inclusive' | 'none'; vatRatePercent?: number }
): QuotationComparisonOffer {
  const panelProd = resolveProductByIdOrName(products, preset.panelProductId);
  const invProd = resolveProductByIdOrName(products, preset.inverterProductId);
  const panelPrice = resolveLiveProductSellingPrice(products, preset.panelProductId, preset.panelPrice);
  const panelW = panelProd ? parsePanelWattageFromProduct(panelProd, preset.panelW) : preset.panelW;
  const invPrice = resolveLiveProductSellingPrice(products, preset.inverterProductId, preset.inverterPrice);
  const bmsPrice = resolveLiveProductSellingPrice(products, 'mts-bat-bms-hv', BMS_SELL_PRICE_ILS);

  const batteryEntries: ComparisonBatteryEntry[] = (preset.batteryEntries || []).map((b, idx) => ({
    id: `bat-${Date.now()}-${idx}-${Math.floor(Math.random() * 1000)}`,
    productId: b.productId,
    brand: b.brand,
    model: b.model,
    type: b.type,
    quantity: b.quantity,
    capacityPerBatteryKwh: b.capacityPerBatteryKwh,
    unitPriceIls: resolveLiveProductSellingPrice(products, b.productId, b.unitPriceIls),
  }));

  const batKwh = Number(
    batteryEntries.reduce((s, b) => s + b.quantity * b.capacityPerBatteryKwh, 0).toFixed(1)
  );
  const invQty = preset.inverterQty || 1;
  const invModel = invProd?.model || preset.inverter;
  const invBrand = invProd?.brand || preset.inverterBrand || 'Deye';
  const rawOffer: QuotationComparisonOffer = {
    id: `cmp-${Date.now()}-${preset.kw}-${indexNum}-${Math.floor(Math.random() * 1000)}`,
    label: `الخيار ${indexNum}`,
    title: `${preset.label}${batKwh > 0 ? ` · تخزين ${batKwh} kWh` : ''}`,
    systemType: 'Hybrid',
    phaseType: preset.phase,
    capacityKw: computeSolarArrayKwp(preset.panels, panelW, preset.kw),
    panelProductId: panelProd?.id || preset.panelProductId,
    panelCount: preset.panels,
    panelPowerW: panelW,
    panelBrand: panelProd?.brand || preset.panelBrand || 'Jinko',
    panelModel: panelProd?.model || '66HL4M-BDV',
    panelUnitPriceIls: panelPrice,
    panels: [
      {
        id: `pan-${Date.now()}-${indexNum}`,
        productId: panelProd?.id || preset.panelProductId,
        brand: panelProd?.brand || preset.panelBrand || 'Jinko',
        model: panelProd?.model || '66HL4M-BDV',
        powerW: panelW,
        quantity: preset.panels,
        unitPriceIls: panelPrice,
      },
    ],
    inverterProductId: invProd?.id || preset.inverterProductId,
    inverterBrand: invBrand,
    inverterModel: invModel,
    inverterPowerKw: preset.kw,
    inverterQty: invQty,
    inverterUnitPriceIls: invPrice,
    inverterLabel: `${invBrand} ${invModel}`.trim(),
    inverters: [
      {
        id: `inv-${Date.now()}-${indexNum}`,
        productId: invProd?.id || preset.inverterProductId,
        brand: invBrand,
        model: invModel,
        powerKw: invQty > 1 ? Number((preset.kw / invQty).toFixed(2)) : preset.kw,
        quantity: invQty,
        unitPriceIls: invPrice,
        phase: preset.phase,
      },
    ],
    batteryType: preset.batteryType,
    batteryProductId: batteryEntries[0]?.productId || preset.batteryProductId,
    batteryBrand: batteryEntries[0]?.brand || preset.batteryBrand,
    batteryModel: preset.batteryModel,
    batteryQuantity: batteryEntries.reduce((s, b) => s + b.quantity, 0),
    batteryCapacityKwh: batteryEntries[0]?.capacityPerBatteryKwh || preset.batteryCapacityKwh || 5,
    batteryUnitPriceIls: batteryEntries[0]?.unitPriceIls || preset.batteryPrice,
    batteries: batteryEntries,
    batterySummary: preset.batteryModel,
    batteryKwh: batKwh,
    bmsCount: preset.bms,
    bmsUnitPriceIls: bmsPrice,
    cabinetCount: 0,
    cabinetUnitPriceIls: 0,
    customExtraItems: [],
    ironAndMountingCostIls: preset.steel,
    breakersAndAccessoriesCostIls: preset.breakers,
    cablesCostIls: preset.cables || 0,
    installationAndLaborCostIls: preset.installation || 0,
    additionalCostsIls: 0,
    profitAmountIls: preset.profit,
    warrantySummary: '12/25 سنة للألواح · 5 سنوات للانفيرتر والبطاريات',
    keySpecsSummary: `${preset.panels} لوح ${panelW}W · انفيرتر ${preset.kw}kW (${preset.phase === '3-Phase' ? '3 فاز' : '1 فاز'}) · تخزين ${batKwh} kWh`,
    systemBenefits: [
      'أعلى كفاءة تحويل وتوليد نهاري مستقر للأحمال المنزلية والتجارية',
      'حماية متكاملة AC/DC وتأريض هندسي ضد الصواعق وتذبذب الشبكة',
      'تخزين ليلي موثوق ببطاريات LiFePO4 عالية الأمان والعمر التشغيلي',
    ],
    expectedMonthlyKwh: 0,
    expectedMonthlySavingsIls: 0,
    finalPriceIls: preset.total,
    isRecommended: indexNum === 1,
    presetSourceCapacityKw: preset.kw,
  };

  return recalculateSolarOption(rawOffer, products, {
    editedField: 'profit',
    targetProfitAmountIls: preset.profit,
    kwhTariffIls,
    taxMode: options?.taxMode,
    vatRatePercent: options?.vatRatePercent,
  });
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
    const rawPrimary = getPrimaryComparisonOffer(quotation.comparisonOffers)!;
    const primary = recalculateSolarOption(rawPrimary, products, {
      kwhTariffIls: tariffIls,
      taxMode: quotation.taxMode,
      vatRatePercent: vatRate,
    });
    const batMeta = normalizeOfferBatteries(primary);
    const panelEntries = normalizeOfferPanels(primary);
    const inverterEntries = normalizeOfferInverters(primary);
    const finalPrice = Math.max(0, Number(primary.finalPriceIls) || 0);
    const hasEngineCost = (primary.totalSystemCostIls || 0) > 0;
    const totalCost = hasEngineCost
      ? Math.round(primary.totalSystemCostIls || 0)
      : Math.max(0, finalPrice - (quotation.pricing?.profit ?? Math.round(finalPrice * 0.18)));
    const profit = hasEngineCost
      ? Math.round(primary.profitAmountIls ?? finalPrice - totalCost)
      : Math.round(quotation.pricing?.profit ?? Math.round(finalPrice * 0.18));
    const marginPercent =
      hasEngineCost && typeof primary.profitPercentage === 'number'
        ? primary.profitPercentage
        : calculateProfitMargin(profit, finalPrice);
    const totalArrayKwp = primary.capacityKw;
    const expectedMonthlyKwh = primary.expectedMonthlyKwh;
    const expectedAnnualKwh = expectedMonthlyKwh * 12;
    const expectedMonthlySavingsIls = Math.round(expectedMonthlyKwh * tariffIls);
    const expectedAnnualSavingsIls = expectedMonthlySavingsIls * 12;
    const paybackYears =
      expectedAnnualSavingsIls > 0
        ? Number((finalPrice / expectedAnnualSavingsIls).toFixed(1))
        : 0;
    const pricePerKwh =
      batMeta.totalKwh > 0 ? Number((finalPrice / batMeta.totalKwh).toFixed(1)) : 0;

    return {
      panelCount: Math.max(0, Number(primary.panelCount) || 0),
      panelPower: Math.max(0, Number(primary.panelPowerW) || 620),
      panelLabel:
        panelEntries.length > 1
          ? panelEntries.map((p) => `${p.quantity}× ${p.brand || ''} ${p.powerW}W`.trim()).join(' + ')
          : `${primary.panelBrand || 'Jinko'} ${primary.panelPowerW ? `${primary.panelPowerW}W` : ''}`.trim(),
      totalKwp: totalArrayKwp,
      inverterLabel: primary.inverterLabel || 'غير محدد',
      inverterBrand: primary.inverterBrand || '',
      inverterModel: primary.inverterModel || primary.inverterLabel || '',
      inverterPowerKw:
        inverterEntries.length > 0
          ? Number(inverterEntries.reduce((s, inv) => s + inv.quantity * inv.powerKw, 0).toFixed(2))
          : Math.max(0, Number(primary.inverterPowerKw || primary.capacityKw) || 0),
      batteryCount: batMeta.totalUnits,
      batteryType:
        batMeta.totalKwh > 0
          ? primary.batteryType && primary.batteryType !== 'None'
            ? primary.batteryType
            : 'Low Voltage'
          : 'None',
      batteryUnitKwh: batMeta.primaryUnitKwh,
      batteryModel: batMeta.primaryModel,
      batteryLabel: batMeta.primaryModel,
      batteryLines: batMeta.entries,
      batteriesBreakdown: batMeta,
      batteryQtyCapText: batMeta.qtyCapTextAr,
      totalBatteryKwh: batMeta.totalKwh,
      bmsCount: primary.bmsCount || 0,
      cabinetCount: primary.cabinetCount || 0,
      systemType: primary.systemType || 'Hybrid',
      phaseType: quotation.phaseTypeOverride || primary.phaseType || '3-Phase',
      finalPrice,
      totalCost,
      profit,
      marginPercent,
      pricePerKwh,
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
    const cabinetOverride =
      typeof quotation.cabinetCountOverride === 'number'
        ? quotation.cabinetCountOverride
        : spec.storageCabinet?.quantity || 0;

    // Combine spec.batteries (if present) or spec.battery + spec.storageCabinet without double counting
    const specEntries: ComparisonBatteryEntry[] =
      spec.batteries && spec.batteries.length > 0
        ? spec.batteries.map((b) => ({ ...b }))
        : [
            ...(spec.battery?.type !== 'None' && (Number(spec.battery?.quantity) || 0) > 0
              ? [
                  {
                    id: 'spec-bat-1',
                    productId: spec.battery.productId,
                    brand: spec.battery.brand || (/lvtopsun/i.test(spec.battery.model || '') ? 'LVTOPSUN' : 'Deye'),
                    model: spec.battery.model || 'بطارية ليثيوم',
                    type: spec.battery.type as 'High Voltage' | 'Low Voltage',
                    quantity: Math.max(0, Number(spec.battery.quantity) || 0),
                    capacityPerBatteryKwh: Math.max(0, Number(spec.battery.capacityPerBattery) || 5),
                    unitPriceIls: Math.max(0, Number(spec.battery.unitPrice) || 0),
                  },
                ]
              : []),
            ...(cabinetOverride > 0
              ? [
                  {
                    id: 'spec-cab-1',
                    productId: spec.storageCabinet?.productId || 'mts-bat-cab-lvtopsun',
                    brand: 'LVTOPSUN',
                    model: 'LVTS-512314-G4',
                    type: 'Storage Cabinet' as const,
                    quantity: cabinetOverride,
                    capacityPerBatteryKwh: 16,
                    unitPriceIls: Math.max(0, Number(spec.storageCabinet?.unitPrice) || CABINET_SELL_PRICE_ILS),
                  },
                ]
              : []),
          ];

    const batMeta = normalizeOfferBatteries({
      systemType: spec.systemType,
      batteryType: specEntries.length > 0 ? spec.battery?.type || 'Low Voltage' : 'None',
      batteryProductId: spec.battery?.productId,
      batteryBrand: spec.battery?.brand,
      batteryModel: spec.battery?.model,
      batteryQuantity: spec.battery?.quantity,
      batteryCapacityKwh: spec.battery?.capacityPerBattery,
      batteryUnitPriceIls: spec.battery?.unitPrice,
      batteries: specEntries,
      batteryKwh: 0,
      cabinetCount: 0,
    });

    const inverterLabel =
      [spec.inverter?.brand, spec.inverter?.model].filter(Boolean).join(' ').trim() ||
      (spec.inverter?.powerKw ? `${spec.inverter.powerKw}kW` : 'غير محدد');

    const finalPrice = financials.finalTotal;
    const overhead =
      Math.max(0, Number(quotation.pricing?.steelAndInstallation) || 0) +
      Math.max(0, Number(quotation.pricing?.breakersAndAccessories) || 0) +
      Math.max(0, Number(quotation.pricing?.cablesCost) || 0) +
      Math.max(0, Number(quotation.pricing?.installationAndLaborCost) || 0) +
      Math.max(0, Number(quotation.pricing?.extraCosts) || 0) +
      financials.extraChargesTotal;
    const matCost = Math.max(0, Number(quotation.pricing?.materials) || 0);
    const totalCost =
      matCost + overhead > 0
        ? Math.round(matCost + overhead)
        : Math.max(0, finalPrice - (quotation.pricing?.profit ?? Math.round(finalPrice * 0.22)));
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
    const pricePerKwh =
      batMeta.totalKwh > 0 ? Number((finalPrice / batMeta.totalKwh).toFixed(1)) : 0;

    return {
      panelCount,
      panelPower,
      panelLabel: `${spec.panel?.brand || 'Jinko'} ${panelPower ? `${panelPower}W` : ''}`.trim(),
      totalKwp: effectiveKwp,
      inverterLabel,
      inverterBrand: spec.inverter?.brand || '',
      inverterModel: spec.inverter?.model || '',
      inverterPowerKw: spec.inverter?.powerKw || 0,
      batteryCount: batMeta.totalUnits,
      batteryType: batMeta.totalKwh > 0 ? spec.battery?.type || 'Low Voltage' : 'None',
      batteryUnitKwh: batMeta.primaryUnitKwh,
      batteryModel: batMeta.primaryModel,
      batteryLabel: batMeta.primaryModel,
      batteryLines: batMeta.entries,
      batteriesBreakdown: batMeta,
      batteryQtyCapText: batMeta.qtyCapTextAr,
      totalBatteryKwh: batMeta.totalKwh,
      bmsCount:
        typeof quotation.bmsCountOverride === 'number'
          ? quotation.bmsCountOverride
          : spec.bms?.quantity || 0,
      cabinetCount: cabinetOverride,
      systemType: spec.systemType || 'Hybrid',
      phaseType: quotation.phaseTypeOverride || spec.phaseType || '3-Phase',
      finalPrice,
      totalCost,
      profit,
      marginPercent,
      pricePerKwh,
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
  const parsedBatteryEntries: ComparisonBatteryEntry[] = [];

  equipmentItems.forEach((it, idx) => {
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

    if (/cabinet|خزانة/i.test(nameLower) || it.productId === 'sys-cabinet' || it.productId === 'mts-bat-cab-lvtopsun') {
      cabinetCount += qty;
      const kwhCabMatch = nameLower.match(/(\d+(?:\.\d+)?)\s*kwh/i);
      const unitCap = kwhCabMatch ? Number(kwhCabMatch[1]) : 16;
      totalBatteryKwh += unitCap * qty;
      parsedBatteryEntries.push({
        id: `eq-cab-${idx}`,
        productId: it.productId,
        brand: it.brand || prod?.brand || 'LVTOPSUN',
        model: it.model || prod?.model || 'LVTS-512314-G4',
        type: 'Storage Cabinet',
        quantity: qty,
        capacityPerBatteryKwh: unitCap,
        unitPriceIls: Math.max(0, Number(it.price) || 0),
      });
      return;
    }

    if (/\bbms\b|إدارة البطاريات/i.test(nameLower) || it.productId === 'sys-bms' || it.productId === 'mts-bat-bms-hv') {
      bmsCount += qty;
      return;
    }

    if (category === 'batteries' || /بطاري|ليثيوم|lithium|gel|battery/i.test(nameLower)) {
      let batQty = qty;
      if (it.productId.startsWith('sys-') && !it.productId.startsWith('sys-battery')) {
        const match = it.name.match(/(\d+)\s*بطار/);
        batQty = match ? Number(match[1]) * qty : qty;
      }
      batteryCount += batQty;
      const kwhMatch = nameLower.match(/(\d+(?:\.\d+)?)\s*kwh/i);
      const unitCap = kwhMatch
        ? Number(kwhMatch[1])
        : prod
          ? parseBatteryCapacityFromProduct(prod, spec?.battery?.capacityPerBattery || 5)
          : spec?.battery?.capacityPerBattery || 5;
      totalBatteryKwh += unitCap * batQty;

      parsedBatteryEntries.push({
        id: `eq-bat-${idx}`,
        productId: it.productId,
        brand: it.brand || prod?.brand || spec?.battery?.brand || 'Deye',
        model: it.model || prod?.model || it.name.replace(/^البطاريات\s*\([^)]+\):\s*/i, '').trim(),
        type: /high\s*voltage|\bhv\b|bos-g/i.test(nameLower) ? 'High Voltage' : 'Low Voltage',
        quantity: batQty,
        capacityPerBatteryKwh: unitCap,
        unitPriceIls: Math.max(0, Number(it.price) || 0),
      });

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
  const pricingOverhead =
    Math.max(0, Number(quotation.pricing?.steelAndInstallation) || 0) +
    Math.max(0, Number(quotation.pricing?.breakersAndAccessories) || 0) +
    Math.max(0, Number(quotation.pricing?.cablesCost) || 0) +
    Math.max(0, Number(quotation.pricing?.installationAndLaborCost) || 0) +
    Math.max(0, Number(quotation.pricing?.extraCosts) || 0);
  const extraOverhead = Math.round(Math.max(legacySrvOverhead, pricingOverhead) + financials.extraChargesTotal);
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
    parsedBatteryEntries.length === 0
      ? 'None'
      : parsedBatteryEntries.some((e) => e.type === 'High Voltage') || spec?.battery?.type === 'High Voltage'
        ? 'High Voltage'
        : 'Low Voltage';

  const batMeta = normalizeOfferBatteries({
    systemType: parsedBatteryEntries.length > 0 ? 'Hybrid' : spec?.systemType || 'On-Grid',
    batteryType: detectedBatteryType,
    batteries: parsedBatteryEntries,
    batteryKwh: totalBatteryKwh,
    cabinetCount: 0,
  });
  const pricePerKwh =
    batMeta.totalKwh > 0 ? Number((finalPrice / batMeta.totalKwh).toFixed(1)) : 0;

  return {
    panelCount,
    panelPower: panelPower || 620,
    panelLabel: `${panelBrand || 'ألواح شمسية'} ${panelPower ? `${panelPower}W` : ''}`.trim(),
    totalKwp,
    inverterLabel: inverterLabel || 'غير محدد',
    inverterBrand: spec?.inverter?.brand || '',
    inverterModel: inverterLabel || spec?.inverter?.model || '',
    inverterPowerKw,
    batteryCount: batMeta.totalUnits,
    batteryType: detectedBatteryType,
    batteryUnitKwh: batMeta.primaryUnitKwh,
    batteryModel: batMeta.primaryModel,
    batteryLabel: batMeta.primaryModel,
    batteryLines: batMeta.entries,
    batteriesBreakdown: batMeta,
    batteryQtyCapText: batMeta.qtyCapTextAr,
    totalBatteryKwh: batMeta.totalKwh,
    bmsCount: typeof quotation.bmsCountOverride === 'number' ? quotation.bmsCountOverride : bmsCount,
    cabinetCount:
      typeof quotation.cabinetCountOverride === 'number' ? quotation.cabinetCountOverride : cabinetCount,
    systemType:
      batMeta.totalUnits > 0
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
    pricePerKwh,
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
  materialsCost: number;
  steelAndInstallation: number;
  breakersAndAccessories: number;
  cablesCost: number;
  installationAndLaborCost: number;
  extraCosts: number;
  totalCost: number;
  profit: number;
  marginPercent: number;
  pricePerKwh: number;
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
  const tariffIls =
    typeof quotation.kwhTariffIls === 'number' && quotation.kwhTariffIls > 0
      ? quotation.kwhTariffIls
      : DEFAULT_KWH_TARIFF_ILS;

  if (quotation.isComparisonOffer && quotation.comparisonOffers?.length && equipmentItems.length === 0) {
    const primary = recalculateSolarOption(
      getPrimaryComparisonOffer(quotation.comparisonOffers)!,
      products,
      { kwhTariffIls: tariffIls, taxMode: quotation.taxMode, vatRatePercent: vatRate }
    );
    const panelList = normalizeOfferPanels(primary);
    const inverterList = normalizeOfferInverters(primary);
    const panelsPrice = Math.round(
      panelList.reduce((s, p) => s + Math.max(0, p.quantity) * Math.max(0, p.unitPriceIls), 0)
    );
    const inverterPrice = Math.round(
      inverterList.reduce((s, inv) => s + Math.max(0, inv.quantity) * Math.max(0, inv.unitPriceIls), 0)
    );
    const batteriesPrice = Math.round(
      (primary.batteries || []).reduce((s, b) => s + Math.max(0, b.quantity) * Math.max(0, b.unitPriceIls), 0) +
        Math.max(0, primary.bmsCount || 0) * Math.max(0, primary.bmsUnitPriceIls || 0) +
        Math.max(0, primary.cabinetCount || 0) * Math.max(0, primary.cabinetUnitPriceIls || 0)
    );
    const materialsCost = Math.round(primary.materialsCostIls ?? panelsPrice + inverterPrice + batteriesPrice);
    const steelAndInstallation = Math.round(primary.ironAndMountingCostIls || 0);
    const breakersAndAccessories = Math.round(primary.breakersAndAccessoriesCostIls || 0);
    const cablesCost = Math.round(primary.cablesCostIls || 0);
    const installationAndLaborCost = Math.round(primary.installationAndLaborCostIls || 0);
    const extraCosts = Math.round(primary.additionalCostsIls || 0);
    return {
      panelsPrice,
      inverterPrice,
      batteriesPrice,
      materialsCost,
      steelAndInstallation,
      breakersAndAccessories,
      cablesCost,
      installationAndLaborCost,
      extraCosts,
      totalCost: Math.round(primary.totalSystemCostIls ?? sys.totalCost),
      profit: Math.round(primary.profitAmountIls ?? sys.profit),
      marginPercent:
        typeof primary.profitPercentage === 'number' ? primary.profitPercentage : sys.marginPercent,
      pricePerKwh: primary.pricePerKwhIls ?? sys.pricePerKwh,
      finalPrice: Math.round(primary.finalPriceIls),
    };
  }

  let panelsPrice = 0;
  let inverterPrice = 0;
  let batteriesPrice = 0;
  let itemSteel = 0;
  let itemBreakers = 0;
  let itemCables = 0;
  let itemExtra = 0;

  if (equipmentItems.length === 0 && spec) {
    panelsPrice = Math.max(0, (Number(spec.panel?.quantity) || 0) * (Number(spec.panel?.unitPrice) || 0));
    inverterPrice = Math.max(0, (Number(spec.inverter?.quantity) || 1) * (Number(spec.inverter?.unitPrice) || 0));
    const batListCost =
      spec.batteries && spec.batteries.length > 0
        ? spec.batteries.reduce((s, b) => s + Math.max(0, b.quantity) * Math.max(0, b.unitPriceIls), 0)
        : spec.battery?.type !== 'None'
          ? Math.max(0, (Number(spec.battery?.quantity) || 0) * (Number(spec.battery?.unitPrice) || 0))
          : 0;
    const bmsCost = Math.max(0, (Number(spec.bms?.quantity) || 0) * (Number(spec.bms?.unitPrice) || 0));
    const cabCost =
      spec.batteries && spec.batteries.some((b) => b.type === 'Storage Cabinet')
        ? 0
        : Math.max(0, (Number(spec.storageCabinet?.quantity) || 0) * (Number(spec.storageCabinet?.unitPrice) || 0));
    batteriesPrice = batListCost + bmsCost + cabCost;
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
    } else if (cat === 'cables' || /كوابل|كابل|أسلاك|cable/i.test(txt)) {
      itemCables += lineTotal;
    } else if (cat === 'breakers' || cat === 'accessories' || /قاطع|قواطع|حماية|مستلزمات|spd|breaker/i.test(txt)) {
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
  const cablesCost =
    typeof pr?.cablesCost === 'number' && pr.cablesCost > 0 ? pr.cablesCost : itemCables;
  const installationAndLaborCost = Math.max(
    0,
    Number(pr?.installationAndLaborCost) ||
      (Number(quotation.extraCharges?.installation) || 0) +
        (Number(quotation.extraCharges?.labor) || 0)
  );
  const extraCosts =
    typeof pr?.extraCosts === 'number' && pr.extraCosts > 0
      ? pr.extraCosts
      : itemExtra +
        Math.max(0, Number(quotation.extraCharges?.transport) || 0) +
        Math.max(0, Number(quotation.extraCharges?.other) || 0);
  const materialsCost =
    typeof pr?.materials === 'number' && pr.materials > 0
      ? Math.round(pr.materials)
      : Math.round(panelsPrice + inverterPrice + batteriesPrice);

  return {
    panelsPrice: Math.round(panelsPrice),
    inverterPrice: Math.round(inverterPrice),
    batteriesPrice: Math.round(batteriesPrice),
    materialsCost,
    steelAndInstallation: Math.round(steelAndInstallation),
    breakersAndAccessories: Math.round(breakersAndAccessories),
    cablesCost: Math.round(cablesCost),
    installationAndLaborCost: Math.round(installationAndLaborCost),
    extraCosts: Math.round(extraCosts),
    totalCost: Math.round(sys.totalCost),
    profit: Math.round(sys.profit),
    marginPercent: sys.marginPercent,
    pricePerKwh: sys.pricePerKwh,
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
      model: spec.panel.model || `${spec.panel.power}W`,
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

  let hasCabinetInBatteries = false;
  if (spec.batteries && spec.batteries.length > 0) {
    spec.batteries.forEach((b, idx) => {
      if (b.quantity <= 0) return;
      if (b.type === 'Storage Cabinet' || b.productId === 'mts-bat-cab-lvtopsun') {
        hasCabinetInBatteries = true;
      }
      const totalEntryKwh = Number((b.quantity * b.capacityPerBatteryKwh).toFixed(1));
      items.push({
        productId: b.productId || `sys-battery-${idx + 1}`,
        name: `البطاريات (${b.type === 'Storage Cabinet' ? 'Cabinet' : b.type === 'High Voltage' ? 'HV' : 'LV'}): ${b.brand} ${b.model} (${b.capacityPerBatteryKwh} kWh)`.trim(),
        description: `${b.quantity} وحدة × ${b.capacityPerBatteryKwh} kWh = ${totalEntryKwh} kWh إجمالي التخزين`,
        warranty: '5 سنوات للبطارية',
        qty: b.quantity,
        price: b.unitPriceIls,
        costPriceSnapshot: b.unitPriceIls,
        sellingPriceSnapshot: b.unitPriceIls,
        category: 'batteries',
        brand: b.brand,
        model: b.model,
      });
    });
  } else if (spec.battery.type !== 'None' && spec.battery.quantity > 0) {
    const totalEntryKwh = Number((spec.battery.quantity * (spec.battery.capacityPerBattery || 5)).toFixed(1));
    items.push({
      productId: spec.battery.productId || 'sys-battery',
      name: `البطاريات (${spec.battery.type === 'High Voltage' ? 'HV' : 'LV'}): ${spec.battery.brand ? `${spec.battery.brand} ` : ''}${spec.battery.model} (${spec.battery.capacityPerBattery} kWh)`.trim(),
      description: `بطارية تخزين ليثيوم (${spec.battery.type}) · ${spec.battery.quantity} × ${spec.battery.capacityPerBattery} kWh = ${totalEntryKwh} kWh`,
      warranty: '5 سنوات للبطارية',
      qty: spec.battery.quantity,
      price: spec.battery.unitPrice,
      costPriceSnapshot: spec.battery.unitPrice,
      sellingPriceSnapshot: spec.battery.unitPrice,
      category: 'batteries',
      brand: spec.battery.brand || (/lvtopsun/i.test(spec.battery.model || '') ? 'LVTOPSUN' : 'Deye'),
      model: spec.battery.model,
    });
  }

  if (spec.bms.quantity > 0 && spec.bms.unitPrice > 0) {
    items.push({
      productId: spec.bms.productId || 'sys-bms',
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
  if (!hasCabinetInBatteries && spec.storageCabinet.quantity > 0 && spec.storageCabinet.unitPrice > 0) {
    items.push({
      productId: spec.storageCabinet.productId || 'sys-cabinet',
      name: 'خزانة تخزين البطاريات LVTOPSUN (Storage Cabinet 16kWh)',
      description: 'خزانة مخصصة لتجميع وحماية البطاريات وتنظيم التمديدات بسعة 16kWh للوحدة',
      warranty: '5 سنوات',
      qty: spec.storageCabinet.quantity,
      price: spec.storageCabinet.unitPrice,
      costPriceSnapshot: spec.storageCabinet.unitPrice,
      sellingPriceSnapshot: spec.storageCabinet.unitPrice,
      category: 'batteries',
      brand: 'LVTOPSUN',
      model: 'LVTS-512314-G4',
    });
  }
  if (spec.extraItems && spec.extraItems.length > 0) {
    spec.extraItems.forEach((extra, idx) => {
      if (extra.quantity <= 0) return;
      const resolvedCategory = (
        extra.category && extra.category !== 'service' ? extra.category : 'accessories'
      ) as Product['category'];
      items.push({
        productId: extra.productId || `sys-extra-${idx + 1}`,
        name: extra.name,
        description: `مكون إضافي (${extra.category || 'accessories'})`,
        warranty: 'حسب كفالة المصنع',
        qty: extra.quantity,
        price: extra.unitPriceIls,
        costPriceSnapshot: extra.unitPriceIls,
        sellingPriceSnapshot: extra.unitPriceIls,
        category: resolvedCategory,
      });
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
    comparisonOffers: q.comparisonOffers ? q.comparisonOffers.map((o) => cloneSolarOffer(o)) : undefined,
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
    makeRow('batteries', 'البطاريات والتخزين', (s) => ({
      display:
        s.summary.batteryCount > 0 || s.summary.totalBatteryKwh > 0
          ? s.summary.batteryQtyCapText || `${s.summary.batteryCount} × ${s.summary.batteryUnitKwh} kWh = ${s.summary.totalBatteryKwh} kWh`
          : 'بدون بطاريات',
      rawNum: s.summary.totalBatteryKwh,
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

export function extractItemsFromComparisonOffer(
  offer: QuotationComparisonOffer,
  products: Product[] = []
): QuotationItem[] {
  const items: QuotationItem[] = [];
  const panelList = normalizeOfferPanels(offer);
  const inverterList = normalizeOfferInverters(offer);
  const batMeta = normalizeOfferBatteries(offer);

  panelList.forEach((pan, idx) => {
    if (pan.quantity <= 0) return;
    const prod = pan.productId ? resolveProductByIdOrName(products, pan.productId) : undefined;
    const unitPrice = pan.unitPriceIls > 0 ? pan.unitPriceIls : prod?.sellingPrice || 0;
    const costSnap = prod ? Number(prod.costPrice || prod.supplierPrice || unitPrice) : unitPrice;
    items.push({
      productId: prod?.id || pan.productId || `cmp-panel-${idx + 1}`,
      sku: prod?.sku,
      name: `الألواح الشمسية (${pan.brand || 'Solar'} ${pan.powerW}W)`.trim(),
      description: `ألواح شمسية ${pan.brand || ''} ${pan.model || ''} بقدرة ${pan.powerW}W`.trim(),
      warranty: prod?.warranty || '12 سنة مصنعية + 25 سنة كفالة إنتاج',
      qty: pan.quantity,
      price: unitPrice,
      costPriceSnapshot: costSnap,
      sellingPriceSnapshot: unitPrice,
      category: 'panels',
      brand: pan.brand || prod?.brand,
      model: pan.model || prod?.model || `${pan.powerW}W`,
      unit: prod?.unit || 'لوح',
    });
  });

  inverterList.forEach((inv, idx) => {
    if (inv.quantity <= 0) return;
    const prod = inv.productId ? resolveProductByIdOrName(products, inv.productId) : undefined;
    const unitPrice = inv.unitPriceIls > 0 ? inv.unitPriceIls : prod?.sellingPrice || 0;
    const costSnap = prod ? Number(prod.costPrice || prod.supplierPrice || unitPrice) : unitPrice;
    items.push({
      productId: prod?.id || inv.productId || `cmp-inverter-${idx + 1}`,
      sku: prod?.sku,
      name: `العاكس (Inverter): ${[inv.brand, inv.model].filter(Boolean).join(' ').trim()}`,
      description: `انفيرتر بقدرة ${inv.powerKw}kW (${(inv.phase || offer.phaseType) === '3-Phase' ? '3 فاز' : '1 فاز'})`,
      warranty: prod?.warranty || '5 سنوات',
      qty: inv.quantity,
      price: unitPrice,
      costPriceSnapshot: costSnap,
      sellingPriceSnapshot: unitPrice,
      category: 'inverters',
      brand: inv.brand || prod?.brand,
      model: inv.model || prod?.model,
      unit: prod?.unit || 'قطعة',
    });
  });

  let hasCabinetInBatteries = false;
  if (offer.batteryType !== 'None') {
    batMeta.entries.forEach((bat, idx) => {
      if (bat.quantity <= 0) return;
      if (bat.type === 'Storage Cabinet' || bat.productId === 'mts-bat-cab-lvtopsun') {
        hasCabinetInBatteries = true;
      }
      const prod = bat.productId ? resolveProductByIdOrName(products, bat.productId) : undefined;
      const unitPrice = bat.unitPriceIls > 0 ? bat.unitPriceIls : prod?.sellingPrice || 0;
      const costSnap = prod ? Number(prod.costPrice || prod.supplierPrice || unitPrice) : unitPrice;
      const totalEntryKwh = Number((bat.quantity * bat.capacityPerBatteryKwh).toFixed(1));
      items.push({
        productId: prod?.id || bat.productId || `cmp-battery-${idx + 1}`,
        sku: prod?.sku,
        name: `البطاريات (${bat.type === 'High Voltage' ? 'HV' : bat.type === 'Storage Cabinet' ? 'Cabinet' : 'LV'}): ${[bat.brand, bat.model].filter(Boolean).join(' ')} (${bat.capacityPerBatteryKwh} kWh)`.trim(),
        description: `${bat.quantity} × ${bat.capacityPerBatteryKwh} kWh = ${totalEntryKwh} kWh إجمالي التخزين`,
        warranty: prod?.warranty || '5 سنوات',
        qty: bat.quantity,
        price: unitPrice,
        costPriceSnapshot: costSnap,
        sellingPriceSnapshot: unitPrice,
        category: 'batteries',
        brand: bat.brand || prod?.brand,
        model: bat.model || prod?.model,
        unit: prod?.unit || 'وحدة',
      });
    });
  }

  if ((offer.bmsCount || 0) > 0) {
    const prod = resolveProductByIdOrName(products, 'mts-bat-bms-hv');
    const unitPrice = (offer.bmsUnitPriceIls || 0) > 0 ? Number(offer.bmsUnitPriceIls) : prod?.sellingPrice || BMS_SELL_PRICE_ILS;
    items.push({
      productId: prod?.id || 'mts-bat-bms-hv',
      sku: prod?.sku,
      name: prod?.name || 'وحدة تحكم وإدارة البطاريات (BMS HV)',
      description: 'وحدة إدارة وحماية للبطاريات عالية الفولتية',
      warranty: prod?.warranty || '5 سنوات',
      qty: Number(offer.bmsCount) || 1,
      price: unitPrice,
      costPriceSnapshot: prod ? Number(prod.costPrice || prod.supplierPrice || unitPrice) : unitPrice,
      sellingPriceSnapshot: unitPrice,
      category: 'batteries',
      unit: prod?.unit || 'وحدة',
    });
  }

  if (!hasCabinetInBatteries && (offer.cabinetCount || 0) > 0) {
    const prod = resolveProductByIdOrName(products, 'mts-bat-cab-lvtopsun');
    const unitPrice = (offer.cabinetUnitPriceIls || 0) > 0 ? Number(offer.cabinetUnitPriceIls) : prod?.sellingPrice || CABINET_SELL_PRICE_ILS;
    items.push({
      productId: prod?.id || 'mts-bat-cab-lvtopsun',
      sku: prod?.sku,
      name: prod?.name || 'خزانة تجميع البطاريات (Storage Cabinet)',
      description: 'خزانة مخصصة لتجميع البطاريات وتنظيم التوصيلات',
      warranty: prod?.warranty || '5 سنوات',
      qty: Number(offer.cabinetCount) || 1,
      price: unitPrice,
      costPriceSnapshot: prod ? Number(prod.costPrice || prod.supplierPrice || unitPrice) : unitPrice,
      sellingPriceSnapshot: unitPrice,
      category: 'batteries',
      unit: prod?.unit || 'خزانة',
    });
  }

  (offer.customExtraItems || []).forEach((extra, idx) => {
    if (extra.quantity <= 0) return;
    const prod = extra.productId ? resolveProductByIdOrName(products, extra.productId) : undefined;
    const unitPrice = extra.unitPriceIls > 0 ? extra.unitPriceIls : prod?.sellingPrice || 0;
    const mappedCategory: Product['category'] =
      extra.bosCategory === 'mounting' || extra.bosCategory === 'iron_metal' || extra.category === 'mounting'
        ? 'mounting'
        : extra.bosCategory === 'dc_breakers' ||
            extra.bosCategory === 'ac_breakers' ||
            extra.bosCategory === 'protection' ||
            extra.bosCategory === 'distribution_boards' ||
            extra.category === 'breakers'
          ? 'breakers'
          : extra.bosCategory === 'cables' || extra.bosCategory === 'connectors' || extra.category === 'cables'
            ? 'cables'
            : 'accessories';
    items.push({
      productId:
        prod?.id ||
        extra.productId ||
        (extra.id?.startsWith('bos-') ? extra.id : `cmp-extra-${idx + 1}`),
      sku: prod?.sku,
      name: extra.name,
      description: extra.bosCategory ? `مستلزمات (${extra.bosCategory})` : 'مكون إضافي',
      warranty: prod?.warranty || 'حسب كفالة المصنع',
      qty: extra.quantity,
      price: unitPrice,
      costPriceSnapshot: prod ? Number(prod.costPrice || prod.supplierPrice || unitPrice) : unitPrice,
      sellingPriceSnapshot: unitPrice,
      category: mappedCategory,
      unit: extra.unit || prod?.unit || 'قطعة',
      isCustom: extra.isCustom || !prod,
    });
  });

  // Categorized BOS cost buckets (non-inventory service/cost items prefixed bos- so warehouse reservation skips them)
  const addBosBucket = (
    id: string,
    name: string,
    category: Product['category'],
    amount?: number
  ) => {
    const val = Math.max(0, Number(amount) || 0);
    if (val <= 0) return;
    items.push({
      productId: id,
      name,
      description: name,
      warranty: 'حسب العقد',
      qty: 1,
      price: val,
      costPriceSnapshot: val,
      sellingPriceSnapshot: val,
      category,
      isCustom: true,
      unit: 'مقطوعية',
    });
  };

  addBosBucket('bos-iron', 'الهياكل المعدنية والحديد والتثبيت', 'mounting', offer.ironAndMountingCostIls);
  addBosBucket('bos-breakers', 'القواطع ولوحات التوزيع والحماية AC/DC', 'breakers', offer.breakersAndAccessoriesCostIls);
  addBosBucket('bos-cables', 'الكوابل والتوصيلات والموصلات', 'cables', offer.cablesCostIls);
  addBosBucket('bos-install', 'مواد التركيب والعمالة والهندسة', 'accessories', offer.installationAndLaborCostIls);
  addBosBucket('bos-extra', 'تكاليف إضافية ونقل', 'accessories', offer.additionalCostsIls);

  return items;
}

export function buildContractDraftFromQuotation(
  q: SavedQuotation,
  vatRate = 16,
  overrideVersionNo?: number,
  products: Product[] = []
): QuotationContractDraft {
  const chosenVer =
    overrideVersionNo && q.versions
      ? q.versions.find((v) => v.version === overrideVersionNo)
      : q.versions?.find((v) => v.version === (q.currentVersion || 1));

  const rawItems = chosenVer?.items && chosenVer.items.length > 0 ? chosenVer.items : q.items;
  const discount = chosenVer ? chosenVer.discount : q.discount;
  const taxMode = chosenVer ? chosenVer.taxMode : q.taxMode;
  const pricing = chosenVer?.pricing || q.pricing;
  const systemSpec = chosenVer?.system || q.systemSpec;
  const notes = chosenVer ? chosenVer.notes : q.notes;
  const isComparison = chosenVer?.isComparisonOffer ?? q.isComparisonOffer;
  const offers = chosenVer?.comparisonOffers ?? q.comparisonOffers;

  let items = rawItems;
  let comparisonOffer: QuotationComparisonOffer | undefined;
  let totalAmountIls = 0;

  if (items.length === 0 && isComparison && offers && offers.length > 0) {
    const rawPrimary = getPrimaryComparisonOffer(offers)!;
    comparisonOffer = recalculateSolarOption(rawPrimary, products, {
      taxMode,
      vatRatePercent: vatRate,
      kwhTariffIls: q.kwhTariffIls,
    });
    items = extractItemsFromComparisonOffer(comparisonOffer, products);
    totalAmountIls = roundMoney(comparisonOffer.finalPriceIls);
  } else {
    const financials = resolveQuotationFinancials(
      {
        items,
        discount,
        taxMode,
        pricing,
        extraCharges: chosenVer?.extraCharges ?? q.extraCharges,
        isComparisonOffer: isComparison,
        comparisonOffers: offers,
      },
      vatRate
    );
    totalAmountIls = roundMoney(financials.finalTotal);
  }

  return {
    quotationId: q.id,
    quotationNumber: q.quotationNumber,
    quotationVersion: chosenVer?.version || q.currentVersion || 1,
    clientId: q.clientId || undefined,
    clientName: chosenVer?.customer.name || q.clientName || 'عميل جديد',
    clientPhone: chosenVer?.customer.phone || q.clientPhone || undefined,
    clientAddress: chosenVer?.customer.location || q.clientAddress || undefined,
    clientEmail: chosenVer?.customer.email || q.clientEmail || undefined,
    projectName:
      chosenVer?.projectName ||
      q.projectName ||
      comparisonOffer?.commercialName ||
      comparisonOffer?.technicalName ||
      `منظومة عرض رقم ${q.quotationNumber}`,
    totalAmountIls,
    items: items.map((it) => ({ ...it })),
    voltageClass: comparisonOffer
      ? comparisonOffer.batteryType === 'High Voltage'
        ? 'HV'
        : comparisonOffer.batteryType === 'Low Voltage'
          ? 'LV'
          : undefined
      : systemSpec?.battery?.type === 'High Voltage'
        ? 'HV'
        : systemSpec?.battery?.type === 'Low Voltage'
          ? 'LV'
          : undefined,
    systemType: comparisonOffer?.systemType || systemSpec?.systemType,
    systemSpec,
    comparisonOffer,
    pricing,
    discount,
    taxMode,
    currency: chosenVer?.currency ?? q.currency,
    exchangeRate: chosenVer?.exchangeRate ?? q.exchangeRate,
    extraCharges: chosenVer?.extraCharges ?? q.extraCharges,
    paymentTerms: chosenVer?.paymentTerms ?? q.paymentTerms,
    deliveryTerms: chosenVer?.deliveryTerms ?? q.deliveryTerms,
    warrantyTerms: comparisonOffer?.warrantySummary || q.warrantyTerms,
    notes: [
      notes,
      comparisonOffer?.keySpecsSummary ? `مواصفات النظام: ${comparisonOffer.keySpecsSummary}` : '',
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

