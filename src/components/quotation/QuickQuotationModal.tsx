import React, { useMemo, useState } from 'react';
import {
  Check,
  Cpu,
  FileDown,
  GitCompare,
  Layers,
  Plus,
  SlidersHorizontal,
  Star,
  Sun,
  Trash2,
  User,
  X,
  Zap,
} from 'lucide-react';
import {
  Client,
  Product,
  QuotationComparisonOffer,
  QuotationPricingBreakdown,
  QuotationSystemSpec,
  SavedQuotation,
  SolarSystemPackage,
} from '../../types';
import {
  BMS_SELL_PRICE_ILS,
  buildAutoProjectTitle,
  buildEquipmentItemsFromSpec,
  buildQuotationVersionSnapshot,
  CABINET_SELL_PRICE_ILS,
  computePricingFromBreakdown,
  computeSolarArrayKwp,
  DEFAULT_KWH_TARIFF_ILS,
  DEFAULT_QUOTATION_NOTES,
  estimateMonthlyKwhFromPanels,
  READY_CAPACITY_PRESETS,
  ReadyCapacityPreset,
} from '../../services/quotationWorkflow';
import { loadLocalEnergySettings } from '../../services/energySettingsService';
import { useAuth } from '../../contexts/AuthContext';
import { MATAHT_ALSHAMS_PRODUCTS, SHAMS_ALMADA_PRODUCTS } from '../../mockData';

export interface QuickQuotationSaveOptions {
  openInEditorAfterSave?: boolean;
  exportPdfAfterSave?: boolean;
}

interface QuickQuotationModalProps {
  open: boolean;
  clients: Client[];
  products: Product[];
  solarSystems: SolarSystemPackage[];
  nextQuotationNumber: string;
  actorName: string;
  formatMoney: (ils: number) => string;
  onClose: () => void;
  onSaveFastQuotation: (quote: SavedQuotation, options?: QuickQuotationSaveOptions) => void;
}

const isSolarSupplierProduct = (p: Product): boolean =>
  p.supplierId === 'sup-mataht-alshams' ||
  p.supplierId === 'sup-shams-almada' ||
  (p.supplierName || '').includes('تحت الشمس') ||
  (p.supplierName || '').includes('شمس المدى') ||
  p.id.startsWith('mts-') ||
  p.id.startsWith('shm-');

