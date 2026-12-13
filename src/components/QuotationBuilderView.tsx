import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AuditLogRecord,
  Client,
  CustomerPricingTier,
  CustomerRoiAssumptions,
  EnergySettings,
  PricingComplianceEvaluation,
  PricingMethod,
  PricingRuleOverride,
  PricingRuleSource,
  Product,
  ProductVariant,
  QuotationApprovalStatus,
  QuotationComparisonOffer,
  QuotationContractDraft,
  QuotationExtraCharges,
  QuotationItem,
  QuotationPricingBreakdown,
  QuotationPricingMode,
  QuotationProductGroup,
  QuotationSystemSpec,
  QuotationTemplateBundle,
  QuotationTemplateType,
  SavedContract,
  SavedQuotation,
  SmartSystemArchitecture,
  SolarSystemPackage,
} from '../types';
import {
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  BatteryCharging,
  BookmarkPlus,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Coins,
  Copy,
  Cpu,
  Edit3,
  ExternalLink,
  Eye,
  FileDown,
  FilePlus2,
  FileSignature,
  FileText,
  GitBranch,
  GitCompare,
  Globe,
  Kanban,
  Layers,
  LayoutGrid,
  Lock,
  Mail,
  MapPin,
  MoreVertical,
  Package,
  PanelLeft,
  Percent,
  Phone,
  Plus,
  PlusCircle,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  ShieldAlert,
  SlidersHorizontal,
  Star,
  Sun,
  Trash2,
  TrendingUp,
  User,
  UserPlus,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import { exportA4PagesToPdf } from '../utils/pdfExport';
import {
  appendQuotationLog,
  BMS_SELL_PRICE_ILS,
  buildAutoProjectTitle,
  buildContractDraftFromQuotation,
  buildEquipmentItemsFromSpec,
  buildQuotationVersionSnapshot,
  CABINET_SELL_PRICE_ILS,
  calculateMaterialCost,
  calculateProjectCost,
  calculateProfit,
  calculateProfitMargin,
  canConvertQuotationToContract,
  clearQuotationBuilderDraft,
  cloneSolarOffer,
  computeComparisonOffersBaselineDeltas,
  computeGroupFinancials,
  computePricingFromBreakdown,
  computeQuotationInternalCosting,
  computeSolarArrayKwp,
  createOfferFromPreset,
  DEFAULT_KWH_TARIFF_ILS,
  DEFAULT_QUOTATION_NOTES,
  ensureQuotationVersionsInitialized,
  estimateMonthlyKwhFromPanels,
  generateUniqueQuotationNumber,
  getEffectiveQuotationStatus,
  getPrimaryComparisonOffer,
  getQuotationExpiryDate,
  instantiateQuotationBundle,
  isQuotationLockedForDirectEdit,
  KANBAN_COLUMNS,
  loadQuotationBuilderDraft,
  NormalizedQuotationStatus,
  normalizeOfferBatteries,
  normalizeOfferInverters,
  normalizeOfferPanels,
  normalizeQuotationStatus,
  QUOTATION_CURRENCY_META,
  QUOTATION_STATUS_META,
  READY_CAPACITY_PRESETS,
  ReadyCapacityPreset,
  recalculateSolarOption,
  recordRecentProductId,
  resolveLiveProductSellingPrice,
  resolveQuotationFinancials,
  sanitizeQuotationNotes,
  saveQuotationBuilderDraft,
  splitLegacyServiceItems,
  sumQuotationExtraCharges,
  summarizeQuotationSystem,
  validateQuotationTransition,
} from '../services/quotationWorkflow';
import {
  computeSevenStagePricing,
  evaluateQuotationPricingCompliance,
  getCurrencyExchangeRateToIls,
  getEffectiveCompanyPricingSettings,
  getRolePricingPermissions,
  PRICING_RULE_SOURCE_LABELS,
  resolveEffectivePricingRule,
} from '../services/pricingEngine';
import { buildQuotationPricingAuditLog } from '../services/auditService';
import { loadLocalEnergySettings, STANDARD_PRESET_CAPACITIES } from '../services/energySettingsService';
import { generateDynamicSolarPreset } from '../services/presetGenerator';
import { saveOptionTemplate } from '../services/optionTemplateService';
import { getProductAvailability } from '../services/inventoryReservation';
import { QuotationDetailsDrawer } from './quotation/QuotationDetailsDrawer';
import { VersionComparisonModal } from './quotation/VersionComparisonModal';
import { QuickQuotationModal } from './quotation/QuickQuotationModal';
import { QuotationOfficialReportSheet } from './quotation/QuotationOfficialReportSheet';
import { ProductCardPicker } from './quotation/ProductCardPicker';
import { QuotationItemsWorkspace } from './quotation/QuotationItemsWorkspace';
import { QuotationTemplatesDrawer } from './quotation/QuotationTemplatesDrawer';
import { ComparisonOfferCard } from './quotation/ComparisonOfferCard';
import { BulkEditPatchInput, BulkEditToolbar, applyBulkEditToOffers } from './quotation/BulkEditToolbar';
import { PricingSimulatorModal } from './quotation/PricingSimulatorModal';
import { InstallationCalcModal } from './quotation/InstallationCalcModal';
import { CustomerRoiReportModal } from './quotation/CustomerRoiReportModal';

interface QuotationBuilderViewProps {
  products: Product[];
  reservedByProductId?: Record<string, number>;
  clients?: Client[];
  solarSystems?: SolarSystemPackage[];
  energySettings?: EnergySettings;
  savedQuotations: SavedQuotation[];
  savedContracts?: SavedContract[];
  actorName?: string;
  initialFocusQuoteId?: string | null;
  onClearFocusQuoteId?: () => void;
  onAddClient?: (client: Client) => void;
  onUpdateClient?: (client: Client) => void;
  onSaveQuotation: (quotation: SavedQuotation) => void;
  onDeleteQuotation: (id: string) => void;
  onConvertToContract?: (draft: QuotationContractDraft) => { contractId: string; contractNumber: string } | void;
  onAppendAuditLog?: (entry: AuditLogRecord) => void;
}

type QuoteSubView = 'kanban' | 'cards' | 'builder' | 'archive';

interface QuotationDraftPayload {
  savedAt: string;
  selectedClientId: string;
  clientName: string;
  clientPhone: string;
  clientAddress: string;
  clientEmail: string;
  projectName: string;
  quoteDate: string;
  validityDays: number;
  quoteStatus: NormalizedQuotationStatus;
  taxMode: 'exclusive' | 'inclusive' | 'none';
  discountIls: number;
  quoteCurrency: 'ILS' | 'USD' | 'JOD';
  quoteExchangeRate: number;
  lockedExchangeRate?: number;
  extraCharges: QuotationExtraCharges;
  steelCost: number;
  breakersCost: number;
  extraCosts: number;
  profitCost: number;
  pricingMode: QuotationPricingMode;
  pricingMethod?: PricingMethod;
  targetProfitPercent?: number;
  appliedPricingRuleSource?: PricingRuleSource;
  customerPricingTier?: CustomerPricingTier;
  projectPricingRule?: PricingRuleOverride;
  roiAssumptions?: CustomerRoiAssumptions;
  paymentTerms: string;
  deliveryTerms: string;
  warrantyTerms: string;
  notes: string;
  internalNotes: string;
  documentLang: 'ar' | 'en';
  templateType: QuotationTemplateType;
  showItemPrices: boolean;
  isComparisonOffer: boolean;
  comparisonOffers: QuotationComparisonOffer[];
  items: QuotationItem[];
  groups: QuotationProductGroup[];
}

const QUICK_NOTE_CLAUSES = [
  'الأسعار تشمل التوريد والتركيب.',
  'يشمل الفحص والتشغيل.',
  'يشمل جميع مستلزمات الربط والحماية.',
  'يخضع التنفيذ للكشف الفني النهائي في الموقع.',
  'مدة التوريد والتركيب 5–7 أيام عمل من توقيع العقد.',
];

export const QuotationBuilderView: React.FC<QuotationBuilderViewProps> = ({
  products,
  reservedByProductId = {},
  clients = [],
  solarSystems = [],
  energySettings: energySettingsProp,
  savedQuotations,
  savedContracts = [],
  actorName = 'الإدارة',
  initialFocusQuoteId,
  onClearFocusQuoteId,
  onAddClient,
  onUpdateClient,
  onSaveQuotation,
  onDeleteQuotation,
  onConvertToContract,
  onAppendAuditLog,
}) => {
  const effectiveEnergySettings = useMemo(
    () => energySettingsProp || loadLocalEnergySettings(),
    [energySettingsProp]
  );
  const { settings, uiLang, isEn: uiIsEn, currencySymbol, formatMoney, convertFromIls, convertToIls } = useAppSettings();
  const { profile } = useAuth();
  const rolePricingPerms = useMemo(
    () => getRolePricingPermissions(profile?.role, settings),
    [profile?.role, settings]
  );
  const companyPricingCfg = useMemo(
    () => getEffectiveCompanyPricingSettings(settings),
    [settings]
  );
  const canViewFinancials = rolePricingPerms.canViewCostsAndProfit;
  const vatRate = settings.vatRate ?? 16;

  const normalizedQuotations = useMemo(
    () => savedQuotations.map((q) => ensureQuotationVersionsInitialized(q, actorName)),
    [savedQuotations, actorName]
  );

  // Builder core state
  const [activeQuoteId, setActiveQuoteId] = useState<string>('');
  const [quotationNumber, setQuotationNumber] = useState<string>(
    () => generateUniqueQuotationNumber(savedQuotations)
  );
  const [quoteDate, setQuoteDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [validityDays, setValidityDays] = useState<number>(15);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [projectName, setProjectName] = useState('');
  const [quoteStatus, setQuoteStatus] = useState<NormalizedQuotationStatus>('draft');
  const [assignedEngineer, setAssignedEngineer] = useState<string>(
    settings.managers[0]?.name || actorName
  );
  const [taxMode, setTaxMode] = useState<'exclusive' | 'inclusive' | 'none'>('inclusive');
  const [discountIls, setDiscountIls] = useState<number>(0);
  const [notes, setNotes] = useState<string>(DEFAULT_QUOTATION_NOTES);
  const [paymentTerms, setPaymentTerms] = useState<string>('50% دفعة مقدمة عند التوقيع و50% عند التوريد والتشغيل.');
  const [deliveryTerms, setDeliveryTerms] = useState<string>('مدة التوريد والتركيب 5-7 أيام عمل من تاريخ الدفعة الأولى.');
  const [warrantyTerms, setWarrantyTerms] = useState<string>('حسب كفالة المصنع والوكيل الموضحة في جدول المواصفات.');
  const [quoteCurrency, setQuoteCurrency] = useState<'ILS' | 'USD' | 'JOD'>('ILS');
  const [quoteExchangeRate, setQuoteExchangeRate] = useState<number>(1);
  const [extraCharges, setExtraCharges] = useState<QuotationExtraCharges>({
    installation: 0,
    transport: 0,
    labor: 0,
    other: 0,
  });
  const [templateType, setTemplateType] = useState<QuotationTemplateType>('professional');
  const [preparedBy, setPreparedBy] = useState<string>(
    settings.managers[0]?.name || 'مالك حريبات'
  );
  const [reviewedBy, setReviewedBy] = useState<string>(
    settings.managers[1]?.name || 'عزالدين بدارين'
  );
  const [companyPhone, setCompanyPhone] = useState<string>('');
  const [companyEmail, setCompanyEmail] = useState<string>('');
  const [companyWebsite, setCompanyWebsite] = useState<string>('https://rawafid-nu.vercel.app');
  const [systemDescription, setSystemDescription] = useState<string>('');
  const [kwhTariffIls, setKwhTariffIls] = useState<number>(
    () => loadLocalEnergySettings().defaultKwhPrice || DEFAULT_KWH_TARIFF_ILS
  );
  const [bmsCountOverride, setBmsCountOverride] = useState<string>('');
  const [cabinetCountOverride, setCabinetCountOverride] = useState<string>('');
  const [phaseTypeOverride, setPhaseTypeOverride] = useState<'' | '1-Phase' | '3-Phase'>('');
  const [showItemPrices, setShowItemPrices] = useState<boolean>(false);
  const [isComparisonOffer, setIsComparisonOffer] = useState<boolean>(false);
  const [comparisonOffers, setComparisonOffers] = useState<QuotationComparisonOffer[]>([]);
  const [comparisonHistory, setComparisonHistory] = useState<QuotationComparisonOffer[][]>([]);
  const [selectedComparisonIds, setSelectedComparisonIds] = useState<string[]>([]);
  const [baselineOfferId, setBaselineOfferId] = useState<string>('');
  const [comparisonLayout, setComparisonLayout] = useState<'grid' | 'stacked'>('grid');
  const [optionTemplatesOpen, setOptionTemplatesOpen] = useState<boolean>(false);
  const [comparisonCatalogPickId, setComparisonCatalogPickId] = useState<string>('');
  const [presetTopology, setPresetTopology] = useState<SmartSystemArchitecture>('Hybrid');
  const [items, setItems] = useState<QuotationItem[]>([]);
  const [groups, setGroups] = useState<QuotationProductGroup[]>([]);
  const [internalNotes, setInternalNotes] = useState<string>('');
  const [documentLang, setDocumentLang] = useState<'ar' | 'en'>('ar');
  const [currentVersion, setCurrentVersion] = useState<number>(1);
  const [systemSpec, setSystemSpec] = useState<QuotationSystemSpec | undefined>(undefined);

  // Inline Quick Customer Creation & Edit State
  const [inlineClientOpen, setInlineClientOpen] = useState(false);
  const [inlineClientEditOpen, setInlineClientEditOpen] = useState(false);
  const [newClientForm, setNewClientForm] = useState({
    name: '',
    phone: '',
    address: 'الخليل - فلسطين',
    email: '',
    taxNumber: '',
  });
  const [editClientForm, setEditClientForm] = useState({
    name: '',
    phone: '',
    address: '',
    email: '',
    taxNumber: '',
  });

  // Unified Live Pricing State
  const [pricingMode, setPricingMode] = useState<QuotationPricingMode>('sell_prices');
  const [pricingMethod, setPricingMethod] = useState<PricingMethod>(
    () => companyPricingCfg.defaultMethod
  );
  const [targetProfitPercent, setTargetProfitPercent] = useState<number>(() =>
    companyPricingCfg.defaultMethod === 'markup'
      ? companyPricingCfg.defaultMarkupPercent
      : companyPricingCfg.defaultMarginPercent
  );
  const [appliedPricingRuleSource, setAppliedPricingRuleSource] =
    useState<PricingRuleSource>('company_default');
  const [customerPricingTier, setCustomerPricingTier] = useState<CustomerPricingTier | undefined>(
    undefined
  );
  const [projectPricingRule, setProjectPricingRule] = useState<PricingRuleOverride | undefined>(
    undefined
  );
  const [lockedExchangeRate, setLockedExchangeRate] = useState<number | undefined>(undefined);
  const [approvalStatus, setApprovalStatus] = useState<QuotationApprovalStatus>('not_required');
  const [approvalRequestedBy, setApprovalRequestedBy] = useState<string | undefined>(undefined);
  const [approvalRequestedAt, setApprovalRequestedAt] = useState<string | undefined>(undefined);
  const [approvalReason, setApprovalReason] = useState<string | undefined>(undefined);
  const [approvedByState, setApprovedByState] = useState<string | undefined>(undefined);
  const [approvedAtState, setApprovedAtState] = useState<string | undefined>(undefined);
  const [rejectedReasonState, setRejectedReasonState] = useState<string | undefined>(undefined);
  const [roiAssumptions, setRoiAssumptions] = useState<CustomerRoiAssumptions | undefined>(undefined);
  const [comparisonViewMode, setComparisonViewMode] = useState<'customer' | 'management'>('customer');
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [installCalcOpen, setInstallCalcOpen] = useState(false);
  const [roiModalOpen, setRoiModalOpen] = useState(false);
  const [approvalReasonDraft, setApprovalReasonDraft] = useState('');
  const [steelCost, setSteelCost] = useState<number>(0);
  const [breakersCost, setBreakersCost] = useState<number>(0);
  const [extraCosts, setExtraCosts] = useState<number>(0);
  const [profitCost, setProfitCost] = useState<number>(3000);
  const [versionReasonInput, setVersionReasonInput] = useState<string>('');

  // Unified Workspace Panels & Drawers
  const [catalogSideTab, setCatalogSideTab] = useState<'catalog' | 'templates'>('catalog');
  const [catalogTargetGroupId, setCatalogTargetGroupId] = useState<string>('');
  const [mobileCatalogOpen, setMobileCatalogOpen] = useState<boolean>(false);
  const [livePreviewOpen, setLivePreviewOpen] = useState<boolean>(false);
  const [customerBarOpen, setCustomerBarOpen] = useState<boolean>(true);
  const [expandedPanels, setExpandedPanels] = useState<{
    finance: boolean;
    terms: boolean;
    tech: boolean;
  }>({ finance: false, terms: false, tech: false });
  const [customFormOpen, setCustomFormOpen] = useState<boolean>(false);
  const [customTargetGroupId, setCustomTargetGroupId] = useState<string>('');
  const [builderMoreMenuOpen, setBuilderMoreMenuOpen] = useState<boolean>(false);
  const [restorableDraft, setRestorableDraft] = useState<QuotationDraftPayload | null>(() =>
    loadQuotationBuilderDraft<QuotationDraftPayload>()
  );

  const [clientSearch, setClientSearch] = useState('');
  const [selectedSystemId, setSelectedSystemId] = useState('');

  const [customName, setCustomName] = useState('');
  const [customDescription, setCustomDescription] = useState('');
  const [customUnit, setCustomUnit] = useState('قطعة');
  const [customWarranty, setCustomWarranty] = useState('حسب مواصفات الوكيل');
  const [customQty, setCustomQty] = useState(1);
  const [customCostDisplay, setCustomCostDisplay] = useState(400);
  const [customPriceDisplay, setCustomPriceDisplay] = useState(500);

  // Views, Filters & Modals
  const [quoteSubView, setQuoteSubView] = useState<QuoteSubView>('kanban');
  const [savedSearch, setSavedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | NormalizedQuotationStatus>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | '7d' | '30d'>('all');
  const [engineerFilter, setEngineerFilter] = useState<string>('all');

  const [drawerQuoteId, setDrawerQuoteId] = useState<string | null>(null);
  const [compareQuoteId, setCompareQuoteId] = useState<string | null>(null);
  const [quickModalOpen, setQuickModalOpen] = useState(false);
  const [newQuotePromptOpen, setNewQuotePromptOpen] = useState(false);
  const [previewModalQuote, setPreviewModalQuote] = useState<SavedQuotation | null>(null);
  const [printRenderQuote, setPrintRenderQuote] = useState<SavedQuotation | null>(null);
  const [pendingDeleteQuote, setPendingDeleteQuote] = useState<SavedQuotation | null>(null);
  const [pendingDeleteItemIndex, setPendingDeleteItemIndex] = useState<number | null>(null);
  const [pendingConvertQuote, setPendingConvertQuote] = useState<{
    quote: SavedQuotation;
    versionNo?: number;
  } | null>(null);
  const [openMenuQuoteId, setOpenMenuQuoteId] = useState<string | null>(null);
  const [newVersionTargetQuote, setNewVersionTargetQuote] = useState<SavedQuotation | null>(null);
  const [newVersionReason, setNewVersionReason] = useState<string>('تعديل المواصفات والسعر بعد التفاوض');

  // Kanban Drag & Drop
  const [draggingQuoteId, setDraggingQuoteId] = useState<string | null>(null);
  const [dragOverCol, setDragOverCol] = useState<NormalizedQuotationStatus | null>(null);

  const [shareToast, setShareToast] = useState<string | null>(null);
  const [transitionWarning, setTransitionWarning] = useState<string | null>(null);
  const [waPanelOpen, setWaPanelOpen] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [pdfRenderQuote, setPdfRenderQuote] = useState<SavedQuotation | null>(null);
  const pdfExportRef = useRef<HTMLDivElement>(null);

  const showToast = (msg: string) => {
    setTransitionWarning(null);
    setShareToast(msg);
    setTimeout(() => setShareToast(null), 4000);
  };

  const showWarning = (msg: string) => {
    setTransitionWarning(msg);
    setTimeout(() => setTransitionWarning(null), 5000);
  };

  useEffect(() => {
    if (!initialFocusQuoteId) return;
    const found = normalizedQuotations.find((q) => q.id === initialFocusQuoteId);
    if (found) {
      setDrawerQuoteId(found.id);
      setQuoteSubView('kanban');
      onClearFocusQuoteId?.();
    }
  }, [initialFocusQuoteId, normalizedQuotations, onClearFocusQuoteId]);

  const nextQuotationNumber = useMemo(
    () => generateUniqueQuotationNumber(normalizedQuotations),
    [normalizedQuotations]
  );

  const loadedQuoteRecord = useMemo(
    () => (activeQuoteId ? normalizedQuotations.find((q) => q.id === activeQuoteId) : undefined),
    [activeQuoteId, normalizedQuotations]
  );
  const isEditingLockedRecord = useMemo(
    () => isQuotationLockedForDirectEdit(loadedQuoteRecord?.status),
    [loadedQuoteRecord]
  );

  // Dashboard KPIs
  const dashboardKpis = useMemo(() => {
    const activeList = normalizedQuotations.filter((q) => !q.isArchived);
    let negotiationCount = 0;
    let acceptedCount = 0;
    let rejectedCount = 0;
    let convertedCount = 0;
    let totalValueIls = 0;
    let convertedValueIls = 0;

    activeList.forEach((sq) => {
      const st = getEffectiveQuotationStatus(sq);
      const sum = summarizeQuotationSystem(sq, products, vatRate);
      totalValueIls += sum.finalPrice;
      if (st === 'negotiation' || st === 'pending' || st === 'sent') negotiationCount += 1;
      if (st === 'accepted') acceptedCount += 1;
      if (st === 'rejected' || st === 'expired') rejectedCount += 1;
      if (st === 'converted') {
        convertedCount += 1;
        convertedValueIls += sum.finalPrice;
      }
    });

    return {
      totalCount: activeList.length,
      negotiationCount,
      acceptedCount,
      rejectedCount,
      totalValueIls,
      convertedCount,
      convertedValueIls,
      archivedCount: normalizedQuotations.filter(
        (q) => q.isArchived || normalizeQuotationStatus(q.status) === 'cancelled'
      ).length,
    };
  }, [normalizedQuotations, products, vatRate]);

  const availableEngineers = useMemo(() => {
    const set = new Set<string>();
    settings.managers.forEach((m) => {
      if (m.name?.trim()) set.add(m.name.trim());
    });
    normalizedQuotations.forEach((sq) => {
      if (sq.assignedEngineer?.trim()) set.add(sq.assignedEngineer.trim());
    });
    return Array.from(set);
  }, [settings.managers, normalizedQuotations]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q)
    );
  }, [clients, clientSearch]);

  const selectedQtyByProductId = useMemo(() => {
    const map: Record<string, number> = {};
    items.forEach((it) => {
      if (it.productId) {
        map[it.productId] = (map[it.productId] || 0) + Math.max(0, Number(it.qty) || 0);
      }
    });
    return map;
  }, [items]);

  const filteredQuotations = useMemo(() => {
    const q = savedSearch.trim().toLowerCase();
    const now = new Date();
    const todayIso = now.toISOString().split('T')[0];

    return normalizedQuotations.filter((sq) => {
      const st = getEffectiveQuotationStatus(sq);
      if (quoteSubView === 'archive') {
        if (!sq.isArchived && st !== 'cancelled') return false;
      } else {
        if (sq.isArchived || st === 'cancelled') return false;
      }

      if (quoteSubView === 'cards' && statusFilter !== 'all' && st !== statusFilter) {
        return false;
      }
      if (engineerFilter !== 'all' && (sq.assignedEngineer || '') !== engineerFilter) return false;

      if (dateFilter !== 'all' && sq.date) {
        if (dateFilter === 'today' && sq.date !== todayIso) return false;
        if (dateFilter === '7d' || dateFilter === '30d') {
          const days = dateFilter === '7d' ? 7 : 30;
          const d = new Date(sq.date);
          if (!Number.isNaN(d.getTime())) {
            const diffDays = (now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24);
            if (diffDays > days) return false;
          }
        }
      }

      if (!q) return true;
      return (
        sq.quotationNumber.toLowerCase().includes(q) ||
        sq.clientName.toLowerCase().includes(q) ||
        (sq.clientPhone || '').toLowerCase().includes(q) ||
        (sq.clientAddress || '').toLowerCase().includes(q) ||
        (sq.projectName || '').toLowerCase().includes(q)
      );
    });
  }, [normalizedQuotations, quoteSubView, savedSearch, statusFilter, dateFilter, engineerFilter]);

  const activeDrawerQuote = useMemo(
    () => (drawerQuoteId ? normalizedQuotations.find((q) => q.id === drawerQuoteId) || null : null),
    [drawerQuoteId, normalizedQuotations]
  );

  const activeCompareQuote = useMemo(
    () => (compareQuoteId ? normalizedQuotations.find((q) => q.id === compareQuoteId) || null : null),
    [compareQuoteId, normalizedQuotations]
  );

  // =========================================================================
  // UNIFIED LIVE COSTING & PRICING ENGINE (Every edit reflects immediately!)
  // =========================================================================
  const builderMaterialPurchaseCost = useMemo(
    () => Math.round(calculateMaterialCost(items, products)),
    [items, products]
  );

  const builderGroupFinancials = useMemo(
    () => computeGroupFinancials(items, groups),
    [items, groups]
  );

  const builderItemsSellTotal = builderGroupFinancials.rawSubTotal;
  const builderNetItemsSellTotal = builderGroupFinancials.netSubTotalAfterGroupDiscounts;

  const selectedClientQuoteCount = useMemo(() => {
    const cleanName = clientName.trim().toLowerCase();
    if (!selectedClientId && !cleanName) return 0;
    return normalizedQuotations.filter(
      (q) =>
        (selectedClientId && q.clientId === selectedClientId) ||
        (cleanName && q.clientName.trim().toLowerCase() === cleanName)
    ).length;
  }, [normalizedQuotations, selectedClientId, clientName]);

  const builderStructuredExtrasTotal = useMemo(
    () => sumQuotationExtraCharges(extraCharges),
    [extraCharges]
  );

  const builderOverheadCost = useMemo(
    () =>
      Math.max(0, Number(steelCost) || 0) +
      Math.max(0, Number(breakersCost) || 0) +
      Math.max(0, Number(extraCosts) || 0) +
      builderStructuredExtrasTotal,
    [steelCost, breakersCost, extraCosts, builderStructuredExtrasTotal]
  );

  const builderProjectCost = useMemo(
    () =>
      calculateProjectCost({
        items,
        products,
        steelCost,
        protectionCost: breakersCost,
        extraCost: extraCosts + builderStructuredExtrasTotal,
      }),
    [items, products, steelCost, breakersCost, extraCosts, builderStructuredExtrasTotal]
  );

  const currentPricingSnapshot: QuotationPricingBreakdown = useMemo(() => {
    if (isComparisonOffer && comparisonOffers.length > 0 && items.length === 0) {
      const rawPrimary = getPrimaryComparisonOffer(comparisonOffers);
      const primaryOffer = rawPrimary
        ? recalculateSolarOption(rawPrimary, products, {
            kwhTariffIls,
            taxMode,
            vatRatePercent: vatRate,
            minAllowedMarginPercent: companyPricingCfg.minAllowedMarginPercent,
          })
        : undefined;
      return {
        materials: primaryOffer?.materialsCostIls ?? 0,
        steelAndInstallation: primaryOffer?.ironAndMountingCostIls ?? 0,
        breakersAndAccessories: primaryOffer?.breakersAndAccessoriesCostIls ?? 0,
        cablesCost: primaryOffer?.cablesCostIls ?? 0,
        installationAndLaborCost: primaryOffer?.installationAndLaborCostIls ?? 0,
        extraCosts: primaryOffer?.additionalCostsIls ?? 0,
        profit: primaryOffer?.profitAmountIls ?? 0,
        totalPrice: Math.max(0, Number(primaryOffer?.finalPriceIls) || 0),
        pricingMode: 'cost_plus',
      };
    }

    if (pricingMode === 'cost_plus') {
      return computePricingFromBreakdown({
        materials: builderMaterialPurchaseCost,
        steelAndInstallation: steelCost,
        breakersAndAccessories: breakersCost,
        extraCosts: extraCosts + builderStructuredExtrasTotal,
        profit: profitCost,
        pricingMode: 'cost_plus',
      });
    }

    // sell_prices mode
    const grossSell = builderNetItemsSellTotal + builderOverheadCost;
    const netBeforeExclusiveVat = Math.max(0, grossSell - Math.max(0, Number(discountIls) || 0));
    const estProfit = Math.round(netBeforeExclusiveVat - builderProjectCost);
    return {
      materials: builderMaterialPurchaseCost,
      steelAndInstallation: Math.max(0, Number(steelCost) || 0),
      breakersAndAccessories: Math.max(0, Number(breakersCost) || 0),
      extraCosts: Math.max(0, Number(extraCosts) || 0) + builderStructuredExtrasTotal,
      profit: estProfit,
      totalPrice: Math.round(
        taxMode === 'exclusive'
          ? netBeforeExclusiveVat * (1 + (vatRate ?? 16) / 100)
          : netBeforeExclusiveVat
      ),
      pricingMode: 'sell_prices',
    };
  }, [
    isComparisonOffer,
    comparisonOffers,
    items.length,
    pricingMode,
    builderMaterialPurchaseCost,
    builderNetItemsSellTotal,
    builderOverheadCost,
    builderProjectCost,
    steelCost,
    breakersCost,
    extraCosts,
    builderStructuredExtrasTotal,
    profitCost,
    discountIls,
    taxMode,
    vatRate,
  ]);

  const activeBuilderFinancials = useMemo(
    () =>
      resolveQuotationFinancials(
        {
          items,
          groups,
          discount: discountIls,
          taxMode,
          pricing: currentPricingSnapshot,
          extraCharges,
          isComparisonOffer,
          comparisonOffers,
        },
        vatRate
      ),
    [items, groups, discountIls, taxMode, currentPricingSnapshot, extraCharges, isComparisonOffer, comparisonOffers, vatRate]
  );

  const revenueExclAddedVat =
    taxMode === 'exclusive' ? activeBuilderFinancials.subTotal : activeBuilderFinancials.finalTotal;

  const sevenStagePricing = useMemo(() => {
    const primaryComp =
      isComparisonOffer && comparisonOffers.length > 0 && items.length === 0
        ? recalculateSolarOption(
            getPrimaryComparisonOffer(comparisonOffers) || comparisonOffers[0],
            products,
            { kwhTariffIls, taxMode, vatRatePercent: vatRate }
          )
        : undefined;
    const costBase = primaryComp ? primaryComp.totalSystemCostIls || 0 : builderProjectCost;
    const explicitGrossBeforeDisc = primaryComp
      ? primaryComp.beforeDiscountPriceIls || primaryComp.finalPriceIls + (primaryComp.discountIls || 0)
      : pricingMode === 'sell_prices'
        ? builderNetItemsSellTotal + builderOverheadCost
        : builderProjectCost + Math.max(0, Number(profitCost) || 0);

    return computeSevenStagePricing({
      actualCostIls: costBase,
      method: pricingMethod,
      targetPercent: targetProfitPercent,
      discountIls: primaryComp ? primaryComp.discountIls || 0 : discountIls,
      taxMode,
      vatRatePercent: vatRate,
      explicitSellingBeforeDiscountIls: explicitGrossBeforeDisc,
    });
  }, [
    isComparisonOffer,
    comparisonOffers,
    items.length,
    products,
    kwhTariffIls,
    taxMode,
    vatRate,
    builderProjectCost,
    pricingMode,
    builderNetItemsSellTotal,
    builderOverheadCost,
    profitCost,
    pricingMethod,
    targetProfitPercent,
    discountIls,
  ]);

  const builderActualProfit = useMemo(
    () => Math.round(sevenStagePricing.actualProfitIls),
    [sevenStagePricing.actualProfitIls]
  );

  const builderProfitMargin = useMemo(
    () => sevenStagePricing.actualMarginPercent,
    [sevenStagePricing.actualMarginPercent]
  );

  const builderMarkupPercent = useMemo(
    () => sevenStagePricing.actualMarkupPercent,
    [sevenStagePricing.actualMarkupPercent]
  );

  const builderPricingCompliance: PricingComplianceEvaluation = useMemo(() => {
    const prodMap = new Map(products.map((p) => [p.id, p]));
    const itemsFloor = items.reduce((sum, it) => {
      const p = prodMap.get(it.productId);
      const minP = Number(p?.minSellingPrice) || 0;
      return sum + (minP > 0 ? minP * Math.max(0, Number(it.qty) || 0) : 0);
    }, 0);
    const primaryComp =
      isComparisonOffer && comparisonOffers.length > 0 && items.length === 0
        ? recalculateSolarOption(
            getPrimaryComparisonOffer(comparisonOffers) || comparisonOffers[0],
            products,
            { kwhTariffIls, taxMode, vatRatePercent: vatRate }
          )
        : undefined;

    const standardBaseline = computeSevenStagePricing({
      actualCostIls: sevenStagePricing.actualCostIls,
      method: companyPricingCfg.defaultMethod,
      targetPercent:
        companyPricingCfg.defaultMethod === 'markup'
          ? companyPricingCfg.defaultMarkupPercent
          : companyPricingCfg.defaultMarginPercent,
      discountIls: 0,
      taxMode: 'none',
      vatRatePercent: vatRate,
    }).sellingBeforeDiscountIls;

    return evaluateQuotationPricingCompliance({
      actualCostIls: sevenStagePricing.actualCostIls,
      sellingBeforeDiscountIls: sevenStagePricing.sellingBeforeDiscountIls,
      discountIls: sevenStagePricing.discountIls,
      sellingAfterDiscountBeforeTaxIls: sevenStagePricing.sellingAfterDiscountIls,
      minSellingPriceFloorIls: primaryComp?.minSellingPriceIls || itemsFloor,
      standardSellingPriceIls: standardBaseline,
      settings,
      actorRole: profile?.role,
    });
  }, [
    products,
    items,
    isComparisonOffer,
    comparisonOffers,
    kwhTariffIls,
    taxMode,
    vatRate,
    sevenStagePricing,
    companyPricingCfg,
    settings,
    profile?.role,
  ]);

  const resolvedBaselineId = useMemo(() => {
    if (baselineOfferId && comparisonOffers.some((o) => o.id === baselineOfferId)) {
      return baselineOfferId;
    }
    return comparisonOffers.find((o) => o.isRecommended)?.id || comparisonOffers[0]?.id || '';
  }, [baselineOfferId, comparisonOffers]);

  const comparisonOffersWithDeltas = useMemo(
    () => computeComparisonOffersBaselineDeltas(comparisonOffers, resolvedBaselineId || undefined),
    [comparisonOffers, resolvedBaselineId]
  );

  const commitComparisonOffers = (
    updater:
      | QuotationComparisonOffer[]
      | ((prev: QuotationComparisonOffer[]) => QuotationComparisonOffer[])
  ) => {
    setComparisonOffers((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      setComparisonHistory((hist) => [...hist.slice(-14), prev]);
      return next;
    });
  };

  const handleUndoComparisonOffers = () => {
    setComparisonHistory((hist) => {
      if (hist.length === 0) return hist;
      const previous = hist[hist.length - 1];
      setComparisonOffers(previous);
      showToast('تم التراجع عن آخر تعديل على خيارات المقارنة.');
      return hist.slice(0, -1);
    });
  };

  const parsedBmsOverride =
    bmsCountOverride.trim() !== '' && Number.isFinite(Number(bmsCountOverride))
      ? Math.max(0, Number(bmsCountOverride))
      : undefined;
  const parsedCabinetOverride =
    cabinetCountOverride.trim() !== '' && Number.isFinite(Number(cabinetCountOverride))
      ? Math.max(0, Number(cabinetCountOverride))
      : undefined;

  const currentSystemSummary = useMemo(
    () =>
      summarizeQuotationSystem(
        {
          items,
          groups,
          systemSpec,
          pricing: currentPricingSnapshot,
          discount: discountIls,
          taxMode,
          extraCharges,
          kwhTariffIls,
          bmsCountOverride: parsedBmsOverride,
          cabinetCountOverride: parsedCabinetOverride,
          phaseTypeOverride: phaseTypeOverride || undefined,
          isComparisonOffer,
          comparisonOffers,
        },
        products,
        vatRate
      ),
    [
      items,
      groups,
      systemSpec,
      currentPricingSnapshot,
      discountIls,
      taxMode,
      extraCharges,
      kwhTariffIls,
      parsedBmsOverride,
      parsedCabinetOverride,
      phaseTypeOverride,
      isComparisonOffer,
      comparisonOffers,
      products,
      vatRate,
    ]
  );

  const activeAdminCosting = useMemo(
    () =>
      computeQuotationInternalCosting(
        {
          items,
          groups,
          systemSpec,
          pricing: currentPricingSnapshot,
          discount: discountIls,
          taxMode,
          extraCharges,
          kwhTariffIls,
          bmsCountOverride: parsedBmsOverride,
          cabinetCountOverride: parsedCabinetOverride,
          phaseTypeOverride: phaseTypeOverride || undefined,
          isComparisonOffer,
          comparisonOffers,
        },
        products,
        vatRate
      ),
    [
      items,
      groups,
      systemSpec,
      currentPricingSnapshot,
      discountIls,
      taxMode,
      extraCharges,
      kwhTariffIls,
      parsedBmsOverride,
      parsedCabinetOverride,
      phaseTypeOverride,
      isComparisonOffer,
      comparisonOffers,
      products,
      vatRate,
    ]
  );

  const autoProjectTitleHint = useMemo(
    () =>
      buildAutoProjectTitle({
        isComparisonOffer,
        comparisonOffers,
        totalKwp: currentSystemSummary.totalKwp,
        totalBatteryKwh: currentSystemSummary.totalBatteryKwh,
        systemType: currentSystemSummary.systemType,
        phaseType: currentSystemSummary.phaseType,
      }),
    [
      isComparisonOffer,
      comparisonOffers,
      currentSystemSummary.totalKwp,
      currentSystemSummary.totalBatteryKwh,
      currentSystemSummary.systemType,
      currentSystemSummary.phaseType,
    ]
  );

  const buildCurrentQuoteSnapshot = (overrideId?: string, overrideVer?: number): SavedQuotation => {
    const existing = activeQuoteId
      ? normalizedQuotations.find((q) => q.id === activeQuoteId)
      : undefined;
    const targetVer = overrideVer || currentVersion || 1;
    const nowIso = new Date().toISOString();

    return {
      id: overrideId || activeQuoteId || `qt-${Date.now()}`,
      quotationNumber: quotationNumber.trim() || nextQuotationNumber,
      date: quoteDate,
      validityDays: Math.max(1, Number(validityDays) || 15),
      clientId: selectedClientId || undefined,
      clientName: clientName.trim() || 'عميل جديد',
      clientPhone,
      clientAddress,
      clientEmail: clientEmail.trim() || undefined,
      projectName: projectName.trim() || autoProjectTitleHint,
      taxMode,
      discount: discountIls,
      currency: quoteCurrency,
      exchangeRate: quoteCurrency === 'ILS' ? 1 : Math.max(0.01, Number(quoteExchangeRate) || 1),
      extraCharges:
        sumQuotationExtraCharges(extraCharges) > 0 ? extraCharges : undefined,
      paymentTerms: paymentTerms.trim() || undefined,
      deliveryTerms: deliveryTerms.trim() || undefined,
      warrantyTerms: warrantyTerms.trim() || undefined,
      notes: sanitizeQuotationNotes(notes),
      internalNotes: internalNotes.trim() || undefined,
      documentLang,
      groups: groups.length > 0 ? groups : undefined,
      items,
      status: quoteStatus,
      assignedEngineer: assignedEngineer.trim() || actorName,
      templateType,
      preparedBy: preparedBy.trim() || assignedEngineer.trim() || actorName,
      reviewedBy: reviewedBy.trim() || 'عزالدين بدارين',
      companyPhone: companyPhone.trim() || undefined,
      companyEmail: companyEmail.trim() || undefined,
      companyWebsite: companyWebsite.trim() || undefined,
      systemDescription: systemDescription.trim() || undefined,
      kwhTariffIls: kwhTariffIls > 0 ? kwhTariffIls : DEFAULT_KWH_TARIFF_ILS,
      bmsCountOverride: parsedBmsOverride,
      cabinetCountOverride: parsedCabinetOverride,
      phaseTypeOverride: phaseTypeOverride || undefined,
      showItemPrices,
      isComparisonOffer,
      comparisonOffers: isComparisonOffer ? comparisonOffers : undefined,
      currentVersion: targetVer,
      systemSpec,
      pricing: {
        ...currentPricingSnapshot,
        totalPrice: Math.round(activeBuilderFinancials.finalTotal),
        pricingMethod,
        targetProfitPercent,
        appliedRuleSource: appliedPricingRuleSource,
        marginPercent: builderProfitMargin,
        markupPercent: builderMarkupPercent,
      },
      pricingMethod,
      targetProfitPercent,
      appliedPricingRuleSource,
      customerPricingTier,
      projectPricingRule,
      lockedExchangeRate:
        quoteCurrency === 'ILS'
          ? 1
          : lockedExchangeRate || Math.max(0.01, Number(quoteExchangeRate) || 1),
      pricingCompliance: builderPricingCompliance,
      approvalStatus:
        approvalStatus === 'approved'
          ? 'approved'
          : approvalStatus === 'rejected'
            ? 'rejected'
            : builderPricingCompliance.requiresApproval
              ? quoteStatus === 'awaiting_approval'
                ? 'pending_approval'
                : approvalStatus
              : 'not_required',
      approvalRequestedBy,
      approvalRequestedAt,
      approvalReason,
      rejectionReason: rejectedReasonState,
      roiAssumptions,
      versions: existing?.versions,
      activityLogs: existing?.activityLogs,
      approvedAt:
        approvedAtState || existing?.approvedAt || (quoteStatus === 'accepted' ? nowIso : undefined),
      approvedBy:
        approvedByState || existing?.approvedBy || (quoteStatus === 'accepted' ? actorName : undefined),
      isArchived: existing?.isArchived,
      archivedAt: existing?.archivedAt,
      convertedContractId: existing?.convertedContractId,
      convertedContractNumber: existing?.convertedContractNumber,
      createdBy: existing?.createdBy || actorName,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
  };

  // =========================================================================
  // PRICING INTERACTIONS (Direct Target Final Price, Markup %, Presets)
  // =========================================================================
  const handleDirectFinalPriceChange = (desiredFinalDisplay: number) => {
    const desiredFinalIls = convertToIls(Math.max(0, Number(desiredFinalDisplay) || 0));
    const netNeededBeforeAddedVat =
      taxMode === 'exclusive'
        ? desiredFinalIls / (1 + (vatRate ?? 16) / 100)
        : desiredFinalIls;

    if (pricingMode === 'cost_plus') {
      const neededGrossBeforeDiscount = netNeededBeforeAddedVat + Math.max(0, discountIls);
      const neededProfit = Math.max(0, Math.round(neededGrossBeforeDiscount - builderProjectCost));
      setProfitCost(neededProfit);
      return;
    }

    // sell_prices mode: if lower than gross sell + overhead, adjust discount; if higher, switch cleanly to cost_plus
    const grossSell = builderNetItemsSellTotal + builderOverheadCost;
    if (netNeededBeforeAddedVat <= grossSell) {
      setDiscountIls(Math.max(0, Math.round(grossSell - netNeededBeforeAddedVat)));
    } else {
      setDiscountIls(0);
      setPricingMode('cost_plus');
      setProfitCost(Math.max(0, Math.round(netNeededBeforeAddedVat - builderProjectCost)));
    }
  };

  const handleApplyProfitPreset = (targetProfitIls: number) => {
    setPricingMode('cost_plus');
    setAppliedPricingRuleSource('manual_override');
    setProfitCost(Math.max(0, Math.round(targetProfitIls)));
  };

  const handleApplyProfitPercent = (pct: number, overrideMethod?: PricingMethod) => {
    const activeMethod = overrideMethod || pricingMethod;
    const safePct = Math.max(0, Number(pct) || 0);
    const stage = computeSevenStagePricing({
      actualCostIls: builderProjectCost,
      method: activeMethod,
      targetPercent: safePct,
      discountIls: 0,
      taxMode: 'none',
      vatRatePercent: vatRate,
    });
    setPricingMode('cost_plus');
    setPricingMethod(activeMethod);
    setTargetProfitPercent(safePct);
    setAppliedPricingRuleSource('manual_override');
    setProfitCost(Math.max(0, Math.round(stage.targetProfitIls)));
  };

  const handleApplyReadyPresetInBuilder = (preset: ReadyCapacityPreset) => {
    const batEntries = (preset.batteryEntries || []).map((b, idx) => ({
      id: `preset-bat-${preset.kw}-${idx}-${Date.now()}`,
      productId: b.productId,
      brand: b.brand,
      model: b.model,
      type: b.type,
      quantity: b.quantity,
      capacityPerBatteryKwh: b.capacityPerBatteryKwh,
      unitPriceIls: resolveLiveProductSellingPrice(products, b.productId, b.unitPriceIls),
    }));
    const firstBat = batEntries[0];
    const totalBatUnits = batEntries.reduce((s, b) => s + b.quantity, 0);

    const spec: QuotationSystemSpec = {
      mode: 'ready',
      readySystemName: preset.label,
      systemType: 'Hybrid',
      phaseType: preset.phase,
      panel: {
        productId: preset.panelProductId,
        brand: preset.panelBrand || 'Jinko',
        model: '66HL4M-BDV',
        power: preset.panelW,
        quantity: preset.panels,
        unitPrice: resolveLiveProductSellingPrice(products, preset.panelProductId, preset.panelPrice),
      },
      inverter: {
        productId: preset.inverterProductId,
        brand: preset.inverterBrand || 'Deye',
        model: preset.inverter,
        powerKw: preset.kw,
        quantity: preset.inverterQty || 1,
        unitPrice: resolveLiveProductSellingPrice(products, preset.inverterProductId, preset.inverterPrice),
      },
      battery: {
        productId: firstBat?.productId || preset.batteryProductId,
        type: preset.batteryType,
        brand: firstBat?.brand || preset.batteryBrand || 'Deye',
        model: firstBat ? `${firstBat.brand} ${firstBat.model}`.trim() : preset.batteryModel,
        quantity: totalBatUnits,
        capacityPerBattery: firstBat?.capacityPerBatteryKwh || preset.batteryCapacityKwh || 5,
        unitPrice: firstBat?.unitPriceIls || preset.batteryPrice,
      },
      batteries: batEntries,
      bms: {
        productId: 'mts-bat-bms-hv',
        quantity: preset.bms,
        unitPrice: resolveLiveProductSellingPrice(products, 'mts-bat-bms-hv', BMS_SELL_PRICE_ILS),
      },
      storageCabinet: {
        productId: 'mts-bat-cab-lvtopsun',
        quantity: 0,
        unitPrice: CABINET_SELL_PRICE_ILS,
      },
    };

    const nextItems = buildEquipmentItemsFromSpec(spec);
    setSystemSpec(spec);
    setItems(nextItems);
    setSteelCost(preset.steel);
    setBreakersCost(preset.breakers);
    setExtraCosts(0);
    setProfitCost(preset.profit);
    setDiscountIls(0);
    setTaxMode('inclusive');
    setPricingMode('cost_plus');
    setBmsCountOverride('');
    setCabinetCountOverride('');
    setPhaseTypeOverride('');
    showToast(`تم تحميل باقة «${preset.label}» بالكامل (${formatMoney(preset.total)}).`);
  };

  const handleSaveQuotationInPlace = (asNewVersion = false, customReason?: string) => {
    const id = activeQuoteId || `qt-${Date.now()}`;
    const existing = activeQuoteId
      ? normalizedQuotations.find((q) => q.id === activeQuoteId)
      : undefined;

    if (!asNewVersion && existing && isQuotationLockedForDirectEdit(existing.status)) {
      showWarning(
        'هذا العرض معتمد أو محول لعقد — لا يُسمح بالكتابة فوقه مباشرة حفاظاً على السجل التجاري. اختر «حفظ كنسخة جديدة» أو «نسخ العرض».'
      );
      return;
    }

    if (quoteStatus === 'accepted' && builderPricingCompliance.requiresApproval && approvalStatus !== 'approved') {
      showWarning(
        'يوجد استثناء تسعير يتطلب موافقة الإدارة قبل اعتماد العرض. أرسل لطلب الاعتماد أو اعتمد الاستثناء أولاً.'
      );
      return;
    }

    const nextVer = asNewVersion && existing ? (existing.currentVersion || 1) + 1 : currentVersion || 1;
    const base = buildCurrentQuoteSnapshot(id, nextVer);
    if (asNewVersion && existing && isQuotationLockedForDirectEdit(existing.status)) {
      base.status = 'negotiation';
      setQuoteStatus('negotiation');
    }
    const reason =
      customReason?.trim() ||
      versionReasonInput.trim() ||
      (asNewVersion ? `تحديث وإنشاء النسخة V${nextVer}` : `تحديث الإصدار V${nextVer}`);

    const snap = buildQuotationVersionSnapshot(base, nextVer, actorName, reason);
    const existingVersions = existing?.versions ? [...existing.versions] : [];
    const idxVer = existingVersions.findIndex((v) => v.version === nextVer);
    const updatedVersions =
      idxVer >= 0
        ? existingVersions.map((v) => (v.version === nextVer ? snap : v))
        : [...existingVersions, snap];

    const updatedLogs = appendQuotationLog(existing?.activityLogs, {
      action: asNewVersion ? `إنشاء نسخة جديدة V${nextVer}` : existing ? 'تعديل عرض السعر' : 'إنشاء عرض سعر',
      details: `${reason} — الإجمالي: ${formatMoney(activeBuilderFinancials.finalTotal)}`,
      actor: actorName,
      newStatus: base.status,
      version: nextVer,
    });

    const finalRecord: SavedQuotation = {
      ...base,
      currentVersion: nextVer,
      versions: updatedVersions,
      activityLogs: updatedLogs,
    };

    if (
      existing &&
      onAppendAuditLog &&
      (existing.pricing?.totalPrice !== finalRecord.pricing?.totalPrice ||
        existing.discount !== finalRecord.discount)
    ) {
      onAppendAuditLog(
        buildQuotationPricingAuditLog({
          quotationId: finalRecord.id,
          quotationNumber: finalRecord.quotationNumber,
          operationType: 'pricing_override',
          fieldChanged: 'finalPrice / discount',
          oldValue: String(existing.pricing?.totalPrice ?? 0),
          newValue: String(finalRecord.pricing?.totalPrice ?? 0),
          oldProfitPercentage: existing.pricing?.marginPercent,
          newProfitPercentage: builderProfitMargin,
          oldSalePrice: existing.pricing?.totalPrice,
          newSalePrice: finalRecord.pricing?.totalPrice,
          reason,
          actor: {
            email: profile?.email || actorName,
            name: actorName,
            role: profile?.role,
          },
        })
      );
    }

    setActiveQuoteId(id);
    setCurrentVersion(nextVer);
    setVersionReasonInput('');
    setBuilderMoreMenuOpen(false);
    clearQuotationBuilderDraft();
    setRestorableDraft(null);
    onSaveQuotation(finalRecord);
    showToast(
      asNewVersion
        ? `تم حفظ النسخة الجديدة V${nextVer} من العرض ${finalRecord.quotationNumber}.`
        : `تم حفظ عرض السعر ${finalRecord.quotationNumber} (V${nextVer}).`
    );
  };

  const handleRequestPricingApproval = () => {
    const id = activeQuoteId || `qt-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const reasonText =
      approvalReasonDraft.trim() ||
      builderPricingCompliance.violations.map((v) => v.messageAr).join(' · ') ||
      'طلب استثناء تسعير من الإدارة';
    setQuoteStatus('awaiting_approval');
    setApprovalStatus('pending_approval');
    setApprovalRequestedBy(actorName);
    setApprovalRequestedAt(nowIso);
    setApprovalReason(reasonText);

    const base = buildCurrentQuoteSnapshot(id, currentVersion || 1);
    base.status = 'awaiting_approval';
    base.approvalStatus = 'pending_approval';
    base.approvalRequestedBy = actorName;
    base.approvalRequestedAt = nowIso;
    base.approvalReason = reasonText;
    base.activityLogs = appendQuotationLog(base.activityLogs, {
      action: 'طلب موافقة الإدارة على التسعير',
      details: reasonText,
      actor: actorName,
      newStatus: 'awaiting_approval',
      version: base.currentVersion,
    });
    setActiveQuoteId(id);
    onSaveQuotation(base);
    if (onAppendAuditLog) {
      onAppendAuditLog(
        buildQuotationPricingAuditLog({
          quotationId: base.id,
          quotationNumber: base.quotationNumber,
          operationType: 'approval_requested',
          fieldChanged: 'approvalStatus',
          oldValue: approvalStatus,
          newValue: 'pending_approval',
          newProfitPercentage: builderProfitMargin,
          newSalePrice: Math.round(activeBuilderFinancials.finalTotal),
          reason: reasonText,
          actor: { email: profile?.email || actorName, name: actorName, role: profile?.role },
        })
      );
    }
    setApprovalReasonDraft('');
    showToast('تم إرسال عرض السعر إلى الإدارة لاعتماد استثناء التسعير.');
  };

  const handleGrantOrRejectPricingApproval = (decision: 'approve' | 'reject') => {
    if (!rolePricingPerms.canApproveExceptions) {
      showWarning('صلاحية اعتماد أو رفض استثناءات التسعير متاحة للإدارة فقط.');
      return;
    }
    const id = activeQuoteId || `qt-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const reasonText =
      approvalReasonDraft.trim() ||
      (decision === 'approve' ? 'اعتماد إداري لاستثناء التسعير' : 'رفض استثناء التسعير');

    const nextApprovalStatus: QuotationApprovalStatus =
      decision === 'approve' ? 'approved' : 'rejected';
    const nextQuoteStatus: NormalizedQuotationStatus =
      decision === 'approve' ? 'accepted' : 'rejected';

    setApprovalStatus(nextApprovalStatus);
    setQuoteStatus(nextQuoteStatus);
    if (decision === 'approve') {
      setApprovedByState(actorName);
      setApprovedAtState(nowIso);
      setRejectedReasonState(undefined);
    } else {
      setRejectedReasonState(reasonText);
    }

    const base = buildCurrentQuoteSnapshot(id, currentVersion || 1);
    base.status = nextQuoteStatus;
    base.approvalStatus = nextApprovalStatus;
    if (decision === 'approve') {
      base.approvedBy = actorName;
      base.approvedAt = nowIso;
      base.rejectionReason = undefined;
    } else {
      base.rejectionReason = reasonText;
    }
    base.activityLogs = appendQuotationLog(base.activityLogs, {
      action: decision === 'approve' ? 'اعتماد استثناء التسعير' : 'رفض استثناء التسعير',
      details: reasonText,
      actor: actorName,
      newStatus: nextQuoteStatus,
      version: base.currentVersion,
    });
    setActiveQuoteId(id);
    onSaveQuotation(base);
    if (onAppendAuditLog) {
      onAppendAuditLog(
        buildQuotationPricingAuditLog({
          quotationId: base.id,
          quotationNumber: base.quotationNumber,
          operationType: decision === 'approve' ? 'approval_granted' : 'approval_rejected',
          fieldChanged: 'approvalStatus',
          oldValue: approvalStatus,
          newValue: nextApprovalStatus,
          newProfitPercentage: builderProfitMargin,
          newSalePrice: Math.round(activeBuilderFinancials.finalTotal),
          reason: reasonText,
          actor: { email: profile?.email || actorName, name: actorName, role: profile?.role },
        })
      );
    }
    setApprovalReasonDraft('');
    showToast(
      decision === 'approve'
        ? 'تم اعتماد استثناء التسعير وأصبح العرض مقبولاً.'
        : 'تم رفض استثناء التسعير وتحديث حالة العرض.'
    );
  };

  const handleCreateNewVersionFromCard = (q: SavedQuotation, reasonText: string) => {
    const nextVer = (q.currentVersion || 1) + 1;
    const nowIso = new Date().toISOString();
    const nextQuote: SavedQuotation = {
      ...q,
      currentVersion: nextVer,
      status: normalizeQuotationStatus(q.status) === 'converted' ? 'negotiation' : normalizeQuotationStatus(q.status),
      updatedAt: nowIso,
    };
    const snap = buildQuotationVersionSnapshot(nextQuote, nextVer, actorName, reasonText);
    nextQuote.versions = [...(q.versions || []), snap];
    nextQuote.activityLogs = appendQuotationLog(q.activityLogs, {
      action: `إنشاء نسخة جديدة V${nextVer}`,
      details: reasonText || `تم إنشاء نسخة جديدة V${nextVer} من العرض`,
      actor: actorName,
      version: nextVer,
    });
    onSaveQuotation(nextQuote);
    setNewVersionTargetQuote(null);
    showToast(`تم إنشاء الإصدار V${nextVer} للعرض ${q.quotationNumber}.`);
  };

  const handleRestoreVersion = (q: SavedQuotation, targetVerNo: number) => {
    const foundVer = q.versions?.find((v) => v.version === targetVerNo);
    if (!foundVer) return;
    const nextVer = (q.currentVersion || 1) + 1;
    const nowIso = new Date().toISOString();
    const restored: SavedQuotation = {
      ...q,
      clientName: foundVer.customer.name,
      clientPhone: foundVer.customer.phone,
      clientAddress: foundVer.customer.location,
      clientEmail: foundVer.customer.email,
      projectName: foundVer.projectName,
      systemSpec: foundVer.system,
      pricing: foundVer.pricing,
      items: foundVer.items.map((it) => ({ ...it })),
      discount: foundVer.discount,
      taxMode: foundVer.taxMode,
      notes: sanitizeQuotationNotes(foundVer.notes),
      templateType: foundVer.templateType || q.templateType,
      preparedBy: foundVer.preparedBy || q.preparedBy,
      reviewedBy: foundVer.reviewedBy || q.reviewedBy,
      systemDescription: foundVer.systemDescription || q.systemDescription,
      showItemPrices: foundVer.showItemPrices ?? q.showItemPrices,
      isComparisonOffer: foundVer.isComparisonOffer ?? q.isComparisonOffer,
      comparisonOffers: foundVer.comparisonOffers ?? q.comparisonOffers,
      status: normalizeQuotationStatus(foundVer.status) === 'converted' ? 'negotiation' : normalizeQuotationStatus(foundVer.status),
      currentVersion: nextVer,
      updatedAt: nowIso,
    };
    const snap = buildQuotationVersionSnapshot(
      restored,
      nextVer,
      actorName,
      `استعادة النسخة V${targetVerNo} كنسخة نشطة V${nextVer}`
    );
    restored.versions = [...(q.versions || []), snap];
    restored.activityLogs = appendQuotationLog(q.activityLogs, {
      action: `استعادة نسخة قديمة (V${targetVerNo})`,
      details: `تمت استعادة مواصفات وتسعير V${targetVerNo} في الإصدار الجديد V${nextVer}`,
      actor: actorName,
      version: nextVer,
    });
    onSaveQuotation(restored);
    showToast(`تمت استعادة النسخة V${targetVerNo} إلى الإصدار النشط V${nextVer}.`);
  };

  const handleLoadQuotationIntoBuilder = (q: SavedQuotation) => {
    const split = splitLegacyServiceItems(q.items, q.pricing);
    let initialItems = split.equipmentItems;
    // If quote came purely from systemSpec with zero items yet, hydrate editable equipment items
    if (initialItems.length === 0 && q.systemSpec && !q.isComparisonOffer) {
      initialItems = buildEquipmentItemsFromSpec(q.systemSpec);
    }

    setActiveQuoteId(q.id);
    setQuotationNumber(q.quotationNumber);
    setQuoteDate(q.date);
    setValidityDays(q.validityDays || 15);
    setSelectedClientId(q.clientId || '');
    setClientName(q.clientName);
    setClientPhone(q.clientPhone);
    setClientAddress(q.clientAddress);
    setClientEmail(q.clientEmail || '');
    setProjectName(q.projectName);
    setQuoteStatus(normalizeQuotationStatus(q.status));
    setAssignedEngineer(q.assignedEngineer || actorName);
    setTaxMode(q.taxMode);
    setDiscountIls(q.discount || 0);
    setQuoteCurrency(q.currency || 'ILS');
    const resolvedFx =
      q.lockedExchangeRate ||
      q.exchangeRate ||
      getCurrencyExchangeRateToIls(q.currency || 'ILS', settings);
    setQuoteExchangeRate(resolvedFx);
    setLockedExchangeRate(q.lockedExchangeRate || resolvedFx);
    setPricingMethod(q.pricingMethod || q.pricing?.pricingMethod || companyPricingCfg.defaultMethod);
    setTargetProfitPercent(
      typeof q.targetProfitPercent === 'number'
        ? q.targetProfitPercent
        : typeof q.pricing?.targetProfitPercent === 'number'
          ? q.pricing.targetProfitPercent
          : companyPricingCfg.defaultMethod === 'markup'
            ? companyPricingCfg.defaultMarkupPercent
            : companyPricingCfg.defaultMarginPercent
    );
    setAppliedPricingRuleSource(
      q.appliedPricingRuleSource || q.pricing?.appliedRuleSource || 'company_default'
    );
    setCustomerPricingTier(q.customerPricingTier);
    setProjectPricingRule(q.projectPricingRule);
    setApprovalStatus(q.approvalStatus || 'not_required');
    setApprovalRequestedBy(q.approvalRequestedBy);
    setApprovalRequestedAt(q.approvalRequestedAt);
    setApprovalReason(q.approvalReason);
    setApprovedByState(q.approvedBy);
    setApprovedAtState(q.approvedAt);
    setRejectedReasonState(q.rejectionReason);
    setRoiAssumptions(q.roiAssumptions);
    setExtraCharges(q.extraCharges || { installation: 0, transport: 0, labor: 0, other: 0 });
    setPaymentTerms(q.paymentTerms || '50% دفعة مقدمة عند التوقيع و50% عند التوريد والتشغيل.');
    setDeliveryTerms(q.deliveryTerms || 'مدة التوريد والتركيب 5-7 أيام عمل من تاريخ الدفعة الأولى.');
    setWarrantyTerms(q.warrantyTerms || 'حسب كفالة المصنع والوكيل الموضحة في جدول المواصفات.');
    setNotes(sanitizeQuotationNotes(q.notes));
    setTemplateType(q.templateType || 'professional');
    setPreparedBy(q.preparedBy || q.assignedEngineer || settings.managers[0]?.name || 'مالك حريبات');
    setReviewedBy(q.reviewedBy || settings.managers[1]?.name || 'عزالدين بدارين');
    setCompanyPhone(q.companyPhone || '');
    setCompanyEmail(q.companyEmail || '');
    setCompanyWebsite(q.companyWebsite || 'https://rawafid-nu.vercel.app');
    setSystemDescription(q.systemDescription || '');
    setKwhTariffIls(
      q.kwhTariffIls || loadLocalEnergySettings().defaultKwhPrice || DEFAULT_KWH_TARIFF_ILS
    );
    setBmsCountOverride(
      typeof q.bmsCountOverride === 'number' ? String(q.bmsCountOverride) : ''
    );
    setCabinetCountOverride(
      typeof q.cabinetCountOverride === 'number' ? String(q.cabinetCountOverride) : ''
    );
    setPhaseTypeOverride(q.phaseTypeOverride || '');
    setShowItemPrices(Boolean(q.showItemPrices));
    setIsComparisonOffer(Boolean(q.isComparisonOffer));
    setComparisonOffers(
      q.comparisonOffers
        ? q.comparisonOffers.map((o) =>
            recalculateSolarOption(o, products, {
              kwhTariffIls: q.kwhTariffIls || DEFAULT_KWH_TARIFF_ILS,
              taxMode: q.taxMode,
              vatRatePercent: vatRate,
              minAllowedMarginPercent: companyPricingCfg.minAllowedMarginPercent,
            })
          )
        : []
    );
    setItems(initialItems);
    setGroups(q.groups ? q.groups.map((g) => ({ ...g })) : []);
    setInternalNotes(q.internalNotes || '');
    setDocumentLang(q.documentLang === 'en' ? 'en' : 'ar');
    setCatalogTargetGroupId(q.groups?.[0]?.id || '');
    setCurrentVersion(q.currentVersion || 1);
    setSystemSpec(q.systemSpec);
    setSteelCost(split.steelCost);
    setBreakersCost(split.breakersCost);
    setExtraCosts(split.extraCosts);
    setProfitCost(split.profitCost);
    setPricingMode(split.detectedPricingMode);
    setCustomFormOpen(false);
    setPendingDeleteItemIndex(null);
    setRestorableDraft(null);
    setQuoteSubView('builder');
    setDrawerQuoteId(null);
    setOpenMenuQuoteId(null);
    showToast(`تم فتح العرض ${q.quotationNumber} (V${q.currentVersion || 1}) في المحرر.`);
  };

  const handleDuplicateQuotation = (q: SavedQuotation) => {
    const nowIso = new Date().toISOString();
    const newId = `qt-${Date.now()}`;
    const newNum = nextQuotationNumber;
    const copy: SavedQuotation = {
      ...q,
      id: newId,
      quotationNumber: newNum,
      date: nowIso.split('T')[0],
      status: 'draft',
      currentVersion: 1,
      isArchived: false,
      archivedAt: undefined,
      convertedContractId: undefined,
      convertedContractNumber: undefined,
      createdBy: actorName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    copy.versions = [
      buildQuotationVersionSnapshot(copy, 1, actorName, `نسخ من العرض ${q.quotationNumber}`),
    ];
    copy.activityLogs = [
      {
        id: `qlog-${Date.now()}`,
        action: 'نسخ عرض السعر',
        details: `تم نسخ هذا العرض من ${q.quotationNumber}`,
        actor: actorName,
        newStatus: 'draft',
        version: 1,
        timestampIso: nowIso,
      },
    ];
    onSaveQuotation(copy);
    setOpenMenuQuoteId(null);
    showToast(`تم نسخ عرض السعر (${q.clientName}) برقم جديد ${newNum}.`);
  };

  const handleTransitionStatus = (
    q: SavedQuotation,
    targetStatus: NormalizedQuotationStatus,
    strictDragValidation = false
  ) => {
    const currentStatus = normalizeQuotationStatus(q.status);
    if (currentStatus === targetStatus) return;

    if (
      targetStatus === 'accepted' &&
      q.pricingCompliance?.requiresApproval &&
      q.approvalStatus !== 'approved'
    ) {
      if (!rolePricingPerms.canApproveExceptions) {
        showWarning(
          'هذا العرض يتطلب موافقة الإدارة على استثناء التسعير قبل اعتماده أو تحويله لعقد.'
        );
        return;
      }
    }

    if (strictDragValidation) {
      const check = validateQuotationTransition(currentStatus, targetStatus);
      if (!check.allowed) {
        showWarning(check.reason || 'هذا الانتقال غير مسموح.');
        return;
      }
    }

    const updatedLogs = appendQuotationLog(q.activityLogs, {
      action: 'تحديث حالة العرض',
      details: `نقل العرض من «${QUOTATION_STATUS_META[currentStatus].label}» إلى «${QUOTATION_STATUS_META[targetStatus].label}»`,
      actor: actorName,
      oldStatus: currentStatus,
      newStatus: targetStatus,
      version: q.currentVersion || 1,
    });

    const nowIso = new Date().toISOString();
    const updated: SavedQuotation = {
      ...q,
      status: targetStatus,
      ...(targetStatus === 'accepted'
        ? {
            approvedAt: q.approvedAt || nowIso,
            approvedBy: q.approvedBy || actorName,
            ...(q.pricingCompliance?.requiresApproval ? { approvalStatus: 'approved' as const } : {}),
          }
        : {}),
      activityLogs: updatedLogs,
      updatedAt: nowIso,
    };
    onSaveQuotation(updated);
    if (activeQuoteId === q.id) setQuoteStatus(targetStatus);
    showToast(`تم تحديث حالة العرض ${q.quotationNumber} إلى «${QUOTATION_STATUS_META[targetStatus].label}».`);
  };

  const handleArchiveToggle = (q: SavedQuotation) => {
    const nextArch = !q.isArchived;
    const updated: SavedQuotation = {
      ...q,
      isArchived: nextArch,
      archivedAt: nextArch ? new Date().toISOString() : undefined,
      activityLogs: appendQuotationLog(q.activityLogs, {
        action: nextArch ? 'أرشفة العرض' : 'استعادة من الأرشيف',
        details: nextArch ? 'تم نقل عرض السعر إلى الأرشيف' : 'تمت استعادة عرض السعر للوحة النشطة',
        actor: actorName,
        version: q.currentVersion || 1,
      }),
      updatedAt: new Date().toISOString(),
    };
    onSaveQuotation(updated);
    setOpenMenuQuoteId(null);
    if (nextArch && drawerQuoteId === q.id) setDrawerQuoteId(null);
    showToast(nextArch ? `تمت أرشفة العرض ${q.quotationNumber}.` : `تمت استعادة العرض ${q.quotationNumber}.`);
  };

  const handleConvertSavedToContract = (q: SavedQuotation, versionNo?: number) => {
    if (!onConvertToContract) return;
    const convertGuard = canConvertQuotationToContract(q, savedContracts);
    if (!convertGuard.allowed) {
      showWarning(convertGuard.reason || 'لا يمكن تحويل عرض السعر هذا إلى عقد رسمي.');
      return;
    }
    const normStatus = normalizeQuotationStatus(q.status);
    const targetVer = versionNo || q.currentVersion || 1;
    const draft = buildContractDraftFromQuotation(q, vatRate, targetVer, products);
    const conversionResult = onConvertToContract(draft);

    const updated: SavedQuotation = {
      ...q,
      status: 'converted',
      ...(conversionResult?.contractId ? { convertedContractId: conversionResult.contractId } : {}),
      ...(conversionResult?.contractNumber
        ? { convertedContractNumber: conversionResult.contractNumber }
        : {}),
      activityLogs: appendQuotationLog(q.activityLogs, {
        action: 'تحويل إلى عقد رسمي',
        details: `تم تحويل الإصدار V${targetVer} إلى عقد رسمي${
          conversionResult?.contractNumber ? ` رقم ${conversionResult.contractNumber}` : ''
        } بقيمة ${formatMoney(draft.totalAmountIls)}`,
        actor: actorName,
        oldStatus: normStatus,
        newStatus: 'converted',
        version: targetVer,
      }),
      updatedAt: new Date().toISOString(),
    };
    onSaveQuotation(updated);
    if (activeQuoteId === q.id) setQuoteStatus('converted');
    setDrawerQuoteId(null);
    setCompareQuoteId(null);
    setOpenMenuQuoteId(null);
    setPendingConvertQuote(null);
  };

  const handleNewBlankQuotation = (mode: 'single' | 'comparison' = 'single') => {
    setActiveQuoteId('');
    setQuotationNumber(nextQuotationNumber);
    setQuoteDate(new Date().toISOString().split('T')[0]);
    setValidityDays(15);
    setSelectedClientId('');
    setClientName('');
    setClientPhone('');
    setClientAddress('');
    setClientEmail('');
    setProjectName('');
    setQuoteStatus('draft');
    setAssignedEngineer(settings.managers[0]?.name || actorName);
    setTaxMode('inclusive');
    setDiscountIls(0);
    setQuoteCurrency('ILS');
    setQuoteExchangeRate(1);
    setLockedExchangeRate(1);
    setPricingMethod(companyPricingCfg.defaultMethod);
    setTargetProfitPercent(
      companyPricingCfg.defaultMethod === 'markup'
        ? companyPricingCfg.defaultMarkupPercent
        : companyPricingCfg.defaultMarginPercent
    );
    setAppliedPricingRuleSource('company_default');
    setCustomerPricingTier(undefined);
    setProjectPricingRule(undefined);
    setApprovalStatus('not_required');
    setApprovalRequestedBy(undefined);
    setApprovalRequestedAt(undefined);
    setApprovalReason(undefined);
    setApprovedByState(undefined);
    setApprovedAtState(undefined);
    setRejectedReasonState(undefined);
    setRoiAssumptions(undefined);
    setExtraCharges({ installation: 0, transport: 0, labor: 0, other: 0 });
    setPaymentTerms('50% دفعة مقدمة عند التوقيع و50% عند التوريد والتشغيل.');
    setDeliveryTerms('مدة التوريد والتركيب 5-7 أيام عمل من تاريخ الدفعة الأولى.');
    setWarrantyTerms('حسب كفالة المصنع والوكيل الموضحة في جدول المواصفات.');
    setNotes(DEFAULT_QUOTATION_NOTES);
    setTemplateType('professional');
    setPreparedBy(settings.managers[0]?.name || 'مالك حريبات');
    setReviewedBy(settings.managers[1]?.name || 'عزالدين بدارين');
    setCompanyPhone('');
    setCompanyEmail('');
    setCompanyWebsite('https://rawafid-nu.vercel.app');
    setSystemDescription('');
    setKwhTariffIls(loadLocalEnergySettings().defaultKwhPrice || DEFAULT_KWH_TARIFF_ILS);
    setBmsCountOverride('');
    setCabinetCountOverride('');
    setPhaseTypeOverride('');
    setShowItemPrices(false);
    setIsComparisonOffer(mode === 'comparison');
    setComparisonOffers([]);
    setItems([]);
    setGroups([]);
    setInternalNotes('');
    setDocumentLang('ar');
    setCatalogTargetGroupId('');
    setCurrentVersion(1);
    setSystemSpec(undefined);
    setSteelCost(0);
    setBreakersCost(0);
    setExtraCosts(0);
    setProfitCost(3000);
    setPricingMode('sell_prices');
    setCustomFormOpen(false);
    setPendingDeleteItemIndex(null);
    setNewQuotePromptOpen(false);
    setQuoteSubView('builder');
    showToast(
      mode === 'comparison'
        ? 'تم فتح محرر عرض مقارنة عدة أنظمة للعميل.'
        : 'تم فتح محرر عرض سعر جديد.'
    );
  };

  // Debounced Draft Autosave (Only for active builder drafts not locked)
  useEffect(() => {
    if (quoteSubView !== 'builder' || activeQuoteId || isEditingLockedRecord) return;
    if (items.length === 0 && !clientName.trim() && comparisonOffers.length === 0 && groups.length === 0) {
      return;
    }
    const timer = window.setTimeout(() => {
      saveQuotationBuilderDraft<QuotationDraftPayload>({
        savedAt: new Date().toISOString(),
        selectedClientId,
        clientName,
        clientPhone,
        clientAddress,
        clientEmail,
        projectName,
        quoteDate,
        validityDays,
        quoteStatus,
        taxMode,
        discountIls,
        quoteCurrency,
        quoteExchangeRate,
        lockedExchangeRate,
        extraCharges,
        steelCost,
        breakersCost,
        extraCosts,
        profitCost,
        pricingMode,
        pricingMethod,
        targetProfitPercent,
        appliedPricingRuleSource,
        customerPricingTier,
        projectPricingRule,
        roiAssumptions,
        paymentTerms,
        deliveryTerms,
        warrantyTerms,
        notes,
        internalNotes,
        documentLang,
        templateType,
        showItemPrices,
        isComparisonOffer,
        comparisonOffers,
        items,
        groups,
      });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [
    quoteSubView,
    activeQuoteId,
    isEditingLockedRecord,
    selectedClientId,
    clientName,
    clientPhone,
    clientAddress,
    clientEmail,
    projectName,
    quoteDate,
    validityDays,
    quoteStatus,
    taxMode,
    discountIls,
    quoteCurrency,
    quoteExchangeRate,
    lockedExchangeRate,
    extraCharges,
    steelCost,
    breakersCost,
    extraCosts,
    profitCost,
    pricingMode,
    pricingMethod,
    targetProfitPercent,
    appliedPricingRuleSource,
    customerPricingTier,
    projectPricingRule,
    roiAssumptions,
    paymentTerms,
    deliveryTerms,
    warrantyTerms,
    notes,
    internalNotes,
    documentLang,
    templateType,
    showItemPrices,
    isComparisonOffer,
    comparisonOffers,
    items,
    groups,
  ]);

  const handleRestoreBuilderDraft = (draft: QuotationDraftPayload) => {
    setActiveQuoteId('');
    setSelectedClientId(draft.selectedClientId || '');
    setClientName(draft.clientName || '');
    setClientPhone(draft.clientPhone || '');
    setClientAddress(draft.clientAddress || '');
    setClientEmail(draft.clientEmail || '');
    setProjectName(draft.projectName || '');
    setQuoteDate(draft.quoteDate || new Date().toISOString().split('T')[0]);
    setValidityDays(draft.validityDays || 15);
    setQuoteStatus(draft.quoteStatus || 'draft');
    setTaxMode(draft.taxMode || 'inclusive');
    setDiscountIls(draft.discountIls || 0);
    setQuoteCurrency(draft.quoteCurrency || 'ILS');
    setQuoteExchangeRate(draft.quoteExchangeRate || 1);
    setLockedExchangeRate(draft.lockedExchangeRate || draft.quoteExchangeRate || 1);
    setPricingMethod(draft.pricingMethod || companyPricingCfg.defaultMethod);
    setTargetProfitPercent(
      typeof draft.targetProfitPercent === 'number'
        ? draft.targetProfitPercent
        : companyPricingCfg.defaultMarginPercent
    );
    setAppliedPricingRuleSource(draft.appliedPricingRuleSource || 'company_default');
    setCustomerPricingTier(draft.customerPricingTier);
    setProjectPricingRule(draft.projectPricingRule);
    setRoiAssumptions(draft.roiAssumptions);
    setExtraCharges(draft.extraCharges || { installation: 0, transport: 0, labor: 0, other: 0 });
    setSteelCost(draft.steelCost || 0);
    setBreakersCost(draft.breakersCost || 0);
    setExtraCosts(draft.extraCosts || 0);
    setProfitCost(draft.profitCost || 3000);
    setPricingMode(draft.pricingMode || 'sell_prices');
    setPaymentTerms(draft.paymentTerms || '');
    setDeliveryTerms(draft.deliveryTerms || '');
    setWarrantyTerms(draft.warrantyTerms || '');
    setNotes(draft.notes || DEFAULT_QUOTATION_NOTES);
    setInternalNotes(draft.internalNotes || '');
    setDocumentLang(draft.documentLang === 'en' ? 'en' : 'ar');
    setTemplateType(draft.templateType || 'professional');
    setShowItemPrices(Boolean(draft.showItemPrices));
    setIsComparisonOffer(Boolean(draft.isComparisonOffer));
    setComparisonOffers(draft.comparisonOffers || []);
    setItems(draft.items || []);
    setGroups(draft.groups || []);
    setRestorableDraft(null);
    showToast('تمت استعادة مسودة عرض السعر المحفوظة تلقائياً.');
  };

  // Keyboard shortcut: Ctrl+S / Cmd+S to save while inside Builder Studio
  const saveActionRef = useRef<() => void>(() => {});
  saveActionRef.current = () => handleSaveQuotationInPlace(isEditingLockedRecord);

  useEffect(() => {
    if (quoteSubView !== 'builder') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveActionRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [quoteSubView]);

  // =========================================================================
  // COMPARISON MODE HANDLERS (100% live component + battery + pricing engine)
  // =========================================================================
  const handleAddCurrentBuilderSystemAsOffer = () => {
    const capKw = computeSolarArrayKwp(
      currentSystemSummary.panelCount,
      currentSystemSummary.panelPower,
      currentSystemSummary.totalKwp || currentSystemSummary.inverterPowerKw || 10
    );
    const batEntries = currentSystemSummary.batteriesBreakdown?.entries || [];
    const batKwh = currentSystemSummary.totalBatteryKwh || 0;
    const batLabel = currentSystemSummary.batteryQtyCapText || (batKwh > 0 ? `${batKwh} kWh` : 'بدون بطاريات');
    const nextIdx = comparisonOffers.length + 1;
    const tariff = kwhTariffIls > 0 ? kwhTariffIls : DEFAULT_KWH_TARIFF_ILS;

    const rawOffer: QuotationComparisonOffer = {
      id: `cmp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      label: `الخيار ${nextIdx}`,
      title: `منظومة ${capKw}kWp${batKwh > 0 ? ` · تخزين ${batKwh} kWh` : ''}`,
      systemType: (currentSystemSummary.systemType as 'On-Grid' | 'Hybrid' | 'Off-Grid') || 'Hybrid',
      phaseType: (currentSystemSummary.phaseType as '1-Phase' | '3-Phase') || '3-Phase',
      capacityKw: capKw,
      panelProductId: systemSpec?.panel?.productId,
      panelCount: currentSystemSummary.panelCount,
      panelPowerW: currentSystemSummary.panelPower || 620,
      panelBrand: systemSpec?.panel?.brand || currentSystemSummary.panelLabel || 'Jinko',
      panelModel: systemSpec?.panel?.model,
      panelUnitPriceIls: systemSpec?.panel?.unitPrice || 385,
      inverterProductId: systemSpec?.inverter?.productId,
      inverterBrand: currentSystemSummary.inverterBrand || systemSpec?.inverter?.brand || 'Deye',
      inverterModel: currentSystemSummary.inverterModel || systemSpec?.inverter?.model || '',
      inverterPowerKw: currentSystemSummary.inverterPowerKw || capKw,
      inverterQty: systemSpec?.inverter?.quantity || 1,
      inverterUnitPriceIls: systemSpec?.inverter?.unitPrice || 0,
      inverterLabel: currentSystemSummary.inverterLabel || `${currentSystemSummary.inverterPowerKw || capKw}kW`,
      batteryType: (currentSystemSummary.batteryType as 'High Voltage' | 'Low Voltage' | 'None') || 'None',
      batteries: batEntries.map((b) => ({ ...b })),
      batterySummary: batLabel,
      batteryKwh: batKwh,
      bmsCount: currentSystemSummary.bmsCount,
      bmsUnitPriceIls: BMS_SELL_PRICE_ILS,
      cabinetCount: 0,
      cabinetUnitPriceIls: 0,
      customExtraItems: systemSpec?.extraItems ? systemSpec.extraItems.map((it) => ({ ...it })) : [],
      ironAndMountingCostIls: Math.max(0, Number(steelCost) || 0),
      breakersAndAccessoriesCostIls: Math.max(0, Number(breakersCost) || 0),
      cablesCostIls: 0,
      installationAndLaborCostIls: Math.max(
        0,
        (Number(extraCharges.installation) || 0) + (Number(extraCharges.labor) || 0)
      ),
      additionalCostsIls: Math.max(
        0,
        (Number(extraCosts) || 0) +
          (Number(extraCharges.transport) || 0) +
          (Number(extraCharges.other) || 0)
      ),
      discountIls: Math.max(0, Number(discountIls) || 0),
      warrantySummary: warrantyTerms || '12/25 سنة للألواح · 5 سنوات للانفيرتر والبطاريات',
      expectedMonthlyKwh: 0,
      expectedMonthlySavingsIls: 0,
      finalPriceIls: Math.max(0, Math.round(activeBuilderFinancials.finalTotal)),
      isRecommended: nextIdx === 1,
    };

    const calculated = recalculateSolarOption(rawOffer, products, {
      editedField: 'finalPrice',
      targetFinalPriceIls: Math.max(0, Math.round(activeBuilderFinancials.finalTotal)),
      kwhTariffIls: tariff,
      taxMode,
      vatRatePercent: vatRate,
      minAllowedMarginPercent: companyPricingCfg.minAllowedMarginPercent,
    });

    setIsComparisonOffer(true);
    commitComparisonOffers((prev) => [...prev, calculated]);
    showToast(`تمت إضافة النظام الحالي كـ «الخيار ${nextIdx}» في المقارنة.`);
  };

  const handleAddDynamicPresetAsComparisonOffer = (
    capacityKw: number,
    topologyOverride?: SmartSystemArchitecture
  ) => {
    const nextIdx = comparisonOffers.length + 1;
    const offer = generateDynamicSolarPreset({
      capacityKw,
      topology: topologyOverride || presetTopology,
      products,
      energySettings: effectiveEnergySettings,
      pricingConfig: companyPricingCfg,
      kwhTariffIls,
      taxMode,
      vatRatePercent: vatRate,
      reservedByProductId,
      indexNum: nextIdx,
      isRecommended: comparisonOffers.length === 0,
      lang: documentLang,
    });
    setIsComparisonOffer(true);
    commitComparisonOffers((prev) => [...prev, offer]);
    if (offer.presetAdjustmentNotice) {
      showToast(offer.presetAdjustmentNotice);
    }
  };

  const handleAddBlankComparisonOffer = () => {
    const nextIdx = comparisonOffers.length + 1;
    const offer = generateDynamicSolarPreset({
      capacityKw: 10,
      topology: presetTopology,
      products,
      energySettings: effectiveEnergySettings,
      pricingConfig: companyPricingCfg,
      kwhTariffIls,
      taxMode,
      vatRatePercent: vatRate,
      reservedByProductId,
      indexNum: nextIdx,
      isRecommended: comparisonOffers.length === 0,
      lang: documentLang,
    });
    offer.commercialName = `خيار مخصص ${offer.capacityKw}kWp`;
    offer.isCommercialNameCustom = true;
    offer.title = offer.commercialName;
    setIsComparisonOffer(true);
    commitComparisonOffers((prev) => [...prev, offer]);
  };

  const handleAddSolarCatalogAsComparisonOffer = () => {
    const sys = solarSystems.find((s) => s.id === comparisonCatalogPickId);
    if (!sys) return;
    const invKw = Number(sys.capacityKW) || 10;
    const estPanels = Math.max(2, Math.round((invKw * 1000) / 620));
    const capKw = computeSolarArrayKwp(estPanels, 620, invKw);
    const batText = sys.components.find((c) => /بطاري|kwh|تخزين|battery/i.test(c)) || '10 kWh ليثيوم';
    const kwhMatch = batText.match(/(\d+(?:\.\d+)?)\s*kwh/i);
    const batKwh = kwhMatch ? Number(kwhMatch[1]) : 10;
    const unitCap = batKwh % 16 === 0 && batKwh >= 16 ? 16 : 5;
    const batQty = Math.max(1, Math.round(batKwh / unitCap));
    const nextIdx = comparisonOffers.length + 1;
    const tariff = kwhTariffIls > 0 ? kwhTariffIls : DEFAULT_KWH_TARIFF_ILS;

    const rawOffer: QuotationComparisonOffer = {
      id: `cmp-${Date.now()}-${sys.id}`,
      label: `الخيار ${nextIdx}`,
      title: sys.name,
      systemType: 'Hybrid',
      phaseType: invKw >= 20 ? '3-Phase' : '1-Phase',
      capacityKw: capKw,
      panelProductId: 'mts-pan-jinko-620',
      panelCount: estPanels,
      panelPowerW: 620,
      panelBrand: 'Jinko',
      panelUnitPriceIls: resolveLiveProductSellingPrice(products, 'mts-pan-jinko-620', 385),
      inverterLabel: sys.components.find((c) => /انفيرتر|عاكس|deye|inverter/i.test(c)) || `Deye ${invKw}kW`,
      inverterPowerKw: invKw,
      inverterQty: 1,
      batteryType: unitCap === 16 ? 'Low Voltage' : 'Low Voltage',
      batteries: [
        {
          id: `cat-bat-${Date.now()}`,
          productId: unitCap === 16 ? 'mts-bat-cab-lvtopsun' : 'mts-bat-pack-sef5',
          brand: unitCap === 16 ? 'LVTOPSUN' : 'Deye',
          model: batText,
          type: unitCap === 16 ? 'Storage Cabinet' : 'Low Voltage',
          quantity: batQty,
          capacityPerBatteryKwh: unitCap,
          unitPriceIls: resolveLiveProductSellingPrice(
            products,
            unitCap === 16 ? 'mts-bat-cab-lvtopsun' : 'mts-bat-pack-sef5',
            unitCap === 16 ? 7200 : 2760
          ),
        },
      ],
      batterySummary: batText,
      batteryKwh: batKwh,
      warrantySummary: '12/25 سنة للألواح · 5 سنوات للانفيرتر والبطاريات',
      expectedMonthlyKwh: 0,
      expectedMonthlySavingsIls: 0,
      finalPriceIls: Math.max(0, Number(sys.price) || 0),
      isRecommended: nextIdx === 1,
    };

    const calculated = recalculateSolarOption(rawOffer, products, {
      editedField: 'finalPrice',
      targetFinalPriceIls: Math.max(0, Number(sys.price) || 0),
      kwhTariffIls: tariff,
      taxMode,
      vatRatePercent: vatRate,
      minAllowedMarginPercent: companyPricingCfg.minAllowedMarginPercent,
    });

    setIsComparisonOffer(true);
    commitComparisonOffers((prev) => [...prev, calculated]);
    setComparisonCatalogPickId('');
    showToast(`تمت إضافة باقة «${sys.name}» إلى جدول المقارنة.`);
  };

  const handleReplaceComparisonOffer = (idx: number, updatedOffer: QuotationComparisonOffer) => {
    commitComparisonOffers((prev) => prev.map((o, i) => (i === idx ? updatedOffer : o)));
  };

  const handleMarkRecommendedComparisonOffer = (idx: number) => {
    commitComparisonOffers((prev) => prev.map((o, i) => ({ ...o, isRecommended: i === idx })));
  };

  const handleMoveComparisonOffer = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= comparisonOffers.length) return;
    commitComparisonOffers((prev) => {
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const handleCloneComparisonOffer = (idx: number) => {
    const source = comparisonOffers[idx];
    if (!source) return;
    commitComparisonOffers((prev) => {
      const cloned = cloneSolarOffer(source, {
        id: `cmp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        label: `الخيار ${prev.length + 1}`,
        title: `${source.title} (نسخة)`,
        isRecommended: false,
      });
      const next = [...prev];
      next.splice(idx + 1, 0, cloned);
      return next;
    });
  };

  const handleApplyBulkComparisonPatch = (patch: BulkEditPatchInput) => {
    const res = applyBulkEditToOffers(comparisonOffers, selectedComparisonIds, products, patch, {
      kwhTariffIls,
      taxMode,
      vatRatePercent: vatRate,
      minAllowedMarginPercent: companyPricingCfg.minAllowedMarginPercent,
      energySettings: effectiveEnergySettings,
      reservedByProductId,
      lang: documentLang,
    });
    commitComparisonOffers(res.offers);
    if (res.skippedLocksNotice.length > 0) {
      showWarning(`تم التحديث مع تجاهل الأقفال: ${res.skippedLocksNotice.join(' · ')}`);
    } else {
      showToast(`تم تطبيق التعديل الجماعي على ${res.updatedCount} خيارات.`);
    }
  };

  const handleSaveComparisonOfferAsTemplate = async (offer: QuotationComparisonOffer) => {
    const saved = await saveOptionTemplate({
      name: offer.commercialName || offer.title,
      offer,
      createdBy: actorName,
    });
    showToast(`تم حفظ «${saved.name}» في مكتبة قوالب الخيارات.`);
  };

  const handleConfirmDeleteQuotation = () => {
    if (!pendingDeleteQuote) return;
    const deletedId = pendingDeleteQuote.id;
    onDeleteQuotation(deletedId);
    if (activeQuoteId === deletedId) setActiveQuoteId('');
    if (drawerQuoteId === deletedId) setDrawerQuoteId(null);
    if (compareQuoteId === deletedId) setCompareQuoteId(null);
    setPendingDeleteQuote(null);
    showToast('تم حذف عرض السعر نهائياً.');
  };

  const handleImportSolarSystem = () => {
    const sys = solarSystems.find((s) => s.id === selectedSystemId);
    if (!sys) return;
    setProjectName((prev) => prev.trim() || `${sys.name} (${sys.capacityKW} kW)`);
    const price = Number(sys.price) || 0;
    setItems((prev) => [
      ...prev,
      {
        productId: `sys-${sys.id}`,
        name: `${sys.name} — ${sys.capacityKW} kW (${sys.components.slice(0, 3).join(' + ')})`,
        qty: 1,
        price,
        costPriceSnapshot: Math.round(price * 0.78),
        sellingPriceSnapshot: price,
      },
    ]);
    setSelectedSystemId('');
    showToast(`تمت إضافة منظومة "${sys.name}" إلى بنود عرض السعر.`);
  };

  const inferWarrantyForProduct = (prod: Product): string => {
    if (prod.category === 'panels') return '12 سنة مصنعية + 25 سنة كفالة إنتاج';
    if (prod.category === 'inverters') return '5 سنوات على الانفيرتر';
    if (prod.category === 'batteries') return '5 سنوات للبطارية';
    if (prod.category === 'mounting') return '5 سنوات ضد التآكل';
    if (prod.category === 'breakers' || prod.category === 'cables') return '5 سنوات استبدال';
    return 'حسب مواصفات الوكيل';
  };

  const getStatusForProduct = (prod: Product): QuotationItem['status'] => {
    const avail = getProductAvailability(prod, reservedByProductId);
    if (avail.availableQty <= 0) return 'out_of_stock';
    if (avail.availableQty <= 20) return 'low_stock';
    return 'selected';
  };

  const handleAddProductFromPicker = (
    prod: Product,
    qtyToAdd: number,
    variant?: ProductVariant,
    overrideGroupId?: string
  ) => {
    const avail = getProductAvailability(prod, reservedByProductId);
    const qtySafe = Math.max(1, Math.floor(Number(qtyToAdd) || 1));
    const existingQty = selectedQtyByProductId[prod.id] || 0;
    if (avail.availableQty <= 0 || existingQty + qtySafe > avail.availableQty) {
      showWarning('الكمية المطلوبة أكبر من الكمية المتوفرة بالمستودع.');
      return;
    }

    const resolvedGroupId =
      overrideGroupId !== undefined ? overrideGroupId || undefined : catalogTargetGroupId || undefined;
    const costSnapshot = Number(variant?.costPrice ?? prod.costPrice ?? prod.supplierPrice ?? 0);
    const sellingSnapshot = Number(variant?.sellingPrice ?? prod.sellingPrice ?? 0);
    const variantId = variant?.id;
    const existingIndex = items.findIndex(
      (i) =>
        i.productId === prod.id &&
        (i.variantId || '') === (variantId || '') &&
        (i.groupId || '') === (resolvedGroupId || '')
    );

    recordRecentProductId(prod.id);

    if (existingIndex >= 0) {
      const updated = [...items];
      updated[existingIndex] = {
        ...updated[existingIndex],
        qty: updated[existingIndex].qty + qtySafe,
        status: 'modified',
        costPriceSnapshot: updated[existingIndex].costPriceSnapshot ?? costSnapshot,
        sellingPriceSnapshot: updated[existingIndex].sellingPriceSnapshot ?? sellingSnapshot,
      };
      setItems(updated);
    } else {
      setItems((prev) => [
        ...prev,
        {
          productId: prod.id,
          sku: variant?.sku || prod.sku,
          name: prod.brand ? `${prod.brand} - ${prod.name}` : prod.name,
          description: prod.specs || (prod.model ? `موديل ${prod.model}` : ''),
          specs: prod.specs,
          unit: prod.unit || 'قطعة',
          warranty: prod.warranty || inferWarrantyForProduct(prod),
          qty: qtySafe,
          price: sellingSnapshot,
          discountPercent: prod.defaultDiscountPercent || 0,
          costPriceSnapshot: costSnapshot,
          sellingPriceSnapshot: sellingSnapshot,
          status: getStatusForProduct(prod),
          category: prod.category,
          brand: prod.brand,
          model: prod.model,
          variantId,
          variantLabel: variant?.label,
          groupId: resolvedGroupId,
        },
      ]);
    }
    showToast(
      `تمت إضافة ${prod.name}${variant ? ` (${variant.label})` : ''} (${qtySafe}) إلى العرض.`
    );
  };

  const handleAdjustProductQty = (productId: string, delta: number, variantId?: string) => {
    const idx = items.findIndex(
      (it) => it.productId === productId && (!variantId || it.variantId === variantId)
    );
    if (idx < 0) return;
    const target = items[idx];
    const nextQty = target.qty + delta;
    if (nextQty <= 0) {
      setItems((prev) => prev.filter((_, i) => i !== idx));
      return;
    }
    const linkedProd = products.find((p) => p.id === productId);
    if (linkedProd && delta > 0) {
      const avail = getProductAvailability(linkedProd, reservedByProductId);
      const otherQty = items.reduce(
        (s, it, i) => (i !== idx && it.productId === linkedProd.id ? s + (Number(it.qty) || 0) : s),
        0
      );
      if (otherQty + nextQty > avail.availableQty) {
        showWarning('الكمية المطلوبة أكبر من الكمية المتوفرة بالمستودع.');
        return;
      }
    }
    setItems((prev) =>
      prev.map((it, i) => (i === idx ? { ...it, qty: nextQty, status: 'modified' } : it))
    );
  };

  const handleDropProductFromCatalog = (productId: string, targetGroupId?: string) => {
    const droppedProd = products.find((p) => p.id === productId);
    if (droppedProd) {
      handleAddProductFromPicker(droppedProd, 1, undefined, targetGroupId ?? '');
    }
  };

  const handleAddGroup = (title?: string): string => {
    const id = `grp-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    setGroups((prev) => [
      ...prev,
      {
        id,
        title: title?.trim() || `مجموعة ${prev.length + 1}`,
        order: prev.length,
      },
    ]);
    setCatalogTargetGroupId(id);
    return id;
  };

  const handleUpdateGroup = (groupId: string, patch: Partial<QuotationProductGroup>) => {
    setGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, ...patch } : g)));
  };

  const handleDeleteGroup = (groupId: string) => {
    setGroups((prev) =>
      prev
        .filter((g) => g.id !== groupId)
        .map((g, idx) => ({ ...g, order: idx }))
    );
    setItems((prev) =>
      prev.map((it) => (it.groupId === groupId ? { ...it, groupId: undefined } : it))
    );
    if (catalogTargetGroupId === groupId) setCatalogTargetGroupId('');
    showToast('تم حذف المجموعة ونقل بنودها إلى البنود العامة.');
  };

  const handleDuplicateGroup = (groupId: string) => {
    const source = groups.find((g) => g.id === groupId);
    if (!source) return;
    const newGroupId = `grp-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    setGroups((prev) => [
      ...prev,
      {
        ...source,
        id: newGroupId,
        title: `${source.title} (نسخة)`,
        order: prev.length,
      },
    ]);
    const clonedItems = items
      .filter((it) => it.groupId === groupId)
      .map((it) => ({ ...it, groupId: newGroupId }));
    if (clonedItems.length > 0) {
      setItems((prev) => [...prev, ...clonedItems]);
    }
    showToast(`تم تكرار المجموعة «${source.title}».`);
  };

  const handleMoveGroup = (groupId: string, dir: -1 | 1) => {
    setGroups((prev) => {
      const sorted = [...prev].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      const idx = sorted.findIndex((g) => g.id === groupId);
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= sorted.length) return prev;
      const tmp = sorted[idx];
      sorted[idx] = sorted[target];
      sorted[target] = tmp;
      return sorted.map((g, i) => ({ ...g, order: i }));
    });
  };

  const handleDuplicateItem = (idx: number) => {
    const src = items[idx];
    if (!src) return;
    setItems((prev) => {
      const next = [...prev];
      next.splice(idx + 1, 0, { ...src });
      return next;
    });
    showToast(`تم تكرار البند «${src.name}».`);
  };

  const handleReorderItemTo = (fromIdx: number, toIdx: number, targetGroupId?: string) => {
    setItems((prev) => {
      if (fromIdx < 0 || fromIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      const updatedMoved =
        targetGroupId !== undefined
          ? { ...moved, groupId: targetGroupId || undefined }
          : moved;
      const clampedTo = Math.max(0, Math.min(next.length, toIdx > fromIdx ? toIdx - 1 : toIdx));
      next.splice(clampedTo, 0, updatedMoved);
      return next;
    });
  };

  const handleApplyTemplateBundle = (bundle: QuotationTemplateBundle) => {
    const inst = instantiateQuotationBundle(bundle, products, reservedByProductId);
    setGroups(inst.groups);
    setItems(inst.items);
    if (inst.extraCharges) {
      setExtraCharges(inst.extraCharges);
    }
    setTaxMode(inst.taxMode ?? 'inclusive');
    setDiscountIls(inst.discount ?? 0);
    if (inst.paymentTerms) setPaymentTerms(inst.paymentTerms);
    if (inst.deliveryTerms) setDeliveryTerms(inst.deliveryTerms);
    if (inst.warrantyTerms) setWarrantyTerms(inst.warrantyTerms);
    if (inst.notes) setNotes(inst.notes);
    if (inst.defaultProjectName || bundle.name) {
      setProjectName((prev) => (prev.trim() ? prev : inst.defaultProjectName || bundle.name));
    }
    if (inst.systemDescription) {
      setSystemDescription((prev) => (prev.trim() ? prev : inst.systemDescription || ''));
    }
    setPricingMode('sell_prices');
    setIsComparisonOffer(false);
    setCatalogTargetGroupId(inst.groups[0]?.id || '');
    setMobileCatalogOpen(false);
    const shortageCount = inst.items.filter(
      (it) => it.status === 'out_of_stock' || it.status === 'low_stock'
    ).length;
    showToast(
      shortageCount > 0
        ? `تم تطبيق قالب «${bundle.name}» (${inst.groups.length} مجموعات، ${inst.items.length} بنود) — تنبيه: ${shortageCount} أصناف كميتها أعلى من المتاح حالياً بالمستودع.`
        : `تم تطبيق قالب «${bundle.name}» (${inst.groups.length} مجموعات، ${inst.items.length} بنود).`
    );
  };

  const handleSwapItemProduct = (idx: number, newProductId: string) => {
    const prod = products.find((p) => p.id === newProductId);
    if (!prod) return;
    const avail = getProductAvailability(prod, reservedByProductId);
    const currentItem = items[idx];
    if (!currentItem) return;
    const targetQty = Math.max(1, Number(currentItem.qty) || 1);
    const otherQtyForProd = items.reduce(
      (s, it, i) => (i !== idx && it.productId === prod.id ? s + (Number(it.qty) || 0) : s),
      0
    );
    if (avail.availableQty <= 0 || otherQtyForProd + targetQty > avail.availableQty) {
      showWarning('الكمية المطلوبة أكبر من الكمية المتوفرة بالمستودع.');
      return;
    }

    const costSnapshot = Number(prod.costPrice || prod.supplierPrice || 0);
    const sellingSnapshot = Number(prod.sellingPrice || 0);
    setItems((prev) =>
      prev.map((it, i) =>
        i === idx
          ? {
              ...it,
              productId: prod.id,
              sku: prod.sku,
              name: prod.brand ? `${prod.brand} - ${prod.name}` : prod.name,
              description: prod.specs || (prod.model ? `موديل ${prod.model}` : ''),
              specs: prod.specs,
              unit: prod.unit || 'قطعة',
              warranty: prod.warranty || inferWarrantyForProduct(prod),
              price: sellingSnapshot,
              discountPercent: prod.defaultDiscountPercent || 0,
              costPriceSnapshot: costSnapshot,
              sellingPriceSnapshot: sellingSnapshot,
              status: 'modified',
              category: prod.category,
              brand: prod.brand,
              model: prod.model,
            }
          : it
      )
    );
    showToast(`تم تبديل الصنف إلى ${prod.name}.`);
  };

  const handleAddCustomItem = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customName.trim();
    if (!trimmed) return;
    const priceIls = convertToIls(Math.max(0, Number(customPriceDisplay) || 0));
    const costIls = convertToIls(Math.max(0, Number(customCostDisplay) || 0));
    const resolvedGroupId = customTargetGroupId || catalogTargetGroupId || undefined;
    setItems((prev) => [
      ...prev,
      {
        productId: `custom-${Date.now()}`,
        name: trimmed,
        description: customDescription.trim() || undefined,
        unit: customUnit.trim() || 'قطعة',
        warranty: customWarranty.trim() || 'حسب المواصفات المعتمدة',
        qty: Math.max(1, Number(customQty) || 1),
        price: priceIls,
        costPriceSnapshot: costIls > 0 ? costIls : Math.round(priceIls * 0.78),
        sellingPriceSnapshot: priceIls,
        status: 'selected',
        isCustom: true,
        groupId: resolvedGroupId,
      },
    ]);
    setCustomName('');
    setCustomDescription('');
    setCustomUnit('قطعة');
    setCustomWarranty('حسب مواصفات الوكيل');
    setCustomQty(1);
    setCustomFormOpen(false);
    setCustomTargetGroupId('');
    showToast(`تمت إضافة البند «${trimmed}».`);
  };

  const handleUpdateItem = (idx: number, patch: Partial<QuotationItem>) => {
    const target = items[idx];
    if (!target) return;
    if (typeof patch.qty === 'number') {
      const nextQty = Math.max(1, Math.floor(patch.qty) || 1);
      const linkedProd = products.find((p) => p.id === target.productId);
      if (linkedProd) {
        const avail = getProductAvailability(linkedProd, reservedByProductId);
        const otherQty = items.reduce(
          (s, it, i) => (i !== idx && it.productId === linkedProd.id ? s + (Number(it.qty) || 0) : s),
          0
        );
        if (otherQty + nextQty > avail.availableQty) {
          showWarning('الكمية المطلوبة أكبر من الكمية المتوفرة بالمستودع.');
          return;
        }
      }
      patch = { ...patch, qty: nextQty, status: 'modified' };
    } else if (
      typeof patch.price === 'number' ||
      typeof patch.costPriceSnapshot === 'number' ||
      typeof patch.name === 'string'
    ) {
      patch = { ...patch, status: 'modified' };
    }
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
    setPendingDeleteItemIndex(null);
  };

  const handleMoveItem = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= items.length) return;
    setItems((prev) => {
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[target];
      next[target] = temp;
      return next;
    });
  };

  const buildQuotationWaTextFor = (q: SavedQuotation) => {
    if (q.isComparisonOffer && q.comparisonOffers && q.comparisonOffers.length > 0) {
      const offerLines = q.comparisonOffers
        .map((o, idx) => {
          const rec = o.isRecommended ? ' ⭐ (الموصى به)' : '';
          const batMeta = normalizeOfferBatteries(o);
          const storage = batMeta.totalKwh > 0 ? `تخزين ${batMeta.qtyCapTextAr}` : 'بدون بطاريات';
          return [
            `${idx + 1}. *${o.label}: ${o.title}*${rec}`,
            `   • القدرة: ${o.capacityKw} kWp (${o.panelCount} لوح) · ${storage}`,
            `   • الانفيرتر: ${o.inverterLabel}`,
            `   • *السعر النهائي: ${formatMoney(o.finalPriceIls)}*`,
          ].join('\n');
        })
        .join('\n\n');

      return [
        `*${settings.companyNameAr}* — عرض مقارنة أنظمة (${q.quotationNumber} · V${q.currentVersion || 1})`,
        `إلى السادة: ${q.clientName}`,
        q.clientPhone ? `هاتف: ${q.clientPhone}` : '',
        q.clientAddress ? `الموقع: ${q.clientAddress}` : '',
        q.projectName ? `المشروع: ${q.projectName}` : '',
        `---`,
        offerLines,
        `---`,
        `صالح لمدة ${q.validityDays} يوماً من تاريخ ${q.date}`,
      ]
        .filter(Boolean)
        .join('\n');
    }

    const sum = summarizeQuotationSystem(q, products, vatRate);
    const showPrices = Boolean(q.showItemPrices);
    const beforeDiscountPrice = resolveQuotationFinancials(
      { ...q, discount: 0 },
      vatRate
    ).finalTotal;
    const effectiveDiscount = Math.max(0, Math.round(beforeDiscountPrice - sum.finalPrice));
    const lines = q.items
      .map((it, idx) =>
        showPrices
          ? `${idx + 1}. ${it.name} — الكمية: ${it.qty} × ${formatMoney(it.price)}`
          : `${idx + 1}. ${it.name} — الكمية: ${it.qty}${it.warranty ? ` (الكفالة: ${it.warranty})` : ''}`
      )
      .join('\n');
    return [
      `*${settings.companyNameAr}* — عرض سعر (${q.quotationNumber} · V${q.currentVersion || 1})`,
      `إلى السادة: ${q.clientName}`,
      q.clientPhone ? `هاتف: ${q.clientPhone}` : '',
      q.clientAddress ? `الموقع: ${q.clientAddress}` : '',
      q.projectName ? `المشروع: ${q.projectName}` : '',
      `---`,
      lines,
      `---`,
      effectiveDiscount > 0 ? `السعر قبل الخصم: ${formatMoney(beforeDiscountPrice)}` : '',
      effectiveDiscount > 0 ? `الخصم: -${formatMoney(effectiveDiscount)}` : '',
      effectiveDiscount > 0
        ? `*السعر النهائي: ${formatMoney(sum.finalPrice)}*`
        : `*المجموع النهائي المطلوب: ${formatMoney(sum.finalPrice)}*`,
      `صالح لمدة ${q.validityDays} يوماً من تاريخ ${q.date}`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const buildMailtoUrlFor = (q: SavedQuotation) => {
    const subject = encodeURIComponent(
      `عرض سعر (${q.quotationNumber} V${q.currentVersion || 1}) — ${settings.companyNameAr}`
    );
    const body = encodeURIComponent(buildQuotationWaTextFor(q).replace(/\*/g, ''));
    const toEmail = q.clientEmail ? encodeURIComponent(q.clientEmail) : '';
    return `mailto:${toEmail}?subject=${subject}&body=${body}`;
  };

  const handleExportQuotationPdf = async (q: SavedQuotation) => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    setPdfRenderQuote(q);
    await new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve, 140)));
    try {
      const safeName = (q.clientName || q.quotationNumber || 'quotation').replace(
        /[^\u0600-\u06FFa-zA-Z0-9_-]+/g,
        '_'
      );
      await exportA4PagesToPdf(
        pdfExportRef.current,
        `عرض_سعر_${q.quotationNumber}_V${q.currentVersion || 1}_${safeName}.pdf`,
        { pageSelector: '.official-a4-page' }
      );
      showToast(`تم تصدير PDF لعرض السعر ${q.quotationNumber} (V${q.currentVersion || 1}).`);
    } catch (err) {
      showWarning(err instanceof Error ? err.message : 'تعذر تصدير عرض السعر كملف PDF.');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrintQuotation = (q: SavedQuotation) => {
    setPrintRenderQuote(q);
    requestAnimationFrame(() => {
      setTimeout(() => window.print(), 120);
    });
  };

  const activePdfQuote = pdfRenderQuote || previewModalQuote || buildCurrentQuoteSnapshot();
  const activePrintQuote = printRenderQuote || previewModalQuote || buildCurrentQuoteSnapshot();

  const marginToneClass =
    builderProfitMargin >= 15
      ? 'text-emerald-400'
      : builderProfitMargin >= 5
        ? 'text-amber-400'
        : 'text-rose-400';

  return (
    <div
      className="space-y-4"
      onClick={() => {
        if (openMenuQuoteId) setOpenMenuQuoteId(null);
        if (builderMoreMenuOpen) setBuilderMoreMenuOpen(false);
      }}
    >
      {/* Top KPI Strip (Shown on Kanban / Cards / Archive, hidden inside focused Builder Studio) */}
      {quoteSubView !== 'builder' && (
        <div className="no-print grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
            <div className="text-[11px] text-slate-400">إجمالي العروض</div>
            <div className="text-2xl font-black font-mono tabular-nums text-white mt-1">
              {dashboardKpis.totalCount}
            </div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
            <div className="text-[11px] text-amber-300">قيد التفاوض</div>
            <div className="text-2xl font-black font-mono tabular-nums text-amber-400 mt-1">
              {dashboardKpis.negotiationCount}
            </div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
            <div className="text-[11px] text-emerald-300">مقبولة</div>
            <div className="text-2xl font-black font-mono tabular-nums text-emerald-400 mt-1">
              {dashboardKpis.acceptedCount}
            </div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
            <div className="text-[11px] text-rose-300">مرفوضة</div>
            <div className="text-2xl font-black font-mono tabular-nums text-rose-400 mt-1">
              {dashboardKpis.rejectedCount}
            </div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
            <div className="text-[11px] text-slate-300">إجمالي قيمة العروض</div>
            <div className="text-lg font-black font-mono tabular-nums text-amber-400 mt-1 truncate">
              {formatMoney(dashboardKpis.totalValueIls)}
            </div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5">
            <div className="text-[11px] text-sky-300">
              محوّلة لعقود ({dashboardKpis.convertedCount})
            </div>
            <div className="text-lg font-black font-mono tabular-nums text-sky-400 mt-1 truncate">
              {formatMoney(dashboardKpis.convertedValueIls)}
            </div>
          </div>
        </div>
      )}

      {/* Main Header & Sub-Navigation */}
      <div className="no-print bg-slate-900 p-4 rounded-2xl border border-slate-800 space-y-3">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-black text-white flex items-center gap-2">
              <FileText className="w-5 h-5 text-amber-400 shrink-0" />
              <span>إدارة عروض الأسعار</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              جهّز عرض سعر لنظام واحد أو مقارنة أنظمة خلال ثوانٍ، مع تحديث فوري للتسعير والأرباح وملف PDF الرسمي.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setQuickModalOpen(true)}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <Zap className="w-4 h-4" />
              <span>عرض سريع (30 ثانية)</span>
            </button>
            <button
              type="button"
              onClick={() => setNewQuotePromptOpen(true)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <FilePlus2 className="w-4 h-4 text-amber-400" />
              <span>إنشاء بالمحرر</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs + Board Filters */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-slate-800">
          <div className="inline-flex flex-wrap bg-slate-950 border border-slate-800 rounded-xl p-1 gap-1 w-fit">
            <button
              type="button"
              onClick={() => setQuoteSubView('kanban')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${
                quoteSubView === 'kanban'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" />
              <span>لوحة المتابعة ({dashboardKpis.totalCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setQuoteSubView('cards')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${
                quoteSubView === 'cards'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>البطاقات</span>
            </button>
            <button
              type="button"
              onClick={() => setQuoteSubView('builder')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${
                quoteSubView === 'builder'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                استوديو المحرر {activeQuoteId ? `(${quotationNumber} · V${currentVersion})` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setQuoteSubView('archive')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${
                quoteSubView === 'archive'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>الأرشيف ({dashboardKpis.archivedCount})</span>
            </button>
          </div>

          {quoteSubView !== 'builder' && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative min-w-[220px] flex-1 sm:flex-initial">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={savedSearch}
                  onChange={(e) => setSavedSearch(e.target.value)}
                  placeholder="بحث بالاسم، الهاتف، الموقع، الرقم..."
                  className="w-full min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl pr-9 pl-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              {quoteSubView === 'cards' && (
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | NormalizedQuotationStatus)}
                  className="min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white"
                >
                  <option value="all">كل الحالات</option>
                  {KANBAN_COLUMNS.map((st) => (
                    <option key={st} value={st}>
                      {QUOTATION_STATUS_META[st].label}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value as 'all' | 'today' | '7d' | '30d')}
                className="min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white"
              >
                <option value="all">كل التواريخ</option>
                <option value="today">اليوم</option>
                <option value="7d">آخر 7 أيام</option>
                <option value="30d">آخر 30 يوماً</option>
              </select>

              <select
                value={engineerFilter}
                onChange={(e) => setEngineerFilter(e.target.value)}
                className="min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white"
              >
                <option value="all">كل المهندسين</option>
                {availableEngineers.map((eng) => (
                  <option key={eng} value={eng}>
                    {eng}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {shareToast && (
        <div className="no-print px-4 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{shareToast}</span>
        </div>
      )}

      {transitionWarning && (
        <div className="no-print px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
          <span>{transitionWarning}</span>
        </div>
      )}

      {/* VIEW 1: KANBAN BOARD */}
      {quoteSubView === 'kanban' && (
        <div className="no-print overflow-x-auto pb-3">
          <div className="grid grid-flow-col auto-cols-[minmax(285px,1fr)] gap-3 min-w-full">
            {KANBAN_COLUMNS.map((colKey) => {
              const meta = QUOTATION_STATUS_META[colKey];
              const colQuotes = filteredQuotations.filter(
                (q) => getEffectiveQuotationStatus(q) === colKey
              );
              const colSum = colQuotes.reduce(
                (s, q) => s + summarizeQuotationSystem(q, products, vatRate).finalPrice,
                0
              );
              const isDropActive = dragOverCol === colKey;

              return (
                <div
                  key={colKey}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverCol !== colKey) setDragOverCol(colKey);
                  }}
                  onDragLeave={() => {
                    if (dragOverCol === colKey) setDragOverCol(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverCol(null);
                    const qId = draggingQuoteId || e.dataTransfer.getData('text/plain');
                    setDraggingQuoteId(null);
                    const dragged = normalizedQuotations.find((x) => x.id === qId);
                    if (dragged) {
                      handleTransitionStatus(dragged, colKey, true);
                    }
                  }}
                  className={`rounded-2xl border bg-slate-900/90 flex flex-col max-h-[75vh] transition ${
                    isDropActive ? 'border-amber-500 ring-2 ring-amber-500/30' : 'border-slate-800'
                  }`}
                >
                  <div className={`p-3 border-b rounded-t-2xl ${meta.columnHeaderClass}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-xs">{meta.label}</span>
                      <span className="font-mono text-xs font-black tabular-nums px-2 py-0.5 rounded-md bg-slate-950/60 border border-slate-800">
                        {colQuotes.length}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono tabular-nums opacity-85 mt-1">
                      {formatMoney(colSum)}
                    </div>
                  </div>

                  <div className="p-2.5 space-y-2.5 overflow-y-auto flex-1">
                    {colQuotes.length === 0 ? (
                      <div className="text-center py-8 px-2 text-[11px] text-slate-500 border border-dashed border-slate-800 rounded-xl">
                        اسحب بطاقة إلى هنا أو أنشئ عرضاً جديداً
                      </div>
                    ) : (
                      colQuotes.map((sq) => {
                        const sys = summarizeQuotationSystem(sq, products, vatRate);
                        const verNo = sq.currentVersion || 1;
                        const menuOpen = openMenuQuoteId === sq.id;

                        return (
                          <div
                            key={sq.id}
                            draggable
                            onDragStart={(e) => {
                              setDraggingQuoteId(sq.id);
                              e.dataTransfer.setData('text/plain', sq.id);
                            }}
                            onDragEnd={() => {
                              setDraggingQuoteId(null);
                              setDragOverCol(null);
                            }}
                            onClick={() => setDrawerQuoteId(sq.id)}
                            className={`relative p-3.5 rounded-xl border bg-slate-950/90 hover:border-amber-500/50 cursor-pointer space-y-2.5 transition ${
                              draggingQuoteId === sq.id
                                ? 'opacity-50 border-amber-500'
                                : 'border-slate-800'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-[11px] text-slate-400 font-mono tabular-nums flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-amber-400">{sq.quotationNumber}</span>
                                  <span>·</span>
                                  <span>V{verNo}</span>
                                  {sq.isComparisonOffer && (sq.comparisonOffers?.length || 0) > 0 && (
                                    <>
                                      <span>·</span>
                                      <span className="font-sans font-bold text-amber-300">
                                        مقارنة ({sq.comparisonOffers?.length})
                                      </span>
                                    </>
                                  )}
                                </div>
                                <h4 className="font-black text-white text-sm truncate mt-1">
                                  {sq.clientName}
                                </h4>
                              </div>

                              <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
                                <button
                                  type="button"
                                  aria-label="المزيد من الإجراءات"
                                  onClick={() => setOpenMenuQuoteId(menuOpen ? null : sq.id)}
                                  className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white"
                                >
                                  <MoreVertical className="w-4 h-4" />
                                </button>
                                {menuOpen && (
                                  <div className="absolute left-0 top-8 z-30 w-44 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-1.5 text-xs space-y-0.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuQuoteId(null);
                                        setPreviewModalQuote(sq);
                                      }}
                                      className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-sky-300 flex items-center gap-2"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>معاينة التقرير الرسمي</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleLoadQuotationIntoBuilder(sq)}
                                      className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-amber-300 font-bold flex items-center gap-2"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                      <span>فتح في المحرر</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuQuoteId(null);
                                        handlePrintQuotation(sq);
                                      }}
                                      className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-slate-200 flex items-center gap-2"
                                    >
                                      <Printer className="w-3.5 h-3.5 text-amber-400" />
                                      <span>طباعة مباشرة</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuQuoteId(null);
                                        setNewVersionTargetQuote(sq);
                                        setNewVersionReason('تعديل بعد التفاوض مع العميل');
                                      }}
                                      className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-indigo-300 flex items-center gap-2"
                                    >
                                      <PlusCircle className="w-3.5 h-3.5" />
                                      <span>نسخة جديدة V{verNo + 1}</span>
                                    </button>
                                    {(sq.versions?.length || 0) >= 2 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setOpenMenuQuoteId(null);
                                          setCompareQuoteId(sq.id);
                                        }}
                                        className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-sky-300 flex items-center gap-2"
                                      >
                                        <GitCompare className="w-3.5 h-3.5" />
                                        <span>مقارنة النسخ</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleDuplicateQuotation(sq)}
                                      className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-teal-300 flex items-center gap-2"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                      <span>نسخ عرض السعر</span>
                                    </button>
                                    {onConvertToContract && (
                                      <button
                                        type="button"
                                        disabled={normalizeQuotationStatus(sq.status) !== 'accepted'}
                                        onClick={() => {
                                          setOpenMenuQuoteId(null);
                                          if (normalizeQuotationStatus(sq.status) === 'accepted') {
                                            setPendingConvertQuote({ quote: sq });
                                          } else {
                                            showWarning('يجب تغيير حالة العرض إلى «مقبول» قبل التحويل إلى عقد رسمي.');
                                          }
                                        }}
                                        className={`w-full text-right px-2.5 py-1.5 rounded-lg flex items-center gap-2 ${
                                          normalizeQuotationStatus(sq.status) === 'accepted'
                                            ? 'hover:bg-slate-800 text-sky-400 font-bold'
                                            : 'text-slate-500 cursor-not-allowed opacity-60'
                                        }`}
                                      >
                                        <FileSignature className="w-3.5 h-3.5" />
                                        <span>
                                          {normalizeQuotationStatus(sq.status) === 'converted'
                                            ? 'محول لعقد مسبقاً'
                                            : 'تحويل لعقد'}
                                        </span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => handleArchiveToggle(sq)}
                                      className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-slate-800 text-slate-300 flex items-center gap-2"
                                    >
                                      <Archive className="w-3.5 h-3.5" />
                                      <span>أرشفة</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuQuoteId(null);
                                        setPendingDeleteQuote(sq);
                                      }}
                                      className="w-full text-right px-2.5 py-1.5 rounded-lg hover:bg-rose-500/15 text-rose-400 flex items-center gap-2"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>حذف</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>

                            {(sq.clientPhone || sq.clientAddress) && (
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                                {sq.clientPhone && (
                                  <span className="inline-flex items-center gap-1 font-mono tabular-nums" dir="ltr">
                                    <Phone className="w-3 h-3 text-sky-400" />
                                    {sq.clientPhone}
                                  </span>
                                )}
                                {sq.clientAddress && (
                                  <span className="inline-flex items-center gap-1 truncate max-w-[140px]">
                                    <MapPin className="w-3 h-3 text-amber-400 shrink-0" />
                                    {sq.clientAddress}
                                  </span>
                                )}
                              </div>
                            )}

                            <div className="border-t border-b border-slate-800/80 py-2 space-y-1 text-[11px] text-slate-300">
                              <div className="flex items-center justify-between">
                                <span className="text-slate-400">القدرة / الألواح:</span>
                                <span className="font-mono font-bold tabular-nums">
                                  {sys.totalKwp > 0 ? `${sys.totalKwp} kWp` : '—'} · {sys.panelCount} لوح
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-400 shrink-0">الانفيرتر:</span>
                                <span className="font-semibold truncate" title={sys.inverterLabel}>
                                  {sys.inverterLabel}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-400 shrink-0">التخزين:</span>
                                <span className="font-mono font-semibold tabular-nums text-left truncate">
                                  {sys.totalBatteryKwh > 0
                                    ? sys.batteryQtyCapText || `${sys.batteryCount} × ${sys.batteryUnitKwh} kWh = ${sys.totalBatteryKwh} kWh`
                                    : 'بدون'}
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-xs">
                              <div>
                                <div className="font-mono font-black text-amber-400 tabular-nums text-sm">
                                  {formatMoney(sys.finalPrice)}
                                </div>
                                {canViewFinancials && (
                                  <div className="text-[11px] text-emerald-400 font-mono tabular-nums flex items-center gap-1">
                                    <TrendingUp className="w-3 h-3" />
                                    ربح: {formatMoney(sys.profit)}
                                  </div>
                                )}
                              </div>
                              <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                                {(sq.updatedAt || sq.date).split('T')[0]}
                              </span>
                            </div>

                            <div
                              className="grid grid-cols-3 gap-1.5 pt-1 text-[11px]"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => handleLoadQuotationIntoBuilder(sq)}
                                className="min-h-[34px] py-1 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold text-center transition whitespace-nowrap"
                              >
                                تعديل
                              </button>
                              <button
                                type="button"
                                disabled={isExportingPdf}
                                onClick={() => void handleExportQuotationPdf(sq)}
                                className="min-h-[34px] py-1 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-300 font-bold text-center transition whitespace-nowrap"
                              >
                                PDF
                              </button>
                              <button
                                type="button"
                                onClick={() => setDrawerQuoteId(sq.id)}
                                className="min-h-[34px] py-1 px-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-center transition whitespace-nowrap"
                              >
                                عرض
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW 2 & 4: CARDS GRID OR ARCHIVE */}
      {(quoteSubView === 'cards' || quoteSubView === 'archive') && (
        <div className="no-print bg-slate-900/95 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
          {filteredQuotations.length === 0 ? (
            <div className="text-center py-12 space-y-3">
              <p className="text-xs text-slate-400">
                {quoteSubView === 'archive'
                  ? 'الأرشيف فارغ حالياً.'
                  : 'لا توجد عروض مطابقة لمعايير البحث. يمكنك إنشاء عرض سعر جديد خلال ثوانٍ.'}
              </p>
              {quoteSubView !== 'archive' && (
                <button
                  type="button"
                  onClick={() => setQuickModalOpen(true)}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-black hover:bg-amber-400 inline-flex items-center gap-1.5"
                >
                  <Zap className="w-4 h-4" /> إنشاء عرض سعر سريع
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredQuotations.map((sq) => {
                const statusKey = getEffectiveQuotationStatus(sq);
                const statusMeta = QUOTATION_STATUS_META[statusKey];
                const sys = summarizeQuotationSystem(sq, products, vatRate);
                const verNo = sq.currentVersion || 1;

                return (
                  <div
                    key={sq.id}
                    onClick={() => setDrawerQuoteId(sq.id)}
                    className="p-4 rounded-2xl border border-slate-800 hover:border-amber-500/45 bg-slate-950/80 text-xs flex flex-col justify-between gap-3.5 cursor-pointer transition"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] font-mono tabular-nums text-slate-400 flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-amber-400">{sq.quotationNumber}</span>
                            <span>·</span>
                            <span>V{verNo}</span>
                            {sq.isComparisonOffer && (sq.comparisonOffers?.length || 0) > 0 && (
                              <>
                                <span>·</span>
                                <span className="font-sans font-bold text-amber-300">
                                  مقارنة {sq.comparisonOffers?.length} أنظمة
                                </span>
                              </>
                            )}
                          </div>
                          <h4 className="font-black text-white text-base mt-0.5 truncate">{sq.clientName}</h4>
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                            {sq.projectName || 'بدون عنوان مشروع'}
                          </p>
                        </div>
                        <span className={`px-2.5 py-1 rounded-md text-[10px] font-bold border shrink-0 ${statusMeta.badgeClass}`}>
                          {statusMeta.label}
                        </span>
                      </div>

                      <div className={`grid ${canViewFinancials ? 'grid-cols-2' : 'grid-cols-1'} gap-2 bg-slate-900/90 border border-slate-800 rounded-xl p-2.5`}>
                        <div>
                          <span className="text-[10px] text-slate-400 block">السعر النهائي</span>
                          <span className="font-mono font-black text-amber-400 text-sm tabular-nums">
                            {formatMoney(sys.finalPrice)}
                          </span>
                        </div>
                        {canViewFinancials && (
                          <div>
                            <span className="text-[10px] text-slate-400 block">الربح التقديري</span>
                            <span className="font-mono font-bold text-emerald-400 tabular-nums">
                              {formatMoney(sys.profit)}
                            </span>
                          </div>
                        )}
                      </div>

                      <div
                        className="flex items-center justify-between gap-2 text-[11px] text-slate-400"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <span className="font-mono tabular-nums">
                          {sys.totalKwp > 0 ? `${sys.totalKwp} kWp` : `${sys.panelCount} لوح`} · {sq.date}
                        </span>
                        <select
                          value={statusKey}
                          onChange={(e) =>
                            handleTransitionStatus(sq, e.target.value as NormalizedQuotationStatus, false)
                          }
                          aria-label="تغيير حالة العرض"
                          className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[10px] text-slate-200"
                        >
                          {KANBAN_COLUMNS.map((st) => (
                            <option key={st} value={st}>
                              {QUOTATION_STATUS_META[st].label}
                            </option>
                          ))}
                          <option value="cancelled">ملغي</option>
                        </select>
                      </div>
                    </div>

                    <div
                      className="space-y-2 pt-2.5 border-t border-slate-800"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="grid grid-cols-3 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDrawerQuoteId(sq.id)}
                          className="min-h-[36px] py-1.5 px-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold flex items-center justify-center gap-1 transition whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" /> عرض
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLoadQuotationIntoBuilder(sq)}
                          className="min-h-[36px] py-1.5 px-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center justify-center gap-1 transition whitespace-nowrap"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> تعديل
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteQuote(sq)}
                          className="min-h-[36px] py-1.5 px-2 rounded-xl bg-red-500/10 hover:bg-red-500/20 border border-red-500/25 text-red-400 font-bold flex items-center justify-center gap-1 transition whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> حذف
                        </button>
                      </div>

                      <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 sm:gap-1 text-[11px]">
                        <button
                          type="button"
                          onClick={() => handleDuplicateQuotation(sq)}
                          className="min-h-[38px] sm:min-h-[34px] py-1 px-1 rounded-lg bg-slate-900 border border-slate-800 hover:border-teal-500/40 text-teal-300 font-bold flex items-center justify-center transition"
                          title="نسخ العرض"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        {onConvertToContract ? (
                          <button
                            type="button"
                            disabled={statusKey !== 'accepted'}
                            onClick={() => {
                              if (statusKey === 'accepted') {
                                setPendingConvertQuote({ quote: sq });
                              } else {
                                showWarning('يجب أن تكون حالة العرض «مقبول» قبل التحويل لعقد رسمي.');
                              }
                            }}
                            className={`min-h-[38px] sm:min-h-[34px] py-1 px-1 rounded-lg border font-bold flex items-center justify-center transition ${
                              statusKey === 'accepted'
                                ? 'bg-sky-500/15 border-sky-500/30 hover:bg-sky-500/25 text-sky-300'
                                : 'bg-slate-900 border-slate-800 text-slate-600 cursor-not-allowed opacity-60'
                            }`}
                            title={
                              statusKey === 'accepted'
                                ? 'تحويل إلى عقد'
                                : 'التحويل يتطلب حالة «مقبول» أولاً'
                            }
                          >
                            <FileSignature className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span />
                        )}
                        <button
                          type="button"
                          disabled={isExportingPdf}
                          onClick={() => void handleExportQuotationPdf(sq)}
                          className="min-h-[38px] sm:min-h-[34px] py-1 px-1 rounded-lg bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/20 text-amber-300 font-bold flex items-center justify-center transition"
                          title="PDF"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                        </button>
                        <a
                          href={buildWhatsAppUrl(sq.clientPhone || '', buildQuotationWaTextFor(sq))}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[38px] sm:min-h-[34px] py-1 px-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 hover:bg-emerald-500/25 text-emerald-300 font-bold flex items-center justify-center transition"
                          title="واتساب"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleArchiveToggle(sq)}
                          className="min-h-[38px] sm:min-h-[34px] py-1 px-1 rounded-lg bg-slate-900 border border-slate-800 hover:border-slate-600 text-slate-300 font-bold flex items-center justify-center transition"
                          title={sq.isArchived ? 'استعادة من الأرشيف' : 'أرشفة'}
                        >
                          {sq.isArchived ? (
                            <ArchiveRestore className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Archive className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: UNIFIED LIVE ERP QUOTATION STUDIO */}
      {quoteSubView === 'builder' && (
        <div className="no-print space-y-3 pb-40 md:pb-6">
          {/* Autosaved Draft Restore Banner */}
          {restorableDraft && !activeQuoteId && (
            <div className="bg-sky-950/50 border border-sky-500/40 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-sky-100">
                <RotateCcw className="w-4 h-4 text-sky-400 shrink-0" />
                <span>
                  توجد مسودة غير محفوظة من جلسة سابقة
                  {restorableDraft.clientName ? ` (${restorableDraft.clientName})` : ''} —{' '}
                  <strong className="font-mono text-sky-300">
                    {restorableDraft.items?.length || 0} بنود
                  </strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleRestoreBuilderDraft(restorableDraft)}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-black"
                >
                  استعادة المسودة
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearQuotationBuilderDraft();
                    setRestorableDraft(null);
                  }}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
                >
                  تجاهل
                </button>
              </div>
            </div>
          )}

          {/* Focused Studio Header Bar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setQuoteSubView('kanban')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                <ArrowRight className="w-4 h-4" />
                <span>اللوحة</span>
              </button>

              <div className="flex items-center gap-1.5 font-mono tabular-nums px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800">
                <span className="font-black text-amber-400 text-sm">{quotationNumber}</span>
                <span className="text-slate-600">·</span>
                <span className="font-bold text-slate-200">V{currentVersion}</span>
              </div>

              <select
                value={quoteStatus}
                onChange={(e) => setQuoteStatus(e.target.value as NormalizedQuotationStatus)}
                aria-label="حالة العرض"
                className="min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1 text-xs font-bold text-white"
              >
                {KANBAN_COLUMNS.map((st) => (
                  <option key={st} value={st}>
                    {QUOTATION_STATUS_META[st].label}
                  </option>
                ))}
                <option value="cancelled">ملغي</option>
              </select>

              {/* Inline Currency & Locked FX Switcher */}
              <div className="inline-flex items-center bg-slate-950 border border-slate-700 rounded-xl px-2 py-1 gap-1.5">
                <select
                  value={quoteCurrency}
                  onChange={(e) => {
                    const nextCur = e.target.value as 'ILS' | 'USD' | 'JOD';
                    const liveRate =
                      nextCur === 'ILS' ? 1 : getCurrencyExchangeRateToIls(nextCur, settings);
                    setQuoteCurrency(nextCur);
                    setQuoteExchangeRate(liveRate);
                    setLockedExchangeRate(liveRate);
                  }}
                  aria-label="عملة العرض"
                  className="bg-transparent text-amber-300 font-mono font-bold text-xs focus:outline-none"
                >
                  <option value="ILS" className="bg-slate-900">ILS ₪</option>
                  <option value="USD" className="bg-slate-900">USD $</option>
                  <option value="JOD" className="bg-slate-900">JOD د.أ</option>
                </select>
                {quoteCurrency !== 'ILS' && (
                  <>
                    <input
                      type="number"
                      min={0.01}
                      step="0.01"
                      value={quoteExchangeRate}
                      onChange={(e) => {
                        const r = Math.max(0.01, Number(e.target.value) || 1);
                        setQuoteExchangeRate(r);
                        setLockedExchangeRate(r);
                      }}
                      title="سعر الصرف المثبت للعرض مقابل الشيكل"
                      className="w-14 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-[11px] font-mono text-white text-center"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const latest = getCurrencyExchangeRateToIls(quoteCurrency, settings);
                        setQuoteExchangeRate(latest);
                        setLockedExchangeRate(latest);
                        showToast(`تم تحديث سعر الصرف المثبت إلى ${latest} ₪.`);
                      }}
                      title="تحديث سعر الصرف من الإعدادات"
                      className="p-1 rounded bg-slate-800 hover:bg-[#2457C5] text-sky-300 hover:text-white transition"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                  </>
                )}
              </div>

              {/* Document Language Toggle AR / EN */}
              <button
                type="button"
                onClick={() => setDocumentLang((p) => (p === 'ar' ? 'en' : 'ar'))}
                title="لغة التقرير المطبوع للعميل"
                className={`min-h-[38px] px-2.5 py-1.5 rounded-xl border text-xs font-black flex items-center gap-1.5 transition whitespace-nowrap ${
                  documentLang === 'en'
                    ? 'bg-indigo-500/20 border-indigo-400 text-indigo-200'
                    : 'bg-slate-950 border-slate-700 text-slate-200 hover:border-slate-500'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{documentLang === 'en' ? 'EN' : 'AR'}</span>
              </button>

              {/* Single vs Comparison Mode Segmented Switch */}
              <div className="inline-flex bg-slate-950 border border-slate-800 rounded-xl p-0.5 gap-0.5">
                <button
                  type="button"
                  onClick={() => setIsComparisonOffer(false)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                    !isComparisonOffer
                      ? 'bg-[#2457C5] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  نظام واحد
                </button>
                <button
                  type="button"
                  onClick={() => setIsComparisonOffer(true)}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black transition flex items-center gap-1 whitespace-nowrap ${
                    isComparisonOffer
                      ? 'bg-[#2457C5] text-white'
                      : 'text-sky-300 hover:bg-[#2457C5]/15'
                  }`}
                >
                  <GitCompare className="w-3.5 h-3.5" />
                  <span>مقارنة ({comparisonOffers.length})</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {!isComparisonOffer && (
                <button
                  type="button"
                  onClick={() => setMobileCatalogOpen(true)}
                  className="xl:hidden min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 font-bold flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Package className="w-4 h-4" />
                  <span>الكتالوج والقوالب</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setRoiModalOpen(true)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                <TrendingUp className="w-4 h-4" />
                <span>تقرير العائد ROI</span>
              </button>

              <button
                type="button"
                onClick={() => setLivePreviewOpen((p) => !p)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl border font-bold flex items-center gap-1.5 transition whitespace-nowrap ${
                  livePreviewOpen
                    ? 'bg-[#2457C5] text-white border-[#2457C5] font-black'
                    : 'bg-slate-800 hover:bg-slate-700 text-sky-300 border-slate-700'
                }`}
              >
                <PanelLeft className="w-4 h-4" />
                <span>{livePreviewOpen ? 'إخفاء المعاينة الحية' : 'معاينة حية'}</span>
              </button>

              <button
                type="button"
                onClick={() => setPreviewModalQuote(buildCurrentQuoteSnapshot())}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold flex items-center gap-1.5 whitespace-nowrap"
              >
                <Eye className="w-4 h-4 text-sky-400" />
                <span>A4</span>
              </button>

              <button
                type="button"
                disabled={isExportingPdf}
                onClick={() => void handleExportQuotationPdf(buildCurrentQuoteSnapshot())}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold flex items-center gap-1.5 disabled:opacity-50 whitespace-nowrap"
              >
                <FileDown className="w-4 h-4" />
                <span>{isExportingPdf ? 'جاري التصدير...' : 'PDF'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSaveQuotationInPlace(isEditingLockedRecord)}
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center gap-1.5 whitespace-nowrap"
              >
                <BookmarkPlus className="w-4 h-4" />
                <span>
                  {isEditingLockedRecord
                    ? `حفظ نسخة V${currentVersion + 1}`
                    : `حفظ (V${currentVersion})`}
                </span>
              </button>

              <div className="relative" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  aria-label="المزيد من الخيارات"
                  onClick={() => setBuilderMoreMenuOpen((p) => !p)}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold flex items-center gap-1 whitespace-nowrap"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
                {builderMoreMenuOpen && (
                  <div className="absolute left-0 top-11 z-40 w-56 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-1.5 text-xs space-y-0.5">
                    <button
                      type="button"
                      onClick={() => handleSaveQuotationInPlace(Boolean(activeQuoteId))}
                      className="w-full text-right px-3 py-2 rounded-lg hover:bg-slate-800 text-indigo-300 font-bold flex items-center gap-2"
                    >
                      <GitBranch className="w-4 h-4" />
                      <span>
                        {activeQuoteId ? `حفظ كنسخة جديدة (V${currentVersion + 1})` : 'حفظ كنسخة V1'}
                      </span>
                    </button>
                    {activeQuoteId && (
                      <button
                        type="button"
                        onClick={() => {
                          setBuilderMoreMenuOpen(false);
                          setCompareQuoteId(activeQuoteId);
                        }}
                        className="w-full text-right px-3 py-2 rounded-lg hover:bg-slate-800 text-sky-300 flex items-center gap-2"
                      >
                        <GitCompare className="w-4 h-4" />
                        <span>مقارنة النسخ المحفوظة</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setBuilderMoreMenuOpen(false);
                        setWaPanelOpen((prev) => !prev);
                      }}
                      className="w-full text-right px-3 py-2 rounded-lg hover:bg-slate-800 text-emerald-300 flex items-center gap-2"
                    >
                      <Share2 className="w-4 h-4" />
                      <span>مشاركة واتساب وبريد</span>
                    </button>
                    <a
                      href={buildMailtoUrlFor(buildCurrentQuoteSnapshot())}
                      className="w-full text-right px-3 py-2 rounded-lg hover:bg-slate-800 text-slate-200 flex items-center gap-2"
                    >
                      <Mail className="w-4 h-4 text-indigo-300" />
                      <span>فتح في البريد الإلكتروني</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setBuilderMoreMenuOpen(false);
                        handlePrintQuotation(buildCurrentQuoteSnapshot());
                      }}
                      className="w-full text-right px-3 py-2 rounded-lg hover:bg-slate-800 text-slate-200 flex items-center gap-2"
                    >
                      <Printer className="w-4 h-4 text-amber-400" />
                      <span>طباعة مباشرة</span>
                    </button>
                    {onConvertToContract && (
                      <button
                        type="button"
                        disabled={quoteStatus !== 'accepted'}
                        onClick={() => {
                          setBuilderMoreMenuOpen(false);
                          if (quoteStatus === 'accepted') {
                            setPendingConvertQuote({ quote: buildCurrentQuoteSnapshot() });
                          } else {
                            showWarning('يجب تغيير حالة العرض إلى «مقبول» قبل التحويل إلى عقد رسمي.');
                          }
                        }}
                        className={`w-full text-right px-3 py-2 rounded-lg flex items-center gap-2 ${
                          quoteStatus === 'accepted'
                            ? 'hover:bg-slate-800 text-sky-300 font-bold'
                            : 'text-slate-500 cursor-not-allowed opacity-60'
                        }`}
                      >
                        <FileSignature className="w-4 h-4" />
                        <span>{quoteStatus === 'converted' ? 'محول لعقد مسبقاً' : 'تحويل إلى عقد رسمي'}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {isEditingLockedRecord && (
            <div className="bg-emerald-950/40 border border-emerald-500/45 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-emerald-200 font-bold">
                <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  سجل معتمد / محول لعقد — للحفاظ على الأرشيف، استخدم «حفظ نسخة V{currentVersion + 1}» لتسجيل أي تعديلات.
                </span>
              </div>
              {loadedQuoteRecord?.approvedAt && (
                <span className="font-mono text-[11px] text-emerald-300">
                  تاريخ الاعتماد: {loadedQuoteRecord.approvedAt.split('T')[0]}
                </span>
              )}
            </div>
          )}

          {waPanelOpen && (
            <div className="bg-emerald-950/30 border border-emerald-500/35 rounded-2xl p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                  <Share2 className="w-4 h-4" /> مشاركة عرض السعر عبر واتساب
                </span>
                <button
                  type="button"
                  onClick={() => setWaPanelOpen(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="رقم هاتف العميل (مثال: 0599123456)"
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
                <a
                  href={buildWhatsAppUrl(clientPhone, buildQuotationWaTextFor(buildCurrentQuoteSnapshot()))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                >
                  <ExternalLink className="w-4 h-4" /> فتح في واتساب
                </a>
              </div>
            </div>
          )}

          {/* Collapsible Customer, Project & Report Metadata Strip */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden text-xs">
            <div
              onClick={() => setCustomerBarOpen((p) => !p)}
              className="px-4 py-2.5 bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 cursor-pointer hover:bg-slate-950/80 transition"
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <User className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="font-black text-white truncate">
                  {clientName.trim() || 'اختر العميل أو أضف عميلاً جديداً'}
                </span>
                {selectedClientQuoteCount > 0 && (
                  <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[10px] font-bold font-mono tabular-nums">
                    {selectedClientQuoteCount} عروض سابقة
                  </span>
                )}
                <span className="text-slate-500 hidden sm:inline">·</span>
                <span className="text-slate-400 truncate max-w-[280px] hidden sm:inline">
                  {projectName.trim() || autoProjectTitleHint}
                </span>
                <span className="text-slate-500 hidden md:inline">·</span>
                <span className="text-[11px] font-mono text-slate-400 hidden md:inline tabular-nums">
                  {quoteDate} (صالح حتى {getQuotationExpiryDate(quoteDate, validityDays)})
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0" onClick={(e) => e.stopPropagation()}>
                {selectedClientId && onUpdateClient && (
                  <button
                    type="button"
                    onClick={() => {
                      const activeCl = clients.find((cl) => cl.id === selectedClientId);
                      setEditClientForm({
                        name: activeCl?.name || clientName,
                        phone: activeCl?.phone || clientPhone,
                        address: activeCl?.address || clientAddress,
                        email: activeCl?.email || clientEmail,
                        taxNumber: activeCl?.taxNumber || '',
                      });
                      setCustomerBarOpen(true);
                      setInlineClientOpen(false);
                      setInlineClientEditOpen((p) => !p);
                    }}
                    className="min-h-[36px] px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 font-bold text-[11px] flex items-center gap-1"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">تعديل العميل</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setCustomerBarOpen(true);
                    setInlineClientEditOpen(false);
                    setInlineClientOpen((p) => !p);
                  }}
                  className="min-h-[36px] px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-bold text-[11px] flex items-center gap-1"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>+ عميل جديد</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCustomerBarOpen((p) => !p)}
                  className="min-w-[36px] min-h-[36px] p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center"
                  aria-label="توسيع بيانات العميل"
                >
                  {customerBarOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {customerBarOpen && (
              <div className="p-4 border-t border-slate-800 space-y-3">
                {inlineClientEditOpen && selectedClientId && onUpdateClient && (
                  <div className="bg-sky-950/25 border border-sky-500/35 rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sky-300 text-xs">تحديث بيانات العميل المحفوظة:</span>
                      <button
                        type="button"
                        onClick={() => setInlineClientEditOpen(false)}
                        className="text-slate-400 hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                      <input
                        type="text"
                        value={editClientForm.name}
                        onChange={(e) => setEditClientForm((p) => ({ ...p, name: e.target.value }))}
                        placeholder="اسم العميل *"
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                      <input
                        type="tel"
                        dir="ltr"
                        value={editClientForm.phone}
                        onChange={(e) => setEditClientForm((p) => ({ ...p, phone: e.target.value }))}
                        placeholder="رقم الهاتف"
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                      />
                      <input
                        type="text"
                        value={editClientForm.address}
                        onChange={(e) => setEditClientForm((p) => ({ ...p, address: e.target.value }))}
                        placeholder="العنوان"
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                      <input
                        type="email"
                        dir="ltr"
                        value={editClientForm.email}
                        onChange={(e) => setEditClientForm((p) => ({ ...p, email: e.target.value }))}
                        placeholder="البريد الإلكتروني"
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                      />
                      <input
                        type="text"
                        value={editClientForm.taxNumber}
                        onChange={(e) => setEditClientForm((p) => ({ ...p, taxNumber: e.target.value }))}
                        placeholder="الرقم الضريبي"
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const existing = clients.find((cl) => cl.id === selectedClientId);
                          if (!existing || !editClientForm.name.trim()) {
                            showWarning('يرجى إدخال اسم العميل أولاً.');
                            return;
                          }
                          const updatedClient: Client = {
                            ...existing,
                            name: editClientForm.name.trim(),
                            phone: editClientForm.phone.trim(),
                            address: editClientForm.address.trim() || existing.address,
                            email: editClientForm.email.trim(),
                            taxNumber: editClientForm.taxNumber.trim() || undefined,
                          };
                          onUpdateClient(updatedClient);
                          setClientName(updatedClient.name);
                          setClientPhone(updatedClient.phone);
                          setClientAddress(updatedClient.address);
                          setClientEmail(updatedClient.email || '');
                          setInlineClientEditOpen(false);
                          showToast(`تم تحديث بيانات العميل «${updatedClient.name}».`);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-black whitespace-nowrap"
                      >
                        حفظ التعديلات
                      </button>
                    </div>
                  </div>
                )}

                {inlineClientOpen && (
                  <div className="bg-emerald-950/25 border border-emerald-500/35 rounded-xl p-3 space-y-2">
                    <div className="font-bold text-emerald-300 text-xs">تسجيل عميل جديد وحفظه مباشرة بقاعدة العملاء:</div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                      <input
                        type="text"
                        value={newClientForm.name}
                        onChange={(e) => setNewClientForm((p) => ({ ...p, name: e.target.value }))}
                        placeholder="اسم العميل *"
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                      <input
                        type="tel"
                        dir="ltr"
                        value={newClientForm.phone}
                        onChange={(e) => setNewClientForm((p) => ({ ...p, phone: e.target.value }))}
                        placeholder="رقم الهاتف"
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                      />
                      <input
                        type="text"
                        value={newClientForm.address}
                        onChange={(e) => setNewClientForm((p) => ({ ...p, address: e.target.value }))}
                        placeholder="العنوان"
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                      <input
                        type="email"
                        dir="ltr"
                        value={newClientForm.email}
                        onChange={(e) => setNewClientForm((p) => ({ ...p, email: e.target.value }))}
                        placeholder="البريد الإلكتروني"
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                      />
                      <input
                        type="text"
                        value={newClientForm.taxNumber}
                        onChange={(e) => setNewClientForm((p) => ({ ...p, taxNumber: e.target.value }))}
                        placeholder="الرقم الضريبي"
                        className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (!newClientForm.name.trim()) {
                            showWarning('يرجى إدخال اسم العميل أولاً.');
                            return;
                          }
                          const newClientObj: Client = {
                            id: `c-qt-${Date.now()}`,
                            name: newClientForm.name.trim(),
                            phone: newClientForm.phone.trim(),
                            address: newClientForm.address.trim() || 'الخليل - فلسطين',
                            email: newClientForm.email.trim(),
                            balance: 0,
                            clientType: 'residential',
                            taxNumber: newClientForm.taxNumber.trim() || undefined,
                          };
                          onAddClient?.(newClientObj);
                          setSelectedClientId(newClientObj.id);
                          setClientName(newClientObj.name);
                          setClientPhone(newClientObj.phone);
                          setClientAddress(newClientObj.address);
                          setClientEmail(newClientObj.email || '');
                          setNewClientForm({
                            name: '',
                            phone: '',
                            address: 'الخليل - فلسطين',
                            email: '',
                            taxNumber: '',
                          });
                          setInlineClientOpen(false);
                          showToast(`تم حفظ العميل «${newClientObj.name}» وتحديده في عرض السعر.`);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black whitespace-nowrap"
                      >
                        حفظ وتحديد
                      </button>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                  {clients.length > 0 && (
                    <>
                      <div className="md:col-span-3 relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={clientSearch}
                          onChange={(e) => setClientSearch(e.target.value)}
                          placeholder="فلترة العملاء..."
                          className="w-full min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl pr-8 pl-2.5 py-1.5 text-white"
                        />
                      </div>
                      <div className="md:col-span-3">
                        <select
                          value={selectedClientId}
                          onChange={(e) => {
                            const c = clients.find((cl) => cl.id === e.target.value);
                            setSelectedClientId(e.target.value);
                            if (c) {
                              setClientName(c.name);
                              setClientPhone(c.phone);
                              setClientAddress(c.address);
                              setClientEmail(c.email || '');
                              setCustomerPricingTier(c.pricingTier);
                              const resolvedRule = resolveEffectivePricingRule({
                                settings,
                                projectRule: projectPricingRule,
                                customerTier: c.pricingTier,
                                customerCustomRule:
                                  typeof c.customDiscountPercent === 'number' &&
                                  c.customDiscountPercent > 0
                                    ? {
                                        method: pricingMethod,
                                        percent: targetProfitPercent,
                                        discountPercent: c.customDiscountPercent,
                                      }
                                    : undefined,
                              });
                              setAppliedPricingRuleSource(resolvedRule.source);
                              if (resolvedRule.discountPercent > 0 && activeBuilderFinancials.rawSubTotal > 0) {
                                setDiscountIls(
                                  Math.round(
                                    (activeBuilderFinancials.rawSubTotal *
                                      resolvedRule.discountPercent) /
                                      100
                                  )
                                );
                              }
                            } else {
                              setCustomerPricingTier(undefined);
                            }
                          }}
                          className="w-full min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white"
                        >
                          <option value="">-- عميل مسجل ({filteredClients.length}) --</option>
                          {filteredClients.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} {c.phone ? `(${c.phone})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}
                  <div className={clients.length > 0 ? 'md:col-span-3' : 'md:col-span-4'}>
                    <input
                      type="text"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder="اسم العميل *"
                      className="w-full min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white font-bold"
                    />
                  </div>
                  <div className={clients.length > 0 ? 'md:col-span-3' : 'md:col-span-4'}>
                    <input
                      type="tel"
                      dir="ltr"
                      value={clientPhone}
                      onChange={(e) => setClientPhone(e.target.value)}
                      placeholder="الهاتف (059...)"
                      className="w-full min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
                  <input
                    type="text"
                    value={clientAddress}
                    onChange={(e) => setClientAddress(e.target.value)}
                    placeholder="الموقع / العنوان"
                    className="min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white"
                  />
                  <input
                    type="email"
                    dir="ltr"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                    placeholder="البريد الإلكتروني"
                    className="min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white font-mono"
                  />
                  <div className="lg:col-span-2 relative">
                    <input
                      type="text"
                      value={projectName}
                      onChange={(e) => setProjectName(e.target.value)}
                      placeholder={autoProjectTitleHint}
                      className="w-full min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white"
                    />
                    {projectName.trim() && (
                      <button
                        type="button"
                        onClick={() => setProjectName('')}
                        className="absolute left-2 top-1/2 -translate-y-1/2 text-[10px] text-amber-400 hover:underline"
                      >
                        تلقائي
                      </button>
                    )}
                  </div>
                  <input
                    type="date"
                    value={quoteDate}
                    onChange={(e) => setQuoteDate(e.target.value)}
                    className="min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white font-mono"
                  />
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-slate-400 shrink-0">الصلاحية:</span>
                    <input
                      type="number"
                      min={1}
                      value={validityDays}
                      onChange={(e) => setValidityDays(Math.max(1, Number(e.target.value) || 15))}
                      className="w-full min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-2 py-1.5 text-white font-mono text-center"
                    />
                    <span className="text-[11px] text-slate-400 shrink-0">يوم</span>
                  </div>
                </div>

                {/* Metadata + PDF Template + Price Visibility strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={quotationNumber}
                      onChange={(e) => setQuotationNumber(e.target.value)}
                      placeholder="رقم العرض"
                      className="w-32 min-h-[34px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-amber-300 font-mono text-[11px]"
                    />
                    <input
                      type="text"
                      list="quote-engineers-list"
                      value={assignedEngineer}
                      onChange={(e) => setAssignedEngineer(e.target.value)}
                      placeholder="المهندس المسؤول"
                      className="w-36 min-h-[34px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-white text-[11px]"
                    />
                    <datalist id="quote-engineers-list">
                      {availableEngineers.map((eng) => (
                        <option key={eng} value={eng} />
                      ))}
                    </datalist>
                    <input
                      type="text"
                      value={preparedBy}
                      onChange={(e) => setPreparedBy(e.target.value)}
                      placeholder="إعداد"
                      className="w-32 min-h-[34px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-200 text-[11px]"
                    />
                    <input
                      type="text"
                      value={reviewedBy}
                      onChange={(e) => setReviewedBy(e.target.value)}
                      placeholder="اعتماد"
                      className="w-32 min-h-[34px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-200 text-[11px]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex bg-slate-950 border border-slate-800 rounded-lg p-0.5 gap-0.5">
                      {[
                        { key: 'compact' as const, title: 'مختصر' },
                        { key: 'professional' as const, title: 'احترافي' },
                        { key: 'executive' as const, title: 'تنفيذي' },
                      ].map((tpl) => (
                        <button
                          key={tpl.key}
                          type="button"
                          onClick={() => setTemplateType(tpl.key)}
                          className={`px-2.5 py-1 rounded text-[11px] font-bold transition ${
                            templateType === tpl.key
                              ? 'bg-amber-500 text-slate-950'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {tpl.title}
                        </button>
                      ))}
                    </div>

                    {!isComparisonOffer && (
                      <button
                        type="button"
                        onClick={() => setShowItemPrices((p) => !p)}
                        className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${
                          showItemPrices
                            ? 'bg-amber-500/20 border-amber-500/45 text-amber-300'
                            : 'bg-slate-950 border-slate-700 text-emerald-300'
                        }`}
                      >
                        {showItemPrices ? 'PDF: تفصيل أسعار البنود' : 'PDF: السعر النهائي فقط'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* MAIN STUDIO WORKSPACE GRID */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* LEFT/SIDE CATALOG & TEMPLATES PANEL (Desktop xl:col-span-4, hidden in Comparison unless mobile drawer) */}
            {!isComparisonOffer && (
              <aside className="hidden xl:flex xl:col-span-4 flex-col bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden xl:sticky xl:top-20">
                <div className="p-3 border-b border-slate-800 bg-slate-950/70 space-y-2.5">
                  <div className="grid grid-cols-2 bg-slate-900 border border-slate-800 rounded-xl p-1 gap-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setCatalogSideTab('catalog')}
                      className={`py-1.5 rounded-lg font-bold flex items-center justify-center gap-1.5 transition ${
                        catalogSideTab === 'catalog'
                          ? 'bg-amber-500 text-slate-950 font-black'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Package className="w-3.5 h-3.5" />
                      <span>الكتالوج ({products.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCatalogSideTab('templates')}
                      className={`py-1.5 rounded-lg font-bold flex items-center justify-center gap-1.5 transition ${
                        catalogSideTab === 'templates'
                          ? 'bg-amber-500 text-slate-950 font-black'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>القوالب والباقات</span>
                    </button>
                  </div>

                  {catalogSideTab === 'catalog' && groups.length > 0 && (
                    <div className="flex items-center gap-2 text-[11px]">
                      <span className="text-slate-400 shrink-0">إضافة إلى:</span>
                      <select
                        value={catalogTargetGroupId}
                        onChange={(e) => setCatalogTargetGroupId(e.target.value)}
                        className="flex-1 min-h-[32px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-amber-300 font-bold"
                      >
                        <option value="">البنود العامة (بدون مجموعة)</option>
                        {groups.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div className="p-3">
                  {catalogSideTab === 'catalog' ? (
                    <ProductCardPicker
                      products={products}
                      reservedByProductId={reservedByProductId}
                      selectedQtyByProductId={selectedQtyByProductId}
                      formatMoney={formatMoney}
                      showCostPrice={canViewFinancials}
                      enforceStockLimit={true}
                      maxCardsHeightClass="max-h-[560px]"
                      onAddProduct={handleAddProductFromPicker}
                      onAdjustProductQty={handleAdjustProductQty}
                      onQuickCustomItem={(prefill) => {
                        if (prefill) setCustomName(prefill);
                        setCustomTargetGroupId(catalogTargetGroupId || '');
                        setCustomFormOpen(true);
                      }}
                    />
                  ) : (
                    <div className="space-y-4 max-h-[600px] overflow-y-auto pr-0.5">
                      <QuotationTemplatesDrawer
                        products={products}
                        currentProjectName={projectName}
                        currentSystemDescription={systemDescription}
                        currentItems={items}
                        currentGroups={groups}
                        currentExtraCharges={extraCharges}
                        currentTaxMode={taxMode}
                        currentDiscount={discountIls}
                        currentPaymentTerms={paymentTerms}
                        currentDeliveryTerms={deliveryTerms}
                        currentWarrantyTerms={warrantyTerms}
                        currentNotes={notes}
                        vatRate={vatRate}
                        formatMoney={formatMoney}
                        onApplyTemplate={handleApplyTemplateBundle}
                        onNotify={showToast}
                      />

                      <div className="border-t border-slate-800 pt-3 space-y-2 text-xs">
                        <div className="font-black text-amber-300 flex items-center gap-1.5">
                          <Zap className="w-3.5 h-3.5" />
                          <span>باقات القدرة الجاهزة (6kW — 60kW)</span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {READY_CAPACITY_PRESETS.map((preset) => (
                            <button
                              key={preset.kw}
                              type="button"
                              onClick={() => handleApplyReadyPresetInBuilder(preset)}
                              className={`p-2 rounded-xl border text-right transition ${
                                systemSpec?.readySystemName === preset.label
                                  ? 'bg-amber-500/15 border-amber-500 text-amber-300'
                                  : 'bg-slate-950 border-slate-800 text-slate-200 hover:border-slate-600'
                              }`}
                            >
                              <div className="font-mono font-black text-xs tabular-nums">
                                {preset.kw}kW
                              </div>
                              <div className="text-[11px] font-mono text-emerald-400 font-bold tabular-nums">
                                {formatMoney(preset.total)}
                              </div>
                              <div className="text-[10px] text-slate-400">
                                {preset.panels} لوح · {preset.phase === '3-Phase' ? '3 فاز' : '1 فاز'}
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>

                      {solarSystems.length > 0 && (
                        <div className="border-t border-slate-800 pt-3 space-y-2 text-xs">
                          <div className="font-bold text-slate-300">منظومات الكتالوج</div>
                          <div className="flex items-center gap-1.5">
                            <select
                              value={selectedSystemId}
                              onChange={(e) => setSelectedSystemId(e.target.value)}
                              className="flex-1 min-h-[34px] bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white"
                            >
                              <option value="">-- اختر منظومة --</option>
                              {solarSystems.map((sys) => (
                                <option key={sys.id} value={sys.id}>
                                  {sys.name} ({sys.capacityKW} kW — {formatMoney(sys.price)})
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!selectedSystemId}
                              onClick={handleImportSolarSystem}
                              className="min-h-[34px] px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black whitespace-nowrap"
                            >
                              إدراج
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </aside>
            )}

            {/* CENTER ITEMS / COMPARISON + ACCORDION SETTINGS */}
            <div
              className={`space-y-4 ${
                isComparisonOffer
                  ? livePreviewOpen
                    ? 'xl:col-span-8'
                    : 'xl:col-span-12'
                  : livePreviewOpen
                    ? 'xl:col-span-4'
                    : 'xl:col-span-5'
              }`}
            >
              {/* Single System Items & Groups Workspace */}
              {!isComparisonOffer ? (
                <div className="space-y-3">
                  {/* Inline Custom Item Form */}
                  {customFormOpen && (
                    <form
                      onSubmit={handleAddCustomItem}
                      className="bg-slate-900 border border-sky-500/40 rounded-2xl p-4 space-y-3 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-black text-sky-300">إضافة بند أو خدمة مخصصة</span>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomFormOpen(false);
                            setCustomTargetGroupId('');
                          }}
                          className="text-slate-400 hover:text-white"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={customName}
                          onChange={(e) => setCustomName(e.target.value)}
                          placeholder="اسم البند *"
                          required
                          className="min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white"
                        />
                        <input
                          type="text"
                          value={customUnit}
                          onChange={(e) => setCustomUnit(e.target.value)}
                          placeholder="الوحدة (قطعة / خدمة / متر)"
                          className="min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-slate-200"
                        />
                        <input
                          type="text"
                          value={customWarranty}
                          onChange={(e) => setCustomWarranty(e.target.value)}
                          placeholder="الكفالة"
                          className="min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-emerald-300"
                        />
                        <input
                          type="text"
                          value={customDescription}
                          onChange={(e) => setCustomDescription(e.target.value)}
                          placeholder="الوصف الفني (يظهر في التقرير)"
                          className="sm:col-span-2 min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white"
                        />
                        {groups.length > 0 && (
                          <select
                            value={customTargetGroupId}
                            onChange={(e) => setCustomTargetGroupId(e.target.value)}
                            className="min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-amber-300"
                          >
                            <option value="">البنود العامة</option>
                            {groups.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.title}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 items-end">
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">الكمية</label>
                          <input
                            type="number"
                            min={1}
                            value={customQty}
                            onChange={(e) => setCustomQty(Math.max(1, Number(e.target.value) || 1))}
                            className="w-full min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white text-center font-mono"
                          />
                        </div>
                        {canViewFinancials && (
                          <div>
                            <label className="block text-[10px] text-slate-400 mb-1">
                              التكلفة ({currencySymbol})
                            </label>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={customCostDisplay}
                              onChange={(e) => setCustomCostDisplay(Math.max(0, Number(e.target.value) || 0))}
                              className="w-full min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-slate-200 text-center font-mono"
                            />
                          </div>
                        )}
                        <div>
                          <label className="block text-[10px] text-amber-400 mb-1 font-bold">
                            سعر البيع ({currencySymbol})
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={customPriceDisplay}
                            onChange={(e) => setCustomPriceDisplay(Math.max(0, Number(e.target.value) || 0))}
                            className="w-full min-h-[38px] bg-slate-950 border border-amber-500/40 rounded-xl px-2.5 py-1.5 text-amber-300 text-center font-mono font-bold"
                          />
                        </div>
                        <button
                          type="submit"
                          className="min-h-[38px] py-2 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black whitespace-nowrap"
                        >
                          إدراج البند
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Quick Ready Presets Bar when empty */}
                  {items.length === 0 && (
                    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-2 text-xs">
                      <div className="font-bold text-amber-300 flex items-center gap-1.5">
                        <Zap className="w-4 h-4" />
                        <span>ابدأ سريعاً بباقة جاهزة (6kW — 60kW) أو أضف من الكتالوج:</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {READY_CAPACITY_PRESETS.slice(0, 6).map((preset) => (
                          <button
                            key={`empty-${preset.kw}`}
                            type="button"
                            onClick={() => handleApplyReadyPresetInBuilder(preset)}
                            className="px-2.5 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/50 text-slate-200 font-mono text-[11px] font-bold transition"
                          >
                            {preset.kw}kW · {formatMoney(preset.total)}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <QuotationItemsWorkspace
                    items={items}
                    groups={groups}
                    products={products}
                    reservedByProductId={reservedByProductId}
                    pricingMode={pricingMode}
                    currencySymbol={currencySymbol}
                    canViewFinancials={canViewFinancials}
                    convertFromIls={convertFromIls}
                    convertToIls={convertToIls}
                    formatMoney={formatMoney}
                    onAddGroup={handleAddGroup}
                    onUpdateGroup={handleUpdateGroup}
                    onDeleteGroup={handleDeleteGroup}
                    onDuplicateGroup={handleDuplicateGroup}
                    onMoveGroup={handleMoveGroup}
                    onUpdateItem={handleUpdateItem}
                    onDuplicateItem={handleDuplicateItem}
                    onRemoveItemRequest={(idx) => setPendingDeleteItemIndex(idx)}
                    onMoveItem={handleMoveItem}
                    onReorderItemTo={handleReorderItemTo}
                    onSwapItemProduct={handleSwapItemProduct}
                    onAddQuickCustomItem={(grpId) => {
                      setCustomTargetGroupId(grpId || '');
                      setCustomFormOpen(true);
                    }}
                    onDropProductFromCatalog={handleDropProductFromCatalog}
                    onSwitchToSellPricesMode={() => {
                      setPricingMode('sell_prices');
                      showToast('تم التحويل إلى وضع تسعير أسعار بيع البنود.');
                    }}
                    onOpenCatalogForGroup={(grpId) => {
                      setCatalogTargetGroupId(grpId || '');
                      setCatalogSideTab('catalog');
                      setMobileCatalogOpen(true);
                    }}
                  />
                </div>
              ) : (
                /* MULTI-SYSTEM COMPARISON BUILDER */
                <div dir={uiIsEn ? 'ltr' : 'rtl'} className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                      <h3 className="text-sm font-black text-amber-300 flex items-center gap-1.5">
                        <GitCompare className="w-4 h-4" />
                        <span>
                          {uiIsEn
                            ? `Multi-System Solar Configurator (${comparisonOffers.length} options)`
                            : `جدول مقارنة الأنظمة للعميل (${comparisonOffers.length} خيارات)`}
                        </span>
                      </h3>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        {uiIsEn
                          ? 'Every option is independently configurable (inverters, arrays, batteries Qty × Cap, BOS, and pricing) directly on one screen.'
                          : 'كل خيار مستقل بمكوناته وأسعاره وبطارياته (العدد × سعة البطارية)، ويظهر في التقرير التنفيذي بجدول مقارنة + صفحة مفصلة لكل خيار.'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {comparisonOffers.length > 1 && (
                        <div className="inline-flex flex-wrap bg-slate-950 border border-slate-700 rounded-xl p-0.5 gap-0.5 text-[10px]">
                          <button
                            type="button"
                            onClick={() => setComparisonLayout('grid')}
                            className={`min-h-[32px] px-2.5 py-1 rounded-lg font-bold transition ${
                              comparisonLayout === 'grid'
                                ? 'bg-[#2457C5] text-white'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {uiIsEn ? 'Side-by-Side' : 'عرض متجاور'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setComparisonLayout('stacked')}
                            className={`min-h-[32px] px-2.5 py-1 rounded-lg font-bold transition ${
                              comparisonLayout === 'stacked'
                                ? 'bg-[#2457C5] text-white'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {uiIsEn ? 'Stacked' : 'عرض عمودي'}
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setOptionTemplatesOpen((v) => !v)}
                        className={`min-h-[36px] px-3 py-1.5 rounded-xl border font-bold flex items-center gap-1 whitespace-nowrap ${
                          optionTemplatesOpen
                            ? 'bg-[#2457C5] border-[#2457C5] text-white'
                            : 'bg-slate-950 border-slate-700 text-sky-300 hover:border-[#2457C5]'
                        }`}
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        <span>{uiIsEn ? 'Option Templates' : 'قوالب الخيارات'}</span>
                      </button>
                      {items.length > 0 && (
                        <button
                          type="button"
                          onClick={handleAddCurrentBuilderSystemAsOffer}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 font-bold flex items-center gap-1 whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{uiIsEn ? 'Import Current System' : 'استيراد النظام الحالي'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleAddBlankComparisonOffer}
                        className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center gap-1 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{uiIsEn ? 'Custom Option' : 'خيار مخصص'}</span>
                      </button>
                    </div>
                  </div>

                  {optionTemplatesOpen && (
                    <div className="bg-slate-950 border border-[#2457C5]/40 rounded-xl p-3">
                      <QuotationTemplatesDrawer
                        products={products}
                        currentProjectName={projectName}
                        currentSystemDescription={systemDescription}
                        currentItems={items}
                        currentGroups={groups}
                        currentExtraCharges={extraCharges}
                        currentTaxMode={taxMode}
                        currentDiscount={discountIls}
                        currentPaymentTerms={paymentTerms}
                        currentDeliveryTerms={deliveryTerms}
                        currentWarrantyTerms={warrantyTerms}
                        currentNotes={notes}
                        vatRate={vatRate}
                        formatMoney={formatMoney}
                        onApplyTemplate={handleApplyTemplateBundle}
                        onNotify={showToast}
                        initialTab="options"
                        comparisonOffers={comparisonOffers}
                        energySettings={effectiveEnergySettings}
                        pricingConfig={companyPricingCfg}
                        reservedByProductId={reservedByProductId}
                        kwhTariffIls={kwhTariffIls}
                        actorName={actorName}
                        onInsertComparisonOption={(opt, warningText) => {
                          setIsComparisonOffer(true);
                          commitComparisonOffers((prev) => [...prev, opt]);
                          if (warningText) showWarning(warningText);
                          else showToast(`تم إدراج الخيار «${opt.commercialName || opt.title}» من القوالب.`);
                        }}
                      />
                    </div>
                  )}

                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-bold text-slate-300">
                        {uiIsEn
                          ? 'Generate Smart Preset from Live Inventory (6–30 kW):'
                          : 'توليد باقة ذكية من المخزون الفعلي (6–30 kW):'}
                      </div>
                      <div className="inline-flex flex-wrap bg-slate-900 border border-slate-700 rounded-lg p-0.5 gap-0.5 text-[10px]">
                        {(['Hybrid', 'On-Grid', 'Off-Grid'] as const).map((topo) => (
                          <button
                            key={`preset-topo-${topo}`}
                            type="button"
                            onClick={() => setPresetTopology(topo)}
                            className={`min-h-[30px] px-2.5 py-1 rounded font-bold transition ${
                              presetTopology === topo
                                ? 'bg-[#2457C5] text-white'
                                : 'text-slate-300 hover:text-white'
                            }`}
                          >
                            {topo === 'Hybrid'
                              ? uiIsEn
                                ? 'Hybrid (With Batteries)'
                                : 'Hybrid (مع بطاريات)'
                              : topo === 'On-Grid'
                                ? uiIsEn
                                  ? 'On-Grid (Battery-Free)'
                                  : 'On-Grid (بدون بطاريات)'
                                : uiIsEn
                                  ? 'Off-Grid (Standalone)'
                                  : 'Off-Grid (معزول)'}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {STANDARD_PRESET_CAPACITIES.map((kw) => (
                        <button
                          key={`cmp-preset-${kw}`}
                          type="button"
                          onClick={() => handleAddDynamicPresetAsComparisonOffer(kw)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-[#2457C5] text-slate-100 font-mono text-[11px] font-bold transition whitespace-nowrap"
                        >
                          + {kw} kW ({presetTopology})
                        </button>
                      ))}
                    </div>

                    {solarSystems.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800/80">
                        <select
                          value={comparisonCatalogPickId}
                          onChange={(e) => setComparisonCatalogPickId(e.target.value)}
                          className="flex-1 min-w-[200px] min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white text-[11px]"
                        >
                          <option value="">
                            {uiIsEn
                              ? '-- Or add a package from Solar Catalog --'
                              : '-- أو أضف باقة من كتالوج الأنظمة --'}
                          </option>
                          {solarSystems.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({s.capacityKW} kW — {formatMoney(s.price)})
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={!comparisonCatalogPickId}
                          onClick={handleAddSolarCatalogAsComparisonOffer}
                          className="min-h-[36px] px-3 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold disabled:opacity-40 whitespace-nowrap"
                        >
                          {uiIsEn ? '+ Add to Comparison' : '+ إضافة للجدول'}
                        </button>
                      </div>
                    )}
                  </div>

                  {comparisonOffers.length > 0 && (
                    <BulkEditToolbar
                      offers={comparisonOffers}
                      selectedOfferIds={selectedComparisonIds}
                      products={products}
                      canChangePricingMethod={rolePricingPerms.canChangePricingMethod}
                      canViewFinancials={canViewFinancials}
                      canUndo={comparisonHistory.length > 0}
                      lang={uiLang}
                      onSelectAllToggle={() =>
                        setSelectedComparisonIds((prev) =>
                          prev.length === comparisonOffers.length
                            ? []
                            : comparisonOffers.map((o) => o.id)
                        )
                      }
                      onApplyBulkPatch={handleApplyBulkComparisonPatch}
                      onUndo={handleUndoComparisonOffers}
                    />
                  )}

                  {comparisonOffers.length === 0 ? (
                    <div className="py-10 px-4 text-center rounded-xl border border-dashed border-slate-700 text-slate-400">
                      {uiIsEn
                        ? 'No comparison options yet. Click any capacity preset above or "Custom Option".'
                        : 'لا توجد خيارات مقارنة بعد. اضغط على أي باقة بالأعلى أو «خيار مخصص».'}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div
                        className={`grid gap-3 items-start ${
                          comparisonLayout === 'grid' && comparisonOffers.length > 1 && !livePreviewOpen
                            ? 'grid-cols-1 xl:grid-cols-2'
                            : 'grid-cols-1'
                        }`}
                      >
                        {comparisonOffersWithDeltas.map((offer, idx) => (
                          <div key={offer.id} className="space-y-1">
                            {comparisonOffers.length > 1 && (
                              <div className="flex items-center justify-end gap-1 px-1">
                                <button
                                  type="button"
                                  disabled={idx === 0}
                                  onClick={() => handleMoveComparisonOffer(idx, -1)}
                                  className="min-h-[28px] px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-300 disabled:opacity-35 text-[10px] flex items-center gap-1"
                                >
                                  <ArrowUp className="w-3 h-3" />
                                  <span>{uiIsEn ? 'Move Up' : 'للأعلى'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={idx === comparisonOffers.length - 1}
                                  onClick={() => handleMoveComparisonOffer(idx, 1)}
                                  className="min-h-[28px] px-2 py-0.5 rounded bg-slate-950 border border-slate-800 text-slate-300 disabled:opacity-35 text-[10px] flex items-center gap-1"
                                >
                                  <ArrowDown className="w-3 h-3" />
                                  <span>{uiIsEn ? 'Move Down' : 'للأسفل'}</span>
                                </button>
                              </div>
                            )}
                            <ComparisonOfferCard
                              offer={offer}
                              index={idx}
                              products={products}
                              reservedByProductId={reservedByProductId}
                              energySettings={effectiveEnergySettings}
                              pricingConfig={companyPricingCfg}
                              kwhTariffIls={kwhTariffIls}
                              taxMode={taxMode}
                              vatRatePercent={vatRate}
                              minAllowedMarginPercent={companyPricingCfg.minAllowedMarginPercent}
                              canChangePricingMethod={rolePricingPerms.canChangePricingMethod}
                              canViewFinancials={canViewFinancials}
                              formatMoney={formatMoney}
                              defaultExpanded={true}
                              lang={documentLang}
                              selectedForBulk={selectedComparisonIds.includes(offer.id)}
                              onToggleBulkSelect={() =>
                                setSelectedComparisonIds((prev) =>
                                  prev.includes(offer.id)
                                    ? prev.filter((id) => id !== offer.id)
                                    : [...prev, offer.id]
                                )
                              }
                              isBaseline={offer.id === resolvedBaselineId}
                              onSetBaseline={() => setBaselineOfferId(offer.id)}
                              onSaveAsTemplate={() => handleSaveComparisonOfferAsTemplate(offer)}
                              baselineDeltas={{
                                priceDeltaVsBaselineIls: offer.priceDeltaVsBaselineIls,
                                profitDeltaVsBaselineIls: offer.profitDeltaVsBaselineIls,
                                kwhDeltaVsBaseline: offer.kwhDeltaVsBaseline,
                                kwpDeltaVsBaseline: offer.kwpDeltaVsBaseline,
                              }}
                              onUpdate={(updated) => handleReplaceComparisonOffer(idx, updated)}
                              onClone={() => handleCloneComparisonOffer(idx)}
                              onMarkRecommended={() => handleMarkRecommendedComparisonOffer(idx)}
                              onRemove={() => {
                                setSelectedComparisonIds((prev) => prev.filter((id) => id !== offer.id));
                                commitComparisonOffers((prev) => {
                                  const next = prev.filter((_, i) => i !== idx);
                                  if (next.length > 0 && !next.some((o) => o.isRecommended)) {
                                    next[0] = { ...next[0], isRecommended: true };
                                  }
                                  return next;
                                });
                              }}
                            />
                          </div>
                        ))}
                      </div>

                      {/* Live Side-by-Side Comparison Preview Table (Dual Customer vs Management View) */}
                      {comparisonOffers.length > 1 && (
                        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="font-bold text-slate-200 text-[11px]">
                              {uiIsEn
                                ? `Live Comparison Matrix (${comparisonViewMode === 'management' && canViewFinancials ? 'Management Analysis' : 'Customer View'}):`
                                : `جدول المقارنة الفوري بين الخيارات (${comparisonViewMode === 'management' && canViewFinancials ? 'عرض الإدارة التحليلي' : 'عرض العميل'}):`}
                            </div>
                            <div className="inline-flex flex-wrap bg-slate-900 border border-slate-700 rounded-lg p-0.5 gap-0.5 text-[10px]">
                              <button
                                type="button"
                                onClick={() => setComparisonViewMode('customer')}
                                className={`min-h-[30px] px-2.5 py-1 rounded font-bold transition ${
                                  comparisonViewMode === 'customer' || !canViewFinancials
                                    ? 'bg-[#2457C5] text-white'
                                    : 'text-slate-300 hover:text-white'
                                }`}
                              >
                                {uiIsEn ? 'Customer View' : 'عرض العميل'}
                              </button>
                              {canViewFinancials && (
                                <button
                                  type="button"
                                  onClick={() => setComparisonViewMode('management')}
                                  className={`min-h-[30px] px-2.5 py-1 rounded font-bold transition ${
                                    comparisonViewMode === 'management'
                                      ? 'bg-[#2457C5] text-white'
                                      : 'text-slate-300 hover:text-white'
                                  }`}
                                >
                                  {uiIsEn ? 'Management (Cost & Profit)' : 'عرض الإدارة (التكاليف والأرباح)'}
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-[11px] border-collapse min-w-[620px]">
                              <thead>
                                <tr className="bg-slate-900 text-slate-300 border-b border-slate-800">
                                  <th className={`p-2 font-bold ${uiIsEn ? 'text-left' : 'text-right'}`}>
                                    {uiIsEn ? 'Technical / Financial Spec' : 'المعيار الفني / المالي'}
                                  </th>
                                  {comparisonOffersWithDeltas.map((o) => {
                                    const disp = o.commercialName || o.title;
                                    const techDisp = uiIsEn ? (o.technicalNameEn || o.technicalName) : o.technicalName;
                                    return (
                                      <th
                                        key={`bld-th-${o.id}`}
                                        className={`p-2 text-center font-black ${
                                          o.isRecommended ? 'text-amber-300 bg-amber-500/10' : 'text-white'
                                        }`}
                                      >
                                        <div>
                                          {o.label} — {disp} {o.isRecommended ? '★' : ''}
                                        </div>
                                        {techDisp && techDisp !== disp && (
                                          <div className="text-[9px] font-medium text-sky-300/90 mt-0.5">
                                            {techDisp}
                                          </div>
                                        )}
                                      </th>
                                    );
                                  })}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-800/80">
                                <tr>
                                  <td className="p-2 font-bold text-slate-400">
                                    {uiIsEn ? 'Inverter & AC Power' : 'الانفيرتر وقدرة AC'}
                                  </td>
                                  {comparisonOffersWithDeltas.map((o) => {
                                    const invList = normalizeOfferInverters(o);
                                    const invAcKw =
                                      Number(
                                        invList.reduce((s, inv) => s + Math.max(0, inv.quantity) * Math.max(0, inv.powerKw), 0).toFixed(2)
                                      ) ||
                                      o.inverterPowerKw ||
                                      0;
                                    return (
                                      <td key={`bld-inv-${o.id}`} className="p-2 text-center text-slate-200">
                                        <div className="font-mono font-bold text-sky-300">{invAcKw} kW AC</div>
                                        <div className="text-[10px] text-slate-300">
                                          {invList.length > 0
                                            ? invList.map((inv) => `${inv.quantity > 1 ? `${inv.quantity}× ` : ''}${inv.brand} ${inv.model}`).join(' + ')
                                            : o.inverterLabel}{' '}
                                          ({uiIsEn ? o.phaseType : o.phaseType === '3-Phase' ? '3 فاز' : '1 فاز'})
                                        </div>
                                      </td>
                                    );
                                  })}
                                </tr>
                                <tr>
                                  <td className="p-2 font-bold text-slate-400">
                                    {uiIsEn ? 'PV Array (DC kWp)' : 'الألواح وقدرة DC (kWp)'}
                                  </td>
                                  {comparisonOffersWithDeltas.map((o) => {
                                    const panList = normalizeOfferPanels(o);
                                    const invList = normalizeOfferInverters(o);
                                    const invAcKw =
                                      Number(
                                        invList.reduce((s, inv) => s + Math.max(0, inv.quantity) * Math.max(0, inv.powerKw), 0).toFixed(2)
                                      ) ||
                                      o.inverterPowerKw ||
                                      0;
                                    const dcAc = invAcKw > 0 && o.capacityKw > 0 ? (o.capacityKw / invAcKw).toFixed(2) : null;
                                    return (
                                      <td key={`bld-pan-${o.id}`} className="p-2 text-center font-mono text-slate-200">
                                        <div className="font-bold text-amber-300">
                                          {o.capacityKw} kWp {dcAc ? <span className="text-[10px] text-sky-300">(DC/AC {dcAc})</span> : null}
                                        </div>
                                        <div className="text-[10px] text-slate-300">
                                          {panList.length > 0
                                            ? panList.map((p) => `${p.quantity} × ${p.powerW}W ${p.brand}`).join(' + ')
                                            : `${o.panelCount} × ${o.panelPowerW}W (${o.panelBrand})`}
                                        </div>
                                      </td>
                                    );
                                  })}
                                </tr>
                                <tr>
                                  <td className="p-2 font-bold text-cyan-300">
                                    {uiIsEn ? 'Battery Brand & Model' : 'الشركة والموديل (البطاريات)'}
                                  </td>
                                  {comparisonOffersWithDeltas.map((o) => {
                                    const bm = normalizeOfferBatteries(o);
                                    return (
                                      <td key={`bld-bm-${o.id}`} className="p-2 text-center text-slate-200">
                                        {bm.totalKwh > 0
                                          ? uiIsEn
                                            ? bm.summaryTextEn
                                            : bm.summaryTextAr
                                          : uiIsEn
                                            ? 'Battery-Free'
                                            : 'بدون بطاريات'}
                                      </td>
                                    );
                                  })}
                                </tr>
                                <tr>
                                  <td className="p-2 font-bold text-cyan-300">
                                    {uiIsEn ? 'Battery Quantity' : 'عدد البطاريات'}
                                  </td>
                                  {comparisonOffersWithDeltas.map((o) => {
                                    const bm = normalizeOfferBatteries(o);
                                    return (
                                      <td key={`bld-bq-${o.id}`} className="p-2 text-center font-mono font-bold text-amber-300">
                                        {bm.totalUnits}
                                      </td>
                                    );
                                  })}
                                </tr>
                                <tr>
                                  <td className="p-2 font-bold text-cyan-300">
                                    {uiIsEn ? 'Capacity per Battery (kWh)' : 'سعة البطارية الواحدة (kWh)'}
                                  </td>
                                  {comparisonOffersWithDeltas.map((o) => {
                                    const bm = normalizeOfferBatteries(o);
                                    return (
                                      <td key={`bld-bc-${o.id}`} className="p-2 text-center font-mono text-cyan-300">
                                        {bm.entries.length > 1
                                          ? bm.entries.map((e) => `${e.capacityPerBatteryKwh} kWh`).join(' / ')
                                          : bm.primaryUnitKwh > 0
                                            ? `${bm.primaryUnitKwh} kWh`
                                            : '—'}
                                      </td>
                                    );
                                  })}
                                </tr>
                                <tr>
                                  <td className="p-2 font-bold text-emerald-300">
                                    {uiIsEn ? 'Total Storage (kWh)' : 'إجمالي التخزين (kWh)'}
                                  </td>
                                  {comparisonOffersWithDeltas.map((o) => {
                                    const bm = normalizeOfferBatteries(o);
                                    return (
                                      <td key={`bld-bt-${o.id}`} className="p-2 text-center font-mono font-black text-emerald-300">
                                        {bm.totalKwh} kWh
                                      </td>
                                    );
                                  })}
                                </tr>
                                <tr>
                                  <td className="p-2 font-bold text-sky-300">
                                    {uiIsEn ? 'Selling Price per kWp' : 'سعر البيع لكل kWp'}
                                  </td>
                                  {comparisonOffersWithDeltas.map((o) => (
                                    <td key={`bld-skw-${o.id}`} className="p-2 text-center font-mono text-sky-300">
                                      {o.sellingPricePerKwIls ? `${formatMoney(o.sellingPricePerKwIls)}/kWp` : '—'}
                                    </td>
                                  ))}
                                </tr>
                                <tr>
                                  <td className="p-2 font-bold text-cyan-300">
                                    {uiIsEn ? 'Storage Price per kWh' : 'سعر التخزين لكل kWh'}
                                  </td>
                                  {comparisonOffersWithDeltas.map((o) => (
                                    <td key={`bld-skwh-${o.id}`} className="p-2 text-center font-mono text-cyan-300">
                                      {o.batteryKwh > 0
                                        ? `${formatMoney(o.batterySellingPricePerKwhIls || o.pricePerKwhIls || 0)}/kWh`
                                        : '—'}
                                    </td>
                                  ))}
                                </tr>
                                {canViewFinancials && comparisonViewMode === 'management' && (
                                  <>
                                    <tr className="bg-[#2457C5]/10">
                                      <td className="p-2 font-bold text-sky-200">
                                        {uiIsEn ? 'Actual System Cost' : 'التكلفة الفعلية للنظام'}
                                      </td>
                                      {comparisonOffersWithDeltas.map((o) => (
                                        <td key={`bld-cost-${o.id}`} className="p-2 text-center font-mono font-bold text-white">
                                          {formatMoney(o.totalSystemCostIls || 0)}
                                        </td>
                                      ))}
                                    </tr>
                                    <tr className="bg-[#2457C5]/10">
                                      <td className="p-2 font-bold text-sky-200">
                                        {uiIsEn ? 'Cost/kWp & Battery/kWh' : 'تكلفة/kWp & تكلفة بطارية/kWh'}
                                      </td>
                                      {comparisonOffersWithDeltas.map((o) => (
                                        <td key={`bld-uc-${o.id}`} className="p-2 text-center font-mono text-slate-300 text-[10px]">
                                          <div>{formatMoney(o.costPerKwIls || 0)}/kWp</div>
                                          {o.batteryKwh > 0 && (
                                            <div className="text-cyan-300">{formatMoney(o.batteryCostPerKwhIls || 0)}/kWh</div>
                                          )}
                                        </td>
                                      ))}
                                    </tr>
                                    <tr className="bg-[#2457C5]/10">
                                      <td className="p-2 font-bold text-emerald-300">
                                        {uiIsEn ? 'Net Profit (Margin% / Markup%)' : 'صافي الربح (هامش % / إضافة %)'}
                                      </td>
                                      {comparisonOffersWithDeltas.map((o) => (
                                        <td key={`bld-prof-${o.id}`} className="p-2 text-center font-mono font-bold text-emerald-300">
                                          <div>{formatMoney(o.profitAmountIls || 0)}</div>
                                          <div className="text-[10px] text-slate-300">
                                            {uiIsEn
                                              ? `Margin ${o.profitPercentage ?? 0}% · Markup ${o.markupPercentage ?? 0}%`
                                              : `هامش ${o.profitPercentage ?? 0}% · إضافة ${o.markupPercentage ?? 0}%`}
                                          </div>
                                        </td>
                                      ))}
                                    </tr>
                                    <tr className="bg-[#2457C5]/10">
                                      <td className="p-2 font-bold text-amber-300">
                                        {uiIsEn ? 'Min Sell Price & Cost Delta' : 'الحد الأدنى للبيع & فرق التكلفة عن المرجع'}
                                      </td>
                                      {comparisonOffersWithDeltas.map((o) => (
                                        <td key={`bld-min-${o.id}`} className="p-2 text-center font-mono text-[10px]">
                                          <div className="text-amber-300">
                                            {uiIsEn ? 'Min:' : 'أدنى:'} {formatMoney(o.minSellingPriceIls || 0)}
                                          </div>
                                          <div className="text-slate-300">
                                            {uiIsEn ? 'Cost Δ:' : 'فرق التكلفة:'}{' '}
                                            {(o.costDeltaVsBaselineIls || 0) === 0
                                              ? uiIsEn
                                                ? 'Baseline (0)'
                                                : 'مرجع (0)'
                                              : `${(o.costDeltaVsBaselineIls || 0) > 0 ? '+' : ''}${formatMoney(o.costDeltaVsBaselineIls || 0)}`}
                                          </div>
                                        </td>
                                      ))}
                                    </tr>
                                  </>
                                )}
                                <tr>
                                  <td className="p-2 font-bold text-amber-400">
                                    {uiIsEn ? 'Customer Final Price' : 'السعر النهائي للعميل'}
                                  </td>
                                  {comparisonOffersWithDeltas.map((o) => (
                                    <td key={`bld-fp-${o.id}`} className="p-2 text-center font-mono font-black text-amber-300">
                                      {formatMoney(o.finalPriceIls)}
                                    </td>
                                  ))}
                                </tr>
                                <tr>
                                  <td className="p-2 font-bold text-indigo-300">
                                    {uiIsEn ? 'Baseline Delta (Δ)' : 'الفرق عن المرجع (Δ)'}
                                  </td>
                                  {comparisonOffersWithDeltas.map((o) => {
                                    const pDelta = o.priceDeltaVsBaselineIls || 0;
                                    const profDelta = o.profitDeltaVsBaselineIls || 0;
                                    return (
                                      <td key={`bld-delta-${o.id}`} className="p-2 text-center font-mono text-[10px]">
                                        <div className={pDelta === 0 ? 'text-slate-400' : pDelta > 0 ? 'text-amber-300' : 'text-emerald-300'}>
                                          {pDelta === 0
                                            ? uiIsEn
                                              ? 'Baseline Option'
                                              : 'خيار مرجعي'
                                            : `${uiIsEn ? 'Price:' : 'السعر:'} ${pDelta > 0 ? '+' : ''}${formatMoney(pDelta)}`}
                                        </div>
                                        {canViewFinancials && comparisonViewMode === 'management' && pDelta !== 0 && (
                                          <div className={profDelta >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                                            {uiIsEn ? 'Profit:' : 'الربح:'} {profDelta > 0 ? '+' : ''}{formatMoney(profDelta)}
                                          </div>
                                        )}
                                      </td>
                                    );
                                  })}
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* EXPANDABLE PANEL 1: FINANCIAL SETTINGS, EXTRA CHARGES & MARGIN */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden text-xs">
                <button
                  type="button"
                  onClick={() => setExpandedPanels((p) => ({ ...p, finance: !p.finance }))}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 hover:bg-slate-950/60 transition"
                >
                  <div className="flex items-center gap-2">
                    <Coins className="w-4 h-4 text-amber-400" />
                    <span className="font-black text-white">التسعير والخصم والضريبة والمصاريف الإضافية</span>
                    {activeBuilderFinancials.discount > 0 && (
                      <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 font-mono text-[10px] tabular-nums">
                        خصم {formatMoney(activeBuilderFinancials.discount)}
                      </span>
                    )}
                    {builderStructuredExtrasTotal > 0 && (
                      <span className="px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 font-mono text-[10px] tabular-nums">
                        إضافي {formatMoney(builderStructuredExtrasTotal)}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {canViewFinancials && !isComparisonOffer && (
                      <span className={`font-mono font-bold text-[11px] tabular-nums ${marginToneClass}`}>
                        هامش {builderProfitMargin}%
                      </span>
                    )}
                    {expandedPanels.finance ? (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronLeft className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                </button>

                {expandedPanels.finance && (
                  <div className="p-4 border-t border-slate-800 space-y-4">
                    {/* Quick Tools Bar: Installation Calculator, Pricing Simulator, Rule Source */}
                    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/75 border border-slate-800 rounded-xl p-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-bold text-slate-300">القاعدة المطبقة:</span>
                        <span className="px-2 py-0.5 rounded-lg bg-[#2457C5]/20 border border-[#2457C5]/45 text-sky-200 font-bold text-[10px]">
                          {PRICING_RULE_SOURCE_LABELS[appliedPricingRuleSource]?.ar || 'الافتراضي للشركة'}
                        </span>
                        {customerPricingTier && (
                          <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-bold text-[10px]">
                            فئة العميل: {customerPricingTier}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setInstallCalcOpen(true)}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sky-300 font-bold text-[11px] flex items-center gap-1"
                        >
                          <Calculator className="w-3.5 h-3.5" />
                          <span>حاسبة التركيب</span>
                        </button>
                        {canViewFinancials && (
                          <button
                            type="button"
                            onClick={() => setSimulatorOpen(true)}
                            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#2457C5] hover:bg-[#1D46A3] text-white font-bold text-[11px] flex items-center gap-1"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                            <span>محاكي التسعير</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Tax & General Discount */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-slate-300 font-bold mb-1">احتساب الضريبة</label>
                        <select
                          value={taxMode}
                          onChange={(e) => setTaxMode(e.target.value as 'exclusive' | 'inclusive' | 'none')}
                          className="w-full min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white"
                        >
                          <option value="inclusive">شامل الضريبة ({vatRate}%)</option>
                          <option value="exclusive">إضافة {vatRate}% ضريبة</option>
                          <option value="none">بدون ضريبة</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-slate-300 font-bold mb-1">
                          الخصم العام ({currencySymbol})
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={Number(convertFromIls(discountIls).toFixed(2))}
                          onChange={(e) =>
                            setDiscountIls(convertToIls(Math.max(0, Number(e.target.value) || 0)))
                          }
                          className="w-full min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-rose-300 font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 font-bold mb-1">نسبة الخصم (%)</label>
                        <div className="relative">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            value={
                              activeBuilderFinancials.rawSubTotal > 0
                                ? Number(
                                    ((discountIls / activeBuilderFinancials.rawSubTotal) * 100).toFixed(1)
                                  )
                                : 0
                            }
                            onChange={(e) => {
                              const pct = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                              setDiscountIls(
                                Math.round((activeBuilderFinancials.rawSubTotal * pct) / 100)
                              );
                            }}
                            className="w-full min-h-[38px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 pl-8 text-rose-300 font-mono tabular-nums"
                          />
                          <Percent className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        </div>
                      </div>
                    </div>

                    {/* Structured Extra Charges */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-800">
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">التركيب ({currencySymbol})</label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={Number(convertFromIls(extraCharges.installation || 0).toFixed(2))}
                          onChange={(e) =>
                            setExtraCharges((p) => ({
                              ...p,
                              installation: convertToIls(Math.max(0, Number(e.target.value) || 0)),
                            }))
                          }
                          className="w-full min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1 text-white font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">النقل ({currencySymbol})</label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={Number(convertFromIls(extraCharges.transport || 0).toFixed(2))}
                          onChange={(e) =>
                            setExtraCharges((p) => ({
                              ...p,
                              transport: convertToIls(Math.max(0, Number(e.target.value) || 0)),
                            }))
                          }
                          className="w-full min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1 text-white font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">العمالة ({currencySymbol})</label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={Number(convertFromIls(extraCharges.labor || 0).toFixed(2))}
                          onChange={(e) =>
                            setExtraCharges((p) => ({
                              ...p,
                              labor: convertToIls(Math.max(0, Number(e.target.value) || 0)),
                            }))
                          }
                          className="w-full min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1 text-white font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-300 mb-1">أخرى ({currencySymbol})</label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={Number(convertFromIls(extraCharges.other || 0).toFixed(2))}
                          onChange={(e) =>
                            setExtraCharges((p) => ({
                              ...p,
                              other: convertToIls(Math.max(0, Number(e.target.value) || 0)),
                            }))
                          }
                          className="w-full min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1 text-white font-mono tabular-nums"
                        />
                      </div>
                    </div>

                    {/* Role-Gated Internal Costing, 7-Stage Breakdown, Margin vs Markup & Compliance */}
                    {canViewFinancials && (
                      <div className="bg-slate-950 border border-[#2457C5]/35 rounded-xl p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-slate-200 flex items-center gap-1.5">
                            <Lock className="w-3.5 h-3.5 text-[#2457C5]" />
                            <span>إعدادات التكلفة والربح المستهدف (للإدارة فقط)</span>
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            {!isComparisonOffer && (
                              <div className="inline-flex bg-slate-900 border border-slate-700 rounded-lg p-0.5 gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => setPricingMode('sell_prices')}
                                  className={`px-2.5 py-1 rounded text-[11px] font-bold transition ${
                                    pricingMode === 'sell_prices'
                                      ? 'bg-[#2457C5] text-white'
                                      : 'text-slate-300 hover:text-white'
                                  }`}
                                >
                                  أسعار بيع البنود
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPricingMode('cost_plus')}
                                  className={`px-2.5 py-1 rounded text-[11px] font-bold transition ${
                                    pricingMode === 'cost_plus'
                                      ? 'bg-[#2457C5] text-white'
                                      : 'text-slate-300 hover:text-white'
                                  }`}
                                >
                                  التكلفة + الربح
                                </button>
                              </div>
                            )}

                            {/* Margin vs Markup Selector */}
                            <div className="inline-flex bg-slate-900 border border-slate-700 rounded-lg p-0.5 gap-0.5">
                              <button
                                type="button"
                                disabled={!rolePricingPerms.canChangePricingMethod}
                                onClick={() => handleApplyProfitPercent(targetProfitPercent, 'margin')}
                                className={`px-2 py-1 rounded text-[10px] font-bold transition ${
                                  pricingMethod === 'margin'
                                    ? 'bg-emerald-600 text-white'
                                    : 'text-slate-300 hover:text-white disabled:opacity-45'
                                }`}
                              >
                                Margin (هامش)
                              </button>
                              <button
                                type="button"
                                disabled={!rolePricingPerms.canChangePricingMethod}
                                onClick={() => handleApplyProfitPercent(targetProfitPercent, 'markup')}
                                className={`px-2 py-1 rounded text-[10px] font-bold transition ${
                                  pricingMethod === 'markup'
                                    ? 'bg-emerald-600 text-white'
                                    : 'text-slate-300 hover:text-white disabled:opacity-45'
                                }`}
                              >
                                Markup (إضافة)
                              </button>
                            </div>
                          </div>
                        </div>

                        {!isComparisonOffer && (
                          <>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                              <div>
                                <label className="block text-[11px] text-slate-400 mb-1">الحديد والتركيب ({currencySymbol})</label>
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  value={Number(convertFromIls(steelCost).toFixed(2))}
                                  onChange={(e) =>
                                    setSteelCost(convertToIls(Math.max(0, Number(e.target.value) || 0)))
                                  }
                                  className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-400 mb-1">القواطع والحماية ({currencySymbol})</label>
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  value={Number(convertFromIls(breakersCost).toFixed(2))}
                                  onChange={(e) =>
                                    setBreakersCost(convertToIls(Math.max(0, Number(e.target.value) || 0)))
                                  }
                                  className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-400 mb-1">تكاليف إضافية ({currencySymbol})</label>
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  value={Number(convertFromIls(extraCosts).toFixed(2))}
                                  onChange={(e) =>
                                    setExtraCosts(convertToIls(Math.max(0, Number(e.target.value) || 0)))
                                  }
                                  className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono tabular-nums"
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-800/80">
                              <div>
                                <label className="block text-[11px] text-emerald-300 font-bold mb-1">
                                  الربح المستهدف ({currencySymbol})
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  value={Number(
                                    convertFromIls(
                                      pricingMode === 'cost_plus' ? profitCost : Math.max(0, builderActualProfit)
                                    ).toFixed(2)
                                  )}
                                  onChange={(e) => {
                                    setPricingMode('cost_plus');
                                    setAppliedPricingRuleSource('manual_override');
                                    setProfitCost(convertToIls(Math.max(0, Number(e.target.value) || 0)));
                                  }}
                                  className="w-full min-h-[38px] bg-slate-900 border border-emerald-500/45 rounded-lg px-2.5 py-1 text-emerald-300 font-mono font-bold tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-300 mb-1">
                                  نسبة {pricingMethod === 'markup' ? 'الإضافة (Markup %)' : 'الهامش (Margin %)'}
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  max={95}
                                  step="0.5"
                                  value={targetProfitPercent}
                                  onChange={(e) => handleApplyProfitPercent(Number(e.target.value) || 0)}
                                  className="w-full min-h-[38px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-amber-400 font-bold mb-1">
                                  السعر النهائي للعميل ({currencySymbol})
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step="any"
                                  value={Number(convertFromIls(activeBuilderFinancials.finalTotal).toFixed(2))}
                                  onChange={(e) => handleDirectFinalPriceChange(Number(e.target.value) || 0)}
                                  className="w-full min-h-[38px] bg-amber-500/10 border border-amber-500/60 rounded-lg px-2.5 py-1 text-amber-300 font-mono font-black tabular-nums"
                                />
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] text-slate-400">تطبيق سريع:</span>
                              {[12, 15, 20, 25, 30].map((pct) => (
                                <button
                                  key={pct}
                                  type="button"
                                  onClick={() => handleApplyProfitPercent(pct)}
                                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-emerald-300 font-mono text-[11px] font-bold"
                                >
                                  {pct}%
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => handleApplyProfitPreset(10000)}
                                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold"
                              >
                                كاش (10k)
                              </button>
                              <button
                                type="button"
                                onClick={() => handleApplyProfitPreset(15000)}
                                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-amber-500/40 text-amber-300 text-[11px] font-bold"
                              >
                                شيكات (15k)
                              </button>
                            </div>
                          </>
                        )}

                        {/* 7-Stage Pricing Matrix */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5 pt-2 border-t border-slate-800 text-[10px] font-mono tabular-nums">
                          <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                            <span className="text-slate-400 font-sans block">1. التكلفة الفعلية</span>
                            <strong className="text-white">{formatMoney(sevenStagePricing.actualCostIls)}</strong>
                          </div>
                          <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                            <span className="text-slate-400 font-sans block">2. الربح الصافي</span>
                            <strong className="text-emerald-300">
                              {formatMoney(sevenStagePricing.actualProfitIls)}
                            </strong>
                          </div>
                          <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                            <span className="text-slate-400 font-sans block">3. قبل الخصم</span>
                            <strong className="text-slate-200">{formatMoney(sevenStagePricing.sellingBeforeDiscountIls)}</strong>
                          </div>
                          <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                            <span className="text-slate-400 font-sans block">4. الخصم</span>
                            <strong className="text-rose-300">{formatMoney(sevenStagePricing.discountIls)}</strong>
                          </div>
                          <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                            <span className="text-slate-400 font-sans block">5. صافي بعد الخصم</span>
                            <strong className="text-sky-300">{formatMoney(sevenStagePricing.sellingAfterDiscountIls)}</strong>
                          </div>
                          <div className="bg-slate-900 border border-slate-800 rounded-lg p-2">
                            <span className="text-slate-400 font-sans block">6. الضريبة</span>
                            <strong className="text-slate-300">{formatMoney(sevenStagePricing.taxIls)}</strong>
                          </div>
                          <div className="bg-[#2457C5]/15 border border-[#2457C5]/40 rounded-lg p-2">
                            <span className="text-sky-200 font-sans block">7. المبلغ للعميل</span>
                            <strong className="text-amber-300">{formatMoney(sevenStagePricing.finalCustomerAmountIls)}</strong>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
                          <span>
                            الهامش الفعلي: <strong className={marginToneClass}>{builderProfitMargin}%</strong> ·
                            نسبة الإضافة: <strong className="text-sky-300">{builderMarkupPercent}%</strong>
                          </span>
                          <span>
                            الحد الأدنى المعتمد للبيع:{' '}
                            <strong className="text-amber-300">
                              {formatMoney(builderPricingCompliance.minSellingPriceIls)}
                            </strong>
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Pricing Compliance & Approval Workflow Banner */}
                    {builderPricingCompliance.requiresApproval && (
                      <div
                        className={`rounded-xl p-3.5 border space-y-2.5 ${
                          approvalStatus === 'approved'
                            ? 'bg-emerald-950/35 border-emerald-500/45'
                            : 'bg-rose-950/35 border-rose-500/45'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`font-black flex items-center gap-1.5 ${
                              approvalStatus === 'approved' ? 'text-emerald-300' : 'text-rose-300'
                            }`}
                          >
                            <ShieldAlert className="w-4 h-4 shrink-0" />
                            <span>
                              {approvalStatus === 'approved'
                                ? `استثناء تسعير معتمد إدارياً${approvedByState ? ` (${approvedByState})` : ''}`
                                : 'تنبيه التزام التسعير — يتطلب موافقة الإدارة'}
                            </span>
                          </span>
                          {quoteStatus === 'awaiting_approval' && (
                            <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                              بانتظار موافقة الإدارة
                            </span>
                          )}
                        </div>

                        <ul className="list-disc pr-5 text-[11px] text-rose-200 space-y-0.5">
                          {builderPricingCompliance.violations.map((v, idx) => (
                            <li key={`${v.code}-${idx}`}>{v.messageAr}</li>
                          ))}
                        </ul>

                        {approvalStatus !== 'approved' && (
                          <div className="flex flex-col sm:flex-row gap-2 pt-1">
                            <input
                              type="text"
                              value={approvalReasonDraft}
                              onChange={(e) => setApprovalReasonDraft(e.target.value)}
                              placeholder="سبب الاستثناء أو مبرر السعر المقترح..."
                              className="flex-1 min-h-[36px] bg-slate-950 border border-slate-700 rounded-lg px-3 py-1 text-white"
                            />
                            {!rolePricingPerms.canApproveExceptions ? (
                              <button
                                type="button"
                                onClick={handleRequestPricingApproval}
                                className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black whitespace-nowrap"
                              >
                                إرسال لطلب موافقة الإدارة
                              </button>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleGrantOrRejectPricingApproval('approve')}
                                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black whitespace-nowrap"
                                >
                                  اعتماد الاستثناء
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleGrantOrRejectPricingApproval('reject')}
                                  className="min-h-[36px] px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold whitespace-nowrap"
                                >
                                  رفض
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* EXPANDABLE PANEL 2: COMMERCIAL TERMS & INTERNAL NOTES */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden text-xs">
                <button
                  type="button"
                  onClick={() => setExpandedPanels((p) => ({ ...p, terms: !p.terms }))}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 hover:bg-slate-950/60 transition"
                >
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-sky-400" />
                    <span className="font-black text-white">الشروط التجارية والملاحظات (للعميل + ملاحظات داخلية)</span>
                  </div>
                  {expandedPanels.terms ? (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronLeft className="w-4 h-4 text-slate-400" />
                  )}
                </button>

                {expandedPanels.terms && (
                  <div className="p-4 border-t border-slate-800 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">شروط الدفع</label>
                        <input
                          type="text"
                          value={paymentTerms}
                          onChange={(e) => setPaymentTerms(e.target.value)}
                          className="w-full min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">التوريد والتركيب</label>
                        <input
                          type="text"
                          value={deliveryTerms}
                          onChange={(e) => setDeliveryTerms(e.target.value)}
                          className="w-full min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">ملخص الكفالة</label>
                        <input
                          type="text"
                          value={warrantyTerms}
                          onChange={(e) => setWarrantyTerms(e.target.value)}
                          className="w-full min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1 text-white"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="font-bold text-slate-300">ملاحظات العميل (تظهر في PDF)</label>
                        <button
                          type="button"
                          onClick={() => setNotes(DEFAULT_QUOTATION_NOTES)}
                          className="text-[11px] text-amber-300 hover:underline font-bold"
                        >
                          استعادة الافتراضي
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_NOTE_CLAUSES.map((clause) => (
                          <button
                            key={clause}
                            type="button"
                            onClick={() =>
                              setNotes((prev) =>
                                prev.includes(clause) ? prev : `${prev ? `${prev}\n` : ''}${clause}`
                              )
                            }
                            className="px-2 py-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-300 text-[11px] transition"
                          >
                            + {clause}
                          </button>
                        ))}
                      </div>
                      <textarea
                        rows={3}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white leading-relaxed"
                      />
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-slate-800">
                      <label className="font-bold text-amber-300 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" />
                        <span>ملاحظات داخلية للفريق (لا تظهر للعميل في التقرير)</span>
                      </label>
                      <textarea
                        rows={2}
                        value={internalNotes}
                        onChange={(e) => setInternalNotes(e.target.value)}
                        placeholder="تفاصيل التفاوض، خصم موافق عليه من الإدارة، ملاحظات الكشف الفني..."
                        className="w-full bg-amber-950/15 border border-amber-500/30 rounded-xl px-3 py-2 text-amber-100 placeholder:text-slate-500"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* EXPANDABLE PANEL 3: TECHNICAL OVERRIDES, LETTERHEAD & VERSION NOTE */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden text-xs">
                <button
                  type="button"
                  onClick={() => setExpandedPanels((p) => ({ ...p, tech: !p.tech }))}
                  className="w-full px-4 py-3 flex items-center justify-between gap-2 hover:bg-slate-950/60 transition"
                >
                  <div className="flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-emerald-400" />
                    <span className="font-black text-white">المؤشرات الفنية والترويسة وسبب النسخة</span>
                  </div>
                  {expandedPanels.tech ? (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronLeft className="w-4 h-4 text-slate-400" />
                  )}
                </button>

                {expandedPanels.tech && (
                  <div className="p-4 border-t border-slate-800 space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">عدد BMS</label>
                        <input
                          type="number"
                          min={0}
                          placeholder={String(currentSystemSummary.bmsCount)}
                          value={bmsCountOverride}
                          onChange={(e) => setBmsCountOverride(e.target.value)}
                          className="w-full min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1 text-white font-mono text-center"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">عدد Cabinet</label>
                        <input
                          type="number"
                          min={0}
                          placeholder={String(currentSystemSummary.cabinetCount)}
                          value={cabinetCountOverride}
                          onChange={(e) => setCabinetCountOverride(e.target.value)}
                          className="w-full min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1 text-white font-mono text-center"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">التوصيل</label>
                        <select
                          value={phaseTypeOverride}
                          onChange={(e) => setPhaseTypeOverride(e.target.value as '' | '1-Phase' | '3-Phase')}
                          className="w-full min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1 text-white"
                        >
                          <option value="">تلقائي ({currentSystemSummary.phaseType})</option>
                          <option value="3-Phase">3 فاز</option>
                          <option value="1-Phase">1 فاز</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">تعرفة الكهرباء (₪/kWh)</label>
                        <input
                          type="number"
                          step="0.01"
                          min={0.1}
                          value={kwhTariffIls}
                          onChange={(e) => {
                            const nextTariff = Math.max(0.1, Number(e.target.value) || DEFAULT_KWH_TARIFF_ILS);
                            setKwhTariffIls(nextTariff);
                            if (isComparisonOffer && comparisonOffers.length > 0) {
                              setComparisonOffers((prev) =>
                                prev.map((o) => {
                                  const mKwh = estimateMonthlyKwhFromPanels(
                                    o.panelCount,
                                    o.panelPowerW,
                                    o.capacityKw
                                  );
                                  return {
                                    ...o,
                                    capacityKw: computeSolarArrayKwp(
                                      o.panelCount,
                                      o.panelPowerW,
                                      o.capacityKw
                                    ),
                                    expectedMonthlyKwh: mKwh,
                                    expectedMonthlySavingsIls: Math.round(mKwh * nextTariff),
                                  };
                                })
                              );
                            }
                          }}
                          className="w-full min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1 text-white font-mono text-center"
                        />
                      </div>
                    </div>

                    {templateType === 'executive' && (
                      <div>
                        <label className="block text-amber-300 font-bold mb-1">
                          الوصف التنفيذي للنظام (التقرير التنفيذي)
                        </label>
                        <textarea
                          rows={2}
                          value={systemDescription}
                          onChange={(e) => setSystemDescription(e.target.value)}
                          placeholder="ملخص تنفيذي عن كفاءة المنظومة وأهداف التوفير..."
                          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        value={companyPhone}
                        onChange={(e) => setCompanyPhone(e.target.value)}
                        placeholder="هاتف الشركة بالتقرير"
                        className="min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1 text-white font-mono"
                      />
                      <input
                        type="text"
                        value={companyEmail}
                        onChange={(e) => setCompanyEmail(e.target.value)}
                        placeholder="بريد الشركة"
                        className="min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1 text-white font-mono"
                      />
                      <input
                        type="text"
                        value={companyWebsite}
                        onChange={(e) => setCompanyWebsite(e.target.value)}
                        placeholder="الموقع الإلكتروني"
                        className="min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1 text-white font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">سبب التعديل / ملاحظة النسخة</label>
                      <input
                        type="text"
                        value={versionReasonInput}
                        onChange={(e) => setVersionReasonInput(e.target.value)}
                        placeholder="مثال: تعديل عدد الألواح وتخفيض السعر للعميل"
                        className="w-full min-h-[36px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT/LEFT STICKY SUMMARY SIDEBAR OR LIVE CUSTOMER PREVIEW */}
            <aside
              className={`xl:sticky xl:top-20 space-y-3 ${
                livePreviewOpen
                  ? isComparisonOffer
                    ? 'xl:col-span-4'
                    : 'xl:col-span-4'
                  : isComparisonOffer
                    ? 'xl:col-span-12'
                    : 'xl:col-span-3'
              }`}
            >
              {livePreviewOpen ? (
                <div className="bg-slate-900 border border-sky-500/40 rounded-2xl overflow-hidden flex flex-col">
                  <div className="px-3.5 py-2.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <Eye className="w-4 h-4 text-sky-400 shrink-0" />
                      <span className="font-black text-white truncate">
                        معاينة العميل الحية ({documentLang === 'en' ? 'EN' : 'AR'})
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono font-black text-amber-400 tabular-nums">
                        {formatMoney(activeBuilderFinancials.finalTotal)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setLivePreviewOpen(false)}
                        className="p-1 rounded-lg bg-slate-800 text-slate-300 hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="bg-slate-800/75 p-2 overflow-auto max-h-[76vh]">
                    <div className="origin-top scale-[0.42] sm:scale-[0.52] lg:scale-[0.44] 2xl:scale-[0.54] mx-auto w-[210mm]">
                      <QuotationOfficialReportSheet
                        quotation={buildCurrentQuoteSnapshot()}
                        products={products}
                        settings={settings}
                        formatMoney={formatMoney}
                        vatRate={vatRate}
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3.5">
                  <div className="border-b border-slate-800 pb-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-mono text-amber-400 font-bold tabular-nums">
                        {quotationNumber} · V{currentVersion}
                      </span>
                      <span className="font-bold text-slate-300">
                        {isComparisonOffer
                          ? `مقارنة (${comparisonOffers.length})`
                          : `${currentSystemSummary.systemType} · ${currentSystemSummary.phaseType}`}
                      </span>
                    </div>
                    <div className="font-black text-white text-sm truncate">
                      {clientName.trim() || 'عميل جديد'}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {projectName.trim() || autoProjectTitleHint}
                    </div>
                  </div>

                  {/* Final Customer Price */}
                  <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-3.5 space-y-1.5 text-center">
                    <div className="text-[11px] font-bold text-amber-200">
                      {isComparisonOffer ? 'سعر الخيار الموصى به' : 'السعر النهائي للعميل'}
                    </div>
                    <div className="text-2xl font-black font-mono text-amber-400 tabular-nums">
                      {formatMoney(activeBuilderFinancials.finalTotal)}
                    </div>
                    <div className="text-[10px] text-slate-300 font-mono tabular-nums">
                      {taxMode === 'none'
                        ? 'بدون ضريبة مضافة'
                        : taxMode === 'exclusive'
                          ? `شامل ضريبة ${vatRate}% (${formatMoney(activeBuilderFinancials.taxAmount)})`
                          : `شامل ضريبة ${vatRate}%`}
                      {activeBuilderFinancials.groupsDiscountTotal > 0
                        ? ` · خصم مجموعات ${formatMoney(activeBuilderFinancials.groupsDiscountTotal)}`
                        : ''}
                      {activeBuilderFinancials.discount > 0
                        ? ` · خصم ${formatMoney(activeBuilderFinancials.discount)}`
                        : ''}
                    </div>
                  </div>

                  {/* System KPIs */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
                      <div className="text-[10px] text-slate-400 flex items-center gap-1">
                        <Sun className="w-3 h-3 text-amber-400" /> القدرة
                      </div>
                      <div className="font-mono font-black text-white tabular-nums mt-0.5">
                        {currentSystemSummary.totalKwp} kWp
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono tabular-nums">
                        {currentSystemSummary.panelCount} لوح
                      </div>
                    </div>
                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5">
                      <div className="text-[10px] text-slate-400 flex items-center gap-1">
                        <BatteryCharging className="w-3 h-3 text-emerald-400" /> التخزين والبطاريات
                      </div>
                      <div className="font-mono font-black text-white tabular-nums mt-0.5">
                        {currentSystemSummary.totalBatteryKwh > 0
                          ? `${currentSystemSummary.totalBatteryKwh} kWh`
                          : 'بدون'}
                      </div>
                      <div className="text-[10px] text-cyan-300 font-mono tabular-nums truncate" title={currentSystemSummary.batteryQtyCapText}>
                        {currentSystemSummary.totalBatteryKwh > 0
                          ? currentSystemSummary.batteryQtyCapText || `${currentSystemSummary.batteryCount} × ${currentSystemSummary.batteryUnitKwh} kWh`
                          : 'On-Grid'}
                      </div>
                    </div>
                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 col-span-2 flex items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-400 flex items-center gap-1 shrink-0">
                        <Cpu className="w-3 h-3 text-sky-400" /> الانفيرتر
                      </span>
                      <span className="font-bold text-white text-[11px] truncate" title={currentSystemSummary.inverterLabel}>
                        {currentSystemSummary.inverterLabel}
                      </span>
                    </div>
                  </div>

                  {/* Role-Gated Internal Cost & Margin */}
                  {canViewFinancials && !isComparisonOffer && (
                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-slate-300">
                        <span>التكلفة الإجمالية:</span>
                        <span className="font-mono font-bold tabular-nums text-sky-300">
                          {formatMoney(builderProjectCost)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-300">
                        <span>الحديد والإضافات:</span>
                        <span className="font-mono tabular-nums">
                          {formatMoney(builderOverheadCost)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-1.5 border-t border-slate-800 font-black">
                        <span className="text-slate-200">صافي الربح ({builderProfitMargin}%):</span>
                        <span className={`font-mono tabular-nums ${marginToneClass}`}>
                          {formatMoney(builderActualProfit)}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Quick Actions */}
                  <div className="space-y-2 text-xs">
                    <button
                      type="button"
                      onClick={() => handleSaveQuotationInPlace(isEditingLockedRecord)}
                      className="w-full min-h-[42px] py-2 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center justify-center gap-1.5 transition whitespace-nowrap"
                    >
                      <BookmarkPlus className="w-4 h-4" />
                      <span>
                        {isEditingLockedRecord
                          ? `حفظ كنسخة V${currentVersion + 1}`
                          : `حفظ العرض (V${currentVersion})`}
                      </span>
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewModalQuote(buildCurrentQuoteSnapshot())}
                        className="min-h-[38px] py-1.5 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold flex items-center justify-center gap-1 transition"
                      >
                        <Eye className="w-4 h-4" />
                        <span>معاينة A4</span>
                      </button>
                      <button
                        type="button"
                        disabled={isExportingPdf}
                        onClick={() => void handleExportQuotationPdf(buildCurrentQuoteSnapshot())}
                        className="min-h-[38px] py-1.5 px-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold flex items-center justify-center gap-1 disabled:opacity-50 transition"
                      >
                        <FileDown className="w-4 h-4" />
                        <span>{isExportingPdf ? '...' : 'PDF'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </aside>
          </div>

          {/* Mobile / Tablet Slide-Up Catalog & Templates Drawer */}
          {mobileCatalogOpen && !isComparisonOffer && (
            <div
              className="xl:hidden fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
              onClick={() => setMobileCatalogOpen(false)}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="bg-slate-900 border border-slate-700 rounded-t-2xl sm:rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl"
              >
                <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setCatalogSideTab('catalog')}
                      className={`min-h-[36px] px-3 py-1 rounded-lg font-bold ${
                        catalogSideTab === 'catalog'
                          ? 'bg-amber-500 text-slate-950 font-black'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      الكتالوج ({products.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setCatalogSideTab('templates')}
                      className={`min-h-[36px] px-3 py-1 rounded-lg font-bold ${
                        catalogSideTab === 'templates'
                          ? 'bg-amber-500 text-slate-950 font-black'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      القوالب والباقات
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileCatalogOpen(false)}
                    className="min-w-[40px] min-h-[40px] rounded-xl bg-slate-800 text-slate-200 flex items-center justify-center"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-3.5 overflow-y-auto flex-1 space-y-3">
                  {catalogSideTab === 'catalog' ? (
                    <>
                      {groups.length > 0 && (
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-slate-400 shrink-0">إضافة إلى:</span>
                          <select
                            value={catalogTargetGroupId}
                            onChange={(e) => setCatalogTargetGroupId(e.target.value)}
                            className="flex-1 min-h-[40px] bg-slate-950 border border-slate-700 rounded-xl px-2.5 text-amber-300 font-bold"
                          >
                            <option value="">البنود العامة</option>
                            {groups.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.title}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <ProductCardPicker
                        products={products}
                        reservedByProductId={reservedByProductId}
                        selectedQtyByProductId={selectedQtyByProductId}
                        formatMoney={formatMoney}
                        showCostPrice={canViewFinancials}
                        enforceStockLimit={true}
                        maxCardsHeightClass="max-h-[55vh]"
                        onAddProduct={handleAddProductFromPicker}
                        onAdjustProductQty={handleAdjustProductQty}
                        onQuickCustomItem={(prefill) => {
                          if (prefill) setCustomName(prefill);
                          setCustomTargetGroupId(catalogTargetGroupId || '');
                          setCustomFormOpen(true);
                          setMobileCatalogOpen(false);
                        }}
                      />
                    </>
                  ) : (
                    <QuotationTemplatesDrawer
                      products={products}
                      currentProjectName={projectName}
                      currentSystemDescription={systemDescription}
                      currentItems={items}
                      currentGroups={groups}
                      currentExtraCharges={extraCharges}
                      currentTaxMode={taxMode}
                      currentDiscount={discountIls}
                      currentPaymentTerms={paymentTerms}
                      currentDeliveryTerms={deliveryTerms}
                      currentWarrantyTerms={warrantyTerms}
                      currentNotes={notes}
                      vatRate={vatRate}
                      formatMoney={formatMoney}
                      onApplyTemplate={handleApplyTemplateBundle}
                      onNotify={showToast}
                    />
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Mobile Sticky Bottom Summary Bar (docked above 58px mobile nav bar) */}
          <div className="md:hidden fixed bottom-[58px] inset-x-0 z-30 bg-slate-900/95 backdrop-blur border-t border-slate-700 px-3 py-2 flex items-center justify-between gap-2 shadow-2xl">
            <div className="min-w-0">
              <div className="text-[10px] text-slate-400">الإجمالي النهائي</div>
              <div className="font-mono font-black text-amber-400 text-sm tabular-nums truncate">
                {formatMoney(activeBuilderFinancials.finalTotal)}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {!isComparisonOffer && (
                <button
                  type="button"
                  onClick={() => setMobileCatalogOpen(true)}
                  className="min-h-[44px] px-3 rounded-xl bg-slate-800 border border-slate-700 text-amber-300 font-bold text-xs flex items-center gap-1"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setPreviewModalQuote(buildCurrentQuoteSnapshot())}
                className="min-h-[44px] px-3 rounded-xl bg-slate-800 border border-slate-700 text-sky-300 font-bold text-xs"
              >
                A4
              </button>
              <button
                type="button"
                onClick={() => handleSaveQuotationInPlace(isEditingLockedRecord)}
                className="min-h-[44px] px-3.5 rounded-xl bg-amber-500 text-slate-950 font-black text-xs"
              >
                حفظ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over Details Drawer */}
      <QuotationDetailsDrawer
        quotation={activeDrawerQuote}
        products={products}
        savedContracts={savedContracts}
        formatMoney={formatMoney}
        vatRate={vatRate}
        isExportingPdf={isExportingPdf}
        buildWaText={buildQuotationWaTextFor}
        buildMailtoUrl={buildMailtoUrlFor}
        onClose={() => setDrawerQuoteId(null)}
        onPreview={(q) => setPreviewModalQuote(q)}
        onPrint={handlePrintQuotation}
        onEdit={handleLoadQuotationIntoBuilder}
        onDuplicate={handleDuplicateQuotation}
        onExportPdf={(q) => void handleExportQuotationPdf(q)}
        onArchiveToggle={handleArchiveToggle}
        onDelete={(q) => setPendingDeleteQuote(q)}
        onCreateNewVersion={(q) => {
          setNewVersionTargetQuote(q);
          setNewVersionReason('تعديل السعر أو المواصفات للنسخة الجديدة');
        }}
        onRestoreVersion={handleRestoreVersion}
        onOpenCompare={(q) => setCompareQuoteId(q.id)}
        onConvertToContract={onConvertToContract ? handleConvertSavedToContract : undefined}
      />

      {/* Version Comparison Modal */}
      <VersionComparisonModal
        quotation={activeCompareQuote}
        products={products}
        formatMoney={formatMoney}
        vatRate={vatRate}
        onClose={() => setCompareQuoteId(null)}
        onApproveVersion={(verNo) => {
          if (!activeCompareQuote) return;
          handleTransitionStatus(activeCompareQuote, 'accepted', false);
          showToast(`تم اعتماد النسخة V${verNo} كعرض مقبول.`);
        }}
        onCreateNewVersion={() => {
          if (!activeCompareQuote) return;
          setNewVersionTargetQuote(activeCompareQuote);
          setNewVersionReason('نسخة معدلة بعد مقارنة الإصدارات');
        }}
        onExportPdf={() => {
          if (activeCompareQuote) void handleExportQuotationPdf(activeCompareQuote);
        }}
        onConvertToContract={
          onConvertToContract
            ? (verNo) => {
                if (activeCompareQuote) handleConvertSavedToContract(activeCompareQuote, verNo);
              }
            : undefined
        }
        onArchive={() => {
          if (activeCompareQuote) {
            handleArchiveToggle(activeCompareQuote);
            setCompareQuoteId(null);
          }
        }}
      />

      {/* New Quotation Type Prompt */}
      {newQuotePromptOpen && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setNewQuotePromptOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-amber-500/40 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <GitCompare className="w-5 h-5 text-amber-400" />
                  <span>هل يطلب العميل مقارنة بين عدة أنظمة مع الأسعار النهائية؟</span>
                </h3>
                <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                  اختر «مقارنة عدة أنظمة» لإعداد جدول مقارنة رسمي بأسعارهم النهائية وتصديره بملف PDF.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setNewQuotePromptOpen(false)}
                className="p-1.5 rounded-lg bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <button
                type="button"
                onClick={() => handleNewBlankQuotation('single')}
                className="p-4 rounded-xl border border-slate-700 hover:border-sky-500/60 bg-slate-950/80 text-right space-y-1.5 transition"
              >
                <div className="font-black text-white text-sm flex items-center gap-1.5">
                  <FilePlus2 className="w-4 h-4 text-sky-400" />
                  <span>نظام واحد (عرض قياسي)</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  إنشاء عرض سعر لنظام شمسي واحد بمكوناته وتسعيره المباشر.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleNewBlankQuotation('comparison')}
                className="p-4 rounded-xl border border-amber-500/60 hover:bg-amber-500/15 bg-amber-500/10 text-right space-y-1.5 transition"
              >
                <div className="font-black text-amber-300 text-sm flex items-center gap-1.5">
                  <GitCompare className="w-4 h-4 text-amber-400" />
                  <span>مقارنة عدة أنظمة + PDF</span>
                </div>
                <p className="text-[11px] text-slate-300">
                  إضافة أكثر من نظام للعميل مع الأسعار النهائية وتصدير جدول مقارنة PDF.
                </p>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick < 30s Quotation Creation Modal */}
      <QuickQuotationModal
        open={quickModalOpen}
        clients={clients}
        products={products}
        solarSystems={solarSystems}
        nextQuotationNumber={nextQuotationNumber}
        actorName={actorName}
        formatMoney={formatMoney}
        onClose={() => setQuickModalOpen(false)}
        onSaveFastQuotation={(quote, options) => {
          onSaveQuotation(quote);
          if (options?.openInEditorAfterSave) {
            handleLoadQuotationIntoBuilder(quote);
          } else {
            setDrawerQuoteId(quote.id);
            showToast(
              quote.isComparisonOffer
                ? `تم حفظ عرض المقارنة ${quote.quotationNumber} (${quote.comparisonOffers?.length || 0} أنظمة) بنجاح.`
                : `تم حفظ عرض السعر ${quote.quotationNumber} (V1) بنجاح.`
            );
            if (options?.exportPdfAfterSave) {
              void handleExportQuotationPdf(quote);
            }
          }
        }}
      />

      {/* Create New Version Reason Modal */}
      {newVersionTargetQuote && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setNewVersionTargetQuote(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-indigo-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="space-y-1">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <GitBranch className="w-5 h-5 text-indigo-400" />
                <span>
                  إنشاء نسخة جديدة V{(newVersionTargetQuote.currentVersion || 1) + 1}
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                سيتم حفظ النسخة السابقة دون فقدان أي بيانات وإتاحة المقارنة بين الإصدارات.
              </p>
            </div>
            <div>
              <label className="block text-xs text-slate-300 font-bold mb-1">سبب التعديل / ملاحظة النسخة</label>
              <input
                type="text"
                value={newVersionReason}
                onChange={(e) => setNewVersionReason(e.target.value)}
                placeholder="مثال: تخفيض السعر أو تغيير عدد الألواح"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setNewVersionTargetQuote(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => handleCreateNewVersionFromCard(newVersionTargetQuote, newVersionReason)}
                className="px-4 py-2 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white font-black"
              >
                إنشاء وحفظ النسخة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safe Delete Quotation Confirmation Modal */}
      {pendingDeleteQuote && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPendingDeleteQuote(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-rose-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/15 text-rose-400 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-white">هل أنت متأكد من حذف عرض السعر؟</h3>
                <p className="text-xs text-slate-300">
                  {pendingDeleteQuote.quotationNumber} —{' '}
                  <strong className="text-amber-400">{pendingDeleteQuote.clientName}</strong>
                </p>
                <p className="text-xs text-rose-300 font-medium">لن يمكن التراجع عن العملية.</p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setPendingDeleteQuote(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteQuotation}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black"
              >
                حذف العرض
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safe Delete Item Confirmation Modal */}
      {pendingDeleteItemIndex !== null && items[pendingDeleteItemIndex] && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPendingDeleteItemIndex(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-rose-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-500/15 text-rose-400 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-black text-white">حذف بند من عرض السعر</h3>
                <p className="text-xs text-slate-300">
                  هل تريد حذف البند{' '}
                  <strong className="text-amber-400">{items[pendingDeleteItemIndex].name}</strong>؟
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setPendingDeleteItemIndex(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => handleRemoveItem(pendingDeleteItemIndex)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black"
              >
                تأكيد الحذف
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Safe Convert-to-Contract Confirmation Modal */}
      {pendingConvertQuote && onConvertToContract && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPendingConvertQuote(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-sky-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-sky-500/15 text-sky-400 shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 text-xs">
                <h3 className="text-base font-black text-white">تحويل عرض السعر إلى عقد رسمي</h3>
                <p className="text-slate-300">
                  العرض: <strong className="font-mono text-amber-400">{pendingConvertQuote.quote.quotationNumber}</strong>{' '}
                  — العميل: <strong className="text-white">{pendingConvertQuote.quote.clientName}</strong>
                </p>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  سيتم نسخ جميع المكونات والتسعير والخصم والضريبة تلقائياً إلى قسم العقود الرسمية وحجز الكميات المطلوبة في المستودع.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setPendingConvertQuote(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() =>
                  handleConvertSavedToContract(pendingConvertQuote.quote, pendingConvertQuote.versionNo)
                }
                className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black flex items-center gap-1.5"
              >
                <FileSignature className="w-4 h-4" />
                <span>تأكيد التحويل للعقد</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Official White A4 Quotation Preview Modal */}
      {previewModalQuote && (
        <div
          className="no-print fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex flex-col overflow-hidden"
          onClick={() => setPreviewModalQuote(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border-b border-slate-800 px-4 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0"
          >
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-black text-white text-sm">
                معاينة التقرير الرسمي لعرض السعر — {previewModalQuote.quotationNumber}
              </span>
              <div className="inline-flex bg-slate-950 border border-slate-700 rounded-xl p-1 gap-1">
                {[
                  { key: 'compact' as const, label: 'مختصر' },
                  { key: 'professional' as const, label: 'احترافي' },
                  { key: 'executive' as const, label: 'تنفيذي' },
                ].map((tpl) => {
                  const isActive = (previewModalQuote.templateType || 'professional') === tpl.key;
                  return (
                    <button
                      key={tpl.key}
                      type="button"
                      onClick={() => {
                        setPreviewModalQuote({ ...previewModalQuote, templateType: tpl.key });
                        if (quoteSubView === 'builder') {
                          setTemplateType(tpl.key);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
                        isActive ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {tpl.label}
                    </button>
                  );
                })}
              </div>
              {!previewModalQuote.isComparisonOffer && (
                <button
                  type="button"
                  onClick={() => {
                    const next = !Boolean(previewModalQuote.showItemPrices);
                    setPreviewModalQuote({ ...previewModalQuote, showItemPrices: next });
                    if (quoteSubView === 'builder') {
                      setShowItemPrices(next);
                    }
                  }}
                  className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold transition ${
                    previewModalQuote.showItemPrices
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                      : 'bg-slate-950 border-slate-700 text-amber-300 hover:border-amber-500/50'
                  }`}
                >
                  {previewModalQuote.showItemPrices ? 'الوضع: تفصيل أسعار البنود' : 'الوضع: السعر النهائي فقط'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const nextLang = previewModalQuote.documentLang === 'en' ? 'ar' : 'en';
                  setPreviewModalQuote({ ...previewModalQuote, documentLang: nextLang });
                  if (quoteSubView === 'builder') {
                    setDocumentLang(nextLang);
                  }
                }}
                className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-black flex items-center gap-1 transition ${
                  previewModalQuote.documentLang === 'en'
                    ? 'bg-indigo-500/20 border-indigo-400 text-indigo-200'
                    : 'bg-slate-950 border-slate-700 text-slate-200'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{previewModalQuote.documentLang === 'en' ? 'EN' : 'AR'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                disabled={isExportingPdf}
                onClick={() => void handleExportQuotationPdf(previewModalQuote)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center gap-1.5 disabled:opacity-50"
              >
                <FileDown className="w-4 h-4" />
                <span>{isExportingPdf ? 'جاري التصدير...' : 'تحميل PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() => handlePrintQuotation(previewModalQuote)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4 text-amber-400" />
                <span>طباعة مباشرة</span>
              </button>
              <a
                href={buildWhatsAppUrl(
                  previewModalQuote.clientPhone || '',
                  buildQuotationWaTextFor(previewModalQuote)
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5"
              >
                <Share2 className="w-4 h-4" />
                <span>واتساب</span>
              </a>
              <a
                href={buildMailtoUrlFor(previewModalQuote)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-indigo-600/25 border border-indigo-500/40 text-indigo-200 font-bold flex items-center gap-1.5"
              >
                <Mail className="w-4 h-4" />
                <span>إيميل</span>
              </a>
              <button
                type="button"
                onClick={() => setPreviewModalQuote(null)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center gap-1"
              >
                <X className="w-4 h-4" />
                <span>إغلاق</span>
              </button>
            </div>
          </div>

          <div
            onClick={(e) => e.stopPropagation()}
            className="flex-1 overflow-auto p-4 sm:p-8 flex justify-center items-start bg-slate-800/80"
          >
            <div className="contract-preview-stage">
              <QuotationOfficialReportSheet
                quotation={previewModalQuote}
                products={products}
                settings={settings}
                formatMoney={formatMoney}
                vatRate={vatRate}
              />
            </div>
          </div>
        </div>
      )}

      {/* Print-Only Authoritative Official A4 Pages */}
      <div className="hidden print:block print-only-container">
        <QuotationOfficialReportSheet
          quotation={activePrintQuote}
          products={products}
          settings={settings}
          formatMoney={formatMoney}
          vatRate={vatRate}
        />
      </div>

      {/* Offscreen White A4 Quotation Sheet for Direct PDF Export */}
      <div
        ref={pdfExportRef}
        aria-hidden="true"
        style={{ position: 'fixed', left: '-20000px', top: 0, width: '210mm', pointerEvents: 'none', opacity: 1 }}
      >
        <QuotationOfficialReportSheet
          quotation={activePdfQuote}
          products={products}
          settings={settings}
          formatMoney={formatMoney}
          vatRate={vatRate}
        />
      </div>

      {/* Pricing Scenario Simulator Modal (Non-mutating until Applied) */}
      <PricingSimulatorModal
        open={simulatorOpen}
        actualCostIls={sevenStagePricing.actualCostIls}
        discountIls={sevenStagePricing.discountIls}
        taxMode={taxMode}
        vatRatePercent={vatRate}
        currentMethod={pricingMethod}
        currentTargetPercent={targetProfitPercent}
        canChangePricingMethod={rolePricingPerms.canChangePricingMethod}
        formatMoney={formatMoney}
        onClose={() => setSimulatorOpen(false)}
        onApplyScenario={({ method, targetPercent }) => {
          handleApplyProfitPercent(targetPercent, method);
          showToast(
            `تم تطبيق سيناريو ${method === 'margin' ? 'الهامش' : 'الإضافة'} (${targetPercent}%) على العرض.`
          );
        }}
      />

      {/* Configurable Installation & Labor Cost Calculator Modal */}
      <InstallationCalcModal
        open={installCalcOpen}
        rules={companyPricingCfg.installationRules}
        initialInput={{
          inverterKw: currentSystemSummary.inverterPowerKw || currentSystemSummary.totalKwp || 10,
          panelCount: currentSystemSummary.panelCount || 0,
          batteryCount: currentSystemSummary.batteryCount || 0,
        }}
        formatMoney={formatMoney}
        onClose={() => setInstallCalcOpen(false)}
        onApplyEstimate={(estimate) => {
          setExtraCharges((prev) => ({
            ...prev,
            installation: estimate.installationLaborTotalIls,
            transport: estimate.transportCostIls,
            other: estimate.cablesCostIls,
          }));
          showToast(
            `تم تطبيق حاسبة التركيب: تركيب ${formatMoney(estimate.installationLaborTotalIls)} · كوابل ${formatMoney(estimate.cablesCostIls)} · نقل ${formatMoney(estimate.transportCostIls)}.`
          );
        }}
      />

      {/* Customer ROI, Savings & Payback Report Modal */}
      <CustomerRoiReportModal
        open={roiModalOpen}
        quotationNumber={quotationNumber}
        clientName={clientName || 'العميل'}
        clientAddress={clientAddress}
        systemKwp={currentSystemSummary.totalKwp || 0}
        batteryTotalKwh={currentSystemSummary.totalBatteryKwh || 0}
        systemPriceIls={activeBuilderFinancials.finalTotal || 0}
        defaultTariffIls={kwhTariffIls}
        initialAssumptions={roiAssumptions}
        settings={settings}
        formatMoney={formatMoney}
        onClose={() => setRoiModalOpen(false)}
        onSaveAssumptions={(nextAssumptions) => {
          setRoiAssumptions(nextAssumptions);
          showToast('تم حفظ فرضيات تقرير العائد على الاستثمار (ROI) في العرض.');
        }}
      />
    </div>
  );
};
