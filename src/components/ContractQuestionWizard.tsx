import React, { useState, useMemo } from 'react';
import {
  BatteryVoltageClass,
  Client,
  ContractAccessoryLine,
  ContractCurrencyCode,
  ContractEquipmentItem,
  ContractMountingSurface,
  ContractSelectedItem,
  ContractState,
  ContractSupplierDirectoryItem,
  ContractType,
  ContractWizardTemplate,
  MaintenanceReason,
} from '../types';
import { CONTRACT_CURRENCY_META } from '../mockData';
import {
  buildPaymentNotesFromSplit,
  calculateContractPricingSummary,
  calculateSteelAndAccessories,
  estimateLaborCost,
  estimateSolarProduction,
  extractPanelAndSystemCounts,
  matchSuppliersByPayment,
  MOUNTING_SURFACE_META,
} from '../utils/contractCalculator';
import {
  Sparkles,
  UserCheck,
  Home,
  Building2,
  Factory,
  Sprout,
  Zap,
  BatteryCharging,
  Wind,
  ShieldCheck,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Lock,
  Plus,
  Trash2,
  BookmarkPlus,
  LayoutTemplate,
  CalendarClock,
  FileCheck2,
  Target,
  Layers,
  AlertTriangle,
  Wrench,
  Coins,
  Sun,
  RefreshCw,
} from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';

interface ContractQuestionWizardProps {
  clients: Client[];
  catalog: ContractEquipmentItem[];
  suppliersDirectory: ContractSupplierDirectoryItem[];
  suggestedContractNumber: string;
  templates: ContractWizardTemplate[];
  onSaveTemplate: (template: ContractWizardTemplate) => void;
  onDeleteTemplate: (templateId: string) => void;
  onCompleteBuildContract: (builtState: ContractState) => void;
  onCancel?: () => void;
}

type SiteCategory = 'residential' | 'commercial' | 'industrial' | 'agricultural';
type BatteryOption = 'none' | '16kwh' | '32kwh' | '48kwh';
type MountingSurface = ContractMountingSurface;
type PriorityNeed = 'bill_saving' | 'backup_power' | 'off_grid' | 'agricultural_pump';

const PRIORITY_NEED_LABELS: Record<PriorityNeed, string> = {
  bill_saving: 'تخفيض فاتورة الكهرباء الشهرية',
  backup_power: 'توفير كهرباء احتياطية عند الانقطاع (Backup)',
  off_grid: 'تشغيل مستقل بالكامل عن الشبكة (Off-Grid)',
  agricultural_pump: 'تشغيل مضخات مياه ومعدات زراعية',
};

const MOUNTING_SURFACE_LABELS: Record<MountingSurface, string> = {
  concrete_roof: MOUNTING_SURFACE_META.concrete_roof.label,
  metal_roof: MOUNTING_SURFACE_META.metal_roof.label,
  tile_roof: MOUNTING_SURFACE_META.tile_roof.label,
  ground: MOUNTING_SURFACE_META.ground.label,
  supply_only: MOUNTING_SURFACE_META.supply_only.label,
};

const SITE_LABELS: Record<SiteCategory, string> = {
  residential: 'منزل / فيلا سكنية',
  commercial: 'محل / شركة تجارية',
  industrial: 'مصنع / مشغل صناعي',
  agricultural: 'مزرعة / بئر مياه',
};

const QUICK_TERM_CHIPS = [
  'شامل التمديدات والكوابل حتى لوحة القواطع الرئيسية',
  'يشمل تفعيل وربط تطبيق المراقبة الذكي عبر Wi-Fi مجاناً',
  'يلتزم الطرف الأول بالفحص والتشغيل التجريبي قبل التسليم النهائي',
  'تُسلّم الكفالات المصنعية الأصلية عند إتمام الدفعة النهائية',
];