export const QuickQuotationModal: React.FC<QuickQuotationModalProps> = ({
  open,
  clients,
  products,
  solarSystems,
  nextQuotationNumber,
  actorName,
  formatMoney,
  onClose,
  onSaveFastQuotation,
}) => {
  const { profile } = useAuth();
  const canViewFinancials = profile?.role !== 'viewer' && profile?.role !== 'user';
  const [quoteMode, setQuoteMode] = useState<'single' | 'comparison'>('single');
  const [comparisonOffers, setComparisonOffers] = useState<QuotationComparisonOffer[]>([]);
  const [comparisonWarning, setComparisonWarning] = useState<string | null>(null);

  const [selectedClientId, setSelectedClientId] = useState('');
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientAddress, setClientAddress] = useState('الخليل');
  const [projectName, setProjectName] = useState('');
  const [notes, setNotes] = useState('');

  const [systemMode, setSystemMode] = useState<'ready' | 'custom'>('ready');
  const [readySystemId, setReadySystemId] = useState('');
  const [readySystemName, setReadySystemName] = useState('نظام 10kW');

  const [systemType, setSystemType] = useState<'On-Grid' | 'Hybrid' | 'Off-Grid'>('Hybrid');
  const [phaseType, setPhaseType] = useState<'1-Phase' | '3-Phase'>('1-Phase');

  const [panelBrand, setPanelBrand] = useState('Jinko');
  const [panelPower, setPanelPower] = useState(620);
  const [panelQty, setPanelQty] = useState(16);
  const [panelUnitPrice, setPanelUnitPrice] = useState(385);

  const [inverterBrand, setInverterBrand] = useState('Deye');
  const [inverterModel, setInverterModel] = useState('SUN-10KSG02LP1-EU-AM3 (10kW / 1 فاز)');
  const [inverterKw, setInverterKw] = useState(10);
  const [inverterUnitPrice, setInverterUnitPrice] = useState(6900);

  const [batteryType, setBatteryType] = useState<'High Voltage' | 'Low Voltage' | 'None'>('Low Voltage');
  const [batteryModel, setBatteryModel] = useState('LVTOPSUN LVTS-512314-G4 (16kWh)');
  const [batteryQty, setBatteryQty] = useState(0);
  const [batteryCapacityKwh, setBatteryCapacityKwh] = useState(5);
  const [batteryUnitPrice, setBatteryUnitPrice] = useState(2760);

  const [bmsQty, setBmsQty] = useState(0);
  const [cabinetQty, setCabinetQty] = useState(1);

  const [steelCost, setSteelCost] = useState(2500);
  const [breakersCost, setBreakersCost] = useState(1440);
  const [extraCosts, setExtraCosts] = useState(0);
  const [profit, setProfit] = useState(2800);
  const [kwhTariffIls, setKwhTariffIls] = useState<number>(
    () => loadLocalEnergySettings().defaultKwhPrice || DEFAULT_KWH_TARIFF_ILS
  );

  const matahtSourceProducts = useMemo(() => {
    const filtered = products.filter(isSolarSupplierProduct);
    return filtered.length > 0
      ? filtered
      : [...MATAHT_ALSHAMS_PRODUCTS, ...SHAMS_ALMADA_PRODUCTS];
  }, [products]);

  const panelProducts = useMemo(
    () => matahtSourceProducts.filter((p) => p.category === 'panels'),
    [matahtSourceProducts]
  );
  const inverterProducts = useMemo(
    () => matahtSourceProducts.filter((p) => p.category === 'inverters'),
    [matahtSourceProducts]
  );
  const batteryProducts = useMemo(
    () => matahtSourceProducts.filter((p) => p.category === 'batteries'),
    [matahtSourceProducts]
  );

  const materialsCost = useMemo(() => {
    const panelsTotal = Math.max(0, panelQty) * Math.max(0, panelUnitPrice);
    const invTotal = Math.max(0, inverterUnitPrice);
    const batTotal = batteryType === 'None' ? 0 : Math.max(0, batteryQty) * Math.max(0, batteryUnitPrice);
    const bmsTotal = Math.max(0, bmsQty) * BMS_SELL_PRICE_ILS;
    const cabTotal = Math.max(0, cabinetQty) * CABINET_SELL_PRICE_ILS;
    return Math.round(panelsTotal + invTotal + batTotal + bmsTotal + cabTotal);
  }, [panelQty, panelUnitPrice, inverterUnitPrice, batteryType, batteryQty, batteryUnitPrice, bmsQty, cabinetQty]);

  const pricing: QuotationPricingBreakdown = useMemo(
    () =>
      computePricingFromBreakdown({
        materials: materialsCost,
        steelAndInstallation: steelCost,
        breakersAndAccessories: breakersCost,
        extraCosts,
        profit,
        pricingMode: 'cost_plus',
      }),
    [materialsCost, steelCost, breakersCost, extraCosts, profit]
  );

  const totalCostBeforeProfit = materialsCost + Math.max(0, steelCost) + Math.max(0, breakersCost) + Math.max(0, extraCosts);
  const profitMarginPct = pricing.totalPrice > 0 ? Number(((profit / pricing.totalPrice) * 100).toFixed(1)) : 0;

  const currentTotalKwp = useMemo(
    () => computeSolarArrayKwp(panelQty, panelPower || 620, inverterKw),
    [panelQty, panelPower, inverterKw]
  );

  const currentTotalBatteryKwh = useMemo(() => {
    if (batteryType === 'None') return 0;
    const directBatteriesKwh =
      Math.max(0, Number(batteryQty) || 0) * Math.max(0, Number(batteryCapacityKwh) || 5);
    const cabinetKwh = Math.max(0, Number(cabinetQty) || 0) * 16;
    return Number((directBatteriesKwh + cabinetKwh).toFixed(1));
  }, [batteryType, batteryQty, batteryCapacityKwh, cabinetQty]);

  const autoProjectTitlePreview = useMemo(
    () =>
      buildAutoProjectTitle({
        isComparisonOffer: quoteMode === 'comparison',
        comparisonOffers,
        totalKwp: currentTotalKwp,
        totalBatteryKwh: currentTotalBatteryKwh,
        systemType,
        phaseType,
      }),
    [quoteMode, comparisonOffers, currentTotalKwp, currentTotalBatteryKwh, systemType, phaseType]
  );

  if (!open) return null;

  const buildOfferFromCurrentConfig = (indexNum: number): QuotationComparisonOffer => {
    const capKw = currentTotalKwp || Number(inverterKw) || 10;
    const batKwh = currentTotalBatteryKwh;
    const batLabel =
      batteryType === 'None' || batKwh <= 0
        ? 'بدون بطاريات'
        : [
            batteryQty > 0 ? `${batteryQty} بطارية` : '',
            cabinetQty > 0 ? `${cabinetQty} خزانة 16kWh` : '',
            bmsQty > 0 ? `${bmsQty} BMS` : '',
          ]
            .filter(Boolean)
            .join(' · ') || batteryModel;
    const monthlyKwh = estimateMonthlyKwhFromPanels(panelQty, panelPower || 620, capKw);
    const tariff = kwhTariffIls > 0 ? kwhTariffIls : DEFAULT_KWH_TARIFF_ILS;
    const monthlySavings = Math.round(monthlyKwh * tariff);
    const baseTitle =
      systemMode === 'ready' && readySystemName
        ? `${readySystemName}${batKwh > 0 ? ` · تخزين ${batKwh} kWh` : ''}`
        : `منظومة ${capKw}kWp${batKwh > 0 ? ` · تخزين ${batKwh} kWh` : ''}`;

    return {
      id: `cmp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      label: `الخيار ${indexNum}`,
      title: baseTitle,
      systemType,
      phaseType,
      capacityKw: capKw,
      panelCount: Math.max(0, Number(panelQty) || 0),
      panelPowerW: Math.max(100, Number(panelPower) || 620),
      panelBrand: panelBrand || 'Jinko',
      inverterLabel: `${inverterBrand} ${inverterModel}`.trim() || `${inverterKw || capKw}kW`,
      batterySummary: batLabel,
      batteryKwh: batKwh,
      bmsCount: Math.max(0, Number(bmsQty) || 0),
      cabinetCount: Math.max(0, Number(cabinetQty) || 0),
      warrantySummary: '12/25 سنة للألواح · 5 سنوات للانفيرتر والبطاريات',
      expectedMonthlyKwh: monthlyKwh,
      expectedMonthlySavingsIls: monthlySavings,
      finalPriceIls: Math.max(0, Math.round(pricing.totalPrice)),
      isRecommended: indexNum === 1,
    };
  };

  const handleAddCurrentToComparison = () => {
    setComparisonWarning(null);
    setComparisonOffers((prev) => [
      ...prev,
      buildOfferFromCurrentConfig(prev.length + 1),
    ]);
  };

  const handleQuickAddPresetToComparison = (preset: ReadyCapacityPreset) => {
    setComparisonWarning(null);
    const capKw = computeSolarArrayKwp(preset.panels, preset.panelW, preset.kw);
    const batKwh = preset.batteries * 5 + preset.cabinet * 16;
    const monthlyKwh = estimateMonthlyKwhFromPanels(preset.panels, preset.panelW, preset.kw);
    const tariff = kwhTariffIls > 0 ? kwhTariffIls : DEFAULT_KWH_TARIFF_ILS;
    setComparisonOffers((prev) => [
      ...prev,
      {
        id: `cmp-${Date.now()}-${preset.kw}-${prev.length}`,
        label: `الخيار ${prev.length + 1}`,
        title: `${preset.label}${batKwh > 0 ? ` · تخزين ${batKwh} kWh` : ''}`,
        systemType: 'Hybrid',
        phaseType: preset.phase,
        capacityKw: capKw,
        panelCount: preset.panels,
        panelPowerW: preset.panelW,
        panelBrand: 'Jinko',
        inverterLabel: `Deye ${preset.inverter}`,
        batterySummary: preset.batteryModel,
        batteryKwh: batKwh,
        bmsCount: preset.bms,
        cabinetCount: preset.cabinet,
        warrantySummary: '12/25 سنة للألواح · 5 سنوات للانفيرتر والبطاريات',
        expectedMonthlyKwh: monthlyKwh,
        expectedMonthlySavingsIls: Math.round(monthlyKwh * tariff),
        finalPriceIls: preset.total,
        isRecommended: prev.length === 0,
      },
    ]);
  };

  const handleUpdateComparisonOffer = (
    idx: number,
    patch: Partial<QuotationComparisonOffer>
  ) => {
    const tariff = kwhTariffIls > 0 ? kwhTariffIls : DEFAULT_KWH_TARIFF_ILS;
    setComparisonOffers((prev) =>
      prev.map((o, i) => {
        if (patch.isRecommended) {
          return i === idx ? { ...o, ...patch, isRecommended: true } : { ...o, isRecommended: false };
        }
        if (i !== idx) return o;
        const merged = { ...o, ...patch };
        merged.capacityKw = computeSolarArrayKwp(
          merged.panelCount,
          merged.panelPowerW,
          merged.capacityKw
        );
        const mKwh = estimateMonthlyKwhFromPanels(
          merged.panelCount,
          merged.panelPowerW,
          merged.capacityKw
        );
        merged.expectedMonthlyKwh = mKwh;
        merged.expectedMonthlySavingsIls = Math.round(mKwh * tariff);
        return merged;
      })
    );
  };

  const handleRemoveComparisonOffer = (idx: number) => {
    setComparisonOffers((prev) => prev.filter((_, i) => i !== idx));
  };

  const applyPreset = (preset: ReadyCapacityPreset) => {
    setSystemMode('ready');
    setReadySystemId('');
    setReadySystemName(preset.label);
    setSystemType('Hybrid');
    setPhaseType(preset.phase);
    setPanelBrand('Jinko');
    setPanelPower(preset.panelW);
    setPanelQty(preset.panels);
    setPanelUnitPrice(preset.panelPrice);
    setInverterBrand('Deye');
    setInverterModel(preset.inverter);
    setInverterKw(preset.kw);
    setInverterUnitPrice(preset.inverterPrice);
    setBatteryType(preset.batteryType);
    setBatteryModel(preset.batteryModel);
    setBatteryQty(preset.batteries);
    setBatteryCapacityKwh(5);
    setBatteryUnitPrice(preset.batteryPrice);
    setBmsQty(preset.bms);
    setCabinetQty(preset.cabinet);
    setSteelCost(preset.steel);
    setBreakersCost(preset.breakers);
    setExtraCosts(0);
    setProfit(preset.profit);
  };

  const applyCatalogSystem = (sys: SolarSystemPackage) => {
    const matchedPreset = READY_CAPACITY_PRESETS.find((p) => p.kw === sys.capacityKW);
    if (matchedPreset) {
      applyPreset(matchedPreset);
      setReadySystemId(sys.id);
      setReadySystemName(sys.name);
      return;
    }
    setSystemMode('ready');
    setReadySystemId(sys.id);
    setReadySystemName(sys.name);
    setInverterKw(sys.capacityKW);
    setInverterModel(`Deye ${sys.capacityKW}kW (ما تحت الشمس)`);
    setPhaseType(sys.capacityKW >= 20 ? '3-Phase' : '1-Phase');
    const estPanels = Math.max(2, Math.round((sys.capacityKW * 1000) / 620));
    setPanelQty(estPanels);
    setPanelPower(620);
    setPanelBrand('Jinko');
    setPanelUnitPrice(385);
    const total = Number(sys.price) || sys.capacityKW * 2400;
    const estSteel = Math.round(total * 0.11);
    const estBreakers = Math.round(total * 0.06);
    const estProfit = Math.round(total * 0.11);
    const estMat = Math.max(0, total - estSteel - estBreakers - estProfit);
    setSteelCost(estSteel);
    setBreakersCost(estBreakers);
    setProfit(estProfit);
    setBmsQty(sys.capacityKW >= 25 ? 1 : 0);
    setCabinetQty(0);
    const panelsMat = estPanels * 385;
    const remMat = Math.max(0, estMat - panelsMat - (sys.capacityKW >= 25 ? BMS_SELL_PRICE_ILS : 0));
    setInverterUnitPrice(Math.round(remMat * 0.4));
    setBatteryQty(2);
    setBatteryUnitPrice(Math.round((remMat * 0.6) / 2));
  };

  const handleSubmit = (options: QuickQuotationSaveOptions = {}) => {
    const isComparison = quoteMode === 'comparison';
    let effectiveOffers = comparisonOffers;
    if (isComparison && effectiveOffers.length === 0) {
      setComparisonWarning('أضف نظامين أو خيارين على الأقل إلى جدول المقارنة قبل الحفظ أو تصدير PDF.');
      return;
    }

    const spec: QuotationSystemSpec = {
      mode: systemMode,
      readySystemId: systemMode === 'ready' ? readySystemId || undefined : undefined,
      readySystemName: systemMode === 'ready' ? readySystemName : undefined,
      systemType,
      phaseType,
      panel: {
        brand: panelBrand,
        power: Number(panelPower) || 620,
        quantity: Math.max(0, Number(panelQty) || 0),
        unitPrice: Math.max(0, Number(panelUnitPrice) || 0),
      },
      inverter: {
        brand: inverterBrand,
        model: inverterModel,
        powerKw: Math.max(0, Number(inverterKw) || 0),
        quantity: 1,
        unitPrice: Math.max(0, Number(inverterUnitPrice) || 0),
      },
      battery: {
        type: batteryType,
        model: batteryModel,
        quantity: batteryType === 'None' ? 0 : Math.max(0, Number(batteryQty) || 0),
        capacityPerBattery: Math.max(0, Number(batteryCapacityKwh) || 5),
        unitPrice: Math.max(0, Number(batteryUnitPrice) || 0),
      },
      bms: { quantity: Math.max(0, Number(bmsQty) || 0), unitPrice: BMS_SELL_PRICE_ILS },
      storageCabinet: { quantity: Math.max(0, Number(cabinetQty) || 0), unitPrice: CABINET_SELL_PRICE_ILS },
    };

    const items = isComparison ? [] : buildEquipmentItemsFromSpec(spec);
    const primaryOffer = effectiveOffers.find((o) => o.isRecommended) || effectiveOffers[0];
    const effectivePricing: QuotationPricingBreakdown = isComparison
      ? {
          materials: Math.round((primaryOffer?.finalPriceIls || 0) * 0.8),
          steelAndInstallation: 0,
          breakersAndAccessories: 0,
          extraCosts: 0,
          profit: Math.round((primaryOffer?.finalPriceIls || 0) * 0.2),
          totalPrice: primaryOffer?.finalPriceIls || 0,
          pricingMode: 'cost_plus',
        }
      : pricing;

    const resolvedProjectName =
      projectName.trim() ||
      buildAutoProjectTitle({
        isComparisonOffer: isComparison,
        comparisonOffers: effectiveOffers,
        totalKwp: currentTotalKwp,
        totalBatteryKwh: currentTotalBatteryKwh,
        systemType,
        phaseType,
      });

    const nowIso = new Date().toISOString();
    const todayIso = nowIso.split('T')[0];

    const draftQuote: SavedQuotation = {
      id: `qt-${Date.now()}`,
      quotationNumber: nextQuotationNumber,
      date: todayIso,
      validityDays: 15,
      clientId: selectedClientId || undefined,
      clientName: clientName.trim() || 'عميل جديد',
      clientPhone: clientPhone.trim(),
      clientAddress: clientAddress.trim() || 'الخليل',
      projectName: resolvedProjectName,
      taxMode: 'inclusive',
      discount: 0,
      notes: notes.trim() || DEFAULT_QUOTATION_NOTES,
      items,
      status: 'draft',
      assignedEngineer: actorName,
      templateType: 'professional',
      kwhTariffIls: kwhTariffIls > 0 ? kwhTariffIls : DEFAULT_KWH_TARIFF_ILS,
      showItemPrices: false,
      preparedBy: actorName,
      reviewedBy: 'عزالدين بدارين',
      currentVersion: 1,
      systemSpec: isComparison ? undefined : spec,
      pricing: effectivePricing,
      isComparisonOffer: isComparison,
      comparisonOffers: isComparison ? effectiveOffers : undefined,
      createdBy: actorName,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const v1 = buildQuotationVersionSnapshot(
      draftQuote,
      1,
      actorName,
      isComparison
        ? `إنشاء عرض مقارنة (${effectiveOffers.length} أنظمة) — V1`
        : 'إنشاء عرض سعر سريع (V1)'
    );
    draftQuote.versions = [v1];
    draftQuote.activityLogs = [
      {
        id: `qlog-${Date.now()}`,
        action: isComparison ? 'إنشاء عرض مقارنة أنظمة' : 'إنشاء عرض سعر',
        details: isComparison
          ? `تم إنشاء عرض مقارنة ${draftQuote.quotationNumber} (${effectiveOffers.length} أنظمة) للعميل ${draftQuote.clientName}`
          : `تم إنشاء عرض السعر ${draftQuote.quotationNumber} (V1) بقيمة ${formatMoney(effectivePricing.totalPrice)}`,
        actor: actorName,
        newStatus: 'draft',
        version: 1,
        timestampIso: nowIso,
      },
    ];

    onSaveFastQuotation(draftQuote, options);
    setQuoteMode('single');
    setComparisonOffers([]);
    setComparisonWarning(null);
    setSelectedClientId('');
    setClientName('');
    setClientPhone('');
    setProjectName('');
    setNotes('');
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 rounded-2xl max-w-4xl w-full p-5 sm:p-6 space-y-5 shadow-2xl my-auto"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-lg font-black text-white flex items-center gap-2">
              <Zap className="w-5 h-5 text-amber-400" />
              <span>إنشاء عرض سعر سريع ({nextQuotationNumber})</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              اختر العميل والنظام وراجع التسعير لحفظ العرض خلال أقل من 30 ثانية (V1 مسودة)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1"
          >
            <X className="w-4 h-4" />
            <span>إغلاق</span>
          </button>
        </div>

        {/* Question: Single System or Multi-System Comparison */}
        <div className="bg-amber-500/10 border border-amber-500/35 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-black text-amber-300 flex items-center gap-1.5">
              <GitCompare className="w-4 h-4 shrink-0" />
              <span>هل يطلب العميل نظاماً واحداً أم مقارنة بين عدة أنظمة مع الأسعار النهائية؟</span>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5">
              اختر «مقارنة عدة أنظمة» لإعداد جدول مقارنة واضح للعميل بأسعاره النهائية وتصديره بملف PDF.
            </p>
          </div>
          <div className="inline-flex bg-slate-950 border border-slate-700 rounded-xl p-1 gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                setQuoteMode('single');
                setComparisonWarning(null);
              }}
              className={`px-3 py-1.5 rounded-lg font-bold transition ${
                quoteMode === 'single'
                  ? 'bg-slate-800 text-white border border-slate-600'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              نظام واحد
            </button>
            <button
              type="button"
              onClick={() => {
                setQuoteMode('comparison');
                setComparisonWarning(null);
              }}
              className={`px-3 py-1.5 rounded-lg font-black transition flex items-center gap-1 ${
                quoteMode === 'comparison'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-amber-300 hover:bg-amber-500/15'
              }`}
            >
              <GitCompare className="w-3.5 h-3.5" />
              <span>مقارنة أنظمة للعميل + PDF</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          {/* 1. Customer Details */}
          <div className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 font-bold text-slate-200 border-b border-slate-800 pb-2">
              <User className="w-4 h-4 text-amber-400" />
              <span>1. بيانات العميل والمشروع</span>
            </div>

            {clients.length > 0 && (
              <select
                value={selectedClientId}
                onChange={(e) => {
                  const cl = clients.find((c) => c.id === e.target.value);
                  setSelectedClientId(e.target.value);
                  if (cl) {
                    setClientName(cl.name);
                    setClientPhone(cl.phone);
                    setClientAddress(cl.address);
                  }
                }}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
              >
                <option value="">-- اختيار عميل مسجل أو إدخال جديد --</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} {c.phone ? `(${c.phone})` : ''}
                  </option>
                ))}
              </select>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-slate-400 mb-1">اسم العميل *</label>
                <input
                  type="text"
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="مثال: أحمد محمد"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">رقم الهاتف</label>
                <input
                  type="tel"
                  dir="ltr"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="059xxxxxxx"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">الموقع</label>
              <input
                type="text"
                value={clientAddress}
                onChange={(e) => setClientAddress(e.target.value)}
                placeholder="الخليل - دورا..."
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1">
                عنوان المشروع / النظام{' '}
                <span className="text-[10px] text-amber-400">(تلقائي حسب القدرة والتخزين إذا تُرك فارغاً)</span>
              </label>
              <input
                type="text"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                placeholder={autoProjectTitlePreview}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
              />
              {!projectName.trim() && (
                <div className="text-[10px] text-slate-400 mt-1 truncate">
                  التلقائي: <span className="text-slate-200">{autoProjectTitlePreview}</span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-slate-400 mb-1">ملاحظات العرض</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ملاحظات فنية أو متطلبات العميل..."
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
              />
            </div>
          </div>

          {/* 2. System Selection (Ready or Custom) */}
          <div className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2 font-bold text-slate-200">
                <Sun className="w-4 h-4 text-amber-400" />
                <span>2. اختيار النظام</span>
              </div>
              <div className="inline-flex bg-slate-900 border border-slate-700 rounded-lg p-0.5">
                <button
                  type="button"
                  onClick={() => setSystemMode('ready')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                    systemMode === 'ready' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  نظام جاهز
                </button>
                <button
                  type="button"
                  onClick={() => setSystemMode('custom')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition ${
                    systemMode === 'custom' ? 'bg-amber-500 text-slate-950' : 'text-slate-300'
                  }`}
                >
                  تصميم مخصص
                </button>
              </div>
            </div>

            {systemMode === 'ready' ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {READY_CAPACITY_PRESETS.map((preset) => {
                    const active = readySystemName === preset.label && !readySystemId;
                    return (
                      <button
                        key={preset.kw}
                        type="button"
                        onClick={() => applyPreset(preset)}
                        className={`p-2.5 rounded-xl border text-center transition ${
                          active
                            ? 'bg-amber-500/15 border-amber-500 text-amber-300 font-black'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="font-mono font-black text-sm">{preset.kw}kW</div>
                        <div className="text-[10px] text-emerald-400 font-mono font-bold mt-0.5">
                          {formatMoney(preset.total)}
                        </div>
                        <div className="text-[10px] text-slate-400">{preset.panels} لوح</div>
                      </button>
                    );
                  })}
                </div>

                {solarSystems.length > 0 && (
                  <div>
                    <label className="block text-slate-400 mb-1">أو اختر من الأنظمة الجاهزة بالنظام:</label>
                    <select
                      value={readySystemId}
                      onChange={(e) => {
                        const found = solarSystems.find((s) => s.id === e.target.value);
                        if (found) applyCatalogSystem(found);
                        else setReadySystemId('');
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    >
                      <option value="">-- اختر باقة من الأنظمة الجاهزة --</option>
                      {solarSystems
                        .filter((s) => s.isActive !== false)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name} ({s.capacityKW} kW — {formatMoney(s.price)})
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                <div className="bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-1.5 text-[11px] font-bold text-amber-300">
                  توريد المعدات من الموردين المعتمدين (ما تحت الشمس وشمس المدى للطاقة الشمسية)
                </div>

                <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 flex flex-wrap gap-3 text-[11px] text-slate-300">
                  <span>
                    <Layers className="w-3.5 h-3.5 inline text-amber-400 ml-1" />
                    {panelQty} لوح {panelBrand} ({panelPower}W)
                  </span>
                  <span>
                    <Cpu className="w-3.5 h-3.5 inline text-sky-400 ml-1" />
                    {inverterBrand} {inverterModel}
                  </span>
                  <span>
                    {batteryType === 'None'
                      ? 'بدون بطاريات'
                      : [
                          batteryQty > 0 ? `${batteryQty} بطارية` : '',
                          cabinetQty > 0 ? `${cabinetQty} خزانة 16kWh` : '',
                          bmsQty > 0 ? `${bmsQty} BMS HV` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ') || batteryModel}
                  </span>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-slate-400 mb-1">عدد الألواح</label>
                  <input
                    type="number"
                    min={0}
                    value={panelQty}
                    onChange={(e) => setPanelQty(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">نوع اللوح</label>
                  <input
                    type="text"
                    list="quick-panels-list"
                    value={panelBrand}
                    onChange={(e) => setPanelBrand(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-white"
                  />
                  <datalist id="quick-panels-list">
                    {panelProducts.map((p) => (
                      <option key={p.id} value={p.brand ? `${p.brand} ${p.model || ''}`.trim() : p.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">قدرة اللوح (W)</label>
                  <input
                    type="number"
                    min={100}
                    value={panelPower}
                    onChange={(e) => setPanelPower(Math.max(0, Number(e.target.value) || 620))}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">نوع الانفيرتر</label>
                  <input
                    type="text"
                    list="quick-inverters-list"
                    value={`${inverterBrand} ${inverterModel}`.trim()}
                    onChange={(e) => {
                      const val = e.target.value;
                      setInverterBrand('');
                      setInverterModel(val);
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-white"
                  />
                  <datalist id="quick-inverters-list">
                    {inverterProducts.map((p) => (
                      <option key={p.id} value={p.brand ? `${p.brand} ${p.model || p.name}` : p.name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">نوع البطاريات</label>
                  <select
                    value={batteryType}
                    onChange={(e) =>
                      setBatteryType(e.target.value as 'High Voltage' | 'Low Voltage' | 'None')
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-white"
                  >
                    <option value="High Voltage">High Voltage (HV)</option>
                    <option value="Low Voltage">Low Voltage (LV)</option>
                    <option value="None">بدون بطاريات</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">عدد البطاريات</label>
                  <input
                    type="number"
                    min={0}
                    disabled={batteryType === 'None'}
                    value={batteryType === 'None' ? 0 : batteryQty}
                    onChange={(e) => setBatteryQty(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-white font-mono disabled:opacity-40"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">BMS (الكمية)</label>
                  <input
                    type="number"
                    min={0}
                    value={bmsQty}
                    onChange={(e) => setBmsQty(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Storage Cabinet</label>
                  <input
                    type="number"
                    min={0}
                    value={cabinetQty}
                    onChange={(e) => setCabinetQty(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">نوع الشبكة</label>
                  <select
                    value={phaseType}
                    onChange={(e) => setPhaseType(e.target.value as '1-Phase' | '3-Phase')}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-white"
                  >
                    <option value="3-Phase">3-Phase</option>
                    <option value="1-Phase">1-Phase</option>
                  </select>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* 3. Pricing Breakdown + Editable Final Price + Add to Comparison CTA */}
        <div className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-200 flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-amber-400" />
                3. التسعير المباشر للنظام الحالي (بالشيكل)
              </span>
              {canViewFinancials && (
                <span className="text-[11px] font-mono tabular-nums text-emerald-400 font-bold">
                  التكلفة: {formatMoney(totalCostBeforeProfit)} · الهامش: {profitMarginPct}%
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1">
                <span className="text-[11px] text-slate-300 whitespace-nowrap">سعر الكيلو (₪/kWh):</span>
                <input
                  type="number"
                  step="0.01"
                  min={0.1}
                  dir="ltr"
                  value={kwhTariffIls}
                  onChange={(e) => {
                    const nextTariff = Math.max(0.1, Number(e.target.value) || DEFAULT_KWH_TARIFF_ILS);
                    setKwhTariffIls(nextTariff);
                    setComparisonOffers((prev) =>
                      prev.map((o) => {
                        const mKwh = estimateMonthlyKwhFromPanels(
                          o.panelCount,
                          o.panelPowerW,
                          o.capacityKw
                        );
                        return {
                          ...o,
                          capacityKw: computeSolarArrayKwp(o.panelCount, o.panelPowerW, o.capacityKw),
                          expectedMonthlyKwh: mKwh,
                          expectedMonthlySavingsIls: Math.round(mKwh * nextTariff),
                        };
                      })
                    );
                  }}
                  className="w-16 bg-slate-950 border border-slate-700 rounded-lg px-1.5 py-0.5 text-amber-300 font-mono font-bold text-center"
                />
              </div>
              {quoteMode === 'comparison' && (
                <button
                  type="button"
                  onClick={handleAddCurrentToComparison}
                  className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black flex items-center gap-1 shadow whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة للمقارنة</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div>
              <label className="block text-slate-400 mb-1">المواد</label>
              <div className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 font-mono text-slate-200 tabular-nums">
                {formatMoney(materialsCost)}
              </div>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">الحديد والتثبيت</label>
              <input
                type="number"
                min={0}
                value={steelCost}
                onChange={(e) => setSteelCost(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">القواطع والمستلزمات</label>
              <input
                type="number"
                min={0}
                value={breakersCost}
                onChange={(e) => setBreakersCost(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">تكاليف إضافية</label>
              <input
                type="number"
                min={0}
                value={extraCosts}
                onChange={(e) => setExtraCosts(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono tabular-nums"
              />
            </div>
            {canViewFinancials && (
              <div>
                <label className="block text-emerald-400 mb-1 font-bold">الربح (₪)</label>
                <input
                  type="number"
                  min={0}
                  value={profit}
                  onChange={(e) => setProfit(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full bg-slate-900 border border-emerald-500/40 rounded-xl px-3 py-2 text-emerald-300 font-mono font-bold tabular-nums"
                />
              </div>
            )}
            <div>
              <label className="block text-amber-400 mb-1 font-black">السعر النهائي للعميل</label>
              <input
                type="number"
                min={0}
                value={pricing.totalPrice}
                onChange={(e) => {
                  const desiredTotal = Math.max(0, Number(e.target.value) || 0);
                  setProfit(Math.max(0, Math.round(desiredTotal - totalCostBeforeProfit)));
                }}
                className="w-full bg-amber-500/10 border border-amber-500/60 rounded-xl px-3 py-2 text-amber-300 font-mono font-black tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* 4. Multi-System Comparison Builder (when comparison mode is selected) */}
        {quoteMode === 'comparison' && (
          <div className="bg-slate-950/85 border border-amber-500/40 rounded-2xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div>
                <div className="font-black text-amber-300 flex items-center gap-1.5">
                  <GitCompare className="w-4 h-4" />
                  <span>4. الأنظمة المضافة لجدول مقارنة العميل ({comparisonOffers.length})</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  أضف الأنظمة بالسريعة أو عدّل النظام أعلاه واضغط «إضافة للمقارنة»، ويمكنك تعديل السعر النهائي لكل خيار.
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddCurrentToComparison}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة النظام المختار أعلاه</span>
              </button>
            </div>

            {/* Quick 1-click preset add buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-400 ml-1">إضافة سريعة:</span>
              {READY_CAPACITY_PRESETS.slice(0, 7).map((preset) => (
                <button
                  key={`qadd-${preset.kw}`}
                  type="button"
                  onClick={() => handleQuickAddPresetToComparison(preset)}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 hover:border-amber-500/50 text-slate-200 text-[11px] font-bold transition"
                >
                  + {preset.kw}kW ({formatMoney(preset.total)})
                </button>
              ))}
            </div>

            {comparisonWarning && (
              <div className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/35 text-rose-300 text-[11px] font-bold">
                {comparisonWarning}
              </div>
            )}

            {comparisonOffers.length === 0 ? (
              <div className="py-6 text-center rounded-xl border border-dashed border-slate-700 text-slate-400">
                لم تتم إضافة أي أنظمة للمقارنة بعد. اضغط على «إضافة سريعة» أو «إضافة النظام المختار أعلاه» لإضافة أول خيارين.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[260px] overflow-y-auto pr-1">
                {comparisonOffers.map((offer, idx) => (
                  <div
                    key={offer.id}
                    className={`rounded-xl border p-3 space-y-2 ${
                      offer.isRecommended
                        ? 'bg-amber-500/10 border-amber-500/50'
                        : 'bg-slate-900/90 border-slate-800'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={offer.label}
                          onChange={(e) =>
                            handleUpdateComparisonOffer(idx, { label: e.target.value })
                          }
                          className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-amber-300 font-bold text-[11px]"
                        />
                        <input
                          type="text"
                          value={offer.title}
                          onChange={(e) =>
                            handleUpdateComparisonOffer(idx, { title: e.target.value })
                          }
                          className="min-w-[180px] bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white font-bold text-[11px]"
                        />
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateComparisonOffer(idx, { isRecommended: true })
                          }
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 border ${
                            offer.isRecommended
                              ? 'bg-amber-500 text-slate-950 border-amber-400'
                              : 'bg-slate-950 text-slate-400 border-slate-700 hover:text-amber-300'
                          }`}
                        >
                          <Star className="w-3 h-3" />
                          <span>{offer.isRecommended ? 'موصى به' : 'توصية'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveComparisonOffer(idx)}
                          className="p-1.5 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500/25"
                          title="حذف الخيار"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-[11px]">
                      <div>
                        <label className="block text-[10px] text-slate-400">
                          {offer.panelCount > 0 ? 'قدرة الألواح (kWp)' : 'القدرة (kWp)'}
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          readOnly={offer.panelCount > 0}
                          value={computeSolarArrayKwp(
                            offer.panelCount,
                            offer.panelPowerW,
                            offer.capacityKw
                          )}
                          onChange={(e) => {
                            if (offer.panelCount > 0) return;
                            handleUpdateComparisonOffer(idx, {
                              capacityKw: Math.max(0, Number(e.target.value) || 0),
                            });
                          }}
                          title={
                            offer.panelCount > 0
                              ? 'تُحسب تلقائياً من الألواح (عدد الألواح × قدرة اللوح)'
                              : undefined
                          }
                          className={`w-full border rounded-lg px-2 py-1 font-mono ${
                            offer.panelCount > 0
                              ? 'bg-slate-950/60 border-slate-800 text-emerald-300 cursor-not-allowed'
                              : 'bg-slate-950 border-slate-700 text-white'
                          }`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400">الألواح</label>
                        <input
                          type="number"
                          min={0}
                          value={offer.panelCount}
                          onChange={(e) =>
                            handleUpdateComparisonOffer(idx, {
                              panelCount: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400">قدرة اللوح (W)</label>
                        <input
                          type="number"
                          min={100}
                          value={offer.panelPowerW}
                          onChange={(e) =>
                            handleUpdateComparisonOffer(idx, {
                              panelPowerW: Math.max(100, Number(e.target.value) || 620),
                            })
                          }
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400">التخزين (kWh)</label>
                        <input
                          type="number"
                          step="0.5"
                          value={offer.batteryKwh}
                          onChange={(e) =>
                            handleUpdateComparisonOffer(idx, {
                              batteryKwh: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-400">قبل الخصم (اختياري)</label>
                        <input
                          type="number"
                          value={offer.beforeDiscountPriceIls || ''}
                          placeholder="—"
                          onChange={(e) =>
                            handleUpdateComparisonOffer(idx, {
                              beforeDiscountPriceIls: e.target.value
                                ? Math.max(0, Number(e.target.value) || 0)
                                : undefined,
                            })
                          }
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-slate-300 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-amber-400 font-bold">السعر النهائي (₪)</label>
                        <input
                          type="number"
                          value={offer.finalPriceIls}
                          onChange={(e) =>
                            handleUpdateComparisonOffer(idx, {
                              finalPriceIls: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full bg-slate-950 border border-amber-500/50 rounded-lg px-2 py-1 text-amber-300 font-mono font-black"
                        />
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-[11px] bg-slate-950/70 border border-slate-800 rounded-lg px-2.5 py-1 text-slate-400">
                      <span>الإنتاج الشهري والتوفير (على الألواح):</span>
                      <span className="font-mono font-bold text-emerald-300 tabular-nums">
                        ≈ {estimateMonthlyKwhFromPanels(
                          offer.panelCount,
                          offer.panelPowerW,
                          offer.capacityKw
                        ).toLocaleString('en-US')} kWh ·{' '}
                        {formatMoney(
                          Math.round(
                            estimateMonthlyKwhFromPanels(
                              offer.panelCount,
                              offer.panelPowerW,
                              offer.capacityKw
                            ) * (kwhTariffIls > 0 ? kwhTariffIls : DEFAULT_KWH_TARIFF_ILS)
                          )
                        )}
                        /شهر
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 text-xs">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold"
          >
            إلغاء
          </button>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleSubmit({ openInEditorAfterSave: true })}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold"
            >
              حفظ وفتح المحرر التفصيلي
            </button>
            {quoteMode === 'comparison' && (
              <button
                type="button"
                onClick={() => handleSubmit({ exportPdfAfterSave: true })}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black flex items-center gap-1.5 shadow"
              >
                <FileDown className="w-4 h-4" />
                <span>حفظ وتصدير PDF المقارنة</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSubmit()}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center gap-1.5 shadow-lg shadow-amber-500/20"
            >
              <Check className="w-4 h-4" />
              <span>
                {quoteMode === 'comparison'
                  ? `حفظ عرض المقارنة (${comparisonOffers.length} أنظمة)`
                  : 'حفظ عرض السعر فوراً (V1)'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
