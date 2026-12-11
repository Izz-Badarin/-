import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  BatteryCharging,
  Bot,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Download,
  Home,
  Languages,
  Layers,
  Link2,
  Loader2,
  Mail,
  MessageCircle,
  Minimize2,
  Moon,
  Package,
  Receipt,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Sun,
  TrendingUp,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { COMPANY_INFO } from '../../mockData';
import {
  AdvisoryEnergyRecommendation,
  computeAdvisoryEnergyRecommendation,
  DEFAULT_ENERGY_SETTINGS,
  SITE_TYPE_META,
} from '../../services/energySettingsService';
import { submitPublicInquiry } from '../../services/publicCatalogSync';
import {
  getOrCreateAiClientSessionId,
  recordAiLog,
  recordAiUsageLog,
} from '../../services/aiUsageLogService';
import {
  fetchPublishedSolarKnowledgeBase,
  getDefaultSolarKnowledgeArticles,
  searchSolarKnowledgeBaseArticles,
} from '../../services/solarKnowledgeBaseService';
import {
  BatteryVoltageClass,
  EnergySettings,
  PublicEnergySettingsSnapshot,
  PublicShowcaseSnapshot,
  QuotationContractDraft,
  SmartSiteType,
  SmartSystemArchitecture,
} from '../../types';
import { exportA4PagesToPdf } from '../../utils/pdfExport';
import {
  buildRagConsultation,
  type CalculatorContextPayload,
  type EnergyConsultantResponse,
} from '../../utils/solarKnowledgeEngine';
import { RawafidLogo } from '../RawafidLogo';

export type SmartCenterPanelTab = 'calculator' | 'consultant' | 'lead';
export type SmartSystemType = 'hybrid' | 'ongrid' | 'offgrid' | 'pumping';
export type NightInputMode = 'bill_ils' | 'daily_ils' | 'monthly_kwh' | 'daily_kwh';

export interface SmartCalculatorState {
  monthlyBillIls: number;
  kwhPrice?: number;
  siteType: SmartSiteType;
  systemType: SmartSystemType;
  voltagePreference: 'auto' | BatteryVoltageClass;
  backupHours: 4 | 8 | 12 | 24;
  panelModelId?: string;
  phase?: '1p' | '3p';
  nightInputMode?: NightInputMode;
  nightConsumptionValue?: number;
  // Legacy-friendly mirrors for RAG/compatibility
  dayKwh?: number;
  nightKwh?: number;
  panelWatt?: number;
}

export const DEFAULT_SMART_CALC_STATE: SmartCalculatorState = {
  monthlyBillIls: 1000,
  kwhPrice: undefined,
  siteType: 'home',
  systemType: 'hybrid',
  voltagePreference: 'auto',
  backupHours: 8,
  panelModelId: undefined,
  phase: '3p',
  nightInputMode: 'bill_ils',
  nightConsumptionValue: 350,
};

const SMART_RESULT_STORAGE_KEY = 'rawafid_smart_energy_last_v2';

export function parseSmartCalcFromUrl(): {
  state: Partial<SmartCalculatorState>;
  hasSharedParams: boolean;
} {
  if (typeof window === 'undefined') return { state: {}, hasSharedParams: false };
  try {
    const params = new URLSearchParams(window.location.search);
    const rawBill = params.get('se_bill');
    if (!rawBill) return { state: {}, hasSharedParams: false };

    const bill = Number(rawBill);
    if (!Number.isFinite(bill) || bill <= 0) return { state: {}, hasSharedParams: false };

    const kwh = Number(params.get('se_kwh'));
    const ph = params.get('se_ph') === '1p' ? '1p' : '3p';
    const rawMode = params.get('se_nm');
    const nightMode: NightInputMode =
      rawMode === 'daily_ils' ||
      rawMode === 'monthly_kwh' ||
      rawMode === 'daily_kwh' ||
      rawMode === 'bill_ils'
        ? rawMode
        : 'bill_ils';
    const nv = Number(params.get('se_nv'));
    const rawSys = params.get('se_sys');
    const sysType: SmartSystemType =
      rawSys === 'ongrid' || rawSys === 'offgrid' || rawSys === 'hybrid'
        ? rawSys
        : 'hybrid';
    const rawVc = params.get('se_vc');
    const voltagePref: 'auto' | BatteryVoltageClass =
      rawVc === 'LV' || rawVc === 'HV' ? rawVc : 'auto';

    return {
      hasSharedParams: true,
      state: {
        monthlyBillIls: Math.max(50, Math.round(bill)),
        ...(Number.isFinite(kwh) && kwh > 0.05 ? { kwhPrice: Number(kwh.toFixed(3)) } : {}),
        phase: ph,
        nightInputMode: nightMode,
        nightConsumptionValue: Number.isFinite(nv) && nv >= 0 ? nv : Math.round(bill * 0.35),
        systemType: sysType,
        voltagePreference: voltagePref,
      },
    };
  } catch {
    return { state: {}, hasSharedParams: false };
  }
}

export function buildShareableSmartEnergyUrl(
  state: SmartCalculatorState,
  defaultKwhPrice: number
): string {
  if (typeof window === 'undefined') return '';
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('se_bill', String(Math.round(state.monthlyBillIls || 1000)));
    url.searchParams.set('se_kwh', String(Number((state.kwhPrice ?? defaultKwhPrice).toFixed(3))));
    url.searchParams.set('se_ph', state.phase === '1p' ? '1p' : '3p');
    url.searchParams.set('se_nm', state.nightInputMode || 'bill_ils');
    url.searchParams.set('se_nv', String(Math.round((state.nightConsumptionValue ?? 350) * 10) / 10));
    url.searchParams.set('se_sys', state.systemType || 'hybrid');
    url.searchParams.set('se_vc', state.voltagePreference || 'auto');
    url.hash = 'ai-energy-consultant';
    return url.toString();
  } catch {
    return '';
  }
}