export const ContractQuestionWizard: React.FC<ContractQuestionWizardProps> = ({
  clients,
  catalog,
  suppliersDirectory,
  suggestedContractNumber,
  templates,
  onSaveTemplate,
  onDeleteTemplate,
  onCompleteBuildContract,
  onCancel,
}) => {
  const { settings } = useAppSettings();
  const [step, setStep] = useState<number>(1);

  // Card 1: Contract Type & Client
  const addMonthsIso = (baseIso: string, monthsToAdd: number): string => {
    const parts = baseIso.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return baseIso;
    const targetMonthIndex = parts[1] - 1 + monthsToAdd;
    const targetYear = parts[0] + Math.floor(targetMonthIndex / 12);
    const targetMonth = ((targetMonthIndex % 12) + 12) % 12;
    const lastDayOfTargetMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
    const clampedDay = Math.min(parts[2], lastDayOfTargetMonth);
    return `${targetYear}-${String(targetMonth + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
  };

  const addDaysIso = (baseIso: string, daysToAdd: number): string => {
    const parts = baseIso.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return baseIso;
    const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + daysToAdd));
    return d.toISOString().split('T')[0];
  };

  const [contractType, setContractType] = useState<ContractType>('turnkey');
  const [clientName, setClientName] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientAddress, setClientAddress] = useState(settings.locationAr || 'الخليل - فلسطين');
  const [contractDate, setContractDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [contractNumber, setContractNumber] = useState(suggestedContractNumber);

  // Card 2: Site & Client Needs
  const [siteType, setSiteType] = useState<SiteCategory>('residential');
  const [priorityNeed, setPriorityNeed] = useState<PriorityNeed>('backup_power');
  const [mountingSurface, setMountingSurface] = useState<MountingSurface>('concrete_roof');
  const [targetKw, setTargetKw] = useState<number>(12);
  const [phaseType, setPhaseType] = useState<'1p' | '3p'>('3p');
  const [voltageClass, setVoltageClass] = useState<BatteryVoltageClass>('LV');
  const [cableDistanceMeters, setCableDistanceMeters] = useState<number>(20);

  // Card 3: Storage, Wind, Protection & Maintenance
  const [batteryOption, setBatteryOption] = useState<BatteryOption>('32kwh');
  const [includeWind, setIncludeWind] = useState<boolean>(false);
  const [includeProtectionAndMounting, setIncludeProtectionAndMounting] = useState<boolean>(true);
  const [visitsPerYear, setVisitsPerYear] = useState<number>(4);
  const [maintenanceReason, setMaintenanceReason] = useState<MaintenanceReason>('renewal');
  const [freeMaintMonths, setFreeMaintMonths] = useState<number>(6);
  const [linkedInstallContract, setLinkedInstallContract] = useState<string>('');

  // Card 4: Auto-built Items + Detailed Steel/Accessories Appendix 2
  const [selectedItems, setSelectedItems] = useState<ContractSelectedItem[]>([]);
  const [appendix2Items, setAppendix2Items] = useState<ContractAccessoryLine[]>([]);
  const [includeAppendix2, setIncludeAppendix2] = useState<boolean>(true);
  const [hasBuiltDraft, setHasBuiltDraft] = useState<boolean>(false);
  const [extraEqId, setExtraEqId] = useState<string>(catalog[0]?.id || '');

  // Card 5: Payment Split (Cash % vs Checks %), Supplier-based Pricing & Margin
  const [currency, setCurrency] = useState<ContractCurrencyCode>(settings.officialCurrency);
  const [taxMode, setTaxMode] = useState<'inclusive' | 'exclusive'>('inclusive');
  const [clientCashPercent, setClientCashPercent] = useState<number>(50);
  const [targetMarginPercent, setTargetMarginPercent] = useState<number>(18);
  const [laborCost, setLaborCost] = useState<number>(2800);
  const [contractTotal, setContractTotal] = useState<number>(38500);
  const [downPayment, setDownPayment] = useState<number>(19250);
  const [installmentsCount, setInstallmentsCount] = useState<number>(3);
  const [copies, setCopies] = useState<number>(2);
  const [executionDays, setExecutionDays] = useState<number>(10);
  const [warrantyYears, setWarrantyYears] = useState<number>(5);
  const [paymentNotes, setPaymentNotes] = useState<string>(
    'دفعة كاش 50% عند التوقيع، والباقي 50% بموجب 3 شيكات بنكية شهرية متتالية'
  );
  const [customTerms, setCustomTerms] = useState<string>(
    'شامل التمديدات والكوابل حتى لوحة القواطع الرئيسية وتفعيل تطبيق المراقبة الذكي عبر Wi-Fi.'
  );

  // Save-as-Template state
  const [templateName, setTemplateName] = useState('');
  const [templateDesc, setTemplateDesc] = useState('');
  const [templateFeedback, setTemplateFeedback] = useState<string | null>(null);
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);

  const getSupplierLabel = (supId: string, fallbackName: string) => {
    const dir = suppliersDirectory.find((s) => s.id === supId);
    if (!dir) return fallbackName;
    if (dir.companyName && dir.contactPerson) {
      return `${dir.companyName} (${dir.contactPerson})`;
    }
    return dir.companyName || dir.name || fallbackName;
  };

  const sym = CONTRACT_CURRENCY_META[currency].symbol;

  const inferItemVoltageClass = (eq: ContractEquipmentItem): BatteryVoltageClass | undefined => {
    if (eq.voltageClass === 'HV' || eq.voltageClass === 'LV') return eq.voltageClass;
    const text = `${eq.id} ${eq.name}`.toLowerCase();
    if (
      text.includes('-hv') ||
      text.includes(' hv') ||
      text.includes('جهد عالي') ||
      text.includes('bos-g') ||
      text.includes('gb-l') ||
      text.includes('dyness') ||
      text.includes('hp3')
    ) {
      return 'HV';
    }
    if (
      text.includes('-lv') ||
      text.includes(' lv') ||
      text.includes('جهد منخفض') ||
      text.includes('se-f16') ||
      text.includes('rw-m6') ||
      text.includes('lp1') ||
      text.includes('lp3') ||
      text.includes('48v') ||
      text.includes('51.2v')
    ) {
      return 'LV';
    }
    return undefined;
  };

  const recalculateAppendix2AndPricing = (params: {
    items: ContractSelectedItem[];
    cashPct?: number;
    marginPct?: number;
    customSurface?: MountingSurface;
    customDist?: number;
    preservePrice?: boolean;
    customTaxMode?: 'inclusive' | 'exclusive';
    customChecksCount?: number;
    customContractType?: ContractType;
    customVoltageClass?: BatteryVoltageClass;
  }) => {
    const activeSurface = params.customSurface ?? mountingSurface;
    const activeDist = params.customDist ?? cableDistanceMeters;
    const activeCashPct = params.cashPct ?? clientCashPercent;
    const activeMargin = params.marginPct ?? targetMarginPercent;
    const activeTax = params.customTaxMode ?? taxMode;
    const activeChecks = params.customChecksCount ?? installmentsCount;
    const activeType = params.customContractType ?? contractType;
    const activeVoltage = params.customVoltageClass ?? voltageClass;

    // 1. Match suppliers according to client cash vs checks percentage
    const { matchedItems } = matchSuppliersByPayment({
      selectedItems: params.items,
      catalog,
      clientCashPercent: activeCashPct,
    });

    const counts = extractPanelAndSystemCounts(matchedItems, catalog);

    // 2. Calculate detailed steel & accessories (Appendix 2) for installation contracts
    const showApp2 = activeType === 'turnkey' && activeSurface !== 'supply_only';
    const nextAppendix2 = showApp2
      ? calculateSteelAndAccessories({
          panelCount: counts.panelCount,
          inverterKw: counts.inverterKw,
          windKw: counts.windKw,
          batteryCount: counts.batteryCount,
          voltageClass: activeVoltage,
          mountingSurface: activeSurface,
          cableDistanceMeters: activeDist,
          currency,
          ilsPerUsd: settings.ilsPerUsd,
          ilsPerJod: settings.ilsPerJod,
        })
      : [];

    // 3. Estimate installation labor cost (0 for supply/maintenance)
    const nextLabor = estimateLaborCost({
      panelCount: counts.panelCount,
      inverterKw: counts.inverterKw,
      batteryCount: counts.batteryCount,
      windKw: counts.windKw,
      mountingSurface: activeSurface,
      contractType: activeType,
      currency,
      ilsPerUsd: settings.ilsPerUsd,
      ilsPerJod: settings.ilsPerJod,
    });

    setSelectedItems(matchedItems);
    setAppendix2Items(nextAppendix2);
    setIncludeAppendix2(showApp2);
    setLaborCost(nextLabor);
    setHasBuiltDraft(true);

    if (!params.preservePrice) {
      const hasBundleMount = matchedItems.some((i) => i.eqId === 'eq-mount-struct');
      const pricing = calculateContractPricingSummary({
        selectedItems: matchedItems,
        catalog,
        appendix2Items: nextAppendix2,
        includeAppendix2Cost: showApp2 && !hasBundleMount,
        laborCost: nextLabor,
        targetMarginPercent: activeMargin,
        taxMode: activeTax,
        clientCashPercent: activeCashPct,
        installmentsCount: activeChecks,
      });

      const finalTotal = pricing.suggestedContractTotal > 0 ? pricing.suggestedContractTotal : 15000;
      const cashAmt = Math.round((finalTotal * activeCashPct) / 100);
      const checksAmt = Math.max(0, finalTotal - cashAmt);
      setContractTotal(finalTotal);
      setDownPayment(cashAmt);
      setPaymentNotes(
        buildPaymentNotesFromSplit({
          cashPercent: activeCashPct,
          cashAmount: cashAmt,
          checksAmount: checksAmt,
          installmentsCount: activeChecks,
          currencySymbol: sym,
        })
      );
    }
  };

  // Auto-build system equipment from answers in Cards 1-3 (with HV/LV & closest kW intelligence)
  const autoGenerateSystem = (preservePrice = false, overrideVoltage?: BatteryVoltageClass) => {
    const built: ContractSelectedItem[] = [];
    const activeVolt = overrideVoltage ?? voltageClass;

    // 1. Inverter(s) matching voltageClass + closest power to targetKw
    const inverterCandidates = catalog.filter(
      (c) => c.powerType === 'inverter_kw' || c.category.includes('عواكس')
    );
    const rankedInverters = [...inverterCandidates].sort((a, b) => {
      const vA = inferItemVoltageClass(a);
      const vB = inferItemVoltageClass(b);
      const scoreA =
        (vA === activeVolt ? 100 : vA === undefined ? 20 : 0) +
        (Number(a.power) >= targetKw * 0.85 ? 40 : 0) -
        Math.abs((Number(a.power) || 12) - targetKw);
      const scoreB =
        (vB === activeVolt ? 100 : vB === undefined ? 20 : 0) +
        (Number(b.power) >= targetKw * 0.85 ? 40 : 0) -
        Math.abs((Number(b.power) || 12) - targetKw);
      return scoreB - scoreA;
    });
    const inverterEq = rankedInverters[0];
    if (inverterEq) {
      const invPower = Math.max(1, Number(inverterEq.power) || 12);
      const invQty = Math.max(1, Math.ceil((targetKw * 0.9) / invPower));
      built.push({
        eqId: inverterEq.id,
        qty: invQty,
        supplierId: inverterEq.suppliers[0]?.supplierId || '',
      });
    }

    // 2. Solar Panels (prefer 620W standard if available, otherwise first solar panel)
    const solarPanels = catalog.filter(
      (c) => c.powerType === 'solar_w' || c.category.includes('ألواح')
    );
    const panelEq =
      solarPanels.find((c) => Number(c.power) === 620) || solarPanels[0];
    if (panelEq) {
      const panelW = Math.max(100, Number(panelEq.power) || 620);
      const panelQty = Math.max(4, Math.ceil((targetKw * 1000) / panelW));
      built.push({
        eqId: panelEq.id,
        qty: panelQty,
        supplierId: panelEq.suppliers[0]?.supplierId || '',
      });
    }

    // 3. Batteries (matching HV or LV class)
    if (batteryOption !== 'none') {
      const targetKwhNeeded = batteryOption === '16kwh' ? 16 : batteryOption === '32kwh' ? 32 : 48;
      const batCandidates = catalog.filter((c) => c.category.includes('بطار'));
      const rankedBats = [...batCandidates].sort((a, b) => {
        const vA = inferItemVoltageClass(a);
        const vB = inferItemVoltageClass(b);
        const matchA = vA === activeVolt ? 100 : 0;
        const matchB = vB === activeVolt ? 100 : 0;
        if (matchA !== matchB) return matchB - matchA;
        const capA = Number(a.power) || 15.36;
        const capB = Number(b.power) || 15.36;
        return Math.abs(capA - 15.5) - Math.abs(capB - 15.5);
      });
      const batEq = rankedBats[0];
      if (batEq) {
        const unitKwh = Math.max(5, Number(batEq.power) || 15.36);
        const batQty = Math.max(1, Math.round(targetKwhNeeded / unitKwh));
        built.push({
          eqId: batEq.id,
          qty: batQty,
          supplierId: batEq.suppliers[0]?.supplierId || '',
        });
      }
    }

    // 4. Wind Turbine + Controller
    if (includeWind) {
      const windEq = catalog.find((c) => c.powerType === 'wind_kw');
      if (windEq) {
        built.push({
          eqId: windEq.id,
          qty: 1,
          supplierId: windEq.suppliers[0]?.supplierId || '',
        });
      }
      const windCtrl = catalog.find(
        (c) => c.id === 'eq-wind-controller' || (c.category.includes('الرياح') && c.powerType === 'none')
      );
      if (windCtrl) {
        built.push({
          eqId: windCtrl.id,
          qty: 1,
          supplierId: windCtrl.suppliers[0]?.supplierId || '',
        });
      }
    }

    // 5. Protection breakers matching HV vs LV
    if (includeProtectionAndMounting) {
      const protItems = catalog.filter((c) => {
        if (!c.category.includes('قواطع')) return false;
        const v = inferItemVoltageClass(c);
        return v === undefined || v === activeVolt;
      });
      protItems.forEach((pItem) => {
        built.push({
          eqId: pItem.id,
          qty: 1,
          supplierId: pItem.suppliers[0]?.supplierId || '',
        });
      });
    }

    recalculateAppendix2AndPricing({
      items: built,
      preservePrice,
      customVoltageClass: activeVolt,
    });
  };

  // Apply a saved template to the wizard
  const handleApplyTemplate = (tpl: ContractWizardTemplate) => {
    const nextCashPct = tpl.clientCashPercent ?? tpl.downPaymentPercent ?? 50;
    const nextMargin = tpl.targetMarginPercent ?? 18;
    const nextDist = tpl.cableDistanceMeters ?? 20;
    const nextVolt: BatteryVoltageClass =
      tpl.voltageClass || (tpl.targetKw >= 15 ? 'HV' : 'LV');

    setContractType(tpl.contractType);
    if (tpl.freeMaintMonths === 12 || tpl.freeMaintMonths === 6) {
      setFreeMaintMonths(tpl.freeMaintMonths);
    } else if (tpl.contractType === 'turnkey') {
      setFreeMaintMonths(6);
    }
    if (tpl.maintenanceReason) {
      setMaintenanceReason(tpl.maintenanceReason);
    }
    setSiteType(tpl.siteType);
    setTargetKw(tpl.targetKw);
    setPhaseType(tpl.phaseType);
    setVoltageClass(nextVolt);
    setBatteryOption(tpl.batteryOption);
    setIncludeWind(tpl.includeWind);
    setIncludeProtectionAndMounting(tpl.includeProtectionAndMounting);
    setMountingSurface(tpl.mountingSurface);
    setPriorityNeed(tpl.priorityNeed);
    setCurrency(tpl.currency);
    setTaxMode(tpl.taxMode);
    setClientCashPercent(nextCashPct);
    setTargetMarginPercent(nextMargin);
    setCableDistanceMeters(nextDist);
    setInstallmentsCount(tpl.installmentsCount);
    setExecutionDays(tpl.executionDays);
    setWarrantyYears(tpl.warrantyYears);
    setPaymentNotes(tpl.paymentNotes);
    setCustomTerms(tpl.customTerms);
    setActiveTemplateId(tpl.id);

    if (tpl.selectedItems && tpl.selectedItems.length > 0) {
      const validItems = tpl.selectedItems.filter((it) => catalog.some((c) => c.id === it.eqId));
      if (validItems.length > 0) {
        recalculateAppendix2AndPricing({
          items: validItems,
          cashPct: nextCashPct,
          marginPct: nextMargin,
          customSurface: tpl.mountingSurface,
          customDist: nextDist,
          customTaxMode: tpl.taxMode,
          customChecksCount: tpl.installmentsCount,
          customContractType: tpl.contractType,
          customVoltageClass: nextVolt,
        });
      } else {
        autoGenerateSystem(false, nextVolt);
      }
    } else {
      setTimeout(() => autoGenerateSystem(false, nextVolt), 0);
    }

    setTemplateFeedback(`تم تطبيق القالب "${tpl.name}" بنجاح (${nextVolt === 'HV' ? 'جهد عالي HV' : 'جهد منخفض LV'}) — أدخل بيانات الزبون أو راجع الخطوات.`);
    setTimeout(() => setTemplateFeedback(null), 4500);
  };

  const handleSaveCurrentAsTemplate = () => {
    const cleanName = templateName.trim();
    if (!cleanName) {
      setTemplateFeedback('يرجى كتابة اسم للقالب قبل الحفظ.');
      setTimeout(() => setTemplateFeedback(null), 3500);
      return;
    }

    const downPct =
      contractTotal > 0 ? Math.min(100, Math.max(0, Math.round((downPayment / contractTotal) * 100))) : clientCashPercent;

    const newTemplate: ContractWizardTemplate = {
      id: `tpl-${Date.now()}`,
      name: cleanName,
      description:
        templateDesc.trim() ||
        `${SITE_LABELS[siteType]} • ${targetKw}kW (${phaseType === '3p' ? '3 فاز' : '1 فاز'} • ${
          voltageClass === 'HV' ? 'جهد عالي HV' : 'جهد منخفض LV'
        }) • ${batteryOption === 'none' ? 'بدون بطاريات' : `بطاريات ${batteryOption}`}`,
      createdAt: new Date().toISOString(),
      isBuiltIn: false,
      contractType,
      freeMaintMonths: contractType === 'turnkey' ? (freeMaintMonths === 12 ? 12 : 6) : undefined,
      maintenanceReason: contractType === 'maintenance' ? maintenanceReason : undefined,
      siteType,
      targetKw,
      phaseType,
      voltageClass,
      batteryOption,
      includeWind,
      includeProtectionAndMounting,
      mountingSurface,
      priorityNeed,
      currency,
      taxMode,
      downPaymentPercent: downPct,
      clientCashPercent,
      targetMarginPercent,
      cableDistanceMeters,
      installmentsCount,
      executionDays,
      warrantyYears,
      paymentNotes,
      customTerms,
      selectedItems,
    };

    onSaveTemplate(newTemplate);
    setActiveTemplateId(newTemplate.id);
    setTemplateName('');
    setTemplateDesc('');
    setTemplateFeedback(`تم حفظ القالب "${cleanName}" للاستخدام المستقبلي بنجاح!`);
    setTimeout(() => setTemplateFeedback(null), 4500);
  };

  const systemCounts = useMemo(
    () => extractPanelAndSystemCounts(selectedItems, catalog),
    [selectedItems, catalog]
  );

  const hasBundleMount = useMemo(
    () => selectedItems.some((i) => i.eqId === 'eq-mount-struct'),
    [selectedItems]
  );

  const pricingSummary = useMemo(
    () =>
      calculateContractPricingSummary({
        selectedItems,
        catalog,
        appendix2Items,
        includeAppendix2Cost: includeAppendix2 && !hasBundleMount,
        laborCost,
        targetMarginPercent,
        taxMode,
        clientCashPercent,
        installmentsCount,
        currentContractTotal: contractTotal,
      }),
    [
      selectedItems,
      catalog,
      appendix2Items,
      includeAppendix2,
      hasBundleMount,
      laborCost,
      targetMarginPercent,
      taxMode,
      clientCashPercent,
      installmentsCount,
      contractTotal,
    ]
  );

  const productionEstimate = useMemo(
    () => estimateSolarProduction(systemCounts.solarKwp, currency, settings.ilsPerUsd, settings.ilsPerJod),
    [systemCounts.solarKwp, currency, settings.ilsPerUsd, settings.ilsPerJod]
  );

  const nearbyCompatibleEquipment = useMemo(() => {
    const invs = catalog
      .filter((c) => c.powerType === 'inverter_kw' || c.category.includes('عواكس'))
      .sort((a, b) => {
        const vA = inferItemVoltageClass(a);
        const vB = inferItemVoltageClass(b);
        const matchA = vA === voltageClass ? 0 : 1;
        const matchB = vB === voltageClass ? 0 : 1;
        if (matchA !== matchB) return matchA - matchB;
        return Math.abs((Number(a.power) || 0) - targetKw) - Math.abs((Number(b.power) || 0) - targetKw);
      });
    const bats = catalog
      .filter((c) => c.category.includes('بطار'))
      .sort((a, b) => {
        const vA = inferItemVoltageClass(a);
        const vB = inferItemVoltageClass(b);
        const matchA = vA === voltageClass ? 0 : 1;
        const matchB = vB === voltageClass ? 0 : 1;
        if (matchA !== matchB) return matchA - matchB;
        return (Number(a.power) || 0) - (Number(b.power) || 0);
      });
    const prots = catalog.filter((c) => c.category.includes('قواطع'));
    return { invs, bats, prots };
  }, [catalog, voltageClass, targetKw]);

  const handleSwapOrAddCatalogItem = (
    eq: ContractEquipmentItem,
    mode: 'replace_category' | 'add'
  ) => {
    let nextItems: ContractSelectedItem[];
    const supId = eq.suppliers[0]?.supplierId || '';
    const defaultQty =
      eq.powerType === 'inverter_kw'
        ? Math.max(1, Math.ceil((targetKw * 0.9) / Math.max(1, Number(eq.power) || 12)))
        : eq.category.includes('بطار') && batteryOption !== 'none'
          ? Math.max(
              1,
              Math.round(
                (batteryOption === '16kwh' ? 16 : batteryOption === '32kwh' ? 32 : 48) /
                  Math.max(5, Number(eq.power) || 15.36)
              )
            )
          : 1;

    if (mode === 'replace_category') {
      const isInv = eq.powerType === 'inverter_kw' || eq.category.includes('عواكس');
      const isBat = eq.category.includes('بطار');
      const filtered = selectedItems.filter((it) => {
        const existing = catalog.find((c) => c.id === it.eqId);
        if (!existing) return true;
        if (isInv) return !(existing.powerType === 'inverter_kw' || existing.category.includes('عواكس'));
        if (isBat) return !existing.category.includes('بطار');
        return existing.id !== eq.id;
      });
      nextItems = [...filtered, { eqId: eq.id, qty: defaultQty, supplierId: supId }];
    } else {
      const exists = selectedItems.some((i) => i.eqId === eq.id);
      nextItems = exists
        ? selectedItems.map((i) => (i.eqId === eq.id ? { ...i, qty: i.qty + 1 } : i))
        : [...selectedItems, { eqId: eq.id, qty: defaultQty, supplierId: supId }];
    }
    const itemV = inferItemVoltageClass(eq);
    if (itemV) setVoltageClass(itemV);
    recalculateAppendix2AndPricing({
      items: nextItems,
      customVoltageClass: itemV || voltageClass,
    });
  };

  const handleApplyPaymentSplitAndRematch = (nextCashPct: number, nextChecks = installmentsCount) => {
    const safePct = Math.min(100, Math.max(0, nextCashPct));
    const safeChecks = safePct === 100 ? 0 : Math.max(1, nextChecks || 3);
    setClientCashPercent(safePct);
    if (safePct === 100) setInstallmentsCount(0);
    else if (installmentsCount === 0) setInstallmentsCount(safeChecks);

    if (selectedItems.length > 0) {
      const { matchedItems } = matchSuppliersByPayment({
        selectedItems,
        catalog,
        clientCashPercent: safePct,
        estimatedRevenue: contractTotal,
      });
      setSelectedItems(matchedItems);

      const nextPricing = calculateContractPricingSummary({
        selectedItems: matchedItems,
        catalog,
        appendix2Items,
        includeAppendix2Cost: includeAppendix2 && !hasBundleMount,
        laborCost,
        targetMarginPercent,
        taxMode,
        clientCashPercent: safePct,
        installmentsCount: safeChecks,
      });

      const nextTotal = nextPricing.suggestedContractTotal > 0 ? nextPricing.suggestedContractTotal : contractTotal;
      const cashAmt = Math.round((nextTotal * safePct) / 100);
      const checksAmt = Math.max(0, nextTotal - cashAmt);
      setContractTotal(nextTotal);
      setDownPayment(cashAmt);
      setPaymentNotes(
        buildPaymentNotesFromSplit({
          cashPercent: safePct,
          cashAmount: cashAmt,
          checksAmount: checksAmt,
          installmentsCount: safeChecks,
          currencySymbol: sym,
        })
      );
    }
  };

  const handleNextStep = () => {
    if (step === 3 && !hasBuiltDraft) {
      autoGenerateSystem(false);
    }
    setStep((prev) => Math.min(5, prev + 1));
  };

  const handleSelectClient = (id: string) => {
    const found = clients.find((c) => c.id === id);
    if (!found) return;
    setClientName(found.name);
    setClientPhone(found.phone);
    setClientAddress(found.address);
  };

  const handleFinishAndBuild = (e: React.FormEvent) => {
    e.preventDefault();
    const finalItems = selectedItems.length > 0 ? selectedItems : [];
    const needsSummary =
      contractType === 'supply'
        ? `${SITE_LABELS[siteType]} • توريد معدات فقط (${phaseType === '3p' ? '3 فاز' : '1 فاز'} • ${
            voltageClass === 'HV' ? 'جهد عالي HV' : 'جهد منخفض LV'
          })`
        : `${SITE_LABELS[siteType]} • الهدف: ${PRIORITY_NEED_LABELS[priorityNeed]} • التثبيت: ${MOUNTING_SURFACE_LABELS[mountingSurface]} (${phaseType === '3p' ? '3 فاز' : '1 فاز'} • ${
            voltageClass === 'HV' ? 'جهد عالي HV' : 'جهد منخفض LV'
          })`;

    const effectiveFreeMonths =
      contractType === 'turnkey' ? (freeMaintMonths === 12 ? 12 : 6) : 0;
    const paidMaintStart =
      contractType === 'turnkey' ? contractDate : contractDate;
    const paidMaintEnd =
      contractType === 'turnkey'
        ? addMonthsIso(contractDate, effectiveFreeMonths)
        : addMonthsIso(contractDate, 12);
    const paidMaintRenew = addDaysIso(paidMaintEnd, -30);

    const builtState: ContractState = {
      contractType,
      currency,
      copies,
      contractNumber: contractNumber.trim() || suggestedContractNumber,
      contractDate,
      signingLocation: 'الخليل - فلسطين',
      clientName: clientName.trim() || 'عميل جديد',
      clientId: clientId.trim() || '—',
      clientPhone: clientPhone.trim() || '0590000000',
      clientAddress: clientAddress.trim() || 'الخليل - فلسطين',
      visitsPerYear,
      installationDate: contractDate,
      freeMaintMonths: effectiveFreeMonths,
      isCompanionMaintenance: false,
      maintenanceReason: contractType === 'maintenance' ? maintenanceReason : undefined,
      linkedInstallContract:
        contractType === 'maintenance' && maintenanceReason === 'renewal'
          ? linkedInstallContract.trim()
          : '',
      annualMaintFee: 1800,
      maintStart: paidMaintStart,
      maintEnd: paidMaintEnd,
      maintRenew: paidMaintRenew,
      expiryDate: contractType === 'maintenance' ? paidMaintEnd : undefined,
      mountingSurface: contractType === 'supply' ? 'supply_only' : mountingSurface,
      voltageClass,
      cableDistanceMeters,
      clientCashPercent,
      targetMarginPercent,
      laborCost: contractType === 'turnkey' ? laborCost : 0,
      includeAppendix2: contractType === 'turnkey' && includeAppendix2 && appendix2Items.length > 0,
      appendix2Items: contractType === 'turnkey' ? appendix2Items : [],
      contractTotal: Number(contractTotal) || 0,
      taxMode,
      downPayment: Number(downPayment) || 0,
      installmentsCount: Math.max(0, Number(installmentsCount) || 0),
      paymentNotes: `${paymentNotes}`,
      executionDays: contractType === 'supply' ? undefined : Math.max(1, Number(executionDays) || 10),
      warrantySummary:
        contractType === 'supply'
          ? 'كفالات مصنعية أصلية حسب ملحق (1) عند التركيب وفق الأصول الفنية ومعايير التأريض.'
          : contractType === 'turnkey'
          ? `ضمان تركيب وتشغيل (${warrantyYears}) سنوات + صيانة وقائية رسمية مدمجة لمدة (${
              effectiveFreeMonths === 12 ? 'سنة كاملة / 12 شهراً' : '6 أشهر'
            }) من التشغيل، إضافة للكفالات المصنعية بملحق (1).`
          : maintenanceReason === 'renewal'
          ? `عقد صيانة دورية لتجديد الخدمة بعد انتهاء المدة الأساسية (${visitsPerYear} زيارات سنوية).`
          : `عقد صيانة دورية لعميل خارجي لم يُنفّذ له التوريد والتركيب سابقاً (${visitsPerYear} زيارات سنوية).`,
      customTerms: customTerms.trim(),
      clientNeedsSummary: needsSummary,
      selectedItems: finalItems,
    };
    onCompleteBuildContract(builtState);
  };

  const stepsMeta = [
    { num: 1, title: 'العميل ونوع العقد والدفع' },
    { num: 2, title: 'الموقع والتثبيت والمسافة' },
    { num: 3, title: 'البطاريات والرياح' },
    { num: 4, title: 'المعدات + ملحق الحديد (2)' },
    { num: 5, title: 'التسعير من الموردين والقالب' },
  ];

  return (
    <div className="bg-slate-900/95 rounded-2xl border border-amber-500/30 p-5 sm:p-6 shadow-2xl space-y-6">
      {/* Wizard Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30 mb-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            معالج العقود التفاعلي (Contract Wizard & Templates)
          </span>
          <h3 className="text-lg sm:text-xl font-black text-white">
            أجب عن الأسئلة لتوليد العقد تلقائياً — مع إمكانية حفظ الإعدادات كقوالب جاهزة
          </h3>
        </div>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 text-xs font-bold self-start sm:self-auto"
          >
            العودة لمحرر العقد
          </button>
        )}
      </div>

      {/* Saved Templates Quick Loader Bar */}
      <div className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-400">
            <LayoutTemplate className="w-4 h-4" />
            <span>قوالب العقود المحفوظة (انقر على أي قالب لتعبئة الأسئلة والنظام فوراً):</span>
          </div>
          <span className="text-[11px] text-slate-400">{templates.length} قوالب متوفرة</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {templates.map((tpl) => {
            const isSelected = activeTemplateId === tpl.id;
            return (
              <div
                key={tpl.id}
                className={`rounded-xl border p-3 transition flex items-start justify-between gap-2 ${
                  isSelected
                    ? 'bg-amber-500/15 border-amber-500 shadow'
                    : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleApplyTemplate(tpl)}
                  className="text-right flex-1 space-y-1"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-black text-white">{tpl.name}</span>
                    {tpl.isBuiltIn ? (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">قياسي</span>
                    ) : (
                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400">محفوظ</span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug line-clamp-2">{tpl.description}</p>
                </button>
                {!tpl.isBuiltIn && (
                  <button
                    type="button"
                    onClick={() => onDeleteTemplate(tpl.id)}
                    className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/15 shrink-0"
                    title="حذف القالب"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {templateFeedback && (
          <div className="bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold px-3 py-2 rounded-xl flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{templateFeedback}</span>
          </div>
        )}
      </div>

      {/* Step Indicator */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {stepsMeta.map((s) => {
          const isCurrent = step === s.num;
          const isDone = step > s.num;
          return (
            <button
              key={s.num}
              type="button"
              onClick={() => {
                if (s.num === 4 && !hasBuiltDraft) autoGenerateSystem(false);
                setStep(s.num);
              }}
              className={`p-2.5 rounded-xl border text-right transition flex items-center gap-2 ${
                isCurrent
                  ? 'bg-amber-500 text-slate-950 border-amber-400 font-black shadow-lg'
                  : isDone
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 font-bold'
                  : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:border-slate-700'
              }`}
            >
              <span
                className={`w-6 h-6 rounded-full text-xs flex items-center justify-center shrink-0 font-mono ${
                  isCurrent
                    ? 'bg-slate-950 text-amber-400'
                    : isDone
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {isDone ? '✓' : s.num}
              </span>
              <span className="text-[11px] leading-tight">{s.title}</span>
            </button>
          );
        })}
      </div>

      <form onSubmit={handleFinishAndBuild} className="space-y-6">
        {/* STEP 1: Client & Contract Type */}
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h4 className="text-sm font-bold text-amber-400 mb-3">1. ما نوع العقد المطلوب لهذا الزبون؟</h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {[
                  {
                    id: 'turnkey' as ContractType,
                    title: 'عقد موحد: توريد وتركيب وصيانة',
                    desc: 'عقد موحد للتوريد والتركيب والتشغيل يتضمن الصيانة الوقائية الرسمية بشكل مدمج لمدة (6 أشهر أو سنة) حسب اختيار العميل، دون الحاجة لعقد صيانة منفصل.',
                  },
                  {
                    id: 'supply' as ContractType,
                    title: 'عقد شراء وتوريد فقط (بدون تركيب)',
                    desc: 'بيع وتوريد معدات بدون تركيب أو أجور عمالة، مع حفظ الملكية وفق القانون الفلسطيني (9 مواد).',
                  },
                  {
                    id: 'maintenance' as ContractType,
                    title: 'عقد صيانة منفصل (تجديد / عميل خارجي)',
                    desc: 'مخصص حصراً لتجديد عقد الصيانة بعد انتهاء المدة الأساسية أو لعملاء لم يُنفَّذ لهم التوريد والتركيب لدينا سابقاً.',
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setContractType(opt.id);
                      if (opt.id === 'supply') {
                        setMountingSurface('supply_only');
                      } else if (mountingSurface === 'supply_only') {
                        setMountingSurface('concrete_roof');
                      }
                      if (opt.id === 'turnkey' && freeMaintMonths !== 6 && freeMaintMonths !== 12) {
                        setFreeMaintMonths(6);
                      }
                    }}
                    className={`p-4 rounded-2xl border-2 text-right transition space-y-1.5 ${
                      contractType === opt.id
                        ? 'bg-amber-500/15 border-amber-500 text-white shadow-lg'
                        : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-black">{opt.title}</span>
                      {contractType === opt.id && <CheckCircle2 className="w-5 h-5 text-amber-400 shrink-0" />}
                    </div>
                    <p className="text-xs text-slate-400 leading-relaxed">{opt.desc}</p>
                  </button>
                ))}
              </div>

              {contractType === 'turnkey' && (
                <div className="mt-3 bg-emerald-500/10 border border-emerald-500/35 rounded-2xl p-4 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-emerald-300">
                      مدة الصيانة الرسمية المدمجة داخل العقد الموحد (دون عقد صيانة منفصل):
                    </span>
                    <span className="text-[11px] text-slate-300">يتم اختيار المدة حسب اتفاق العميل</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setFreeMaintMonths(6)}
                      className={`p-3 rounded-xl border-2 text-right font-bold transition ${
                        freeMaintMonths !== 12
                          ? 'bg-emerald-500/20 border-emerald-400 text-white'
                          : 'bg-slate-900/90 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div>صيانة رسمية مدمجة لمدة 6 أشهر</div>
                      <div className="text-[10px] text-slate-400 font-normal mt-0.5">
                        تبدأ من تاريخ التشغيل والاستلام الفعلي للمشروع
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFreeMaintMonths(12)}
                      className={`p-3 rounded-xl border-2 text-right font-bold transition ${
                        freeMaintMonths === 12
                          ? 'bg-emerald-500/20 border-emerald-400 text-white'
                          : 'bg-slate-900/90 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div>صيانة رسمية مدمجة لمدة سنة كاملة (12 شهراً)</div>
                      <div className="text-[10px] text-slate-400 font-normal mt-0.5">
                        تغطية وقائية سنوية رسمية مدمجة في نفس عقد التوريد والتركيب
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {contractType === 'maintenance' && (
                <div className="mt-3 bg-amber-500/10 border border-amber-500/35 rounded-2xl p-4 space-y-2.5 text-xs">
                  <div className="font-bold text-amber-300">
                    سبب إصدار عقد الصيانة المنفصل (مقيد بالحالتين المعتمدتين فقط):
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setMaintenanceReason('renewal')}
                      className={`p-3 rounded-xl border-2 text-right font-bold transition ${
                        maintenanceReason === 'renewal'
                          ? 'bg-amber-500/20 border-amber-400 text-white'
                          : 'bg-slate-900/90 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div>1. تجديد عقد الصيانة بعد انتهاء المدة الأساسية</div>
                      <div className="text-[10px] text-slate-400 font-normal mt-0.5">
                        بعد انتهاء مدة الـ 6 أشهر أو السنة المدمجة في عقد التوريد والتركيب
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMaintenanceReason('external')}
                      className={`p-3 rounded-xl border-2 text-right font-bold transition ${
                        maintenanceReason === 'external'
                          ? 'bg-amber-500/20 border-amber-400 text-white'
                          : 'bg-slate-900/90 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div>2. عميل خارجي (لم يُنفَّذ له التوريد والتركيب سابقاً)</div>
                      <div className="text-[10px] text-slate-400 font-normal mt-0.5">
                        جهات أو عملاء منفذة أنظمتهم لدى أطراف أخرى
                      </div>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-amber-400" />
                  بيانات العميل ورقم العقد
                </h4>
                {clients.length > 0 && (
                  <select
                    defaultValue=""
                    onChange={(e) => handleSelectClient(e.target.value)}
                    className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-amber-300 font-semibold"
                  >
                    <option value="" disabled>
                      اختيار عميل مسجل مسبقاً...
                    </option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.phone})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">اسم الزبون / الشركة *</label>
                  <input
                    type="text"
                    required
                    value={clientName}
                    onChange={(e) => setClientName(e.target.value)}
                    placeholder="أدخل اسم الزبون..."
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">رقم الهاتف</label>
                  <input
                    type="text"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(e.target.value)}
                    placeholder="059xxxxxxx"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">رقم الهوية / التسجيل</label>
                  <input
                    type="text"
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    placeholder="904xxxxxx"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">عنوان الموقع</label>
                  <input
                    type="text"
                    value={clientAddress}
                    onChange={(e) => setClientAddress(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">رقم العقد</label>
                  <input
                    type="text"
                    value={contractNumber}
                    onChange={(e) => setContractNumber(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">تاريخ العقد</label>
                  <input
                    type="date"
                    value={contractDate}
                    onChange={(e) => setContractDate(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>
            </div>

            {/* Payment Split Question Right in Step 1 */}
            <div className="bg-emerald-500/5 border border-emerald-500/30 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-bold text-emerald-400 flex items-center gap-2">
                    <Coins className="w-4 h-4" />
                    كيف سيدفع الزبون؟ (يحدد اختيار موردي الكاش أو الشيكات تلقائياً)
                  </h4>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    إذا دفع الزبون كاش نختار له بضاعة من مورد الكاش الأقل سعراً، وإذا دفع شيكات نختار له من مورد الشيكات لتفادي عجز السيولة.
                  </p>
                </div>
                <div className="text-xs font-black font-mono px-3 py-1 rounded-xl bg-slate-900 border border-slate-700 text-amber-300">
                  كاش {clientCashPercent}% • شيكات {100 - clientCashPercent}%
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-bold">
                {[
                  { pct: 100, label: '100% كاش (نقداً)', sub: 'موردون كاش بأقل تكلفة' },
                  { pct: 50, label: '50% كاش + 50% شيكات', sub: 'مواءمة ذكية للسيولة' },
                  { pct: 30, label: '30% كاش + 70% شيكات', sub: 'أغلب المعدات من مورد شيكات' },
                  { pct: 0, label: '100% شيكات / آجل', sub: 'موردون يقبلون الشيكات' },
                ].map((opt) => (
                  <button
                    key={opt.pct}
                    type="button"
                    onClick={() => {
                      setClientCashPercent(opt.pct);
                      if (opt.pct === 100) setInstallmentsCount(0);
                      else if (installmentsCount === 0) setInstallmentsCount(3);
                    }}
                    className={`p-2.5 rounded-xl border text-right transition ${
                      clientCashPercent === opt.pct
                        ? 'bg-emerald-500/20 border-emerald-400 text-white'
                        : 'bg-slate-900/90 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div>{opt.label}</div>
                    <div className="text-[10px] text-slate-400 font-normal mt-0.5">{opt.sub}</div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center text-xs pt-1">
                <div>
                  <label className="flex justify-between text-slate-300 font-semibold mb-1">
                    <span>تحديد نسبة الكاش بدقة (%):</span>
                    <span className="font-mono text-emerald-300">{clientCashPercent}% كاش / {100 - clientCashPercent}% شيكات</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={clientCashPercent}
                    onChange={(e) => {
                      const pct = Number(e.target.value);
                      setClientCashPercent(pct);
                      if (pct === 100) setInstallmentsCount(0);
                      else if (installmentsCount === 0) setInstallmentsCount(3);
                    }}
                    className="w-full accent-emerald-400"
                  />
                </div>
                {clientCashPercent < 100 && (
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">عدد الشيكات / الأقساط المتبقية:</label>
                    <input
                      type="number"
                      min={1}
                      max={36}
                      value={installmentsCount || 3}
                      onChange={(e) => setInstallmentsCount(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white font-mono"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: Site, Client Needs & Power Requirement */}
        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h4 className="text-sm font-bold text-amber-400 mb-3">2. ما طبيعة موقع التركيب؟</h4>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { id: 'residential' as SiteCategory, label: 'منزل / فيلا سكنية', icon: Home },
                  { id: 'commercial' as SiteCategory, label: 'محل / شركة تجارية', icon: Building2 },
                  { id: 'industrial' as SiteCategory, label: 'مصنع / مشغل صناعي', icon: Factory },
                  { id: 'agricultural' as SiteCategory, label: 'مزرعة / بئر مياه', icon: Sprout },
                ].map((opt) => {
                  const Icon = opt.icon;
                  const active = siteType === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSiteType(opt.id)}
                      className={`p-4 rounded-2xl border-2 text-center space-y-2 transition ${
                        active
                          ? 'bg-amber-500/15 border-amber-500 text-white shadow-lg'
                          : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <Icon className={`w-7 h-7 mx-auto ${active ? 'text-amber-400' : 'text-slate-400'}`} />
                      <div className="text-xs font-bold">{opt.label}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <h4 className="text-sm font-bold text-amber-400 mb-2.5 flex items-center gap-2">
                  <Target className="w-4 h-4" />
                  3. ما الاحتياج الرئيسي للعميل من المنظومة؟
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(Object.keys(PRIORITY_NEED_LABELS) as PriorityNeed[]).map((needKey) => (
                    <button
                      key={needKey}
                      type="button"
                      onClick={() => {
                        setPriorityNeed(needKey);
                        if (needKey === 'off_grid' && batteryOption === 'none') {
                          setBatteryOption('32kwh');
                        }
                      }}
                      className={`p-3 rounded-xl border-2 text-right text-xs font-bold transition ${
                        priorityNeed === needKey
                          ? 'bg-amber-500/15 border-amber-500 text-white'
                          : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {PRIORITY_NEED_LABELS[needKey]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-sm font-bold text-amber-400 mb-2.5 flex items-center gap-2">
                  <Layers className="w-4 h-4" />
                  4. ما طبيعة السطح أو موقع تثبيت الألواح؟
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(Object.keys(MOUNTING_SURFACE_LABELS) as MountingSurface[]).map((surfKey) => (
                    <button
                      key={surfKey}
                      type="button"
                      onClick={() => setMountingSurface(surfKey)}
                      className={`p-3 rounded-xl border-2 text-right text-xs font-bold transition ${
                        mountingSurface === surfKey
                          ? 'bg-amber-500/15 border-amber-500 text-white'
                          : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      {MOUNTING_SURFACE_LABELS[surfKey]}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <h4 className="text-sm font-bold text-amber-400 mb-3">5. ما القدرة المطلوبة للنظام (kW)؟</h4>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
                {[
                  { kw: 6, title: 'نظام 6 kW', sub: 'استهلاك منزلي خفيف (~25 kWh/يوم)' },
                  { kw: 12, title: 'نظام 12 kW', sub: 'منزل كبير / فيلا (~45 kWh/يوم)' },
                  { kw: 24, title: 'نظام 24 kW', sub: 'تجاري / ورشة (~90 kWh/يوم)' },
                  { kw: 36, title: 'نظام 36+ kW', sub: 'صناعي / مزرعة كبيرة (~140 kWh/يوم)' },
                ].map((preset) => (
                  <button
                    key={preset.kw}
                    type="button"
                    onClick={() => setTargetKw(preset.kw)}
                    className={`p-3.5 rounded-2xl border-2 text-right transition ${
                      targetKw === preset.kw
                        ? 'bg-amber-500/15 border-amber-500 text-white'
                        : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-sm font-black text-amber-400">{preset.title}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">{preset.sub}</div>
                  </button>
                ))}
              </div>

              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-3">
                  <Zap className="w-4 h-4 text-amber-400" />
                  <span className="text-slate-300 font-semibold">قدرة مخصصة (kW):</span>
                  <input
                    type="number"
                    step="any"
                    value={targetKw}
                    onChange={(e) => setTargetKw(Number(e.target.value))}
                    className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono text-center"
                  />
                </div>

                {contractType !== 'supply' && mountingSurface !== 'supply_only' && (
                  <div className="flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-sky-400" />
                    <span className="text-slate-300 font-semibold">مسافة الكوابل التقريبية (متر):</span>
                    <input
                      type="number"
                      min={5}
                      max={200}
                      value={cableDistanceMeters}
                      onChange={(e) => setCableDistanceMeters(Math.max(5, Number(e.target.value) || 20))}
                      className="w-20 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-sky-300 font-mono text-center"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-slate-400 font-semibold">نوع الكهرباء والجهد:</span>
                  <button
                    type="button"
                    onClick={() => setPhaseType('1p')}
                    className={`px-3 py-1.5 rounded-lg font-bold transition ${
                      phaseType === '1p' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    1 فاز
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhaseType('3p')}
                    className={`px-3 py-1.5 rounded-lg font-bold transition ${
                      phaseType === '3p' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    3 فاز
                  </button>
                  <button
                    type="button"
                    onClick={() => setVoltageClass('LV')}
                    className={`px-3 py-1.5 rounded-lg font-bold transition ${
                      voltageClass === 'LV'
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    جهد منخفض LV
                  </button>
                  <button
                    type="button"
                    onClick={() => setVoltageClass('HV')}
                    className={`px-3 py-1.5 rounded-lg font-bold transition ${
                      voltageClass === 'HV'
                        ? 'bg-sky-400 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    جهد عالي HV
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: Batteries (HV vs LV), Wind & Protection */}
        {step === 3 && (
          <div className="space-y-5">
            <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-sky-400 flex items-center gap-2">
                  <Zap className="w-4 h-4" />
                  فئة جهد البطاريات والانفرتر المعتمدة في الشغل (جهد عالي HV / جهد منخفض LV)
                </h4>
                <span className="text-[11px] text-slate-400">
                  يحدد نوع الانفرتر والبطاريات وقواطع الـ BMS والكوابل في ملحق (2)
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setVoltageClass('LV')}
                  className={`p-3.5 rounded-xl border-2 text-right transition ${
                    voltageClass === 'LV'
                      ? 'bg-emerald-500/15 border-emerald-500 text-white'
                      : 'bg-slate-900/90 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="text-sm font-black text-emerald-400">جهد منخفض Low Voltage (48V / 51.2V)</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    مناسب للأنظمة المنزلية والتجارية المتوسطة (Deye 6kW–12kW LV + SE-F16 / RW-M6.1B)
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setVoltageClass('HV')}
                  className={`p-3.5 rounded-xl border-2 text-right transition ${
                    voltageClass === 'HV'
                      ? 'bg-sky-500/15 border-sky-400 text-white'
                      : 'bg-slate-900/90 border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="text-sm font-black text-sky-400">جهد عالي High Voltage (150V – 800V)</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    تيارات أقل وكفاءة أعلى للفلل والمزارع والمصانع (Deye 12–50kW HV + BOS-G / GB-L / Dyness / Pylontech HV)
                  </div>
                </button>
              </div>
            </div>

            <div>
              <h4 className="text-sm font-bold text-amber-400 mb-3 flex items-center gap-2">
                <BatteryCharging className="w-4 h-4" />
                6. هل يحتاج الزبون إلى بطاريات لتخزين الطاقة ليلاً؟
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { id: 'none' as BatteryOption, title: 'بدون بطاريات', desc: 'ربط شبكة نهاري فقط (On-Grid)' },
                  {
                    id: '16kwh' as BatteryOption,
                    title: voltageClass === 'HV' ? 'برج HV ~15–16 kWh' : 'بطارية LV 16 kWh',
                    desc: voltageClass === 'HV' ? 'Deye BOS-G / GB-L / Dyness HV وحدة واحدة' : 'بطارية Deye SE-F16 واحدة',
                  },
                  {
                    id: '32kwh' as BatteryOption,
                    title: voltageClass === 'HV' ? 'تخزين HV ~30–32 kWh' : 'بطاريتين LV 32 kWh',
                    desc: voltageClass === 'HV' ? 'برجين HV متوازيين للمنازل والشركات' : 'تخزين قياسي للمنازل والشركات',
                  },
                  {
                    id: '48kwh' as BatteryOption,
                    title: voltageClass === 'HV' ? 'تخزين HV ~45–48 kWh' : '3 بطاريات LV 48 kWh',
                    desc: 'تخزين عالي واستقلالية طويلة',
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setBatteryOption(opt.id)}
                    className={`p-4 rounded-2xl border-2 text-right transition ${
                      batteryOption === opt.id
                        ? 'bg-amber-500/15 border-amber-500 text-white'
                        : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-sm font-black">{opt.title}</div>
                    <div className="text-[11px] text-slate-400 mt-1">{opt.desc}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <h4 className="text-sm font-bold text-amber-400 flex items-center gap-2">
                  <Wind className="w-4 h-4" />
                  7. هل يضاف توربين طاقة رياح هجين للمشروع؟
                </h4>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIncludeWind(false)}
                    className={`p-3.5 rounded-xl border-2 text-right transition ${
                      !includeWind
                        ? 'bg-amber-500/15 border-amber-500 text-white'
                        : 'bg-slate-950/70 border-slate-800 text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold">طاقة شمسية فقط</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">بدون توربين رياح</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setIncludeWind(true)}
                    className={`p-3.5 rounded-xl border-2 text-right transition ${
                      includeWind
                        ? 'bg-amber-500/15 border-amber-500 text-white'
                        : 'bg-slate-950/70 border-slate-800 text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold">نعم، نظام هجين (شمس + رياح)</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">إضافة توربين 3 kW + منظم شحن</div>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <h4 className="text-sm font-bold text-amber-400 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4" />
                  8. هل يشمل العرض منظومة الحماية والهياكل؟
                </h4>
                <button
                  type="button"
                  onClick={() => setIncludeProtectionAndMounting((prev) => !prev)}
                  className={`w-full p-4 rounded-xl border-2 text-right transition flex items-center justify-between ${
                    includeProtectionAndMounting
                      ? 'bg-emerald-500/15 border-emerald-500 text-white'
                      : 'bg-slate-950/70 border-slate-800 text-slate-300'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold">
                      {includeProtectionAndMounting
                        ? 'نعم — شامل قواطع DC/AC، مانع الصواعق، ATS، والهياكل المجلفنة'
                        : 'لا — استثناء القواطع والهياكل من العقد'}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">انقر للتبديل</div>
                  </div>
                  <CheckCircle2
                    className={`w-5 h-5 shrink-0 ${
                      includeProtectionAndMounting ? 'text-emerald-400' : 'text-slate-600'
                    }`}
                  />
                </button>
              </div>
            </div>

            {contractType === 'maintenance' && (
              <div className="bg-slate-950/70 border border-amber-500/30 rounded-xl p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-amber-300">
                    إعدادات عقد الصيانة المنفصل ({maintenanceReason === 'renewal' ? 'تجديد بعد المدة الأساسية' : 'عميل خارجي'}):
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setMaintenanceReason('renewal')}
                      className={`px-3 py-1 rounded-lg font-bold transition ${
                        maintenanceReason === 'renewal' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      تجديد بعد انتهاء المدة الأساسية
                    </button>
                    <button
                      type="button"
                      onClick={() => setMaintenanceReason('external')}
                      className={`px-3 py-1 rounded-lg font-bold transition ${
                        maintenanceReason === 'external' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      عميل بدون تركيب سابق
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-400 mb-1">عدد الزيارات التفقدية السنوية:</label>
                    <input
                      type="number"
                      min={1}
                      value={visitsPerYear}
                      onChange={(e) => setVisitsPerYear(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white text-center font-mono"
                    />
                  </div>
                  {maintenanceReason === 'renewal' && (
                    <div>
                      <label className="block text-slate-400 mb-1">رقم عقد التوريد والتركيب الأصلي المرجعي:</label>
                      <input
                        type="text"
                        value={linkedInstallContract}
                        onChange={(e) => setLinkedInstallContract(e.target.value)}
                        placeholder="مثال: RW-2026-0101"
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-mono"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 4: Auto-Built System, Payment-Matched Suppliers & Appendix 2 Steel Calculator */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-bold text-amber-400">
                  النظام المقترح ({selectedItems.length} بنود) — مطابقة تلقائية لموردي ({clientCashPercent}% كاش / {100 - clientCashPercent}% شيكات)
                </h4>
                <p className="text-xs text-slate-400">
                  الألواح: {systemCounts.panelCount} لوح ({systemCounts.solarKwp.toFixed(2)} kWp) • عاكس {systemCounts.inverterKw.toFixed(1)} kW
                  {systemCounts.windKw > 0 ? ` • رياح ${systemCounts.windKw.toFixed(1)} kW` : ''} • مكان التثبيت: {MOUNTING_SURFACE_META[mountingSurface].shortLabel}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleApplyPaymentSplitAndRematch(clientCashPercent, installmentsCount)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 text-xs font-bold border border-emerald-500/40 flex items-center gap-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  مطابقة الموردين مع الدفع
                </button>
                <button
                  type="button"
                  onClick={() => autoGenerateSystem(false)}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-bold border border-amber-500/30"
                >
                  إعادة حساب النظام من الإجابات
                </button>
              </div>
            </div>

            <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
              {selectedItems.map((item, idx) => {
                const eq = catalog.find((c) => c.id === item.eqId);
                if (!eq) return null;
                const activeSup = eq.suppliers.find((s) => s.supplierId === item.supplierId) || eq.suppliers[0];
                return (
                  <div
                    key={`${item.eqId}-${idx}`}
                    className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 font-bold">
                          {eq.category}
                        </span>
                        <span className="font-bold text-white truncate">{eq.name}</span>
                      </div>
                      {activeSup && (
                        <div className="text-[11px] text-slate-400 mt-1">
                          سعر المورد: <strong className="text-white">{activeSup.cost} {sym}</strong> × {item.qty} ={' '}
                          <strong className="text-amber-300">{((Number(activeSup.cost) || 0) * item.qty).toLocaleString()} {sym}</strong> •{' '}
                          <span className={activeSup.term === 'cash' ? 'text-red-400 font-bold' : 'text-emerald-400 font-bold'}>
                            {activeSup.term === 'cash'
                              ? 'كاش فقط'
                              : activeSup.term === 'cheque'
                              ? `يقبل شيكات (${activeSup.days} يوم)`
                              : `آجل (${activeSup.days} يوم)`}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <label className="text-slate-400">الكمية:</label>
                      <input
                        type="number"
                        step="any"
                        value={item.qty}
                        onChange={(e) => {
                          const qty = Math.max(1, Number(e.target.value) || 1);
                          const updated = selectedItems.map((it) => (it.eqId === item.eqId ? { ...it, qty } : it));
                          recalculateAppendix2AndPricing({ items: updated });
                        }}
                        className="w-16 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white text-center font-mono"
                      />
                      <select
                        value={item.supplierId}
                        onChange={(e) => {
                          const supplierId = e.target.value;
                          setSelectedItems((prev) =>
                            prev.map((it) => (it.eqId === item.eqId ? { ...it, supplierId } : it))
                          );
                        }}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white text-[11px] max-w-[230px]"
                      >
                        {eq.suppliers.map((s) => (
                          <option key={s.supplierId} value={s.supplierId}>
                            {getSupplierLabel(s.supplierId, s.name)} — {s.cost} {sym} ({s.term === 'cash' ? 'كاش' : `شيك ${s.days}ي`})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          const updated = selectedItems.filter((it) => it.eqId !== item.eqId);
                          recalculateAppendix2AndPricing({ items: updated });
                        }}
                        className="p-1.5 rounded-lg bg-red-500/15 text-red-400 hover:bg-red-500/25"
                        title="حذف البند"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Nearby Compatible Hardware Browser (HV & LV + Near Capacities) */}
            <div className="bg-slate-950/80 border border-amber-500/25 rounded-2xl p-4 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-black text-amber-300 flex items-center gap-2">
                    <Zap className="w-4 h-4" />
                    المعدات القريبة والمتوافقة مع الجهد المختار ({voltageClass === 'HV' ? 'جهد عالي HV' : 'جهد منخفض LV'})
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    كل الانفرترات القريبة من قدرة ({targetKw} kW) وجميع البطاريات والقواطع المتوافقة لتبديلها أو إضافتها بنقرة واحدة.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setVoltageClass('LV');
                      autoGenerateSystem(false, 'LV');
                    }}
                    className={`px-2.5 py-1 rounded-lg font-bold transition ${
                      voltageClass === 'LV' ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    تحويل إلى LV
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setVoltageClass('HV');
                      autoGenerateSystem(false, 'HV');
                    }}
                    className={`px-2.5 py-1 rounded-lg font-bold transition ${
                      voltageClass === 'HV' ? 'bg-sky-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    تحويل إلى HV
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {/* Nearby Inverters */}
                <div className="bg-slate-900/75 border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="text-[11px] font-black text-sky-300">انفرترات قريبة ومتوفرة (مرتبة حسب التوافق مع {targetKw} kW):</div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                    {nearbyCompatibleEquipment.invs.map((inv) => {
                      const vClass = inferItemVoltageClass(inv) || 'LV';
                      const isInDraft = selectedItems.some((s) => s.eqId === inv.id);
                      const minCost = inv.suppliers.reduce(
                        (m, s) => (m === 0 ? s.cost : Math.min(m, s.cost)),
                        0
                      );
                      return (
                        <div
                          key={inv.id}
                          className={`p-2 rounded-lg border flex items-center justify-between gap-2 ${
                            isInDraft
                              ? 'bg-amber-500/15 border-amber-500/50'
                              : 'bg-slate-950/70 border-slate-800'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`text-[9px] px-1.5 py-0.5 rounded font-black ${
                                  vClass === 'HV'
                                    ? 'bg-sky-500/20 text-sky-300'
                                    : 'bg-emerald-500/20 text-emerald-300'
                                }`}
                              >
                                {vClass}
                              </span>
                              <span className="font-bold text-white truncate">{inv.name}</span>
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              القدرة: {inv.power} kW • أقل تكلفة: {minCost.toLocaleString()} {sym}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSwapOrAddCatalogItem(inv, 'replace_category')}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-black shrink-0 ${
                              isInDraft
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-amber-300'
                            }`}
                          >
                            {isInDraft ? 'معتمد' : 'استبدال'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Nearby Batteries */}
                <div className="bg-slate-900/75 border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="text-[11px] font-black text-emerald-300">بطاريات HV و LV المتوافقة والقريبة:</div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                    {nearbyCompatibleEquipment.bats.map((bat) => {
                      const vClass = inferItemVoltageClass(bat) || 'LV';
                      const isInDraft = selectedItems.some((s) => s.eqId === bat.id);
                      const minCost = bat.suppliers.reduce(
                        (m, s) => (m === 0 ? s.cost : Math.min(m, s.cost)),
                        0
                      );
                      return (
                        <div
                          key={bat.id}
                          className={`p-2 rounded-lg border flex items-center justify-between gap-2 ${
                            isInDraft
                              ? 'bg-emerald-500/15 border-emerald-500/50'
                              : 'bg-slate-950/70 border-slate-800'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`text-[9px] px-1.5 py-0.5 rounded font-black ${
                                  vClass === 'HV'
                                    ? 'bg-sky-500/20 text-sky-300'
                                    : 'bg-emerald-500/20 text-emerald-300'
                                }`}
                              >
                                {vClass}
                              </span>
                              <span className="font-bold text-white truncate">{bat.name}</span>
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              السعة: {bat.power || '—'} kWh • أقل تكلفة: {minCost.toLocaleString()} {sym}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleSwapOrAddCatalogItem(bat, 'replace_category')}
                              className={`px-2 py-1 rounded-lg text-[10px] font-black ${
                                isInDraft
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-slate-800 hover:bg-emerald-500 hover:text-slate-950 text-emerald-300'
                              }`}
                            >
                              {isInDraft ? 'معتمد' : 'استبدال'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSwapOrAddCatalogItem(bat, 'add')}
                              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold"
                              title="إضافة وحدة إضافية"
                            >
                              +1
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Add extra item manually */}
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-800 text-xs">
              <select
                value={extraEqId}
                onChange={(e) => setExtraEqId(e.target.value)}
                className="flex-1 min-w-[220px] bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
              >
                {catalog.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.category} {c.voltageClass ? `[${c.voltageClass}]` : ''}: {c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const eq = catalog.find((c) => c.id === extraEqId);
                  if (!eq) return;
                  const exists = selectedItems.some((i) => i.eqId === eq.id);
                  const updated = exists
                    ? selectedItems.map((i) => (i.eqId === eq.id ? { ...i, qty: i.qty + 1 } : i))
                    : [...selectedItems, { eqId: eq.id, qty: 1, supplierId: eq.suppliers[0]?.supplierId || '' }];
                  recalculateAppendix2AndPricing({ items: updated });
                }}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                إضافة بند إضافي
              </button>
            </div>

            {/* Appendix 2: Estimated Steel & Accessories from Panel Count + Mounting Location */}
            {contractType === 'turnkey' && mountingSurface !== 'supply_only' && (
              <div className="bg-sky-500/5 border border-sky-500/30 rounded-2xl p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-black text-sky-300 flex items-center gap-1.5">
                      <Wrench className="w-4 h-4" />
                      ملحق رقم (2) التقديري: الحديد والهياكل والكوابل والإكسسوارات ({appendix2Items.length} بنود)
                    </h4>
                    <p className="text-[11px] text-slate-400">
                      محسوبة تلقائياً لعدد <strong>{systemCounts.panelCount} لوح</strong> • تثبيت: <strong>{MOUNTING_SURFACE_META[mountingSurface].shortLabel}</strong> • مسافة كوابل <strong>{cableDistanceMeters}م</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-black text-sky-300">
                      التكلفة: {pricingSummary.accessoriesTotalCost.toLocaleString()} {sym}
                    </span>
                    <button
                      type="button"
                      onClick={() => recalculateAppendix2AndPricing({ items: selectedItems })}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-500/30 font-bold"
                    >
                      إعادة الحساب
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-[210px] overflow-y-auto pr-1">
                  {appendix2Items.map((acc) => (
                    <div
                      key={acc.id}
                      className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] text-sky-400 font-bold">{acc.category}</div>
                        <div className="font-semibold text-white text-[11px] leading-snug">{acc.name}</div>
                        <div className="text-[10px] text-slate-400">الوحدة: {acc.unit}</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          min={0}
                          value={acc.qty}
                          onChange={(e) => {
                            const qty = Math.max(0, Number(e.target.value) || 0);
                            setAppendix2Items((prev) =>
                              prev.map((x) => (x.id === acc.id ? { ...x, qty } : x))
                            );
                          }}
                          className="w-12 bg-slate-900 border border-slate-700 rounded-lg px-1 py-1 text-white text-center font-mono text-[11px]"
                          title="الكمية"
                        />
                        <span className="text-slate-500">×</span>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={acc.unitCost}
                          onChange={(e) => {
                            const unitCost = Math.max(0, Number(e.target.value) || 0);
                            setAppendix2Items((prev) =>
                              prev.map((x) => (x.id === acc.id ? { ...x, unitCost } : x))
                            );
                          }}
                          className="w-14 bg-slate-900 border border-slate-700 rounded-lg px-1 py-1 text-emerald-300 text-center font-mono text-[11px]"
                          title="سعر الوحدة"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 5: Terms, Pricing & Save-as-Template */}
        {step === 5 && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Pricing & Legal Terms */}
              <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-4 space-y-3 text-xs">
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-amber-400" />
                  السعر والشروط التعاقدية والتنفيذ
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">العملة المعتمدة</label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value as ContractCurrencyCode)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    >
                      <option value="ILS">شيكل إسرائيلي (₪)</option>
                      <option value="USD">دولار أمريكي ($)</option>
                      <option value="JOD">دينار أردني (د.أ)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">حالة الضريبة</label>
                    <select
                      value={taxMode}
                      onChange={(e) => setTaxMode(e.target.value as 'inclusive' | 'exclusive')}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    >
                      <option value="inclusive">شامل ضريبة القيمة المضافة</option>
                      <option value="exclusive">غير شامل (يضاف 16%)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">المبلغ الإجمالي للعقد ({sym})</label>
                    <input
                      type="number"
                      required
                      value={contractTotal}
                      onChange={(e) => setContractTotal(Number(e.target.value) || 0)}
                      className="w-full bg-slate-900 border border-amber-500/40 rounded-xl px-3 py-2 text-amber-400 font-black font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">الدفعة الأولى ({sym})</label>
                    <input
                      type="number"
                      value={downPayment}
                      onChange={(e) => setDownPayment(Number(e.target.value) || 0)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                    />
                  </div>
                  <div>
                      <label className="block text-slate-300 font-semibold mb-1">عدد الأقساط المتبقية</label>
                    <input
                      type="number"
                      step="any"
                      value={installmentsCount}
                      onChange={(e) => setInstallmentsCount(Number(e.target.value))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">عدد نسخ الطباعة</label>
                    <select
                      value={copies}
                      onChange={(e) => setCopies(Number(e.target.value))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    >
                      <option value={2}>نسختين أصليتين (للشركة والعميل)</option>
                      <option value={1}>نسخة واحدة</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1 flex items-center gap-1">
                      <CalendarClock className="w-3.5 h-3.5 text-amber-400" />
                      مدة التنفيذ والتسليم (أيام)
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={executionDays}
                      onChange={(e) => setExecutionDays(Number(e.target.value))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">ضمان التركيب والتشغيل (سنوات)</label>
                    <input
                      type="number"
                      step="any"
                      value={warrantyYears}
                      onChange={(e) => setWarrantyYears(Number(e.target.value))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                    />
                  </div>
                  {settings.showPriceWarnings && (contractTotal < pricingSummary.totalProjectCost || contractTotal <= 0) && (
                    <div className="col-span-2 p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 flex items-center gap-1.5 text-[11px] font-bold">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>
                        تنبيه تسعير: قيمة العقد الإجمالية ({contractTotal.toLocaleString()} {sym}) أقل من إجمالي التكلفة ({pricingSummary.totalProjectCost.toLocaleString()} {sym})!
                      </span>
                    </div>
                  )}
                  <div className="col-span-2">
                    <label className="block text-slate-300 font-semibold mb-1">ملاحظات آلية السداد</label>
                    <input
                      type="text"
                      value={paymentNotes}
                      onChange={(e) => setPaymentNotes(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>
                  <div className="col-span-2 space-y-1.5">
                    <label className="block text-slate-300 font-semibold">شروط وبنود خاصة تضاف لوثيقة العقد</label>
                    <textarea
                      rows={2}
                      value={customTerms}
                      onChange={(e) => setCustomTerms(e.target.value)}
                      placeholder="أضف أي شروط أو التزامات إضافية..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_TERM_CHIPS.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() =>
                            setCustomTerms((prev) => (prev.includes(chip) ? prev : prev ? `${prev}\n• ${chip}` : `• ${chip}`))
                          }
                          className="text-[10px] px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700"
                        >
                          + {chip}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Financial Supplier-Based Pricing + Liquidity Guard + Solar Production */}
              <div className="space-y-4">
                <div className="bg-amber-500/10 border border-amber-500/35 rounded-2xl p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-bold text-amber-400 flex items-center gap-2">
                      <Lock className="w-4 h-4" />
                      التسعير من الموردين والسيولة (سري للإدارة)
                    </h4>
                    <button
                      type="button"
                      onClick={() => handleApplyPaymentSplitAndRematch(clientCashPercent, installmentsCount)}
                      className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-black text-[11px] hover:bg-amber-400"
                    >
                      تطبيق السعر المقترح ({pricingSummary.suggestedContractTotal.toLocaleString()} {sym})
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="block text-[10px] text-slate-300 mb-1">نسبة الكاش من الزبون (%)</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={clientCashPercent}
                        onChange={(e) => handleApplyPaymentSplitAndRematch(Number(e.target.value) || 0)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-emerald-300 font-mono text-center"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-300 mb-1">هامش الربح المستهدف (%)</label>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={targetMarginPercent}
                        onChange={(e) => setTargetMarginPercent(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-amber-300 font-mono text-center"
                      />
                    </div>
                  </div>

                  {contractType === 'turnkey' && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-300">أجور التركيب والتشغيل والنقل المقدرة:</span>
                      <input
                        type="number"
                        min={0}
                        value={laborCost}
                        onChange={(e) => setLaborCost(Math.max(0, Number(e.target.value) || 0))}
                        className="w-28 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-center"
                      />
                    </div>
                  )}

                  <div className="flex justify-between py-1 border-b border-slate-800 text-slate-300">
                    <span>موردون كاش ({clientCashPercent}% دفع):</span>
                    <strong className="text-red-400 font-mono">{pricingSummary.equipmentCashCost.toLocaleString()} {sym}</strong>
                  </div>
                  <div className="flex justify-between py-1 border-b border-slate-800 text-slate-300">
                    <span>موردون شيكات / آجل:</span>
                    <strong className="text-sky-300 font-mono">{pricingSummary.equipmentChequeCost.toLocaleString()} {sym}</strong>
                  </div>
                  {pricingSummary.accessoriesTotalCost > 0 && (
                    <div className="flex justify-between py-1 border-b border-slate-800 text-slate-300">
                      <span>الحديد والإكسسوارات (ملحق 2):</span>
                      <strong className="text-sky-300 font-mono">{pricingSummary.accessoriesTotalCost.toLocaleString()} {sym}</strong>
                    </div>
                  )}
                  <div className="flex justify-between py-1 border-b border-slate-800 text-slate-300">
                    <span>إجمالي تكلفة المشروع الفعلية:</span>
                    <strong className="text-white font-mono">{pricingSummary.totalProjectCost.toLocaleString()} {sym}</strong>
                  </div>
                  <div className="flex justify-between pt-0.5 text-sm font-black text-emerald-400">
                    <span>صافي الربح المتوقع:</span>
                    <span className="font-mono">{pricingSummary.expectedMarginAmount.toLocaleString()} {sym}</span>
                  </div>

                  <div
                    className={`mt-1 p-2 rounded-xl border text-[11px] font-bold flex items-center justify-between ${
                      pricingSummary.liquidityGap >= 0
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                        : 'bg-red-500/15 border-red-500/40 text-red-300'
                    }`}
                  >
                    <span>
                      {pricingSummary.liquidityGap >= 0
                        ? 'فائض سيولة كاش (الكاش يغطي الموردين والحديد):'
                        : 'تنبيه عجز كاش (دفعة الكاش أقل من متطلبات الكاش):'}
                    </span>
                    <span className="font-mono">
                      {pricingSummary.liquidityGap >= 0 ? '+' : ''}
                      {pricingSummary.liquidityGap.toLocaleString()} {sym}
                    </span>
                  </div>
                </div>

                {systemCounts.solarKwp > 0 && (
                  <div className="bg-slate-950/75 border border-sky-500/30 rounded-2xl p-3.5 text-xs space-y-1.5">
                    <div className="font-bold text-sky-300 flex items-center gap-1.5">
                      <Sun className="w-4 h-4 text-amber-400" />
                      تقدير الإنتاج والتوفير الشهري للزبون ({systemCounts.solarKwp.toFixed(2)} kWp):
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center pt-1">
                      <div className="bg-slate-900 rounded-xl p-2 border border-slate-800">
                        <div className="text-[10px] text-slate-400">إنتاج يومي</div>
                        <div className="font-mono font-black text-white">{productionEstimate.dailyKwh} kWh</div>
                      </div>
                      <div className="bg-slate-900 rounded-xl p-2 border border-slate-800">
                        <div className="text-[10px] text-slate-400">إنتاج شهري</div>
                        <div className="font-mono font-black text-sky-300">{productionEstimate.monthlyKwh} kWh</div>
                      </div>
                      <div className="bg-slate-900 rounded-xl p-2 border border-slate-800">
                        <div className="text-[10px] text-slate-400">توفير شهري تقديري</div>
                        <div className="font-mono font-black text-emerald-400">{productionEstimate.monthlySavings.toLocaleString()} {sym}</div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Save as Template Card */}
                <div className="bg-slate-950/75 border border-emerald-500/30 rounded-2xl p-4 space-y-3 text-xs">
                  <h4 className="text-sm font-bold text-emerald-400 flex items-center gap-2">
                    <BookmarkPlus className="w-4 h-4" />
                    حفظ هذه الإجابات والشروط كقالب جاهز للمستقبل
                  </h4>
                  <p className="text-[11px] text-slate-400">
                    احفظ هذا التكوين (القدرة، المعدات، الشروط، ونسبة الدفع) لاستخدامه فوراً مع أي عميل جديد لاحقاً.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={templateName}
                      onChange={(e) => setTemplateName(e.target.value)}
                      placeholder="اسم القالب (مثلاً: باقة فيلا 12kW)"
                      className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                    <input
                      type="text"
                      value={templateDesc}
                      onChange={(e) => setTemplateDesc(e.target.value)}
                      placeholder="وصف مختصر (اختياري)..."
                      className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveCurrentAsTemplate}
                    className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-2 transition"
                  >
                    <BookmarkPlus className="w-4 h-4" />
                    حفظ كقالب للمستقبل
                  </button>
                </div>

                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-[11px] text-slate-300">
                  سيتم <strong className="text-amber-400">توليد وثيقة العقد وحفظها تلقائياً</strong> باسم{' '}
                  <strong className="text-white">{clientName || 'عميل جديد'}</strong> في سجل العقود مع تضمين كافة الشروط والمعدات المختارة.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Navigation Footer */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-800">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => setStep((prev) => Math.max(1, prev - 1))}
            className="px-4 py-2.5 rounded-xl bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40 text-xs font-bold flex items-center gap-1.5"
          >
            <ArrowRight className="w-4 h-4" />
            السابق
          </button>

          {step < 5 ? (
            <button
              type="button"
              onClick={handleNextStep}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1.5 shadow-lg"
            >
              التالي
              <ArrowLeft className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="submit"
              className="px-6 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black flex items-center gap-2 shadow-lg"
            >
              <CheckCircle2 className="w-4 h-4" />
              توليد العقد وحفظه تلقائياً
            </button>
          )}
        </div>
      </form>
    </div>
  );
};
