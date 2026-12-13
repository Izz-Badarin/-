import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion } from 'motion/react';
import {
  AuditLogRecord,
  CheckRecord,
  Client,
  ContractAccessoryLine,
  ContractAttachment,
  ContractCurrencyCode,
  ContractEquipmentItem,
  ContractExecutionStage,
  ContractLifecycleStatus,
  ContractMilestoneStatus,
  ContractMountingSurface,
  ContractPaymentMilestone,
  ContractPaymentRecord,
  ContractPowerSourceType,
  ContractSmartPricingResult,
  ContractState,
  ContractSupplierDirectoryItem,
  ContractType,
  ContractWarehouseProductLine,
  ContractWizardTemplate,
  EnergySettings,
  Invoice,
  MaintenanceReason,
  PaymentMilestone,
  PaymentTermType,
  PowerType,
  Product,
  Project,
  ProjectMaterial,
  QuotationContractDraft,
  SavedContract,
  SavedQuotation,
  SolarSystemPackage,
  Supplier,
  WaReminderLogEntry,
  WaScheduleConfig,
} from '../types';
import {
  COMPANY_INFO,
  CONTRACT_CURRENCY_META,
  DEFAULT_CONTRACT_STATE,
} from '../mockData';
import { RawafidLogo } from './RawafidLogo';
import { ContractQuestionWizard } from './ContractQuestionWizard';
import { QuotationBuilderView } from './QuotationBuilderView';
import { ProductCardPicker } from './quotation/ProductCardPicker';
import {
  buildContractReservationsForState,
  computeReservedQtyByProductId,
  getProductAvailability,
} from '../services/inventoryReservation';
import {
  buildContractPaymentSchedule,
  buildPaymentNotesFromSplit,
  calculateContractPricingSummary,
  calculateSteelAndAccessories,
  computeSmartContractPricing,
  ContractPaymentPreset,
  convertIlsToContractCurrency,
  estimateLaborCost,
  estimateSolarProduction,
  extractPanelAndSystemCounts,
  generateUniqueContractNumber,
  matchSuppliersByPayment,
  MOUNTING_SURFACE_META,
  recalculateContractMilestonesAndSummary,
} from '../utils/contractCalculator';
import {
  canConvertQuotationToContract,
  sumQuotationExtraCharges,
} from '../services/quotationWorkflow';
import {
  FileSignature,
  Printer,
  PackagePlus,
  Lock,
  Plus,
  Trash2,
  X,
  CheckCircle2,
  FolderPlus,
  Sparkles,
  BookmarkCheck,
  FileText,
  Copy,
  FolderOpen,
  Search,
  AlertTriangle,
  RefreshCw,
  MessageCircle,
  ZoomIn,
  ChevronDown,
  ChevronUp,
  Wrench,
  Coins,
  Sun,
  Archive,
  ArchiveRestore,
  Ban,
  CalendarClock,
  BellRing,
  FileDown,
  Clock,
  Info,
  BatteryCharging,
  PlugZap,
  ShieldAlert,
  Eye,
  EyeOff,
  SlidersHorizontal,
  ChevronRight,
  ChevronLeft,
  Cpu,
  User,
  CreditCard,
  Wallet,
} from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';
import { getRolePricingPermissions } from '../services/pricingEngine';
import { useAuth } from '../contexts/AuthContext';
import { buildWhatsAppUrl, normalizeWhatsAppPhone } from '../utils/whatsapp';
import { exportA4PagesToPdf } from '../utils/pdfExport';
import { ContractWhatsAppShareModal } from './ContractWhatsAppShareModal';
import {
  computeBatteryWarrantyInfo,
  ContractPowerSourceBadgeInfo,
  deriveContractPowerSourceBadge,
  monitorActiveContractsBatteryWarranty,
} from '../utils/batteryWarrantyMonitor';

export type ContractsSubTab = 'editor' | 'wizard' | 'saved' | 'archive' | 'quotations';

export interface ContractPipelinePayload {
  contractId?: string;
  project: Project;
  invoice: Invoice;
  checks: CheckRecord[];
  clientPayload: {
    existingClientId?: string;
    name: string;
    phone: string;
    address: string;
  };
}

const BATTERY_CAPACITY_TOOLTIP_TEXT =
  'سعة البطاريات (kWh) تشير إلى الطاقة المخزنة القابلة للاستخدام لاحقاً، بينما قدرة النظام (kW / kWp) تشير إلى أقصى طاقة لحظية يمكن للنظام توليدها وتشغيلها.';

const BatteryCapacityInfoTooltip: React.FC<{ align?: 'center' | 'right' }> = ({ align = 'center' }) => {
  const [pinnedOpen, setPinnedOpen] = useState(false);

  return (
    <span
      className="no-print relative inline-flex items-center group/battip"
      onMouseLeave={() => setPinnedOpen(false)}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setPinnedOpen((v) => !v);
        }}
        title={BATTERY_CAPACITY_TOOLTIP_TEXT}
        aria-label={BATTERY_CAPACITY_TOOLTIP_TEXT}
        aria-expanded={pinnedOpen}
        className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-sky-500/20 hover:bg-sky-500/35 text-sky-300 border border-sky-400/50 transition focus:outline-none focus:ring-2 focus:ring-sky-400"
      >
        <Info className="w-2.5 h-2.5" />
      </button>
      <span
        role="tooltip"
        className={`pointer-events-none absolute bottom-full mb-2 z-50 w-64 rounded-xl border border-sky-400/50 bg-slate-950/95 px-3 py-2 text-right text-[10px] font-normal leading-relaxed text-slate-100 shadow-2xl transition-all duration-150 ${
          align === 'right' ? 'right-0' : 'left-1/2 -translate-x-1/2'
        } ${
          pinnedOpen
            ? 'opacity-100 visible translate-y-0'
            : 'opacity-0 invisible translate-y-1 group-hover/battip:opacity-100 group-hover/battip:visible group-hover/battip:translate-y-0 group-focus-within/battip:opacity-100 group-focus-within/battip:visible group-focus-within/battip:translate-y-0'
        }`}
      >
        <span className="block font-extrabold text-sky-300 mb-0.5">الفرق بين سعة البطاريات وقدرة النظام</span>
        <span>
          <strong className="text-emerald-300">سعة البطاريات (kWh)</strong> تشير إلى{' '}
          <strong>الطاقة المخزنة</strong>، بينما{' '}
          <strong className="text-amber-300">قدرة النظام (kW)</strong> تشير إلى{' '}
          <strong>أقصى طاقة لحظية</strong> يمكن للنظام توليدها.
        </span>
      </span>
    </span>
  );
};

const ContractPowerSourceBadge: React.FC<{
  info: ContractPowerSourceBadgeInfo;
  compact?: boolean;
}> = ({ info, compact = false }) => {
  const toneClasses =
    info.tone === 'emerald'
      ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
      : info.tone === 'cyan'
      ? 'bg-cyan-500/15 border-cyan-500/45 text-cyan-200'
      : info.tone === 'amber'
      ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
      : 'bg-slate-800/80 border-slate-700 text-slate-300';

  const Icon =
    info.mode === 'battery' || info.mode === 'hybrid'
      ? BatteryCharging
      : info.mode === 'grid'
      ? PlugZap
      : Wrench;

  return (
    <span
      title={`${info.badgeText} — ${info.detailText}`}
      className={`inline-flex items-center gap-1.5 rounded-lg border font-bold ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-[11px]'
      } ${toneClasses}`}
    >
      <Icon className={compact ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
      <span>{compact ? info.shortText : info.badgeText}</span>
    </span>
  );
};

interface ContractsViewProps {
  clients: Client[];
  products: Product[];
  catalog: ContractEquipmentItem[];
  onCatalogChange: React.Dispatch<React.SetStateAction<ContractEquipmentItem[]>>;
  suppliersDirectory: ContractSupplierDirectoryItem[];
  savedContracts?: SavedContract[];
  onSaveContract?: (saved: SavedContract) => void;
  onDeleteSavedContract?: (id: string) => void;
  onCancelContractWithReversal?: (contractId: string, reason: string) => void;
  savedQuotations?: SavedQuotation[];
  onSaveQuotation?: (quotation: SavedQuotation) => void;
  onDeleteQuotation?: (id: string) => void;
  wizardTemplates?: ContractWizardTemplate[];
  onSaveWizardTemplate?: (tpl: ContractWizardTemplate) => void;
  onDeleteWizardTemplate?: (id: string) => void;
  onRegisterProjectFromContract?: (project: Project) => void;
  onConvertContractToPipeline?: (payload: ContractPipelinePayload) => void;
  incomingQuotationDraft?: QuotationContractDraft | null;
  onClearQuotationDraft?: () => void;
  onAddSupplierWithDirectory?: (sup: Supplier, dirItem: ContractSupplierDirectoryItem) => void;
  initialSubTab?: ContractsSubTab;
  navNonce?: number;
  contractAttachments?: ContractAttachment[];
  projects?: Project[];
  invoices?: Invoice[];
  reservedByProductId?: Record<string, number>;
  onAddContractAttachment?: (attachment: ContractAttachment) => void;
  onDeleteContractAttachment?: (attachmentId: string) => void;
  energySettings?: EnergySettings;
  solarSystems?: SolarSystemPackage[];
  onAddClient?: (client: Client) => void;
  onUpdateClient?: (client: Client) => void;
  onAppendAuditLog?: (entry: AuditLogRecord) => void;
  initialFocusQuoteId?: string | null;
  onClearFocusQuoteId?: () => void;
}

const EQUIPMENT_CATEGORIES = [
  'ألواح شمسية',
  'طاقة الرياح',
  'عواكس (Inverters)',
  'بطاريات (BESS)',
  'قواطع وحماية',
  'هياكل وتركيب',
];

const DEFAULT_WIZARD_TEMPLATES: ContractWizardTemplate[] = [
  {
    id: 'tpl-villa-12kw',
    name: 'باقة فيلا سكنية LV 12kW + تخزين 32kWh',
    description: 'نظام هايبرد جهد منخفض LV (48V) 3 فاز مع عاكس Deye 12kW وبطاريتين ليثيوم 32kWh.',
    createdAt: '2026-01-01T00:00:00.000Z',
    isBuiltIn: true,
    contractType: 'turnkey',
    siteType: 'residential',
    targetKw: 12,
    phaseType: '3p',
    voltageClass: 'LV',
    batteryOption: '32kwh',
    includeWind: false,
    includeProtectionAndMounting: true,
    mountingSurface: 'concrete_roof',
    priorityNeed: 'backup_power',
    currency: 'ILS',
    taxMode: 'inclusive',
    downPaymentPercent: 50,
    installmentsCount: 3,
    executionDays: 10,
    warrantyYears: 5,
    paymentNotes: 'دفعة أولى 50% نقداً عند التوقيع، والباقي على 3 شيكات شهرية متتالية',
    customTerms: 'شامل التمديدات والكوابل حتى لوحة القواطع الرئيسية وتفعيل تطبيق المراقبة الذكي عبر Wi-Fi.',
    selectedItems: [],
  },
  {
    id: 'tpl-hv-villa-16kw',
    name: 'نظام فيلا / مشروع جهد عالي HV 16kW + Deye BOS-G HV',
    description: 'نظام جهد عالي High Voltage بقدرة 16kW (3 فاز) مع بطاريات HV 30.7kWh وصندوق حماية BMS HV.',
    createdAt: '2026-01-01T00:00:00.000Z',
    isBuiltIn: true,
    contractType: 'turnkey',
    siteType: 'residential',
    targetKw: 16,
    phaseType: '3p',
    voltageClass: 'HV',
    batteryOption: '32kwh',
    includeWind: false,
    includeProtectionAndMounting: true,
    mountingSurface: 'concrete_roof',
    priorityNeed: 'backup_power',
    currency: 'ILS',
    taxMode: 'inclusive',
    downPaymentPercent: 50,
    installmentsCount: 3,
    executionDays: 12,
    warrantyYears: 5,
    paymentNotes: 'دفعة أولى 50% نقداً عند التوقيع، والباقي على 3 شيكات بنكية شهرية',
    customTerms: 'منظومة جهد عالي HV تشمل كوابل Amphenol 1000V وقاطع فصل جهد عالي وتفعيل تطبيق المراقبة.',
    selectedItems: [],
  },
  {
    id: 'tpl-hv-industrial-50kw',
    name: 'نظام مصنع / مزرعة جهد عالي HV 20kW–50kW',
    description: 'منظومة صناعية جهد عالي HV مع عاكس Deye 50kW HV وبطاريات Deye GB-L / Dyness HV وحماية كاملة.',
    createdAt: '2026-01-01T00:00:00.000Z',
    isBuiltIn: true,
    contractType: 'turnkey',
    siteType: 'industrial',
    targetKw: 50,
    phaseType: '3p',
    voltageClass: 'HV',
    batteryOption: '48kwh',
    includeWind: false,
    includeProtectionAndMounting: true,
    mountingSurface: 'metal_roof',
    priorityNeed: 'backup_power',
    currency: 'USD',
    taxMode: 'exclusive',
    downPaymentPercent: 50,
    installmentsCount: 4,
    executionDays: 21,
    warrantyYears: 5,
    paymentNotes: 'دفعة أولى 50% عند التوقيع، 30% عند التوريد، و20% عند التشغيل التجريبي',
    customTerms: 'شامل صندوق تجميع HV DC Combiner ونظام تأريض صناعي وفحص أحمال 3 فاز.',
    selectedItems: [],
  },
  {
    id: 'tpl-commercial-24kw',
    name: 'مشروع تجاري 24kW بدون بطاريات (توفير نهار)',
    description: 'محل أو شركة تجارية بقدرة 24kW لتخفيض فاتورة الكهرباء النهارية (On-Grid).',
    createdAt: '2026-01-01T00:00:00.000Z',
    isBuiltIn: true,
    contractType: 'turnkey',
    siteType: 'commercial',
    targetKw: 24,
    phaseType: '3p',
    voltageClass: 'LV',
    batteryOption: 'none',
    includeWind: false,
    includeProtectionAndMounting: true,
    mountingSurface: 'metal_roof',
    priorityNeed: 'bill_saving',
    currency: 'ILS',
    taxMode: 'inclusive',
    downPaymentPercent: 40,
    installmentsCount: 4,
    executionDays: 14,
    warrantyYears: 5,
    paymentNotes: 'دفعة أولى 40% عند التوقيع والباقي شيكات بنكية شهرية',
    customTerms: 'شامل الفحص والتشغيل التجريبي والتنسيق الفني لعداد الطاقة.',
    selectedItems: [],
  },
  {
    id: 'tpl-hybrid-wind-offgrid',
    name: 'نظام هجين مستقل HV (شمس + رياح + 48kWh)',
    description: 'مزرعة أو منطقة نائية تحتاج استقلالية تامة عن الشبكة مع توربين رياح 3kW وتخزين HV.',
    createdAt: '2026-01-01T00:00:00.000Z',
    isBuiltIn: true,
    contractType: 'turnkey',
    siteType: 'agricultural',
    targetKw: 12,
    phaseType: '3p',
    voltageClass: 'HV',
    batteryOption: '48kwh',
    includeWind: true,
    includeProtectionAndMounting: true,
    mountingSurface: 'ground',
    priorityNeed: 'off_grid',
    currency: 'USD',
    taxMode: 'exclusive',
    downPaymentPercent: 50,
    installmentsCount: 2,
    executionDays: 18,
    warrantyYears: 5,
    paymentNotes: 'دفعة أولى 50% نقداً عند التوقيع و50% عند التسليم والتشغيل',
    customTerms: 'شامل قواعد خرسانية وبرج تثبيت توربين الرياح المقاوم للرياح العالية.',
    selectedItems: [],
  },
];

const formatLocalIso = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const addMonthsIso = (baseIso: string, monthsToAdd: number): string => {
  const parts = (baseIso || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    const fallback = new Date();
    fallback.setMonth(fallback.getMonth() + monthsToAdd);
    return formatLocalIso(fallback);
  }
  const [y, m, day] = parts;
  const targetMonthIndex = m - 1 + monthsToAdd;
  const lastDayOfTarget = new Date(y, targetMonthIndex + 1, 0).getDate();
  return formatLocalIso(new Date(y, targetMonthIndex, Math.min(day, lastDayOfTarget)));
};

const addDaysIso = (baseIso: string, daysToAdd: number): string => {
  const parts = (baseIso || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    const fallback = new Date();
    fallback.setDate(fallback.getDate() + daysToAdd);
    return formatLocalIso(fallback);
  }
  return formatLocalIso(new Date(parts[0], parts[1] - 1, parts[2] + daysToAdd));
};

const recalcMaintDates = (startOrInstIso: string, freeMonths: number) => {
  const safeBase = startOrInstIso || formatLocalIso(new Date());
  const safeFree = Math.max(0, Number(freeMonths) || 0);
  const maintStart = addMonthsIso(safeBase, safeFree);
  const maintEnd = addMonthsIso(maintStart, 12);
  const maintRenew = addDaysIso(maintEnd, -30);
  return { maintStart, maintEnd, maintRenew };
};

const OPEN_CONTRACT_STATUSES: ContractLifecycleStatus[] = [
  'draft',
  'pending_approval',
  'active',
  'in_progress',
];

const CONTRACT_STATUS_META: Record<ContractLifecycleStatus, { label: string; badgeClass: string }> = {
  draft: { label: 'مسودة', badgeClass: 'bg-slate-800 text-slate-300 border-slate-700' },
  pending_approval: { label: 'بانتظار الاعتماد', badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35' },
  active: { label: 'نشط', badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35' },
  in_progress: { label: 'قيد التنفيذ', badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/35' },
  completed: { label: 'مكتمل', badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
  canceled: { label: 'ملغي', badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/35' },
  expired: { label: 'منتهي', badgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/35' },
  archived: { label: 'مؤرشف', badgeClass: 'bg-slate-800 text-slate-300 border-slate-700' },
};

const getContractLifecycleStatus = (contractState: ContractState): ContractLifecycleStatus =>
  contractState.contractStatus || 'active';

const isContractArchived = (contractState: ContractState): boolean =>
  !OPEN_CONTRACT_STATUSES.includes(getContractLifecycleStatus(contractState));

const isContractOlderThanDays = (contractState: ContractState, days = 90): boolean => {
  if (!contractState.contractDate) return false;
  const parsed = new Date(contractState.contractDate);
  if (Number.isNaN(parsed.getTime())) return false;
  const diffMs = Date.now() - parsed.getTime();
  return diffMs >= days * 24 * 60 * 60 * 1000;
};

const DEFAULT_CONTRACT_EXPIRY_ALERT_DAYS = 30;

const parseLocalIsoDate = (iso?: string): Date | null => {
  if (!iso) return null;
  const parts = iso.trim().split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
};

const getDaysUntilIso = (iso?: string): number | null => {
  const target = parseLocalIsoDate(iso);
  if (!target) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
};

const getContractExpiryDate = (contractState: ContractState): string | null => {
  const explicit = (contractState.expiryDate || '').trim();
  if (explicit) return explicit;
  if (contractState.contractType === 'maintenance') {
    const maintEnd = (contractState.maintEnd || '').trim();
    return maintEnd || null;
  }
  return null;
};

const getContractAlertWindowDays = (contractState: ContractState, globalWindowDays: number): number => {
  const custom = Number(contractState.renewalAlertDays);
  if (Number.isFinite(custom) && custom > 0) return Math.round(custom);
  return globalWindowDays;
};

const formatExpiryCountdown = (daysLeft: number): string => {
  if (daysLeft < 0) return `منتهي منذ ${Math.abs(daysLeft)} يوم`;
  if (daysLeft === 0) return 'ينتهي اليوم';
  if (daysLeft === 1) return 'ينتهي غداً';
  if (daysLeft === 2) return 'ينتهي بعد يومين';
  return `متبقي ${daysLeft} يوم`;
};

const buildRenewalContractNumber = (currentNum: string): string => {
  const trimmed = (currentNum || 'RW-2026').trim();
  const match = trimmed.match(/^(.*)-R(\d+)$/i);
  if (match) {
    const nextIdx = (parseInt(match[2], 10) || 1) + 1;
    return `${match[1]}-R${nextIdx}`;
  }
  return `${trimmed}-R1`;
};

const DEFAULT_WA_SCHEDULE_CONFIG: WaScheduleConfig = {
  enabled: true,
  triggerDaysBefore: 30,
  sendTime: '09:00',
  repeatEveryDays: 7,
  templateKey: 'friendly',
};

export const ContractsView: React.FC<ContractsViewProps> = ({
  clients,
  products,
  catalog,
  onCatalogChange,
  suppliersDirectory,
  savedContracts: savedContractsProp,
  onSaveContract,
  onDeleteSavedContract,
  onCancelContractWithReversal,
  savedQuotations: savedQuotationsProp = [],
  onSaveQuotation,
  onDeleteQuotation,
  wizardTemplates: wizardTemplatesProp,
  onSaveWizardTemplate,
  onDeleteWizardTemplate,
  onRegisterProjectFromContract,
  onConvertContractToPipeline,
  incomingQuotationDraft = null,
  onClearQuotationDraft,
  onAddSupplierWithDirectory,
  initialSubTab = 'editor',
  navNonce = 0,
  contractAttachments = [],
  projects = [],
  invoices = [],
  reservedByProductId = {},
  onAddContractAttachment,
  onDeleteContractAttachment,
  energySettings,
  solarSystems = [],
  onAddClient,
  onUpdateClient,
  onAppendAuditLog,
  initialFocusQuoteId,
  onClearFocusQuoteId,
}) => {
  const { settings, updateSettings, formatMoney: formatGlobalMoney } = useAppSettings();
  const { profile } = useAuth();
  const canViewFinancials = getRolePricingPermissions(profile?.role, settings).canViewCostsAndProfit;
  const [subTab, setSubTab] = useState<ContractsSubTab>(initialSubTab);
  const lastHandledDraftNonceRef = useRef<number | null>(null);
  const cloudSyncDebounceRef = useRef<number | null>(null);
  const hasUserEditedRef = useRef<boolean>(false);
  const hasHydratedFirstCloudContractRef = useRef<boolean>(false);
  const contractPrintRef = useRef<HTMLDivElement | null>(null);
  const summaryPdfRef = useRef<HTMLDivElement | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingSummaryPdf, setIsExportingSummaryPdf] = useState(false);
  const setCatalog = onCatalogChange;

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab, navNonce]);

  const initialContract = savedContractsProp?.[0];
  const [activeContractId, setActiveContractId] = useState<string>(() => initialContract?.id || 'sc-initial');
  const [state, _setState] = useState<ContractState>(() => initialContract?.state || DEFAULT_CONTRACT_STATE);
  const setState: React.Dispatch<React.SetStateAction<ContractState>> = (action) => {
    hasUserEditedRef.current = true;
    _setState(action);
  };
  const [localFallbackContracts, setLocalFallbackContracts] = useState<SavedContract[]>(() =>
    initialContract
      ? [initialContract]
      : [{ id: 'sc-initial', updatedAt: new Date().toISOString(), state: DEFAULT_CONTRACT_STATE }]
  );
  const [localFallbackQuotations, setLocalFallbackQuotations] = useState<SavedQuotation[]>([]);
  const [localFallbackTemplates, setLocalFallbackTemplates] = useState<ContractWizardTemplate[]>(
    DEFAULT_WIZARD_TEMPLATES
  );

  const effectiveLogoUrl = settings.logoDataUrl || '';

  const savedContracts = useMemo(() => {
    if (savedContractsProp) {
      if (savedContractsProp.length > 0) return savedContractsProp;
      return [{ id: activeContractId, updatedAt: new Date().toISOString(), state }];
    }
    return localFallbackContracts;
  }, [savedContractsProp, localFallbackContracts, activeContractId, state]);

  const savedQuotations = savedQuotationsProp.length > 0 || onSaveQuotation ? savedQuotationsProp : localFallbackQuotations;

  const wizardTemplates = useMemo(() => {
    if (wizardTemplatesProp) {
      return wizardTemplatesProp.length > 0 ? wizardTemplatesProp : DEFAULT_WIZARD_TEMPLATES;
    }
    return localFallbackTemplates;
  }, [wizardTemplatesProp, localFallbackTemplates]);

  // Hydrate editor once from cloud when savedContracts arrive for the first time
  useEffect(() => {
    if (
      savedContractsProp &&
      savedContractsProp.length > 0 &&
      !hasHydratedFirstCloudContractRef.current &&
      !hasUserEditedRef.current
    ) {
      hasHydratedFirstCloudContractRef.current = true;
      setActiveContractId(savedContractsProp[0].id);
      _setState(savedContractsProp[0].state);
    }
  }, [savedContractsProp]);

  const [savedSearch, setSavedSearch] = useState('');
  const [savedFilterMode, setSavedFilterMode] = useState<
    'all' | 'draft' | 'pending_approval' | 'in_progress' | 'expiring' | 'completed' | 'canceled' | 'expired' | 'archived' | 'all_records'
  >('all');
  const [savedDateFilter, setSavedDateFilter] = useState<'all' | 'today' | '7d' | '30d' | 'year' | 'custom'>('all');
  const [savedCustomDate, setSavedCustomDate] = useState<string>('');
  const [savedEngineerFilter, setSavedEngineerFilter] = useState<string>('all');
  const [archiveSearch, setArchiveSearch] = useState('');
  const [archiveStatusFilter, setArchiveStatusFilter] = useState<'all' | 'completed' | 'canceled' | 'expired' | 'archived'>('all');

  const expiryAlertWindowDays =
    Number(settings.expiryAlertWindowDays) > 0
      ? Number(settings.expiryAlertWindowDays)
      : DEFAULT_CONTRACT_EXPIRY_ALERT_DAYS;

  const setExpiryAlertWindowDays = (days: number) => {
    const clean = Math.max(1, Math.min(180, Number(days) || DEFAULT_CONTRACT_EXPIRY_ALERT_DAYS));
    updateSettings({ expiryAlertWindowDays: clean });
  };

  const [showExpiryAlertsPanel, setShowExpiryAlertsPanel] = useState<boolean>(true);
  const [isScheduleModalOpen, setIsScheduleModalOpen] = useState<boolean>(false);

  const waScheduleConfig: WaScheduleConfig = settings.waScheduleConfig
    ? { ...DEFAULT_WA_SCHEDULE_CONFIG, ...settings.waScheduleConfig }
    : DEFAULT_WA_SCHEDULE_CONFIG;

  const setWaScheduleConfig = (
    updater: WaScheduleConfig | ((prev: WaScheduleConfig) => WaScheduleConfig)
  ) => {
    const next = typeof updater === 'function' ? updater(waScheduleConfig) : updater;
    updateSettings({ waScheduleConfig: next });
  };

  const waReminderLogs: Record<string, WaReminderLogEntry> = settings.waReminderLogs || {};

  const setWaReminderLogs = (
    updater:
      | Record<string, WaReminderLogEntry>
      | ((prev: Record<string, WaReminderLogEntry>) => Record<string, WaReminderLogEntry>)
  ) => {
    const next = typeof updater === 'function' ? updater(waReminderLogs) : updater;
    updateSettings({ waReminderLogs: next });
  };

  const [reminderDraft, setReminderDraft] = useState<{
    contractId: string;
    contractNumber: string;
    clientName: string;
    phone: string;
    expiryDate: string;
    daysLeft: number | null;
    contractTypeLabel: string;
    templateKey: 'friendly' | 'urgent' | 'maintenance';
    message: string;
  } | null>(null);
  const [reminderCopied, setReminderCopied] = useState(false);
  const [waShareDraft, setWaShareDraft] = useState<{
    contractId: string;
    contractState: ContractState;
    phone: string;
    introNote?: string;
    mode?: 'image' | 'table';
  } | null>(null);

  // Quick Add Bar & Filter State
  const [quickEqId, setQuickEqId] = useState<string>(() => catalog[0]?.id || '');
  const [quickQty, setQuickQty] = useState<number>(1);
  const [quickSupId, setQuickSupId] = useState<string>(() => catalog[0]?.suppliers[0]?.supplierId || '');
  const [quickEqSearch, setQuickEqSearch] = useState<string>('');
  const [clientQuickSearch, setClientQuickSearch] = useState<string>('');

  // Stepper & Safe Delete Confirmation State
  const [confirmDeleteContractId, setConfirmDeleteContractId] = useState<string | null>(null);
  const [pendingDeleteContract, setPendingDeleteContract] = useState<SavedContract | null>(null);
  const [pendingCardAction, setPendingCardAction] = useState<{
    type: 'pdf' | 'print';
    contractId: string;
  } | null>(null);
  const [editorMobilePane, setEditorMobilePane] = useState<'form' | 'preview'>('form');
  const [editorStep, setEditorStep] = useState<1 | 2 | 3 | 4>(1);
  const [selectedPresetSystemId, setSelectedPresetSystemId] = useState<string>('');

  const filteredQuickCatalog = useMemo(() => {
    const q = quickEqSearch.trim().toLowerCase();
    if (!q) return catalog;
    return catalog.filter(
      (eq) => eq.name.toLowerCase().includes(q) || eq.category.toLowerCase().includes(q)
    );
  }, [catalog, quickEqSearch]);

  const filteredClientsForContract = useMemo(() => {
    const q = clientQuickSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
    );
  }, [clients, clientQuickSearch]);

  // Catalog Modal & Preview state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [catalogFilter, setCatalogFilter] = useState<string>('ALL');
  const [catalogSearch, setCatalogSearch] = useState<string>('');
  const [previewZoom, setPreviewZoom] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth < 640 ? 0.45 : 0.85
  );
  const [showProfitBox, setShowProfitBox] = useState<boolean>(true);
  const effectiveShowProfitBox = canViewFinancials && showProfitBox;
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // New Equipment Form state
  const [newEqCategory, setNewEqCategory] = useState('ألواح شمسية');
  const [newEqName, setNewEqName] = useState('');
  const [newEqWarranty, setNewEqWarranty] = useState('5 سنوات');
  const [newEqPowerType, setNewEqPowerType] = useState<PowerType>('none');
  const [newEqPower, setNewEqPower] = useState<number>(0);
  const [newEqSupplierVal, setNewEqSupplierVal] = useState<string>(suppliersDirectory[0]?.id || '__NEW__');
  const [newEqCost, setNewEqCost] = useState<number>(1000);
  const [inlineSupCompany, setInlineSupCompany] = useState('');
  const [inlineSupPerson, setInlineSupPerson] = useState('');
  const [inlineSupTerm, setInlineSupTerm] = useState<PaymentTermType>('cheque');
  const [inlineSupDays, setInlineSupDays] = useState<number>(60);

  // Payment Recording UI State
  const [showRecordPaymentForm, setShowRecordPaymentForm] = useState(false);
  const [newPaymentAmount, setNewPaymentAmount] = useState<string>('');
  const [newPaymentDate, setNewPaymentDate] = useState<string>(() => formatLocalIso(new Date()));
  const [newPaymentMethod, setNewPaymentMethod] = useState<ContractPaymentRecord['method']>('cash');
  const [newPaymentMilestoneId, setNewPaymentMilestoneId] = useState<string>('');
  const [newPaymentRef, setNewPaymentRef] = useState<string>('');
  const [newPaymentNotes, setNewPaymentNotes] = useState<string>('');

  const effectiveReservedForActiveContract = useMemo(() => {
    if (savedContractsProp && savedContractsProp.length > 0) {
      return computeReservedQtyByProductId(
        savedContractsProp,
        projects,
        catalog,
        products,
        activeContractId
      );
    }
    const activeResMap: Record<string, number> = {};
    const currentContract = savedContracts.find((c) => c.id === activeContractId);
    if (currentContract?.state) {
      const currentRecords =
        currentContract.state.inventoryReservations &&
        currentContract.state.inventoryReservations.length > 0
          ? currentContract.state.inventoryReservations.filter((r) => r.status === 'reserved')
          : buildContractReservationsForState(
              currentContract.id,
              currentContract.state,
              products,
              catalog,
              'reserved'
            );
      for (const rec of currentRecords) {
        activeResMap[rec.productId] = (activeResMap[rec.productId] || 0) + (Number(rec.quantity) || 0);
      }
    }
    const result: Record<string, number> = {};
    Object.entries(reservedByProductId).forEach(([pid, total]) => {
      const rem = Math.max(0, (Number(total) || 0) - (activeResMap[pid] || 0));
      if (rem > 0) result[pid] = rem;
    });
    return result;
  }, [savedContractsProp, savedContracts, projects, catalog, products, activeContractId, reservedByProductId]);

  const selectedWarehouseQtyMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const line of state.selectedWarehouseProducts || []) {
      if (line.productId) {
        map[line.productId] = (map[line.productId] || 0) + (Number(line.qty) || 0);
      }
    }
    return map;
  }, [state.selectedWarehouseProducts]);

  const persistContractRecord = (saved: SavedContract) => {
    const hasConsumed = saved.state.inventoryReservations?.some((r) => r.status === 'consumed');
    const nextResStatus: 'reserved' | 'released' | 'consumed' =
      saved.state.contractStatus === 'canceled'
        ? 'released'
        : saved.state.executionStage === 'completed' || hasConsumed
        ? 'consumed'
        : 'reserved';
    const syncedReservations =
      nextResStatus === 'consumed' &&
      saved.state.inventoryReservations &&
      saved.state.inventoryReservations.length > 0
        ? saved.state.inventoryReservations.map((r) => ({ ...r, status: 'consumed' as const }))
        : buildContractReservationsForState(
            saved.id,
            saved.state,
            products,
            catalog,
            nextResStatus
          );

    const enriched: SavedContract = {
      ...saved,
      state: {
        ...saved.state,
        inventoryReservations: syncedReservations,
      },
    };

    if (onSaveContract) {
      onSaveContract(enriched);
    } else {
      setLocalFallbackContracts((prev) => {
        const idx = prev.findIndex((c) => c.id === enriched.id);
        return idx >= 0 ? prev.map((c, i) => (i === idx ? enriched : c)) : [enriched, ...prev];
      });
    }
  };

  const pendingAutoSaveRef = useRef<{ id: string; state: ContractState } | null>(null);
  const persistContractRecordRef = useRef(persistContractRecord);
  persistContractRecordRef.current = persistContractRecord;

  const flushPendingContractSave = () => {
    if (cloudSyncDebounceRef.current) {
      window.clearTimeout(cloudSyncDebounceRef.current);
      cloudSyncDebounceRef.current = null;
    }
    const pending = pendingAutoSaveRef.current;
    if (pending) {
      pendingAutoSaveRef.current = null;
      persistContractRecordRef.current({
        id: pending.id,
        updatedAt: new Date().toISOString(),
        state: pending.state,
      });
    }
  };

  // Auto-save edits of the active contract to Firestore (via App.tsx) with debounce
  useEffect(() => {
    if (!hasUserEditedRef.current) return;
    pendingAutoSaveRef.current = { id: activeContractId, state };
    if (cloudSyncDebounceRef.current) {
      window.clearTimeout(cloudSyncDebounceRef.current);
    }
    cloudSyncDebounceRef.current = window.setTimeout(() => {
      cloudSyncDebounceRef.current = null;
      const pending = pendingAutoSaveRef.current;
      pendingAutoSaveRef.current = null;
      if (pending) {
        persistContractRecordRef.current({
          id: pending.id,
          updatedAt: new Date().toISOString(),
          state: pending.state,
        });
      }
    }, 650);
    return () => {
      if (cloudSyncDebounceRef.current) {
        window.clearTimeout(cloudSyncDebounceRef.current);
        cloudSyncDebounceRef.current = null;
      }
    };
  }, [state, activeContractId]);

  // Flush any pending unsaved contract edit if user switches tabs or closes the browser
  useEffect(() => {
    const onPageHide = () => flushPendingContractSave();
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('beforeunload', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('beforeunload', onPageHide);
      flushPendingContractSave();
    };
  }, []);

  // Keep quickSupId synced with selected quickEqId
  useEffect(() => {
    const eq = catalog.find((e) => e.id === quickEqId);
    if (eq && eq.suppliers.length > 0) {
      if (!eq.suppliers.some((s) => s.supplierId === quickSupId)) {
        setQuickSupId(eq.suppliers[0].supplierId);
      }
    } else if (catalog.length > 0 && !eq) {
      setQuickEqId(catalog[0].id);
      setQuickSupId(catalog[0].suppliers[0]?.supplierId || '');
    }
  }, [quickEqId, catalog, quickSupId]);

  const findLinkedProduct = (eq: ContractEquipmentItem): Product | undefined => {
    if (eq.linkedProductId) {
      const exact = products.find((p) => p.id === eq.linkedProductId);
      if (exact) return exact;
    }
    const eqNorm = eq.name.toLowerCase();
    return products.find((p) => {
      const pName = p.name.toLowerCase();
      const pModel = p.model.toLowerCase();
      return (pModel.length >= 3 && eqNorm.includes(pModel)) || eqNorm.includes(pName) || pName.includes(eqNorm);
    });
  };

  const mapWarehouseCategoryToContractCategory = (cat: Product['category']): string => {
    switch (cat) {
      case 'panels':
        return 'ألواح شمسية';
      case 'wind':
        return 'طاقة الرياح';
      case 'inverters':
        return 'عواكس (Inverters)';
      case 'batteries':
        return 'بطاريات (BESS)';
      case 'breakers':
      case 'cables':
        return 'قواطع وحماية';
      default:
        return 'هياكل وتركيب';
    }
  };

  const handleSyncWarehouseToCatalog = () => {
    const existingLinkedIds = new Set(
      catalog.map((c) => c.linkedProductId || findLinkedProduct(c)?.id).filter(Boolean)
    );
    const missing = products.filter((p) => !existingLinkedIds.has(p.id));
    if (missing.length === 0) {
      showNotice('جميع أصناف المستودع مربوطة ومزامنة بالفعل في كتالوج العقود.');
      return;
    }

    const addedItems: ContractEquipmentItem[] = missing.map((p) => {
      const matchedSup =
        suppliersDirectory.find((s) => p.supplierName.includes(s.name) || (s.companyName && p.supplierName.includes(s.companyName))) ||
        suppliersDirectory[0];
      const inferPower = (): { power: number; powerType: PowerType } => {
        if (p.category === 'panels') {
          const m = p.name.match(/(\d{3,4})\s*(w|واط)/i);
          return { power: m ? Number(m[1]) : 550, powerType: 'solar_w' };
        }
        if (p.category === 'inverters') {
          const m = p.name.match(/(\d+(?:\.\d+)?)\s*(kw|كيلو)/i);
          return { power: m ? Number(m[1]) : 10, powerType: 'inverter_kw' };
        }
        if (p.category === 'wind') {
          const m = p.name.match(/(\d+(?:\.\d+)?)\s*(kw|كيلو)/i);
          return { power: m ? Number(m[1]) : 3, powerType: 'wind_kw' };
        }
        return { power: 0, powerType: 'none' };
      };
      const { power, powerType } = inferPower();
      return {
        id: `eq-prod-${p.id}`,
        category: mapWarehouseCategoryToContractCategory(p.category),
        name: `${p.name}${p.brand ? ` (${p.brand})` : ''}`,
        warranty: p.category === 'panels' ? '25 سنة إنتاجية / 12 سنة مصنعية' : '5 سنوات',
        power,
        powerType,
        linkedProductId: p.id,
        suppliers: [
          {
            supplierId: matchedSup?.id || 'sup-default',
            name: p.supplierName || matchedSup?.name || 'مورد المستودع',
            cost: p.supplierPrice || p.costPrice,
            term: matchedSup?.term || 'credit',
            days: matchedSup?.days || 30,
          },
        ],
      };
    });

    setCatalog((prev) => [...addedItems, ...prev]);
    showNotice(`تم استيراد ومزامنة ${addedItems.length} صنف جديد من المستودع إلى كتالوج العقود.`);
  };

  // Convert incoming quotation draft into an editable Contract
  useEffect(() => {
    if (!incomingQuotationDraft || lastHandledDraftNonceRef.current === incomingQuotationDraft.nonce) return;
    lastHandledDraftNonceRef.current = incomingQuotationDraft.nonce;

    const newCatalogAdditions: ContractEquipmentItem[] = [];
    const marginRatio = Math.max(0, energySettings?.profitRules?.targetMarginPercent ?? 18) / 100;
    const selectedFromQuote = incomingQuotationDraft.items.map((qi) => {
      const found = catalog.find(
        (c) =>
          c.id === qi.productId ||
          c.linkedProductId === qi.productId ||
          findLinkedProduct(c)?.id === qi.productId ||
          c.name.trim().toLowerCase() === qi.name.trim().toLowerCase()
      );
      if (found) {
        return {
          eqId: found.id,
          qty: Math.max(1, Number(qi.qty) || 1),
          supplierId: found.suppliers[0]?.supplierId || '',
        };
      }
      const prod = products.find((p) => p.id === qi.productId);
      const inferCategoryFromName = (itemName: string): string => {
        const t = itemName.toLowerCase();
        if (t.includes('لوح') || t.includes('jinko') || t.includes('solar')) return 'ألواح شمسية';
        if (t.includes('انفرتر') || t.includes('عاكس') || t.includes('deye sun-')) return 'عواكس (Inverters)';
        if (t.includes('بطار') || t.includes('kwh') || t.includes('bos-g') || t.includes('gb-l')) return 'بطاريات (BESS)';
        if (t.includes('قاطع') || t.includes('حماية') || t.includes('bms') || t.includes('spd')) return 'قواطع وحماية';
        return 'هياكل وتركيب';
      };
      const newEqId = `eq-qt-${qi.productId}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const wattMatch = qi.name.match(/(\d{3,4})\s*w/i);
      const kwMatch = qi.name.match(/(\d+(?:\.\d+)?)\s*kw\b/i);
      const createdEq: ContractEquipmentItem = {
        id: newEqId,
        category: prod ? mapWarehouseCategoryToContractCategory(prod.category) : inferCategoryFromName(qi.name),
        name: qi.name,
        warranty: '5 سنوات',
        power: wattMatch ? Number(wattMatch[1]) : kwMatch ? Number(kwMatch[1]) : 0,
        powerType: wattMatch ? 'solar_w' : kwMatch ? 'inverter_kw' : 'none',
        voltageClass: incomingQuotationDraft.voltageClass,
        linkedProductId: prod?.id,
        suppliers: [
          {
            supplierId: suppliersDirectory[0]?.id || 'sup-default',
            name: prod?.supplierName || suppliersDirectory[0]?.name || 'مورد',
            cost:
              prod?.supplierPrice ||
              prod?.costPrice ||
              Number((qi.price / (1 + marginRatio)).toFixed(2)),
            term: 'credit',
            days: 30,
          },
        ],
      };
      newCatalogAdditions.push(createdEq);
      return {
        eqId: newEqId,
        qty: Math.max(1, Number(qi.qty) || 1),
        supplierId: createdEq.suppliers[0].supplierId,
      };
    });

    if (newCatalogAdditions.length > 0) {
      setCatalog((prev) => [...newCatalogAdditions, ...prev]);
    }

    const newContractNum = generateUniqueContractNumber(savedContracts);
    const totalIls = Number(incomingQuotationDraft.totalAmountIls) || 0;
    const todayIso = new Date().toISOString().split('T')[0];
    const initialSchedule = buildContractPaymentSchedule({
      contractTotal: Number(totalIls.toFixed(2)),
      baseDateIso: todayIso,
      preset: '50_50',
    });
    const draftNotes = [
      incomingQuotationDraft.stringConfig ? `توزيع الألواح والسلاسل: ${incomingQuotationDraft.stringConfig}` : '',
      incomingQuotationDraft.accessoriesSummary ? `ملخص الإكسسوارات: ${incomingQuotationDraft.accessoriesSummary}` : '',
      incomingQuotationDraft.notes || '',
    ]
      .filter(Boolean)
      .join('\n');

    const nextState: ContractState = {
      ...DEFAULT_CONTRACT_STATE,
      contractType: 'turnkey',
      currency: 'ILS',
      contractNumber: newContractNum,
      contractDate: todayIso,
      clientName: incomingQuotationDraft.clientName,
      clientId: incomingQuotationDraft.clientId || '',
      clientPhone: incomingQuotationDraft.clientPhone || '',
      clientAddress: incomingQuotationDraft.clientAddress || 'الخليل - فلسطين',
      voltageClass: incomingQuotationDraft.voltageClass,
      targetMarginPercent: energySettings?.profitRules?.targetMarginPercent ?? DEFAULT_CONTRACT_STATE.targetMarginPercent,
      contractTotal: Number(totalIls.toFixed(2)),
      taxMode: incomingQuotationDraft.taxMode === 'exclusive' ? 'exclusive' : 'inclusive',
      downPayment: initialSchedule[0]?.amount ?? Number((totalIls * 0.5).toFixed(2)),
      installmentsCount: Math.max(1, initialSchedule.length - 1),
      paymentSchedulePreset: '50_50',
      paymentMilestones: initialSchedule,
      paymentHistory: [],
      clientNeedsSummary: incomingQuotationDraft.projectName,
      customTerms: draftNotes || DEFAULT_CONTRACT_STATE.customTerms,
      selectedItems: selectedFromQuote,
      contractStatus: 'active',
      executionStage: 'new',
      quotationId: incomingQuotationDraft.quotationId,
      quotationNumber: incomingQuotationDraft.quotationNumber,
      quotationVersion: incomingQuotationDraft.quotationVersion,
      archivedAt: undefined,
    };

    const newId = `sc-${Date.now()}`;
    setActiveContractId(newId);
    setState(nextState);
    persistContractRecord({ id: newId, updatedAt: new Date().toISOString(), state: nextState });
    setSubTab('editor');
    showNotice(`تم تحويل توصية مركز الطاقة الذكي لـ "${incomingQuotationDraft.clientName}" إلى مسودة عقد رقم ${newContractNum}.`);
    onClearQuotationDraft?.();
  }, [incomingQuotationDraft]);

  const showNotice = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => setStatusMessage(null), 4000);
  };

  const handleExportContractPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const safeNum = (state.contractNumber || 'contract').replace(/[^0-9A-Za-z\u0600-\u06FF_-]/g, '_');
      const savedName = await exportA4PagesToPdf(contractPrintRef.current, `rawafid-contract-${safeNum}.pdf`, {
        pageSelector: '.contract-a4-page',
      });
      showNotice(`تم تصدير العقد بصيغة PDF على الورق الرسمي للشركة (${savedName}).`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر إنشاء ملف PDF.';
      showNotice(message);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleTriggerSavedCardAction = (sc: SavedContract, type: 'pdf' | 'print') => {
    hasUserEditedRef.current = false;
    setActiveContractId(sc.id);
    _setState(sc.state);
    setSubTab('editor');
    setPendingCardAction({ type, contractId: sc.id });
  };

  useEffect(() => {
    if (!pendingCardAction) return;
    if (subTab !== 'editor' || activeContractId !== pendingCardAction.contractId) return;
    const actionType = pendingCardAction.type;
    const timer = window.setTimeout(() => {
      setPendingCardAction(null);
      if (actionType === 'print') {
        window.print();
      } else {
        void handleExportContractPdf();
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [pendingCardAction, subTab, activeContractId]);

  const handleExportSelectedContractSummaryPdf = async () => {
    if (isExportingSummaryPdf) return;
    setIsExportingSummaryPdf(true);
    try {
      const safeNum = (state.contractNumber || 'contract').replace(/[^0-9A-Za-z\u0600-\u06FF_-]/g, '_');
      const savedName = await exportA4PagesToPdf(
        summaryPdfRef.current,
        `rawafid-contract-details-${safeNum}.pdf`,
        { pageSelector: '.contract-summary-a4-page' }
      );
      showNotice(`تم تصدير تفاصيل العقد المختار إلى ملف PDF مهني (${savedName}).`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر تصدير بطاقة تفاصيل العقد PDF.';
      showNotice(message);
    } finally {
      setIsExportingSummaryPdf(false);
    }
  };

  const formatMoney = (amount: number, currency: ContractCurrencyCode = state.currency) => {
    const sym = CONTRACT_CURRENCY_META[currency].symbol;
    return `${Number(amount || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${sym}`;
  };

  const updateField = <K extends keyof ContractState>(key: K, val: ContractState[K]) => {
    setState((prev) => ({ ...prev, [key]: val }));
  };

  const handleSwitchContractType = (nextType: ContractType) => {
    setState((prev) => {
      if (nextType === 'supply') {
        const filteredItems = prev.selectedItems.filter((it) => {
          const eq = catalog.find((c) => c.id === it.eqId);
          return !eq?.category.includes('هياكل');
        });
        return {
          ...prev,
          contractType: 'supply',
          isCompanionMaintenance: false,
          maintenanceReason: undefined,
          freeMaintMonths: 0,
          mountingSurface: 'supply_only',
          includeAppendix2: false,
          laborCost: 0,
          selectedItems: filteredItems,
          executionDays: prev.executionDays || 3,
        };
      }
      if (nextType === 'turnkey') {
        const instDate = prev.installationDate || prev.contractDate;
        const freeM = prev.freeMaintMonths === 12 ? 12 : 6;
        const maintEndEmbedded = addMonthsIso(instDate, freeM);
        const maintRenewEmbedded = addDaysIso(maintEndEmbedded, -30);
        const surf: ContractMountingSurface =
          prev.mountingSurface && prev.mountingSurface !== 'supply_only' ? prev.mountingSurface : 'concrete_roof';
        const counts = extractPanelAndSystemCounts(prev.selectedItems, catalog);
        const autoApp2 =
          prev.appendix2Items && prev.appendix2Items.length > 0
            ? prev.appendix2Items
            : calculateSteelAndAccessories({
                panelCount: counts.panelCount,
                inverterKw: counts.inverterKw,
                windKw: counts.windKw,
                batteryCount: counts.batteryCount,
                mountingSurface: surf,
                cableDistanceMeters: prev.cableDistanceMeters ?? 20,
                currency: prev.currency,
                ilsPerUsd: settings.ilsPerUsd,
                ilsPerJod: settings.ilsPerJod,
              });
        const autoLabor =
          prev.laborCost && prev.laborCost > 0
            ? prev.laborCost
            : estimateLaborCost({
                panelCount: counts.panelCount,
                inverterKw: counts.inverterKw,
                batteryCount: counts.batteryCount,
                windKw: counts.windKw,
                mountingSurface: surf,
                contractType: 'turnkey',
                currency: prev.currency,
                ilsPerUsd: settings.ilsPerUsd,
                ilsPerJod: settings.ilsPerJod,
              });
        return {
          ...prev,
          contractType: 'turnkey',
          isCompanionMaintenance: false,
          maintenanceReason: undefined,
          installationDate: instDate,
          freeMaintMonths: freeM,
          annualMaintFee: prev.annualMaintFee || 1800,
          executionDays: prev.executionDays || 10,
          mountingSurface: surf,
          includeAppendix2: true,
          appendix2Items: autoApp2,
          laborCost: autoLabor,
          maintStart: instDate,
          maintEnd: maintEndEmbedded,
          maintRenew: maintRenewEmbedded,
        };
      }
      const nextReason: MaintenanceReason = prev.maintenanceReason || 'renewal';
      const dates = recalcMaintDates(prev.maintStart || prev.contractDate, 0);
      return {
        ...prev,
        contractType: 'maintenance',
        isCompanionMaintenance: false,
        maintenanceReason: nextReason,
        linkedInstallContract: nextReason === 'renewal' ? prev.linkedInstallContract || '' : '',
        freeMaintMonths: 0,
        visitsPerYear: prev.visitsPerYear || 4,
        includeAppendix2: false,
        laborCost: 0,
        expiryDate: dates.maintEnd,
        ...dates,
      };
    });
    if (nextType === 'supply') {
      showNotice('تم التحويل إلى عقد شراء وتوريد بدون تركيب (تم استبعاد بنود الهياكل والتركيب).');
    }
  };

  const systemCounts = useMemo(
    () => extractPanelAndSystemCounts(state.selectedItems, catalog),
    [state.selectedItems, catalog]
  );

  const effectiveSurface: ContractMountingSurface = useMemo(() => {
    if (state.contractType === 'supply') return 'supply_only';
    if (state.mountingSurface && state.mountingSurface !== 'supply_only') return state.mountingSurface;
    return 'concrete_roof';
  }, [state.contractType, state.mountingSurface]);

  const appendix2Lines = useMemo(() => {
    if (state.appendix2Items && state.appendix2Items.length > 0) return state.appendix2Items;
    if (state.contractType === 'turnkey' && effectiveSurface !== 'supply_only') {
      return calculateSteelAndAccessories({
        panelCount: systemCounts.panelCount,
        inverterKw: systemCounts.inverterKw,
        windKw: systemCounts.windKw,
        batteryCount: systemCounts.batteryCount,
        mountingSurface: effectiveSurface,
        cableDistanceMeters: state.cableDistanceMeters ?? 20,
        currency: state.currency,
        ilsPerUsd: settings.ilsPerUsd,
        ilsPerJod: settings.ilsPerJod,
      });
    }
    return [];
  }, [
    state.appendix2Items,
    state.contractType,
    effectiveSurface,
    systemCounts,
    state.cableDistanceMeters,
    state.currency,
    settings.ilsPerUsd,
    settings.ilsPerJod,
  ]);

  const hasBundleMountInApp1 = useMemo(
    () => state.selectedItems.some((i) => i.eqId === 'eq-mount-struct'),
    [state.selectedItems]
  );

  const showAppendix2InPrint =
    (state.contractType === 'turnkey' ? state.includeAppendix2 !== false : Boolean(state.includeAppendix2)) &&
    appendix2Lines.length > 0;

  const pricingSummary = useMemo(
    () =>
      calculateContractPricingSummary({
        selectedItems: state.selectedItems,
        catalog,
        appendix2Items: appendix2Lines,
        includeAppendix2Cost: showAppendix2InPrint && !hasBundleMountInApp1,
        laborCost: state.contractType === 'turnkey' ? state.laborCost ?? 0 : 0,
        targetMarginPercent: state.targetMarginPercent ?? 18,
        taxMode: state.taxMode,
        clientCashPercent: state.clientCashPercent ?? 50,
        installmentsCount: state.installmentsCount,
        currentContractTotal: state.contractTotal,
      }),
    [
      state.selectedItems,
      catalog,
      appendix2Lines,
      showAppendix2InPrint,
      hasBundleMountInApp1,
      state.contractType,
      state.laborCost,
      state.targetMarginPercent,
      state.taxMode,
      state.clientCashPercent,
      state.installmentsCount,
      state.contractTotal,
    ]
  );

  const productionEstimate = useMemo(
    () => estimateSolarProduction(systemCounts.solarKwp, state.currency, settings.ilsPerUsd, settings.ilsPerJod),
    [systemCounts.solarKwp, state.currency, settings.ilsPerUsd, settings.ilsPerJod]
  );

  const metrics = useMemo(
    () => ({
      inverterKw: systemCounts.inverterKw,
      solarKwp: systemCounts.solarKwp,
      windKw: systemCounts.windKw,
      batteryKwh: systemCounts.batteryKwh,
      panelCount: systemCounts.panelCount,
      cashOnlyCost: pricingSummary.equipmentCashCost,
      deferredCost: pricingSummary.equipmentChequeCost,
      accessoriesCost: pricingSummary.accessoriesTotalCost,
      laborCost: pricingSummary.laborCost,
      totalCost: pricingSummary.totalProjectCost,
      netProfit: pricingSummary.expectedMarginAmount,
    }),
    [systemCounts, pricingSummary]
  );

  const smartPricing: ContractSmartPricingResult = useMemo(
    () =>
      computeSmartContractPricing({
        panelCount:
          state.panelCountOverride !== undefined ? state.panelCountOverride : systemCounts.panelCount,
        selectedWarehouseProducts: state.selectedWarehouseProducts || [],
        steelMountingCost: state.steelMountingCost,
        breakersAccessoriesCost: state.breakersAccessoriesCost ?? 0,
        additionalCosts: state.additionalCosts ?? 0,
        paymentMethod: state.pricingPaymentMethod || 'cash',
        priceMode: state.priceMode || 'auto',
        manualFinalPrice: state.contractTotal,
        defaultProfitOverride: state.defaultProfitOverride,
        currency: state.currency,
        ilsPerUsd: settings.ilsPerUsd,
        ilsPerJod: settings.ilsPerJod,
      }),
    [
      state.panelCountOverride,
      systemCounts.panelCount,
      state.selectedWarehouseProducts,
      state.steelMountingCost,
      state.breakersAccessoriesCost,
      state.additionalCosts,
      state.pricingPaymentMethod,
      state.priceMode,
      state.contractTotal,
      state.defaultProfitOverride,
      state.currency,
      settings.ilsPerUsd,
      settings.ilsPerJod,
    ]
  );

  const activePaymentSummary = useMemo(
    () => recalculateContractMilestonesAndSummary(state),
    [state]
  );

  const handleApplyPaymentSchedulePreset = (preset: ContractPaymentPreset, contractTotalValue: number) => {
    setState((prev) => {
      const generated = buildContractPaymentSchedule({
        contractTotal: contractTotalValue,
        baseDateIso: prev.contractDate || formatLocalIso(new Date()),
        preset,
        existingMilestones: prev.paymentMilestones,
      });
      const recalced = recalculateContractMilestonesAndSummary({
        ...prev,
        contractTotal: contractTotalValue,
        paymentMilestones: generated,
      });
      const firstAmt = recalced.milestones[0]?.amount ?? 0;
      const nonDownCount = Math.max(0, recalced.milestones.length - 1);
      return {
        ...prev,
        paymentSchedulePreset: preset,
        paymentMilestones: recalced.milestones,
        downPayment: firstAmt,
        installmentsCount: nonDownCount,
        paymentNotes: recalced.milestones
          .map((m) => `${m.title}: ${m.percentage}% (${m.amount.toLocaleString()} ${CONTRACT_CURRENCY_META[prev.currency].symbol})`)
          .join(' | '),
      };
    });
  };

  const handleUpdateMilestoneRow = (
    msId: string,
    patch: Partial<ContractPaymentMilestone>,
    contractTotalValue: number
  ) => {
    setState((prev) => {
      const baseMilestones =
        prev.paymentMilestones && prev.paymentMilestones.length > 0
          ? prev.paymentMilestones
          : buildContractPaymentSchedule({
              contractTotal: contractTotalValue,
              baseDateIso: prev.contractDate || formatLocalIso(new Date()),
              preset: prev.paymentSchedulePreset || '50_50',
            });
      const nextList = baseMilestones.map((m) => {
        if (m.id !== msId) return m;
        const nextRow = { ...m, ...patch };
        if (patch.percentage !== undefined && contractTotalValue > 0 && patch.amount === undefined) {
          nextRow.amount = Number(((contractTotalValue * Math.max(0, patch.percentage)) / 100).toFixed(2));
        } else if (patch.amount !== undefined && contractTotalValue > 0 && patch.percentage === undefined) {
          nextRow.percentage = Number(((Math.max(0, patch.amount) / contractTotalValue) * 100).toFixed(1));
        }
        return nextRow;
      });
      const recalced = recalculateContractMilestonesAndSummary({
        ...prev,
        contractTotal: contractTotalValue,
        paymentMilestones: nextList,
      });
      return {
        ...prev,
        paymentSchedulePreset: 'custom',
        paymentMilestones: recalced.milestones,
        downPayment: recalced.milestones[0]?.amount ?? prev.downPayment,
        installmentsCount: Math.max(0, recalced.milestones.length - 1),
      };
    });
  };

  const handleAddCustomMilestone = (contractTotalValue: number) => {
    setState((prev) => {
      const existing = prev.paymentMilestones || [];
      const currentPctSum = existing.reduce((s, m) => s + (Number(m.percentage) || 0), 0);
      const remPct = Math.max(0, Number((100 - currentPctSum).toFixed(1)));
      const remAmount = Number(((contractTotalValue * remPct) / 100).toFixed(2));
      const nextRow: ContractPaymentMilestone = {
        id: `cms-${Date.now()}-${existing.length + 1}`,
        title: `دفعة رقم ${existing.length + 1}`,
        percentage: remPct,
        amount: remAmount,
        dueDate: addMonthsIso(prev.contractDate || formatLocalIso(new Date()), existing.length),
        status: 'unpaid',
        paidAmount: 0,
      };
      const recalced = recalculateContractMilestonesAndSummary({
        ...prev,
        contractTotal: contractTotalValue,
        paymentMilestones: [...existing, nextRow],
      });
      return {
        ...prev,
        paymentSchedulePreset: 'custom',
        paymentMilestones: recalced.milestones,
        installmentsCount: Math.max(0, recalced.milestones.length - 1),
      };
    });
  };

  const handleRemoveCustomMilestone = (msId: string, contractTotalValue: number) => {
    setState((prev) => {
      const filtered = (prev.paymentMilestones || []).filter((m) => m.id !== msId);
      const recalced = recalculateContractMilestonesAndSummary({
        ...prev,
        contractTotal: contractTotalValue,
        paymentMilestones: filtered,
      });
      return {
        ...prev,
        paymentSchedulePreset: 'custom',
        paymentMilestones: recalced.milestones,
        downPayment: recalced.milestones[0]?.amount ?? prev.downPayment,
        installmentsCount: Math.max(0, recalced.milestones.length - 1),
      };
    });
  };

  const handleRecordContractPayment = () => {
    const amount = Number(newPaymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      showNotice('يرجى إدخال مبلغ دفعة صحيح أكبر من صفر.');
      return;
    }
    const record: ContractPaymentRecord = {
      id: `cpay-${Date.now()}`,
      date: newPaymentDate || formatLocalIso(new Date()),
      amount: Number(amount.toFixed(2)),
      method: newPaymentMethod,
      milestoneId: newPaymentMilestoneId || undefined,
      reference: newPaymentRef.trim() || undefined,
      notes: newPaymentNotes.trim() || undefined,
    };
    setState((prev) => {
      const nextHistory = [record, ...(prev.paymentHistory || [])];
      const recalced = recalculateContractMilestonesAndSummary({
        ...prev,
        paymentHistory: nextHistory,
      });
      return {
        ...prev,
        paymentHistory: nextHistory,
        paymentMilestones: recalced.milestones,
      };
    });
    setNewPaymentAmount('');
    setNewPaymentRef('');
    setNewPaymentNotes('');
    setNewPaymentMilestoneId('');
    setShowRecordPaymentForm(false);
    showNotice(`تم تسجيل دفعة مالية بقيمة ${formatMoney(amount)} وتحديث حالة الجدول.`);
  };

  const handleDeleteContractPayment = (paymentId: string) => {
    setState((prev) => {
      const nextHistory = (prev.paymentHistory || []).filter((p) => p.id !== paymentId);
      const recalced = recalculateContractMilestonesAndSummary({
        ...prev,
        paymentHistory: nextHistory,
      });
      return {
        ...prev,
        paymentHistory: nextHistory,
        paymentMilestones: recalced.milestones,
      };
    });
    showNotice('تم حذف قيد الدفعة وإعادة احتساب المستحقات.');
  };

  const applySmartPricingUpdate = (patch: Partial<ContractState>, syncContractTotal = true) => {
    setState((prev) => {
      const next: ContractState = { ...prev, ...patch };
      const computed = computeSmartContractPricing({
        panelCount:
          next.panelCountOverride !== undefined ? next.panelCountOverride : systemCounts.panelCount,
        selectedWarehouseProducts: next.selectedWarehouseProducts || [],
        steelMountingCost: next.steelMountingCost,
        breakersAccessoriesCost: next.breakersAccessoriesCost ?? 0,
        additionalCosts: next.additionalCosts ?? 0,
        paymentMethod: next.pricingPaymentMethod || 'cash',
        priceMode: next.priceMode || 'auto',
        manualFinalPrice: next.contractTotal,
        defaultProfitOverride: next.defaultProfitOverride,
        currency: next.currency,
        ilsPerUsd: settings.ilsPerUsd,
        ilsPerJod: settings.ilsPerJod,
      });
      const resolvedTotal =
        syncContractTotal && computed.priceMode === 'auto'
          ? computed.finalPrice
          : next.contractTotal;
      return {
        ...next,
        contractTotal: resolvedTotal,
        smartPricingSnapshot: {
          ...computed,
          finalPrice: resolvedTotal,
          profitValue: Number((resolvedTotal - computed.totalCost).toFixed(2)),
          netProfit: Number((resolvedTotal - computed.totalCost).toFixed(2)),
          profitMarginPercent:
            resolvedTotal > 0
              ? Number((((resolvedTotal - computed.totalCost) / resolvedTotal) * 100).toFixed(1))
              : 0,
        },
      };
    });
  };

  const handleAddSmartWarehouseProduct = (productId: string, qtyArg: number = 1) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) return;
    const qty = Math.max(1, Number(qtyArg) || 1);
    const availability = getProductAvailability(prod, effectiveReservedForActiveContract);
    const currentLines = state.selectedWarehouseProducts || [];
    const exists = currentLines.find((l) => l.productId === prod.id);
    const requestedTotal = (exists?.qty || 0) + qty;
    if (requestedTotal > availability.availableQty) {
      showNotice('الكمية المطلوبة أكبر من الكمية المتوفرة بالمستودع.');
      return;
    }

    const unitSelling = Number(
      convertIlsToContractCurrency(
        Number(prod.sellingPrice) || 0,
        state.currency,
        settings.ilsPerUsd,
        settings.ilsPerJod
      ).toFixed(2)
    );
    const unitCost = Number(
      convertIlsToContractCurrency(
        Number(prod.costPrice || prod.supplierPrice) || 0,
        state.currency,
        settings.ilsPerUsd,
        settings.ilsPerJod
      ).toFixed(2)
    );
    const nextLines: ContractWarehouseProductLine[] = exists
      ? currentLines.map((l) =>
          l.productId === prod.id
            ? { ...l, qty: l.qty + qty, unitSellingPrice: unitSelling, unitCostPrice: unitCost }
            : l
        )
      : [
          ...currentLines,
          {
            productId: prod.id,
            name: prod.name,
            unit: prod.unit || 'قطعة',
            qty,
            unitCostPrice: unitCost,
            unitSellingPrice: unitSelling,
          },
        ];
    applySmartPricingUpdate({ selectedWarehouseProducts: nextLines }, true);
  };

  const handleUpdateSmartProductQty = (productId: string, qty: number) => {
    const cleanQty = Math.max(1, Number(qty) || 1);
    const prod = products.find((p) => p.id === productId);
    if (prod) {
      const availability = getProductAvailability(prod, effectiveReservedForActiveContract);
      if (cleanQty > availability.availableQty) {
        showNotice('الكمية المطلوبة أكبر من الكمية المتوفرة بالمستودع.');
        return;
      }
    }
    const currentLines = state.selectedWarehouseProducts || [];
    const nextLines = currentLines.map((l) =>
      l.productId === productId ? { ...l, qty: cleanQty } : l
    );
    applySmartPricingUpdate({ selectedWarehouseProducts: nextLines }, true);
  };

  const handleRemoveSmartProduct = (productId: string) => {
    const currentLines = state.selectedWarehouseProducts || [];
    const nextLines = currentLines.filter((l) => l.productId !== productId);
    applySmartPricingUpdate({ selectedWarehouseProducts: nextLines }, true);
  };

  const handleRecalcSteelAndAccessories = (
    overrideSurface?: ContractMountingSurface,
    overrideDist?: number
  ) => {
    const surf =
      overrideSurface ??
      (state.mountingSurface && state.mountingSurface !== 'supply_only' ? state.mountingSurface : 'concrete_roof');
    const dist = Math.max(5, overrideDist ?? state.cableDistanceMeters ?? 20);
    const nextLines = calculateSteelAndAccessories({
      panelCount: systemCounts.panelCount,
      inverterKw: systemCounts.inverterKw,
      windKw: systemCounts.windKw,
      batteryCount: systemCounts.batteryCount,
      mountingSurface: surf,
      cableDistanceMeters: dist,
      currency: state.currency,
      ilsPerUsd: settings.ilsPerUsd,
      ilsPerJod: settings.ilsPerJod,
    });
    const nextLabor = estimateLaborCost({
      panelCount: systemCounts.panelCount,
      inverterKw: systemCounts.inverterKw,
      batteryCount: systemCounts.batteryCount,
      windKw: systemCounts.windKw,
      mountingSurface: surf,
      contractType: state.contractType,
      currency: state.currency,
      ilsPerUsd: settings.ilsPerUsd,
      ilsPerJod: settings.ilsPerJod,
    });
    setState((prev) => ({
      ...prev,
      mountingSurface: surf,
      cableDistanceMeters: dist,
      includeAppendix2: surf !== 'supply_only',
      appendix2Items: nextLines,
      laborCost: prev.contractType === 'turnkey' ? nextLabor : 0,
    }));
    showNotice(
      `تم حساب الحديد والإكسسوارات (${nextLines.length} بنود) لعدد ${systemCounts.panelCount} لوح (${MOUNTING_SURFACE_META[surf].shortLabel}).`
    );
  };

  const handleMatchSuppliersAndPrice = (nextCashPct?: number, applySuggestedTotal = false) => {
    const cashPct = Math.min(100, Math.max(0, nextCashPct ?? state.clientCashPercent ?? 50));
    const sym = CONTRACT_CURRENCY_META[state.currency].symbol;
    const checks = cashPct === 100 ? 0 : Math.max(1, state.installmentsCount || 3);

    const { matchedItems, cashMatchedCount, chequeMatchedCount } = matchSuppliersByPayment({
      selectedItems: state.selectedItems,
      catalog,
      clientCashPercent: cashPct,
      estimatedRevenue: state.contractTotal,
    });

    const nextPricing = calculateContractPricingSummary({
      selectedItems: matchedItems,
      catalog,
      appendix2Items: appendix2Lines,
      includeAppendix2Cost: showAppendix2InPrint && !hasBundleMountInApp1,
      laborCost: state.contractType === 'turnkey' ? state.laborCost ?? 0 : 0,
      targetMarginPercent: state.targetMarginPercent ?? 18,
      taxMode: state.taxMode,
      clientCashPercent: cashPct,
      installmentsCount: checks,
      currentContractTotal: applySuggestedTotal ? undefined : state.contractTotal,
    });

    const finalTotal = applySuggestedTotal
      ? nextPricing.suggestedContractTotal
      : state.contractTotal || nextPricing.suggestedContractTotal;
    const cashAmt = Math.round((finalTotal * cashPct) / 100);
    const checksAmt = Math.max(0, finalTotal - cashAmt);

    setState((prev) => ({
      ...prev,
      selectedItems: matchedItems,
      clientCashPercent: cashPct,
      installmentsCount: checks,
      contractTotal: finalTotal,
      downPayment: cashAmt,
      paymentNotes: buildPaymentNotesFromSplit({
        cashPercent: cashPct,
        cashAmount: cashAmt,
        checksAmount: checksAmt,
        installmentsCount: checks,
        currencySymbol: sym,
      }),
    }));

    showNotice(
      applySuggestedTotal
        ? `تم تسعير العقد من الموردين (${finalTotal.toLocaleString()} ${sym}) وتوزيع ${cashPct}% كاش و${100 - cashPct}% شيكات.`
        : `تمت مطابقة الموردين (${cashMatchedCount} كاش / ${chequeMatchedCount} شيكات) حسب نسبة دفع الزبون (${cashPct}% كاش).`
    );
  };

  const handleQuickAddItem = () => {
    if (!quickEqId) return;
    const qtyToAdd = Math.max(1, Number(quickQty) || 1);
    setState((prev) => {
      const existing = prev.selectedItems.find((i) => i.eqId === quickEqId);
      if (existing) {
        return {
          ...prev,
          selectedItems: prev.selectedItems.map((i) =>
            i.eqId === quickEqId
              ? { ...i, qty: i.qty + qtyToAdd, supplierId: quickSupId || i.supplierId }
              : i
          ),
        };
      }
      return {
        ...prev,
        selectedItems: [...prev.selectedItems, { eqId: quickEqId, qty: qtyToAdd, supplierId: quickSupId }],
      };
    });
    setQuickQty(1);
  };

  const handleUpdateItemQty = (eqId: string, qty: number) => {
    setState((prev) => ({
      ...prev,
      selectedItems: prev.selectedItems.map((i) =>
        i.eqId === eqId ? { ...i, qty: Math.max(1, Number(qty) || 1) } : i
      ),
    }));
  };

  const handleUpdateItemSupplier = (eqId: string, supplierId: string) => {
    setState((prev) => ({
      ...prev,
      selectedItems: prev.selectedItems.map((i) => (i.eqId === eqId ? { ...i, supplierId } : i)),
    }));
  };

  const handleRemoveSelectedItem = (eqId: string) => {
    setState((prev) => ({
      ...prev,
      selectedItems: prev.selectedItems.filter((i) => i.eqId !== eqId),
    }));
  };

  const handleToggleSelectEquipment = (eqId: string) => {
    const exists = state.selectedItems.some((i) => i.eqId === eqId);
    if (exists) {
      handleRemoveSelectedItem(eqId);
    } else {
      const eq = catalog.find((c) => c.id === eqId);
      const defaultSup = eq?.suppliers?.[0]?.supplierId || '';
      setState((prev) => ({
        ...prev,
        selectedItems: [...prev.selectedItems, { eqId, qty: 1, supplierId: defaultSup }],
      }));
    }
  };

  const handleCreateBlankContract = () => {
    const newId = `sc-${Date.now()}`;
    const nextNum = generateUniqueContractNumber(savedContracts);
    const blankState: ContractState = {
      ...DEFAULT_CONTRACT_STATE,
      contractNumber: nextNum,
      contractDate: new Date().toISOString().split('T')[0],
      clientName: 'عميل جديد',
      clientId: '',
      clientPhone: '',
      clientAddress: 'الخليل - فلسطين',
      contractTotal: 0,
      downPayment: 0,
      installmentsCount: 1,
      clientNeedsSummary: '',
      customTerms: '',
      selectedItems: [],
      contractStatus: 'active',
      archivedAt: undefined,
      expiryDate: undefined,
      renewalAlertDays: DEFAULT_CONTRACT_EXPIRY_ALERT_DAYS,
    };
    setActiveContractId(newId);
    setState(blankState);
    persistContractRecord({ id: newId, updatedAt: new Date().toISOString(), state: blankState });
    showNotice(`تم فتح عقد جديد فارغ برقم ${nextNum}.`);
  };

  const handleDeleteCatalogItem = (eqId: string) => {
    setCatalog((prev) => prev.filter((item) => item.id !== eqId));
    setState((prev) => ({
      ...prev,
      selectedItems: prev.selectedItems.filter((item) => item.eqId !== eqId),
    }));
    showNotice('تم حذف الصنف من كتالوج العقود.');
  };

  const handlePowerTypeChange = (pType: PowerType) => {
    setNewEqPowerType(pType);
    if (pType === 'none') {
      setNewEqPower(0);
    } else if (newEqPower === 0) {
      setNewEqPower(pType === 'solar_w' ? 720 : pType === 'inverter_kw' ? 12 : 3);
    }
  };

  const handleAddNewEquipment = () => {
    const trimmedName = newEqName.trim();
    if (!trimmedName) {
      showNotice('يرجى إدخال اسم البضاعة والمواصفات الفنية.');
      return;
    }

    let supObj: {
      supplierId: string;
      name: string;
      cost: number;
      term: PaymentTermType;
      days: number;
    };

    if (newEqSupplierVal === '__NEW__') {
      const compName = inlineSupCompany.trim();
      const personName = inlineSupPerson.trim() || 'مسؤول المبيعات';
      if (!compName) {
        showNotice('يرجى إدخال اسم الشركة الموردة.');
        return;
      }
      const days = inlineSupTerm === 'cash' ? 0 : Math.max(0, Number(inlineSupDays) || 0);
      const newSupId = `sup-${Date.now()}`;
      const newDirSup: ContractSupplierDirectoryItem = {
        id: newSupId,
        name: compName,
        companyName: compName,
        contactPerson: personName,
        term: inlineSupTerm,
        days,
      };
      const newSup: Supplier = {
        id: newSupId,
        name: compName,
        companyName: compName,
        contactPerson: personName,
        phone: '',
        email: '',
        balance: 0,
        country: 'فلسطين',
        paymentTerm: inlineSupTerm,
        paymentDays: days,
        transactions: [],
      };
      onAddSupplierWithDirectory?.(newSup, newDirSup);
      supObj = { supplierId: newSupId, name: compName, cost: Number(newEqCost) || 0, term: inlineSupTerm, days };
    } else {
      const dirSup = suppliersDirectory.find((s) => s.id === newEqSupplierVal) || suppliersDirectory[0];
      supObj = {
        supplierId: dirSup?.id || 'sup-default',
        name: dirSup?.companyName || dirSup?.name || 'مورد',
        cost: Number(newEqCost) || 0,
        term: dirSup?.term || 'credit',
        days: dirSup?.days ?? 30,
      };
    }

    const newId = `eq-${Date.now()}`;
    const newItem: ContractEquipmentItem = {
      id: newId,
      category: newEqCategory,
      name: trimmedName,
      warranty: newEqWarranty.trim() || '5 سنوات',
      power: newEqPowerType === 'none' ? 0 : Number(newEqPower) || 0,
      powerType: newEqPowerType,
      suppliers: [supObj],
    };

    setCatalog((prev) => [newItem, ...prev]);
    setState((prev) => ({
      ...prev,
      selectedItems: [...prev.selectedItems, { eqId: newId, qty: 1, supplierId: supObj.supplierId }],
    }));

    setNewEqName('');
    setInlineSupCompany('');
    setInlineSupPerson('');
    showNotice('تم حفظ البضاعة الجديدة وإضافتها إلى العقد.');
  };

  const handleUpdateEquipmentSupplierCost = (eqId: string, supplierId: string, newCost: number) => {
    setCatalog((prev) =>
      prev.map((eq) =>
        eq.id === eqId
          ? {
              ...eq,
              suppliers: eq.suppliers.map((sp) =>
                sp.supplierId === supplierId ? { ...sp, cost: Number(newCost) || 0 } : sp
              ),
            }
          : eq
      )
    );
  };

  const handleSyncContractToProjects = (targetState: ContractState = state) => {
    if (!onConvertContractToPipeline && !onRegisterProjectFromContract) return;
    const typeLabel =
      targetState.contractType === 'supply'
        ? 'شراء وتوريد (بدون تركيب)'
        : targetState.contractType === 'turnkey'
        ? 'عقد موحد: توريد وتركيب وصيانة'
        : targetState.maintenanceReason === 'external'
        ? 'صيانة سنوية (عميل خارجي)'
        : 'صيانة سنوية (تجديد)';

    let invKw = 0;
    const mappedMaterials: ProjectMaterial[] = [];

    const toBaseIls = (val: number) => {
      if (targetState.currency === 'USD') return Number((val * (settings.ilsPerUsd || 3.65)).toFixed(2));
      if (targetState.currency === 'JOD') return Number((val * (settings.ilsPerJod || 5.15)).toFixed(2));
      return Number(val) || 0;
    };

    targetState.selectedItems.forEach((it) => {
      const eq = catalog.find((c) => c.id === it.eqId);
      if (!eq) return;
      if (eq.powerType === 'inverter_kw') invKw += (Number(eq.power) || 0) * (Number(it.qty) || 0);
      const linkedProd = findLinkedProduct(eq);
      const sup = eq.suppliers.find((s) => s.supplierId === it.supplierId) || eq.suppliers[0];
      const unitCostIls = linkedProd
        ? linkedProd.costPrice
        : toBaseIls(Number(sup?.cost) || 0);
      mappedMaterials.push({
        productId: linkedProd?.id || eq.id,
        productName: linkedProd?.name || eq.name,
        quantity: Number(it.qty) || 1,
        unitCost: unitCostIls,
      });
    });

    const contractTotalIls = toBaseIls(Number(targetState.contractTotal) || 0);
    const downPaymentIls = toBaseIls(Number(targetState.downPayment) || 0);
    const remainingIls = Math.max(0, contractTotalIls - downPaymentIls);
    const installmentsCount = Math.max(0, Number(targetState.installmentsCount) || 0);
    const installmentAmount =
      installmentsCount > 0 ? Number((remainingIls / installmentsCount).toFixed(2)) : 0;

    const milestones: PaymentMilestone[] = [
      {
        id: `ms-down-${Date.now()}`,
        title: 'الدفعة الأولى عند التوقيع',
        amount: downPaymentIls,
        dueDate: targetState.contractDate,
        status: 'pending',
        paymentMethod: 'cash',
      },
    ];
    for (let i = 1; i <= installmentsCount; i++) {
      milestones.push({
        id: `ms-inst-${i}-${Date.now()}`,
        title: `القسط رقم ${i}`,
        amount: installmentAmount,
        dueDate: addMonthsIso(targetState.contractDate, i),
        status: 'pending',
        paymentMethod: 'check',
      });
    }

    const nowTs = Date.now();
    const matchedClient = clients.find(
      (c) =>
        (targetState.clientId && c.id === targetState.clientId) ||
        c.name.trim().toLowerCase() === targetState.clientName.trim().toLowerCase()
    );
    const resolvedClientId = matchedClient?.id || `cli-${nowTs}`;
    const projectId = `proj-${nowTs}`;

    const newProj: Project = {
      id: projectId,
      clientId: resolvedClientId,
      clientName: targetState.clientName,
      clientPhone: targetState.clientPhone,
      clientAddress: targetState.clientAddress,
      projectName: `عقد ${targetState.contractNumber} (${typeLabel}) — ${invKw.toFixed(1)}kW`,
      status: 'active',
      totalContractValue: contractTotalIls,
      startDate: targetState.contractDate,
      assignedEngineer: targetState.assignedEngineer || settings.managers[0]?.name || 'م. مالك حريبات',
      materials: mappedMaterials,
      milestones,
      sitePhotos: [],
      notes: `${targetState.paymentNotes} | العملة الأصلية: ${targetState.currency}`,
    };

    if (onConvertContractToPipeline) {
      const vatRate = (settings.vatRate ?? 16) / 100;
      const vatFactor = 1 + vatRate;
      const subTotalIls =
        targetState.taxMode === 'inclusive' && vatFactor > 0
          ? Number((contractTotalIls / vatFactor).toFixed(2))
          : contractTotalIls;
      const taxAmountIls =
        targetState.taxMode === 'inclusive'
          ? Number((contractTotalIls - subTotalIls).toFixed(2))
          : Number((contractTotalIls * vatRate).toFixed(2));
      const grandTotalIls =
        targetState.taxMode === 'inclusive'
          ? contractTotalIls
          : Number((subTotalIls + taxAmountIls).toFixed(2));

      const invoiceItems =
        mappedMaterials.length > 0
          ? mappedMaterials.map((m) => ({
              description: m.productName,
              qty: m.quantity,
              price: m.unitCost,
              total: Number((m.quantity * m.unitCost).toFixed(2)),
            }))
          : [
              {
                description: `عقد ${targetState.contractNumber} (${typeLabel})`,
                qty: 1,
                price: subTotalIls,
                total: subTotalIls,
              },
            ];

      const invoice: Invoice = {
        id: `inv-${nowTs}`,
        invoiceNumber: `INV-${targetState.contractNumber}`,
        projectId,
        clientId: resolvedClientId,
        clientName: targetState.clientName,
        issueDate: targetState.contractDate,
        dueDate: installmentsCount > 0 ? addMonthsIso(targetState.contractDate, installmentsCount) : targetState.contractDate,
        subTotal: subTotalIls,
        taxAmount: taxAmountIls,
        totalAmount: grandTotalIls,
        status: 'unpaid',
        items: invoiceItems,
      };

      const generatedChecks: CheckRecord[] = [];
      if (installmentsCount > 0 && installmentAmount > 0) {
        for (let i = 1; i <= installmentsCount; i++) {
          generatedChecks.push({
            id: `chk-${nowTs}-${i}`,
            checkNumber: `CHK-${targetState.contractNumber.replace(/[^0-9A-Za-z]/g, '').slice(-5)}-${i}`,
            bankName: 'شيك عميل مؤجل (بانتظار التفاصيل)',
            amount: installmentAmount,
            dueDate: addMonthsIso(targetState.contractDate, i),
            drawerName: targetState.clientName,
            clientId: resolvedClientId,
            type: 'incoming',
            status: 'pending',
            notes: `قسط ${i} من العقد رقم ${targetState.contractNumber}`,
          });
        }
      }

      onConvertContractToPipeline({
        contractId: activeContractId,
        project: newProj,
        invoice,
        checks: generatedChecks,
        clientPayload: {
          existingClientId: matchedClient?.id,
          name: targetState.clientName,
          phone: targetState.clientPhone,
          address: targetState.clientAddress,
        },
      });
      showNotice(
        `تم ترحيل العقد رقم ${targetState.contractNumber} بالكامل: مشروع + فاتورة ضريبية + ${generatedChecks.length} شيكات + خصم المخزون وتحديث العميل.`
      );
      return;
    }

    onRegisterProjectFromContract?.(newProj);
    showNotice(`تم ترحيل العقد رقم ${targetState.contractNumber} إلى إدارة المشاريع بنجاح.`);
  };

  const handleLoadSavedContract = (sc: SavedContract) => {
    hasUserEditedRef.current = false;
    setActiveContractId(sc.id);
    _setState(sc.state);
    setEditorStep(1);
    setSubTab('editor');
    showNotice(`تم فتح العقد رقم ${sc.state.contractNumber} (${sc.state.clientName}).`);
  };

  const handleReuseContractForNewClient = (sc: SavedContract) => {
    const newId = `sc-${Date.now()}`;
    const nextNum = generateUniqueContractNumber(savedContracts);
    const clonedState: ContractState = {
      ...sc.state,
      contractNumber: nextNum,
      contractDate: new Date().toISOString().split('T')[0],
      clientName: `نسخة عميل جديد (من ${sc.state.clientName})`,
      clientId: '',
      clientPhone: '',
      contractStatus: 'active',
      archivedAt: undefined,
    };
    setActiveContractId(newId);
    setState(clonedState);
    persistContractRecord({ id: newId, updatedAt: new Date().toISOString(), state: clonedState });
    setSubTab('editor');
    showNotice(
      `تم نسخ مواصفات العقد (${sc.state.contractNumber}) لعقد جديد برقم ${nextNum} — يمكنك الآن تعديل اسم وبيانات الزبون الجديد.`
    );
  };

  const handleSetContractStatus = (
    id: string,
    nextStatus: ContractLifecycleStatus,
    switchAwayIfArchived = true
  ) => {
    const nowIso = new Date().toISOString();
    const target = savedContracts.find((c) => c.id === id);
    if (!target) return;

    if (nextStatus === 'canceled' && onCancelContractWithReversal) {
      onCancelContractWithReversal(id, 'إلغاء العقد من سجل العقود');
    }

    const updatedContract: SavedContract = {
      ...target,
      updatedAt: nowIso,
      state: {
        ...target.state,
        contractStatus: nextStatus,
        archivedAt: OPEN_CONTRACT_STATUSES.includes(nextStatus)
          ? undefined
          : target.state.archivedAt || nowIso,
      },
    };

    const nextContracts = savedContracts.map((c) => (c.id === id ? updatedContract : c));
    if (!(nextStatus === 'canceled' && onCancelContractWithReversal)) {
      persistContractRecord(updatedContract);
    }

    if (activeContractId === id) {
      if (!OPEN_CONTRACT_STATUSES.includes(nextStatus) && switchAwayIfArchived) {
        const nextActive = nextContracts.find((c) => c.id !== id && !isContractArchived(c.state));
        if (nextActive) {
          hasUserEditedRef.current = false;
          setActiveContractId(nextActive.id);
          _setState(nextActive.state);
        } else {
          _setState(updatedContract.state);
        }
      } else {
        _setState(updatedContract.state);
      }
    }

    const statusNotices: Record<ContractLifecycleStatus, string> = {
      draft: `تم حفظ العقد رقم ${target.state.contractNumber} كمسودة.`,
      pending_approval: `تم تحويل العقد رقم ${target.state.contractNumber} إلى بانتظار الاعتماد.`,
      active: `تمت استعادة العقد رقم ${target.state.contractNumber} إلى قائمة العقود النشطة.`,
      in_progress: `تم تحديث حالة العقد رقم ${target.state.contractNumber} إلى قيد التنفيذ.`,
      completed: `تم تمييز العقد رقم ${target.state.contractNumber} كمكتمل ونقله إلى الأرشيف.`,
      canceled: `تم تمييز العقد رقم ${target.state.contractNumber} كملغي ونقله إلى الأرشيف.`,
      expired: `تم تمييز العقد رقم ${target.state.contractNumber} كمنتهي الصلاحية ونقله إلى الأرشيف.`,
      archived: `تم نقل العقد رقم ${target.state.contractNumber} إلى الأرشيف.`,
    };
    showNotice(statusNotices[nextStatus]);
  };

  const handleArchiveOlderContracts = (days = 90) => {
    const olderTargets = savedContracts.filter(
      (sc) => !isContractArchived(sc.state) && isContractOlderThanDays(sc.state, days)
    );
    if (olderTargets.length === 0) {
      showNotice(`لا توجد عقود نشطة أقدم من ${days} يوماً للأرشفة حالياً.`);
      return;
    }

    const nowIso = new Date().toISOString();
    const olderIds = new Set(olderTargets.map((c) => c.id));
    const nextContracts = savedContracts.map((sc) => {
      if (!olderIds.has(sc.id)) return sc;
      return {
        ...sc,
        updatedAt: nowIso,
        state: {
          ...sc.state,
          contractStatus: 'archived' as ContractLifecycleStatus,
          archivedAt: sc.state.archivedAt || nowIso,
        },
      };
    });

    nextContracts.filter((c) => olderIds.has(c.id)).forEach((c) => persistContractRecord(c));

    if (olderIds.has(activeContractId)) {
      const firstActive = nextContracts.find((c) => !isContractArchived(c.state));
      if (firstActive) {
        hasUserEditedRef.current = false;
        setActiveContractId(firstActive.id);
        _setState(firstActive.state);
      } else {
        const updatedSelf = nextContracts.find((c) => c.id === activeContractId);
        if (updatedSelf) _setState(updatedSelf.state);
      }
    }

    showNotice(`تم نقل ${olderTargets.length} عقد أقدم من ${days} يوماً إلى قسم الأرشيف بنجاح.`);
  };

  const handleRenewContract = (targetContract: SavedContract, archivePrevious = true) => {
    const nowIso = new Date().toISOString();
    const todayIso = formatLocalIso(new Date());
    const currentExpiry = getContractExpiryDate(targetContract.state) || todayIso;
    const nextExpiry = addMonthsIso(currentExpiry, 12);
    const alertDays = getContractAlertWindowDays(targetContract.state, expiryAlertWindowDays);
    const nextContractNumber = buildRenewalContractNumber(targetContract.state.contractNumber);
    const nextId = `sc-${Date.now()}`;

    const renewedState: ContractState = {
      ...targetContract.state,
      contractNumber: nextContractNumber,
      contractDate: todayIso,
      expiryDate: nextExpiry,
      renewalAlertDays: alertDays,
      contractStatus: 'active',
      archivedAt: undefined,
      ...(targetContract.state.contractType === 'maintenance'
        ? {
            isCompanionMaintenance: false,
            maintenanceReason: 'renewal' as MaintenanceReason,
            freeMaintMonths: 0,
            maintStart: currentExpiry,
            maintEnd: nextExpiry,
            maintRenew: addDaysIso(nextExpiry, -alertDays),
          }
        : {}),
    };

    const renewedSaved: SavedContract = {
      id: nextId,
      updatedAt: nowIso,
      state: renewedState,
    };

    const updatedOld: SavedContract | null = archivePrevious
      ? {
          ...targetContract,
          updatedAt: nowIso,
          state: {
            ...targetContract.state,
            contractStatus: 'completed',
            archivedAt: targetContract.state.archivedAt || nowIso,
          },
        }
      : null;

    persistContractRecord(renewedSaved);
    if (updatedOld) persistContractRecord(updatedOld);

    hasUserEditedRef.current = false;
    setActiveContractId(nextId);
    _setState(renewedState);
    setSubTab('editor');
    showNotice(
      `تم تجديد العقد (${targetContract.state.contractNumber}) بعقد جديد رقم ${nextContractNumber} ساري حتى ${nextExpiry}${archivePrevious ? ' وأرشفة العقد السابق كمكتمل' : ''}.`
    );
  };

  const handleDeleteSavedContract = (id: string) => {
    const remaining = savedContracts.filter((c) => c.id !== id);
    if (onDeleteSavedContract) {
      onDeleteSavedContract(id);
    } else {
      setLocalFallbackContracts(remaining);
    }
    setConfirmDeleteContractId(null);
    if (activeContractId === id) {
      const nextTarget = remaining.find((c) => !isContractArchived(c.state)) || remaining[0];
      if (nextTarget) {
        hasUserEditedRef.current = false;
        setActiveContractId(nextTarget.id);
        _setState(nextTarget.state);
      } else {
        const freshId = `sc-${Date.now()}`;
        const freshNum = generateUniqueContractNumber(remaining);
        const freshState: ContractState = {
          ...DEFAULT_CONTRACT_STATE,
          contractNumber: freshNum,
          contractDate: new Date().toISOString().split('T')[0],
          clientName: 'عميل جديد',
          clientId: '',
          clientPhone: '',
          contractTotal: 0,
          downPayment: 0,
          selectedItems: [],
        };
        hasUserEditedRef.current = false;
        setActiveContractId(freshId);
        _setState(freshState);
      }
    }
    showNotice('تم حذف العقد نهائياً من السجل.');
  };

  const handleSelectExistingClient = (clientId: string) => {
    const c = clients.find((cl) => cl.id === clientId);
    if (!c) return;
    setState((prev) => ({
      ...prev,
      clientName: c.name,
      clientPhone: c.phone,
      clientAddress: c.address,
    }));
  };

  const getContractTypeArabicLabel = (contractType: ContractType) =>
    contractType === 'turnkey'
      ? 'توريد وتركيب وتشغيل'
      : contractType === 'supply'
      ? 'شراء وتوريد'
      : 'صيانة سنوية';

  const buildRenewalReminderMessage = (
    contractState: ContractState,
    templateKey: 'friendly' | 'urgent' | 'maintenance',
    expiryDate: string,
    daysLeft: number | null
  ): string => {
    const typeLabel = getContractTypeArabicLabel(contractState.contractType);
    const clientGreeting = `مرحباً ${contractState.clientName || 'عميلنا الكريم'}،`;
    const m0 = settings.managers[0] || COMPANY_INFO.managers[0];
    const companySign = `${settings.companyNameAr} — للتواصل: ${m0.phone}`;
    const timingNote =
      daysLeft !== null
        ? `${expiryDate} (${formatExpiryCountdown(daysLeft)})`
        : expiryDate || 'الموعد المحدد للتجديد';

    if (templateKey === 'urgent') {
      return [
        clientGreeting,
        `تنبيه بخصوص تجديد العقد رقم (${contractState.contractNumber}) — ${typeLabel}.`,
        `موعد الانتهاء المجدول: ${timingNote}.`,
        `يرجى المبادرة بالتواصل معنا لاعتماد التجديد وضمان استمرارية الضمان والدعم الفني دون انقطاع.`,
        companySign,
      ].join('\n');
    }

    if (templateKey === 'maintenance') {
      return [
        clientGreeting,
        `نذكركم بقرب موعد تجديد العقد رقم (${contractState.contractNumber}) — ${typeLabel} بتاريخ ${timingNote}.`,
        `يسعدنا تجديد العقد مع جدولة زيارة فحص وقائي شاملة للألواح والعاكس والبطاريات لضمان أعلى كفاءة إنتاجية.`,
        companySign,
      ].join('\n');
    }

    return [
      clientGreeting,
      `نود تذكيركم بلطف بموعد تجديد العقد رقم (${contractState.contractNumber}) — ${typeLabel}، حيث يوافق تاريخ الانتهاء ${timingNote}.`,
      `يسعدنا تواصلكم لتأكيد التجديد أو تعديل أي بنود تحتاجونها.`,
      companySign,
    ].join('\n');
  };

  const openWhatsAppReminderModal = (sc: SavedContract) => {
    const matchedClient = clients.find(
      (c) =>
        (c.name || '').trim().toLowerCase() === (sc.state.clientName || '').trim().toLowerCase()
    );
    const resolvedPhone = (sc.state.clientPhone || matchedClient?.phone || '').trim();
    const expiryDate =
      getContractExpiryDate(sc.state) ||
      sc.state.maintRenew ||
      sc.state.maintEnd ||
      formatLocalIso(new Date());
    const daysLeft = getDaysUntilIso(expiryDate);
    const defaultTemplate: 'friendly' | 'urgent' | 'maintenance' =
      daysLeft !== null && daysLeft <= 7
        ? 'urgent'
        : sc.state.contractType === 'maintenance'
        ? 'maintenance'
        : 'friendly';

    setReminderCopied(false);
    setReminderDraft({
      contractId: sc.id,
      contractNumber: sc.state.contractNumber,
      clientName: sc.state.clientName || 'عميلنا الكريم',
      phone: resolvedPhone,
      expiryDate,
      daysLeft,
      contractTypeLabel: getContractTypeArabicLabel(sc.state.contractType),
      templateKey: defaultTemplate,
      message: buildRenewalReminderMessage(sc.state, defaultTemplate, expiryDate, daysLeft),
    });
  };

  const openContractWhatsAppShareModal = (
    sc: SavedContract,
    options?: { introNote?: string; mode?: 'image' | 'table' }
  ) => {
    const matchedClient = clients.find(
      (c) =>
        (c.name || '').trim().toLowerCase() === (sc.state.clientName || '').trim().toLowerCase()
    );
    const resolvedPhone = (sc.state.clientPhone || matchedClient?.phone || '').trim();
    if (sc.id !== activeContractId) {
      hasUserEditedRef.current = false;
      setActiveContractId(sc.id);
      _setState(sc.state);
    }
    if (subTab !== 'editor') {
      setSubTab('editor');
    }
    setWaShareDraft({
      contractId: sc.id,
      contractState: sc.state,
      phone: resolvedPhone,
      introNote: options?.introNote,
      mode: options?.mode || 'image',
    });
  };

  const handleApplyReminderTemplate = (templateKey: 'friendly' | 'urgent' | 'maintenance') => {
    if (!reminderDraft) return;
    const targetContract =
      savedContracts.find((c) => c.id === reminderDraft.contractId) || {
        id: activeContractId,
        updatedAt: new Date().toISOString(),
        state,
      };
    setReminderDraft({
      ...reminderDraft,
      templateKey,
      message: buildRenewalReminderMessage(
        targetContract.state,
        templateKey,
        reminderDraft.expiryDate,
        reminderDraft.daysLeft
      ),
    });
  };

  const handleSyncReminderPhoneToContract = (contractId: string, newPhone: string) => {
    const trimmed = newPhone.trim();
    if (!trimmed) return;
    const nowIso = new Date().toISOString();
    const target = savedContracts.find((c) => c.id === contractId);
    if (target) {
      persistContractRecord({
        ...target,
        updatedAt: nowIso,
        state: { ...target.state, clientPhone: trimmed },
      });
    }
    if (contractId === activeContractId) {
      setState((prev) => ({ ...prev, clientPhone: trimmed }));
    }
  };

  const recordWhatsAppReminderSent = (contractId: string, phone: string) => {
    const nowIso = new Date().toISOString();
    setWaReminderLogs((prev) => {
      const existing = prev[contractId];
      return {
        ...prev,
        [contractId]: {
          lastSentAt: nowIso,
          sentCount: (existing?.sentCount || 0) + 1,
          lastPhone: phone.trim(),
        },
      };
    });
  };

  const getTermBadge = (term: PaymentTermType, days: number) => {
    if (term === 'cash') {
      return (
        <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-800">
          نقدي فقط (Cash)
        </span>
      );
    }
    if (term === 'cheque') {
      return (
        <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
          يقبل شيكات ({days} يوم)
        </span>
      );
    }
    return (
      <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800">
        آجل / ذمم ({days} يوم)
      </span>
    );
  };

  // A4 Document Shared Renderers
  const renderPageWatermark = () => (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-0">
      <div className="opacity-[0.085] -rotate-10">
        <RawafidLogo variant="full" width={420} height={280} customSrc={effectiveLogoUrl || undefined} />
      </div>
    </div>
  );

  const renderPageHeader = (copyLabel: string) => {
    const m0 = settings.managers[0] || COMPANY_INFO.managers[0];
    const m1 = settings.managers[1] || COMPANY_INFO.managers[1];
    return (
      <div className="flex justify-between items-center border-b-[2.5px] border-[#06294e] pb-2.5 mb-3 gap-2.5">
        <div className="text-right flex-1">
          <h2 className="text-[1.15rem] font-black text-[#06294e] leading-tight">{settings.companyNameAr}</h2>
          <div className="text-[0.76rem] font-bold text-[#f37021]">{settings.taglineAr}</div>
          <div className="text-[0.7rem] text-[#475569] mt-0.5">
            {settings.locationAr} | إدارة: {m0.name} ({m0.phone}) {m1 ? `• ${m1.name} (${m1.phone})` : ''}
          </div>
        </div>

        <div className="shrink-0 text-center flex flex-col items-center justify-center">
          <RawafidLogo variant="full" width={118} height={80} customSrc={effectiveLogoUrl || undefined} />
          <div className="text-[0.65rem] font-extrabold text-[#f37021] mt-0.5">{copyLabel}</div>
        </div>

        <div className="text-left flex-1" dir="ltr">
          <h2 className="text-[0.9rem] font-black text-[#06294e] tracking-wide">{settings.companyNameEn}</h2>
          <div className="text-[0.71rem] font-bold text-[#f37021]">{settings.taglineEn}</div>
          <div className="text-[0.69rem] text-[#475569] mt-0.5">
            {settings.locationEn} | {settings.agentsEn}
          </div>
        </div>
      </div>
    );
  };

  const renderPageFooter = (pageNum: number, totalPages: number, copyLabel: string) => {
    const m0 = settings.managers[0] || COMPANY_INFO.managers[0];
    const m1 = settings.managers[1] || COMPANY_INFO.managers[1];
    return (
      <div className="relative z-10 border-t-[1.5px] border-[#06294e] pt-1.5 mt-2.5 flex justify-between items-center text-[0.72rem] text-[#475569] font-bold">
        <div>
          {settings.companyNameAr} — {settings.locationAr} | {m0.phone}
          {m1 ? ` / ${m1.phone}` : ''}
        </div>
        <div>{copyLabel}</div>
        <div className="bg-[#06294e] text-white px-2.5 py-0.5 rounded-md font-extrabold text-[0.75rem]">
          صفحة {pageNum}/{totalPages}
        </div>
      </div>
    );
  };

  const renderPartiesTable = (firstRole: string, secondRole: string) => {
    const m0 = settings.managers[0] || COMPANY_INFO.managers[0];
    const m1 = settings.managers[1] || COMPANY_INFO.managers[1];
    return (
      <table className="w-full border-collapse mb-3 text-[0.8rem] bg-white/90">
        <thead>
          <tr>
            <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[18%] text-center">
              البيان
            </th>
            <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[41%] text-center">
              الطرف الأول ({firstRole})
            </th>
            <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[41%] text-center">
              الطرف الثاني ({secondRole})
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border border-[#94a3b8] p-1.5 bg-slate-50 font-bold text-[#06294e] text-center">الاسم التجاري</td>
            <td className="border border-[#94a3b8] p-1.5 font-bold">{settings.companyNameAr}</td>
            <td className="border border-[#94a3b8] p-1.5 font-bold">{state.clientName}</td>
          </tr>
          <tr>
            <td className="border border-[#94a3b8] p-1.5 bg-slate-50 font-bold text-[#06294e] text-center">العنوان / الموقع</td>
            <td className="border border-[#94a3b8] p-1.5">{settings.locationAr}</td>
            <td className="border border-[#94a3b8] p-1.5">{state.clientAddress}</td>
          </tr>
          <tr>
            <td className="border border-[#94a3b8] p-1.5 bg-slate-50 font-bold text-[#06294e] text-center">الهوية / التسجيل</td>
            <td className="border border-[#94a3b8] p-1.5">{settings.agentsAr}</td>
            <td className="border border-[#94a3b8] p-1.5">{state.clientId}</td>
          </tr>
          <tr>
            <td className="border border-[#94a3b8] p-1.5 bg-slate-50 font-bold text-[#06294e] text-center">المفوض / الهاتف</td>
            <td className="border border-[#94a3b8] p-1.5">
              {m0.name} ({m0.phone}) {m1 ? `/ ${m1.name} (${m1.phone})` : ''}
            </td>
            <td className="border border-[#94a3b8] p-1.5">{state.clientPhone}</td>
          </tr>
        </tbody>
      </table>
    );
  };

  const computePriceBreakdown = () => {
    const vatRatePercent = Number(settings.vatRate ?? 16);
    const vatRate = vatRatePercent / 100;
    const rawTotal = Math.max(0, Number(state.contractTotal) || 0);
    const isInclusive = state.taxMode === 'inclusive';
    const netBeforeTax = isInclusive && vatRate > 0 ? rawTotal / (1 + vatRate) : rawTotal;
    const vatAmount = isInclusive ? rawTotal - netBeforeTax : rawTotal * vatRate;
    const grandTotalInclusive = isInclusive ? rawTotal : rawTotal + vatAmount;
    const downPayment = Math.max(0, Number(state.downPayment) || 0);
    const remainingOnContract = Math.max(0, rawTotal - downPayment);
    const remainingInclusive = Math.max(0, grandTotalInclusive - downPayment);
    const installmentsCount = Math.max(0, Number(state.installmentsCount) || 0);
    const eachInstallment = installmentsCount > 0 ? remainingOnContract / installmentsCount : 0;
    const currencyFull = CONTRACT_CURRENCY_META[state.currency].name;
    const taxStatusLabel = isInclusive
      ? `السعر شامل لضريبة القيمة المضافة (${vatRatePercent}%)`
      : `يُضاف ضريبة القيمة المضافة (${vatRatePercent}%) لتصبح القيمة الشاملة ${formatMoney(grandTotalInclusive)}`;

    return {
      vatRatePercent,
      rawTotal,
      isInclusive,
      netBeforeTax,
      vatAmount,
      grandTotalInclusive,
      downPayment,
      remainingOnContract,
      remainingInclusive,
      installmentsCount,
      eachInstallment,
      currencyFull,
      taxStatusLabel,
    };
  };

  const renderBulletList = (items: React.ReactNode[]) => (
    <ul className="list-disc pr-4 space-y-1 text-[0.76rem] leading-[1.55] text-[#1e293b]">
      {items.map((item, idx) => (
        <li key={idx} className="marker:text-[#f37021]">
          {item}
        </li>
      ))}
    </ul>
  );

  const renderComprehensivePriceBox = (
    includedItems: string[],
    excludedItems: string[]
  ) => {
    const pb = computePriceBreakdown();
    return (
      <div className="border-[1.5px] border-[#06294e] rounded-lg overflow-hidden my-1.5 bg-white/95">
        {/* Top 4 Financial Figures */}
        <div className="grid grid-cols-4 border-b border-[#cbd5e1] bg-slate-50 text-center">
          <div className="p-1.5 border-l border-[#cbd5e1]">
            <div className="text-[0.65rem] text-[#475569] font-bold">صافي القيمة (قبل الضريبة)</div>
            <div className="text-[0.82rem] font-extrabold text-[#06294e] tabular-nums">
              {formatMoney(pb.netBeforeTax)}
            </div>
          </div>
          <div className="p-1.5 border-l border-[#cbd5e1]">
            <div className="text-[0.65rem] text-[#475569] font-bold">
              ضريبة القيمة المضافة ({pb.vatRatePercent}%)
            </div>
            <div className="text-[0.82rem] font-extrabold text-[#06294e] tabular-nums">
              {formatMoney(pb.vatAmount)}
            </div>
          </div>
          <div className="p-1.5 border-l border-[#cbd5e1] bg-[#fff5ee]">
            <div className="text-[0.65rem] text-[#9a3412] font-extrabold">الإجمالي الشامل للضريبة</div>
            <div className="text-[0.9rem] font-black text-[#f37021] tabular-nums">
              {formatMoney(pb.grandTotalInclusive)}
            </div>
          </div>
          <div className="p-1.5">
            <div className="text-[0.65rem] text-[#475569] font-bold">العملة والوضع الضريبي</div>
            <div className="text-[0.72rem] font-extrabold text-[#06294e]">{pb.currencyFull}</div>
            <div className="text-[0.62rem] font-bold text-[#0f766e]">
              {pb.isInclusive ? 'شامل الضريبة' : `+ ${pb.vatRatePercent}% ضريبة`}
            </div>
          </div>
        </div>

        {/* Payment Schedule Table */}
        <div className="grid grid-cols-4 border-b border-[#cbd5e1] text-center text-[0.74rem]">
          <div className="p-1.5 border-l border-[#cbd5e1]">
            <div className="text-[0.64rem] text-[#475569] font-bold">الدفعة الأولى (عند التوقيع)</div>
            <div className="font-extrabold text-[#06294e] tabular-nums">{formatMoney(pb.downPayment)}</div>
          </div>
          <div className="p-1.5 border-l border-[#cbd5e1]">
            <div className="text-[0.64rem] text-[#475569] font-bold">
              {pb.isInclusive ? 'الرصيد المتبقي للسداد' : 'المتبقي (شامل الضريبة)'}
            </div>
            <div className="font-extrabold text-[#06294e] tabular-nums">
              {formatMoney(pb.isInclusive ? pb.remainingOnContract : pb.remainingInclusive)}
            </div>
          </div>
          <div className="p-1.5 border-l border-[#cbd5e1]">
            <div className="text-[0.64rem] text-[#475569] font-bold">عدد الأقساط / الشيكات</div>
            <div className="font-extrabold text-[#06294e] tabular-nums">
              {pb.installmentsCount > 0 ? `${pb.installmentsCount} قسط` : 'دفعة واحدة'}
            </div>
          </div>
          <div className="p-1.5">
            <div className="text-[0.64rem] text-[#475569] font-bold">قيمة كل قسط</div>
            <div className="font-extrabold text-[#06294e] tabular-nums">
              {pb.installmentsCount > 0 ? formatMoney(pb.eachInstallment) : 'مسدد بالكامل'}
            </div>
          </div>
        </div>

        {/* Payment Notes Bar */}
        <div className="px-2.5 py-1 bg-slate-50/90 border-b border-[#cbd5e1] text-[0.72rem] text-[#1e293b]">
          <strong>تفاصيل وآلية السداد المعتمدة:</strong> {state.paymentNotes || 'حسب الاتفاق المعتمد عند التوقيع.'}{' '}
          <span className="text-[#475569]">({pb.taxStatusLabel})</span>
        </div>

        {/* Structured Milestones Table when configured */}
        {(state.paymentMilestones || []).length > 0 && (
          <div className="border-b border-[#cbd5e1] bg-white">
            <div className="px-2.5 py-1 bg-slate-100 text-[0.68rem] font-extrabold text-[#06294e] border-b border-[#cbd5e1]">
              جدول الدفعات والمراحل المالية المعتمد:
            </div>
            <table className="w-full text-center text-[0.67rem] border-collapse">
              <thead>
                <tr className="bg-slate-50 text-[#475569] border-b border-[#cbd5e1]">
                  <th className="py-1 px-1.5 border-l border-[#cbd5e1]">#</th>
                  <th className="py-1 px-1.5 border-l border-[#cbd5e1] text-right">المرحلة / الدفعة</th>
                  <th className="py-1 px-1.5 border-l border-[#cbd5e1]">النسبة</th>
                  <th className="py-1 px-1.5 border-l border-[#cbd5e1]">المبلغ</th>
                  <th className="py-1 px-1.5 border-l border-[#cbd5e1]">الاستحقاق</th>
                  <th className="py-1 px-1.5">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {recalculateContractMilestonesAndSummary(state).milestones.map((ms, idx) => (
                  <tr key={ms.id} className="border-b border-slate-200 last:border-b-0">
                    <td className="py-1 px-1.5 border-l border-[#cbd5e1] font-bold">{idx + 1}</td>
                    <td className="py-1 px-1.5 border-l border-[#cbd5e1] text-right font-semibold text-[#06294e]">
                      {ms.title}
                    </td>
                    <td className="py-1 px-1.5 border-l border-[#cbd5e1] font-mono tabular-nums">{ms.percentage}%</td>
                    <td className="py-1 px-1.5 border-l border-[#cbd5e1] font-mono font-bold tabular-nums text-[#06294e]">
                      {formatMoney(ms.amount)}
                    </td>
                    <td className="py-1 px-1.5 border-l border-[#cbd5e1] font-mono tabular-nums">{ms.dueDate || '—'}</td>
                    <td className="py-1 px-1.5 font-bold">
                      {ms.status === 'paid'
                        ? 'مدفوعة'
                        : ms.status === 'partial'
                        ? 'جزئية'
                        : ms.status === 'overdue'
                        ? 'متأخرة'
                        : 'مستحقة'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Price Inclusivity Two-Column Scope */}
        <div className="grid grid-cols-2 text-[0.71rem] leading-[1.45]">
          <div className="p-2 border-l border-[#cbd5e1] bg-emerald-50/40">
            <div className="font-extrabold text-emerald-900 mb-1">يشمل السعر المتفق عليه:</div>
            <ul className="list-disc pr-3.5 space-y-0.5 text-[#1e293b]">
              {includedItems.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
          <div className="p-2 bg-amber-50/40">
            <div className="font-extrabold text-amber-950 mb-1">لا يشمل السعر (خارج نطاق العقد):</div>
            <ul className="list-disc pr-3.5 space-y-0.5 text-[#1e293b]">
              {excludedItems.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    );
  };

  const renderAppendixTable = () => {
    const pb = computePriceBreakdown();
    const customTermsLines = (state.customTerms || '')
      .split('\n')
      .map((l) => l.trim().replace(/^[-•*]\s*/, ''))
      .filter(Boolean);

    return (
      <>
        <div className="grid grid-cols-5 gap-2 bg-[#fff5ee]/95 border-[1.5px] border-[#f37021] rounded-lg p-2.5 mb-2 text-center">
          <div>
            <div className="text-[0.68rem] text-[#475569] font-bold">قدرة العاكس (النظام)</div>
            <div className="text-[0.9rem] font-black text-[#06294e] tabular-nums">{metrics.inverterKw.toFixed(1)} kW</div>
          </div>
          <div>
            <div className="text-[0.68rem] text-[#475569] font-bold">قدرة الألواح الشمسية</div>
            <div className="text-[0.9rem] font-black text-[#06294e] tabular-nums">{metrics.solarKwp.toFixed(2)} kWp</div>
          </div>
          <div>
            <div className="text-[0.68rem] text-[#475569] font-bold flex items-center justify-center gap-1">
              <span>سعة تخزين البطاريات</span>
              <BatteryCapacityInfoTooltip />
            </div>
            <div className="text-[0.9rem] font-black text-emerald-700 tabular-nums">{metrics.batteryKwh.toFixed(1)} kWh</div>
          </div>
          <div>
            <div className="text-[0.68rem] text-[#475569] font-bold">قدرة طاقة الرياح</div>
            <div className="text-[0.9rem] font-black text-[#06294e] tabular-nums">{metrics.windKw.toFixed(1)} kW</div>
          </div>
          <div>
            <div className="text-[0.68rem] text-[#475569] font-bold">الإجمالي الشامل للضريبة</div>
            <div className="text-[0.9rem] font-black text-[#f37021] tabular-nums">{formatMoney(pb.grandTotalInclusive)}</div>
          </div>
        </div>
        <div className="border border-sky-300 bg-sky-50/90 rounded-lg px-3 py-1.5 mb-2.5 text-[0.72rem] text-[#06294e] leading-snug">
          <strong>توضيح فني معتمد:</strong> إن <strong>قدرة النظام (System Capacity)</strong> (قدرة العاكس <strong>kW</strong> وقدرة الألواح <strong>kWp</strong> وقدرة الرياح <strong>kW</strong>) تختلف تقنياً عن <strong>سعة البطاريات (Battery Capacity)</strong> (<strong>kWh</strong>)؛ فقدرة النظام تمثل الاستطاعة الكهربائية الفورية للتشغيل والتوليد، بينما سعة البطاريات تمثل مخزون الطاقة بالبطاريات.
        </div>

        <table className="w-full border-collapse mb-2.5 text-[0.78rem] bg-white/90">
          <thead>
            <tr>
              <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[6%]">#</th>
              <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[17%]">
                التصنيف
              </th>
              <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold">
                المعدات والمواصفات الفنية المعتمدة
              </th>
              <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[10%]">
                الكمية
              </th>
              <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[22%]">
                الكفالة والضمان
              </th>
            </tr>
          </thead>
          <tbody>
            {state.selectedItems.map((item, idx) => {
              const eq = catalog.find((c) => c.id === item.eqId);
              if (!eq) return null;
              return (
                <tr key={item.eqId}>
                  <td className="border border-[#94a3b8] p-1.5 text-center font-extrabold">{idx + 1}</td>
                  <td className="border border-[#94a3b8] p-1.5 text-center font-bold text-[#06294e]">{eq.category}</td>
                  <td className="border border-[#94a3b8] p-1.5 font-bold">{eq.name}</td>
                  <td className="border border-[#94a3b8] p-1.5 text-center font-black text-[0.85rem] tabular-nums">{item.qty}</td>
                  <td className="border border-[#94a3b8] p-1.5 text-center">{eq.warranty}</td>
                </tr>
              );
            })}
            <tr className="bg-slate-50 text-[0.74rem]">
              <td colSpan={3} className="border border-[#94a3b8] p-1.5 text-left font-bold text-[#06294e]">
                صافي القيمة قبل الضريبة ({formatMoney(pb.netBeforeTax)}) + ضريبة القيمة المضافة {pb.vatRatePercent}% ({formatMoney(pb.vatAmount)}):
              </td>
              <td colSpan={2} className="border border-[#94a3b8] p-1.5 text-center font-extrabold text-[#06294e] tabular-nums">
                {pb.isInclusive ? 'مشمولة بالإجمالي' : 'مضافة للإجمالي'}
              </td>
            </tr>
            <tr className="bg-[#fff5ee]/95">
              <td colSpan={3} className="border border-[#94a3b8] p-2 text-left font-black text-[#06294e]">
                المجموع الإجمالي النهائي الشامل للعقد ({pb.currencyFull}) — سعر باقة متكاملة:
              </td>
              <td colSpan={2} className="border border-[#94a3b8] p-2 text-center font-black text-[0.98rem] text-[#f37021] tabular-nums">
                {formatMoney(pb.grandTotalInclusive)}
              </td>
            </tr>
          </tbody>
        </table>

        {(state.clientNeedsSummary ||
          state.executionDays ||
          state.warrantySummary ||
          state.termsConfig?.deliveryTerms ||
          state.termsConfig?.warrantyClause ||
          state.termsConfig?.penaltyClause ||
          customTermsLines.length > 0 ||
          (state.contractType === 'maintenance' && state.linkedInstallContract)) && (
          <div className="border border-[#94a3b8] rounded-lg p-2.5 bg-slate-50/95 text-[0.74rem] text-[#1e293b] mb-2.5">
            <div className="font-extrabold text-[#06294e] border-b border-slate-300 pb-1 mb-1.5">
              نقاط الاحتياج والشروط الخاصة المعتمدة:
            </div>
            <ul className="list-disc pr-4 space-y-1">
              {state.contractType === 'maintenance' &&
                state.maintenanceReason !== 'external' &&
                state.linkedInstallContract && (
                  <li className="marker:text-[#f37021]">
                    <strong>المرجع التعاقدي:</strong> تجديد عقد الصيانة بعد انتهاء المدة الأساسية لعقد التوريد والتركيب رقم{' '}
                    <span className="font-mono font-bold">{state.linkedInstallContract}</span>.
                  </li>
                )}
              {state.clientNeedsSummary && (
                <li className="marker:text-[#f37021]">
                  <strong>نطاق الاحتياج والموقع:</strong> {state.clientNeedsSummary}
                </li>
              )}
              {state.executionDays && (
                <li className="marker:text-[#f37021]">
                  <strong>
                    {state.contractType === 'supply'
                      ? 'مدة التوريد والتسليم:'
                      : 'مدة التنفيذ والتشغيل:'}
                  </strong>{' '}
                  خلال ({state.executionDays}) يوم عمل من تاريخ توقيع العقد واستلام الدفعة الأولى.
                </li>
              )}
              {state.termsConfig?.deliveryTerms && (
                <li className="marker:text-[#f37021]">
                  <strong>شروط التوريد والتسليم:</strong> {state.termsConfig.deliveryTerms}
                </li>
              )}
              {(state.warrantySummary || state.termsConfig?.warrantyClause) && (
                <li className="marker:text-[#f37021]">
                  <strong>الضمان والكفالة:</strong> {state.warrantySummary || state.termsConfig?.warrantyClause}
                </li>
              )}
              {state.termsConfig?.penaltyClause && (
                <li className="marker:text-[#f37021]">
                  <strong>شروط التأخير والإخلال:</strong> {state.termsConfig.penaltyClause}
                </li>
              )}
              {customTermsLines.map((line, idx) => (
                <li key={idx} className="marker:text-[#f37021]">
                  <strong>شرط إضافي ({idx + 1}):</strong> {line}
                </li>
              ))}
            </ul>
          </div>
        )}
      </>
    );
  };

  const renderAppendix2Table = () => (
    <>
      <div className="grid grid-cols-3 gap-2 bg-slate-50 border border-[#94a3b8] rounded-lg p-2.5 mb-3 text-center text-[0.76rem]">
        <div>
          <div className="text-[0.68rem] text-[#475569] font-bold">عدد الألواح المعتمدة</div>
          <div className="text-[0.9rem] font-black text-[#06294e]">{systemCounts.panelCount} لوح شمسي</div>
        </div>
        <div>
          <div className="text-[0.68rem] text-[#475569] font-bold">طبيعة ومكان التثبيت</div>
          <div className="text-[0.86rem] font-black text-[#06294e]">
            {MOUNTING_SURFACE_META[effectiveSurface].shortLabel}
          </div>
        </div>
        <div>
          <div className="text-[0.68rem] text-[#475569] font-bold">مسافة الكوابل التقديرية</div>
          <div className="text-[0.9rem] font-black text-[#f37021]">~{state.cableDistanceMeters ?? 20} متر</div>
        </div>
      </div>

      <table className="w-full border-collapse mb-3 text-[0.75rem] bg-white/95">
        <thead>
          <tr>
            <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold w-[5%]">#</th>
            <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold w-[19%]">التصنيف</th>
            <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold">
              البيان والمواصفات (حديد / كوابل / إكسسوارات)
            </th>
            <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold w-[13%]">الوحدة</th>
            <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold w-[11%]">الكمية التقديرية</th>
          </tr>
        </thead>
        <tbody>
          {appendix2Lines.map((acc, idx) => (
            <tr key={acc.id}>
              <td className="border border-[#94a3b8] p-1 text-center font-extrabold">{idx + 1}</td>
              <td className="border border-[#94a3b8] p-1 text-center font-bold text-[#06294e]">{acc.category}</td>
              <td className="border border-[#94a3b8] p-1 font-semibold">
                {acc.name}
                {acc.notes ? <span className="text-[0.68rem] text-slate-500 block">{acc.notes}</span> : null}
              </td>
              <td className="border border-[#94a3b8] p-1 text-center">{acc.unit}</td>
              <td className="border border-[#94a3b8] p-1 text-center font-black text-[#06294e]">{acc.qty}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="border border-[#94a3b8] rounded-lg p-2 bg-[#fff5ee]/80 text-[0.73rem] text-[#334155] mb-3">
        <strong>ملاحظة فنية:</strong> الكميات أعلاه محسوبة هندسياً بصورة تقريبية بناءً على عدد الألواح (
        <strong>{systemCounts.panelCount}</strong> لوح) ونوع التثبيت (
        <strong>{MOUNTING_SURFACE_META[effectiveSurface].shortLabel}</strong>)، وتخضع التعديلات الطفيفة في الموقع الفعلي
        للمسار الهندسي المعتمد دون المساس بالسلامة والمتانة الإنشائية.
      </div>
    </>
  );

  const renderSignatures = (firstTitle: string, secondTitle: string) => {
    const m0 = settings.managers[0] || COMPANY_INFO.managers[0];
    const m1 = settings.managers[1] || COMPANY_INFO.managers[1];
    return (
      <div className="grid grid-cols-2 gap-5 mt-3.5 pt-2.5 border-t-2 border-[#06294e]">
        <div className="border border-[#cbd5e1] rounded-lg p-2.5 px-3.5 bg-slate-50/90 min-h-[110px]">
          <h4 className="text-[0.85rem] font-extrabold text-[#06294e] mb-1.5 border-b border-dashed border-[#94a3b8] pb-1">
            الطرف الأول ({firstTitle}): {settings.companyNameAr}
          </h4>
          <div className="text-[0.78rem] mb-1 text-[#334155]">
            <strong>المفوض بالتوقيع:</strong> {m0.name} {m1 ? `/ ${m1.name}` : ''}
          </div>
          <div className="text-[0.78rem] mb-1 text-[#334155]">
            <strong>التوقيع والختم:</strong> ......................................................
          </div>
          <div className="text-[0.78rem] text-[#334155]">
            <strong>التاريخ:</strong> {state.contractDate}
          </div>
        </div>

        <div className="border border-[#cbd5e1] rounded-lg p-2.5 px-3.5 bg-slate-50/90 min-h-[110px]">
          <h4 className="text-[0.85rem] font-extrabold text-[#06294e] mb-1.5 border-b border-dashed border-[#94a3b8] pb-1">
            الطرف الثاني ({secondTitle}): {state.clientName}
          </h4>
          <div className="text-[0.78rem] mb-1 text-[#334155]">
            <strong>الاسم الكامل:</strong> {state.clientName}
          </div>
          <div className="text-[0.78rem] mb-1 text-[#334155]">
            <strong>التوقيع والختم:</strong> ......................................................
          </div>
          <div className="text-[0.78rem] text-[#334155]">
            <strong>التاريخ:</strong> {state.contractDate}
          </div>
        </div>
      </div>
    );
  };

  const renderClauseBlock = (title: string, children: React.ReactNode) => (
    <div className="mb-2.5">
      <div className="text-[0.84rem] font-extrabold text-[#06294e] bg-slate-100/95 border-r-4 border-[#f37021] py-0.5 px-2.5 mb-1.5 rounded-l">
        {title}
      </div>
      <div className="text-[0.77rem] text-[#1e293b] pr-1">{children}</div>
    </div>
  );

  const renderDocTitleBar = (title: string, pills: string[]) => (
    <div className="bg-gradient-to-l from-[#124275] to-[#06294e] text-white py-2 px-4 rounded-lg flex justify-between items-center mb-3">
      <h3 className="text-[1rem] font-extrabold">{title}</h3>
      <div className="flex gap-2.5 text-[0.75rem] font-bold">
        {pills.map((p, idx) => (
          <span key={idx} className="bg-white/15 px-2.5 py-0.5 rounded-md">
            {p}
          </span>
        ))}
      </div>
    </div>
  );

  const renderCopyPages = (copyIndex: number, totalCopies: number) => {
    const copyLabel =
      totalCopies === 2
        ? copyIndex === 1
          ? 'نسخة أصلية (1/2) — خاصة بالطرف الأول (الروافد)'
          : 'نسخة أصلية (2/2) — خاصة بالطرف الثاني (المشتري)'
        : 'نسخة أصلية معتمدة';

    if (state.contractType === 'supply') {
      const totalPages = 4;
      const supplyIncluded = [
        'كافة المعدات والأجهزة الأصلية المدرجة في ملحق رقم (1).',
        'الفحص الظاهري ومطابقة الأرقام التسلسلية قبل التسليم.',
        'تسليم كتيبات التشغيل وشهادات الكفالة المصنعية المعتمدة.',
        'الدعم الفني الاستشاري عن بعد لتوجيه الفني المنفذ لدى المشتري.',
      ];
      const supplyExcluded = [
        'أعمال التركيب الميداني أو التمديدات أو الهياكل المعدنية أو الحفر.',
        'أجور العمالة الفنية أو أجور النقل والرفع ما لم ينص على خلاف ذلك.',
        'القواطع الإضافية أو الكوابل غير المدرجة في ملحق رقم (1).',
        'تصاريح أو رسوم شركة الكهرباء أو الجهات البلدية.',
      ];

      return (
        <React.Fragment key={copyIndex}>
          {/* Page 1 */}
          <div className="contract-a4-page">
            {renderPageWatermark()}
            <div className="relative z-10 flex-1">
              {renderPageHeader(copyLabel)}
              {renderDocTitleBar('عقد بيع وشراء وتوريد معدات طاقة متجددة (توريد فقط بدون تركيب)', [
                `رقم: ${state.contractNumber}`,
                `التاريخ: ${state.contractDate}`,
              ])}
              <p className="text-[0.78rem] text-[#1e293b] mb-2">
                إنه في يوم <strong>{state.contractDate}</strong> في <strong>{state.signingLocation}</strong>، تم
                الاتفاق والتراضي بين الطرفين الموضحين أدناه بكامل الأهلية القانونية للتعاقد والتصرف:
              </p>
              {renderPartiesTable('البائع / المورد', 'المشتري')}

              {renderClauseBlock(
                'المادة الأولى: التمهيد وملاحق العقد',
                renderBulletList([
                  'تُعد المقدمة أعلاه وجدول بيانات الطرفين جزءاً لا يتجزأ من هذا العقد ومفسراً لأحكامه.',
                  'يشكل ملحق رقم (1) الخاص بالمعدات والمواصفات الفنية ومحضر الاستلام الموقعين وحدة قانونية واحدة متكاملة مع هذا العقد.',
                  'لا يعتد بأي اتفاقيات أو وعود شفهية سابقة تخالف ما ورد صراحةً في بنود هذا العقد وملاحقه.',
                ])
              )}

              {renderClauseBlock(
                'المادة الثانية: موضوع البيع والتوريد (بدون تركيب أو عمالة)',
                renderBulletList([
                  <>
                    يلتزم البائع ببيع وتوريد المعدات المبينة في <strong>ملحق رقم (1)</strong> بحالة جديدة ومطابقة للمواصفات المصنعية.
                  </>,
                  <>
                    إجمالي القدرات الموردة: عاكس <strong>{metrics.inverterKw.toFixed(1)} kW</strong>، ألواح شمسية{' '}
                    <strong>{metrics.solarKwp.toFixed(2)} kWp</strong>، وطاقة رياح{' '}
                    <strong>{metrics.windKw.toFixed(1)} kW</strong>
                    {metrics.batteryKwh > 0 && (
                      <>
                        ، وسعة تخزين بطاريات منفصلة <strong>{metrics.batteryKwh.toFixed(1)} kWh</strong> (تمثل مخزون الطاقة وليس قدرة التشغيل اللحظية).
                      </>
                    )}
                  </>,
                  <>
                    يقتصر هذا العقد على <strong>بيع وتسليم المعدات فقط</strong> خلال{' '}
                    <strong>({state.executionDays || 7}) يوم عمل</strong> من استلام الدفعة الأولى ولا يشمل أعمال تركيب أو تمديدات أو هياكل أو حفر.
                  </>,
                  'تنتهي التزامات البائع التسليمية فور توقيع محضر التسليم والاستلام من المشتري أو من ينوب عنه.',
                ])
              )}
            </div>
            {renderPageFooter(1, totalPages, copyLabel)}
          </div>

          {/* Page 2 */}
          <div className="contract-a4-page">
            {renderPageWatermark()}
            <div className="relative z-10 flex-1">
              {renderPageHeader(copyLabel)}
              {renderClauseBlock(
                'المادة الثالثة: السعر الشامل والضريبة وآلية السداد (قانون التجارة رقم 12 لسنة 1966م)',
                <>
                  {renderComprehensivePriceBox(supplyIncluded, supplyExcluded)}
                  {renderBulletList([
                    'تُعد الشيكات أو الكمبيالات المسلمة وسيلة وفاء مؤجلة وفق قانون التجارة رقم (12) لسنة 1966م، ولا تبرأ ذمة المشتري إلا بالتحصيل الفعلي في حساب البائع.',
                    'تعتبر الأسعار نهائية وشاملة للباقة الكاملة للمعدات الموردة ولا تظهر أسعار إفرادية منفصلة في ملحق المعدات.',
                  ])}
                </>
              )}

              {renderClauseBlock(
                'المادة الرابعة: احتفاظ البائع بالملكية وحقوق الضمان (القرار بقانون رقم 11 لسنة 2016م)',
                renderBulletList([
                  'يحتفظ البائع بالملكية القانونية الكاملة لكافة المعدات والأجهزة موضوع العقد لحين سداد كامل الثمن وتحصيل كافة الشيكات والأقساط فعلياً.',
                  'لا يُعد تسليم المعدات أو وجودها في حيازة المشتري انتقالاً للملكية قبل السداد التام لكامل الرصيد.',
                  'يحق للبائع تسجيل إشعار ضمان في سجل حقوق الضمان في الأموال المنقولة وفق القرار بقانون رقم (11) لسنة 2016م.',
                ])
              )}

              {renderClauseBlock(
                'المادة الخامسة: حيازة المعدات وتحمل المخاطر وحظر التصرف قبل السداد',
                renderBulletList([
                  'تنتقل حيازة المعدات وتبعة الهلاك أو الفقد أو التلف أو السرقة إلى المشتري من لحظة تسلمها من مستودعات البائع أو موقع التسليم.',
                  'يحظر على المشتري قبل سداد كامل الثمن بيع المعدات أو رهنها أو تأجيرها أو نقل حيازتها للغير بأي تصرف ناقل أو مقيد للملكية.',
                  'يلتزم المشتري بالمحافظة على المعدات بحالتها وتخزينها في مكان آمن وجاف بعيداً عن الرطوبة أو العبث.',
                ])
              )}
            </div>
            {renderPageFooter(2, totalPages, copyLabel)}
          </div>

          {/* Page 3 */}
          <div className="contract-a4-page">
            {renderPageWatermark()}
            <div className="relative z-10 flex-1">
              {renderPageHeader(copyLabel)}
              {renderClauseBlock(
                'المادة السادسة: شروط التركيب الخارجي والكفالات المصنعية',
                renderBulletList([
                  'تخضع المعدات للكفالات المصنعية الموضحة في ملحق رقم (1) وتغطي العيوب المصنعية فقط لدى الوكيل أو الشركة المصنعة.',
                  'يلتزم المشتري بتنفيذ التركيب والتشغيل عبر مهندس أو فني مختص ووفق دليل الشركة المصنعة واشتراطات التأريض (Earthing) والحماية الكهربائية.',
                  'يسقط الضمان المصنعي فوراً في حال سوء التركيب أو التوصيل الخاطئ أو زيادة الأحمال أو العبث بالبرمجة أو فتح الأجهزة أو الصواعق.',
                ])
              )}

              {renderClauseBlock(
                'المادة السابعة: الفحص عند الاستلام وحماية المستهلك (قانون رقم 21 لسنة 2005م)',
                renderBulletList([
                  'يلتزم المشتري بمعاينة المعدات وفحص مطابقتها للمواصفات والكميات والأرقام التسلسلية ظاهرياً وقت التسليم.',
                  'يُعد التوقيع على محضر الاستلام إقراراً بسلامة المعدات الظاهرية وخلوها من الكسر أو النقص العددي.',
                  'لا يخل التوقيع بحق المشتري في الرجوع ضمن الكفالة المصنعية عن أي عيب مصنعي خفي وفق قانون حماية المستهلك رقم (21) لسنة 2005م.',
                ])
              )}

              {renderClauseBlock(
                'المادة الثامنة: الإخلال بالسداد وحقوق البائع التنفيذية',
                renderBulletList([
                  'يُعد تأخر المشتري عن سداد أي قسط أو ارتجاع أي شيك لأكثر من (15) يوماً إخلالاً جوهرياً بالعقد.',
                  'يحق للبائع عند الإخلال اعتبار كامل الرصيد المتبقي حال الأداء فوراً دون حاجة لإخطار عدلي، أو فسخ العقد واسترداد المعدات عبر دائرة التنفيذ وفق القرار بقانون رقم (11) لسنة 2016م.',
                  'يحتفظ البائع بكامل حقه في المطالبة بالتعويض عن الاستهلاك أو النقصان أو الضرر المادي الناتج عن الإخلال.',
                ])
              )}

              {renderClauseBlock(
                'المادة التاسعة: القوة القاهرة والقانون الواجب التطبيق والاختصاص القضائي',
                renderBulletList([
                  'تسري أحكام القوة القاهرة والظروف الطارئة وفق مجلة الأحكام العدلية والقوانين المدنية السارية في دولة فلسطين عند تعذر التوريد لأسباب قاهرة.',
                  'يخضع هذا العقد ويفسر وفق التشريعات النافذة في دولة فلسطين وتختص محاكم مدينة الخليل النظامية بنظر أي نزاع ينشأ عنه.',
                  'لا يعتد بأي تعديل أو ملحق لهذا العقد ما لم يكن محرراً وموقعاً من كلا الطرفين.',
                  'حُرر هذا العقد من نسختين أصليتين باللغة العربية بيد كل طرف نسخة للعمل بموجبها بعد التوقيع.',
                ])
              )}
              {renderSignatures('البائع', 'المشتري')}
            </div>
            {renderPageFooter(3, totalPages, copyLabel)}
          </div>

          {/* Page 4 */}
          <div className="contract-a4-page">
            {renderPageWatermark()}
            <div className="relative z-10 flex-1">
              {renderPageHeader(copyLabel)}
              {renderDocTitleBar('ملحق رقم (1) — جدول المعدات الموردة والمواصفات الفنية (بدون تركيب)', [
                `تابع للعقد: ${state.contractNumber}`,
              ])}
              {renderAppendixTable()}
              {renderSignatures('البائع', 'المشتري')}
            </div>
            {renderPageFooter(4, totalPages, copyLabel)}
          </div>
        </React.Fragment>
      );
    }

    if (state.contractType === 'turnkey') {
      const totalPages = showAppendix2InPrint ? 6 : 5;
      const embeddedMaintMonths = state.freeMaintMonths === 12 ? 12 : 6;
      const embeddedMaintLabel = embeddedMaintMonths === 12 ? 'سنة كاملة (12 شهراً)' : '6 أشهر';
      const instStartRef = state.installationDate || state.contractDate;
      const embeddedMaintEnd = addMonthsIso(instStartRef, embeddedMaintMonths);
      const estAnnualFee = Number(state.annualMaintFee) || 1800;

      const turnkeyIncluded = [
        'توريد كافة المعدات والأجهزة الأصلية المبينة في ملحق رقم (1).',
        showAppendix2InPrint
          ? 'الهياكل المعدنية المجلفنة والكوابل والقواطع وإكسسوارات الحماية وفق ملحق رقم (2).'
          : 'الهياكل المعدنية وأعمال التثبيت والكوابل وقواطع الحماية اللازمة للتشغيل.',
        'التركيب الهندسي والبرمجة وتفعيل نظام المراقبة الذكي والتشغيل الفعلي.',
        `الصيانة الوقائية والدورية المدمجة لمدة (${embeddedMaintLabel}) بواقع (${state.visitsPerYear || 4}) زيارات سنوياً.`,
      ];
      const turnkeyExcluded = [
        'رسوم وتصاريح وتعديلات شركة الكهرباء أو البلدية أو العداد ثنائي الاتجاه.',
        'الأعمال المدنية أو التكسير أو الحفر أو إنشاء غرف/مظلات خاصة أو تقوية السطح إن لزم.',
        'تعديل شبكة الكهرباء الداخلية القديمة للمبنى أو معالجة أعطالها السابقة.',
        'أي توسعة أو إضافة ألواح أو بطاريات لاحقة خارج بنود ملحق رقم (1).',
      ];

      return (
        <React.Fragment key={copyIndex}>
          {/* Page 1 */}
          <div className="contract-a4-page">
            {renderPageWatermark()}
            <div className="relative z-10 flex-1">
              {renderPageHeader(copyLabel)}
              {renderDocTitleBar('عقد موحد: توريد وتركيب وتشغيل وصيانة نظام طاقة متجددة', [
                `رقم: ${state.contractNumber}`,
                `التاريخ: ${state.contractDate}`,
              ])}
              <p className="text-[0.78rem] text-[#1e293b] mb-2">
                إنه في يوم <strong>{state.contractDate}</strong> في <strong>{state.signingLocation}</strong>، تم
                الاتفاق والتراضي بين كل من الطرفين المذكورين أدناه بكامل الأهلية القانونية:
              </p>
              {renderPartiesTable('الطرف الأول / المقاول المنفذ', 'الطرف الثاني / صاحب العمل')}

              {renderClauseBlock(
                'المادة (1): التمهيد وملاحق العقد',
                renderBulletList([
                  'تُعد المقدمة أعلاه وجدول بيانات الطرفين جزءاً أساسياً لا يتجزأ من هذا العقد الموحد.',
                  showAppendix2InPrint
                    ? 'يُعتبر ملحق رقم (1) للمعدات وملحق رقم (2) للحديد والإكسسوارات والمخططات الهندسية ومحضر التشغيل الفعلي وحدة قانونية واحدة مع العقد.'
                    : 'يُعتبر ملحق رقم (1) للمعدات والمخططات الهندسية ومحضر التشغيل والاستلام الفعلي وحدة قانونية واحدة مع العقد.',
                  'لا يعتد بأي تعديل على المواصفات أو البنود إلا بموافقة خطية موقعة من كلا الطرفين.',
                ])
              )}

              {renderClauseBlock(
                'المادة (2): نطاق الأعمال والقدرة الفنية المعتمدة',
                renderBulletList([
                  'يلتزم الطرف الأول بتوريد وتركيب وفحص وبرمجة وتشغيل وصيانة نظام طاقة متجددة متكامل في موقع الطرف الثاني المبين أعلاه.',
                  <>
                    القدرات الفنية للنظام: عاكس بقدرة <strong>{metrics.inverterKw.toFixed(1)} kW</strong>، وألواح شمسية بقدرة{' '}
                    <strong>{metrics.solarKwp.toFixed(2)} kWp</strong>، وتوربينات رياح بقدرة{' '}
                    <strong>{metrics.windKw.toFixed(1)} kW</strong>.
                  </>,
                  ...(metrics.batteryKwh > 0
                    ? [
                        <>
                          سعة تخزين البطاريات المنفصلة: <strong>{metrics.batteryKwh.toFixed(1)} kWh</strong> (تمثل مخزون الطاقة بالكيلوواط ساعة وليس قدرة التشغيل اللحظية kW).
                        </>,
                      ]
                    : []),
                  <>
                    يشمل العقد مدة تنفيذ قدرها <strong>({state.executionDays || 10}) يوم عمل</strong> من تاريخ التوقيع واستلام الدفعة الأولى، مع صيانة رسمية مدمجة لمدة{' '}
                    <strong>{embeddedMaintLabel}</strong>.
                  </>,
                ])
              )}
            </div>
            {renderPageFooter(1, totalPages, copyLabel)}
          </div>

          {/* Page 2 */}
          <div className="contract-a4-page">
            {renderPageWatermark()}
            <div className="relative z-10 flex-1">
              {renderPageHeader(copyLabel)}
              {renderClauseBlock(
                'المادة (3): القيمة الإجمالية الشاملة والضريبة وجدول الدفعات',
                <>
                  {renderComprehensivePriceBox(turnkeyIncluded, turnkeyExcluded)}
                  {renderBulletList([
                    <>
                      تبدأ مدة التنفيذ والتركيب <strong>({state.executionDays || 10}) يوم عمل</strong> من تاريخ استلام الدفعة الأولى، وتمدد تلقائياً بعدد أيام الظروف الجوية القاهرة أو تأخر تجهيز الموقع.
                    </>,
                    'تُعد الشيكات أداة وفاء وفق قانون التجارة رقم (12) لسنة 1966م ولا تبرأ ذمة الطرف الثاني إلا بالتحصيل الفعلي في حساب الطرف الأول.',
                  ])}
                </>
              )}

              {renderClauseBlock(
                'المادة (4): احتفاظ الطرف الأول بالملكية (القرار بقانون رقم 11 لسنة 2016م)',
                renderBulletList([
                  'يحتفظ الطرف الأول بالملكية القانونية الكاملة لكافة المعدات والأجهزة والهياكل الموردة والمركبة لحين تحصيل كامل قيمة العقد وجميع الشيكات فعلياً.',
                  'لا يُعد التركيب في موقع الطرف الثاني تنازلاً عن الملكية قبل السداد الكامل وفق القرار بقانون رقم (11) لسنة 2016م بشأن حقوق الضمان في الأموال المنقولة.',
                  'يحق للطرف الأول تسجيل إشعار ضمان في السجل القانوني المختص لحين تمام السداد.',
                ])
              )}

              {renderClauseBlock(
                'المادة (5): التزامات الطرف الأول (الروافد) والمعايير الهندسية',
                renderBulletList([
                  'تنفيذ كافة الأعمال وفق الأصول الهندسية ومتطلبات سلطة الطاقة والموارد الطبيعية الفلسطينية وشركات توزيع الكهرباء.',
                  'تثبيت الهياكل المعدنية المجلفنة بمعايير أمان ومقاومة عالية للرياح والعوامل الجوية.',
                  'برمجة العاكس ومعايرة منظومة الحماية وتفعيل نظام المراقبة الذكي عبر الإنترنت (Wi-Fi) عند توفر الشبكة.',
                  'تسليم النظام جاهزاً للعمل بكامل كفاءته بموجب محضر استلام وتشغيل فني موقع بين الطرفين.',
                ])
              )}
            </div>
            {renderPageFooter(2, totalPages, copyLabel)}
          </div>

          {/* Page 3 */}
          <div className="contract-a4-page">
            {renderPageWatermark()}
            <div className="relative z-10 flex-1">
              {renderPageHeader(copyLabel)}
              {renderClauseBlock(
                'المادة (6): التزامات الطرف الثاني (العميل) وتجهيز الموقع',
                renderBulletList([
                  'تجهيز موقع التركيب وإزالة أي عوائق وتوفير نقطة تأريض (Earthing) مطابقة للمواصفات الهندسية.',
                  'استخراج تصاريح شركة الكهرباء البلدية أو الإقليمية وسداد رسوم الربط والعدادات إن وجدت.',
                  'تمكين الطواقم الهندسية والفنية التابعة للروافد من الوصول الآمن والميسر إلى الموقع أثناء التنفيذ والصيانة.',
                  'الالتزام بسداد الدفعة الأولى وكافة الشيكات والأقساط في مواعيد استحقاقها المحددة.',
                ])
              )}

              {renderClauseBlock(
                `المادة (7): الصيانة الوقائية الرسمية المدمجة لمدة (${embeddedMaintLabel})`,
                renderBulletList([
                  'يُعد هذا العقد عقداً موحداً شاملاً للتوريد والتركيب والصيانة دون حاجة لإبرام عقد صيانة منفصل خلال الفترة الأساسية.',
                  <>
                    تلتزم <strong>{settings.companyNameAr}</strong> بتقديم خدمات الصيانة الوقائية والدورية والمراقبة عن بعد لمدة{' '}
                    <strong>({embeddedMaintLabel})</strong> تبدأ من تاريخ التشغيل (<strong>{instStartRef}</strong>) وتنتهي بتاريخ (
                    <strong>{embeddedMaintEnd}</strong>).
                  </>,
                  <>
                    تشمل الصيانة المدمجة عدد <strong>({state.visitsPerYear || 4}) زيارات وقائية مجدولة سنوياً</strong> (أو ما يعادلها خلال المدة) دون رسوم كشف أو عمالة إضافية.
                  </>,
                  'لا تشمل الصيانة المجانية الأعطال الناتجة عن الكوارث الطبيعية أو سوء الاستخدام أو انقطاع/تذبذب الشبكة العمومية أو العبث بالأجهزة.',
                ])
              )}

              {renderClauseBlock(
                'المادة (8): تجديد خدمة الصيانة اختيارياً بعد انتهاء المدة الأساسية',
                renderBulletList([
                  <>
                    تنتهي فترة الصيانة الرسمية المدمجة بتاريخ <strong>({embeddedMaintEnd})</strong>.
                  </>,
                  <>
                    يحق للطرف الثاني اختيارياً تجديد الصيانة الدورية بعقد سنوي منفصل ببدل سنوي تقديري قدره{' '}
                    <strong>{formatMoney(estAnnualFee)}</strong> (أو ما يتفق عليه الطرفان حينه).
                  </>,
                  'يضمن التجديد السنوي استمرار المراقبة الحثيثة والحفاظ على أعلى كفاءة إنتاجية للنظام.',
                ])
              )}

              {renderClauseBlock(
                'المادة (9): الكفالات المصنعية وحدود الإنتاجية',
                renderBulletList([
                  'تسري مدد الكفالة المصنعية لكل قطعة وفق الجدول التفصيلي المعتمد في ملحق رقم (1).',
                  'تُقدر الإنتاجية الكهربائية المتوقعة وفق الظروف القياسية العالمية (STC) وسرعات الرياح التصميمية.',
                  'لا يتحمل المقاول أي مسؤولية عن انخفاض الإنتاجية الناتج عن تقلبات الطقس أو الغبار أو التظليل المستجد أو ارتفاع أحمال المبنى.',
                ])
              )}
            </div>
            {renderPageFooter(3, totalPages, copyLabel)}
          </div>

          {/* Page 4 */}
          <div className="contract-a4-page">
            {renderPageWatermark()}
            <div className="relative z-10 flex-1">
              {renderPageHeader(copyLabel)}
              {renderClauseBlock(
                'المادة (10): سلامة الشبكة الكهربائية الداخلية للمبنى',
                renderBulletList([
                  'يُعد الطرف الثاني مسؤولاً عن سلامة التمديدات والقواطع الداخلية القائمة داخل المبنى قبل نقطة ربط النظام.',
                  'تخلي الروافد مسؤوليتها عن أي أعطال كهربائية سابقة في شبكة المبنى أو أحمال غير متوازنة تتجاوز قدرة النظام التصميمية.',
                  'لا تتحمل الروافد مسؤولية الأضرار الناجمة عن الارتفاع المفاجئ أو التذبذب الحاد في تيار الشبكة العمومية.',
                ])
              )}

              {renderClauseBlock(
                'المادة (11): حظر العبث أو التعديل من أطراف خارجية',
                renderBulletList([
                  'يحظر على الطرف الثاني السماح لأي جهة أو فني غير معتمد خطياً من الروافد بفتح الأجهزة أو تعديل برمجة العاكس.',
                  'يحظر إضافة ألواح أو بطاريات أو توربينات أو أحمال جديدة على المنظومة دون موافقة هندسية خطية مسبقة.',
                  'تسقط كفالة التركيب والصيانة المدمجة فوراً في حال ثبوت أي عبث أو تعديل فني من طرف خارجي.',
                ])
              )}

              {renderClauseBlock(
                'المادة (12): الإخلال والتأخر في السداد والشيكات',
                renderBulletList([
                  'يُعد تأخر سداد أي دفعة أو ارتجاع أي شيك لأكثر من (15) يوماً إخلالاً جوهرياً بشروط التعاقد.',
                  'يحق للطرف الأول عند الإخلال تعليق خدمات الصيانة والضمان فوراً لحين تصويب الأوضاع المالية.',
                  'يحق للطرف الأول استيفاء كامل الرصيد فوراً أو فسخ العقد واسترداد المعدات قانوناً وفق القرار بقانون رقم (11) لسنة 2016م وقانون التجارة رقم (12) لسنة 1966م مع حفظ حقه بالتعويض.',
                ])
              )}

              {renderClauseBlock(
                'المادة (13): القوة القاهرة والقانون الفلسطيني والاختصاص القضائي',
                renderBulletList([
                  'تسري أحكام القوة القاهرة والظروف الطارئة وفق مجلة الأحكام العدلية والقوانين المدنية السارية في دولة فلسطين.',
                  'يخضع هذا العقد ويفسر وفق القوانين والأنظمة النافذة في دولة فلسطين.',
                  'تختص محاكم مدينة الخليل النظامية مكانياً ونوعياً بالنظر في أي نزاع ينشأ عن تنفيذ أو تفسير هذا العقد.',
                  'حُرر هذا العقد من نسختين أصليتين باللغة العربية بيد كل طرف نسخة للعمل بموجبها بعد التوقيع.',
                ])
              )}
              {renderSignatures('الطرف الأول (الروافد)', 'الطرف الثاني (العميل)')}
            </div>
            {renderPageFooter(4, totalPages, copyLabel)}
          </div>

          {/* Page 5 */}
          <div className="contract-a4-page">
            {renderPageWatermark()}
            <div className="relative z-10 flex-1">
              {renderPageHeader(copyLabel)}
              {renderDocTitleBar('ملحق رقم (1) — مكونات النظام والمواصفات الفنية المعتمدة', [
                `تابع للعقد: ${state.contractNumber}`,
              ])}
              {renderAppendixTable()}
              {renderSignatures('الطرف الأول (الروافد)', 'الطرف الثاني (العميل)')}
            </div>
            {renderPageFooter(5, totalPages, copyLabel)}
          </div>

          {/* Page 6: Appendix 2 (Steel & Accessories Detailed Estimate) */}
          {showAppendix2InPrint && (
            <div className="contract-a4-page">
              {renderPageWatermark()}
              <div className="relative z-10 flex-1">
                {renderPageHeader(copyLabel)}
                {renderDocTitleBar('ملحق رقم (2) — كشف الحديد والهياكل والكوابل والإكسسوارات التقديرية', [
                  `تابع للعقد: ${state.contractNumber}`,
                ])}
                {renderAppendix2Table()}
                {renderSignatures('الطرف الأول (الروافد)', 'الطرف الثاني (العميل)')}
              </div>
              {renderPageFooter(6, totalPages, copyLabel)}
            </div>
          )}
        </React.Fragment>
      );
    }

    // Standalone Maintenance Contract (4 pages: 3 Legal Pages + Appendix 1)
    const totalPages = 4;
    const maintReason: MaintenanceReason =
      state.maintenanceReason || (state.linkedInstallContract ? 'renewal' : 'external');
    const maintDocTitle =
      maintReason === 'renewal'
        ? 'عقد صيانة دورية ووقائية سنوي (تجديد بعد انتهاء المدة الأساسية)'
        : 'عقد صيانة دورية ووقائية سنوي (عملاء خارجيون)';

    const maintIncluded = [
      `عدد (${state.visitsPerYear}) زيارات تفقدية وقائية مجدولة سنوياً مع تقرير فني موثق (Check List).`,
      'تغطية مصاريف تنقلات الطواقم الهندسية والفنية إلى موقع العميل المحدد.',
      'تحديث برمجيات العاكس ومنظمات الشحن (Firmware) ومعايرة إعدادات البطاريات.',
      'الدعم الفني الهاتفي والمراقبة عن بعد والزيارات الطارئة عند البلاغ الفني.',
    ];
    const maintExcluded = [
      'أثمان قطع الغيار أو البطاريات أو القواطع المستبدلة خارج نطاق الكفالة المصنعية.',
      'أعمال التنظيف الدوري المتكرر للألواح الشمسية ما لم ينص على خلاف ذلك.',
      'إعادة بناء أو تعديل الهياكل المعدنية أو تمديدات الشبكة الداخلية للمبنى.',
      'الأضرار الناتجة عن الصواعق أو الحريق أو ارتفاع الجهد أو عبث الغير.',
    ];

    return (
      <React.Fragment key={copyIndex}>
        {/* Page 1 */}
        <div className="contract-a4-page">
          {renderPageWatermark()}
          <div className="relative z-10 flex-1">
            {renderPageHeader(copyLabel)}
            {renderDocTitleBar(maintDocTitle, [
              `رقم: ${state.contractNumber}`,
              `التاريخ: ${state.contractDate}`,
            ])}
            <p className="text-[0.78rem] text-[#1e293b] mb-2">
              إنه في يوم <strong>{state.contractDate}</strong> في <strong>{state.signingLocation}</strong>، تم
              الاتفاق بين الطرفين بكامل الأهلية القانونية على ما يلي:
            </p>
            {renderPartiesTable('مقدم خدمة الصيانة', 'العميل / المستفيد')}

            {renderClauseBlock(
              'المادة الأولى: التمهيد ونطاق الصيانة',
              renderBulletList([
                <>
                  تلتزم <strong>{settings.companyNameAr}</strong> بتقديم خدمات الصيانة الدورية والوقائية والفحص الفني للأنظمة والمعدات المحددة في{' '}
                  <strong>ملحق رقم (1)</strong> في موقع العميل.
                </>,
                maintReason === 'renewal' ? (
                  <>
                    يصدر هذا العقد بصفته <strong>تجديداً لخدمة الصيانة بعد انتهاء المدة الأساسية المدمجة</strong>
                    {state.linkedInstallContract ? (
                      <>
                        {' '}
                        لعقد التوريد والتركيب المرجعي رقم (<strong>{state.linkedInstallContract}</strong>).
                      </>
                    ) : (
                      '.'
                    )}
                  </>
                ) : (
                  <>
                    يصدر هذا العقد بصفته <strong>عقد صيانة لعميل خارجي</strong> وبعد إجراء المعاينة الفنية الميدانية الأولية لحالة المنظومة.
                  </>
                ),
                'يُعد ملحق رقم (1) وجدول التقارير الدورية جزءاً لا يتجزأ من هذا العقد.',
              ])
            )}

            {renderClauseBlock(
              'المادة الثانية: مدة سريان العقد السنوي والتجديد',
              renderBulletList([
                <>
                  يبدأ سريان عقد الصيانة السنوي اعتباراً من تاريخ <strong>{state.maintStart}</strong>.
                </>,
                <>
                  ينتهي سريان العقد بتاريخ <strong>{state.maintEnd}</strong>، وتبدأ فترة إشعار التجديد السنوي بتاريخ{' '}
                  <strong>{state.maintRenew}</strong>.
                </>,
                'يخضع أي تمديد أو تجديد سنوي لموافقة الطرفين قبل انتهاء المدة الأصلية.',
              ])
            )}

            {renderClauseBlock(
              'المادة الثالثة: برنامج الزيارات التفقدية (Check List) والدعم الفني',
              renderBulletList([
                <>
                  يتضمن العقد عدد <strong>({state.visitsPerYear}) زيارات تفقدية مجدولة سنوياً</strong> بالإضافة إلى الزيارات الطارئة عند البلاغ والدعم الهاتفي.
                </>,
                'إعداد تقرير فني موثق في كل زيارة وفق القائمة التفقدية (Check List) لفحص الألواح، العاكس، البطاريات، التأريض، القواطع، والتوصيلات الحرارية.',
                'تحديث برمجيات العاكس ومنظمات الشحن (Firmware Upgrade) ومعايرة إعدادات البطاريات عند اللزوم.',
              ])
            )}
          </div>
          {renderPageFooter(1, totalPages, copyLabel)}
        </div>

        {/* Page 2 */}
        <div className="contract-a4-page">
          {renderPageWatermark()}
          <div className="relative z-10 flex-1">
            {renderPageHeader(copyLabel)}
            {renderClauseBlock(
              'المادة الرابعة: الرسوم السنوية الشاملة والضريبة وآلية السداد',
              <>
                {renderComprehensivePriceBox(maintIncluded, maintExcluded)}
                {renderBulletList([
                  'تستحق رسوم الصيانة السنوية وفق جدول الدفعات الموضح أعلاه، ولا تبرأ الذمة في الشيكات المؤجلة إلا بالتحصيل الفعلي.',
                  'في حال الحاجة لاستبدال أي قطعة خارج الكفالة المصنعية يتم تقديم عرض سعر مسبق للعميل للموافقة عليه قبل التركيب.',
                ])}
              </>
            )}

            {renderClauseBlock(
              'المادة الخامسة: التنقلات والتغطية الميدانية',
              renderBulletList([
                'يشمل هذا العقد كافة مصاريف تنقلات الطواقم الهندسية والفنية التابعة للروافد إلى موقع العميل المحدد في صدر العقد.',
                'تغطي الخدمة الزيارات الدورية المبرمجة وبلاغات الأعطال الفنية الطارئة خلال ساعات الدوام الرسمي.',
                'لا يشمل العقد نقل المنظومة إلى موقع آخر أو فكها وإعادة تركيبها إلا بموجب اتفاق مستقل.',
              ])
            )}

            {renderClauseBlock(
              'المادة السادسة: قطع الغيار الأصلية وحظر تدخل الغير أو التحويل',
              renderBulletList([
                'تلتزم الروافد باعتماد قطع غيار أصلية مطابقة لمواصفات الشركة المصنعة عند أي عملية استبدال.',
                'لا يجوز تحويل هذا العقد إلى طرف ثالث أو نقل المعدات لموقع آخر دون موافقة خطية مسبقة من الروافد.',
                'في حال استخدام قطع غيار غير أصلية أو تدخل فنيين من خارج الروافد يلتغي التزام الصيانة والكفالة فوراً.',
              ])
            )}
          </div>
          {renderPageFooter(2, totalPages, copyLabel)}
        </div>

        {/* Page 3 */}
        <div className="contract-a4-page">
          {renderPageWatermark()}
          <div className="relative z-10 flex-1">
            {renderPageHeader(copyLabel)}
            {renderClauseBlock(
              'المادة السابعة: التزامات العميل وسلامة الموقع والوصول الآمن',
              renderBulletList([
                'تمكين الطواقم الفنية من الوصول الآمن والميسر إلى السطح وغرفة العاكس والبطاريات في المواعيد المنسقة.',
                'توفير مصدر إنارة وتهوية وتأريض (Earthing) سليم في موقع الأجهزة وفق متطلبات السلامة.',
                'الإبلاغ الفوري عن أي إنذار أو خلل ظاهر دون محاولة الإصلاح الذاتي أو فصل القواطع بشكل غير صحيح.',
              ])
            )}

            {renderClauseBlock(
              'المادة الثامنة: حدود المسؤولية والقوة القاهرة',
              renderBulletList([
                'لا تتحمل الروافد أي مسؤولية عن الأعطال الناتجة عن القوة القاهرة وفق مجلة الأحكام العدلية أو الصواعق أو الحريق.',
                'يخرج عن مسؤولية الروافد أي تلف ناتج عن سوء الاستخدام أو ارتفاعات الجهد المفاجئة من الشبكة العمومية أو العبث بالأجهزة.',
                'تنحصر مسؤولية الروافد في تنفيذ أعمال الصيانة الدورية والفنية وفق الأصول الهندسية المتعارف عليها.',
              ])
            )}

            {renderClauseBlock(
              'المادة التاسعة: التجديد والإنهاء والقانون الفلسطيني والاختصاص',
              renderBulletList([
                'يجدد هذا العقد سنوياً بموافقة الطرفين ما لم يخطر أحد الطرفين الآخر خطياً بعدم رغبته بالتجديد قبل (30) يوماً على الأقل من انتهاء المدة.',
                'يخضع هذا العقد ويفسر وفق التشريعات والقوانين النافذة في دولة فلسطين.',
                'تختص محاكم مدينة الخليل النظامية مكانياً ونوعياً بالنظر في أي نزاع ينشأ عن تنفيذ هذا العقد أو تفسيره.',
                'حُرر هذا العقد من نسختين أصليتين باللغة العربية بيد كل طرف نسخة للعمل بموجبها بعد التوقيع.',
              ])
            )}
            {renderSignatures('الطرف الأول (الروافد)', 'الطرف الثاني (العميل)')}
          </div>
          {renderPageFooter(3, totalPages, copyLabel)}
        </div>

        {/* Page 4 */}
        <div className="contract-a4-page">
          {renderPageWatermark()}
          <div className="relative z-10 flex-1">
            {renderPageHeader(copyLabel)}
            {renderDocTitleBar('ملحق رقم (1) — المعدات المشمولة بعقد الصيانة', [
              `تابع لعقد الصيانة: ${state.contractNumber}`,
            ])}
            {renderAppendixTable()}
            {renderSignatures('الطرف الأول (الروافد)', 'الطرف الثاني (العميل)')}
          </div>
          {renderPageFooter(4, totalPages, copyLabel)}
        </div>
      </React.Fragment>
    );
  };

  const quickSelectedEq = catalog.find((e) => e.id === quickEqId);
  const filteredCatalog = catalog.filter((c) => {
    const matchCat = catalogFilter === 'ALL' || c.category === catalogFilter;
    const q = catalogSearch.trim().toLowerCase();
    const matchSearch =
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q) ||
      c.suppliers.some((s) => s.name.toLowerCase().includes(q));
    return matchCat && matchSearch;
  });
  const activeContracts = useMemo(
    () => savedContracts.filter((sc) => !isContractArchived(sc.state)),
    [savedContracts]
  );

  const archivedContracts = useMemo(
    () => savedContracts.filter((sc) => isContractArchived(sc.state)),
    [savedContracts]
  );

  const olderActiveContracts = useMemo(
    () => activeContracts.filter((sc) => isContractOlderThanDays(sc.state, 90)),
    [activeContracts]
  );

  type ContractExpirationSeverity = 'expired' | 'urgent' | 'upcoming';
  interface ContractExpirationAlert {
    contract: SavedContract;
    expiryDate: string;
    daysLeft: number;
    thresholdDays: number;
    severity: ContractExpirationSeverity;
  }

  const contractExpirationAlerts = useMemo<ContractExpirationAlert[]>(() => {
    const items: ContractExpirationAlert[] = [];
    activeContracts.forEach((sc) => {
      const expiryDate = getContractExpiryDate(sc.state);
      if (!expiryDate) return;
      const daysLeft = getDaysUntilIso(expiryDate);
      if (daysLeft === null) return;
      const thresholdDays = getContractAlertWindowDays(sc.state, expiryAlertWindowDays);
      if (daysLeft <= thresholdDays) {
        const severity: ContractExpirationSeverity =
          daysLeft < 0 ? 'expired' : daysLeft <= 7 ? 'urgent' : 'upcoming';
        items.push({ contract: sc, expiryDate, daysLeft, thresholdDays, severity });
      }
    });
    return items.sort((a, b) => a.daysLeft - b.daysLeft);
  }, [activeContracts, expiryAlertWindowDays]);

  const expiringAlertById = useMemo(() => {
    const map = new Map<string, ContractExpirationAlert>();
    contractExpirationAlerts.forEach((a) => map.set(a.contract.id, a));
    return map;
  }, [contractExpirationAlerts]);

  const expiredContractsCount = contractExpirationAlerts.filter((a) => a.severity === 'expired').length;
  const urgentContractsCount = contractExpirationAlerts.filter((a) => a.severity === 'urgent').length;

  const scheduledWhatsAppQueue = useMemo(() => {
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const [schedH, schedM] = (waScheduleConfig.sendTime || '09:00').split(':').map(Number);
    const schedMinutes = (Number.isFinite(schedH) ? schedH : 9) * 60 + (Number.isFinite(schedM) ? schedM : 0);
    const cooldownMs = Math.max(1, waScheduleConfig.repeatEveryDays) * 24 * 60 * 60 * 1000;

    return activeContracts
      .map((sc) => {
        const expiryDate = getContractExpiryDate(sc.state);
        if (!expiryDate) return null;
        const daysLeft = getDaysUntilIso(expiryDate);
        if (daysLeft === null || daysLeft >= waScheduleConfig.triggerDaysBefore) return null;

        const matchedClient = clients.find(
          (c) => (c.name || '').trim().toLowerCase() === (sc.state.clientName || '').trim().toLowerCase()
        );
        const phone = (sc.state.clientPhone || matchedClient?.phone || '').trim();
        const hasValidPhone = Boolean(normalizeWhatsAppPhone(phone));
        const log = waReminderLogs[sc.id];
        const sentRecently = Boolean(
          log && now.getTime() - new Date(log.lastSentAt).getTime() < cooldownMs
        );

        const status: 'missing_phone' | 'sent' | 'due_now' | 'scheduled' = !hasValidPhone
          ? 'missing_phone'
          : sentRecently
          ? 'sent'
          : waScheduleConfig.enabled && nowMinutes >= schedMinutes
          ? 'due_now'
          : 'scheduled';

        const tplKey = daysLeft <= 7 ? 'urgent' : waScheduleConfig.templateKey;
        const message = buildRenewalReminderMessage(sc.state, tplKey, expiryDate, daysLeft);
        const waUrl = buildWhatsAppUrl(phone, message);

        return {
          contract: sc,
          expiryDate,
          daysLeft,
          phone,
          hasValidPhone,
          log,
          status,
          message,
          waUrl,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [activeContracts, clients, waScheduleConfig, waReminderLogs]);

  const dueWhatsAppRemindersCount = scheduledWhatsAppQueue.filter((item) => item.status === 'due_now').length;

  const availableContractEngineers = useMemo(() => {
    const set = new Set<string>();
    settings.managers.forEach((m) => {
      if (m.name?.trim()) set.add(m.name.trim());
    });
    savedContracts.forEach((sc) => {
      if (sc.state.assignedEngineer?.trim()) set.add(sc.state.assignedEngineer.trim());
    });
    return Array.from(set);
  }, [settings.managers, savedContracts]);

  const filteredSavedContracts = useMemo(() => {
    const basePool =
      savedFilterMode === 'all_records'
        ? savedContracts
        : savedFilterMode === 'draft' || savedFilterMode === 'pending_approval' || savedFilterMode === 'in_progress'
        ? activeContracts.filter((sc) => getContractLifecycleStatus(sc.state) === savedFilterMode)
        : savedFilterMode === 'completed' || savedFilterMode === 'canceled' || savedFilterMode === 'expired' || savedFilterMode === 'archived'
        ? archivedContracts.filter((sc) => getContractLifecycleStatus(sc.state) === savedFilterMode)
        : activeContracts;

    const now = new Date();
    const todayIso = formatLocalIso(now);
    const currentYear = String(now.getFullYear());
    const q = savedSearch.trim().toLowerCase();

    return basePool.filter((sc) => {
      if (savedFilterMode === 'expiring' && !expiringAlertById.has(sc.id)) return false;
      if (savedEngineerFilter !== 'all' && (sc.state.assignedEngineer || '') !== savedEngineerFilter) {
        return false;
      }
      if (savedDateFilter !== 'all') {
        const cDate = sc.state.contractDate || '';
        if (savedDateFilter === 'today' && cDate !== todayIso) return false;
        if (savedDateFilter === 'year' && !cDate.startsWith(currentYear)) return false;
        if (savedDateFilter === 'custom' && savedCustomDate && cDate !== savedCustomDate) return false;
        if (savedDateFilter === '7d' || savedDateFilter === '30d') {
          const days = savedDateFilter === '7d' ? 7 : 30;
          const parsed = parseLocalIsoDate(cDate);
          if (!parsed) return false;
          const diffDays = (now.getTime() - parsed.getTime()) / (1000 * 60 * 60 * 24);
          if (diffDays > days) return false;
        }
      }
      if (!q) return true;
      return (
        sc.state.clientName.toLowerCase().includes(q) ||
        (sc.state.clientPhone || '').toLowerCase().includes(q) ||
        sc.state.contractNumber.toLowerCase().includes(q) ||
        sc.state.clientAddress.toLowerCase().includes(q)
      );
    });
  }, [
    savedFilterMode,
    savedContracts,
    archivedContracts,
    activeContracts,
    expiringAlertById,
    savedEngineerFilter,
    savedDateFilter,
    savedCustomDate,
    savedSearch,
  ]);

  const filteredArchivedContracts = archivedContracts.filter((sc) => {
    const lifecycle = getContractLifecycleStatus(sc.state);
    if (archiveStatusFilter !== 'all' && lifecycle !== archiveStatusFilter) return false;
    const q = archiveSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      sc.state.clientName.toLowerCase().includes(q) ||
      (sc.state.clientPhone || '').toLowerCase().includes(q) ||
      sc.state.contractNumber.toLowerCase().includes(q) ||
      sc.state.clientAddress.toLowerCase().includes(q)
    );
  });

  const archivedCompletedCount = archivedContracts.filter(
    (sc) => getContractLifecycleStatus(sc.state) === 'completed'
  ).length;
  const archivedCanceledCount = archivedContracts.filter(
    (sc) => getContractLifecycleStatus(sc.state) === 'canceled'
  ).length;
  const archivedExpiredCount = archivedContracts.filter(
    (sc) => getContractLifecycleStatus(sc.state) === 'expired'
  ).length;
  const archivedOnlyCount = archivedContracts.filter(
    (sc) => getContractLifecycleStatus(sc.state) === 'archived'
  ).length;

  const contractsDashboardKpis = useMemo(() => {
    const toIlsVal = (val: number, cur: ContractCurrencyCode) => {
      if (cur === 'USD') return val * (settings.ilsPerUsd || 3.65);
      if (cur === 'JOD') return val * (settings.ilsPerJod || 5.15);
      return val;
    };

    let totalSalesIls = 0;
    let totalProfitIls = 0;

    savedContracts.forEach((sc) => {
      if (getContractLifecycleStatus(sc.state) === 'canceled') return;
      const cur = sc.state.currency || 'ILS';
      const total = Number(sc.state.contractTotal) || 0;
      totalSalesIls += toIlsVal(total, cur);

      const estProfit =
        sc.state.smartPricingSnapshot?.netProfit !== undefined
          ? sc.state.smartPricingSnapshot.netProfit
          : Math.max(0, total * ((sc.state.targetMarginPercent ?? 18) / 100));
      totalProfitIls += toIlsVal(estProfit, cur);
    });

    return {
      activeCount: activeContracts.length,
      completedCount: archivedCompletedCount,
      totalSalesIls,
      totalProfitIls,
    };
  }, [savedContracts, activeContracts.length, archivedCompletedCount, settings.ilsPerUsd, settings.ilsPerJod]);

  const activeContractPowerBadge = useMemo(
    () => deriveContractPowerSourceBadge(state, catalog),
    [state, catalog]
  );

  const batteryWarrantyMonitor = useMemo(
    () => monitorActiveContractsBatteryWarranty(activeContracts, catalog, { alertDaysBefore: 90 }),
    [activeContracts, catalog]
  );

  const activePowerSummary = useMemo(() => {
    let batteryBased = 0;
    let gridBased = 0;
    activeContracts.forEach((sc) => {
      const info = deriveContractPowerSourceBadge(sc.state, catalog);
      if (info.mode === 'battery' || info.mode === 'hybrid') batteryBased += 1;
      else if (info.mode === 'grid') gridBased += 1;
    });
    return { batteryBased, gridBased };
  }, [activeContracts, catalog]);

  const subTabsConfig: {
    id: ContractsSubTab;
    label: string;
    count?: number;
    alertCount?: number;
    icon: React.FC<{ className?: string }>;
  }[] = [
    { id: 'editor', label: 'محرر العقد و A4', icon: FileSignature },
    { id: 'wizard', label: 'معالج العقود والقوالب', count: wizardTemplates.length, icon: Sparkles },
    {
      id: 'saved',
      label: 'العقود النشطة',
      count: activeContracts.length,
      alertCount: contractExpirationAlerts.length + batteryWarrantyMonitor.alerts.length,
      icon: BookmarkCheck,
    },
    { id: 'archive', label: 'الأرشيف', count: archivedContracts.length, icon: Archive },
    { id: 'quotations', label: 'عروض الأسعار', icon: FileText },
  ];

  return (
    <div className="space-y-4">
      {/* Dedicated Contracts Module Header & Sub-Navigation (Hidden in Print) */}
      <div className="no-print bg-slate-900/95 p-4 sm:p-5 rounded-2xl border border-slate-800 shadow-lg space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <FileSignature className="w-5 h-5 text-amber-400" />
                إدارة عقود المشاريع وعروض الأسعار
              </h2>
              <ContractPowerSourceBadge info={activeContractPowerBadge} />
            </div>
            <p className="text-xs text-slate-400">
              وحدة متخصصة لتحرير العقود القانونية A4، معالج الأنظمة الذكي، أرشيف العقود المحفوظة، وعروض الأسعار — النشطة: {activePowerSummary.batteryBased} يعتمد على البطاريات/هجين · {activePowerSummary.gridBased} على الشبكة (On-Grid).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsScheduleModalOpen(true)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/35 font-bold text-xs transition flex items-center gap-1.5 whitespace-nowrap tabular-nums"
              title="جدولة إرسال رسائل WhatsApp التذكيرية تلقائياً للعقود القريبة من الانتهاء"
            >
              <Clock className="w-4 h-4" />
              جدولة واتساب التلقائي ({dueWhatsAppRemindersCount > 0 ? `${dueWhatsAppRemindersCount} مستحق` : scheduledWhatsAppQueue.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('wizard')}
              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-xs shadow-md shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              معالج عقد جديد
            </button>
            <button
              type="button"
              onClick={() => {
                handleCreateBlankContract();
                setSubTab('editor');
              }}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold text-xs transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              عقد فارغ A4
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-800/80">
          {subTabsConfig.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                style={active ? { color: 'var(--t-on-accent)' } : undefined}
                className={`relative px-3.5 py-2 rounded-xl text-xs font-bold transition-colors flex items-center gap-2 whitespace-nowrap ${
                  active ? '' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="contracts-subtab-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-xl bg-amber-500 shadow-md"
                  />
                )}
                <Icon className="relative z-10 w-4 h-4" />
                <span className="relative z-10">{t.label}</span>
                {t.count !== undefined && (
                  <span
                    className={`relative z-10 text-[10px] px-1.5 py-0.5 rounded-md font-mono tabular-nums ${
                      active ? 'bg-black/20 text-current' : 'bg-slate-800 text-amber-400'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
                {t.alertCount !== undefined && t.alertCount > 0 && (
                  <span
                    title={`${t.alertCount} عقد يقترب انتهاؤه أو منتهي الصلاحية`}
                    className={`relative z-10 text-[10px] px-1.5 py-0.5 rounded-md font-mono tabular-nums flex items-center gap-1 ${
                      active
                        ? 'bg-rose-600 text-white'
                        : 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                    }`}
                  >
                    <BellRing className="w-2.5 h-2.5" />
                    {t.alertCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {(subTab === 'saved' || subTab === 'archive') && (
        <>
          {/* Quick Contracts Dashboard KPI Top Bar (Saved & Archive views) */}
          <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-md">
              <div className="text-[11px] text-slate-400">العقود النشطة</div>
              <div className="text-2xl font-black font-mono text-white mt-1 tabular-nums">
                {contractsDashboardKpis.activeCount}
              </div>
            </div>
            <div className="bg-slate-900 border border-emerald-500/25 rounded-2xl p-4 shadow-md">
              <div className="text-[11px] text-emerald-300">عقود مكتملة</div>
              <div className="text-2xl font-black font-mono text-emerald-400 mt-1 tabular-nums">
                {contractsDashboardKpis.completedCount}
              </div>
            </div>
            <div className="bg-slate-900 border border-sky-500/25 rounded-2xl p-4 shadow-md">
              <div className="text-[11px] text-sky-300">إجمالي المبيعات</div>
              <div className="text-xl sm:text-2xl font-black font-mono text-sky-400 mt-1 truncate tabular-nums">
                {formatGlobalMoney(contractsDashboardKpis.totalSalesIls)}
              </div>
            </div>
            {canViewFinancials ? (
              <div className="bg-slate-900 border border-amber-500/25 rounded-2xl p-4 shadow-md">
                <div className="text-[11px] text-amber-300">إجمالي الأرباح</div>
                <div className="text-xl sm:text-2xl font-black font-mono text-amber-400 mt-1 truncate tabular-nums">
                  {formatGlobalMoney(contractsDashboardKpis.totalProfitIls)}
                </div>
              </div>
            ) : (
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-md">
                <div className="text-[11px] text-slate-400">العقود المؤرشفة</div>
                <div className="text-2xl font-black font-mono text-slate-200 mt-1 tabular-nums">
                  {archivedContracts.length}
                </div>
              </div>
            )}
          </div>

          {/* Contract Expiration & Renewal Alerts Panel (Hidden in Print) */}
          {contractExpirationAlerts.length > 0 && (
            <div className="no-print bg-slate-900/95 border border-amber-500/40 rounded-2xl shadow-lg overflow-hidden">
          <div className="px-4 py-3 bg-gradient-to-l from-amber-500/10 via-rose-500/10 to-slate-900 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
                <BellRing className="w-4 h-4 text-amber-400" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-black text-white">
                    تنبيهات انتهاء وتجديد العقود ({contractExpirationAlerts.length})
                  </h3>
                  <span className="text-[11px] font-bold text-slate-300">
                    {expiredContractsCount > 0 && (
                      <span className="text-rose-300">{expiredContractsCount} منتهي الصلاحية</span>
                    )}
                    {expiredContractsCount > 0 && urgentContractsCount > 0 && ' · '}
                    {urgentContractsCount > 0 && (
                      <span className="text-amber-300">{urgentContractsCount} خلال 7 أيام</span>
                    )}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  عقود نشطة تقترب من تاريخ انتهاء الصلاحية أو تجاوزته — جدّد العقد أو أرسل تذكيراً للعميل في وقته.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="flex items-center gap-1.5 bg-slate-950/90 border border-slate-700 rounded-xl px-2.5 py-1 text-[11px]">
                <span className="text-slate-400 font-bold">نافذة التنبيه:</span>
                {[15, 30, 60].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setExpiryAlertWindowDays(d)}
                    className={`px-2 py-0.5 rounded-lg font-mono font-bold transition tabular-nums ${
                      expiryAlertWindowDays === d
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {d} يوم
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSavedFilterMode('expiring');
                  setSubTab('saved');
                }}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-[11px] font-bold transition"
              >
                تصفية في القائمة
              </button>
              <button
                type="button"
                onClick={() => setShowExpiryAlertsPanel((v) => !v)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-bold flex items-center gap-1 transition"
              >
                {showExpiryAlertsPanel ? (
                  <>
                    إخفاء
                    <ChevronUp className="w-3.5 h-3.5" />
                  </>
                ) : (
                  <>
                    عرض ({contractExpirationAlerts.length})
                    <ChevronDown className="w-3.5 h-3.5" />
                  </>
                )}
              </button>
            </div>
          </div>

          {showExpiryAlertsPanel && (
            <div className="p-3 sm:p-4 border-t border-slate-800/80 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 max-h-[300px] overflow-y-auto">
              {contractExpirationAlerts.map(({ contract: sc, expiryDate, daysLeft, severity }) => {
                const isExpired = severity === 'expired';
                const isUrgent = severity === 'urgent';
                const typeLabel =
                  sc.state.contractType === 'turnkey'
                    ? 'توريد وتركيب'
                    : sc.state.contractType === 'supply'
                    ? 'شراء وتوريد'
                    : 'صيانة سنوية';

                return (
                  <div
                    key={sc.id}
                    className={`rounded-xl border p-3 flex flex-col justify-between gap-2.5 transition ${
                      isExpired
                        ? 'bg-rose-950/35 border-rose-500/45'
                        : isUrgent
                        ? 'bg-amber-950/30 border-amber-500/45'
                        : 'bg-slate-950/75 border-slate-700'
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-amber-400 tabular-nums">
                            {sc.state.contractNumber}
                          </span>
                          {daysLeft < 30 && (
                            <button
                              type="button"
                              onClick={() => openWhatsAppReminderModal(sc)}
                              title="متبقي أقل من 30 يوماً — إرسال تذكير WhatsApp"
                              aria-label={`تذكير واتساب للعقد ${sc.state.contractNumber}`}
                              className="p-1 rounded-md bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/35 border border-emerald-500/35 transition"
                            >
                              <MessageCircle className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <span
                          className={`font-bold tabular-nums flex items-center gap-1 ${
                            isExpired ? 'text-rose-300' : isUrgent ? 'text-amber-300' : 'text-sky-300'
                          }`}
                        >
                          <CalendarClock className="w-3.5 h-3.5" />
                          {formatExpiryCountdown(daysLeft)}
                        </span>
                      </div>
                      <div className="text-xs font-black text-white truncate">{sc.state.clientName}</div>
                      <div className="text-[11px] text-slate-400 flex items-center justify-between gap-2">
                        <span>{typeLabel}</span>
                        <span className="font-mono tabular-nums text-slate-300">ينتهي: {expiryDate}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 pt-2 border-t border-slate-800/80 text-[11px]">
                      <button
                        type="button"
                        onClick={() => handleRenewContract(sc, true)}
                        className="flex-1 py-1.5 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center justify-center gap-1 transition"
                      >
                        <RefreshCw className="w-3 h-3" />
                        تجديد العقد
                      </button>
                      <button
                        type="button"
                        onClick={() => openWhatsAppReminderModal(sc)}
                        title="تخصيص وإرسال تذكير التجديد عبر واتساب"
                        className="py-1.5 px-2.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/35 font-bold flex items-center justify-center gap-1 transition"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        تذكير واتساب
                      </button>
                      <button
                        type="button"
                        onClick={() => handleLoadSavedContract(sc)}
                        className="py-1.5 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold transition"
                      >
                        فتح
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Active Battery Warranty Alerts Banner inside Contracts Dashboard */}
      {batteryWarrantyMonitor.alerts.length > 0 && (
        <div className="no-print bg-amber-950/25 border border-amber-500/40 rounded-2xl p-3.5 shadow-lg space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-black text-amber-300">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                تنبيهات ضمان البطاريات في العقود النشطة ({batteryWarrantyMonitor.alerts.length})
              </span>
            </div>
            <span className="text-[11px] text-slate-300 font-mono tabular-nums">
              منتهي: {batteryWarrantyMonitor.expiredCount} · يقترب خلال 90 يوم: {batteryWarrantyMonitor.criticalCount + batteryWarrantyMonitor.upcomingCount}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {batteryWarrantyMonitor.alerts.slice(0, 6).map((alert) => {
              const targetSc = activeContracts.find((c) => c.id === alert.contractId);
              return (
                <button
                  key={`bat-warn-${alert.contractId}`}
                  type="button"
                  onClick={() => targetSc && handleLoadSavedContract(targetSc)}
                  className="text-right bg-slate-950/75 hover:bg-slate-950 border border-slate-800 hover:border-amber-500/45 rounded-xl px-3 py-2 text-[11px] flex items-center justify-between gap-2 transition"
                >
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-amber-400 truncate">
                      {alert.contractNumber} · {alert.clientName}
                    </div>
                    <div className="text-[10px] text-slate-400 truncate">
                      انتهاء ضمان البطاريات: {alert.warrantyEndDate} ({alert.batteryKwh.toFixed(1)} kWh)
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded font-bold shrink-0 tabular-nums ${
                      alert.status === 'expired'
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {alert.daysRemaining < 0
                      ? `منتهي (${Math.abs(alert.daysRemaining)}ي)`
                      : `متبقي ${alert.daysRemaining}ي`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
        </>
      )}

      {statusMessage && (
        <div className="no-print bg-emerald-950/80 border border-emerald-500/40 text-emerald-200 px-4 py-2.5 rounded-xl text-xs font-bold flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            {statusMessage}
          </span>
          <button onClick={() => setStatusMessage(null)} className="text-emerald-300 hover:text-white">
            ✕
          </button>
        </div>
      )}

      {subTab === 'wizard' && (
        <div className="no-print">
          <ContractQuestionWizard
            clients={clients}
            catalog={catalog}
            suppliersDirectory={suppliersDirectory}
            suggestedContractNumber={generateUniqueContractNumber(savedContracts)}
            templates={wizardTemplates}
            onSaveTemplate={(tpl) => {
              if (onSaveWizardTemplate) {
                onSaveWizardTemplate(tpl);
              } else {
                setLocalFallbackTemplates((prev) => [tpl, ...prev]);
              }
              showNotice(`تم حفظ قالب المعالج "${tpl.name}" للاستخدام المستقبلي.`);
            }}
            onDeleteTemplate={(tplId) => {
              if (onDeleteWizardTemplate) {
                onDeleteWizardTemplate(tplId);
              } else {
                setLocalFallbackTemplates((prev) => prev.filter((t) => t.id !== tplId));
              }
              showNotice('تم حذف القالب من القائمة.');
            }}
            onCancel={() => setSubTab('editor')}
            onCompleteBuildContract={(builtState) => {
              const newId = `sc-${Date.now()}`;
              setActiveContractId(newId);
              setState(builtState);
              persistContractRecord({ id: newId, updatedAt: new Date().toISOString(), state: builtState });
              setSubTab('editor');
              showNotice(
                `تم بناء النظام وتوليد العقد رقم ${builtState.contractNumber} للزبون (${builtState.clientName}) وحفظه تلقائياً.`
              );
            }}
          />
        </div>
      )}

      {subTab === 'saved' && (
        <div className="no-print space-y-5">
          <div className="bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <BookmarkCheck className="w-6 h-6 text-amber-400" />
                  سجل العقود والوصول السريع ({filteredSavedContracts.length})
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  تظهر هنا العقود مع إجراءات سريعة مباشرة داخل كل بطاقة للطباعة، PDF، الواتساب، التحويل لمشروع، النسخ، والحذف.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {olderActiveContracts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleArchiveOlderContracts(90)}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1.5"
                  >
                    <CalendarClock className="w-4 h-4" />
                    أرشفة الأقدم من 90 يوماً ({olderActiveContracts.length})
                  </button>
                )}
                {archivedContracts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSubTab('archive')}
                    className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold flex items-center gap-1.5 tabular-nums"
                  >
                    <Archive className="w-4 h-4 text-slate-400" />
                    الأرشيف ({archivedContracts.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    handleCreateBlankContract();
                    setEditorStep(1);
                    setSubTab('editor');
                  }}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  عقد جديد (4 خطوات)
                </button>
              </div>
            </div>

            {/* Search & Multi-Filters: Status + Date + Engineer */}
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-2.5 pt-3 border-t border-slate-800 text-xs">
              <div className="relative xl:col-span-2">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={savedSearch}
                  onChange={(e) => setSavedSearch(e.target.value)}
                  placeholder="بحث باسم العميل، رقم الهاتف، رقم العقد، أو الموقع..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pr-9 pl-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <select
                value={savedFilterMode}
                onChange={(e) => setSavedFilterMode(e.target.value as typeof savedFilterMode)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
              >
                <option value="all">الحالة: العقود المفتوحة ({activeContracts.length})</option>
                <option value="draft">مسودات</option>
                <option value="pending_approval">بانتظار الاعتماد</option>
                <option value="in_progress">قيد التنفيذ</option>
                <option value="expiring">قريبة الانتهاء ({contractExpirationAlerts.length})</option>
                <option value="completed">عقود مكتملة ({archivedCompletedCount})</option>
                <option value="expired">منتهية ({archivedExpiredCount})</option>
                <option value="canceled">عقود ملغاة ({archivedCanceledCount})</option>
                <option value="archived">مؤرشفة ({archivedOnlyCount})</option>
                <option value="all_records">جميع العقود ({savedContracts.length})</option>
              </select>

              <div className="flex gap-1.5">
                <select
                  value={savedDateFilter}
                  onChange={(e) => setSavedDateFilter(e.target.value as typeof savedDateFilter)}
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                >
                  <option value="all">التاريخ: الكل</option>
                  <option value="today">اليوم</option>
                  <option value="7d">آخر 7 أيام</option>
                  <option value="30d">آخر 30 يوماً</option>
                  <option value="year">هذا العام</option>
                  <option value="custom">تاريخ محدد</option>
                </select>
                {savedDateFilter === 'custom' && (
                  <input
                    type="date"
                    value={savedCustomDate}
                    onChange={(e) => setSavedCustomDate(e.target.value)}
                    className="bg-slate-950 border border-slate-700 rounded-xl px-2 py-2 text-white font-mono"
                  />
                )}
              </div>

              <select
                value={savedEngineerFilter}
                onChange={(e) => setSavedEngineerFilter(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
              >
                <option value="all">المهندس: الكل</option>
                {availableContractEngineers.map((eng) => (
                  <option key={eng} value={eng}>
                    {eng}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredSavedContracts.length === 0 ? (
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-10 text-center space-y-3">
              <BookmarkCheck className="w-10 h-10 text-slate-500 mx-auto" />
              <h3 className="text-base font-bold text-white">
                {savedFilterMode === 'expiring'
                  ? 'لا توجد عقود تقترب من انتهاء الصلاحية حالياً'
                  : savedSearch.trim()
                  ? 'لا توجد عقود نشطة مطابقة للبحث'
                  : 'لا توجد عقود نشطة في المسار الحالي'}
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                {savedFilterMode === 'expiring'
                  ? `جميع العقود النشطة سارية خارج نافذة التنبيه (${expiryAlertWindowDays} يوماً). يمكنك عرض الكل أو تعديل نافذة التنبيه.`
                  : savedSearch.trim()
                  ? 'جرّب تعديل كلمات البحث أو تصفح قسم الأرشيف للعقود المكتملة والملغاة.'
                  : 'تم نقل العقود السابقة إلى الأرشيف لتقليل الازدحام. يمكنك بدء عقد جديد أو استعادة أي عقد من الأرشيف.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                {savedFilterMode === 'expiring' && (
                  <button
                    type="button"
                    onClick={() => setSavedFilterMode('all')}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
                  >
                    عرض كل العقود النشطة ({activeContracts.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSubTab('wizard')}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black"
                >
                  إنشاء عقد عبر المعالج
                </button>
                {archivedContracts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSubTab('archive')}
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold"
                  >
                    عرض الأرشيف ({archivedContracts.length})
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredSavedContracts.map((sc) => {
                const isCurrent = sc.id === activeContractId;
                const isOlder = isContractOlderThanDays(sc.state, 90);
                const expiryDate = getContractExpiryDate(sc.state);
                const daysRemaining = expiryDate ? getDaysUntilIso(expiryDate) : null;
                const isUnder30Days = daysRemaining !== null && daysRemaining < 30;
                const expiryAlert = expiringAlertById.get(sc.id);
                const waLog = waReminderLogs[sc.id];
                const typeLabel =
                  sc.state.contractType === 'turnkey'
                    ? 'توريد وتركيب وصيانة'
                    : sc.state.contractType === 'supply'
                    ? 'شراء وتوريد (بدون تركيب)'
                    : sc.state.maintenanceReason === 'external'
                    ? 'صيانة (عميل خارجي)'
                    : 'صيانة (تجديد)';
                return (
                  <div
                    key={sc.id}
                    className={`rounded-2xl border p-5 shadow-lg flex flex-col justify-between space-y-4 transition ${
                      expiryAlert?.severity === 'expired'
                        ? 'bg-slate-900 border-rose-500/70 ring-1 ring-rose-500/30'
                        : expiryAlert
                        ? 'bg-slate-900 border-amber-500/70 ring-1 ring-amber-500/30'
                        : isCurrent
                        ? 'bg-slate-900 border-amber-500 ring-1 ring-amber-500/40'
                        : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-amber-400 tabular-nums">{sc.state.contractNumber}</span>
                          {isUnder30Days && (
                            <button
                              type="button"
                              onClick={() => openWhatsAppReminderModal(sc)}
                              title={`متبقي أقل من 30 يوماً (${formatExpiryCountdown(daysRemaining)}) — إرسال تذكير WhatsApp`}
                              aria-label={`إرسال تذكير واتساب للعقد ${sc.state.contractNumber}`}
                              className="p-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 text-emerald-300 border border-emerald-500/40 transition inline-flex items-center gap-1"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {typeLabel}
                          {isOlder ? ' · قديم (>90 يوم)' : ''}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <h3 className="text-base font-black text-white">{sc.state.clientName}</h3>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border ${CONTRACT_STATUS_META[getContractLifecycleStatus(sc.state)].badgeClass}`}>
                            {CONTRACT_STATUS_META[getContractLifecycleStatus(sc.state)].label}
                          </span>
                          <ContractPowerSourceBadge
                            info={deriveContractPowerSourceBadge(sc.state, catalog)}
                            compact
                          />
                        </div>
                      </div>
                      <p className="text-xs text-slate-400">
                        {sc.state.clientAddress} · {sc.state.clientPhone || 'بدون هاتف'}
                        {waLog ? ` · آخر تذكير: ${new Date(waLog.lastSentAt).toLocaleDateString('ar-EG')}` : ''}
                      </p>
                      {(() => {
                        const cardPaySummary = recalculateContractMilestonesAndSummary(sc.state);
                        return (
                          <div className="space-y-1.5 pt-2 text-xs">
                            <div className="grid grid-cols-2 gap-2">
                              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-2">
                                <span className="text-[10px] text-slate-400 block">قيمة العقد</span>
                                <strong className="text-emerald-400 font-mono tabular-nums">
                                  {formatMoney(sc.state.contractTotal, sc.state.currency)}
                                </strong>
                              </div>
                              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-2">
                                <span className="text-[10px] text-slate-400 block">البنود والمعدات</span>
                                <strong className="text-white font-mono tabular-nums">{sc.state.selectedItems.length} أصناف</strong>
                              </div>
                            </div>
                            <div className="flex items-center justify-between gap-2 bg-slate-950/60 border border-slate-800/80 rounded-xl px-2.5 py-1.5 text-[10px]">
                              <span className="text-emerald-300 font-bold tabular-nums">
                                مدفوع: {formatMoney(cardPaySummary.paidAmount, sc.state.currency)}
                              </span>
                              <span className="text-slate-300 font-bold tabular-nums">
                                متبقي: {formatMoney(cardPaySummary.remainingBalance, sc.state.currency)}
                              </span>
                              {cardPaySummary.overdueCount > 0 && (
                                <span className="text-rose-300 font-black tabular-nums">
                                  متأخرة: {cardPaySummary.overdueCount}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                      {canViewFinancials && sc.state.smartPricingSnapshot && (
                        <div className="grid grid-cols-3 gap-1.5 text-[10px] bg-slate-950/75 border border-amber-500/25 rounded-xl p-2">
                          <div>
                            <span className="text-slate-400 block">إجمالي التكلفة</span>
                            <strong className="text-white font-mono tabular-nums">
                              {formatMoney(sc.state.smartPricingSnapshot.totalCost, sc.state.currency)}
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block">صافي الربح</span>
                            <strong
                              className={`font-mono tabular-nums ${
                                sc.state.smartPricingSnapshot.netProfit >= 0 ? 'text-emerald-400' : 'text-rose-400'
                              }`}
                            >
                              {formatMoney(sc.state.smartPricingSnapshot.netProfit, sc.state.currency)} ({sc.state.smartPricingSnapshot.profitMarginPercent}%)
                            </strong>
                          </div>
                          <div>
                            <span className="text-slate-400 block">الألواح / الدفع</span>
                            <strong className="text-amber-300 tabular-nums">
                              {sc.state.smartPricingSnapshot.panelCount} لوح · {sc.state.smartPricingSnapshot.paymentMethod === 'cheques' ? 'شيكات' : 'كاش'}
                            </strong>
                          </div>
                        </div>
                      )}
                      {(() => {
                        const cardCounts = extractPanelAndSystemCounts(sc.state.selectedItems || [], catalog);
                        const hasAnyPower =
                          cardCounts.inverterKw > 0 ||
                          cardCounts.solarKwp > 0 ||
                          cardCounts.windKw > 0 ||
                          cardCounts.batteryKwh > 0;
                        if (!hasAnyPower) return null;
                        return (
                          <div className="grid grid-cols-2 gap-2 text-[11px]">
                            <div className="bg-slate-950/60 border border-slate-800/90 rounded-xl p-2">
                              <span className="text-[10px] text-slate-400 block">قدرة النظام</span>
                              <strong className="text-amber-300 font-mono tabular-nums">
                                {cardCounts.inverterKw > 0
                                  ? `${cardCounts.inverterKw.toFixed(1)} kW`
                                  : `${(cardCounts.solarKwp + cardCounts.windKw).toFixed(2)} kWp`}
                              </strong>
                            </div>
                            <div className="bg-slate-950/60 border border-emerald-500/25 rounded-xl p-2">
                              <span className="text-[10px] text-emerald-300 flex items-center gap-1">
                                <span>سعة البطاريات</span>
                                <BatteryCapacityInfoTooltip align="right" />
                              </span>
                              <strong className="text-emerald-400 font-mono tabular-nums">
                                {cardCounts.batteryKwh.toFixed(1)} kWh
                              </strong>
                            </div>
                          </div>
                        );
                      })()}
                      {expiryAlert && (
                        <div
                          className={`rounded-xl border px-3 py-2 text-[11px] flex items-center justify-between gap-2 ${
                            expiryAlert.severity === 'expired'
                              ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                              : 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                          }`}
                        >
                          <span className="font-bold flex items-center gap-1.5 tabular-nums">
                            <BellRing className="w-3.5 h-3.5 shrink-0" />
                            {formatExpiryCountdown(expiryAlert.daysLeft)}
                          </span>
                          <span className="font-mono tabular-nums text-[10px] opacity-90">
                            {expiryAlert.expiryDate}
                          </span>
                        </div>
                      )}
                      <div className="text-[10px] text-slate-500 flex items-center justify-between gap-2 tabular-nums">
                        <span>تاريخ العقد: {sc.state.contractDate}</span>
                        <span>
                          {expiryDate
                            ? `ينتهي: ${expiryDate}`
                            : `آخر تحديث: ${new Date(sc.updatedAt).toLocaleDateString('ar-EG')}`}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-3 border-t border-slate-800 text-xs">
                      {/* Primary Edit + Direct Quick Actions Grid Inside Card */}
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleLoadSavedContract(sc)}
                          className="col-span-3 sm:col-span-1 px-2.5 py-2 min-h-[40px] rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center justify-center gap-1 transition"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          <span>{isCurrent ? 'مفتوح' : 'فتح وتعديل'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTriggerSavedCardAction(sc, 'print')}
                          className="px-2.5 py-2 min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center justify-center gap-1 transition"
                          title="طباعة العقد مباشرة"
                        >
                          <Printer className="w-3.5 h-3.5 text-amber-400" />
                          <span>طباعة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTriggerSavedCardAction(sc, 'pdf')}
                          className="px-2.5 py-2 min-h-[40px] rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 font-bold flex items-center justify-center gap-1 transition"
                          title="تصدير العقد PDF مباشرة"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => openContractWhatsAppShareModal(sc)}
                          className="py-2 min-h-[38px] px-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-1 transition"
                          title="إرسال عبر واتساب"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>واتساب</span>
                        </button>
                        {(onConvertContractToPipeline || onRegisterProjectFromContract) && (
                          <button
                            type="button"
                            onClick={() => handleSyncContractToProjects(sc.state)}
                            className="py-2 min-h-[38px] px-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 font-bold flex items-center justify-center gap-1 transition"
                            title="تحويل إلى مشروع"
                          >
                            <FolderPlus className="w-3.5 h-3.5" />
                            <span>مشروع</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleReuseContractForNewClient(sc)}
                          className="py-2 min-h-[38px] px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-teal-300 font-bold flex items-center justify-center gap-1 transition"
                          title="نسخ مواصفات العقد"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>نسخ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteContract(sc)}
                          className="py-2 min-h-[38px] px-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 font-bold flex items-center justify-center gap-1 transition"
                          title="حذف العقد"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>حذف</span>
                        </button>
                      </div>

                      {/* Secondary Status Transitions */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 text-[11px]">
                        {isContractArchived(sc.state) ? (
                          <button
                            type="button"
                            onClick={() => handleSetContractStatus(sc.id, 'active', false)}
                            className="flex-1 py-2 min-h-[38px] px-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 font-bold flex items-center justify-center gap-1 transition"
                          >
                            <ArchiveRestore className="w-3.5 h-3.5" />
                            استعادة للنشطة
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleSetContractStatus(sc.id, 'completed')}
                              className="flex-1 py-2 min-h-[38px] px-2 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/25 font-semibold flex items-center justify-center gap-1 transition"
                              title="نقل إلى الأرشيف كعقد مكتمل"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              مكتمل
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSetContractStatus(sc.id, 'archived')}
                              className="flex-1 py-2 min-h-[38px] px-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 font-semibold flex items-center justify-center gap-1 transition"
                              title="نقل إلى الأرشيف"
                            >
                              <Archive className="w-3.5 h-3.5" />
                              أرشفة
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSetContractStatus(sc.id, 'canceled')}
                              className="flex-1 py-2 min-h-[38px] px-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 font-semibold flex items-center justify-center gap-1 transition"
                              title="نقل إلى الأرشيف كعقد ملغي"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              ملغي
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'archive' && (
        <div className="no-print space-y-5">
          <div className="bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-white flex items-center gap-2">
                  <Archive className="w-6 h-6 text-amber-400" />
                  أرشيف العقود المكتملة والملغاة والقديمة ({archivedContracts.length})
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  يُبعد هذا القسم العقود المنتهية أو الملغاة أو القديمة عن مسار العمل النشط، مع إمكانية المعاينة والطباعة أو الاستعادة في أي وقت.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={archiveSearch}
                    onChange={(e) => setArchiveSearch(e.target.value)}
                    placeholder="بحث في الأرشيف..."
                    className="bg-slate-950 border border-slate-700 rounded-xl pr-9 pl-3 py-2 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                {olderActiveContracts.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleArchiveOlderContracts(90)}
                    className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5"
                  >
                    <CalendarClock className="w-4 h-4" />
                    أرشفة العقود الأقدم من 90 يوماً ({olderActiveContracts.length})
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800/80">
              <div className="flex flex-wrap items-center gap-1.5 bg-slate-950/70 p-1 rounded-xl border border-slate-800">
                {[
                  { id: 'all' as const, label: 'الكل', count: archivedContracts.length },
                  { id: 'completed' as const, label: 'مكتملة', count: archivedCompletedCount },
                  { id: 'expired' as const, label: 'منتهية', count: archivedExpiredCount },
                  { id: 'canceled' as const, label: 'ملغاة', count: archivedCanceledCount },
                  { id: 'archived' as const, label: 'مؤرشفة / قديمة', count: archivedOnlyCount },
                ].map((f) => {
                  const isActive = archiveStatusFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setArchiveStatusFilter(f.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 tabular-nums ${
                        isActive
                          ? 'bg-amber-500 text-slate-950 shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/60'
                      }`}
                    >
                      <span>{f.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                          isActive ? 'bg-black/20 text-current' : 'bg-slate-800 text-slate-400'
                        }`}
                      >
                        {f.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 tabular-nums">
                <span>
                  إجمالي المؤرشف: <strong className="text-white font-mono">{archivedContracts.length}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  مكتملة: <strong className="text-emerald-400 font-mono">{archivedCompletedCount}</strong>
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  ملغاة: <strong className="text-rose-400 font-mono">{archivedCanceledCount}</strong>
                </span>
              </div>
            </div>
          </div>

          {filteredArchivedContracts.length === 0 ? (
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-10 text-center space-y-3">
              <Archive className="w-10 h-10 text-slate-500 mx-auto" />
              <h3 className="text-base font-bold text-white">
                {archivedContracts.length === 0
                  ? 'الأرشيف فارغ حالياً'
                  : 'لا توجد عقود مؤرشفة مطابقة للتصفية'}
              </h3>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                {archivedContracts.length === 0
                  ? 'عند تمييز أي عقد كمكتمل أو ملغي أو عند أرشفة العقود القديمة سينتقل تلقائياً إلى هنا لتخفيف الازدحام عن العقود النشطة.'
                  : 'غيّر فئة التصفية أو ابحث برقم العقد أو اسم الزبون.'}
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSubTab('saved')}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-bold"
                >
                  عرض العقود النشطة ({activeContracts.length})
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredArchivedContracts.map((sc) => {
                const lifecycle = getContractLifecycleStatus(sc.state);
                const statusMeta =
                  lifecycle === 'completed'
                    ? {
                        label: 'عقد مكتمل',
                        color: 'text-emerald-400',
                        borderClass: 'border-emerald-500/30',
                        Icon: CheckCircle2,
                      }
                    : lifecycle === 'canceled'
                    ? {
                        label: 'عقد ملغي',
                        color: 'text-rose-400',
                        borderClass: 'border-rose-500/30',
                        Icon: Ban,
                      }
                    : {
                        label: 'عقد مؤرشف',
                        color: 'text-amber-300',
                        borderClass: 'border-slate-700',
                        Icon: Archive,
                      };
                const StatusIcon = statusMeta.Icon;
                const typeLabel =
                  sc.state.contractType === 'turnkey'
                    ? 'توريد وتركيب وصيانة'
                    : sc.state.contractType === 'supply'
                    ? 'شراء وتوريد'
                    : sc.state.maintenanceReason === 'external'
                    ? 'صيانة (عميل خارجي)'
                    : 'صيانة (تجديد)';
                return (
                  <div
                    key={sc.id}
                    className={`rounded-2xl border bg-slate-900/80 p-5 shadow-lg flex flex-col justify-between space-y-4 ${statusMeta.borderClass}`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-bold text-slate-300 tabular-nums">
                          {sc.state.contractNumber}
                        </span>
                        <span className={`flex items-center gap-1 font-bold text-[11px] ${statusMeta.color}`}>
                          <StatusIcon className="w-3.5 h-3.5" />
                          {statusMeta.label}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <h3 className="text-base font-black text-white">{sc.state.clientName}</h3>
                        <ContractPowerSourceBadge
                          info={deriveContractPowerSourceBadge(sc.state, catalog)}
                          compact
                        />
                      </div>
                      <p className="text-xs text-slate-400">
                        {typeLabel} · {sc.state.clientAddress}
                      </p>

                      <div className="grid grid-cols-2 gap-2 pt-2 text-xs">
                        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-2">
                          <span className="text-[10px] text-slate-400 block">قيمة العقد</span>
                          <strong className="text-slate-200 font-mono tabular-nums">
                            {formatMoney(sc.state.contractTotal, sc.state.currency)}
                          </strong>
                        </div>
                        <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-2">
                          <span className="text-[10px] text-slate-400 block">تاريخ العقد</span>
                          <strong className="text-slate-300 font-mono tabular-nums">{sc.state.contractDate}</strong>
                        </div>
                      </div>

                      {sc.state.archivedAt && (
                        <div className="text-[10px] text-slate-500">
                          تاريخ الأرشفة: {new Date(sc.state.archivedAt).toLocaleDateString('ar-EG')}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 pt-3 border-t border-slate-800 text-xs">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleSetContractStatus(sc.id, 'active', false)}
                          className="flex-1 px-3 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 font-bold flex items-center justify-center gap-1.5 transition"
                        >
                          <ArchiveRestore className="w-3.5 h-3.5" />
                          استعادة للنشط
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLoadSavedContract(sc)}
                          className="flex-1 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center justify-center gap-1.5 transition"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          معاينة A4
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => handleReuseContractForNewClient(sc)}
                          className="flex-1 py-1.5 px-2.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-amber-300 font-semibold flex items-center justify-center gap-1.5 transition"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          نسخ كعقد نشط جديد
                        </button>
                        {confirmDeleteContractId === sc.id ? (
                          <div className="flex items-center gap-1 bg-rose-500/15 border border-rose-500/35 rounded-lg p-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteSavedContract(sc.id)}
                              className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold text-[10px]"
                            >
                              تأكيد
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteContractId(null)}
                              className="px-1.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px]"
                            >
                              إلغاء
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteContractId(sc.id)}
                            className="p-1.5 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/20"
                            title="حذف نهائي"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'quotations' && (
        <QuotationBuilderView
          products={products}
          clients={clients}
          solarSystems={solarSystems}
          savedQuotations={savedQuotations}
          savedContracts={savedContracts}
          reservedByProductId={reservedByProductId}
          energySettings={energySettings}
          onAddClient={onAddClient}
          onUpdateClient={onUpdateClient}
          onAppendAuditLog={onAppendAuditLog}
          initialFocusQuoteId={initialFocusQuoteId}
          onClearFocusQuoteId={onClearFocusQuoteId}
          onSaveQuotation={(q) => {
            if (onSaveQuotation) {
              onSaveQuotation(q);
            } else {
              setLocalFallbackQuotations((prev) => {
                const idx = prev.findIndex((x) => x.id === q.id);
                return idx >= 0 ? prev.map((x, i) => (i === idx ? q : x)) : [q, ...prev];
              });
            }
          }}
          onDeleteQuotation={(qId) => {
            if (onDeleteQuotation) {
              onDeleteQuotation(qId);
            } else {
              setLocalFallbackQuotations((prev) => prev.filter((x) => x.id !== qId));
            }
          }}
          onConvertToContract={(draft) => {
            lastHandledDraftNonceRef.current = null;
            if (draft.quotationId) {
              const existing = savedContracts.find(
                (c) =>
                  getContractLifecycleStatus(c.state) !== 'canceled' &&
                  c.state.quotationId === draft.quotationId
              );
              if (existing) {
                setActiveContractId(existing.id);
                _setState(existing.state);
                setSubTab('editor');
                showNotice(
                  `عرض السعر محول مسبقاً إلى العقد رقم ${existing.state.contractNumber} — تم فتحه مباشرة لمنع التكرار.`
                );
                return { contractId: existing.id, contractNumber: existing.state.contractNumber };
              }
            }

            const matchingQuotation = draft.quotationId
              ? savedQuotations.find((q) => q.id === draft.quotationId)
              : undefined;
            if (matchingQuotation) {
              const guard = canConvertQuotationToContract(matchingQuotation, savedContracts);
              if (!guard.allowed) {
                showNotice(guard.reason || 'لا يمكن تحويل عرض السعر في حالته الحالية أو لأنه محول بالفعل لعقد.');
                return;
              }
            }

            const newContractNum = generateUniqueContractNumber(savedContracts);
            const targetCurrency: ContractCurrencyCode = draft.currency || matchingQuotation?.currency || 'ILS';
            const physicalItems = draft.items.filter(
              (qi) =>
                !qi.productId?.startsWith('bos-') &&
                !qi.productId?.startsWith('cmp-extra-') &&
                !(qi.isCustom && !products.some((p) => p.id === qi.productId))
            );
            const newlyCreatedCatalogItems: ContractEquipmentItem[] = [];
            const mappedSelected = physicalItems.map((qi) => {
              const found = catalog.find(
                (c) => c.linkedProductId === qi.productId || findLinkedProduct(c)?.id === qi.productId
              );
              if (found) {
                return {
                  eqId: found.id,
                  qty: Math.max(1, Number(qi.qty) || 1),
                  supplierId: found.suppliers[0]?.supplierId || '',
                };
              }
              const prod = products.find((p) => p.id === qi.productId);
              const newEqId = `eq-qt-${qi.productId}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
              const inferredCat = prod
                ? mapWarehouseCategoryToContractCategory(prod.category)
                : qi.category === 'panels'
                  ? 'ألواح شمسية'
                  : qi.category === 'inverters'
                    ? 'محولات (Inverter)'
                    : qi.category === 'batteries'
                      ? 'بطاريات'
                      : qi.category === 'breakers'
                        ? 'قواطع وحماية'
                        : qi.category === 'cables'
                          ? 'كوابل'
                          : 'هياكل وتركيب';
              const inferredPowerMatch = qi.name.match(/(\d+(?:\.\d+)?)\s*(kw|kwh|w)/i);
              const inferredPower = inferredPowerMatch
                ? inferredPowerMatch[2].toLowerCase() === 'w'
                  ? Number(inferredPowerMatch[1])
                  : Number(inferredPowerMatch[1])
                : 0;
              const createdEq: ContractEquipmentItem = {
                id: newEqId,
                category: inferredCat,
                name: qi.name,
                warranty: qi.warranty || '5 سنوات',
                power:
                  prod?.technicalSpecs?.ratedPowerKw ||
                  prod?.technicalSpecs?.capacityKwh ||
                  prod?.technicalSpecs?.wattage ||
                  inferredPower ||
                  0,
                powerType:
                  qi.category === 'panels'
                    ? 'solar_w'
                    : qi.category === 'inverters'
                      ? 'inverter_kw'
                      : 'none',
                linkedProductId: prod?.id,
                suppliers: [
                  {
                    supplierId: suppliersDirectory[0]?.id || 'sup-default',
                    name: prod?.supplierName || suppliersDirectory[0]?.name || 'مورد',
                    cost: prod?.supplierPrice || prod?.costPrice || Number((qi.price * 0.78).toFixed(2)),
                    term: 'credit',
                    days: 30,
                  },
                ],
              };
              newlyCreatedCatalogItems.push(createdEq);
              return {
                eqId: newEqId,
                qty: Math.max(1, Number(qi.qty) || 1),
                supplierId: createdEq.suppliers[0].supplierId,
              };
            });
            if (newlyCreatedCatalogItems.length > 0) {
              setCatalog((prev) => [...newlyCreatedCatalogItems, ...prev]);
            }

            const warehouseLines: ContractWarehouseProductLine[] = physicalItems.map((qi) => {
              const prod = products.find((p) => p.id === qi.productId);
              return {
                productId: qi.productId,
                sku: qi.sku || prod?.sku,
                name: qi.name,
                unit: qi.unit || prod?.unit || 'قطعة',
                qty: Math.max(1, Number(qi.qty) || 1),
                unitCostPrice: prod ? Number(prod.costPrice || prod.supplierPrice) || 0 : Number((qi.price * 0.78).toFixed(2)),
                unitSellingPrice: Number(qi.price) || 0,
                discountAmount: Number(qi.discountAmount) || 0,
              };
            });

            const sumBosItem = (pid: string) =>
              draft.items
                .filter((qi) => qi.productId === pid)
                .reduce((s, qi) => s + Math.max(0, Number(qi.qty) || 1) * Math.max(0, Number(qi.price) || 0), 0);

            const bosIron = draft.comparisonOffer?.ironAndMountingCostIls ?? sumBosItem('bos-iron');
            const bosBreakers = draft.comparisonOffer?.breakersAndAccessoriesCostIls ?? sumBosItem('bos-breakers');
            const bosCables = draft.comparisonOffer?.cablesCostIls ?? sumBosItem('bos-cables');
            const bosInstall = draft.comparisonOffer?.installationAndLaborCostIls ?? sumBosItem('bos-install');
            const bosExtra = draft.comparisonOffer?.additionalCostsIls ?? sumBosItem('bos-extra');
            const bosCustomItemsCost = draft.items
              .filter(
                (qi) =>
                  qi.productId?.startsWith('bos-cust-') ||
                  qi.productId?.startsWith('cmp-extra-') ||
                  (qi.isCustom &&
                    !['bos-iron', 'bos-breakers', 'bos-cables', 'bos-install', 'bos-extra'].includes(
                      qi.productId || ''
                    ) &&
                    !products.some((p) => p.id === qi.productId))
              )
              .reduce((s, qi) => s + Math.max(0, Number(qi.qty) || 1) * Math.max(0, Number(qi.price) || 0), 0);

            const totalIls = Number(draft.totalAmountIls) || 0;
            const totalInContractCurrency = Number(
              convertIlsToContractCurrency(
                totalIls,
                targetCurrency,
                settings.ilsPerUsd,
                settings.ilsPerJod
              ).toFixed(2)
            );
            const todayIso = new Date().toISOString().split('T')[0];
            const initialMilestones = buildContractPaymentSchedule({
              contractTotal: totalInContractCurrency,
              baseDateIso: todayIso,
              preset: '50_50',
            });
            const newId = `sc-${Date.now()}`;
            const extraSum = sumQuotationExtraCharges(draft.extraCharges || matchingQuotation?.extraCharges);
            const termLines = [
              DEFAULT_CONTRACT_STATE.customTerms,
              draft.discount && draft.discount > 0
                ? `تم احتساب خصم معتمد بقيمة ${Number(draft.discount).toLocaleString()} ضمن السعر النهائي للعقد.`
                : '',
              extraSum > 0
                ? `يشمل الإجمالي رسوم تركيب ونقل وعمالة بقيمة ${extraSum.toLocaleString()}.`
                : '',
            ]
              .filter(Boolean)
              .join('\n');

            const convertedPowerType: ContractPowerSourceType =
              draft.systemType === 'On-Grid'
                ? 'grid'
                : draft.systemType === 'Off-Grid'
                  ? 'battery'
                  : 'hybrid';
            const effectiveCatalog =
              newlyCreatedCatalogItems.length > 0
                ? [...newlyCreatedCatalogItems, ...catalog]
                : catalog;
            const baseReservations = buildContractReservationsForState(
              newId,
              {
                contractNumber: newContractNum,
                selectedItems: mappedSelected,
                selectedWarehouseProducts: warehouseLines,
              },
              products,
              effectiveCatalog,
              'reserved'
            );

            const convertedState: ContractState = {
              ...DEFAULT_CONTRACT_STATE,
              contractType: 'turnkey',
              currency: targetCurrency,
              contractNumber: newContractNum,
              contractDate: todayIso,
              clientName: draft.clientName,
              clientId: draft.clientId || '',
              clientPhone: draft.clientPhone || '',
              clientAddress: draft.clientAddress || 'الخليل - فلسطين',
              powerType: convertedPowerType,
              voltageClass: draft.voltageClass,
              contractTotal: totalInContractCurrency,
              discount: draft.discount,
              extraCharges: draft.extraCharges || matchingQuotation?.extraCharges,
              steelMountingCost: bosIron > 0 ? bosIron : DEFAULT_CONTRACT_STATE.steelMountingCost,
              breakersAccessoriesCost: bosBreakers > 0 ? bosBreakers : DEFAULT_CONTRACT_STATE.breakersAccessoriesCost,
              laborCost: bosInstall > 0 ? bosInstall : DEFAULT_CONTRACT_STATE.laborCost,
              additionalCosts:
                bosCables + bosExtra + bosCustomItemsCost > 0
                  ? bosCables + bosExtra + bosCustomItemsCost
                  : DEFAULT_CONTRACT_STATE.additionalCosts,
              taxMode: draft.taxMode === 'exclusive' ? 'exclusive' : 'inclusive',
              downPayment: initialMilestones[0]?.amount ?? Number((totalInContractCurrency * 0.5).toFixed(2)),
              installmentsCount: Math.max(1, initialMilestones.length - 1),
              paymentSchedulePreset: '50_50',
              paymentMilestones: initialMilestones,
              paymentHistory: [],
              paymentNotes: draft.paymentTerms || DEFAULT_CONTRACT_STATE.paymentNotes,
              warrantySummary: draft.warrantyTerms || DEFAULT_CONTRACT_STATE.warrantySummary,
              termsConfig: {
                deliveryTerms: draft.deliveryTerms || matchingQuotation?.deliveryTerms,
                warrantyClause: draft.warrantyTerms || matchingQuotation?.warrantyTerms,
              },
              clientNeedsSummary: draft.projectName,
              customTerms: termLines,
              selectedItems: mappedSelected,
              selectedWarehouseProducts: warehouseLines,
              inventoryReservations: baseReservations,
              contractStatus: 'active',
              executionStage: 'new',
              quotationId: draft.quotationId,
              quotationNumber: draft.quotationNumber,
              quotationVersion: draft.quotationVersion,
              archivedAt: undefined,
            };
            setActiveContractId(newId);
            setState(convertedState);
            persistContractRecord({ id: newId, updatedAt: new Date().toISOString(), state: convertedState });
            setSubTab('editor');
            showNotice(`تم تحويل عرض السعر لـ "${draft.clientName}" إلى عقد رسمي رقم ${newContractNum}.`);
            return { contractId: newId, contractNumber: newContractNum };
          }}
        />
      )}

      {subTab === 'editor' && (
        <>
          {isContractArchived(state) && (
            <div className="no-print bg-amber-500/10 border border-amber-500/35 text-amber-200 px-4 py-2.5 rounded-xl text-xs flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-bold">
                <Archive className="w-4 h-4 text-amber-400 shrink-0" />
                هذا العقد موجود حالياً في الأرشيف ({getContractLifecycleStatus(state) === 'completed' ? 'مكتمل' : getContractLifecycleStatus(state) === 'canceled' ? 'ملغي' : 'مؤرشف'}).
              </span>
              <button
                type="button"
                onClick={() => handleSetContractStatus(activeContractId, 'active', false)}
                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] flex items-center gap-1.5 transition"
              >
                <ArchiveRestore className="w-3.5 h-3.5" />
                استعادة للعقود النشطة
              </button>
            </div>
          )}

          {!isContractArchived(state) && (() => {
            const currentExpiry = getContractExpiryDate(state);
            const daysLeft = currentExpiry ? getDaysUntilIso(currentExpiry) : null;
            const threshold = getContractAlertWindowDays(state, expiryAlertWindowDays);
            if (!currentExpiry || daysLeft === null || daysLeft > threshold) return null;
            const isExpired = daysLeft < 0;
            const activeSc = savedContracts.find((c) => c.id === activeContractId) || {
              id: activeContractId,
              updatedAt: new Date().toISOString(),
              state,
            };
            return (
              <div
                className={`no-print px-4 py-2.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2.5 ${
                  isExpired
                    ? 'bg-rose-950/60 border-rose-500/45 text-rose-100'
                    : 'bg-amber-950/50 border-amber-500/45 text-amber-100'
                }`}
              >
                <div className="flex items-center gap-2 font-bold">
                  <BellRing className={`w-4 h-4 shrink-0 ${isExpired ? 'text-rose-400' : 'text-amber-400'}`} />
                  <span className="tabular-nums">
                    {isExpired
                      ? `تنبيه: هذا العقد منتهي الصلاحية (${formatExpiryCountdown(daysLeft)}) بتاريخ ${currentExpiry}.`
                      : `تنبيه اقتراب انتهاء العقد: ${formatExpiryCountdown(daysLeft)} — تاريخ الانتهاء ${currentExpiry}.`}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openWhatsAppReminderModal(activeSc)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center gap-1.5 transition"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    تذكير العميل واتساب
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRenewContract(activeSc, true)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] flex items-center gap-1.5 transition"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    تجديد العقد (+12 شهر)
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Top Contract Dashboard Header Strip & Execution Status Stepper */}
          {(() => {
            const EXECUTION_STAGES: Array<{ key: ContractExecutionStage; label: string }> = [
              { key: 'new', label: 'جديد' },
              { key: 'awaiting_payment', label: 'بانتظار الدفعة' },
              { key: 'supplying', label: 'قيد التوريد' },
              { key: 'installing', label: 'قيد التركيب' },
              { key: 'inspecting', label: 'قيد الفحص' },
              { key: 'completed', label: 'مكتمل' },
            ];
            const currentStage: ContractExecutionStage =
              state.executionStage ||
              (state.contractStatus === 'completed' ? 'completed' : 'new');
            const currentStageIdx = Math.max(
              0,
              EXECUTION_STAGES.findIndex((s) => s.key === currentStage)
            );
            const matchedInv = invoices.find(
              (inv) =>
                inv.status !== 'canceled' &&
                (inv.contractId === activeContractId ||
                  inv.invoiceNumber === state.contractNumber ||
                  inv.invoiceNumber === `INV-${state.contractNumber}`)
            );
            const contractTotalVal = Math.max(0, Number(state.contractTotal) || 0);
            const paidAmountVal =
              matchedInv?.status === 'paid'
                ? Math.min(contractTotalVal, Number(matchedInv.totalAmount) || contractTotalVal)
                : Math.min(contractTotalVal, Math.max(0, Number(state.downPayment) || 0));
            const remainingAmountVal = Math.max(0, contractTotalVal - paidAmountVal);

            return (
              <div className="no-print bg-slate-900/95 border border-slate-800 rounded-2xl p-3.5 shadow-lg space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 font-mono text-xs font-black">
                      {state.contractNumber || 'بدون رقم'}
                    </span>
                    <span className="text-sm font-black text-white">
                      {state.clientName || 'عميل جديد'}
                    </span>
                    {state.quotationNumber && (
                      <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[10px] font-bold">
                        من عرض: {state.quotationNumber}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <div className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800">
                      <span className="text-slate-400">الإجمالي: </span>
                      <span className="font-mono font-black text-white">{formatMoney(contractTotalVal)}</span>
                    </div>
                    <div className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30">
                      <span className="text-emerald-300">المدفوع: </span>
                      <span className="font-mono font-black text-emerald-200">{formatMoney(paidAmountVal)}</span>
                    </div>
                    <div className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30">
                      <span className="text-amber-300">المتبقي: </span>
                      <span className="font-mono font-black text-amber-200">{formatMoney(remainingAmountVal)}</span>
                    </div>
                  </div>
                </div>

                {/* 6-Stage Execution Progress Stepper */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
                  {EXECUTION_STAGES.map((stage, idx) => {
                    const isDone = idx < currentStageIdx;
                    const isCurrent = idx === currentStageIdx;
                    return (
                      <button
                        key={stage.key}
                        type="button"
                        onClick={() => updateField('executionStage', stage.key)}
                        className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border text-[11px] font-bold transition ${
                          isCurrent
                            ? 'bg-amber-500 text-slate-950 border-amber-400 font-black shadow'
                            : isDone
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/25'
                            : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white hover:border-slate-700'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-black ${
                            isCurrent
                              ? 'bg-slate-950 text-amber-400'
                              : isDone
                              ? 'bg-emerald-500 text-slate-950'
                              : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <span>{stage.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Organized Two-Row Editor Toolbar (Hidden in Print) */}
          <div className="no-print bg-slate-900/95 text-white p-3 rounded-2xl border border-slate-800 shadow-lg space-y-2.5">
            {/* Row 1: Contract Switcher, Status, Currency, Copies, Zoom & Record Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={activeContractId}
                  onChange={(e) => {
                    const found = savedContracts.find((sc) => sc.id === e.target.value);
                    if (found) handleLoadSavedContract(found);
                  }}
                  aria-label="التبديل بين العقود النشطة"
                  className="bg-slate-950 text-white text-xs font-bold px-3 py-2 rounded-xl border border-slate-700 focus:outline-none focus:border-amber-500 max-w-[240px]"
                >
                  {activeContracts.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.state.contractNumber} — {sc.state.clientName}
                    </option>
                  ))}
                  {isContractArchived(state) && (
                    <option value={activeContractId}>
                      {state.contractNumber} — {state.clientName} (مؤرشف)
                    </option>
                  )}
                </select>

                <select
                  value={getContractLifecycleStatus(state)}
                  onChange={(e) =>
                    handleSetContractStatus(activeContractId, e.target.value as ContractLifecycleStatus, true)
                  }
                  aria-label="حالة العقد في المسار"
                  className="bg-slate-950 text-amber-300 text-xs font-bold px-2.5 py-2 rounded-xl border border-slate-700 focus:outline-none focus:border-amber-500"
                >
                  <option value="draft">مسودة (بالمسار الرئيسي)</option>
                  <option value="pending_approval">بانتظار الاعتماد (بالمسار الرئيسي)</option>
                  <option value="active">نشط (بالمسار الرئيسي)</option>
                  <option value="in_progress">قيد التنفيذ (بالمسار الرئيسي)</option>
                  <option value="completed">مكتمل ← نقل للأرشيف</option>
                  <option value="expired">منتهي ← نقل للأرشيف</option>
                  <option value="archived">مؤرشف ← نقل للأرشيف</option>
                  <option value="canceled">ملغي ← نقل للأرشيف</option>
                </select>

                <select
                  value={state.currency}
                  onChange={(e) => updateField('currency', e.target.value as ContractCurrencyCode)}
                  aria-label="عملة العقد"
                  className="bg-slate-950 text-white text-xs font-bold px-2.5 py-2 rounded-xl border border-slate-700 focus:outline-none focus:border-amber-500"
                >
                  <option value="ILS">شيكل (₪)</option>
                  <option value="USD">دولار ($)</option>
                  <option value="JOD">دينار (د.أ)</option>
                </select>

                <select
                  value={state.copies}
                  onChange={(e) => updateField('copies', parseInt(e.target.value, 10))}
                  aria-label="عدد النسخ"
                  className="bg-slate-950 text-white text-xs font-bold px-2.5 py-2 rounded-xl border border-slate-700 focus:outline-none focus:border-amber-500"
                >
                  <option value={2}>نسختان للطرفين</option>
                  <option value={1}>نسخة واحدة</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 bg-slate-950 border border-slate-700 rounded-xl px-2 py-1 text-[11px]">
                  <ZoomIn className="w-3.5 h-3.5 text-amber-400 ml-1" />
                  {[0.45, 0.7, 0.85, 1].map((z) => (
                    <button
                      key={z}
                      type="button"
                      onClick={() => setPreviewZoom(z)}
                      className={`px-1.5 py-1 rounded font-mono font-bold transition tabular-nums ${
                        previewZoom === z ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {Math.round(z * 100)}%
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleCreateBlankContract}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700 text-xs font-bold transition inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  عقد جديد
                </button>

                {confirmDeleteContractId === activeContractId ? (
                  <div className="flex items-center gap-1 bg-rose-500/15 border border-rose-500/40 rounded-xl px-2 py-1 text-xs">
                    <span className="text-rose-200 font-bold text-[11px]">تأكيد الحذف؟</span>
                    <button
                      type="button"
                      onClick={() => handleDeleteSavedContract(activeContractId)}
                      className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-[11px]"
                    >
                      حذف
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteContractId(null)}
                      className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]"
                    >
                      إلغاء
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteContractId(activeContractId)}
                    className="px-2.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 text-xs font-bold transition inline-flex items-center gap-1"
                    title="حذف العقد المفتوح حالياً"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">حذف</span>
                  </button>
                )}
              </div>
            </div>

            {/* Row 2: Equipment Catalog, Pipeline Conversion, WhatsApp, Print & PDF */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(true)}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-xs font-bold transition inline-flex items-center gap-1.5"
                >
                  <PackagePlus className="w-4 h-4" />
                  كتالوج البضائع ({catalog.length})
                </button>

                {(onConvertContractToPipeline || onRegisterProjectFromContract) && (
                  <button
                    type="button"
                    onClick={() => handleSyncContractToProjects(state)}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 text-xs font-bold transition inline-flex items-center gap-1.5"
                  >
                    <FolderPlus className="w-4 h-4" />
                    ترحيل للمشاريع والفواتير
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    openWhatsAppReminderModal({
                      id: activeContractId,
                      updatedAt: new Date().toISOString(),
                      state,
                    })
                  }
                  title="تخصيص وإرسال تذكير تجديد العقد عبر WhatsApp"
                  className="px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/35 text-xs font-bold transition inline-flex items-center gap-1.5"
                >
                  <BellRing className="w-4 h-4" />
                  تذكير تجديد
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    openContractWhatsAppShareModal({
                      id: activeContractId,
                      updatedAt: new Date().toISOString(),
                      state,
                    })
                  }
                  title="إرسال نسخة العقد PDF مع صورة أو جدول البيانات عبر واتساب"
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition inline-flex items-center gap-1.5 shadow-md shadow-emerald-600/20"
                >
                  <MessageCircle className="w-4 h-4" />
                  إرسال واتساب ومرفقات
                </button>

                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-bold transition inline-flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  طباعة رسمية
                </button>

                <button
                  type="button"
                  disabled={isExportingPdf}
                  onClick={handleExportContractPdf}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition inline-flex items-center gap-1.5 shadow-lg disabled:opacity-60"
                >
                  <FileDown className="w-4 h-4" />
                  {isExportingPdf ? 'جاري التصدير...' : 'تصدير PDF (A4)'}
                </button>
              </div>
            </div>
          </div>

          {/* Mobile Form/Preview Toggle */}
          <div className="no-print flex xl:hidden items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-2xl p-2">
            <button
              type="button"
              onClick={() => setEditorMobilePane('form')}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                editorMobilePane === 'form'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              خطوات تعديل العقد
            </button>
            <button
              type="button"
              onClick={() => setEditorMobilePane('preview')}
              className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                editorMobilePane === 'preview'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              معاينة الورق الرسمي A4
            </button>
          </div>

          {/* Workspace Grid: Editor Controls + A4 Live Preview */}
          <div className="grid grid-cols-1 xl:grid-cols-[410px_1fr] gap-5 items-start print:block">
            {/* Editor Controls Panel (Simplified 4-Step Flow) */}
            <aside
              className={`no-print bg-slate-900/95 text-white rounded-2xl border border-slate-800 shadow-xl p-4 space-y-4 xl:sticky xl:top-20 xl:max-h-[calc(100vh-100px)] xl:overflow-y-auto ${
                editorMobilePane === 'preview' ? 'hidden xl:block' : 'block'
              }`}
            >
              {/* 4-Step Stepper Header */}
              <div className="space-y-2.5 pb-3 border-b border-slate-800">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-black text-white flex items-center gap-1.5">
                    <SlidersHorizontal className="w-4 h-4 text-amber-400" />
                    إعداد العقد السريع (4 خطوات)
                  </span>
                  <span className="font-mono text-[11px] font-bold text-amber-400">
                    {editorStep} / 4
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1 text-[11px]">
                  {[
                    { id: 1 as const, label: '1. العميل' },
                    { id: 2 as const, label: '2. النظام' },
                    { id: 3 as const, label: '3. التسعير' },
                    { id: 4 as const, label: '4. المراجعة' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setEditorStep(st.id)}
                      className={`py-2 px-1 rounded-xl font-bold border transition text-center ${
                        editorStep === st.id
                          ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
                          : editorStep > st.id
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                          : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* STEP 1: بيانات العميل (الاسم، الهاتف، الموقع) */}
              {editorStep === 1 && (
                <div className="space-y-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black text-amber-400 flex items-center gap-1.5">
                      <User className="w-4 h-4" />
                      الخطوة 1: بيانات العميل
                    </h3>
                    <span className="text-[10px] text-slate-400 font-mono">{state.contractNumber}</span>
                  </div>

                  {clients.length > 0 && (
                    <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5 space-y-1.5">
                      <label className="block text-[10px] font-bold text-slate-400">استيراد عميل مسجل</label>
                      <div className="grid grid-cols-2 gap-1.5">
                        <input
                          type="text"
                          value={clientQuickSearch}
                          onChange={(e) => setClientQuickSearch(e.target.value)}
                          placeholder="بحث زبون..."
                          className="text-[11px] px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-white focus:outline-none focus:border-amber-500"
                        />
                        <select
                          defaultValue=""
                          onChange={(e) => handleSelectExistingClient(e.target.value)}
                          className="text-[11px] px-2 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-amber-300 font-bold"
                        >
                          <option value="" disabled>
                            اختيار عميل ({filteredClientsForContract.length})...
                          </option>
                          {filteredClientsForContract.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {/* Core 3 Client Fields: الاسم · الهاتف · الموقع */}
                  <div className="space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-200 mb-1">اسم العميل / الجهة</label>
                      <input
                        type="text"
                        value={state.clientName}
                        onChange={(e) => updateField('clientName', e.target.value)}
                        placeholder="الاسم الكامل للعميل..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white font-bold focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-200 mb-1">رقم الهاتف</label>
                        <input
                          type="text"
                          value={state.clientPhone}
                          onChange={(e) => updateField('clientPhone', e.target.value)}
                          placeholder="059xxxxxxx"
                          className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white font-mono focus:outline-none focus:border-amber-500"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-200 mb-1">رقم الهوية / التسجيل</label>
                        <input
                          type="text"
                          value={state.clientId}
                          onChange={(e) => updateField('clientId', e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white font-mono focus:outline-none focus:border-amber-500"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-200 mb-1">الموقع / عنوان التركيب</label>
                      <input
                        type="text"
                        value={state.clientAddress}
                        onChange={(e) => updateField('clientAddress', e.target.value)}
                        placeholder="المدينة - الحي / موقع التركيب..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  {/* Contract Type, Engineer & Dates */}
                  <div className="pt-3 border-t border-slate-800 space-y-2.5">
                    <label className="block text-[11px] font-bold text-slate-300">نوع العقد</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        { id: 'turnkey' as ContractType, title: 'توريد وتركيب' },
                        { id: 'supply' as ContractType, title: 'توريد فقط' },
                        { id: 'maintenance' as ContractType, title: 'صيانة' },
                      ].map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => handleSwitchContractType(t.id)}
                          className={`py-2 px-2 rounded-xl border text-[11px] font-bold transition ${
                            state.contractType === t.id
                              ? 'bg-amber-500 text-slate-950 border-amber-500'
                              : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-amber-500/50'
                          }`}
                        >
                          {t.title}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">رقم العقد</label>
                        <input
                          type="text"
                          value={state.contractNumber}
                          onChange={(e) => updateField('contractNumber', e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">تاريخ العقد</label>
                        <input
                          type="date"
                          value={state.contractDate}
                          onChange={(e) => updateField('contractDate', e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">المهندس المسؤول</label>
                        <input
                          type="text"
                          list="contract-engineers-datalist"
                          value={state.assignedEngineer || ''}
                          onChange={(e) => updateField('assignedEngineer', e.target.value)}
                          placeholder={settings.managers[0]?.name || 'اسم المهندس'}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-white"
                        />
                        <datalist id="contract-engineers-datalist">
                          {availableContractEngineers.map((eng) => (
                            <option key={eng} value={eng} />
                          ))}
                        </datalist>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-300 mb-1">مكان التوقيع</label>
                        <input
                          type="text"
                          value={state.signingLocation}
                          onChange={(e) => updateField('signingLocation', e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-white"
                        />
                      </div>
                    </div>

                    {state.contractType === 'turnkey' && (
                      <div className="bg-emerald-500/5 border border-emerald-500/25 rounded-xl p-2.5 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-emerald-300">الصيانة المدمجة:</span>
                        <div className="flex gap-1">
                          {[6, 12].map((m) => {
                            const active = (Number(state.freeMaintMonths) === 12 ? 12 : 6) === m;
                            const instDate = state.installationDate || state.contractDate;
                            return (
                              <button
                                key={m}
                                type="button"
                                onClick={() => {
                                  const nextEnd = addMonthsIso(instDate, m);
                                  const alertDays = getContractAlertWindowDays(state, expiryAlertWindowDays);
                                  setState((prev) => ({
                                    ...prev,
                                    isCompanionMaintenance: false,
                                    freeMaintMonths: m,
                                    installationDate: instDate,
                                    maintStart: instDate,
                                    maintEnd: nextEnd,
                                    maintRenew: addDaysIso(nextEnd, -alertDays),
                                  }));
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                                  active
                                    ? 'bg-emerald-500 text-slate-950'
                                    : 'bg-slate-900 text-slate-300 border border-slate-700'
                                }`}
                              >
                                {m === 6 ? '6 أشهر' : 'سنة'}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {state.contractType === 'maintenance' && (
                      <div className="bg-amber-500/5 border border-amber-500/25 rounded-xl p-2.5 grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-300 mb-1">عدد الزيارات/سنة</label>
                          <input
                            type="number"
                            min={1}
                            value={state.visitsPerYear}
                            onChange={(e) => updateField('visitsPerYear', Math.max(1, parseInt(e.target.value, 10) || 1))}
                            className="w-full px-2 py-1 rounded-lg border border-slate-700 bg-slate-950 text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-300 mb-1">تاريخ الانتهاء</label>
                          <input
                            type="date"
                            value={state.maintEnd}
                            onChange={(e) => {
                              const nextEnd = e.target.value;
                              const alertDays = getContractAlertWindowDays(state, expiryAlertWindowDays);
                              setState((prev) => ({
                                ...prev,
                                maintEnd: nextEnd,
                                expiryDate: nextEnd || prev.expiryDate,
                                ...(nextEnd ? { maintRenew: addDaysIso(nextEnd, -alertDays) } : {}),
                              }));
                            }}
                            className="w-full px-2 py-1 rounded-lg border border-slate-700 bg-slate-950 text-white font-mono"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 2: بيانات النظام (عدد الألواح، الانفيرتر، البطاريات) */}
              {editorStep === 2 && (() => {
                const isPanelItem = (eq?: ContractEquipmentItem) =>
                  Boolean(eq && (eq.powerType === 'solar_w' || eq.category.includes('ألواح')));
                const isInverterItem = (eq?: ContractEquipmentItem) =>
                  Boolean(eq && (eq.powerType === 'inverter_kw' || eq.category.includes('عواكس')));
                const isBatteryItem = (eq?: ContractEquipmentItem) =>
                  Boolean(eq && eq.category.includes('بطار'));

                const panelCatalog = catalog.filter((c) => isPanelItem(c));
                const inverterCatalog = catalog.filter((c) => isInverterItem(c));
                const batteryCatalog = catalog.filter((c) => isBatteryItem(c));

                const selectedPanel = state.selectedItems.find((it) =>
                  isPanelItem(catalog.find((c) => c.id === it.eqId))
                );
                const selectedInverter = state.selectedItems.find((it) =>
                  isInverterItem(catalog.find((c) => c.id === it.eqId))
                );
                const selectedBattery = state.selectedItems.find((it) =>
                  isBatteryItem(catalog.find((c) => c.id === it.eqId))
                );

                const upsertCategorySelection = (
                  matcher: (eq?: ContractEquipmentItem) => boolean,
                  nextEqId: string,
                  nextQty: number
                ) => {
                  const targetEq = catalog.find((c) => c.id === nextEqId);
                  setState((prev) => {
                    const filtered = prev.selectedItems.filter(
                      (it) => !matcher(catalog.find((c) => c.id === it.eqId))
                    );
                    const updatedItems =
                      targetEq && nextQty > 0
                        ? [
                            ...filtered,
                            {
                              eqId: targetEq.id,
                              qty: nextQty,
                              supplierId: targetEq.suppliers[0]?.supplierId || '',
                            },
                          ]
                        : filtered;
                    return {
                      ...prev,
                      selectedItems: updatedItems,
                      ...(matcher === isPanelItem ? { panelCountOverride: Math.max(0, nextQty) } : {}),
                    };
                  });
                };

                return (
                  <div className="space-y-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-black text-amber-400 flex items-center gap-1.5">
                        <Cpu className="w-4 h-4" />
                        الخطوة 2: بيانات النظام
                      </h3>
                      <button
                        type="button"
                        onClick={() => setIsModalOpen(true)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-[11px] font-bold"
                      >
                        + الكتالوج ({catalog.length})
                      </button>
                    </div>

                    {/* Optional Ready Solar System Import */}
                    {solarSystems.length > 0 && (
                      <div className="bg-emerald-500/5 border border-emerald-500/25 rounded-xl p-2.5 space-y-1.5">
                        <label className="text-[11px] font-bold text-emerald-300 flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5" />
                          تعبئة سريعة من الأنظمة الجاهزة (اختياري)
                        </label>
                        <div className="flex gap-1.5">
                          <select
                            value={selectedPresetSystemId}
                            onChange={(e) => setSelectedPresetSystemId(e.target.value)}
                            className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white text-[11px]"
                          >
                            <option value="">-- اختر منظومة جاهزة --</option>
                            {solarSystems.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name} ({s.capacityKW} kW)
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={!selectedPresetSystemId}
                            onClick={() => {
                              const sys = solarSystems.find((s) => s.id === selectedPresetSystemId);
                              if (!sys) return;
                              updateField('clientNeedsSummary', `${sys.name} (${sys.capacityKW} kW)`);
                              updateField('contractTotal', Number(sys.price) || state.contractTotal);
                              setSelectedPresetSystemId('');
                              showNotice(`تم استيراد بيانات باقة "${sys.name}".`);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-black disabled:opacity-40"
                          >
                            تطبيق
                          </button>
                        </div>
                      </div>
                    )}

                    {/* 1. عدد الألواح */}
                    <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sky-300 flex items-center gap-1.5">
                          <Sun className="w-4 h-4 text-amber-400" />
                          1. الألواح الشمسية (عدد الألواح)
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {metrics.solarKwp.toFixed(2)} kWp
                        </span>
                      </div>
                      <div className="grid grid-cols-[1fr_80px] gap-2 items-center">
                        <select
                          value={selectedPanel?.eqId || panelCatalog[0]?.id || ''}
                          onChange={(e) =>
                            upsertCategorySelection(
                              isPanelItem,
                              e.target.value,
                              selectedPanel?.qty || state.panelCountOverride || 10
                            )
                          }
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-700 bg-slate-900 text-white text-[11px]"
                        >
                          {panelCatalog.length === 0 && <option value="">لا توجد ألواح بالكتالوج</option>}
                          {panelCatalog.map((eq) => (
                            <option key={eq.id} value={eq.id}>
                              {eq.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={0}
                          value={selectedPanel?.qty ?? state.panelCountOverride ?? systemCounts.panelCount}
                          onChange={(e) => {
                            const qty = Math.max(0, parseInt(e.target.value, 10) || 0);
                            const eqId = selectedPanel?.eqId || panelCatalog[0]?.id || '';
                            if (eqId) {
                              upsertCategorySelection(isPanelItem, eqId, qty);
                            } else {
                              updateField('panelCountOverride', qty);
                            }
                          }}
                          className="w-full px-2 py-2 rounded-lg border border-slate-700 bg-slate-900 text-amber-300 font-mono font-bold text-center"
                          placeholder="العدد"
                        />
                      </div>
                    </div>

                    {/* 2. الانفيرتر */}
                    <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-amber-300 flex items-center gap-1.5">
                          <PlugZap className="w-4 h-4 text-amber-400" />
                          2. الانفيرتر
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {metrics.inverterKw.toFixed(1)} kW
                        </span>
                      </div>
                      <div className="grid grid-cols-[1fr_80px] gap-2 items-center">
                        <select
                          value={selectedInverter?.eqId || ''}
                          onChange={(e) =>
                            upsertCategorySelection(
                              isInverterItem,
                              e.target.value,
                              selectedInverter?.qty || 1
                            )
                          }
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-700 bg-slate-900 text-white text-[11px]"
                        >
                          <option value="">-- اختر الانفيرتر --</option>
                          {inverterCatalog.map((eq) => (
                            <option key={eq.id} value={eq.id}>
                              {eq.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={0}
                          value={selectedInverter?.qty ?? 0}
                          onChange={(e) => {
                            const qty = Math.max(0, parseInt(e.target.value, 10) || 0);
                            const eqId = selectedInverter?.eqId || inverterCatalog[0]?.id || '';
                            if (eqId) upsertCategorySelection(isInverterItem, eqId, qty);
                          }}
                          className="w-full px-2 py-2 rounded-lg border border-slate-700 bg-slate-900 text-white font-mono font-bold text-center"
                          placeholder="العدد"
                        />
                      </div>
                    </div>

                    {/* 3. البطاريات */}
                    <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                          <BatteryCharging className="w-4 h-4 text-emerald-400" />
                          3. البطاريات
                        </span>
                        <span className="font-mono text-[11px] text-emerald-400 flex items-center gap-1">
                          {metrics.batteryKwh.toFixed(1)} kWh
                          <BatteryCapacityInfoTooltip />
                        </span>
                      </div>
                      <div className="grid grid-cols-[1fr_80px] gap-2 items-center">
                        <select
                          value={selectedBattery?.eqId || ''}
                          onChange={(e) =>
                            upsertCategorySelection(
                              isBatteryItem,
                              e.target.value,
                              selectedBattery?.qty || 1
                            )
                          }
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-700 bg-slate-900 text-white text-[11px]"
                        >
                          <option value="">-- بدون بطاريات (On-Grid) --</option>
                          {batteryCatalog.map((eq) => (
                            <option key={eq.id} value={eq.id}>
                              {eq.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={0}
                          value={selectedBattery?.qty ?? 0}
                          onChange={(e) => {
                            const qty = Math.max(0, parseInt(e.target.value, 10) || 0);
                            const eqId = selectedBattery?.eqId || batteryCatalog[0]?.id || '';
                            if (eqId) upsertCategorySelection(isBatteryItem, eqId, qty);
                          }}
                          className="w-full px-2 py-2 rounded-lg border border-slate-700 bg-slate-900 text-emerald-300 font-mono font-bold text-center"
                          placeholder="العدد"
                        />
                      </div>
                    </div>

                    {/* Quick Add Extra Equipment (Wind / Protection / Mounts) */}
                    <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-2.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-200">إضافة بند إضافي من الكتالوج</span>
                        {quickSelectedEq && (
                          <span className="text-[10px] text-slate-400 truncate max-w-[140px]">
                            {quickSelectedEq.category}
                          </span>
                        )}
                      </div>
                      <input
                        type="text"
                        value={quickEqSearch}
                        onChange={(e) => setQuickEqSearch(e.target.value)}
                        placeholder="بحث في الكتالوج (توربين، قاطع، هياكل...)"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-white text-[11px]"
                      />
                      <div className="grid grid-cols-[1fr_56px_auto] gap-1.5 items-center">
                        <select
                          value={quickEqId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            setQuickEqId(nextId);
                            const eq = catalog.find((c) => c.id === nextId);
                            setQuickSupId(eq?.suppliers[0]?.supplierId || '');
                          }}
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-white text-[11px]"
                        >
                          {filteredQuickCatalog.map((eq) => (
                            <option key={eq.id} value={eq.id}>
                              {eq.category} — {eq.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="number"
                          min={1}
                          value={quickQty}
                          onChange={(e) => setQuickQty(Math.max(1, parseInt(e.target.value, 10) || 1))}
                          className="w-full px-1.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-white font-mono text-center text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={handleQuickAddItem}
                          className="px-2.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-[11px]"
                        >
                          إضافة
                        </button>
                      </div>
                    </div>

                    {/* Mounting Surface & Appendix 2 (Turnkey) */}
                    {state.contractType === 'turnkey' && (
                      <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-2.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-amber-300">مكان التثبيت وملحق الحديد (2)</span>
                          <label className="flex items-center gap-1.5 text-[10px] text-slate-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={state.includeAppendix2 !== false}
                              onChange={(e) => updateField('includeAppendix2', e.target.checked)}
                              className="rounded accent-amber-500"
                            />
                            إدراج ملحق (2) بالطباعة
                          </label>
                        </div>
                        <div className="grid grid-cols-[1fr_82px] gap-2">
                          <select
                            value={effectiveSurface}
                            onChange={(e) =>
                              updateField('mountingSurface', e.target.value as ContractMountingSurface)
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-white text-[11px]"
                          >
                            {(Object.keys(MOUNTING_SURFACE_META) as ContractMountingSurface[])
                              .filter((k) => k !== 'supply_only')
                              .map((surfKey) => (
                                <option key={surfKey} value={surfKey}>
                                  {MOUNTING_SURFACE_META[surfKey].shortLabel}
                                </option>
                              ))}
                          </select>
                          <div className="relative">
                            <input
                              type="number"
                              min={5}
                              value={state.cableDistanceMeters ?? 20}
                              onChange={(e) =>
                                updateField('cableDistanceMeters', Math.max(5, parseInt(e.target.value, 10) || 20))
                              }
                              title="مسافة الكوابل بالمتر"
                              className="w-full px-2 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-white font-mono text-center text-[11px]"
                            />
                            <span className="text-[9px] text-slate-400 block text-center mt-0.5">كوابل (م)</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRecalcSteelAndAccessories()}
                          className="w-full py-1.5 px-3 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 font-bold text-[11px] transition"
                        >
                          حساب الحديد والكوابل والإكسسوارات تلقائياً
                        </button>
                      </div>
                    )}

                    {/* Quick Power Summary & Selected Items List */}
                    <div className="flex items-center justify-between bg-slate-950 border border-slate-800 rounded-xl px-3 py-2">
                      <span className="text-[11px] text-slate-300">الوضع الفني للنظام:</span>
                      <ContractPowerSourceBadge info={activeContractPowerBadge} compact />
                    </div>

                    {state.selectedItems.length > 0 && (
                      <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                        <div className="text-[11px] font-bold text-slate-400">
                          البنود المختارة في العقد ({state.selectedItems.length}):
                        </div>
                        {state.selectedItems.map((item) => {
                          const eq = catalog.find((c) => c.id === item.eqId);
                          if (!eq) return null;
                          return (
                            <div
                              key={item.eqId}
                              className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                            >
                              <span className="truncate font-bold text-white flex-1">{eq.name}</span>
                              <input
                                type="number"
                                min={1}
                                value={item.qty}
                                onChange={(e) => handleUpdateItemQty(item.eqId, parseInt(e.target.value, 10))}
                                className="w-12 px-1 py-0.5 rounded bg-slate-900 border border-slate-700 text-center font-mono text-white"
                              />
                              <button
                                type="button"
                                onClick={() => handleRemoveSelectedItem(item.eqId)}
                                className="text-red-400 hover:text-red-300"
                                title="حذف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* STEP 3: التسعير الشامل والضريبة وجدول الدفعات */}
              {editorStep === 3 && (() => {
                const pb = computePriceBreakdown();
                const sym = CONTRACT_CURRENCY_META[state.currency].symbol;
                const applyPaymentSplitPreset = (cashPct: number) => {
                  const baseTotal = pb.grandTotalInclusive;
                  const cashAmt = Math.round((baseTotal * cashPct) / 100);
                  const checksAmt = Math.max(0, Math.round(baseTotal - cashAmt));
                  const nextInstCount = cashPct === 100 ? 0 : Math.max(1, state.installmentsCount || 4);
                  setState((prev) => ({
                    ...prev,
                    clientCashPercent: cashPct,
                    downPayment: cashAmt,
                    installmentsCount: nextInstCount,
                    paymentNotes: buildPaymentNotesFromSplit({
                      cashPercent: cashPct,
                      cashAmount: cashAmt,
                      checksAmount: checksAmt,
                      installmentsCount: nextInstCount,
                      currencySymbol: sym,
                    }),
                  }));
                };

                return (
                  <div className="space-y-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-black text-amber-400 flex items-center gap-1.5">
                        <Coins className="w-4 h-4" />
                        الخطوة 3: التسعير والضريبة
                      </h3>
                      <div className="flex items-center gap-2">
                        {canViewFinancials && (
                          <button
                            type="button"
                            onClick={() => setShowProfitBox((v) => !v)}
                            title={showProfitBox ? 'إخفاء التكلفة والربح عند المعاينة مع العميل' : 'إظهار التكلفة والربح'}
                            className="px-2 py-1 min-h-[34px] rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 text-[10px] font-bold flex items-center gap-1"
                          >
                            {showProfitBox ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            {showProfitBox ? 'إخفاء الربح' : 'إظهار الربح'}
                          </button>
                        )}
                        <span className="font-mono font-black text-emerald-400 text-sm tabular-nums">
                          {formatMoney(pb.grandTotalInclusive)}
                        </span>
                      </div>
                    </div>

                    {/* Core Pricing Pillars (Hidden if Privacy mode toggled off or restricted user) */}
                    {effectiveShowProfitBox && (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
                          <span className="text-[10px] text-slate-400 block">1. تكلفة المواد (الأصناف)</span>
                          <div className="text-sm font-black font-mono text-sky-300 mt-1 tabular-nums">
                            {formatMoney(smartPricing.materialsCost)}
                          </div>
                          <span className="text-[10px] text-slate-500">
                            {(state.selectedWarehouseProducts || []).length} أصناف مربوطة
                          </span>
                        </div>

                        <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[10px] font-bold text-slate-300">2. الحديد والتثبيت</label>
                            {state.steelMountingCost !== undefined && (
                              <button
                                type="button"
                                onClick={() => applySmartPricingUpdate({ steelMountingCost: undefined }, true)}
                                className="text-[9px] text-amber-400 font-bold"
                              >
                                تلقائي
                              </button>
                            )}
                          </div>
                          <input
                            type="number"
                            min={0}
                            value={state.steelMountingCost ?? smartPricing.steelMountingCost}
                            onChange={(e) =>
                              applySmartPricingUpdate(
                                {
                                  steelMountingCost:
                                    e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0),
                                },
                                true
                              )
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-700 bg-slate-900 text-white font-mono font-bold"
                          />
                        </div>

                        <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
                          <label className="block text-[10px] font-bold text-slate-300 mb-1">3. القواطع والحماية</label>
                          <input
                            type="number"
                            min={0}
                            value={state.breakersAccessoriesCost ?? 0}
                            onChange={(e) =>
                              applySmartPricingUpdate(
                                { breakersAccessoriesCost: Math.max(0, Number(e.target.value) || 0) },
                                true
                              )
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-700 bg-slate-900 text-white font-mono font-bold"
                          />
                        </div>

                        <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
                          <label className="block text-[10px] font-bold text-slate-300 mb-1">4. تكاليف إضافية (نقل/رفع)</label>
                          <input
                            type="number"
                            min={0}
                            value={state.additionalCosts ?? 0}
                            onChange={(e) =>
                              applySmartPricingUpdate(
                                { additionalCosts: Math.max(0, Number(e.target.value) || 0) },
                                true
                              )
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-700 bg-slate-900 text-white font-mono font-bold"
                          />
                        </div>

                        <div className="col-span-2 bg-slate-950 border border-emerald-500/30 rounded-xl p-2.5">
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-[10px] font-bold text-emerald-300">
                              5. هامش الربح المستهدف ({sym})
                            </label>
                            {state.defaultProfitOverride !== undefined && (
                              <button
                                type="button"
                                onClick={() => applySmartPricingUpdate({ defaultProfitOverride: undefined }, true)}
                                className="text-[9px] text-amber-400 font-bold"
                              >
                                افتراضي
                              </button>
                            )}
                          </div>
                          <input
                            type="number"
                            min={0}
                            value={
                              state.defaultProfitOverride ??
                              Math.round(
                                convertIlsToContractCurrency(
                                  smartPricing.paymentMethod === 'cheques' ? 15000 : 10000,
                                  state.currency,
                                  settings.ilsPerUsd,
                                  settings.ilsPerJod
                                )
                              )
                            }
                            onChange={(e) =>
                              applySmartPricingUpdate(
                                {
                                  priceMode: 'auto',
                                  defaultProfitOverride:
                                    e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0),
                                },
                                true
                              )
                            }
                            className="w-full px-2 py-1 rounded-lg border border-slate-700 bg-slate-900 text-emerald-300 font-mono font-bold"
                          />
                        </div>
                      </div>
                    )}

                    {/* Visual Warehouse Product Cards Picker for المواد */}
                    <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-sky-300">
                          إضافة مواد من المستودع (بطاقات مرئية)
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {(state.selectedWarehouseProducts || []).length} أصناف
                        </span>
                      </div>

                      <ProductCardPicker
                        products={products}
                        reservedByProductId={effectiveReservedForActiveContract}
                        selectedQtyByProductId={selectedWarehouseQtyMap}
                        formatMoney={formatGlobalMoney}
                        showCostPrice={effectiveShowProfitBox}
                        enforceStockLimit={true}
                        maxCardsHeightClass="max-h-[300px]"
                        onAddProduct={(prod, qty) => handleAddSmartWarehouseProduct(prod.id, qty)}
                      />

                      {(state.selectedWarehouseProducts || []).length > 0 && (
                        <div className="space-y-1.5 pt-1 border-t border-slate-800 max-h-48 overflow-y-auto">
                          {(state.selectedWarehouseProducts || []).map((line) => {
                            const linkedProd = products.find((p) => p.id === line.productId);
                            const avail = linkedProd
                              ? getProductAvailability(linkedProd, effectiveReservedForActiveContract)
                              : null;
                            return (
                              <div
                                key={line.productId}
                                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-2 text-[11px]"
                              >
                                <div className="min-w-0 flex-1 basis-full sm:basis-auto">
                                  <div className="truncate text-white font-bold">{line.name}</div>
                                  {avail && (
                                    <div className="text-[10px] text-slate-400">متاح: {avail.availableQty}</div>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateSmartProductQty(line.productId, Math.max(1, line.qty - 1))
                                    }
                                    className="min-w-[36px] min-h-[36px] sm:min-w-[26px] sm:min-h-[26px] rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-black flex items-center justify-center"
                                  >
                                    -
                                  </button>
                                  <input
                                    type="number"
                                    min={1}
                                    value={line.qty}
                                    onChange={(e) =>
                                      handleUpdateSmartProductQty(line.productId, Number(e.target.value) || 1)
                                    }
                                    className="w-12 min-h-[36px] sm:min-h-[26px] px-1 py-0.5 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono text-center"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateSmartProductQty(line.productId, line.qty + 1)}
                                    className="min-w-[36px] min-h-[36px] sm:min-w-[26px] sm:min-h-[26px] rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-black flex items-center justify-center"
                                  >
                                    +
                                  </button>
                                </div>
                                <div className="flex items-center gap-2 ms-auto">
                                  <span className="font-mono text-emerald-300 font-bold tabular-nums">
                                    {formatMoney(line.qty * line.unitSellingPrice)}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveSmartProduct(line.productId)}
                                    className="min-w-[36px] min-h-[36px] sm:min-w-[26px] sm:min-h-[26px] rounded-lg flex items-center justify-center text-red-400 hover:text-red-300 hover:bg-red-500/10"
                                  >
                                    <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Cash / Cheques Pricing Basis */}
                    <div className="grid grid-cols-2 gap-1.5 font-bold text-[11px]">
                      <button
                        type="button"
                        onClick={() =>
                          applySmartPricingUpdate({ pricingPaymentMethod: 'cash', defaultProfitOverride: undefined }, true)
                        }
                        className={`py-1.5 px-2 rounded-lg border transition ${
                          smartPricing.paymentMethod === 'cash'
                            ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-black'
                            : 'bg-slate-950 text-slate-300 border-slate-700'
                        }`}
                      >
                        تسعير كاش (ربح 10,000 ₪)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          applySmartPricingUpdate({ pricingPaymentMethod: 'cheques', defaultProfitOverride: undefined }, true)
                        }
                        className={`py-1.5 px-2 rounded-lg border transition ${
                          smartPricing.paymentMethod === 'cheques'
                            ? 'bg-amber-500 text-slate-950 border-amber-400 font-black'
                            : 'bg-slate-950 text-slate-300 border-slate-700'
                        }`}
                      >
                        تسعير شيكات (ربح 15,000 ₪)
                      </button>
                    </div>

                    {/* Total, VAT Mode, Down Payment & Installments */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-300 mb-1">
                          قيمة العقد ({sym})
                        </label>
                        <input
                          type="number"
                          value={state.contractTotal}
                          onChange={(e) =>
                            applySmartPricingUpdate(
                              { contractTotal: parseFloat(e.target.value) || 0, priceMode: 'manual' },
                              false
                            )
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-amber-500/40 bg-slate-950 text-emerald-400 font-mono font-black"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-300 mb-1">
                          الضريبة (VAT {pb.vatRatePercent}%)
                        </label>
                        <select
                          value={state.taxMode}
                          onChange={(e) => updateField('taxMode', e.target.value as 'inclusive' | 'exclusive')}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-white"
                        >
                          <option value="inclusive">شامل الضريبة ({pb.vatRatePercent}%)</option>
                          <option value="exclusive">يُضاف {pb.vatRatePercent}% ضريبة</option>
                        </select>
                      </div>
                    </div>

                    {/* Quick Payment Split Presets */}
                    <div className="space-y-1">
                      <span className="text-[10px] text-slate-400 font-bold block">تقسيم سريع للدفعات:</span>
                      <div className="grid grid-cols-4 gap-1 text-[10px]">
                        {[
                          { pct: 100, label: '100% كاش' },
                          { pct: 50, label: '50% / 50%' },
                          { pct: 40, label: '40% / 60%' },
                          { pct: 30, label: '30% / 70%' },
                        ].map((preset) => (
                          <button
                            key={preset.pct}
                            type="button"
                            onClick={() => applyPaymentSplitPreset(preset.pct)}
                            className="py-1.5 px-1 rounded-lg bg-slate-950 hover:bg-slate-800 text-amber-300 border border-slate-700 font-bold transition"
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-300 mb-1">الدفعة الأولى (كاش)</label>
                        <input
                          type="number"
                          value={state.downPayment}
                          onChange={(e) => updateField('downPayment', parseFloat(e.target.value) || 0)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-slate-300 mb-1">عدد الأقساط / الشيكات</label>
                        <input
                          type="number"
                          min={0}
                          value={state.installmentsCount}
                          onChange={(e) => updateField('installmentsCount', Math.max(0, parseInt(e.target.value, 10) || 0))}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-white font-mono"
                        />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-[10px] font-bold text-slate-300 mb-1">تفاصيل وشروط السداد</label>
                        <input
                          type="text"
                          value={state.paymentNotes}
                          onChange={(e) => updateField('paymentNotes', e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-white"
                        />
                      </div>
                    </div>

                    {/* Live Price & VAT Breakdown Card */}
                    <div className="bg-slate-950 border border-amber-500/30 rounded-xl p-2.5 space-y-1 text-[11px]">
                      <div className="font-bold text-amber-300 mb-1">تفصيل السعر الشامل في العقد:</div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">صافي المبلغ قبل الضريبة:</span>
                        <span className="font-mono text-white tabular-nums">{formatMoney(pb.netBeforeTax)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">ضريبة القيمة المضافة ({pb.vatRatePercent}%):</span>
                        <span className="font-mono text-sky-300 tabular-nums">{formatMoney(pb.vatAmount)}</span>
                      </div>
                      <div className="flex justify-between border-t border-slate-800 pt-1">
                        <span className="font-black text-emerald-300">الإجمالي الشامل للضريبة:</span>
                        <span className="font-mono font-black text-emerald-400 tabular-nums">
                          {formatMoney(pb.grandTotalInclusive)}
                        </span>
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-400 pt-0.5">
                        <span>المتبقي: {formatMoney(pb.isInclusive ? pb.remainingOnContract : pb.remainingInclusive)}</span>
                        <span>
                          القسط: {pb.installmentsCount > 0 ? formatMoney(pb.eachInstallment) : 'مسدد بالكامل'}
                        </span>
                      </div>
                    </div>

                    {/* Structured Milestones & Payment Recording Panel */}
                    <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 text-[11px] font-black text-sky-300">
                          <Wallet className="w-3.5 h-3.5" />
                          <span>جدول الدفعات والمراحل المالية وسجل التحصيل</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowRecordPaymentForm((v) => !v)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[10px] flex items-center gap-1"
                        >
                          <CreditCard className="w-3 h-3" />
                          تسجيل دفعة جديدة
                        </button>
                      </div>

                      {/* Paid / Remaining / Overdue Summary */}
                      <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
                        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-1.5">
                          <span className="text-slate-400 block">المدفوع فعلياً</span>
                          <strong className="text-emerald-300 font-mono tabular-nums">
                            {formatMoney(activePaymentSummary.paidAmount)}
                          </strong>
                        </div>
                        <div className="bg-slate-900 border border-slate-700 rounded-lg p-1.5">
                          <span className="text-slate-400 block">المتبقي</span>
                          <strong className="text-amber-300 font-mono tabular-nums">
                            {formatMoney(activePaymentSummary.remainingBalance)}
                          </strong>
                        </div>
                        <div className="bg-rose-500/10 border border-rose-500/30 rounded-lg p-1.5">
                          <span className="text-slate-400 block">دفعات متأخرة</span>
                          <strong className="text-rose-300 font-mono tabular-nums">
                            {activePaymentSummary.overdueCount} ({formatMoney(activePaymentSummary.overdueAmount)})
                          </strong>
                        </div>
                      </div>

                      {/* Milestone Schedule Presets */}
                      <div className="flex flex-wrap gap-1 text-[10px]">
                        {(
                          [
                            { id: '100_upfront', label: '100% مقدم' },
                            { id: '50_50', label: '50% / 50%' },
                            { id: '40_40_20', label: '40% / 40% / 20%' },
                            { id: '30_40_30', label: '30% / 40% / 30%' },
                          ] as { id: ContractPaymentPreset; label: string }[]
                        ).map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => handleApplyPaymentSchedulePreset(p.id, pb.grandTotalInclusive)}
                            className={`px-2 py-1 rounded-lg border font-bold transition ${
                              state.paymentSchedulePreset === p.id
                                ? 'bg-amber-500 text-slate-950 border-amber-400'
                                : 'bg-slate-900 text-slate-300 border-slate-700 hover:bg-slate-800'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => handleAddCustomMilestone(pb.grandTotalInclusive)}
                          className="px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 font-bold"
                        >
                          + إضافة دفعة
                        </button>
                      </div>

                      {/* Inline Record Payment Form */}
                      {showRecordPaymentForm && (
                        <div className="bg-slate-900 border border-emerald-500/40 rounded-xl p-2.5 space-y-2 text-[11px]">
                          <div className="font-bold text-emerald-300">إضافة قيد دفعة جديدة</div>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="number"
                              min={0.01}
                              step="any"
                              placeholder={`المبلغ (${sym})`}
                              value={newPaymentAmount}
                              onChange={(e) => setNewPaymentAmount(e.target.value)}
                              className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
                            />
                            <input
                              type="date"
                              value={newPaymentDate}
                              onChange={(e) => setNewPaymentDate(e.target.value)}
                              className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-white font-mono"
                            />
                            <select
                              value={newPaymentMethod}
                              onChange={(e) => setNewPaymentMethod(e.target.value as ContractPaymentRecord['method'])}
                              className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-white"
                            >
                              <option value="cash">نقداً (كاش)</option>
                              <option value="bank_transfer">تحويل بنكي</option>
                              <option value="check">شيك</option>
                              <option value="credit">ذمم / آجل</option>
                            </select>
                            <select
                              value={newPaymentMilestoneId}
                              onChange={(e) => setNewPaymentMilestoneId(e.target.value)}
                              className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-white"
                            >
                              <option value="">توزيع تلقائي على الدفعات</option>
                              {activePaymentSummary.milestones.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.title} ({formatMoney(Math.max(0, m.amount - (m.paidAmount || 0)))})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              placeholder="رقم السند / الشيك (اختياري)"
                              value={newPaymentRef}
                              onChange={(e) => setNewPaymentRef(e.target.value)}
                              className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-white"
                            />
                            <input
                              type="text"
                              placeholder="ملاحظات (اختياري)"
                              value={newPaymentNotes}
                              onChange={(e) => setNewPaymentNotes(e.target.value)}
                              className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-white"
                            />
                          </div>
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setShowRecordPaymentForm(false)}
                              className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-[10px]"
                            >
                              إلغاء
                            </button>
                            <button
                              type="button"
                              onClick={handleRecordContractPayment}
                              className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-black text-[10px]"
                            >
                              حفظ الدفعة
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Editable Milestones Table */}
                      {activePaymentSummary.milestones.length > 0 && (() => {
                        const pctSum = activePaymentSummary.milestones.reduce(
                          (s, m) => s + (Number(m.percentage) || 0),
                          0
                        );
                        const pctMismatch = Math.abs(pctSum - 100) > 0.5;
                        return (
                          <div className="space-y-1.5">
                            {pctMismatch && (
                              <div className="text-[10px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2 py-1">
                                تنبيه: مجموع نسب جدول الدفعات ({pctSum.toFixed(1)}%) لا يساوي 100%.
                              </div>
                            )}
                            <div className="space-y-1.5 max-h-60 overflow-y-auto">
                              {activePaymentSummary.milestones.map((ms) => (
                                <div
                                  key={ms.id}
                                  className="grid grid-cols-2 sm:grid-cols-12 gap-1.5 sm:gap-1 items-center bg-slate-900/90 border border-slate-800 rounded-lg p-2 sm:p-1.5 text-[11px] sm:text-[10px]"
                                >
                                  <input
                                    type="text"
                                    value={ms.title}
                                    onChange={(e) =>
                                      handleUpdateMilestoneRow(ms.id, { title: e.target.value }, pb.grandTotalInclusive)
                                    }
                                    className="col-span-2 sm:col-span-4 px-2 py-1 min-h-[34px] sm:min-h-0 rounded bg-slate-950 border border-slate-700 text-white"
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    value={ms.percentage}
                                    onChange={(e) =>
                                      handleUpdateMilestoneRow(
                                        ms.id,
                                        { percentage: Math.max(0, Number(e.target.value) || 0) },
                                        pb.grandTotalInclusive
                                      )
                                    }
                                    className="col-span-1 sm:col-span-2 px-1.5 py-1 min-h-[34px] sm:min-h-0 rounded bg-slate-950 border border-slate-700 text-amber-300 font-mono text-center"
                                    title="النسبة %"
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    value={ms.amount}
                                    onChange={(e) =>
                                      handleUpdateMilestoneRow(
                                        ms.id,
                                        { amount: Math.max(0, Number(e.target.value) || 0) },
                                        pb.grandTotalInclusive
                                      )
                                    }
                                    className="col-span-1 sm:col-span-3 px-1.5 py-1 min-h-[34px] sm:min-h-0 rounded bg-slate-950 border border-slate-700 text-emerald-300 font-mono text-center"
                                    title="المبلغ"
                                  />
                                  <input
                                    type="date"
                                    value={ms.dueDate}
                                    onChange={(e) =>
                                      handleUpdateMilestoneRow(ms.id, { dueDate: e.target.value }, pb.grandTotalInclusive)
                                    }
                                    className="col-span-1 sm:col-span-2 px-1.5 py-1 min-h-[34px] sm:min-h-0 rounded bg-slate-950 border border-slate-700 text-slate-300 font-mono text-[10px] sm:text-[9px]"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveCustomMilestone(ms.id, pb.grandTotalInclusive)}
                                    className="col-span-1 min-h-[34px] sm:min-h-0 rounded bg-rose-500/10 sm:bg-transparent text-rose-400 hover:text-rose-300 flex items-center justify-center"
                                    title={`الحالة: ${
                                      ms.status === 'paid'
                                        ? 'مدفوعة'
                                        : ms.status === 'partial'
                                        ? 'جزئية'
                                        : ms.status === 'overdue'
                                        ? 'متأخرة'
                                        : 'مستحقة'
                                    }`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          </div>
                        );
                      })()}

                      {/* Recorded Payments History */}
                      {(state.paymentHistory || []).length > 0 && (
                        <div className="space-y-1 pt-1 border-t border-slate-800">
                          <span className="text-[10px] font-bold text-slate-400 block">
                            الدفعات المسجلة ({(state.paymentHistory || []).length}):
                          </span>
                          <div className="space-y-1 max-h-28 overflow-y-auto">
                            {(state.paymentHistory || []).map((pay) => (
                              <div
                                key={pay.id}
                                className="flex items-center justify-between gap-2 bg-slate-900/70 border border-slate-800 rounded-lg px-2 py-1 text-[10px]"
                              >
                                <div className="min-w-0 truncate">
                                  <span className="font-mono font-bold text-emerald-300">{formatMoney(pay.amount)}</span>
                                  <span className="text-slate-400 mx-1">· {pay.date}</span>
                                  {pay.reference && <span className="text-sky-300">({pay.reference})</span>}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteContractPayment(pay.id)}
                                  className="text-rose-400 hover:text-rose-300 shrink-0"
                                  title="حذف الدفعة"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* STEP 4: الشروط والمراجعة النهائية للعقد */}
              {editorStep === 4 && (() => {
                const pb = computePriceBreakdown();
                const appendCustomBullet = (snippet: string) => {
                  const current = (state.customTerms || '').trim();
                  if (current.includes(snippet)) return;
                  updateField('customTerms', current ? `${current}\n${snippet}` : snippet);
                };

                return (
                  <div className="space-y-3 text-xs">
                    <h3 className="text-sm font-black text-amber-400 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      الخطوة 4: البنود والمراجعة النهائية
                    </h3>

                    {/* Execution Days, Warranty, Client Needs & Bullet Custom Terms */}
                    <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-2.5">
                      <div className="text-[11px] font-bold text-sky-300">تفاصيل التنفيذ والكفالات والشروط الخاصة</div>
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-300 mb-1">
                            {state.contractType === 'supply' ? 'مدة التوريد (يوم عمل)' : 'مدة التنفيذ (يوم عمل)'}
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={state.executionDays || 10}
                            onChange={(e) => updateField('executionDays', Math.max(1, parseInt(e.target.value, 10) || 1))}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-white font-mono"
                          />
                        </div>
                        {state.contractType === 'turnkey' && (
                          <div>
                            <label className="block text-[10px] text-slate-300 mb-1">
                              رسوم الصيانة التقديرية بعد المدة
                            </label>
                            <input
                              type="number"
                              min={0}
                              value={state.annualMaintFee ?? 1800}
                              onChange={(e) => updateField('annualMaintFee', Math.max(0, parseFloat(e.target.value) || 0))}
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-white font-mono"
                            />
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-300 mb-1">نطاق الاحتياج والموقع</label>
                        <input
                          type="text"
                          value={state.clientNeedsSummary || ''}
                          onChange={(e) => updateField('clientNeedsSummary', e.target.value)}
                          placeholder="مثال: تشغيل منزل كامل مع مكيفات 3 فاز..."
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-300 mb-1">ملخص الضمان والكفالة</label>
                        <input
                          type="text"
                          value={state.warrantySummary || ''}
                          onChange={(e) => updateField('warrantySummary', e.target.value)}
                          placeholder="مثال: كفالة ألواح 25 سنة، عاكس 5 سنوات..."
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-white"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-[10px] text-slate-300">
                          بنود إضافية (كل سطر يظهر كنقطة مستقلة بالعقد)
                        </label>
                        <textarea
                          rows={3}
                          value={state.customTerms || ''}
                          onChange={(e) => updateField('customTerms', e.target.value)}
                          placeholder="اكتب كل شرط إضافي في سطر جديد ليظهر كنقطة منظمة..."
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-900 text-white text-[11px] leading-relaxed"
                        />
                        <div className="flex flex-wrap gap-1">
                          {[
                            'توفير العميل لعدّاد ثنائي الاتجاه وموافقات البلدية',
                            'عدم شمول الأعمال المدنية أو التكسير في السعر',
                            'توصيل المعدات إلى موقع المشروع داخل الخليل',
                          ].map((snippet) => (
                            <button
                              key={snippet}
                              type="button"
                              onClick={() => appendCustomBullet(snippet)}
                              className="px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-[10px]"
                            >
                              + {snippet.slice(0, 26)}...
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Client Summary */}
                    <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-amber-400">1. بيانات العميل والعقد</span>
                        <button
                          type="button"
                          onClick={() => setEditorStep(1)}
                          className="text-[10px] text-sky-400 hover:underline"
                        >
                          تعديل
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1 text-[11px]">
                        <div><span className="text-slate-400">العميل:</span> <strong className="text-white">{state.clientName || '—'}</strong></div>
                        <div><span className="text-slate-400">الهاتف:</span> <strong className="font-mono text-white">{state.clientPhone || '—'}</strong></div>
                        <div className="col-span-2"><span className="text-slate-400">الموقع:</span> <strong className="text-white">{state.clientAddress || '—'}</strong></div>
                        <div><span className="text-slate-400">رقم العقد:</span> <strong className="font-mono text-amber-300">{state.contractNumber}</strong></div>
                        <div><span className="text-slate-400">المهندس:</span> <strong className="text-white">{state.assignedEngineer || '—'}</strong></div>
                      </div>
                    </div>

                    {/* System Summary */}
                    <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-amber-400">2. ملخص النظام والمعدات</span>
                        <button
                          type="button"
                          onClick={() => setEditorStep(2)}
                          className="text-[10px] text-sky-400 hover:underline"
                        >
                          تعديل
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
                        <div className="bg-slate-900 rounded-lg p-1.5 border border-slate-800">
                          <span className="text-[10px] text-slate-400 block">الألواح</span>
                          <strong className="font-mono text-white tabular-nums">{systemCounts.panelCount} لوح</strong>
                        </div>
                        <div className="bg-slate-900 rounded-lg p-1.5 border border-slate-800">
                          <span className="text-[10px] text-slate-400 block">الانفيرتر</span>
                          <strong className="font-mono text-amber-300 tabular-nums">{metrics.inverterKw.toFixed(1)} kW</strong>
                        </div>
                        <div className="bg-slate-900 rounded-lg p-1.5 border border-slate-800">
                          <span className="text-[10px] text-slate-400 block">البطاريات</span>
                          <strong className="font-mono text-emerald-300 tabular-nums">{metrics.batteryKwh.toFixed(1)} kWh</strong>
                        </div>
                      </div>
                    </div>

                    {/* Financial Summary */}
                    <div className="bg-slate-950/80 border border-emerald-500/30 rounded-xl p-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-emerald-300">3. الملخص المالي والضريبي</span>
                        <button
                          type="button"
                          onClick={() => setEditorStep(3)}
                          className="text-[10px] text-sky-400 hover:underline"
                        >
                          تعديل
                        </button>
                      </div>
                      <div className="space-y-1 text-[11px]">
                        {effectiveShowProfitBox && (
                          <>
                            <div className="flex justify-between">
                              <span className="text-slate-400">المواد والحديد والإضافات:</span>
                              <strong className="font-mono text-white tabular-nums">
                                {formatMoney(
                                  smartPricing.materialsCost +
                                    smartPricing.steelMountingCost +
                                    smartPricing.breakersAccessoriesCost +
                                    smartPricing.additionalCosts
                                )}
                              </strong>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-400">صافي الربح المتوقع:</span>
                              <strong className="font-mono text-emerald-400 tabular-nums">
                                {formatMoney(smartPricing.netProfit)} ({smartPricing.profitMarginPercent}%)
                              </strong>
                            </div>
                          </>
                        )}
                        <div className="flex justify-between">
                          <span className="text-slate-400">قبل الضريبة + ضريبة {pb.vatRatePercent}%:</span>
                          <strong className="font-mono text-slate-200 tabular-nums">
                            {formatMoney(pb.netBeforeTax)} + {formatMoney(pb.vatAmount)}
                          </strong>
                        </div>
                        <div className="flex justify-between border-t border-slate-800 pt-1 text-xs">
                          <span className="font-black text-amber-300">الإجمالي الشامل للضريبة:</span>
                          <strong className="font-mono font-black text-amber-400 tabular-nums">
                            {formatMoney(pb.grandTotalInclusive)}
                          </strong>
                        </div>
                        <div className="flex justify-between text-[10px] text-slate-400">
                          <span>الدفعة الأولى: {formatMoney(state.downPayment)}</span>
                          <span>الأقساط: {state.installmentsCount}</span>
                        </div>
                      </div>
                    </div>

                    {/* Final Review Quick Actions */}
                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isExportingPdf}
                        onClick={handleExportContractPdf}
                        className="py-2 px-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center justify-center gap-1.5"
                      >
                        <FileDown className="w-4 h-4" />
                        <span>تصدير PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="py-2 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold flex items-center justify-center gap-1.5"
                      >
                        <Printer className="w-4 h-4" />
                        <span>طباعة</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          openContractWhatsAppShareModal({
                            id: activeContractId,
                            updatedAt: new Date().toISOString(),
                            state,
                          })
                        }
                        className="py-2 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-1.5"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>واتساب</span>
                      </button>
                      {(onConvertContractToPipeline || onRegisterProjectFromContract) && (
                        <button
                          type="button"
                          onClick={() => handleSyncContractToProjects(state)}
                          className="py-2 px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 font-bold flex items-center justify-center gap-1.5"
                        >
                          <FolderPlus className="w-4 h-4" />
                          <span>تحويل لمشروع</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Stepper Footer Navigation */}
              <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  disabled={editorStep === 1}
                  onClick={() => setEditorStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4) : s))}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 font-bold flex items-center gap-1"
                >
                  <ChevronRight className="w-4 h-4" />
                  السابق
                </button>
                {editorStep < 4 ? (
                  <button
                    type="button"
                    onClick={() => setEditorStep((s) => (s < 4 ? ((s + 1) as 1 | 2 | 3 | 4) : s))}
                    className="flex-1 py-2 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center justify-center gap-1"
                  >
                    التالي
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      persistContractRecord({
                        id: activeContractId,
                        updatedAt: new Date().toISOString(),
                        state,
                      });
                      showNotice(`تم اعتماد وحفظ العقد رقم ${state.contractNumber} بنجاح.`);
                    }}
                    className="flex-1 py-2 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    اعتماد وحفظ العقد
                  </button>
                )}
              </div>
            </aside>

            {/* Right A4 Preview Container */}
            <main
              className={`print-only-container flex-col items-center gap-4 overflow-x-auto pb-8 print:!flex ${
                editorMobilePane === 'form' ? 'hidden xl:flex' : 'flex'
              }`}
            >
              <div
                ref={contractPrintRef}
                className="contract-preview-stage flex flex-col items-center gap-6"
                style={{ zoom: previewZoom }}
              >
                {Array.from({ length: state.copies }, (_, idx) => idx + 1).map((copyIndex) => {
                  const isClientCopy = copyIndex === state.copies;
                  return (
                    <div
                      key={copyIndex}
                      className={`${
                        isClientCopy ? 'contract-copy-client' : 'contract-copy-company'
                      } flex flex-col items-center gap-6 print:block`}
                    >
                      {state.copies === 2 && (
                        <div className="no-print bg-[#06294e] text-white px-4 py-1.5 rounded-full text-xs font-bold shadow">
                          {copyIndex === 1
                            ? '📄 النسخة الأولى (1/2) — خاصة بالروافد لحلول الطاقة البديلة'
                            : '📄 النسخة الثانية (2/2) — خاصة بالعميل / المشتري'}
                        </div>
                      )}
                      {renderCopyPages(copyIndex, state.copies)}
                    </div>
                  );
                })}
              </div>
            </main>
          </div>
        </>
      )}

      {/* Interactive Goods Catalog Modal (Theme-Safe Contrast) */}
      {isModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
          <div className="bg-slate-900 border border-slate-700 text-white rounded-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="bg-slate-950 border-b border-slate-800 px-4 sm:px-5 py-3.5 flex justify-between items-center">
              <h3 className="font-extrabold text-sm sm:text-base text-white flex items-center gap-2">
                <PackagePlus className="w-5 h-5 text-amber-400" />
                كتالوج البضائع والمعدات وربطها بالعقد
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-4">
              {/* Add New Equipment Form */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4">
                <h4 className="font-extrabold text-sm text-amber-400 mb-3 flex items-center gap-1.5">
                  <Plus className="w-4 h-4" />
                  إضافة بضاعة / معدة جديدة وربطها بمورد
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                  <div>
                    <label className="block font-bold text-slate-300 mb-1">التصنيف</label>
                    <select
                      value={newEqCategory}
                      onChange={(e) => setNewEqCategory(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-700 bg-slate-950 text-white"
                    >
                      {EQUIPMENT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block font-bold text-slate-300 mb-1">اسم البضاعة والمواصفات الفنية</label>
                    <input
                      type="text"
                      value={newEqName}
                      onChange={(e) => setNewEqName(e.target.value)}
                      placeholder="مثال: توربين رياح 5kW أو قاطع DC 1000V أو بطارية ليثيوم"
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-700 bg-slate-950 text-white placeholder:text-slate-500"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-300 mb-1">الكفالة</label>
                    <input
                      type="text"
                      value={newEqWarranty}
                      onChange={(e) => setNewEqWarranty(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-700 bg-slate-950 text-white"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-300 mb-1">نوع القدرة المؤثرة</label>
                    <select
                      value={newEqPowerType}
                      onChange={(e) => handlePowerTypeChange(e.target.value as PowerType)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-700 bg-slate-950 text-white"
                    >
                      <option value="none">بدون قدرة إنتاجية</option>
                      <option value="solar_w">لوح شمسي (واط W)</option>
                      <option value="inverter_kw">عاكس (كيلوواط kW)</option>
                      <option value="wind_kw">توربين رياح (كيلوواط kW)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-300 mb-1">قيمة القدرة الرقمية</label>
                    <input
                      type="number"
                      min={0}
                      disabled={newEqPowerType === 'none'}
                      value={newEqPower}
                      onChange={(e) => setNewEqPower(parseFloat(e.target.value) || 0)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-700 bg-slate-950 text-white font-mono disabled:opacity-50"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-300 mb-1">المورد</label>
                    <select
                      value={newEqSupplierVal}
                      onChange={(e) => setNewEqSupplierVal(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-700 bg-slate-950 text-white"
                    >
                      {suppliersDirectory.map((s) => {
                        const termText =
                          s.term === 'cash'
                            ? 'نقدي فقط'
                            : s.term === 'cheque'
                            ? `شيكات ${s.days} يوم`
                            : `آجل ${s.days} يوم`;
                        return (
                          <option key={s.id} value={s.id}>
                            {s.name} ({termText})
                          </option>
                        );
                      })}
                      <option value="__NEW__">+ إضافة مورد جديد مباشرة...</option>
                    </select>
                  </div>

                  {canViewFinancials && (
                    <div>
                      <label className="block font-bold text-slate-300 mb-1">سعر التكلفة</label>
                      <input
                        type="number"
                        min={0}
                        value={newEqCost}
                        onChange={(e) => setNewEqCost(parseFloat(e.target.value) || 0)}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-700 bg-slate-950 text-white font-mono"
                      />
                    </div>
                  )}

                  {newEqSupplierVal === '__NEW__' && (
                    <div className="md:col-span-4 bg-slate-900 p-3 rounded-xl border border-slate-700 grid grid-cols-1 md:grid-cols-4 gap-3">
                      <div>
                        <label className="block font-bold text-slate-300 mb-1">اسم الشركة الموردة *</label>
                        <input
                          type="text"
                          value={inlineSupCompany}
                          onChange={(e) => setInlineSupCompany(e.target.value)}
                          placeholder="مثال: شركة النور للطاقة"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-300 mb-1">اسم المورد / المسؤول</label>
                        <input
                          type="text"
                          value={inlineSupPerson}
                          onChange={(e) => setInlineSupPerson(e.target.value)}
                          placeholder="مثال: أ. سامر الجعبري"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-slate-300 mb-1">طريقة دفع هذه البضاعة</label>
                        <select
                          value={inlineSupTerm}
                          onChange={(e) => setInlineSupTerm(e.target.value as PaymentTermType)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-white"
                        >
                          <option value="cheque">يقبل شيكات (دفع آجل)</option>
                          <option value="cash">نقدي فقط (Cash Only)</option>
                          <option value="credit">ذمم / آجل</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-slate-300 mb-1">مدة الأجل (أيام)</label>
                        <input
                          type="number"
                          min={0}
                          disabled={inlineSupTerm === 'cash'}
                          value={inlineSupTerm === 'cash' ? 0 : inlineSupDays}
                          onChange={(e) => setInlineSupDays(parseInt(e.target.value, 10) || 0)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-950 text-white font-mono disabled:opacity-50"
                        />
                      </div>
                    </div>
                  )}

                  <div className="md:col-span-4 flex justify-end">
                    <button
                      type="button"
                      onClick={handleAddNewEquipment}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black transition"
                    >
                      حفظ البضاعة وإضافتها للعقد
                    </button>
                  </div>
                </div>
              </div>

              {/* Search + Filter + Sync Warehouse */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                  <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={catalogSearch}
                      onChange={(e) => setCatalogSearch(e.target.value)}
                      placeholder="بحث في الكتالوج أو المورد..."
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl pr-8 pl-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <select
                    value={catalogFilter}
                    onChange={(e) => setCatalogFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-slate-700 bg-slate-950 text-white"
                  >
                    <option value="ALL">جميع الفئات ({catalog.length})</option>
                    {EQUIPMENT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleSyncWarehouseToCatalog}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold flex items-center gap-1.5 transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  مزامنة أصناف المستودع ({products.length})
                </button>
              </div>

              {/* Catalog Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredCatalog.map((eq) => {
                  const isSel = state.selectedItems.some((i) => i.eqId === eq.id);
                  const linkedProd = findLinkedProduct(eq);
                  return (
                    <div
                      key={eq.id}
                      className={`border rounded-xl p-3 flex flex-col justify-between gap-2 transition ${
                        isSel
                          ? 'border-amber-500 bg-amber-500/10'
                          : 'border-slate-800 bg-slate-950/70'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-800 text-amber-300">
                            {eq.category}
                          </span>
                          <div className="flex items-center gap-1">
                            {linkedProd && (
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  linkedProd.stockQty <= linkedProd.minLimit
                                    ? 'bg-red-500/20 text-red-300'
                                    : 'bg-emerald-500/15 text-emerald-300'
                                }`}
                              >
                                المستودع: {linkedProd.stockQty} {linkedProd.unit}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteCatalogItem(eq.id)}
                              className="p-1 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition"
                              title="حذف من الكتالوج"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="font-extrabold text-xs text-white mt-1.5">{eq.name}</div>
                        <div className="text-[11px] text-slate-400 mt-1">الكفالة: {eq.warranty}</div>
                        <div className="mt-2 space-y-1">
                          <div className="text-[11px] font-bold text-slate-300">
                            {canViewFinancials ? 'الموردون والتكلفة:' : 'الموردون:'}
                          </div>
                          {eq.suppliers.map((s) => (
                            <div
                              key={s.supplierId}
                              className="border border-slate-800 rounded-lg p-1.5 bg-slate-900 text-[11px] flex justify-between items-center gap-1.5"
                            >
                              <div>
                                <div className="font-bold text-slate-200">{s.name}</div>
                                {getTermBadge(s.term, s.days)}
                              </div>
                              {canViewFinancials && (
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    value={s.cost}
                                    onChange={(e) =>
                                      handleUpdateEquipmentSupplierCost(
                                        eq.id,
                                        s.supplierId,
                                        parseFloat(e.target.value) || 0
                                      )
                                    }
                                    className="w-16 px-1.5 py-0.5 rounded border border-slate-700 bg-slate-950 text-white text-center font-mono"
                                  />
                                  <span className="font-bold text-amber-400">{CONTRACT_CURRENCY_META[state.currency].symbol}</span>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleSelectEquipment(eq.id)}
                        className={`w-full py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1 ${
                          isSel
                            ? 'bg-red-500/15 text-red-300 border border-red-500/30 hover:bg-red-500/25'
                            : 'bg-amber-500 text-slate-950 font-black hover:bg-amber-400'
                        }`}
                      >
                        {isSel ? (
                          <>
                            <Trash2 className="w-3.5 h-3.5" /> مضاف للعقد (إزالة)
                          </>
                        ) : (
                          '+ إضافة للعقد'
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-950 border-t border-slate-800 flex justify-between items-center text-xs">
              <span className="text-slate-400">يتم تحديث الملحق رقم (1) وحسابات الموردين والربحية فوراً.</span>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black"
              >
                اعتماد وإغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp Contract Renewal Reminder Composer Modal */}
      {reminderDraft && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="إرسال تذكير تجديد العقد عبر WhatsApp"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400">
                  <MessageCircle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">تذكير العميل قبل تجديد العقد عبر WhatsApp</h3>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    {reminderDraft.contractNumber} · {reminderDraft.clientName} · {reminderDraft.contractTypeLabel}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReminderDraft(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    رقم هاتف العميل (WhatsApp)
                  </label>
                  <input
                    type="text"
                    value={reminderDraft.phone}
                    onChange={(e) => setReminderDraft({ ...reminderDraft, phone: e.target.value })}
                    placeholder="مثال: 0599123456"
                    className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-950 text-white font-mono focus:outline-none focus:border-emerald-500"
                  />
                  <div className="text-[10px] text-slate-400 mt-1 font-mono tabular-nums">
                    {normalizeWhatsAppPhone(reminderDraft.phone)
                      ? `الرقم الدولي: +${normalizeWhatsAppPhone(reminderDraft.phone)}`
                      : 'أدخل رقم الهاتف لإرسال الرسالة مباشرة للعميل'}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">موعد انتهاء / تجديد العقد</label>
                  <div className="px-3 py-2 rounded-xl border border-slate-800 bg-slate-950/70 text-slate-200 flex items-center justify-between gap-2 tabular-nums">
                    <span className="font-mono font-bold">{reminderDraft.expiryDate}</span>
                    {reminderDraft.daysLeft !== null && (
                      <span
                        className={`font-bold ${
                          reminderDraft.daysLeft < 0
                            ? 'text-rose-300'
                            : reminderDraft.daysLeft <= 7
                            ? 'text-amber-300'
                            : 'text-emerald-300'
                        }`}
                      >
                        {formatExpiryCountdown(reminderDraft.daysLeft)}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-[11px] font-bold text-slate-300">نموذج رسالة التذكير</label>
                  <div className="flex flex-wrap items-center gap-1">
                    {[
                      { id: 'friendly' as const, label: 'تذكير ودي' },
                      { id: 'urgent' as const, label: 'تنبيه عاجل' },
                      { id: 'maintenance' as const, label: 'تجديد + فحص صيانة' },
                    ].map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => handleApplyReminderTemplate(tpl.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                          reminderDraft.templateKey === tpl.id
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                        }`}
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  rows={5}
                  value={reminderDraft.message}
                  onChange={(e) => setReminderDraft({ ...reminderDraft, message: e.target.value })}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-700 bg-slate-950 text-white leading-relaxed focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (navigator.clipboard) {
                      void navigator.clipboard.writeText(reminderDraft.message);
                    }
                    setReminderCopied(true);
                    setTimeout(() => setReminderCopied(false), 2500);
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold flex items-center gap-1.5 transition"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {reminderCopied ? 'تم النسخ' : 'نسخ النص'}
                </button>
                <button
                  type="button"
                  onClick={() => setReminderDraft(null)}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold transition"
                >
                  إلغاء
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const targetSc =
                      savedContracts.find((c) => c.id === reminderDraft.contractId) || {
                        id: activeContractId,
                        updatedAt: new Date().toISOString(),
                        state,
                      };
                    const introMsg = reminderDraft.message;
                    setReminderDraft(null);
                    openContractWhatsAppShareModal(targetSc, { introNote: introMsg, mode: 'image' });
                  }}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center gap-1.5 transition"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  إرفاق العقد PDF + صورة الجدول
                </button>
                <a
                  href={buildWhatsAppUrl(reminderDraft.phone, reminderDraft.message)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    if (reminderDraft.phone.trim()) {
                      handleSyncReminderPhoneToContract(reminderDraft.contractId, reminderDraft.phone);
                    }
                    recordWhatsAppReminderSent(reminderDraft.contractId, reminderDraft.phone);
                    showNotice(
                      `تم تجهيز رسالة التذكير لعقد (${reminderDraft.contractNumber}) وفتح WhatsApp للعميل ${reminderDraft.clientName}.`
                    );
                  }}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black flex items-center gap-2 shadow-lg shadow-emerald-600/20 transition"
                >
                  <MessageCircle className="w-4 h-4" />
                  إرسال التذكير عبر WhatsApp
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Scheduled Automatic WhatsApp Reminders Modal */}
      {isScheduleModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="جدولة إرسال رسائل WhatsApp التذكيرية تلقائياً"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
            <div className="px-5 py-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">
                    جدولة إرسال رسائل WhatsApp التذكيرية للعقود القريبة من الانتهاء
                  </h3>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    إجمالي المجدولة: {scheduledWhatsAppQueue.length} · المستحقة للإرسال الآن: {dueWhatsAppRemindersCount}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsScheduleModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* Schedule Rules Bar */}
              <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
                <div className="flex flex-col justify-between gap-1.5">
                  <span className="text-[11px] font-bold text-slate-300">حالة الجدولة التلقائية</span>
                  <button
                    type="button"
                    onClick={() =>
                      setWaScheduleConfig((prev) => ({ ...prev, enabled: !prev.enabled }))
                    }
                    className={`px-3 py-2 rounded-xl font-black text-xs border transition ${
                      waScheduleConfig.enabled
                        ? 'bg-emerald-600/25 text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                  >
                    {waScheduleConfig.enabled ? 'مفعّلة تلقائياً' : 'متوقفة مؤقتاً'}
                  </button>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    تفعيل قبل الانتهاء بـ
                  </label>
                  <select
                    value={waScheduleConfig.triggerDaysBefore}
                    onChange={(e) =>
                      setWaScheduleConfig((prev) => ({
                        ...prev,
                        triggerDaysBefore: Number(e.target.value) || 30,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-900 text-white font-bold tabular-nums focus:outline-none focus:border-emerald-500"
                  >
                    <option value={30}>أقل من 30 يوماً</option>
                    <option value={15}>أقل من 15 يوماً</option>
                    <option value={7}>أقل من 7 أيام</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    ساعة الإرسال اليومية
                  </label>
                  <input
                    type="time"
                    value={waScheduleConfig.sendTime}
                    onChange={(e) =>
                      setWaScheduleConfig((prev) => ({
                        ...prev,
                        sendTime: e.target.value || '09:00',
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-900 text-white font-mono tabular-nums focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    تكرار التذكير التلقائي
                  </label>
                  <select
                    value={waScheduleConfig.repeatEveryDays}
                    onChange={(e) =>
                      setWaScheduleConfig((prev) => ({
                        ...prev,
                        repeatEveryDays: Number(e.target.value) || 7,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-900 text-white font-bold tabular-nums focus:outline-none focus:border-emerald-500"
                  >
                    <option value={3}>كل 3 أيام</option>
                    <option value={7}>كل 7 أيام</option>
                    <option value={14}>كل 14 يوماً</option>
                    <option value={30}>مرة واحدة كل 30 يوماً</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    قالب الرسالة الافتراضي
                  </label>
                  <select
                    value={waScheduleConfig.templateKey}
                    onChange={(e) =>
                      setWaScheduleConfig((prev) => ({
                        ...prev,
                        templateKey: e.target.value as 'friendly' | 'urgent' | 'maintenance',
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-700 bg-slate-900 text-white font-bold focus:outline-none focus:border-emerald-500"
                  >
                    <option value="friendly">تذكير ودي بالتجديد</option>
                    <option value="urgent">تنبيه عاجل بالانتهاء</option>
                    <option value="maintenance">تجديد + فحص صيانة</option>
                  </select>
                </div>
              </div>

              {/* Scheduled Queue List */}
              {scheduledWhatsAppQueue.length === 0 ? (
                <div className="py-10 text-center border border-slate-800 rounded-xl bg-slate-950/50 text-slate-400">
                  لا توجد عقود نشطة متبقي على انتهائها أقل من {waScheduleConfig.triggerDaysBefore} يوماً حالياً.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-800 rounded-xl">
                  <table className="w-full text-right text-xs">
                    <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                      <tr>
                        <th className="p-3">العقد والعميل</th>
                        <th className="p-3">المدة المتبقية</th>
                        <th className="p-3">رقم WhatsApp</th>
                        <th className="p-3">حالة الجدولة</th>
                        <th className="p-3 text-center">إجراء الإرسال</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800 text-slate-200">
                      {scheduledWhatsAppQueue.map((item) => {
                        const statusLabel =
                          item.status === 'due_now'
                            ? `مستحق اليوم (${waScheduleConfig.sendTime})`
                            : item.status === 'sent'
                            ? `أُرسل (${item.log?.sentCount || 1}×)`
                            : item.status === 'missing_phone'
                            ? 'رقم الهاتف مفقود'
                            : `مجدول الساعة ${waScheduleConfig.sendTime}`;
                        const statusCls =
                          item.status === 'due_now'
                            ? 'text-emerald-300'
                            : item.status === 'sent'
                            ? 'text-sky-300'
                            : item.status === 'missing_phone'
                            ? 'text-rose-300'
                            : 'text-amber-300';

                        return (
                          <tr key={`sched-${item.contract.id}`} className="hover:bg-slate-800/40 transition">
                            <td className="p-3">
                              <div className="font-mono font-bold text-amber-400 tabular-nums">
                                {item.contract.state.contractNumber}
                              </div>
                              <div className="font-bold text-white">{item.contract.state.clientName}</div>
                            </td>
                            <td className="p-3 tabular-nums">
                              <div
                                className={`font-bold ${
                                  item.daysLeft < 0 ? 'text-rose-300' : 'text-amber-300'
                                }`}
                              >
                                {formatExpiryCountdown(item.daysLeft)}
                              </div>
                              <div className="text-[11px] text-slate-400 font-mono">{item.expiryDate}</div>
                            </td>
                            <td className="p-3 font-mono text-slate-300 tabular-nums">
                              {item.hasValidPhone ? item.phone : '—'}
                            </td>
                            <td className="p-3">
                              <div className={`font-bold tabular-nums ${statusCls}`}>{statusLabel}</div>
                              {item.log && (
                                <div className="text-[10px] text-slate-400 tabular-nums">
                                  آخر إرسال: {new Date(item.log.lastSentAt).toLocaleDateString('ar-EG')}
                                </div>
                              )}
                            </td>
                            <td className="p-3">
                              <div className="flex items-center justify-center gap-1.5">
                                {item.hasValidPhone && (
                                  <a
                                    href={item.waUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={() => {
                                      recordWhatsAppReminderSent(item.contract.id, item.phone);
                                      showNotice(
                                        `تم إرسال التذكير المجدول لعقد (${item.contract.state.contractNumber}) عبر WhatsApp.`
                                      );
                                    }}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1 transition"
                                  >
                                    <MessageCircle className="w-3.5 h-3.5" />
                                    إرسال
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsScheduleModalOpen(false);
                                    openWhatsAppReminderModal(item.contract);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold transition"
                                >
                                  تخصيص
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="px-5 py-3 bg-slate-950 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-slate-400">
                تظهر أيقونة WhatsApp تلقائياً بجانب أي عقد تقل مدته المتبقية عن 30 يوماً مع تتبع حالة الإرسال المجدول.
              </span>
              <button
                type="button"
                onClick={() => setIsScheduleModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black"
              >
                حفظ وإغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* WhatsApp Contract PDF + Table/Image Share Modal */}
      {waShareDraft && (
        <ContractWhatsAppShareModal
          isOpen={Boolean(waShareDraft)}
          onClose={() => setWaShareDraft(null)}
          contractId={waShareDraft.contractId}
          contractState={
            waShareDraft.contractId === activeContractId ? state : waShareDraft.contractState
          }
          metrics={
            waShareDraft.contractId === activeContractId
              ? metrics
              : extractPanelAndSystemCounts(waShareDraft.contractState.selectedItems || [], catalog)
          }
          catalog={catalog}
          initialPhone={waShareDraft.phone}
          companyNameAr={settings.companyNameAr}
          companyPhone={(settings.managers[0] || COMPANY_INFO.managers[0])?.phone}
          companyAddress={settings.locationAr}
          customLogoUrl={settings.logoDataUrl}
          contractA4ContainerRef={contractPrintRef}
          initialMode={waShareDraft.mode || 'image'}
          initialIntroNote={waShareDraft.introNote}
          contractAttachments={contractAttachments}
          projects={projects}
          products={products}
          onAddContractAttachment={onAddContractAttachment}
          onDeleteContractAttachment={onDeleteContractAttachment}
          onSyncPhoneToContract={handleSyncReminderPhoneToContract}
          onRecordSent={recordWhatsAppReminderSent}
          onNotify={showNotice}
        />
      )}

      {/* Safe Delete Confirmation Modal */}
      {pendingDeleteContract && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/15 text-rose-400 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-white">هل أنت متأكد من حذف العقد؟</h3>
                <p className="text-xs text-slate-300">
                  {pendingDeleteContract.state.contractNumber} —{' '}
                  <strong className="text-amber-400">{pendingDeleteContract.state.clientName}</strong>
                </p>
                <p className="text-xs text-rose-300 font-medium">لن يمكن التراجع عن العملية.</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setPendingDeleteContract(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = pendingDeleteContract.id;
                  setPendingDeleteContract(null);
                  handleDeleteSavedContract(targetId);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black"
              >
                حذف العقد
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Off-screen Professionally Designed Contract Details PDF Sheet */}
      <div
        ref={summaryPdfRef}
        aria-hidden="true"
        className="fixed -left-[9999px] top-0 pointer-events-none opacity-0"
      >
        {(() => {
          const m0 = settings.managers[0] || COMPANY_INFO.managers[0];
          const m1 = settings.managers[1] || COMPANY_INFO.managers[1];
          const batWarranty = computeBatteryWarrantyInfo(state, catalog);
          const remainingVal = Math.max(
            0,
            (Number(state.contractTotal) || 0) - (Number(state.downPayment) || 0)
          );
          const instVal =
            state.installmentsCount > 0 ? remainingVal / state.installmentsCount : 0;
          const totalGenerationKw = Number((metrics.solarKwp + metrics.windKw).toFixed(2));
          const contractKindLabel =
            state.contractType === 'turnkey'
              ? 'عقد توريد وتركيب وتشغيل'
              : state.contractType === 'supply'
              ? 'عقد بيع وتوريد معدات'
              : 'عقد صيانة سنوي';
          const expiryStr = getContractExpiryDate(state);

          return (
            <div
              dir="rtl"
              className="contract-summary-a4-page w-[794px] min-h-[1122px] bg-white text-slate-900 p-8 flex flex-col justify-between"
              style={{ fontFamily: 'Cairo, sans-serif' }}
            >
              <div className="space-y-5">
                {/* Executive Brand Header with Company Logo */}
                <div className="bg-[#06294e] text-white rounded-2xl px-6 py-5 border-b-4 border-[#f37021] flex items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="bg-white rounded-xl p-1.5 shadow shrink-0">
                      <RawafidLogo
                        variant="full"
                        width={112}
                        height={74}
                        customSrc={effectiveLogoUrl || undefined}
                      />
                    </div>
                    <div className="space-y-1">
                      <h2 className="text-xl font-black tracking-tight leading-snug">
                        {settings.companyNameAr}
                      </h2>
                      <div className="text-xs font-bold text-amber-300">{settings.taglineAr}</div>
                      <div className="text-[11px] text-slate-200">
                        {settings.locationAr} · {settings.agentsAr}
                      </div>
                    </div>
                  </div>
                  <div className="text-left shrink-0 space-y-1">
                    <div className="inline-block px-3 py-1 rounded-lg bg-[#f37021] text-white text-xs font-black">
                      {contractKindLabel}
                    </div>
                    <div className="text-lg font-black font-mono tabular-nums">
                      {state.contractNumber}
                    </div>
                    <div className="text-[11px] text-slate-200 font-mono tabular-nums">
                      تاريخ التحرير: {state.contractDate}
                    </div>
                    {expiryStr && (
                      <div className="text-[11px] text-amber-200 font-mono tabular-nums">
                        الانتهاء: {expiryStr}
                      </div>
                    )}
                  </div>
                </div>

                {/* Document Title */}
                <div className="flex items-center justify-between border-b-2 border-[#06294e] pb-2">
                  <h3 className="text-base font-black text-[#06294e]">
                    بطاقة تفاصيل العقد والمواصفات الفنية المعتمدة للنظام
                  </h3>
                  <span className="text-xs font-bold text-slate-500">
                    {state.signingLocation || settings.locationAr}
                  </span>
                </div>

                {/* Section 1: Client Details */}
                <table className="w-full border-collapse text-xs">
                  <tbody>
                    <tr>
                      <td className="border border-slate-300 bg-slate-100 font-bold text-[#06294e] px-3 py-2 w-32">
                        اسم العميل / الجهة
                      </td>
                      <td className="border border-slate-300 px-3 py-2 font-black text-slate-900">
                        {state.clientName || '—'}
                      </td>
                      <td className="border border-slate-300 bg-slate-100 font-bold text-[#06294e] px-3 py-2 w-32">
                        رقم الهاتف
                      </td>
                      <td className="border border-slate-300 px-3 py-2 font-mono font-bold tabular-nums">
                        {state.clientPhone || '—'}
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 bg-slate-100 font-bold text-[#06294e] px-3 py-2">
                        العنوان وموقع التركيب
                      </td>
                      <td className="border border-slate-300 px-3 py-2">
                        {state.clientAddress || '—'}
                      </td>
                      <td className="border border-slate-300 bg-slate-100 font-bold text-[#06294e] px-3 py-2">
                        رقم الهوية / التسجيل
                      </td>
                      <td className="border border-slate-300 px-3 py-2 font-mono tabular-nums">
                        {state.clientId || '—'}
                      </td>
                    </tr>
                  </tbody>
                </table>

                {/* Section 2: System Technical Highlights (Capacity, Storage, Type, Panel Count) */}
                <div className="space-y-2.5">
                  <div className="text-sm font-black text-[#06294e]">
                    تفاصيل النظام الهندسية (القدرة، السعة، النوع، وعدد الألواح)
                  </div>
                  <div className="grid grid-cols-4 gap-3">
                    <div className="rounded-xl border-2 border-[#06294e] bg-slate-50 p-3 text-center">
                      <div className="text-[11px] font-bold text-slate-600">قدرة النظام الكلية</div>
                      <div className="text-lg font-black text-[#06294e] font-mono tabular-nums mt-1">
                        {metrics.inverterKw > 0
                          ? `${metrics.inverterKw.toFixed(1)} kW`
                          : `${totalGenerationKw} kWp`}
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        ألواح {metrics.solarKwp.toFixed(2)} kWp
                        {metrics.windKw > 0 ? ` · رياح ${metrics.windKw.toFixed(1)} kW` : ''}
                      </div>
                    </div>

                    <div className="rounded-xl border-2 border-emerald-600 bg-emerald-50/70 p-3 text-center">
                      <div className="text-[11px] font-bold text-emerald-900">سعة البطاريات (التخزين)</div>
                      <div className="text-lg font-black text-emerald-700 font-mono tabular-nums mt-1">
                        {metrics.batteryKwh.toFixed(1)} kWh
                      </div>
                      <div className="text-[10px] text-emerald-800 mt-0.5">
                        {systemCounts.batteryCount > 0
                          ? `${systemCounts.batteryCount} وحدة تخزين`
                          : 'بدون بطاريات تخزين'}
                      </div>
                    </div>

                    <div className="rounded-xl border-2 border-[#f37021] bg-orange-50/70 p-3 text-center">
                      <div className="text-[11px] font-bold text-orange-950">عدد الألواح الشمسية</div>
                      <div className="text-lg font-black text-[#f37021] font-mono tabular-nums mt-1">
                        {systemCounts.panelCount} لوح
                      </div>
                      <div className="text-[10px] text-orange-900 mt-0.5">
                        إجمالي قدرة الألواح {metrics.solarKwp.toFixed(2)} kWp
                      </div>
                    </div>

                    <div className="rounded-xl border-2 border-sky-700 bg-sky-50/70 p-3 text-center">
                      <div className="text-[11px] font-bold text-sky-950">نوع واعتماد النظام</div>
                      <div className="text-sm font-black text-sky-900 mt-1.5 leading-snug">
                        {activeContractPowerBadge.shortText}
                      </div>
                      <div className="text-[10px] text-sky-800 mt-0.5">
                        {activeContractPowerBadge.badgeText}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg bg-slate-100 border border-slate-300 px-3.5 py-2 text-[11px] text-slate-700 flex items-center justify-between gap-3">
                    <span>
                      <strong className="text-[#06294e]">توضيح فني:</strong> قدرة النظام (kW) تمثل أقصى استطاعة تشغيلية لحظية، بينما سعة البطاريات (kWh) تمثل كمية الطاقة المخزنة.
                    </span>
                    {batWarranty && (
                      <span className="font-mono font-bold text-emerald-800 shrink-0">
                        ضمان البطاريات حتى: {state.batteryWarrantyEndDate || batWarranty.warrantyEndDate}
                      </span>
                    )}
                  </div>
                </div>

                {/* Section 3: Selected Equipment Table */}
                <div className="space-y-2">
                  <div className="text-sm font-black text-[#06294e]">
                    جدول المعدات والمكونات المشمولة بالعقد
                  </div>
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#06294e] text-white">
                        <th className="border border-[#06294e] px-2.5 py-2 text-center w-10">#</th>
                        <th className="border border-[#06294e] px-3 py-2 text-right">الصنف / المعدة</th>
                        <th className="border border-[#06294e] px-3 py-2 text-right w-32">التصنيف</th>
                        <th className="border border-[#06294e] px-2.5 py-2 text-center w-20">الكمية</th>
                        <th className="border border-[#06294e] px-3 py-2 text-center w-28">الكفالة</th>
                      </tr>
                    </thead>
                    <tbody>
                      {state.selectedItems.slice(0, 12).map((item, idx) => {
                        const eq = catalog.find((c) => c.id === item.eqId);
                        return (
                          <tr key={`${item.eqId}-${idx}`} className={idx % 2 === 1 ? 'bg-slate-50' : ''}>
                            <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono">
                              {idx + 1}
                            </td>
                            <td className="border border-slate-300 px-3 py-1.5 font-bold text-slate-900">
                              {eq?.name || item.eqId}
                            </td>
                            <td className="border border-slate-300 px-3 py-1.5 text-slate-700">
                              {eq?.category || '—'}
                            </td>
                            <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono font-black">
                              {item.qty}
                            </td>
                            <td className="border border-slate-300 px-3 py-1.5 text-center text-slate-700">
                              {eq?.warranty || 'حسب شروط العقد'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Section 4: Financial Summary */}
                <div className="space-y-2">
                  <div className="text-sm font-black text-[#06294e]">الملخص المالي للعقد</div>
                  <table className="w-full border-collapse text-xs text-center">
                    <thead>
                      <tr className="bg-amber-50 text-[#06294e]">
                        <th className="border border-slate-300 px-3 py-2">قيمة العقد الإجمالية</th>
                        <th className="border border-slate-300 px-3 py-2">الدفعة الأولى</th>
                        <th className="border border-slate-300 px-3 py-2">المبلغ المتبقي</th>
                        <th className="border border-slate-300 px-3 py-2">جدولة الأقساط</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="font-black font-mono tabular-nums">
                        <td className="border border-slate-300 px-3 py-2.5 text-sm text-[#06294e]">
                          {formatMoney(state.contractTotal)}
                        </td>
                        <td className="border border-slate-300 px-3 py-2.5 text-emerald-700">
                          {formatMoney(state.downPayment)}
                        </td>
                        <td className="border border-slate-300 px-3 py-2.5 text-slate-900">
                          {formatMoney(remainingVal)}
                        </td>
                        <td className="border border-slate-300 px-3 py-2.5 text-slate-800">
                          {state.installmentsCount > 0
                            ? `${state.installmentsCount} × ${formatMoney(instVal)}`
                            : 'دفعة واحدة'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Official Footer */}
              <div className="pt-4 border-t-2 border-[#06294e] flex items-center justify-between text-[11px] text-slate-600 font-bold">
                <div>
                  {settings.companyNameAr} — {settings.locationAr} | {m0.name} ({m0.phone})
                  {m1 ? ` · ${m1.name} (${m1.phone})` : ''}
                </div>
                <div className="text-[#06294e]">مستند تفاصيل العقد الرسمي (PDF)</div>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