function saveSmartEnergyResult(state: SmartCalculatorState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SMART_RESULT_STORAGE_KEY,
      JSON.stringify({
        savedAt: Date.now(),
        state,
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function loadSavedSmartEnergyResult(): SmartCalculatorState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SMART_RESULT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { state?: Partial<SmartCalculatorState> };
    if (!parsed?.state || typeof parsed.state.monthlyBillIls !== 'number') return null;
    return {
      ...DEFAULT_SMART_CALC_STATE,
      ...parsed.state,
    };
  } catch {
    return null;
  }
}

const SYSTEM_TYPE_META: Record<
  SmartSystemType,
  { ar: string; shortAr: string; customerTitle: string; arch: SmartSystemArchitecture; connectionAr: string; desc: string }
> = {
  ongrid: {
    ar: 'ربط على الشبكة (On-Grid)',
    shortAr: 'On-Grid',
    customerTitle: 'تخفيض فاتورة الكهرباء فقط',
    arch: 'On-Grid',
    connectionAr: 'أون-جريد',
    desc: 'ربط مباشر مع شبكة الكهرباء بدون بطاريات لتخفيض الفاتورة الشهرية بأسرع عائد.',
  },
  offgrid: {
    ar: 'نظام مع بطاريات للطوارئ (Off-Grid)',
    shortAr: 'Off-Grid',
    customerTitle: 'نظام مع بطاريات للطوارئ',
    arch: 'Off-Grid',
    connectionAr: 'أوف-جريد',
    desc: 'تشغيل مستقل وآمن للأحمال الليلية والطوارئ عبر بطاريات الليثيوم (LV أو HV حسب القدرة).',
  },
  hybrid: {
    ar: 'نظام هجين متكامل (Hybrid)',
    shortAr: 'Hybrid',
    customerTitle: 'نظام هجين متكامل',
    arch: 'Hybrid',
    connectionAr: 'هجين',
    desc: 'الجمع بين تخفيض الفاتورة نهاراً وتشغيل الليل وانقطاعات الكهرباء عبر تخزين ذكي.',
  },
  pumping: {
    ar: 'ضخ زراعي (VFD / آبار)',
    shortAr: 'ضخ زراعي',
    customerTitle: 'ضخ زراعي (VFD / آبار)',
    arch: 'On-Grid',
    connectionAr: 'أوف-جريد',
    desc: 'تشغيل المضخات الزراعية والآبار مباشرة بالتيار الشمسي.',
  },
};

const QUICK_PROMPTS: Array<{ label: string; question: string; lang: 'ar' | 'en' }> = [
  {
    label: 'هل يناسبني الهجين أم الشبكة؟',
    question: 'ما الفرق الهندسي والعملي بين النظام الهجين ونظام الربط على الشبكة لفاتورتي الحالية؟',
    lang: 'ar',
  },
  {
    label: 'كيف تم حساب البطاريات؟',
    question: 'اشرح لي كيف تم اختيار نوع الجهد (منخفض LV أو عالي HV) وعدد البطاريات بناءً على استهلاكي الليلي وقدرة النظام؟',
    lang: 'ar',
  },
  {
    label: 'لماذا ألواح Jinko 620W؟',
    question: 'ما ميزة استخدام ألواح Jinko Solar 620W وتوزيع السلاسل المقترح مع انفرتر Deye؟',
    lang: 'ar',
  },
  {
    label: 'العائد المالي وتوفير الفاتورة',
    question: 'كم سأوفر شهرياً وعلى مدار 5 سنوات من فاتورة الكهرباء بهذا النظام مع معامل التوسع +25%؟',
    lang: 'ar',
  },
  {
    label: 'English Consultation',
    question: 'Summarize my solar system sizing, phase selection, Deye inverter, and LV/HV lithium battery bank.',
    lang: 'en',
  },
];

function resolveNightMonthlyKwh(
  state: SmartCalculatorState,
  kwhPrice: number,
  monthlyDays: number,
  monthlyBillIls: number
): number {
  const mode: NightInputMode = state.nightInputMode || 'bill_ils';
  const rawVal =
    typeof state.nightConsumptionValue === 'number' && Number.isFinite(state.nightConsumptionValue)
      ? Math.max(0, state.nightConsumptionValue)
      : Math.round(monthlyBillIls * 0.35);

  if (mode === 'monthly_kwh') return rawVal;
  if (mode === 'daily_kwh') return rawVal * Math.max(1, monthlyDays);
  if (mode === 'daily_ils') return (rawVal * Math.max(1, monthlyDays)) / Math.max(0.05, kwhPrice);
  return rawVal / Math.max(0.05, kwhPrice);
}

export function computeSmartCalculation(
  state: SmartCalculatorState,
  energySettings?: EnergySettings | PublicEnergySettingsSnapshot
): CalculatorContextPayload & { recommendation: AdvisoryEnergyRecommendation } {
  const activeSettings = energySettings || DEFAULT_ENERGY_SETTINGS;
  const sysMeta = SYSTEM_TYPE_META[state.systemType] || SYSTEM_TYPE_META.hybrid;
  const effectiveKwhPrice = Math.max(
    0.05,
    Number(state.kwhPrice ?? activeSettings.defaultKwhPrice) || activeSettings.defaultKwhPrice
  );
  const monthlyBillIls = Math.max(0, Number(state.monthlyBillIls ?? 1000) || 0);
  const monthlyDays = Math.max(1, activeSettings.production.monthlyDays || 30);
  const nightMonthlyKwh = resolveNightMonthlyKwh(state, effectiveKwhPrice, monthlyDays, monthlyBillIls);

  const recommendation = computeAdvisoryEnergyRecommendation(
    {
      monthlyBillIls,
      kwhPrice: effectiveKwhPrice,
      siteType: state.siteType || 'home',
      systemType: sysMeta.arch,
      phasePreference: state.phase === '1p' ? '1p' : '3p',
      nightMonthlyKwh,
      voltagePreference: state.voltagePreference || 'auto',
      backupHours: state.backupHours || activeSettings.coefficients.defaultBackupHours,
      panelModelId: state.panelModelId,
    },
    activeSettings
  );

  const dayKwh = Number(
    (recommendation.dailyConsumptionKwh * (recommendation.daySharePercent / 100)).toFixed(1)
  );
  const nightKwh = Number(
    (recommendation.dailyConsumptionKwh * (recommendation.nightSharePercent / 100)).toFixed(1)
  );
  const effectivePhase = recommendation.phaseResolved;

  const isHvStorage = recommendation.voltageClass === 'HV' && recommendation.totalBatteryKwh > 0;
  const isLvStorage = recommendation.voltageClass === 'LV' && recommendation.totalBatteryKwh > 0;

  const batteryRecommendation = isHvStorage
    ? `${recommendation.hvModulesCount} × بطارية High Voltage (${recommendation.hvModuleKwh} kWh) = ${recommendation.hvTotalKwh} kWh + ${recommendation.bmsCount} BMS + ${recommendation.storageCabinetsCount} خزانة تخزين`
    : isLvStorage
      ? `${recommendation.batteryUnitsCount} × ${recommendation.selectedBattery?.model || 'بطارية جهد منخفض LV'} (${recommendation.batteryUnitKwh} kWh) = ${recommendation.totalBatteryKwh} kWh (${recommendation.selectedBattery?.voltageV || 51.2}V · BMS مدمج)`
      : 'بدون بطاريات — نظام ربط على الشبكة (On-Grid)';

  const batteryReason = isHvStorage
    ? `تم احتساب التخزين على أساس الاستهلاك الليلي المضاف إليه هامش نمو +${recommendation.consumptionBufferPercent}% (${recommendation.expandedNightDailyKwh} kWh/ليلة) باستخدام بطاريات جهد عالي HV (5 kWh) مع ${recommendation.bmsCount} وحدة BMS و${recommendation.storageCabinetsCount} خزانة تخزين لكون قدرة المنظومة في نطاق الجهد العالي.`
    : isLvStorage
      ? `تم اختيار بطاريات الجهد المنخفض LV (${recommendation.selectedBattery?.voltageV || 51.2}V) — ${recommendation.batteryUnitsCount} × ${recommendation.selectedBattery?.model || `${recommendation.batteryUnitKwh} kWh`} بإجمالي ${recommendation.totalBatteryKwh} kWh لتتوافق مباشرة مع انفرتر ${recommendation.selectedInverter.model} وتغطي استهلاكك الليلي (+${recommendation.consumptionBufferPercent}% توسع: ${recommendation.expandedNightDailyKwh} kWh/ليلة) مع BMS مدمج في كل بطارية.`
      : 'نظام مربوط مباشرة على الشبكة بدون بطاريات تخزين.';

  const recommendedInverterLabel =
    recommendation.inverterCount > 1
      ? `${recommendation.inverterCount} × ${recommendation.selectedInverter.model}`
      : recommendation.selectedInverter.model;

  return {
    systemType: state.systemType,
    dailyKwh: recommendation.dailyConsumptionKwh,
    monthlyKwh: Math.round(recommendation.monthlyConsumptionKwh),
    sunHours: activeSettings.production.peakSunHours,
    panelWatt: recommendation.selectedPanel.wattage,
    panelsCount: recommendation.panelsCount,
    estimatedKw: recommendation.actualKwp,
    recommendedInverter: recommendedInverterLabel,
    batteryKwh: recommendation.totalBatteryKwh,
    voltageClass: recommendation.voltageClass,
    selectedBatteryModel: recommendation.selectedBattery?.model,
    batteryUnitKwh: recommendation.batteryUnitKwh,
    adjustedMonthlyBillIls: recommendation.adjustedMonthlyBillIls,
    phase: effectivePhase,
    dayKwh,
    nightKwh,
    backupHours: state.backupHours || activeSettings.coefficients.defaultBackupHours,
    batteryCount: recommendation.batteryUnitsCount,
    batteryRuntimeHours: recommendation.batteryRuntimeHours,
    autonomyDays: Number((recommendation.batteryRuntimeHours / 24).toFixed(2)),
    expectedDailyProductionKwh: recommendation.expectedDailyProductionKwh,
    panelRecommendation: `Jinko Solar ${recommendation.selectedPanel.wattage}W (${recommendation.panelsPerStringSummary})`,
    batteryRecommendation,
    batteryReason,
    solarSizingReason: `تحويل الفاتورة (${recommendation.monthlyBillIls.toLocaleString()} ₪) مع معامل النمو التلقائي +${recommendation.consumptionBufferPercent}% (${recommendation.adjustedMonthlyBillIls.toLocaleString()} ₪ ÷ ${recommendation.kwhPrice} = ${Math.round(recommendation.monthlyConsumptionKwh)} kWh/شهر) اعتماداً على ${activeSettings.production.peakSunHours} ساعات شمس فعالة يومياً.`,
    inverterReason: `تم ترشيح ${recommendedInverterLabel} ليتوافق مع تغذية ${effectivePhase === '3p' ? '3 فاز' : 'فاز واحد'} وتوزيع ${recommendation.panelsPerStringSummary}.`,
    recommendation,
  };
}

function buildCompactSnapshot(snapshot: PublicShowcaseSnapshot) {
  return {
    company: snapshot.company,
    siteConfig: {
      whatsappNumber: snapshot.siteConfig?.whatsappNumber,
      aiKnowledgeNotes: snapshot.siteConfig?.aiKnowledgeNotes,
      servicesCards: snapshot.siteConfig?.servicesCards?.slice(0, 10),
      faqs: snapshot.siteConfig?.faqs?.slice(0, 12),
    },
    products: snapshot.products.slice(0, 80).map((p) => ({
      id: p.id,
      name: p.name,
      category: p.category,
      brand: p.brand,
      model: p.model,
      specs: p.specs,
      unit: p.unit,
      stockStatus: p.stockStatus,
      connectionType: p.connectionType,
      stockAvailability: p.stockAvailability,
    })),
    solarSystems: snapshot.solarSystems.slice(0, 25),
    projects: snapshot.projects.slice(0, 12),
  };
}

interface SmartEnergyWorkspaceProps {
  snapshot: PublicShowcaseSnapshot;
  calcState: SmartCalculatorState;
  onChangeCalcState: React.Dispatch<React.SetStateAction<SmartCalculatorState>>;
  activeTab: SmartCenterPanelTab;
  onChangeTab: (tab: SmartCenterPanelTab) => void;
  consultationResult: EnergyConsultantResponse | null;
  onChangeConsultationResult: (res: EnergyConsultantResponse | null) => void;
  questionText: string;
  onChangeQuestionText: (q: string) => void;
  onSendWhatsApp: (messageBody: string) => void;
  onJumpToCatalog?: () => void;
  onCloseDrawer?: () => void;
  variant?: 'drawer' | 'inline';
  sectionTitle?: string;
  sectionSubtitle?: string;
  energySettingsOverride?: EnergySettings;
  onCreateQuotationDraft?: (draft: QuotationContractDraft) => void;
}

export const SmartEnergyWorkspace: React.FC<SmartEnergyWorkspaceProps> = ({
  snapshot,
  calcState,
  onChangeCalcState,
  activeTab,
  onChangeTab,
  consultationResult,
  onChangeConsultationResult,
  questionText,
  onChangeQuestionText,
  onSendWhatsApp,
  onCloseDrawer,
  variant = 'drawer',
  sectionTitle,
  sectionSubtitle,
  energySettingsOverride,
  onCreateQuotationDraft,
}) => {
  const initialUrlParsed = useMemo(() => parseSmartCalcFromUrl(), []);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const [viewMode, setViewMode] = useState<'wizard' | 'results'>(() =>
    initialUrlParsed.hasSharedParams ? 'results' : 'wizard'
  );
  const [savedSnapshotState, setSavedSnapshotState] = useState<SmartCalculatorState | null>(() =>
    loadSavedSmartEnergyResult()
  );
  const [copyToast, setCopyToast] = useState(false);

  const [language, setLanguage] = useState<'auto' | 'ar' | 'en'>('auto');
  const [loadingAi, setLoadingAi] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [cooldownRemainingSec, setCooldownRemainingSec] = useState(0);
  const [chatMessages, setChatMessages] = useState<
    Array<{
      id: string;
      role: 'user' | 'assistant';
      text: string;
      result?: EnergyConsultantResponse;
      timestampIso: string;
    }>
  >([]);
  const clientSessionId = useMemo(() => getOrCreateAiClientSessionId(), []);

  useEffect(() => {
    if (cooldownRemainingSec <= 0) return;
    const timer = window.setTimeout(() => {
      setCooldownRemainingSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [cooldownRemainingSec]);

  // Lead & PDF state
  const [leadMode, setLeadMode] = useState<'quote' | 'site_visit' | 'email'>('quote');
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadEmail, setLeadEmail] = useState('');
  const [leadCity, setLeadCity] = useState('');
  const [leadProjectType, setLeadProjectType] = useState<'سكني' | 'تجاري' | 'صناعي' | 'زراعي'>('سكني');
  const [leadNotes, setLeadNotes] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadFeedback, setLeadFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [pdfMessage, setPdfMessage] = useState<string | null>(null);

  const pdfReportRef = useRef<HTMLDivElement | null>(null);
  const workspaceTopRef = useRef<HTMLDivElement | null>(null);

  const activeEnergySettings = useMemo(
    () => energySettingsOverride || snapshot.energySettings || DEFAULT_ENERGY_SETTINGS,
    [energySettingsOverride, snapshot.energySettings]
  );

  const effectiveKwhPrice = calcState.kwhPrice ?? activeEnergySettings.defaultKwhPrice;
  const nightMode: NightInputMode = calcState.nightInputMode || 'bill_ils';
  const currentNightValue =
    typeof calcState.nightConsumptionValue === 'number'
      ? calcState.nightConsumptionValue
      : Math.round((calcState.monthlyBillIls || 1000) * 0.35);

  const calcResult = useMemo(
    () => computeSmartCalculation(calcState, activeEnergySettings),
    [calcState, activeEnergySettings]
  );
  const rec = calcResult.recommendation;

  const billSavingsPercent = useMemo(() => {
    if (rec.monthlyBillIls <= 0) return 0;
    return Math.min(100, Math.max(0, Math.round((rec.expectedMonthlySavingsIls / rec.monthlyBillIls) * 100)));
  }, [rec.monthlyBillIls, rec.expectedMonthlySavingsIls]);

  const matchedCatalogPreview = useMemo(() => {
    const targetConn = SYSTEM_TYPE_META[calcState.systemType].connectionAr;
    const availableProducts = snapshot.products.filter(
      (p) => p.stockStatus !== 'out_of_stock' && p.stockAvailability !== 'غير متوفر'
    );
    const prioritized = [...availableProducts].sort((a, b) => {
      const aMatch = (a.connectionType || 'هجين') === targetConn ? 1 : 0;
      const bMatch = (b.connectionType || 'هجين') === targetConn ? 1 : 0;
      return bMatch - aMatch;
    });
    return prioritized.slice(0, 3);
  }, [snapshot.products, calcState.systemType]);

  const relatedServices = useMemo(() => {
    const list = snapshot.siteConfig?.servicesCards || [];
    return list.slice(0, 2);
  }, [snapshot.siteConfig?.servicesCards]);

  // Hydrate shared link cleanly once
  useEffect(() => {
    if (initialUrlParsed.hasSharedParams) {
      onChangeCalcState((prev) => ({
        ...prev,
        ...initialUrlParsed.state,
      }));
      setViewMode('results');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleFinishWizardToResults = () => {
    saveSmartEnergyResult(calcState);
    setSavedSnapshotState(calcState);
    setViewMode('results');
    workspaceTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleRestoreSavedResult = () => {
    if (!savedSnapshotState) return;
    onChangeCalcState(savedSnapshotState);
    setViewMode('results');
  };

  const handleSwitchNightMode = (nextMode: NightInputMode) => {
    if (nextMode === nightMode) return;
    const monthlyDays = Math.max(1, activeEnergySettings.production.monthlyDays || 30);
    // Convert current night value -> monthly kWh -> next mode value
    let monthlyKwh = currentNightValue;
    if (nightMode === 'bill_ils') {
      monthlyKwh = currentNightValue / Math.max(0.05, effectiveKwhPrice);
    } else if (nightMode === 'daily_ils') {
      monthlyKwh = (currentNightValue * monthlyDays) / Math.max(0.05, effectiveKwhPrice);
    } else if (nightMode === 'daily_kwh') {
      monthlyKwh = currentNightValue * monthlyDays;
    }

    let converted = monthlyKwh;
    if (nextMode === 'bill_ils') {
      converted = Math.round(monthlyKwh * effectiveKwhPrice);
    } else if (nextMode === 'daily_ils') {
      converted = Number(((monthlyKwh * effectiveKwhPrice) / monthlyDays).toFixed(1));
    } else if (nextMode === 'daily_kwh') {
      converted = Number((monthlyKwh / monthlyDays).toFixed(1));
    } else {
      converted = Math.round(monthlyKwh);
    }

    onChangeCalcState((s) => ({
      ...s,
      nightInputMode: nextMode,
      nightConsumptionValue: Math.max(0, converted),
    }));
  };

  const handleCopyShareLink = async () => {
    const shareUrl = buildShareableSmartEnergyUrl(calcState, activeEnergySettings.defaultKwhPrice);
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopyToast(true);
      window.setTimeout(() => setCopyToast(false), 3000);
    } catch {
      // Clipboard blocked in restricted iframe: update browser URL query quietly
      try {
        window.history.replaceState(null, '', shareUrl);
        setCopyToast(true);
        window.setTimeout(() => setCopyToast(false), 3000);
      } catch {
        // Ignore
      }
    }
  };

  const handleCreateQuotationAction = () => {
    const items = [
      {
        productId: rec.selectedPanel.id,
        name: `ألواح شمسية Jinko Solar (${rec.selectedPanel.wattage}W) — ${rec.panelsPerStringSummary}`,
        qty: rec.panelsCount,
        price: rec.selectedPanel.sellingPrice || Math.round(rec.selectedPanel.wattage * 0.66),
      },
      {
        productId: rec.selectedInverter.id,
        name: `انفرتر ${rec.selectedInverter.model} (${rec.phaseResolved === '3p' ? '3 فاز' : 'فاز واحد'})`,
        qty: rec.inverterCount,
        price: rec.selectedInverter.sellingPrice || rec.selectedInverter.powerKw * 650,
      },
      ...(rec.selectedBattery && rec.totalBatteryKwh > 0
        ? [
            rec.voltageClass === 'HV'
              ? {
                  productId: rec.selectedBattery.id,
                  name: `بطاريات High Voltage (5 kWh / وحدة) — إجمالي ${rec.hvTotalKwh} kWh`,
                  qty: rec.hvModulesCount,
                  price: Math.round(
                    (rec.selectedBattery.sellingPrice / Math.max(1, rec.selectedBattery.capacityKwh)) *
                      rec.hvModuleKwh
                  ),
                }
              : {
                  productId: rec.selectedBattery.id,
                  name: `بطارية جهد منخفض LV — ${rec.selectedBattery.model} (${rec.selectedBattery.voltageV}V · إجمالي ${rec.totalBatteryKwh} kWh)`,
                  qty: rec.batteryUnitsCount,
                  price: rec.selectedBattery.sellingPrice,
                },
          ]
        : []),
      ...rec.accessoriesList.map((acc, idx) => ({
        productId: `acc-smart-${idx + 1}`,
        name: acc.name,
        qty: acc.qty,
        price: acc.unitPriceIls,
      })),
    ];

    if (onCreateQuotationDraft) {
      const storageNote =
        rec.totalBatteryKwh <= 0
          ? 'بدون بطاريات (On-Grid)'
          : rec.voltageClass === 'HV'
            ? `HV: ${rec.hvModulesCount}×5kWh (${rec.storageCabinetsCount} خزانة · ${rec.bmsCount} BMS)`
            : `LV (${rec.selectedBattery?.voltageV || 51.2}V): ${rec.batteryUnitsCount}×${rec.batteryUnitKwh}kWh (${rec.selectedBattery?.model || 'LV'})`;
      onCreateQuotationDraft({
        clientName: leadName.trim() || `عميل (${rec.phaseResolved === '3p' ? '3 فاز' : 'فاز واحد'})`,
        clientPhone: leadPhone.trim(),
        clientAddress: leadCity.trim() || snapshot.company.locationAr || 'الخليل - فلسطين',
        projectName: `منظومة ${SYSTEM_TYPE_META[calcState.systemType].shortAr} ${rec.actualKwp} kWp (${rec.panelsCount}×${rec.selectedPanel.wattage}W Jinko) — فاتورة ${rec.monthlyBillIls}₪ (تغطية ${rec.adjustedMonthlyBillIls}₪)`,
        totalAmountIls: rec.estimatedTotalSellingPriceIls,
        items,
        voltageClass: rec.voltageClass === 'HV' ? 'HV' : 'LV',
        systemType: SYSTEM_TYPE_META[calcState.systemType].arch,
        stringConfig: rec.panelsPerStringSummary,
        accessoriesSummary: rec.accessoriesList.map((a) => `${a.name} (${a.qty} ${a.unit})`),
        notes: `الفاتورة المدخلة: ${rec.monthlyBillIls}₪ ← الحساب الهندسي (+${rec.consumptionBufferPercent}%): ${rec.adjustedMonthlyBillIls}₪ | تغذية: ${rec.phaseResolved === '3p' ? '3 فاز' : 'فاز واحد'} | الليلي التصميمي: ${rec.expandedNightMonthlyKwh} kWh/شهر | التخزين: ${storageNote}`,
        nonce: Date.now(),
      });
      return;
    }

    setLeadMode('quote');
    setLeadFeedback(null);
    onChangeTab('lead');
  };

  const buildSanitizedConsultantCalcPayload = () => ({
    systemType: calcResult.systemType,
    monthlyBillIls: rec.monthlyBillIls,
    adjustedMonthlyBillIls: rec.adjustedMonthlyBillIls,
    kwhPrice: rec.kwhPrice,
    dailyKwh: calcResult.dailyKwh,
    monthlyKwh: calcResult.monthlyKwh,
    sunHours: calcResult.sunHours,
    panelWatt: calcResult.panelWatt,
    panelsCount: calcResult.panelsCount,
    estimatedKw: calcResult.estimatedKw,
    recommendedInverter: calcResult.recommendedInverter,
    batteryKwh: calcResult.batteryKwh,
    voltageClass: rec.voltageClass,
    selectedBatteryModel: rec.selectedBattery?.model,
    batteryUnitKwh: rec.batteryUnitKwh,
    hvModulesCount: rec.hvModulesCount,
    bmsCount: rec.bmsCount,
    storageCabinetsCount: rec.storageCabinetsCount,
    coveragePercent: rec.energyCoveragePercent,
    annualSavingsIls: rec.expectedAnnualSavingsIls,
    paybackYears: rec.paybackYears,
    phase: calcResult.phase,
    dayKwh: calcResult.dayKwh,
    nightKwh: calcResult.nightKwh,
    backupHours: calcResult.backupHours,
    batteryCount: calcResult.batteryCount,
    batteryRuntimeHours: calcResult.batteryRuntimeHours,
    expectedDailyProductionKwh: calcResult.expectedDailyProductionKwh,
    panelRecommendation: calcResult.panelRecommendation,
    batteryRecommendation: calcResult.batteryRecommendation,
    batteryReason: calcResult.batteryReason,
    solarSizingReason: calcResult.solarSizingReason,
    inverterReason: calcResult.inverterReason,
  });

  const runConsultation = async (
    overrideQuestion?: string,
    overrideLang?: 'auto' | 'ar' | 'en',
    mode: 'explain' | 'chat' = 'chat'
  ) => {
    const q = (overrideQuestion ?? questionText).trim();
    if (q.length < 3) {
      setAiError('يرجى كتابة سؤالك أولاً (3 أحرف على الأقل) أو اختيار أحد الأسئلة الجاهزة.');
      return;
    }
    if (q.length > 550) {
      setAiError('الرسالة طويلة جداً (الحد الأقصى 500 حرف). يرجى اختصار سؤالك.');
      return;
    }

    setLoadingAi(true);
    setAiError(null);
    const reqStartedAt = Date.now();

    const kbArticlesPool = await fetchPublishedSolarKnowledgeBase().catch(() =>
      getDefaultSolarKnowledgeArticles()
    );
    const matchedKbArticles = searchSolarKnowledgeBaseArticles(q, kbArticlesPool, 3).map(
      (a) => ({
        id: a.id,
        category: a.category,
        title: a.title,
        content: a.content,
        keywords: a.keywords,
      })
    );

    const sanitizedCalc = buildSanitizedConsultantCalcPayload();

    const requestPayload = {
      question: q,
      language: overrideLang ?? language,
      systemPreference:
        calcState.systemType === 'pumping' ? ('auto' as const) : calcState.systemType,
      electricityBillKwh: calcResult.monthlyKwh,
      calculatorContext: sanitizedCalc,
      catalogSnapshot: buildCompactSnapshot(snapshot),
      kbArticles: matchedKbArticles,
      clientSessionId,
      mode,
    };

    const applyAssistantResult = (resObj: EnergyConsultantResponse) => {
      onChangeConsultationResult(resObj);
      if (!overrideQuestion) {
        onChangeQuestionText('');
      }
      setChatMessages((prev) => [
        ...prev.slice(-10),
        {
          id: `u-${Date.now()}`,
          role: 'user',
          text: q,
          timestampIso: new Date().toISOString(),
        },
        {
          id: `a-${Date.now() + 1}`,
          role: 'assistant',
          text: resObj.summary,
          result: resObj,
          timestampIso: new Date().toISOString(),
        },
      ]);
    };

    try {
      const resp = await fetch('/api/ai/energy-consultant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requestPayload),
      });
      const contentType = resp.headers.get('content-type') || '';
      const rawText = await resp.text();
      let data: any = null;
      if (contentType.includes('application/json') || rawText.trim().startsWith('{')) {
        try {
          data = JSON.parse(rawText);
        } catch {
          data = null;
        }
      }

      const elapsedMs = Number(data?.responseTimeMs) || Date.now() - reqStartedAt;

      if (!resp.ok) {
        const localRag = buildRagConsultation(requestPayload);
        const fallbackRes: EnergyConsultantResponse =
          data?.fallbackResponse && typeof data.fallbackResponse?.summary === 'string'
            ? (data.fallbackResponse as EnergyConsultantResponse)
            : localRag.smartKbHit && localRag.smartKbResponse
              ? localRag.smartKbResponse
              : {
                  ...localRag.result,
                  aiNotice:
                    localRag.result.language === 'ar'
                      ? 'تم تجهيز التوصية الهندسية مباشرة عبر قاعدة المعرفة الهندسية للروافد.'
                      : 'Prepared directly via Al-Rawafid Engineering Knowledge Base.',
                };
        applyAssistantResult(fallbackRes);
        const meta = data?.usageMeta;
        const isRateLimit = resp.status === 429 || data?.status === 'rate_limited';
        void recordAiUsageLog({
          requestCount: Number(meta?.requestCountInHour) || 1,
          charCount: Number(meta?.charCount) || q.length,
          status: isRateLimit ? 'rate_limited' : 'fallback',
          provider: 'local-knowledge-engine',
          mode,
          systemType: calcState.systemType,
          errorReason: isRateLimit ? 'rate_limit_fallback' : `http_${resp.status}_fallback`,
          userLabel: clientSessionId,
        });
        void recordAiLog({
          provider: isRateLimit ? 'guard' : 'local',
          status: isRateLimit ? 'rate_limited' : 'fallback',
          error: isRateLimit ? 'rate_limited' : `http_${resp.status}`,
          responseTime: elapsedMs,
          userId: clientSessionId,
        });
        return;
      }

      if (data?.ok || (typeof data?.summary === 'string' && Array.isArray(data?.sections))) {
        const resObj = data as EnergyConsultantResponse;
        applyAssistantResult(resObj);

        const meta = resObj.usageMeta;
        const logProvider = resObj.cacheHit
          ? 'cache'
          : resObj.providerId === 'gemini-free-tier'
            ? 'gemini'
            : resObj.providerId === 'groq'
              ? 'groq'
              : 'local';
        const logStatus = resObj.cacheHit
          ? 'cache_hit'
          : resObj.fallbackUsed
            ? 'fallback'
            : resObj.providerId === 'local-knowledge-engine'
              ? 'success'
              : 'success';

        void recordAiUsageLog({
          requestCount: Number(meta?.requestCountInHour) || 1,
          charCount: Number(meta?.charCount) || q.length,
          status: resObj.providerId === 'local-knowledge-engine' ? 'fallback' : 'success',
          provider: resObj.cacheHit ? 'cache' : resObj.providerId,
          mode,
          systemType: calcState.systemType,
          errorReason: resObj.fallbackErrorCode,
          userLabel: clientSessionId,
        });
        void recordAiLog({
          provider: logProvider,
          status: logStatus,
          error: resObj.fallbackErrorCode || '',
          responseTime: elapsedMs,
          userId: clientSessionId,
          skipServerMirror: true,
        });
        return;
      }

      const localRag = buildRagConsultation(requestPayload);
      const fallbackRes: EnergyConsultantResponse =
        localRag.smartKbHit && localRag.smartKbResponse
          ? localRag.smartKbResponse
          : {
              ...localRag.result,
              aiNotice:
                localRag.result.language === 'ar'
                  ? 'تم التحليل مباشرة عبر قاعدة المعرفة الهندسية للروافد.'
                  : 'Analyzed via Al-Rawafid Engineering Knowledge Base.',
            };
      applyAssistantResult(fallbackRes);
      void recordAiUsageLog({
        requestCount: 1,
        charCount: q.length,
        status: 'fallback',
        provider: 'local-knowledge-engine',
        mode,
        systemType: calcState.systemType,
        userLabel: clientSessionId,
      });
      void recordAiLog({
        provider: 'local',
        status: 'fallback',
        error: 'incomplete_payload',
        responseTime: elapsedMs,
        userId: clientSessionId,
      });
    } catch {
      const elapsedMs = Date.now() - reqStartedAt;
      const localRag = buildRagConsultation(requestPayload);
      const fallbackRes: EnergyConsultantResponse =
        localRag.smartKbHit && localRag.smartKbResponse
          ? localRag.smartKbResponse
          : {
              ...localRag.result,
              aiNotice:
                localRag.result.language === 'ar'
                  ? 'تم التحليل مباشرة عبر قاعدة المعرفة الهندسية للروافد.'
                  : 'Analyzed via Al-Rawafid Engineering Knowledge Base.',
            };
      applyAssistantResult(fallbackRes);
      void recordAiUsageLog({
        requestCount: 1,
        charCount: q.length,
        status: 'fallback',
        provider: 'local-knowledge-engine',
        mode,
        systemType: calcState.systemType,
        userLabel: clientSessionId,
      });
      void recordAiLog({
        provider: 'local',
        status: 'fallback',
        error: 'network_fallback',
        responseTime: elapsedMs,
        userId: clientSessionId,
      });
    } finally {
      setLoadingAi(false);
    }
  };

  const handleTransitionToConsultant = () => {
    const batSnippet =
      rec.totalBatteryKwh <= 0
        ? ''
        : rec.voltageClass === 'HV'
          ? `، ${rec.hvModulesCount} بطارية HV 5kWh (${rec.bmsCount} BMS و${rec.storageCabinetsCount} خزانة)`
          : `، ${rec.batteryUnitsCount} بطارية LV (${rec.selectedBattery?.model || `${rec.batteryUnitKwh} kWh`} · إجمالي ${rec.totalBatteryKwh} kWh)`;
    const explainPrompt = `اشرح لي نتائج النظام المقترح: فاتورة ${rec.monthlyBillIls} شيكل (مصمم لتغطية ${rec.adjustedMonthlyBillIls} شيكل +${rec.consumptionBufferPercent}%)، تغذية ${rec.phaseResolved === '3p' ? '3 فاز' : 'فاز واحد'}، قدرة ${rec.actualKwp} kWp (${rec.panelsCount} لوح Jinko ${rec.selectedPanel.wattage}W)، انفرتر ${calcResult.recommendedInverter}${batSnippet}، تغطية ${rec.energyCoveragePercent}%. ابدأ بعبارة: استناداً إلى استهلاكك وفاتورتك الحالية، أوصينا بنظام مكوّن من...`;
    setChatMessages([]);
    onChangeQuestionText('');
    onChangeTab('consultant');
    void runConsultation(explainPrompt.slice(0, 520), 'ar', 'explain');
  };

  const buildCombinedSummaryLines = () => {
    const batterySummaryLine =
      rec.totalBatteryKwh <= 0
        ? '• التخزين: بدون بطاريات (ربط مباشر على الشبكة)'
        : rec.voltageClass === 'HV'
          ? `• التخزين (جهد عالي HV): ${rec.hvModulesCount} بطارية × 5 kWh = ${rec.hvTotalKwh} kWh + ${rec.bmsCount} BMS + ${rec.storageCabinetsCount} خزانة تخزين`
          : `• التخزين (جهد منخفض LV): ${rec.batteryUnitsCount} × ${rec.selectedBattery?.model || `${rec.batteryUnitKwh} kWh`} = ${rec.totalBatteryKwh} kWh (${rec.selectedBattery?.voltageV || 51.2}V · BMS مدمج)`;
    const lines = [
      `• الفاتورة الحالية: ${rec.monthlyBillIls.toLocaleString()} ₪ ← الهدف التصميمي (+${rec.consumptionBufferPercent}%): ${rec.adjustedMonthlyBillIls.toLocaleString()} ₪ | التغذية: ${rec.phaseResolved === '3p' ? '3 فاز' : 'فاز واحد'}`,
      `• الاستهلاك الفعلي: ${Math.round(rec.baseMonthlyConsumptionKwh).toLocaleString()} kWh ← المصمم (+${rec.consumptionBufferPercent}%): ${Math.round(rec.monthlyConsumptionKwh).toLocaleString()} kWh/شهر`,
      `• نوع النظام المقترح: ${SYSTEM_TYPE_META[calcState.systemType].ar}`,
      `• قدرة النظام والألواح: ${rec.actualKwp} kWp (${rec.panelsCount} لوح Jinko Solar ${rec.selectedPanel.wattage}W — ${rec.panelsPerStringSummary})`,
      `• الانفرتر: ${calcResult.recommendedInverter}`,
      batterySummaryLine,
      `• الإنتاج وقيمة التغطية: ~${rec.expectedMonthlyProductionKwh.toLocaleString()} kWh/شهر (~${rec.expectedMonthlyProductionValueIls.toLocaleString()} ₪/شهر · تغطية ${rec.energyCoveragePercent}% من الهدف التصميمي)`,
      `• التوفير المتوقع في الفاتورة الحالية: ~${rec.expectedMonthlySavingsIls.toLocaleString()} ₪/شهر (وقيمة إنتاج سنوية ~${(rec.expectedMonthlyProductionValueIls * 12).toLocaleString()} ₪/سنة)`,
    ];
    if (consultationResult) {
      lines.push(`• توصية المستشار الذكي: ${consultationResult.summary}`);
    }
    return lines;
  };

  const openLeadAction = (mode: 'quote' | 'site_visit' | 'email') => {
    if (mode === 'quote' && onCreateQuotationDraft) {
      handleCreateQuotationAction();
      return;
    }
    setLeadMode(mode);
    setLeadFeedback(null);
    onChangeTab('lead');
  };

  const handleSubmitLead = async (e: React.FormEvent) => {
    e.preventDefault();
    setLeadFeedback(null);
    if (leadName.trim().length < 2 || leadPhone.trim().length < 7) {
      setLeadFeedback({
        type: 'err',
        text: 'يرجى إدخال الاسم الكامل ورقم الهاتف الصحيحين.',
      });
      return;
    }

    const modeTag =
      leadMode === 'quote'
        ? 'طلب عرض سعر رسمي (مركز الطاقة الذكي)'
        : leadMode === 'site_visit'
          ? 'طلب زيارة مهندس ومعاينة ميدانية'
          : 'إرسال تقرير الحسابات بالبريد';

    const companyMeta = [
      `تغذية: ${rec.phaseResolved === '3p' ? '3 فاز' : 'فاز واحد'} (${leadProjectType})`,
      leadEmail.trim() ? `بريد: ${leadEmail.trim()}` : '',
    ]
      .filter(Boolean)
      .join(' | ')
      .slice(0, 120);

    const combinedNotes = [
      modeTag,
      leadNotes.trim(),
      questionText.trim() ? `استفسار: ${questionText.trim().slice(0, 180)}` : '',
    ]
      .filter(Boolean)
      .join(' — ')
      .slice(0, 800);

    setLeadSubmitting(true);
    const res = await submitPublicInquiry({
      name: leadName.trim(),
      phone: leadPhone.trim(),
      company: companyMeta,
      city: leadCity.trim() || 'الخليل',
      notes: combinedNotes,
      itemsSummary: buildCombinedSummaryLines(),
    });
    setLeadSubmitting(false);

    if (res.ok) {
      setLeadFeedback({
        type: 'ok',
        text: res.emailDelivered
          ? 'تم تسجيل طلبك بنجاح وإرسال التقرير الهندسي إلى الفريق المختص — سنتواصل معك قريباً.'
          : 'تم حفظ طلبك وتقرير المنظومة بنجاح لدى الفريق الهندسي؛ يمكنك أيضاً إرسال نسخة فورية عبر واتساب أو حفظ التقرير PDF.',
      });
    } else {
      setLeadFeedback({
        type: 'err',
        text: res.error || 'تعذر إرسال الطلب الآن — يمكنك إرسال النتائج مباشرة عبر واتساب أو حفظها PDF.',
      });
    }
  };

  const handleExportPdf = async () => {
    if (!pdfReportRef.current || pdfExporting) return;
    setPdfExporting(true);
    setPdfMessage(null);
    try {
      await exportA4PagesToPdf(
        pdfReportRef.current,
        `rawafid-smart-energy-${rec.actualKwp}kwp.pdf`
      );
      setPdfMessage('تم تحميل ملف PDF للتقرير الهندسي ومواصفات المنظومة المقترحة بنجاح.');
    } catch (err: any) {
      setPdfMessage(err?.message || 'تعذر إنشاء ملف PDF، يرجى المحاولة مجدداً.');
    } finally {
      setPdfExporting(false);
    }
  };

  const handleSendViaWhatsApp = () => {
    const header = `السلام عليكم، نتائج حساب منظومة الطاقة الشمسية عبر "مركز الطاقة الذكي" — ${
      snapshot.company.companyNameAr || COMPANY_INFO.nameAr
    }:`;
    const body = [header, ...buildCombinedSummaryLines()].join('\n');
    onSendWhatsApp(body);
  };

  const isDrawer = variant === 'drawer';

  // Gauge SVG math
  const gaugeRadius = 54;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeDashOffset =
    gaugeCircumference - (Math.min(100, Math.max(0, rec.energyCoveragePercent)) / 100) * gaugeCircumference;
  const gaugeStrokeColor = rec.energyCoveragePercent >= 70 ? '#10b981' : '#f37021';

  // Donut SVG math
  const pieRadius = 42;
  const pieCircumference = 2 * Math.PI * pieRadius;
  const dayArc = (rec.daySharePercent / 100) * pieCircumference;
  const nightArc = (rec.nightSharePercent / 100) * pieCircumference;

  // Dynamic night bill presets proportional to user's bill
  const nightBillPresets = useMemo(() => {
    const b = Math.max(200, calcState.monthlyBillIls || 1000);
    const vals = [Math.round(b * 0.25), Math.round(b * 0.35), Math.round(b * 0.5)];
    return Array.from(new Set(vals)).map((v) => Math.max(50, Math.round(v / 10) * 10));
  }, [calcState.monthlyBillIls]);

  const nightDailyIlsPresets = useMemo(() => {
    const days = Math.max(1, activeEnergySettings.production.monthlyDays || 30);
    const vals = nightBillPresets.map((monthlyVal) => Math.max(1, Math.round(monthlyVal / days)));
    return Array.from(new Set(vals));
  }, [nightBillPresets, activeEnergySettings.production.monthlyDays]);

  const maxFiveYearVal = Math.max(1, rec.fiveYearSavingsTimeline[4]?.cumulativeIls || 1);

  return (
    <div
      ref={workspaceTopRef}
      dir="rtl"
      className={
        isDrawer
          ? 'flex flex-col h-full bg-[#f4f6f9] dark:bg-slate-950 text-slate-900 dark:text-slate-100'
          : 'rounded-2xl sm:rounded-3xl bg-white dark:bg-slate-900/95 border border-[#cbd5e1] dark:border-slate-800 shadow-[0_10px_32px_-12px_rgba(6,41,78,0.12)] dark:shadow-none overflow-hidden'
      }
    >
      {/* Header Band */}
      <div
        className="bg-gradient-to-l from-[#06294e] via-[#0a3666] to-[#06294e] dark:from-slate-950 dark:via-[#06294e]/90 dark:to-slate-950 px-4 sm:px-6 py-4 text-white border-b border-[#06294e]/25 dark:border-slate-800 shrink-0"
        style={isDrawer ? { paddingTop: 'max(1rem, env(safe-area-inset-top))' } : undefined}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-black text-[#ffb07a]">
              <Zap className="w-3.5 h-3.5 text-[#f37021] shrink-0" />
              <span>مركز الطاقة الذكي · المستشار الهندسي التفاعلي</span>
            </div>
            <h2 className="text-base sm:text-xl font-black text-white leading-snug break-words">
              {sectionTitle || 'احصل على تصميم منظومتك الشمسية انطلاقاً من فاتورة الكهرباء'}
            </h2>
            {!isDrawer && (
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed max-w-3xl">
                {sectionSubtitle ||
                  '4 خطوات بسيطة تقودك إلى النظام الهندسي المتكامل، توزيع البطاريات والانفرتر، ومؤشرات التوفير خلال 5 سنوات.'}
              </p>
            )}
          </div>

          {onCloseDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              className="min-w-12 min-h-12 px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white font-black flex items-center justify-center gap-1.5 transition shrink-0"
              aria-label="إغلاق مركز الطاقة الذكي"
            >
              <X className="w-5 h-5" />
              <span className="text-xs sm:hidden">إغلاق</span>
            </button>
          )}
        </div>

        {/* 3-Tab Unified Workspace Switcher */}
        <div className="mt-4 grid grid-cols-3 gap-1.5 bg-white/10 p-1 rounded-xl border border-white/15 text-[11px] sm:text-xs">
          <button
            type="button"
            onClick={() => onChangeTab('calculator')}
            className={`min-h-[44px] py-2 px-2 rounded-lg font-bold flex items-center justify-center gap-1.5 transition ${
              activeTab === 'calculator'
                ? 'bg-[#f37021] text-white shadow-xs'
                : 'text-slate-200 hover:text-white hover:bg-white/10'
            }`}
          >
            <Calculator className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">1. حاسبة الطاقة</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('consultant')}
            className={`min-h-[44px] py-2 px-2 rounded-lg font-bold flex items-center justify-center gap-1.5 transition ${
              activeTab === 'consultant'
                ? 'bg-[#f37021] text-white shadow-xs'
                : 'text-slate-200 hover:text-white hover:bg-white/10'
            }`}
          >
            <Bot className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">2. المستشار الذكي</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('lead')}
            className={`min-h-[44px] py-2 px-2 rounded-lg font-bold flex items-center justify-center gap-1.5 transition ${
              activeTab === 'lead'
                ? 'bg-[#f37021] text-white shadow-xs'
                : 'text-slate-200 hover:text-white hover:bg-white/10'
            }`}
          >
            <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">3. عرض السعر</span>
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div
        className={
          isDrawer
            ? 'flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-6 pb-[calc(env(safe-area-inset-bottom)+1rem)] space-y-5'
            : 'p-3.5 sm:p-6 lg:p-7 space-y-5'
        }
      >
        {/* TAB 1: CONVERSATIONAL 4-STEP WIZARD OR 9-SECTION VISUAL RESULTS */}
        {activeTab === 'calculator' && (
          <div className="space-y-5">
            {viewMode === 'wizard' ? (
              <div className="bg-white dark:bg-slate-900 border border-[#d5e0ec] dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-5 shadow-xs">
                {/* Saved Previous Result Banner */}
                {savedSnapshotState && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs">
                    <span className="font-bold text-[#06294e] dark:text-slate-200">
                      يوجد حساب سابق محفوظ ({savedSnapshotState.monthlyBillIls.toLocaleString()} ₪)
                    </span>
                    <button
                      type="button"
                      onClick={handleRestoreSavedResult}
                      className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#06294e] hover:bg-[#0b396b] dark:bg-[#f37021] text-white font-bold text-xs transition"
                    >
                      عرض النتيجة المحفوظة
                    </button>
                  </div>
                )}

                {/* Progress Header */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs sm:text-sm font-black">
                    <span className="text-[#06294e] dark:text-white font-mono tabular-nums">
                      الخطوة {wizardStep} من 4
                    </span>
                    <span className="text-[#d95d14] dark:text-[#ffb07a] font-mono tabular-nums">
                      {wizardStep * 25}% مكتمل
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-l from-[#f37021] to-[#ff944d] transition-all duration-300"
                      style={{ width: `${wizardStep * 25}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 pt-1">
                    {(
                      [
                        { step: 1, short: '1. الفاتورة' },
                        { step: 2, short: '2. التغذية' },
                        { step: 3, short: '3. الليلي' },
                        { step: 4, short: '4. النظام' },
                      ] as const
                    ).map((item) => {
                      const active = wizardStep === item.step;
                      const done = wizardStep > item.step;
                      return (
                        <button
                          key={item.step}
                          type="button"
                          onClick={() => setWizardStep(item.step)}
                          className={`min-h-[44px] py-2 px-1.5 rounded-xl font-bold border text-[11px] sm:text-xs transition truncate ${
                            active
                              ? 'bg-[#06294e] text-white border-[#06294e] dark:bg-[#f37021] dark:border-[#f37021]'
                              : done
                                ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/35'
                                : 'bg-[#f8fafc] dark:bg-slate-950 text-slate-600 dark:text-slate-300 border-[#d5e0ec] dark:border-slate-800'
                          }`}
                        >
                          {item.short}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* STEP 1: Monthly Electricity Bill & Editable Pre-filled kWh Price */}
                {wizardStep === 1 && (
                  <div className="space-y-4 pt-1">
                    <div className="space-y-1">
                      <h3 className="text-base sm:text-lg font-black text-[#06294e] dark:text-white flex items-center gap-2">
                        <Receipt className="w-5 h-5 text-[#f37021] shrink-0" />
                        <span>كم تدفع فاتورة كهرباء شهرياً تقريباً؟</span>
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                        لا تحتاج لمعرفة عدد الألواح — أدخل قيمة فاتورتك وسنحسب السعة الأنسب لمنزلك أو مشروعك.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {[500, 1000, 2000, 5000].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            const monthlyDays = Math.max(1, activeEnergySettings.production.monthlyDays || 30);
                            onChangeCalcState((s) => ({
                              ...s,
                              monthlyBillIls: preset,
                              nightConsumptionValue:
                                (s.nightInputMode || 'bill_ils') === 'bill_ils'
                                  ? Math.round(preset * 0.35)
                                  : s.nightInputMode === 'daily_ils'
                                    ? Number(((preset * 0.35) / monthlyDays).toFixed(1))
                                    : s.nightConsumptionValue,
                            }));
                          }}
                          className={`min-h-[52px] py-3 px-3 rounded-xl border text-sm sm:text-base font-mono font-black tabular-nums transition ${
                            calcState.monthlyBillIls === preset
                              ? 'bg-[#06294e] text-white border-[#06294e] dark:bg-[#f37021] dark:border-[#f37021] shadow-sm'
                              : 'bg-[#f8fafc] dark:bg-slate-950 text-[#06294e] dark:text-slate-200 border-[#cbd5e1] dark:border-slate-800 hover:border-[#f37021]'
                          }`}
                        >
                          {preset.toLocaleString()} ₪
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="bg-[#f8fafc] dark:bg-slate-950 border border-[#cbd5e1] dark:border-slate-800 rounded-xl p-3.5 space-y-2">
                        <label
                          htmlFor="smart-bill-input"
                          className="block text-xs font-bold text-slate-700 dark:text-slate-200"
                        >
                          أو أدخل قيمة الفاتورة الشهرية (شيكل)
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            id="smart-bill-input"
                            type="number"
                            inputMode="decimal"
                            min={50}
                            step={50}
                            value={calcState.monthlyBillIls}
                            onChange={(e) => {
                              const nextBill = Math.max(0, Number(e.target.value) || 0);
                              onChangeCalcState((s) => ({
                                ...s,
                                monthlyBillIls: nextBill,
                              }));
                            }}
                            dir="ltr"
                            className="min-w-0 flex-1 min-h-[48px] rounded-xl bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-700 px-3.5 py-2 text-lg font-mono font-black text-[#06294e] dark:text-white tabular-nums"
                          />
                          <span className="text-xs font-black text-slate-500 dark:text-slate-400 shrink-0">
                            ₪ / شهر
                          </span>
                        </div>
                      </div>

                      <div className="bg-[#f8fafc] dark:bg-slate-950 border border-[#cbd5e1] dark:border-slate-800 rounded-xl p-3.5 space-y-2">
                        <label
                          htmlFor="smart-kwh-price"
                          className="block text-xs font-bold text-slate-700 dark:text-slate-200"
                        >
                          سعر الكيلوواط ساعة في فاتورتك (₪ / kWh)
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            id="smart-kwh-price"
                            type="number"
                            inputMode="decimal"
                            step="0.001"
                            min="0.05"
                            value={effectiveKwhPrice}
                            onChange={(e) =>
                              onChangeCalcState((s) => ({
                                ...s,
                                kwhPrice: Math.max(
                                  0.05,
                                  Number(e.target.value) || activeEnergySettings.defaultKwhPrice
                                ),
                              }))
                            }
                            dir="ltr"
                            className="min-w-0 flex-1 min-h-[48px] rounded-xl bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-700 px-3.5 py-2 text-base font-mono font-black text-[#06294e] dark:text-white tabular-nums"
                          />
                          {calcState.kwhPrice !== undefined &&
                            Math.abs(calcState.kwhPrice - activeEnergySettings.defaultKwhPrice) > 0.0005 && (
                              <button
                                type="button"
                                onClick={() => onChangeCalcState((s) => ({ ...s, kwhPrice: undefined }))}
                                className="min-h-[48px] px-3 rounded-xl bg-slate-200 dark:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 shrink-0"
                                title="إعادة ضبط التعرفة"
                              >
                                <RotateCcw className="w-4 h-4" />
                              </button>
                            )}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/25 px-4 py-3 text-xs text-slate-700 dark:text-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold">
                        التصميم مع معامل الزيادة والتوسع (+{rec.consumptionBufferPercent}%):
                      </span>
                      <span className="font-mono font-black text-[#06294e] dark:text-amber-300 tabular-nums">
                        {rec.monthlyBillIls.toLocaleString()} ₪ ← يغطي {rec.adjustedMonthlyBillIls.toLocaleString()} ₪ ({Math.round(rec.baseMonthlyConsumptionKwh).toLocaleString()} ← {Math.round(rec.monthlyConsumptionKwh).toLocaleString()} kWh/شهر)
                      </span>
                    </div>
                  </div>
                )}

                {/* STEP 2: Electrical Phase (1 Phase vs 3 Phase) */}
                {wizardStep === 2 && (
                  <div className="space-y-4 pt-1">
                    <div className="space-y-1">
                      <h3 className="text-base sm:text-lg font-black text-[#06294e] dark:text-white flex items-center gap-2">
                        <Zap className="w-5 h-5 text-[#f37021] shrink-0" />
                        <span>ما نوع التغذية الكهربائية الموجودة حالياً؟</span>
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                        تساعدنا هذه المعلومة في اختيار الانفرتر المتوافق مع ساعة الكهرباء لديك بدون تعديلات مكلفة.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(
                        [
                          {
                            id: '1p',
                            title: 'فاز واحد (Single Phase)',
                            sub: 'مناسب عادةً للمنازل والشقق والأحمال الخفيفة والمتوسطة (220V).',
                            tag: '1 Phase',
                          },
                          {
                            id: '3p',
                            title: '3 فاز (Three Phase)',
                            sub: 'مناسب للبيوت الكبيرة والفلل والمنشآت التجارية والمحركات (380V).',
                            tag: '3 Phase',
                          },
                        ] as const
                      ).map((opt) => {
                        const active = (calcState.phase || '3p') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => onChangeCalcState((s) => ({ ...s, phase: opt.id }))}
                            className={`min-h-[96px] p-4 rounded-2xl border text-right transition flex flex-col justify-between gap-2 ${
                              active
                                ? 'bg-[#06294e] text-white border-[#06294e] dark:bg-[#f37021] dark:border-[#f37021] shadow-md'
                                : 'bg-[#f8fafc] dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-[#cbd5e1] dark:border-slate-800 hover:border-[#f37021]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 w-full">
                              <span className="text-sm sm:text-base font-black">{opt.title}</span>
                              <span
                                className={`text-[11px] font-mono font-black px-2 py-0.5 rounded-md ${
                                  active
                                    ? 'bg-white/20 text-white'
                                    : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {opt.tag}
                              </span>
                            </div>
                            <p
                              className={`text-xs leading-relaxed ${
                                active ? 'text-slate-200' : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {opt.sub}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* STEP 3: Night Consumption (Monthly ILS, Daily ILS, Monthly kWh, or Daily kWh) */}
                {wizardStep === 3 && (
                  <div className="space-y-4 pt-1">
                    <div className="space-y-1">
                      <h3 className="text-base sm:text-lg font-black text-[#06294e] dark:text-white flex items-center gap-2">
                        <Moon className="w-5 h-5 text-[#f37021] shrink-0" />
                        <span>من فاتورتك الحالية، كم تقريباً تستهلك ليلاً؟</span>
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                        أدخل القيمة بالطريقة الأسهل لك (بالشيكل شهرياً أو يومياً أو بالكيلوواط شهرياً أو يومياً)، وسنحسب البطاريات تلقائياً.
                      </p>
                    </div>

                    {/* Input Mode Toggle */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(
                        [
                          { id: 'bill_ils', label: 'شيكل شهرياً (₪)' },
                          { id: 'daily_ils', label: 'شيكل يومياً (₪)' },
                          { id: 'monthly_kwh', label: 'كيلوواط شهرياً' },
                          { id: 'daily_kwh', label: 'كيلوواط يومياً' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => handleSwitchNightMode(m.id)}
                          className={`min-h-[48px] px-2 py-2 rounded-xl border text-xs font-bold transition ${
                            nightMode === m.id
                              ? 'bg-[#06294e] text-white border-[#06294e] dark:bg-[#f37021] dark:border-[#f37021]'
                              : 'bg-[#f8fafc] dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-[#cbd5e1] dark:border-slate-800 hover:border-[#f37021]'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {/* Quick Presets */}
                    {nightMode === 'bill_ils' && (
                      <div className="grid grid-cols-3 gap-2">
                        {nightBillPresets.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() =>
                              onChangeCalcState((s) => ({
                                ...s,
                                nightInputMode: 'bill_ils',
                                nightConsumptionValue: preset,
                              }))
                            }
                            className={`min-h-[48px] py-2.5 rounded-xl border text-sm font-mono font-black tabular-nums transition ${
                              Math.round(currentNightValue) === preset
                                ? 'bg-[#06294e] text-white border-[#06294e] dark:bg-[#f37021] dark:border-[#f37021]'
                                : 'bg-[#f8fafc] dark:bg-slate-950 text-[#06294e] dark:text-slate-200 border-[#cbd5e1] dark:border-slate-800 hover:border-[#f37021]'
                            }`}
                          >
                            {preset.toLocaleString()} ₪
                          </button>
                        ))}
                      </div>
                    )}

                    {nightMode === 'daily_ils' && (
                      <div className="grid grid-cols-3 gap-2">
                        {nightDailyIlsPresets.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() =>
                              onChangeCalcState((s) => ({
                                ...s,
                                nightInputMode: 'daily_ils',
                                nightConsumptionValue: preset,
                              }))
                            }
                            className={`min-h-[48px] py-2.5 rounded-xl border text-sm font-mono font-black tabular-nums transition ${
                              Math.round(currentNightValue) === preset
                                ? 'bg-[#06294e] text-white border-[#06294e] dark:bg-[#f37021] dark:border-[#f37021]'
                                : 'bg-[#f8fafc] dark:bg-slate-950 text-[#06294e] dark:text-slate-200 border-[#cbd5e1] dark:border-slate-800 hover:border-[#f37021]'
                            }`}
                          >
                            {preset.toLocaleString()} ₪/يوم
                          </button>
                        ))}
                      </div>
                    )}

                    <div className="bg-[#f8fafc] dark:bg-slate-950 border border-[#cbd5e1] dark:border-slate-800 rounded-xl p-3.5 space-y-2">
                      <label
                        htmlFor="smart-night-input"
                        className="block text-xs font-bold text-slate-700 dark:text-slate-200"
                      >
                        {nightMode === 'bill_ils'
                          ? 'مقدار الاستهلاك الليلي من الفاتورة الشهرية (شيكل)'
                          : nightMode === 'daily_ils'
                            ? 'مقدار الاستهلاك الليلي اليومي (شيكل / ليلة)'
                            : nightMode === 'monthly_kwh'
                              ? 'الاستهلاك الليلي الشهري (kWh)'
                              : 'معدل الاستهلاك الليلي اليومي (kWh / ليلة)'}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="smart-night-input"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step={nightMode === 'daily_kwh' || nightMode === 'daily_ils' ? '0.5' : '10'}
                          value={currentNightValue}
                          onChange={(e) =>
                            onChangeCalcState((s) => ({
                              ...s,
                              nightConsumptionValue: Math.max(0, Number(e.target.value) || 0),
                            }))
                          }
                          dir="ltr"
                          className="min-w-0 flex-1 min-h-[50px] rounded-xl bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-700 px-3.5 py-2 text-lg font-mono font-black text-[#06294e] dark:text-white tabular-nums"
                        />
                        <span className="text-xs font-black text-slate-500 dark:text-slate-400 shrink-0">
                          {nightMode === 'bill_ils'
                            ? '₪ / شهر'
                            : nightMode === 'daily_ils'
                              ? '₪ / ليلة'
                              : nightMode === 'monthly_kwh'
                                ? 'kWh / شهر'
                                : 'kWh / ليلة'}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-700 dark:text-slate-300">
                        توزيع استهلاكك المحسوب:
                      </span>
                      <span className="font-mono font-black text-[#06294e] dark:text-white tabular-nums">
                        نهاراً {rec.daySharePercent}% · ليلاً {rec.nightSharePercent}% (تخزين ليلي{' '}
                        {rec.expandedNightDailyKwh} kWh/ليلة)
                      </span>
                    </div>
                  </div>
                )}

                {/* STEP 4: Preferred System Type */}
                {wizardStep === 4 && (
                  <div className="space-y-4 pt-1">
                    <div className="space-y-1">
                      <h3 className="text-base sm:text-lg font-black text-[#06294e] dark:text-white flex items-center gap-2">
                        <Cpu className="w-5 h-5 text-[#f37021] shrink-0" />
                        <span>ما نوع النظام الذي تفضله؟</span>
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                        اختر الهدف الأساسي من المنظومة وسنعرض لك النتيجة الهندسية الكاملة مع التوفير المتوقع.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {(['ongrid', 'hybrid', 'offgrid'] as const).map((sysKey) => {
                        const meta = SYSTEM_TYPE_META[sysKey];
                        const active = calcState.systemType === sysKey;
                        return (
                          <button
                            key={sysKey}
                            type="button"
                            onClick={() => onChangeCalcState((s) => ({ ...s, systemType: sysKey }))}
                            className={`min-h-[112px] p-4 rounded-2xl border text-right transition flex flex-col justify-between gap-2 ${
                              active
                                ? 'bg-[#06294e] text-white border-[#06294e] dark:bg-[#f37021] dark:border-[#f37021] shadow-md'
                                : 'bg-[#f8fafc] dark:bg-slate-950 text-slate-900 dark:text-slate-100 border-[#cbd5e1] dark:border-slate-800 hover:border-[#f37021]'
                            }`}
                          >
                            <div className="space-y-1">
                              <div className="text-sm font-black">{meta.customerTitle}</div>
                              <div
                                className={`text-[11px] font-mono font-bold ${
                                  active ? 'text-[#ffb07a] dark:text-white' : 'text-[#f37021]'
                                }`}
                              >
                                {meta.shortAr}
                              </div>
                            </div>
                            <p
                              className={`text-xs leading-relaxed ${
                                active ? 'text-slate-200' : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {meta.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>

                    {calcState.systemType !== 'ongrid' && (
                      <div className="rounded-2xl bg-[#f8fafc] dark:bg-slate-950 border border-[#cbd5e1] dark:border-slate-800 p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-black text-[#06294e] dark:text-white flex items-center gap-1.5">
                            <BatteryCharging className="w-4 h-4 text-emerald-600 shrink-0" />
                            <span>نظام جهد البطاريات (LV / HV)</span>
                          </span>
                          <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                            تلقائياً: &lt;{activeEnergySettings.coefficients.hvThresholdKw} kW أو 1 فاز = LV · ≥{activeEnergySettings.coefficients.hvThresholdKw} kW (3 فاز) = HV
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                          {(
                            [
                              {
                                id: 'auto',
                                title: 'تلقائي حسب القدرة (موصى به)',
                                desc: `يختار LV أو HV تلقائياً (${rec.voltageClass === 'HV' ? 'الحالي: HV' : 'الحالي: LV'})`,
                              },
                              {
                                id: 'LV',
                                title: 'جهد منخفض (LV 48V/51.2V)',
                                desc: 'بطاريات 4.8 / 6.14 / 16 kWh بـ BMS مدمج',
                              },
                              {
                                id: 'HV',
                                title: 'جهد عالي (HV High Voltage)',
                                desc: 'وحدات 5 kWh مع BMS وخزانة تخزين',
                              },
                            ] as const
                          ).map((opt) => {
                            const active = (calcState.voltagePreference || 'auto') === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  onChangeCalcState((s) => ({ ...s, voltagePreference: opt.id }))
                                }
                                className={`min-h-[64px] p-3 rounded-xl border text-right transition flex flex-col justify-center gap-0.5 ${
                                  active
                                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                                    : 'bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 border-[#cbd5e1] dark:border-slate-800 hover:border-emerald-500'
                                }`}
                              >
                                <div className="font-black">{opt.title}</div>
                                <div
                                  className={`text-[11px] ${
                                    active ? 'text-emerald-50' : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  {opt.desc}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Stepper Navigation Buttons >= 52px */}
                <div className="flex items-center justify-between gap-3 pt-3 border-t border-[#e1eaf3] dark:border-slate-800">
                  <button
                    type="button"
                    disabled={wizardStep === 1}
                    onClick={() => setWizardStep((s) => Math.max(1, s - 1) as 1 | 2 | 3 | 4)}
                    className="min-h-[52px] px-4 sm:px-5 rounded-xl bg-[#f4f7fb] dark:bg-slate-800 disabled:opacity-40 text-[#06294e] dark:text-slate-200 text-xs sm:text-sm font-bold flex items-center gap-2 transition"
                  >
                    <ArrowRight className="w-4 h-4 shrink-0" />
                    <span>السابق</span>
                  </button>

                  {wizardStep < 4 ? (
                    <button
                      type="button"
                      onClick={() => setWizardStep((s) => Math.min(4, s + 1) as 1 | 2 | 3 | 4)}
                      className="min-h-[52px] flex-1 sm:flex-initial px-6 rounded-xl bg-[#06294e] hover:bg-[#0b396b] dark:bg-[#f37021] dark:hover:bg-[#d95d14] text-white text-sm font-black flex items-center justify-center gap-2 transition"
                    >
                      <span>التالي</span>
                      <ArrowLeft className="w-4 h-4 shrink-0" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleFinishWizardToResults}
                      className="min-h-[52px] flex-1 sm:flex-initial px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-black flex items-center justify-center gap-2 transition shadow-sm"
                    >
                      <Sparkles className="w-4 h-4 shrink-0" />
                      <span>احسب النتيجة الآن</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* 9-SECTION VISUAL ENGINEERING RESULTS DASHBOARD */
              <div className="space-y-5">
                {/* Top Quick Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setViewMode('wizard')}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-700 text-[#06294e] dark:text-slate-200 text-xs font-bold flex items-center gap-1.5 hover:border-[#f37021] transition"
                    >
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                      <span>تعديل الإجابات</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setWizardStep(1);
                        setViewMode('wizard');
                      }}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-bold flex items-center gap-1.5 hover:border-[#f37021] transition"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>حساب جديد</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleCopyShareLink()}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#f4f7fb] dark:bg-slate-800 border border-[#cbd5e1] dark:border-slate-700 text-[#06294e] dark:text-slate-100 text-xs font-bold flex items-center gap-1.5 hover:border-[#f37021] transition"
                  >
                    {copyToast ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="text-emerald-700 dark:text-emerald-300">تم نسخ رابط النتيجة</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="w-3.5 h-3.5 text-[#f37021] shrink-0" />
                        <span>مشاركة النتيجة كرابط</span>
                      </>
                    )}
                  </button>
                </div>

                {/* SECTION 1: Instant Summary Banner */}
                <div className="bg-gradient-to-l from-[#06294e] to-[#0b396b] dark:from-slate-900 dark:to-slate-950 text-white rounded-2xl p-4 sm:p-5 border border-[#06294e]/30 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                      <h3 className="text-base sm:text-lg font-black">
                        تم تحليل استهلاكك بنجاح
                      </h3>
                    </div>
                    <span className="text-xs font-bold text-[#ffb07a]">
                      {SYSTEM_TYPE_META[calcState.systemType].ar} · {rec.phaseResolved === '3p' ? '3 فاز' : 'فاز واحد'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 text-xs">
                    <div className="bg-white/10 rounded-xl p-3">
                      <div className="text-slate-300 text-[11px]">فاتورتك الحالية ← الهدف (+{rec.consumptionBufferPercent}%)</div>
                      <div className="text-sm sm:text-base font-mono font-black tabular-nums mt-0.5">
                        {rec.monthlyBillIls.toLocaleString()} ₪ ← <span className="text-[#ffb07a]">{rec.adjustedMonthlyBillIls.toLocaleString()} ₪</span>
                      </div>
                    </div>
                    <div className="bg-white/10 rounded-xl p-3">
                      <div className="text-slate-300 text-[11px]">قيمة الإنتاج والتغطية الشهرية</div>
                      <div className="text-sm sm:text-base font-mono font-black text-emerald-300 tabular-nums mt-0.5">
                        ~{rec.expectedMonthlyProductionValueIls.toLocaleString()} ₪ ({rec.energyCoveragePercent}%)
                      </div>
                    </div>
                    <div className="bg-white/10 rounded-xl p-3">
                      <div className="text-slate-300 text-[11px]">استهلاكك الحالي</div>
                      <div className="text-sm sm:text-base font-mono font-black tabular-nums mt-0.5">
                        {Math.round(rec.baseMonthlyConsumptionKwh).toLocaleString()} kWh
                      </div>
                    </div>
                    <div className="bg-white/10 rounded-xl p-3">
                      <div className="text-slate-300 text-[11px]">مع معامل التوسع +{rec.consumptionBufferPercent}%</div>
                      <div className="text-sm sm:text-base font-mono font-black text-[#ffb07a] tabular-nums mt-0.5">
                        {Math.round(rec.monthlyConsumptionKwh).toLocaleString()} kWh
                      </div>
                    </div>
                  </div>
                </div>

                {/* SECTION 2: System Flow Diagram (Vertical on Mobile, Horizontal on Desktop) */}
                <div className="bg-white dark:bg-slate-900 border border-[#d5e0ec] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
                  <h4 className="text-xs sm:text-sm font-black text-[#06294e] dark:text-white">
                    مخطط تدفق الطاقة في منظومتك المقترحة
                  </h4>
                  <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2">
                    {/* Node 1: Solar Panels */}
                    <div className="flex-1 bg-[#f8fafc] dark:bg-slate-950 border border-[#cbd5e1] dark:border-slate-800 rounded-xl p-3 text-center space-y-1">
                      <Sun className="w-5 h-5 text-[#f37021] mx-auto" />
                      <div className="text-xs font-black text-[#06294e] dark:text-white">
                        ألواح Jinko Solar {rec.selectedPanel.wattage}W
                      </div>
                      <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                        {rec.panelsCount} لوح · {rec.actualKwp} kWp
                      </div>
                    </div>

                    <div className="flex items-center justify-center text-[#f37021] py-0.5">
                      <ArrowDown className="w-4 h-4 md:hidden" />
                      <ArrowLeft className="w-4 h-4 hidden md:block" />
                    </div>

                    {/* Node 2: Deye Inverter */}
                    <div className="flex-1 bg-[#f8fafc] dark:bg-slate-950 border border-[#cbd5e1] dark:border-slate-800 rounded-xl p-3 text-center space-y-1">
                      <Cpu className="w-5 h-5 text-[#06294e] dark:text-sky-400 mx-auto" />
                      <div className="text-xs font-black text-[#06294e] dark:text-white break-words">
                        {calcResult.recommendedInverter}
                      </div>
                      <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                        {rec.phaseResolved === '3p' ? '3 فاز' : 'فاز واحد'} · {rec.panelsPerStringSummary}
                      </div>
                    </div>

                    {rec.totalBatteryKwh > 0 && (
                      <>
                        <div className="flex items-center justify-center text-emerald-600 py-0.5">
                          <ArrowDown className="w-4 h-4 md:hidden" />
                          <ArrowLeft className="w-4 h-4 hidden md:block" />
                        </div>

                        {/* Node 3: Batteries (HV or LV) */}
                        <div className="flex-1 bg-emerald-50/70 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 rounded-xl p-3 text-center space-y-1">
                          <BatteryCharging className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mx-auto" />
                          <div className="text-xs font-black text-emerald-800 dark:text-emerald-200">
                            {rec.voltageClass === 'HV'
                              ? `تخزين HV (${rec.hvTotalKwh} kWh)`
                              : `تخزين LV (${rec.totalBatteryKwh} kWh)`}
                          </div>
                          <div className="text-[11px] font-mono text-emerald-700 dark:text-emerald-300 tabular-nums">
                            {rec.voltageClass === 'HV'
                              ? `${rec.hvModulesCount}×5kWh · ${rec.bmsCount} BMS · ${rec.storageCabinetsCount} Cabinet`
                              : `${rec.batteryUnitsCount}×${rec.batteryUnitKwh}kWh · ${rec.selectedBattery?.voltageV || 51.2}V · BMS مدمج`}
                          </div>
                        </div>
                      </>
                    )}

                    <div className="flex items-center justify-center text-[#06294e] dark:text-slate-300 py-0.5">
                      <ArrowDown className="w-4 h-4 md:hidden" />
                      <ArrowLeft className="w-4 h-4 hidden md:block" />
                    </div>

                    {/* Node 4: Home / Loads */}
                    <div className="flex-1 bg-[#f8fafc] dark:bg-slate-950 border border-[#cbd5e1] dark:border-slate-800 rounded-xl p-3 text-center space-y-1">
                      <Home className="w-5 h-5 text-[#06294e] dark:text-[#ffb07a] mx-auto" />
                      <div className="text-xs font-black text-[#06294e] dark:text-white">
                        أحمالك اليومية والليلية
                      </div>
                      <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                        تغطية {rec.energyCoveragePercent}% من الاستهلاك
                      </div>
                    </div>
                  </div>
                </div>

                {/* SECTION 3: 4 Large KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div className="bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-800 rounded-2xl p-4 space-y-1.5">
                    <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      الألواح الشمسية (Jinko {rec.selectedPanel.wattage}W)
                    </div>
                    <div className="text-2xl font-mono font-black text-[#06294e] dark:text-white tabular-nums">
                      {rec.panelsCount} لوح
                    </div>
                    <div className="text-xs text-[#d95d14] dark:text-amber-300 font-bold">
                      {rec.actualKwp} kWp · {rec.panelsPerStringSummary}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-800 rounded-2xl p-4 space-y-1.5">
                    <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      الانفرتر المناسب
                    </div>
                    <div className="text-xl sm:text-2xl font-mono font-black text-[#06294e] dark:text-white tabular-nums">
                      {rec.inverterCount > 1 ? `${rec.inverterCount} × ` : ''}
                      {rec.selectedInverter.powerKw} kW Deye
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 font-semibold break-words">
                      {rec.selectedInverter.model}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-800 rounded-2xl p-4 space-y-1.5">
                    <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      سعة تخزين البطاريات ({rec.voltageClass === 'HV' ? 'جهد عالي HV' : rec.voltageClass === 'LV' ? 'جهد منخفض LV' : 'بدون تخزين'})
                    </div>
                    <div className="text-2xl font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {rec.totalBatteryKwh > 0 ? `${rec.totalBatteryKwh} kWh` : 'بدون بطاريات'}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 font-semibold break-words">
                      {rec.totalBatteryKwh <= 0
                        ? 'ربط مباشر مع شبكة الكهرباء'
                        : rec.voltageClass === 'HV'
                          ? `${rec.hvModulesCount} بطاريات × 5 kWh (${rec.storageCabinetsCount} خزانة)`
                          : `${rec.batteryUnitsCount} × ${rec.selectedBattery?.model || `${rec.batteryUnitKwh} kWh`}`}
                    </div>
                  </div>

                  <div className="bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-800 rounded-2xl p-4 space-y-1.5">
                    <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      قيمة التغطية الشهرية (+{rec.consumptionBufferPercent}% توسع)
                    </div>
                    <div className="text-2xl font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {rec.expectedMonthlyProductionValueIls.toLocaleString()} ₪
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 font-bold tabular-nums">
                      تغطي هدف {rec.adjustedMonthlyBillIls.toLocaleString()} ₪/شهر · توفير حالياً {billSavingsPercent}%
                    </div>
                  </div>
                </div>

                {/* SECTIONS 4 & 5: Day/Night Consumption Donut + Before vs After Bill Comparison */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* SECTION 4: Consumption Distribution Donut Chart */}
                  <div className="bg-white dark:bg-slate-900 border border-[#d5e0ec] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                    <h4 className="text-sm font-black text-[#06294e] dark:text-white">
                      توزيع الاستهلاك: النهاري مقابل الليلي
                    </h4>
                    <div className="flex flex-col sm:flex-row items-center gap-5">
                      <svg
                        viewBox="0 0 120 120"
                        className="w-32 h-32 shrink-0"
                        aria-label="توزيع الاستهلاك النهاري والليلي"
                      >
                        <circle
                          cx="60"
                          cy="60"
                          r={pieRadius}
                          fill="transparent"
                          stroke="#f37021"
                          strokeWidth="18"
                          strokeDasharray={`${dayArc} ${pieCircumference}`}
                          transform="rotate(-90 60 60)"
                        />
                        <circle
                          cx="60"
                          cy="60"
                          r={pieRadius}
                          fill="transparent"
                          stroke="#06294e"
                          strokeWidth="18"
                          strokeDasharray={`${nightArc} ${pieCircumference}`}
                          strokeDashoffset={-dayArc}
                          transform="rotate(-90 60 60)"
                        />
                        <text
                          x="60"
                          y="56"
                          textAnchor="middle"
                          className="fill-[#06294e] dark:fill-white text-[13px] font-black font-mono"
                        >
                          {rec.daySharePercent}%
                        </text>
                        <text
                          x="60"
                          y="72"
                          textAnchor="middle"
                          className="fill-slate-500 dark:fill-slate-400 text-[9px] font-bold"
                        >
                          نهاري
                        </text>
                      </svg>

                      <div className="flex-1 w-full space-y-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2 bg-[#f8fafc] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                          <div className="flex items-center gap-2">
                            <span className="w-3 h-3 rounded-sm bg-[#f37021] shrink-0" />
                            <span className="font-bold text-slate-700 dark:text-slate-200">
                              الاستهلاك النهاري ({rec.daySharePercent}%)
                            </span>
                          </div>
                          <span className="font-mono font-black text-[#06294e] dark:text-white tabular-nums">
                            {calcResult.dayKwh} kWh/يوم
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 bg-[#f8fafc] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3">
                          <div className="flex items-center gap-2">
                            <span className="w-3 h-3 rounded-sm bg-[#06294e] shrink-0" />
                            <span className="font-bold text-slate-700 dark:text-slate-200">
                              الاستهلاك الليلي ({rec.nightSharePercent}%)
                            </span>
                          </div>
                          <span className="font-mono font-black text-[#06294e] dark:text-white tabular-nums">
                            {rec.expandedNightDailyKwh} kWh/ليلة
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SECTION 5: Before vs After Bill Comparison */}
                  <div className="bg-white dark:bg-slate-900 border border-[#d5e0ec] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                    <h4 className="text-sm font-black text-[#06294e] dark:text-white">
                      مقارنة الفاتورة والقدرة التغطوية (+{rec.consumptionBufferPercent}% توسع)
                    </h4>
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-slate-600 dark:text-slate-300">الفاتورة التصميمية المستهدفة (مع +{rec.consumptionBufferPercent}%)</span>
                          <span className="font-mono font-black text-[#d95d14] dark:text-amber-300 tabular-nums">
                            {rec.adjustedMonthlyBillIls.toLocaleString()} ₪ (الحالية {rec.monthlyBillIls.toLocaleString()} ₪)
                          </span>
                        </div>
                        <div className="h-4 rounded-lg bg-amber-100 dark:bg-amber-950/40 overflow-hidden">
                          <div className="h-full bg-amber-500 rounded-lg" style={{ width: '100%' }} />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-slate-600 dark:text-slate-300">قيمة تغطية الإنتاج الشمسي الفعلي شهرياً</span>
                          <span className="font-mono font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                            {rec.expectedMonthlyProductionValueIls.toLocaleString()} ₪
                          </span>
                        </div>
                        <div className="h-4 rounded-lg bg-emerald-100 dark:bg-emerald-950/50 overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 rounded-lg transition-all duration-500"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.max(
                                  8,
                                  Math.round(
                                    (rec.expectedMonthlyProductionValueIls / Math.max(1, rec.adjustedMonthlyBillIls)) * 100
                                  )
                                )
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-center text-xs">
                      <div className="bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 rounded-xl p-2.5">
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">فاتورتك الحالية</div>
                        <div className="font-mono font-black text-rose-700 dark:text-rose-300 tabular-nums">
                          {rec.monthlyBillIls.toLocaleString()} ₪
                        </div>
                      </div>
                      <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 rounded-xl p-2.5">
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">الهدف (+{rec.consumptionBufferPercent}%)</div>
                        <div className="font-mono font-black text-[#d95d14] dark:text-amber-300 tabular-nums">
                          {rec.adjustedMonthlyBillIls.toLocaleString()} ₪
                        </div>
                      </div>
                      <div className="bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/25 rounded-xl p-2.5">
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">قيمة تغطية المنظومة</div>
                        <div className="font-mono font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                          {rec.expectedMonthlyProductionValueIls.toLocaleString()} ₪
                        </div>
                      </div>
                      <div className="bg-sky-50 dark:bg-sky-500/10 border border-sky-200 dark:border-sky-500/25 rounded-xl p-2.5">
                        <div className="text-[10px] text-slate-500 dark:text-slate-400">الفاتورة المتبقية</div>
                        <div className="font-mono font-black text-[#06294e] dark:text-sky-300 tabular-nums">
                          {rec.estimatedBillAfterSystemIls.toLocaleString()} ₪
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* SECTION 6: 5-Year Cumulative Financial Return Timeline */}
                <div className="bg-white dark:bg-slate-900 border border-[#d5e0ec] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-sm font-black text-[#06294e] dark:text-white flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>العائد المالي التراكمي من توفير الفواتير خلال 5 سنوات</span>
                    </h4>
                    <span className="text-xs font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                      إجمالي 5 سنوات: {maxFiveYearVal.toLocaleString()} ₪
                    </span>
                  </div>

                  <div className="grid grid-cols-5 gap-2 sm:gap-4 items-end h-44 pt-4">
                    {rec.fiveYearSavingsTimeline.map((pt) => {
                      const heightPct = Math.max(18, Math.round((pt.cumulativeIls / maxFiveYearVal) * 100));
                      return (
                        <div key={pt.year} className="flex flex-col items-center justify-end h-full gap-1.5">
                          <span className="text-[10px] sm:text-xs font-mono font-black text-[#06294e] dark:text-emerald-300 tabular-nums text-center">
                            {pt.cumulativeIls >= 1000
                              ? `${Math.round(pt.cumulativeIls / 1000)}k ₪`
                              : `${pt.cumulativeIls} ₪`}
                          </span>
                          <div className="w-full max-w-[48px] bg-slate-100 dark:bg-slate-800 rounded-t-xl flex items-end justify-center h-28 overflow-hidden">
                            <div
                              className="w-full rounded-t-xl bg-gradient-to-t from-[#06294e] to-emerald-500 dark:from-[#f37021] dark:to-amber-400 transition-all duration-500"
                              style={{ height: `${heightPct}%` }}
                            />
                          </div>
                          <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            السنة {pt.year}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* SECTIONS 7 & 8: Battery & Storage Breakdown + Large Circular Green Coverage Gauge */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  {/* SECTION 7: Battery & Storage Components (Dynamic HV vs LV) */}
                  <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-[#d5e0ec] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
                    <h4 className="text-sm font-black text-[#06294e] dark:text-white flex items-center gap-2">
                      <BatteryCharging className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        مكونات منظومة البطاريات والتخزين (
                        {rec.totalBatteryKwh <= 0
                          ? 'On-Grid'
                          : rec.voltageClass === 'HV'
                            ? 'جهد عالي HV'
                            : `جهد منخفض LV · ${rec.selectedBattery?.voltageV || 51.2}V`}
                        )
                      </span>
                    </h4>

                    {rec.totalBatteryKwh > 0 && rec.voltageClass === 'HV' ? (
                      <div className="space-y-2.5 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div className="bg-[#f8fafc] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-1">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              بطاريات High Voltage (5 kWh)
                            </div>
                            <div className="text-lg font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {rec.hvModulesCount} وحدات
                            </div>
                            <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                              إجمالي السعة {rec.hvTotalKwh} kWh
                            </div>
                          </div>

                          <div className="bg-[#f8fafc] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-1">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              وحدة التحكم BMS
                            </div>
                            <div className="text-lg font-mono font-black text-[#06294e] dark:text-white tabular-nums">
                              {rec.bmsCount} وحدة BMS
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300">
                              إدارة وحماية جهد عالي
                            </div>
                          </div>

                          <div className="bg-[#f8fafc] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-1">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              خزانة التخزين (Storage Cabinet)
                            </div>
                            <div className="text-lg font-mono font-black text-[#06294e] dark:text-white tabular-nums">
                              {rec.storageCabinetsCount} خزانة
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300">
                              سعة الخزانة 13 بطارية (65 kWh)
                            </div>
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed bg-emerald-50/60 dark:bg-emerald-500/10 rounded-xl p-3">
                          تم اعتماد نظام الجهد العالي HV بناءً على قدرة المنظومة ({rec.actualKwp} kWp)، وتصميم السعة على الاستهلاك الليلي مضافاً إليه معامل النمو +{rec.consumptionBufferPercent}% ({rec.expandedNightDailyKwh} kWh/ليلة).
                        </p>
                      </div>
                    ) : rec.totalBatteryKwh > 0 && rec.voltageClass === 'LV' ? (
                      <div className="space-y-2.5 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div className="bg-[#f8fafc] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-1">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              بطارية جهد منخفض (LV)
                            </div>
                            <div className="text-lg font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {rec.batteryUnitsCount} × {rec.batteryUnitKwh} kWh
                            </div>
                            <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200 break-words">
                              {rec.selectedBattery?.model || 'LiFePO4 51.2V'}
                            </div>
                          </div>

                          <div className="bg-[#f8fafc] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-1">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              الجهد وإدارة BMS
                            </div>
                            <div className="text-lg font-mono font-black text-[#06294e] dark:text-white tabular-nums">
                              {rec.selectedBattery?.voltageV || 51.2}V DC
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300">
                              BMS مدمج بكل بطارية (بدون كابينة HV)
                            </div>
                          </div>

                          <div className="bg-[#f8fafc] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-3 space-y-1">
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              إجمالي سعة التخزين
                            </div>
                            <div className="text-lg font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                              {rec.totalBatteryKwh} kWh
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                              تشغيل متوقع ~{rec.batteryRuntimeHours} ساعة
                            </div>
                          </div>
                        </div>

                        <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed bg-emerald-50/60 dark:bg-emerald-500/10 rounded-xl p-3">
                          تم اختيار بطاريات الجهد المنخفض LV ({rec.selectedBattery?.voltageV || 51.2}V) لتتطابق مع انفرتر {rec.selectedInverter.model} وتغطي استهلاكك الليلي مضافاً إليه معامل النمو +{rec.consumptionBufferPercent}% ({rec.expandedNightDailyKwh} kWh/ليلة) بأعلى كفاءة وأقل تكلفة.
                        </p>
                      </div>
                    ) : (
                      <div className="rounded-xl bg-[#f8fafc] dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-600 dark:text-slate-300 space-y-2">
                        <div className="font-bold text-[#06294e] dark:text-white">
                          نظام ربط مباشر على الشبكة (بدون بطاريات)
                        </div>
                        <p className="leading-relaxed">
                          اختيارك الحالي هو تخفيض فاتورة الكهرباء فقط (On-Grid)، ويمكنك تعديل الإجابة إلى "نظام هجين متكامل" إذا رغبت بإضافة بطاريات جهد منخفض (LV) أو جهد عالي (HV) للتشغيل الليلي والطوارئ.
                        </p>
                      </div>
                    )}
                  </div>

                  {/* SECTION 8: Large Circular Energy Coverage Gauge */}
                  <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-[#d5e0ec] dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col items-center justify-center text-center space-y-3">
                    <div className="relative w-36 h-36 flex items-center justify-center">
                      <svg viewBox="0 0 132 132" className="w-full h-full -rotate-90">
                        <circle
                          cx="66"
                          cy="66"
                          r={gaugeRadius}
                          fill="transparent"
                          stroke="currentColor"
                          strokeWidth="12"
                          className="text-slate-200 dark:text-slate-800"
                        />
                        <circle
                          cx="66"
                          cy="66"
                          r={gaugeRadius}
                          fill="transparent"
                          stroke={gaugeStrokeColor}
                          strokeWidth="12"
                          strokeLinecap="round"
                          strokeDasharray={gaugeCircumference}
                          strokeDashoffset={gaugeDashOffset}
                          className="transition-all duration-700"
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-2xl font-mono font-black text-[#06294e] dark:text-white tabular-nums">
                          {rec.energyCoveragePercent}%
                        </span>
                        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          تغطية استهلاكك
                        </span>
                      </div>
                    </div>

                    <div className="text-xs space-y-0.5">
                      <div className="font-black text-[#06294e] dark:text-white tabular-nums">
                        الإنتاج المتوقع: {rec.expectedMonthlyProductionKwh.toLocaleString()} kWh/شهر
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        معدل سنوي ~{rec.expectedAnnualProductionKwh.toLocaleString()} kWh ·{' '}
                        {activeEnergySettings.production.peakSunHours} ساعات شمس فعالة
                      </div>
                    </div>
                  </div>
                </div>

                {/* SECTION 9: Final Engineering Summary & Touch Action Buttons */}
                <div className="bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
                  <div className="space-y-1">
                    <h4 className="text-sm sm:text-base font-black text-[#06294e] dark:text-white">
                      ملخص الحل الهندسي المقترح والإجراءات المباشرة
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      ألواح Jinko Solar {rec.selectedPanel.wattage}W ({rec.panelsCount} لوح · {rec.panelsPerStringSummary}) + انفرتر{' '}
                      {calcResult.recommendedInverter}
                      {rec.totalBatteryKwh > 0
                        ? rec.voltageClass === 'HV'
                          ? ` + ${rec.hvModulesCount} بطاريات HV (5kWh) + ${rec.bmsCount} BMS + ${rec.storageCabinetsCount} خزانة تخزين`
                          : ` + ${rec.batteryUnitsCount} بطارية LV (${rec.selectedBattery?.model || `${rec.batteryUnitKwh} kWh`} · إجمالي ${rec.totalBatteryKwh} kWh)`
                        : ''}
                      {' '}مع القواطع والكوابل والهياكل والتركيب الكامل.
                    </p>
                  </div>

                  {pdfMessage && (
                    <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3 py-2">
                      {pdfMessage}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs sm:text-sm">
                    <button
                      type="button"
                      onClick={() => openLeadAction('quote')}
                      className="min-h-[52px] py-3 px-4 rounded-xl bg-[#f37021] hover:bg-[#d95d14] text-white font-black flex items-center justify-center gap-2 transition shadow-xs"
                    >
                      <ClipboardCheck className="w-4 h-4 shrink-0" />
                      <span>طلب عرض سعر</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleSendViaWhatsApp}
                      className="min-h-[52px] py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black flex items-center justify-center gap-2 transition"
                    >
                      <MessageCircle className="w-4 h-4 shrink-0" />
                      <span>أرسل النتيجة إلى واتساب</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openLeadAction('site_visit')}
                      className="min-h-[52px] py-3 px-4 rounded-xl bg-[#06294e] hover:bg-[#0b396b] text-white font-bold flex items-center justify-center gap-2 transition"
                    >
                      <Wrench className="w-4 h-4 shrink-0" />
                      <span>طلب زيارة مهندس</span>
                    </button>

                    <button
                      type="button"
                      disabled={pdfExporting}
                      onClick={() => void handleExportPdf()}
                      className="min-h-[52px] py-3 px-4 rounded-xl bg-[#f4f7fb] dark:bg-slate-800 hover:bg-[#e8eff7] dark:hover:bg-slate-700 border border-[#cbd5e1] dark:border-slate-700 text-[#06294e] dark:text-slate-100 font-bold flex items-center justify-center gap-2 transition disabled:opacity-60"
                    >
                      {pdfExporting ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      ) : (
                        <Download className="w-4 h-4 shrink-0 text-[#06294e] dark:text-[#ff944d]" />
                      )}
                      <span>حفظ النتيجة PDF</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleTransitionToConsultant}
                      className="min-h-[52px] py-3 px-4 rounded-xl bg-gradient-to-l from-[#06294e] to-[#0f4c81] hover:from-[#0b396b] hover:to-[#135c9c] border border-[#06294e] text-white font-black flex items-center justify-center gap-2 transition shadow-sm"
                    >
                      <Bot className="w-4 h-4 shrink-0 text-[#ffb07a]" />
                      <span>💡 اسأل مهندس الطاقة الذكي</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openLeadAction('email')}
                      className="min-h-[52px] py-3 px-4 rounded-xl bg-[#f4f7fb] dark:bg-slate-800 hover:bg-[#e8eff7] dark:hover:bg-slate-700 border border-[#cbd5e1] dark:border-slate-700 text-[#06294e] dark:text-slate-100 font-bold flex items-center justify-center gap-2 transition"
                    >
                      <Mail className="w-4 h-4 shrink-0 text-[#f37021]" />
                      <span>إرسال التقرير بالبريد</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: AI ENERGY CONSULTANT (Text-Only Gemini Solar Engineer) */}
        {activeTab === 'consultant' && (
          <div className="space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-[#d5e0ec] dark:border-slate-800 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-[#06294e] dark:text-slate-200 font-bold min-w-0">
                <Calculator className="w-4 h-4 text-[#f37021] shrink-0" />
                <span className="tabular-nums break-words">
                  ملخص الحاسبة المرسل للمهندس: {rec.actualKwp} kWp · {rec.panelsCount} لوح · {calcResult.recommendedInverter}
                  {rec.totalBatteryKwh > 0
                    ? rec.voltageClass === 'HV'
                      ? ` · ${rec.hvModulesCount} بطاريات HV (${rec.hvTotalKwh} kWh)`
                      : ` · ${rec.batteryUnitsCount} بطارية LV (${rec.totalBatteryKwh} kWh)`
                    : ''}{' '}
                  · تغطية {rec.energyCoveragePercent}% (هدف {rec.adjustedMonthlyBillIls} ₪)
                </span>
              </div>
              <button
                type="button"
                onClick={() => onChangeTab('calculator')}
                className="min-h-[40px] px-2.5 text-[#d95d14] dark:text-[#ff944d] font-bold hover:underline shrink-0"
              >
                العودة للحاسبة
              </button>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-[#d5e0ec] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm sm:text-base font-black text-[#06294e] dark:text-white flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#f37021] shrink-0" />
                    <span>💡 اسأل مهندس الطاقة الذكي (شركة الروافد)</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    استشارة هندسية نصية ومجانية لشرح نتائج منظومتك والإجابة على أسئلة الطاقة الشمسية فقط (بدون أسعار أو مرفقات).
                  </p>
                </div>
                <div className="flex items-center gap-1 bg-[#f4f7fb] dark:bg-slate-950 border border-[#d5e0ec] dark:border-slate-800 rounded-xl p-1 text-xs">
                  <Languages className="w-3.5 h-3.5 text-[#f37021] mx-1 shrink-0" />
                  {(
                    [
                      { id: 'auto', label: 'تلقائي' },
                      { id: 'ar', label: 'عربي' },
                      { id: 'en', label: 'English' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setLanguage(opt.id)}
                      className={`min-h-[36px] px-2.5 py-1 rounded-lg font-bold transition ${
                        language === opt.id
                          ? 'bg-[#06294e] text-white dark:bg-[#f37021]'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    disabled={loadingAi || cooldownRemainingSec > 0}
                    onClick={() => {
                      setLanguage(item.lang);
                      void runConsultation(item.question, item.lang, 'chat');
                    }}
                    className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#f4f7fb] dark:bg-slate-950 hover:bg-[#e8eff7] dark:hover:bg-slate-800 disabled:opacity-50 border border-[#d5e0ec] dark:border-slate-800 text-[#06294e] dark:text-slate-200 text-xs font-bold transition"
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Conversation Thread */}
              {chatMessages.length > 0 && (
                <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
                  {chatMessages.map((msg) =>
                    msg.role === 'user' ? (
                      <div key={msg.id} className="flex justify-start">
                        <div className="max-w-[90%] rounded-2xl rounded-tr-sm bg-[#06294e] text-white px-4 py-2.5 text-xs sm:text-sm leading-relaxed shadow-xs">
                          <div className="text-[10px] font-bold text-[#ffb07a] mb-0.5">سؤالك</div>
                          <div>{msg.text}</div>
                        </div>
                      </div>
                    ) : (
                      <div
                        key={msg.id}
                        dir={msg.result?.language === 'en' ? 'ltr' : 'rtl'}
                        className="rounded-2xl border border-[#d5e0ec] dark:border-slate-800 bg-[#f8fafc] dark:bg-slate-950 p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e1eaf3] dark:border-slate-800 pb-2">
                          <span className="text-xs font-black text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>مهندس الطاقة الشمسية — الروافد</span>
                          </span>
                          {msg.result?.providerLabel && (
                            <span className="text-[11px] font-bold text-[#d95d14] dark:text-[#ff944d]">
                              {msg.result.providerLabel}
                            </span>
                          )}
                        </div>
                        {msg.result?.aiNotice && (
                          <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5">
                            {msg.result.aiNotice}
                          </div>
                        )}
                        <p className="text-xs sm:text-sm font-bold text-[#06294e] dark:text-slate-100 leading-relaxed whitespace-pre-line">
                          {msg.text}
                        </p>
                        {msg.result?.sections && msg.result.sections.length > 0 && (
                          <div className="space-y-2.5">
                            {msg.result.sections.map((sec, idx) => (
                              <div
                                key={`${msg.id}-sec-${idx}`}
                                className="rounded-xl bg-white dark:bg-slate-900 border border-[#e1eaf3] dark:border-slate-800 p-3 space-y-1.5"
                              >
                                <h4 className="text-xs sm:text-sm font-black text-[#06294e] dark:text-[#ff944d]">
                                  {sec.title}
                                </h4>
                                <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                                  {sec.bullets.map((b, bIdx) => (
                                    <li key={bIdx} className="flex items-start gap-2">
                                      <span className="text-[#f37021] font-black shrink-0">•</span>
                                      <span className="break-words">{b}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  )}
                </div>
              )}

              {/* Legacy / Restored single result preview if opened before chatMessages populated */}
              {chatMessages.length === 0 && consultationResult && (
                <div
                  dir={consultationResult.language === 'en' ? 'ltr' : 'rtl'}
                  className="bg-[#f8fafc] dark:bg-slate-950 border border-[#d5e0ec] dark:border-slate-800 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e1eaf3] dark:border-slate-800 pb-2">
                    <div className="flex items-center gap-2 text-sm font-black text-[#06294e] dark:text-white">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>نتيجة الاستشارة الهندسية الذكية</span>
                    </div>
                    <span className="text-[11px] font-bold text-[#d95d14] dark:text-[#ff944d]">
                      {consultationResult.providerLabel}
                    </span>
                  </div>
                  {consultationResult.aiNotice && (
                    <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5">
                      {consultationResult.aiNotice}
                    </div>
                  )}
                  <p className="text-xs sm:text-sm font-bold text-[#06294e] dark:text-slate-100 leading-relaxed whitespace-pre-line">
                    {consultationResult.summary}
                  </p>
                  <div className="space-y-2.5">
                    {consultationResult.sections.map((sec, idx) => (
                      <div
                        key={`${sec.title}-${idx}`}
                        className="rounded-xl bg-white dark:bg-slate-900 border border-[#e1eaf3] dark:border-slate-800 p-3 space-y-1.5"
                      >
                        <h4 className="text-xs sm:text-sm font-black text-[#06294e] dark:text-[#ff944d]">
                          {sec.title}
                        </h4>
                        <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          {sec.bullets.map((b, bIdx) => (
                            <li key={bIdx} className="flex items-start gap-2">
                              <span className="text-[#f37021] font-black shrink-0">•</span>
                              <span className="break-words">{b}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runConsultation(undefined, undefined, 'chat');
                }}
                className="space-y-2.5"
              >
                <div className="relative">
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={questionText}
                    onChange={(e) => onChangeQuestionText(e.target.value.slice(0, 500))}
                    placeholder="اكتب سؤالك الهندسي هنا (مثل: لماذا تم اختيار بطاريات الجهد المنخفض أو العالي؟ أو كيف تم حساب +25% توسع؟)..."
                    className="w-full rounded-2xl bg-[#f4f7fb] dark:bg-slate-950 border border-[#cbd5e1] dark:border-slate-800 px-3.5 py-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-[#06294e] dark:focus:border-[#f37021]"
                  />
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 px-1 pt-1">
                    <span>خدمة استشارة نصية فقط لحماية الخصوصية</span>
                    <span className="font-mono tabular-nums" dir="ltr">
                      {questionText.length} / 500
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loadingAi || cooldownRemainingSec > 0}
                  className="w-full min-h-[52px] py-3 px-4 rounded-xl bg-[#f37021] hover:bg-[#d95d14] disabled:opacity-60 text-white text-sm font-black flex items-center justify-center gap-2 transition"
                >
                  {loadingAi ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>جاري إعداد التوضيح الهندسي لمنظومتك...</span>
                    </>
                  ) : cooldownRemainingSec > 0 ? (
                    <>
                      <Loader2 className="w-4 h-4" />
                      <span>يرجى الانتظار ({cooldownRemainingSec} ث) قبل السؤال التالي</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>إرسال السؤال لمهندس الطاقة الذكي</span>
                    </>
                  )}
                </button>
              </form>

              {aiError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-rose-700 dark:text-rose-200 text-xs font-bold flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{aiError}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: LEAD CONVERSION & QUOTATION SUMMARY */}
        {activeTab === 'lead' && (
          <div className="space-y-4">
            <div className="bg-white dark:bg-slate-900 border border-[#d5e0ec] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm sm:text-base font-black text-[#06294e] dark:text-white">
                  طلب عرض السعر الرسمي أو زيارة مهندس
                </h3>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {(
                    [
                      { id: 'quote', label: 'طلب عرض سعر' },
                      { id: 'site_visit', label: 'طلب زيارة مهندس' },
                      { id: 'email', label: 'إرسال بالبريد' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setLeadMode(m.id)}
                      className={`min-h-[42px] px-3 py-1.5 rounded-xl font-bold transition ${
                        leadMode === m.id
                          ? 'bg-[#06294e] text-white dark:bg-[#f37021]'
                          : 'bg-[#f4f7fb] dark:bg-slate-950 text-slate-700 dark:text-slate-300 border border-[#d5e0ec] dark:border-slate-800'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Technical BOM preview without selling prices */}
              <div className="bg-[#f4f7fb] dark:bg-slate-950 border border-[#d5e0ec] dark:border-slate-800 rounded-xl p-3.5 space-y-2 text-xs">
                <div className="font-bold text-[#06294e] dark:text-[#ff944d]">
                  ملخص المواصفات المرفقة تلقائياً مع طلبك:
                </div>
                <div className="space-y-1.5 text-[11px] sm:text-xs text-slate-700 dark:text-slate-300">
                  <div className="flex justify-between gap-2">
                    <span className="break-words">
                      • ألواح Jinko Solar ({rec.selectedPanel.wattage}W) — {rec.panelsPerStringSummary}
                    </span>
                    <span className="font-mono font-bold shrink-0">{rec.panelsCount} لوح</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="break-words">
                      • {calcResult.recommendedInverter} ({rec.phaseResolved === '3p' ? '3 فاز' : 'فاز واحد'})
                    </span>
                    <span className="font-mono font-bold shrink-0">{rec.inverterCount} وحدة</span>
                  </div>
                  {rec.totalBatteryKwh > 0 && (
                    <div className="flex justify-between gap-2">
                      <span className="break-words">
                        {rec.voltageClass === 'HV'
                          ? `• بطاريات High Voltage (${rec.hvModulesCount} × 5 kWh) + ${rec.bmsCount} BMS + ${rec.storageCabinetsCount} خزانة تخزين`
                          : `• بطاريات جهد منخفض LV (${rec.batteryUnitsCount} × ${rec.selectedBattery?.model || `${rec.batteryUnitKwh} kWh`})`}
                      </span>
                      <span className="font-mono font-bold shrink-0">{rec.totalBatteryKwh} kWh</span>
                    </div>
                  )}
                  {rec.accessoriesList.map((acc, idx) => (
                    <div key={idx} className="flex justify-between gap-2 text-slate-500 dark:text-slate-400">
                      <span className="break-words">• {acc.name}</span>
                      <span className="font-mono shrink-0">
                        {acc.qty} {acc.unit}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="pt-2 border-t border-[#d5e0ec] dark:border-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-400">
                  يتم تزويدك بالتسعيرة الرسمية المفصّلة مباشرة من القسم الهندسي فور مراجعة الطلب.
                </div>
              </div>

              {onCreateQuotationDraft && (
                <button
                  type="button"
                  onClick={handleCreateQuotationAction}
                  className="w-full min-h-[52px] py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition"
                >
                  <ClipboardCheck className="w-4 h-4 shrink-0" />
                  <span>فتح كمسودة عقد / عرض سعر في إدارة العقود</span>
                </button>
              )}

              <form onSubmit={handleSubmitLead} className="space-y-3 text-xs sm:text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="smart-lead-name" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      الاسم الكامل *
                    </label>
                    <input
                      id="smart-lead-name"
                      type="text"
                      required
                      value={leadName}
                      onChange={(e) => setLeadName(e.target.value)}
                      placeholder="الاسم الثلاثي"
                      className="w-full min-h-[48px] rounded-xl bg-[#f4f7fb] dark:bg-slate-950 border border-[#d5e0ec] dark:border-slate-800 px-3 py-2 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label htmlFor="smart-lead-phone" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      رقم الهاتف / واتساب *
                    </label>
                    <input
                      id="smart-lead-phone"
                      type="tel"
                      inputMode="tel"
                      required
                      dir="ltr"
                      value={leadPhone}
                      onChange={(e) => setLeadPhone(e.target.value)}
                      placeholder="059xxxxxxx"
                      className="w-full min-h-[48px] rounded-xl bg-[#f4f7fb] dark:bg-slate-950 border border-[#d5e0ec] dark:border-slate-800 px-3 py-2 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="smart-lead-email" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      البريد الإلكتروني (اختياري)
                    </label>
                    <input
                      id="smart-lead-email"
                      type="email"
                      inputMode="email"
                      dir="ltr"
                      value={leadEmail}
                      onChange={(e) => setLeadEmail(e.target.value)}
                      placeholder="name@example.com"
                      className="w-full min-h-[48px] rounded-xl bg-[#f4f7fb] dark:bg-slate-950 border border-[#d5e0ec] dark:border-slate-800 px-3 py-2 text-slate-900 dark:text-white font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="smart-lead-city" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                      المدينة / الموقع
                    </label>
                    <input
                      id="smart-lead-city"
                      type="text"
                      value={leadCity}
                      onChange={(e) => setLeadCity(e.target.value)}
                      placeholder="الخليل، دورا، السموع..."
                      className="w-full min-h-[48px] rounded-xl bg-[#f4f7fb] dark:bg-slate-950 border border-[#d5e0ec] dark:border-slate-800 px-3 py-2 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    تصنيف المشروع
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(['سكني', 'تجاري', 'صناعي', 'زراعي'] as const).map((pt) => (
                      <button
                        key={pt}
                        type="button"
                        onClick={() => setLeadProjectType(pt)}
                        className={`min-h-[44px] py-2 rounded-xl text-xs font-bold border transition ${
                          leadProjectType === pt
                            ? 'bg-[#06294e] text-white border-[#06294e] dark:bg-[#f37021] dark:border-[#f37021]'
                            : 'bg-[#f4f7fb] dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-[#d5e0ec] dark:border-slate-800'
                        }`}
                      >
                        {pt}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="smart-lead-notes" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    ملاحظات إضافية (اختياري)
                  </label>
                  <textarea
                    id="smart-lead-notes"
                    rows={2}
                    value={leadNotes}
                    onChange={(e) => setLeadNotes(e.target.value)}
                    placeholder="تفاصيل عن السطح أو مواعيد الزيارة المفضلة..."
                    className="w-full rounded-xl bg-[#f4f7fb] dark:bg-slate-950 border border-[#d5e0ec] dark:border-slate-800 px-3 py-2 text-slate-900 dark:text-white"
                  />
                </div>

                {leadFeedback && (
                  <div
                    className={`p-3 rounded-xl text-xs font-bold flex items-start gap-2 ${
                      leadFeedback.type === 'ok'
                        ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-500/15 border border-rose-500/40 text-rose-700 dark:text-rose-200'
                    }`}
                  >
                    {leadFeedback.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
                    <span>{leadFeedback.text}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={leadSubmitting}
                  className="w-full min-h-[52px] py-3 px-4 rounded-xl bg-[#f37021] hover:bg-[#d95d14] disabled:opacity-60 text-white text-sm font-black flex items-center justify-center gap-2 transition"
                >
                  {leadSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {leadMode === 'quote'
                      ? 'تأكيد طلب عرض السعر الرسمي'
                      : leadMode === 'site_visit'
                        ? 'تأكيد طلب زيارة المهندس'
                        : 'إرسال التقرير بالبريد'}
                  </span>
                </button>
              </form>
            </div>
          </div>
        )}

        {/* Warehouse Match & Services Strip */}
        <div className="bg-white dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="bg-[#f4f7fb] dark:bg-slate-950 border border-[#d5e0ec] dark:border-slate-800 rounded-xl p-3 space-y-2">
              <div className="font-bold text-[#06294e] dark:text-white flex items-center gap-1.5">
                <Package className="w-3.5 h-3.5 text-[#f37021] shrink-0" />
                <span>تجهيزات مقترحة من المستودع ({SYSTEM_TYPE_META[calcState.systemType].connectionAr})</span>
              </div>
              {matchedCatalogPreview.length > 0 ? (
                <ul className="space-y-1.5 text-[11px] text-slate-700 dark:text-slate-300">
                  {matchedCatalogPreview.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold">{p.name}</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold shrink-0">
                        {p.stockAvailability || 'متوفر'}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-[11px] text-slate-500">تشكيلة Deye و Jinko متوفرة للتنفيذ الفوري.</div>
              )}
            </div>

            <div className="bg-[#f4f7fb] dark:bg-slate-950 border border-[#d5e0ec] dark:border-slate-800 rounded-xl p-3 space-y-2">
              <div className="font-bold text-[#06294e] dark:text-white flex items-center gap-1.5">
                <Wrench className="w-3.5 h-3.5 text-[#f37021] shrink-0" />
                <span>الضمان وخدمات التنفيذ الميداني</span>
              </div>
              {relatedServices.length > 0 ? (
                <ul className="space-y-1.5 text-[11px] text-slate-700 dark:text-slate-300">
                  {relatedServices.map((svc) => (
                    <li key={svc.id} className="break-words">
                      <strong className="text-[#06294e] dark:text-slate-100">{svc.title}</strong>
                      <span className="text-slate-500 dark:text-slate-400"> · {svc.tag}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-[11px] text-slate-500">تصميم هندسي وتوريد وتركيب وكفالة صيانة شاملة.</div>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-2xl bg-amber-50/90 dark:bg-amber-500/10 border border-amber-300/80 dark:border-amber-500/30 px-4 py-3 flex items-start gap-2 text-[11px] text-amber-950 dark:text-amber-200 leading-relaxed">
          <ShieldAlert className="w-4 h-4 text-[#d95d14] dark:text-amber-400 shrink-0 mt-0.5" />
          <p className="font-semibold">
            يتم إعداد عرض السعر الرسمي والمطابقة الميدانية للأسطح واللوحة الكهربائية عبر مهندسي شركة الروافد فور إرسال الطلب أو التواصل عبر واتساب.
          </p>
        </div>
      </div>

      {/* Hidden Printable RTL A4 Report (No equipment selling prices) */}
      <div
        ref={pdfReportRef}
        aria-hidden="true"
        style={{ position: 'fixed', left: '-30000px', top: 0, width: '210mm', pointerEvents: 'none' }}
      >
        <div
          className="official-a4-page"
          dir="rtl"
          style={{
            width: '210mm',
            minHeight: '297mm',
            padding: '16mm',
            backgroundColor: '#ffffff',
            color: '#0f172a',
            fontFamily: 'Tajawal, Cairo, Arial, sans-serif',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottom: '3px solid #06294e',
              paddingBottom: '12px',
              marginBottom: '18px',
            }}
          >
            <div>
              <h1 style={{ margin: 0, fontSize: '20px', color: '#06294e', fontWeight: 800 }}>
                {snapshot.company.companyNameAr || COMPANY_INFO.nameAr}
              </h1>
              <p style={{ margin: '4px 0 0', fontSize: '12px', color: '#d95d14', fontWeight: 700 }}>
                تقرير مركز الطاقة الذكي — التوصية الهندسية ومؤشرات التوفير
              </p>
            </div>
            <RawafidLogo
              variant="header"
              width={90}
              height={58}
              customSrc={snapshot.company.logoDataUrl || undefined}
            />
          </div>

          <div
            style={{
              backgroundColor: '#f4f7fb',
              border: '1px solid #cbd5e1',
              borderRadius: '10px',
              padding: '14px',
              marginBottom: '16px',
            }}
          >
            <h2 style={{ margin: '0 0 10px', fontSize: '15px', color: '#06294e' }}>
              1. ملخص الاستهلاك والمواصفات الهندسية المقترحة
            </h2>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
              <tbody>
                <tr>
                  <td style={{ padding: '6px', fontWeight: 700 }}>الفاتورة الحالية ← المصمم (+{rec.consumptionBufferPercent}%):</td>
                  <td style={{ padding: '6px' }}>{rec.monthlyBillIls} ₪ ← {rec.adjustedMonthlyBillIls} ₪ ({rec.kwhPrice} ₪/kWh)</td>
                  <td style={{ padding: '6px', fontWeight: 700 }}>التغذية الكهربائية:</td>
                  <td style={{ padding: '6px' }}>{rec.phaseResolved === '3p' ? '3 فاز (3P)' : 'فاز واحد (1P)'}</td>
                </tr>
                <tr>
                  <td style={{ padding: '6px', fontWeight: 700 }}>الاستهلاك التصميمي:</td>
                  <td style={{ padding: '6px' }}>{Math.round(rec.monthlyConsumptionKwh)} kWh/شهر (ليلي: {rec.expandedNightDailyKwh} kWh/ليلة)</td>
                  <td style={{ padding: '6px', fontWeight: 700 }}>نوع النظام وقدرته:</td>
                  <td style={{ padding: '6px' }}>{SYSTEM_TYPE_META[calcState.systemType].ar} · {rec.actualKwp} kWp</td>
                </tr>
                <tr>
                  <td style={{ padding: '6px', fontWeight: 700 }}>الألواح والسلاسل:</td>
                  <td style={{ padding: '6px' }}>{rec.panelsCount} لوح Jinko Solar ({rec.selectedPanel.wattage}W) — {rec.panelsPerStringSummary}</td>
                  <td style={{ padding: '6px', fontWeight: 700 }}>الانفرتر المقترح:</td>
                  <td style={{ padding: '6px' }}>{calcResult.recommendedInverter}</td>
                </tr>
                <tr>
                  <td style={{ padding: '6px', fontWeight: 700 }}>التخزين والبطاريات ({rec.voltageClass === 'HV' ? 'HV' : rec.voltageClass === 'LV' ? 'LV' : 'On-Grid'}):</td>
                  <td style={{ padding: '6px' }}>
                    {rec.totalBatteryKwh > 0
                      ? rec.voltageClass === 'HV'
                        ? `${rec.hvModulesCount} بطارية × 5 kWh (${rec.hvTotalKwh} kWh) + ${rec.bmsCount} BMS + ${rec.storageCabinetsCount} خزانة`
                        : `${rec.batteryUnitsCount} × ${rec.selectedBattery?.model || `${rec.batteryUnitKwh} kWh`} (${rec.totalBatteryKwh} kWh · BMS مدمج)`
                      : 'بدون بطاريات (ربط على الشبكة)'}
                  </td>
                  <td style={{ padding: '6px', fontWeight: 700 }}>الإنتاج والتغطية:</td>
                  <td style={{ padding: '6px' }}>{rec.expectedMonthlyProductionKwh.toLocaleString()} kWh/شهر ({rec.energyCoveragePercent}% · ~{rec.expectedMonthlyProductionValueIls.toLocaleString()} ₪)</td>
                </tr>
                <tr>
                  <td style={{ padding: '6px', fontWeight: 700 }}>قيمة التغطية الشهرية / السنوية:</td>
                  <td style={{ padding: '6px' }}>{rec.expectedMonthlyProductionValueIls.toLocaleString()} ₪/شهر (توفير الحالية {rec.expectedMonthlySavingsIls.toLocaleString()} ₪) · {(rec.expectedMonthlyProductionValueIls * 12).toLocaleString()} ₪/سنة</td>
                  <td style={{ padding: '6px', fontWeight: 700 }}>توفير 5 سنوات التراكمي:</td>
                  <td style={{ padding: '6px' }}>{(rec.fiveYearSavingsTimeline[4]?.cumulativeIls || 0).toLocaleString()} ₪</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div
            style={{
              marginTop: '24px',
              borderTop: '1px solid #cbd5e1',
              paddingTop: '10px',
              fontSize: '11px',
              color: '#475569',
            }}
          >
            <div>
              للاعتماد الرسمي والمعاينة الهندسية: {snapshot.company.locationAr || COMPANY_INFO.locationAr} · واتساب:{' '}
              {snapshot.siteConfig?.whatsappNumber || '0599973304'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface SmartEnergyCenterProps {
  snapshot: PublicShowcaseSnapshot;
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
  calcState: SmartCalculatorState;
  onChangeCalcState: React.Dispatch<React.SetStateAction<SmartCalculatorState>>;
  activeTab: SmartCenterPanelTab;
  onChangeTab: (tab: SmartCenterPanelTab) => void;
  consultationResult: EnergyConsultantResponse | null;
  onChangeConsultationResult: (res: EnergyConsultantResponse | null) => void;
  questionText: string;
  onChangeQuestionText: (q: string) => void;
  onSendWhatsApp: (messageBody: string) => void;
  onJumpToCatalog?: () => void;
  launcherPosition?: 'right' | 'left';
}

export const SmartEnergyCenter: React.FC<SmartEnergyCenterProps> = ({
  snapshot,
  isOpen,
  onOpen,
  onClose,
  calcState,
  onChangeCalcState,
  activeTab,
  onChangeTab,
  consultationResult,
  onChangeConsultationResult,
  questionText,
  onChangeQuestionText,
  onSendWhatsApp,
  onJumpToCatalog,
  launcherPosition = 'right',
}) => {
  const [minimized, setMinimized] = useState(false);
  const [launcherVisible, setLauncherVisible] = useState(true);

  useEffect(() => {
    let previousY = window.scrollY;
    let pauseTimer: number | undefined;
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const currentY = window.scrollY;
        const delta = currentY - previousY;
        if (currentY < 80) setLauncherVisible(true);
        else if (Math.abs(delta) > 7) setLauncherVisible(delta < 0);
        previousY = currentY;
        if (pauseTimer) window.clearTimeout(pauseTimer);
        pauseTimer = window.setTimeout(() => setLauncherVisible(true), 850);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (pauseTimer) window.clearTimeout(pauseTimer);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  const positionClass =
    launcherPosition === 'left'
      ? 'bottom-4 left-4 sm:bottom-6 sm:left-6'
      : 'bottom-4 right-4 sm:bottom-6 sm:right-6';

  return (
    <>
      {!isOpen && (
        <div
          className={`no-print fixed ${positionClass} z-40 flex items-center gap-1.5 transition-[opacity,transform] duration-300 ease-out motion-reduce:transition-none ${
            launcherVisible ? 'opacity-100 translate-y-0 pointer-events-auto' : 'opacity-0 translate-y-4 pointer-events-none'
          }`}
        >
          {minimized ? (
            <button
              type="button"
              onClick={() => {
                setMinimized(false);
                onOpen();
              }}
              aria-label="فتح مركز الطاقة الذكي"
              title="مركز الطاقة الذكي"
              className="smart-energy-launcher h-12 px-3.5 rounded-2xl bg-[#06294e] hover:bg-[#0b396b] dark:bg-[#f37021] text-white shadow-2xl shadow-[#06294e]/35 flex items-center justify-center gap-1.5 border border-white/20 transition"
            >
              <Zap className="w-4 h-4 text-[#ffb07a] dark:text-white shrink-0" />
              <span className="text-xs font-black whitespace-nowrap">احسب واستشر</span>
            </button>
          ) : (
            <div className="group flex items-center gap-1.5">
              <button
                type="button"
                onClick={onOpen}
                aria-label="مركز الطاقة الذكي"
                className="smart-energy-launcher min-h-[48px] px-3 sm:px-4 py-2 sm:py-2.5 rounded-2xl bg-[#06294e] hover:bg-[#0b396b] dark:bg-[#f37021] dark:hover:bg-[#d95d14] text-white shadow-2xl shadow-[#06294e]/30 flex items-center gap-2 sm:gap-2.5 border border-white/20 transition max-w-[74vw] sm:max-w-none hover:-translate-y-0.5 hover:shadow-[#f37021]/30"
              >
                <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-[#f37021] dark:bg-[#06294e] flex items-center justify-center shrink-0 shadow-inner">
                  <Zap className="w-4 h-4 text-white fill-white/20" />
                </span>
                <div className="text-right leading-tight">
                  <div className="text-xs sm:text-sm font-black whitespace-nowrap">
                    احسب واستشر
                  </div>
                  <div className="flex items-center gap-1 text-[10px] text-slate-200 whitespace-nowrap">
                    <Bot className="w-3 h-3 text-[#ffb07a] shrink-0" />
                    <span>مركز الطاقة الذكي</span>
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMinimized(true)}
                aria-label="تصغير زر مركز الطاقة الذكي"
                title="تصغير"
                className="h-9 w-9 rounded-xl bg-white/95 dark:bg-slate-900 border border-[#cbd5e1] dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-[#06294e] dark:hover:text-white shadow-lg flex items-center justify-center transition"
              >
                <Minimize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {isOpen && (
        <div
          className={`no-print fixed inset-0 z-50 bg-[#06294e]/60 dark:bg-slate-950/75 backdrop-blur-sm flex items-stretch ${
            launcherPosition === 'left' ? 'justify-end' : 'justify-start'
          }`}
          role="dialog"
          aria-modal="true"
          aria-label="مركز الطاقة الذكي"
          onClick={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          {launcherPosition === 'left' && (
            <button
              type="button"
              aria-label="إغلاق النافذة الجانبية"
              onClick={onClose}
              className="hidden sm:block flex-1 h-full cursor-default"
            />
          )}
          <div
            className={`w-full sm:w-[min(92vw,48rem)] sm:max-w-3xl h-[100dvh] sm:h-full rounded-none shadow-2xl overflow-hidden border-0 sm:border-t-0 ${
              launcherPosition === 'left' ? 'sm:border-r' : 'sm:border-l'
            } border-[#cbd5e1] dark:border-slate-800`}
          >
            <SmartEnergyWorkspace
              snapshot={snapshot}
              calcState={calcState}
              onChangeCalcState={onChangeCalcState}
              activeTab={activeTab}
              onChangeTab={onChangeTab}
              consultationResult={consultationResult}
              onChangeConsultationResult={onChangeConsultationResult}
              questionText={questionText}
              onChangeQuestionText={onChangeQuestionText}
              onSendWhatsApp={onSendWhatsApp}
              onJumpToCatalog={() => {
                onClose();
                onJumpToCatalog?.();
              }}
              onCloseDrawer={onClose}
              variant="drawer"
            />
          </div>
          {launcherPosition !== 'left' && (
            <button
              type="button"
              aria-label="إغلاق النافذة الجانبية"
              onClick={onClose}
              className="hidden sm:block flex-1 h-full cursor-default"
            />
          )}
        </div>
      )}
    </>
  );
};
