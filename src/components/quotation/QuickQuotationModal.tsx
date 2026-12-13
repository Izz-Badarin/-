import React, { useMemo, useState } from 'react';
import {
  BatteryCharging,
  Check,
  Cpu,
  FileDown,
  GitCompare,
  Layers,
  Minus,
  Plus,
  SlidersHorizontal,
  Sun,
  Trash2,
  User,
  X,
  Zap,
} from 'lucide-react';
import {
  Client,
  ComparisonBatteryEntry,
  ComparisonExtraItem,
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
  cloneSolarOffer,
  computePricingFromBreakdown,
  computeSolarArrayKwp,
  createOfferFromPreset,
  DEFAULT_KWH_TARIFF_ILS,
  DEFAULT_QUOTATION_NOTES,
  estimateMonthlyKwhFromPanels,
  normalizeOfferBatteries,
  parseBatteryCapacityFromProduct,
  parseBatteryVoltageTypeFromProduct,
  parseInverterKwFromProduct,
  parseInverterPhaseFromProduct,
  parsePanelWattageFromProduct,
  READY_CAPACITY_PRESETS,
  ReadyCapacityPreset,
  recalculateSolarOption,
  resolveLiveProductSellingPrice,
} from '../../services/quotationWorkflow';
import { loadLocalEnergySettings } from '../../services/energySettingsService';
import { useAuth } from '../../contexts/AuthContext';
import { useAppSettings } from '../../contexts/SettingsContext';
import { getRolePricingPermissions } from '../../services/pricingEngine';
import { MATAHT_ALSHAMS_PRODUCTS, SHAMS_ALMADA_PRODUCTS } from '../../mockData';
import { ComparisonOfferCard } from './ComparisonOfferCard';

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
  const { settings } = useAppSettings();
  const canViewFinancials = getRolePricingPermissions(profile?.role, settings).canViewCostsAndProfit;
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

  const [panelProductId, setPanelProductId] = useState('mts-pan-jinko-620');
  const [panelBrand, setPanelBrand] = useState('Jinko');
  const [panelModel, setPanelModel] = useState('66HL4M-BDV');
  const [panelPower, setPanelPower] = useState(620);
  const [panelQty, setPanelQty] = useState(16);
  const [panelUnitPrice, setPanelUnitPrice] = useState(385);

  const [inverterProductId, setInverterProductId] = useState('mts-inv-10k');
  const [inverterBrand, setInverterBrand] = useState('Deye');
  const [inverterModel, setInverterModel] = useState('SUN-10KSG02LP1-EU-AM3 (10kW / 1 فاز)');
  const [inverterKw, setInverterKw] = useState(10);
  const [inverterQty, setInverterQty] = useState(1);
  const [inverterUnitPrice, setInverterUnitPrice] = useState(6900);

  const [batteryEntries, setBatteryEntries] = useState<ComparisonBatteryEntry[]>([
    {
      id: 'init-bat-10k',
      productId: 'mts-bat-cab-lvtopsun',
      brand: 'LVTOPSUN',
      model: 'LVTS-512314-G4',
      type: 'Storage Cabinet',
      quantity: 1,
      capacityPerBatteryKwh: 16,
      unitPriceIls: 7200,
    },
  ]);

  const [bmsQty, setBmsQty] = useState(0);
  const [customExtraItems, setCustomExtraItems] = useState<ComparisonExtraItem[]>([]);

  const [steelCost, setSteelCost] = useState(2500);
  const [breakersCost, setBreakersCost] = useState(1440);
  const [cablesCost, setCablesCost] = useState(0);
  const [installationCost, setInstallationCost] = useState(0);
  const [extraCosts, setExtraCosts] = useState(0);
  const [discountIls, setDiscountIls] = useState(0);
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
    () =>
      matahtSourceProducts.filter(
        (p) =>
          p.category === 'batteries' &&
          !/bms/i.test(`${p.name} ${p.model || ''}`) &&
          p.id !== 'mts-bat-bms-hv'
      ),
    [matahtSourceProducts]
  );
  const accessoryProducts = useMemo(
    () =>
      matahtSourceProducts.filter((p) =>
        ['breakers', 'cables', 'accessories', 'mounting'].includes(p.category)
      ),
    [matahtSourceProducts]
  );

  const batterySummary = useMemo(
    () =>
      normalizeOfferBatteries({
        systemType,
        batteryType:
          batteryEntries.length === 0
            ? 'None'
            : batteryEntries.some((b) => b.type === 'High Voltage')
              ? 'High Voltage'
              : 'Low Voltage',
        batteries: batteryEntries,
        batteryKwh: 0,
        cabinetCount: 0,
      }),
    [systemType, batteryEntries]
  );

  const bmsLiveUnitPrice = useMemo(
    () => resolveLiveProductSellingPrice(matahtSourceProducts, 'mts-bat-bms-hv', BMS_SELL_PRICE_ILS),
    [matahtSourceProducts]
  );

  const materialsCost = useMemo(() => {
    const panelsTotal = Math.max(0, panelQty) * Math.max(0, panelUnitPrice);
    const invTotal = Math.max(0, inverterQty) * Math.max(0, inverterUnitPrice);
    const batTotal = batteryEntries.reduce(
      (s, b) => s + Math.max(0, b.quantity) * Math.max(0, b.unitPriceIls),
      0
    );
    const bmsTotal = Math.max(0, bmsQty) * bmsLiveUnitPrice;
    const extraTotal = customExtraItems.reduce(
      (s, it) => s + Math.max(0, it.quantity) * Math.max(0, it.unitPriceIls),
      0
    );
    return Math.round(panelsTotal + invTotal + batTotal + bmsTotal + extraTotal);
  }, [
    panelQty,
    panelUnitPrice,
    inverterQty,
    inverterUnitPrice,
    batteryEntries,
    bmsQty,
    bmsLiveUnitPrice,
    customExtraItems,
  ]);

  const pricing: QuotationPricingBreakdown = useMemo(
    () =>
      computePricingFromBreakdown({
        materials: materialsCost,
        steelAndInstallation: steelCost,
        breakersAndAccessories: breakersCost,
        cablesCost,
        installationAndLaborCost: installationCost,
        extraCosts,
        profit,
        pricingMode: 'cost_plus',
      }),
    [materialsCost, steelCost, breakersCost, cablesCost, installationCost, extraCosts, profit]
  );

  const totalCostBeforeProfit =
    materialsCost +
    Math.max(0, steelCost) +
    Math.max(0, breakersCost) +
    Math.max(0, cablesCost) +
    Math.max(0, installationCost) +
    Math.max(0, extraCosts);

  const effectiveFinalCustomerPrice = Math.max(
    0,
    Math.round(pricing.totalPrice - Math.max(0, discountIls))
  );
  const netProfitAfterDiscount = Math.round(effectiveFinalCustomerPrice - totalCostBeforeProfit);
  const profitMarginPct =
    effectiveFinalCustomerPrice > 0
      ? Number(((netProfitAfterDiscount / effectiveFinalCustomerPrice) * 100).toFixed(1))
      : 0;

  const currentTotalKwp = useMemo(
    () => computeSolarArrayKwp(panelQty, panelPower || 620, inverterKw),
    [panelQty, panelPower, inverterKw]
  );

  const currentTotalBatteryKwh = batterySummary.totalKwh;
  const currentPricePerKwh =
    currentTotalBatteryKwh > 0
      ? Number((effectiveFinalCustomerPrice / currentTotalBatteryKwh).toFixed(1))
      : 0;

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

  const handleSelectPanelProduct = (id: string) => {
    setPanelProductId(id);
    const prod = panelProducts.find((p) => p.id === id);
    if (!prod) return;
    setPanelBrand(prod.brand || prod.name);
    setPanelModel(prod.model || '');
    setPanelPower(parsePanelWattageFromProduct(prod, 620));
    setPanelUnitPrice(
      resolveLiveProductSellingPrice(matahtSourceProducts, prod.id, Number(prod.sellingPrice) || 385)
    );
  };

  const handleSelectInverterProduct = (id: string) => {
    setInverterProductId(id);
    const prod = inverterProducts.find((p) => p.id === id);
    if (!prod) return;
    setInverterBrand(prod.brand || 'Deye');
    setInverterModel(prod.model || prod.name);
    setInverterKw(parseInverterKwFromProduct(prod, 10));
    setPhaseType(parseInverterPhaseFromProduct(prod));
    setInverterUnitPrice(
      resolveLiveProductSellingPrice(matahtSourceProducts, prod.id, Number(prod.sellingPrice) || 6900)
    );
  };

  const handleAddBatteryEntry = () => {
    const fallbackProd =
      batteryProducts.find((p) => !batteryEntries.some((b) => b.productId === p.id)) ||
      batteryProducts[0];
    const cap = fallbackProd ? parseBatteryCapacityFromProduct(fallbackProd, 5) : 5;
    const vType = fallbackProd ? parseBatteryVoltageTypeFromProduct(fallbackProd) : 'Low Voltage';
    const unitPrice = fallbackProd
      ? resolveLiveProductSellingPrice(
          matahtSourceProducts,
          fallbackProd.id,
          Number(fallbackProd.sellingPrice) || 2760
        )
      : 2760;
    setBatteryEntries((prev) => [
      ...prev,
      {
        id: `bat-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        productId: fallbackProd?.id,
        brand: fallbackProd?.brand || 'Deye',
        model: fallbackProd?.model || fallbackProd?.name || 'SE-F5 Pack',
        type: vType,
        quantity: 1,
        capacityPerBatteryKwh: cap,
        unitPriceIls: unitPrice,
      },
    ]);
  };

  const handleAddExtraComponent = (productId?: string) => {
    const prod = productId ? matahtSourceProducts.find((p) => p.id === productId) : undefined;
    const item: ComparisonExtraItem = prod
      ? {
          id: `ext-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          productId: prod.id,
          name: `${prod.brand ? `${prod.brand} ` : ''}${prod.name}`.trim(),
          category: (['breakers', 'cables', 'mounting', 'accessories'].includes(prod.category)
            ? prod.category
            : 'accessories') as ComparisonExtraItem['category'],
          quantity: 1,
          unitPriceIls: resolveLiveProductSellingPrice(
            matahtSourceProducts,
            prod.id,
            Number(prod.sellingPrice) || 0
          ),
        }
      : {
          id: `ext-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          name: 'مكون إضافي (قاطع / كابل)',
          category: 'breakers',
          quantity: 1,
          unitPriceIls: 250,
        };
    setCustomExtraItems((prev) => [...prev, item]);
  };

  const buildOfferFromCurrentConfig = (indexNum: number): QuotationComparisonOffer => {
    const capKw = currentTotalKwp || Number(inverterKw) || 10;
    const batKwh = currentTotalBatteryKwh;
    const baseTitle =
      systemMode === 'ready' && readySystemName
        ? `${readySystemName}${batKwh > 0 ? ` · تخزين ${batKwh} kWh` : ''}`
        : `منظومة ${capKw}kWp${batKwh > 0 ? ` · تخزين ${batKwh} kWh` : ''}`;

    const raw: QuotationComparisonOffer = {
      id: `cmp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      label: `الخيار ${indexNum}`,
      title: baseTitle,
      systemType,
      phaseType,
      capacityKw: capKw,
      panelProductId: panelProductId || undefined,
      panelCount: Math.max(0, Number(panelQty) || 0),
      panelPowerW: Math.max(100, Number(panelPower) || 620),
      panelBrand: panelBrand || 'Jinko',
      panelModel: panelModel || `${panelPower}W`,
      panelUnitPriceIls: Math.max(0, Number(panelUnitPrice) || 0),
      inverterProductId: inverterProductId || undefined,
      inverterBrand: inverterBrand || 'Deye',
      inverterModel: inverterModel || '',
      inverterPowerKw: Math.max(0, Number(inverterKw) || 0),
      inverterQty: Math.max(0, Number(inverterQty) || 1),
      inverterUnitPriceIls: Math.max(0, Number(inverterUnitPrice) || 0),
      inverterLabel: `${inverterBrand} ${inverterModel}`.trim() || `${inverterKw || capKw}kW`,
      batteryType:
        batteryEntries.length === 0
          ? 'None'
          : batteryEntries.some((b) => b.type === 'High Voltage')
            ? 'High Voltage'
            : 'Low Voltage',
      batteries: batteryEntries.map((b) => ({ ...b })),
      batterySummary: batterySummary.summaryTextAr,
      batteryKwh: batKwh,
      bmsCount: Math.max(0, Number(bmsQty) || 0),
      bmsUnitPriceIls: bmsLiveUnitPrice,
      cabinetCount: 0,
      cabinetUnitPriceIls: 0,
      customExtraItems: customExtraItems.map((it) => ({ ...it })),
      ironAndMountingCostIls: Math.max(0, Number(steelCost) || 0),
      breakersAndAccessoriesCostIls: Math.max(0, Number(breakersCost) || 0),
      cablesCostIls: Math.max(0, Number(cablesCost) || 0),
      installationAndLaborCostIls: Math.max(0, Number(installationCost) || 0),
      additionalCostsIls: Math.max(0, Number(extraCosts) || 0),
      discountIls: Math.max(0, Number(discountIls) || 0),
      beforeDiscountPriceIls: discountIls > 0 ? Math.round(pricing.totalPrice) : undefined,
      profitAmountIls: netProfitAfterDiscount,
      warrantySummary: '12/25 سنة للألواح · 5 سنوات للانفيرتر والبطاريات',
      keySpecsSummary: `${panelQty} لوح ${panelPower}W · انفيرتر ${inverterKw}kW (${phaseType === '3-Phase' ? '3 فاز' : '1 فاز'}) · ${batterySummary.qtyCapTextAr}`,
      expectedMonthlyKwh: 0,
      expectedMonthlySavingsIls: 0,
      finalPriceIls: effectiveFinalCustomerPrice,
      isRecommended: indexNum === 1,
    };

    return recalculateSolarOption(raw, matahtSourceProducts, {
      editedField: 'finalPrice',
      targetFinalPriceIls: effectiveFinalCustomerPrice,
      kwhTariffIls,
    });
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
    setComparisonOffers((prev) => [
      ...prev,
      createOfferFromPreset(preset, prev.length + 1, matahtSourceProducts, kwhTariffIls),
    ]);
  };

  const handleUpdateComparisonOffer = (idx: number, updatedOffer: QuotationComparisonOffer) => {
    setComparisonOffers((prev) => prev.map((o, i) => (i === idx ? updatedOffer : o)));
  };

  const handleCloneComparisonOffer = (idx: number) => {
    setComparisonOffers((prev) => {
      const source = prev[idx];
      if (!source) return prev;
      const cloned = cloneSolarOffer(source, {
        id: `cmp-${Date.now()}-clone-${Math.floor(Math.random() * 1000)}`,
        label: `الخيار ${prev.length + 1}`,
        title: `${source.title} (نسخة)`,
        isRecommended: false,
      });
      const next = [...prev];
      next.splice(idx + 1, 0, cloned);
      return next;
    });
  };

  const handleMarkRecommended = (idx: number) => {
    setComparisonOffers((prev) =>
      prev.map((o, i) => ({ ...o, isRecommended: i === idx }))
    );
  };

  const handleRemoveComparisonOffer = (idx: number) => {
    setComparisonOffers((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      if (next.length > 0 && !next.some((o) => o.isRecommended)) {
        next[0] = { ...next[0], isRecommended: true };
      }
      return next;
    });
  };

  const applyPreset = (preset: ReadyCapacityPreset) => {
    setSystemMode('ready');
    setReadySystemId('');
    setReadySystemName(preset.label);
    setSystemType('Hybrid');
    setPhaseType(preset.phase);
    setPanelProductId(preset.panelProductId || '');
    setPanelBrand(preset.panelBrand || 'Jinko');
    setPanelModel('66HL4M-BDV');
    setPanelPower(preset.panelW);
    setPanelUnitPrice(
      resolveLiveProductSellingPrice(matahtSourceProducts, preset.panelProductId, preset.panelPrice)
    );
    setPanelQty(preset.panels);
    setInverterProductId(preset.inverterProductId || '');
    setInverterBrand(preset.inverterBrand || 'Deye');
    setInverterModel(preset.inverter);
    setInverterKw(preset.kw);
    setInverterQty(preset.inverterQty || 1);
    setInverterUnitPrice(
      resolveLiveProductSellingPrice(
        matahtSourceProducts,
        preset.inverterProductId,
        preset.inverterPrice
      )
    );
    setBatteryEntries(
      (preset.batteryEntries || []).map((b, idx) => ({
        id: `preset-bat-${preset.kw}-${idx}-${Date.now()}`,
        productId: b.productId,
        brand: b.brand,
        model: b.model,
        type: b.type,
        quantity: b.quantity,
        capacityPerBatteryKwh: b.capacityPerBatteryKwh,
        unitPriceIls: resolveLiveProductSellingPrice(
          matahtSourceProducts,
          b.productId,
          b.unitPriceIls
        ),
      }))
    );
    setBmsQty(preset.bms);
    setCustomExtraItems([]);
    setSteelCost(preset.steel);
    setBreakersCost(preset.breakers);
    setCablesCost(preset.cables || 0);
    setInstallationCost(preset.installation || 0);
    setExtraCosts(0);
    setDiscountIls(0);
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
    setInverterProductId('');
    setInverterBrand('Deye');
    setInverterModel(`Deye ${sys.capacityKW}kW`);
    setInverterKw(sys.capacityKW);
    setInverterQty(1);
    setPhaseType(sys.capacityKW >= 20 ? '3-Phase' : '1-Phase');
    const estPanels = Math.max(2, Math.round((sys.capacityKW * 1000) / 620));
    setPanelProductId('mts-pan-jinko-620');
    setPanelQty(estPanels);
    setPanelPower(620);
    setPanelBrand('Jinko');
    setPanelUnitPrice(resolveLiveProductSellingPrice(matahtSourceProducts, 'mts-pan-jinko-620', 385));
    const total = Number(sys.price) || sys.capacityKW * 2400;
    const estSteel = Math.round(total * 0.11);
    const estBreakers = Math.round(total * 0.06);
    const estProfit = Math.round(total * 0.11);
    const estMat = Math.max(0, total - estSteel - estBreakers - estProfit);
    setSteelCost(estSteel);
    setBreakersCost(estBreakers);
    setCablesCost(0);
    setInstallationCost(0);
    setExtraCosts(0);
    setDiscountIls(0);
    setProfit(estProfit);
    setBmsQty(sys.capacityKW >= 25 ? 1 : 0);
    setCustomExtraItems([]);
    const panelsMat = estPanels * 385;
    const remMat = Math.max(0, estMat - panelsMat - (sys.capacityKW >= 25 ? bmsLiveUnitPrice : 0));
    setInverterUnitPrice(Math.round(remMat * 0.4));
    setBatteryEntries([
      {
        id: `cat-bat-${Date.now()}`,
        productId: 'mts-bat-pack-sef5',
        brand: 'Deye',
        model: 'SE-F5 Pack (5kWh)',
        type: sys.capacityKW >= 25 ? 'High Voltage' : 'Low Voltage',
        quantity: 2,
        capacityPerBatteryKwh: 5,
        unitPriceIls: Math.round((remMat * 0.6) / 2),
      },
    ]);
  };

  const handleSubmit = (options: QuickQuotationSaveOptions = {}) => {
    const isComparison = quoteMode === 'comparison';
    const effectiveOffers = comparisonOffers.map((o) =>
      recalculateSolarOption(o, matahtSourceProducts, { kwhTariffIls })
    );
    if (isComparison && effectiveOffers.length === 0) {
      setComparisonWarning('أضف نظاماً أو أكثر إلى جدول المقارنة قبل الحفظ أو التصدير.');
      return;
    }

    const firstBat = batterySummary.entries[0];
    const hasCabinet = batterySummary.entries.some((b) => b.type === 'Storage Cabinet');
    const primaryBatteryType: 'High Voltage' | 'Low Voltage' | 'None' =
      batterySummary.entries.length === 0
        ? 'None'
        : batterySummary.entries.some((b) => b.type === 'High Voltage')
          ? 'High Voltage'
          : 'Low Voltage';

    const spec: QuotationSystemSpec = {
      mode: systemMode,
      readySystemId: systemMode === 'ready' ? readySystemId || undefined : undefined,
      readySystemName: systemMode === 'ready' ? readySystemName : undefined,
      systemType,
      phaseType,
      panel: {
        productId: panelProductId || undefined,
        brand: panelBrand,
        model: panelModel || `${panelPower}W`,
        power: Number(panelPower) || 620,
        quantity: Math.max(0, Number(panelQty) || 0),
        unitPrice: Math.max(0, Number(panelUnitPrice) || 0),
      },
      inverter: {
        productId: inverterProductId || undefined,
        brand: inverterBrand,
        model: inverterModel,
        powerKw: Math.max(0, Number(inverterKw) || 0),
        quantity: Math.max(1, Number(inverterQty) || 1),
        unitPrice: Math.max(0, Number(inverterUnitPrice) || 0),
      },
      battery: {
        productId: firstBat?.productId,
        type: primaryBatteryType,
        brand: firstBat?.brand || '',
        model: firstBat ? `${firstBat.brand} ${firstBat.model}`.trim() : 'بدون بطاريات',
        quantity: batterySummary.totalUnits,
        capacityPerBattery: batterySummary.primaryUnitKwh,
        unitPrice: firstBat?.unitPriceIls || 0,
      },
      batteries: batterySummary.entries.map((b) => ({ ...b })),
      bms: {
        productId: 'mts-bat-bms-hv',
        quantity: Math.max(0, Number(bmsQty) || 0),
        unitPrice: bmsLiveUnitPrice,
      },
      storageCabinet: {
        productId: 'mts-bat-cab-lvtopsun',
        quantity: hasCabinet
          ? batterySummary.entries
              .filter((b) => b.type === 'Storage Cabinet')
              .reduce((s, b) => s + b.quantity, 0)
          : 0,
        unitPrice: 7200,
      },
      extraItems: customExtraItems.map((it) => ({ ...it })),
    };

    const items = isComparison ? [] : buildEquipmentItemsFromSpec(spec);
    const primaryOffer = effectiveOffers.find((o) => o.isRecommended) || effectiveOffers[0];
    const effectivePricing: QuotationPricingBreakdown = isComparison
      ? {
          materials: primaryOffer?.materialsCostIls ?? 0,
          steelAndInstallation: primaryOffer?.ironAndMountingCostIls ?? 0,
          breakersAndAccessories: primaryOffer?.breakersAndAccessoriesCostIls ?? 0,
          cablesCost: primaryOffer?.cablesCostIls ?? 0,
          installationAndLaborCost: primaryOffer?.installationAndLaborCostIls ?? 0,
          extraCosts: primaryOffer?.additionalCostsIls ?? 0,
          profit: primaryOffer?.profitAmountIls ?? 0,
          totalPrice: primaryOffer?.finalPriceIls ?? 0,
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
      discount: isComparison ? primaryOffer?.discountIls || 0 : Math.max(0, Number(discountIls) || 0),
      notes: notes.trim() || DEFAULT_QUOTATION_NOTES,
      items,
      status: 'draft',
      assignedEngineer: actorName,
      templateType: isComparison ? 'executive' : 'professional',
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
          : `تم إنشاء عرض السعر ${draftQuote.quotationNumber} (V1) بقيمة ${formatMoney(effectiveFinalCustomerPrice)}`,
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
      className="no-print fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 rounded-2xl max-w-6xl w-full p-4 sm:p-6 space-y-5 shadow-2xl my-auto max-h-[94vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-lg font-black text-white flex items-center gap-2">
              <Zap className="w-5 h-5 text-amber-400" />
              <span>إنشاء عرض سعر سريع ({nextQuotationNumber})</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              اختر العميل وصمّم نظاماً واحداً أو مقارنة شاملة بين عدة خيارات بتسعير ديناميكي فوري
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

        {/* Single vs Multi-Option Mode Switch */}
        <div className="bg-amber-500/10 border border-amber-500/35 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div>
            <div className="font-black text-amber-300 flex items-center gap-1.5">
              <GitCompare className="w-4 h-4 shrink-0" />
              <span>هل يطلب العميل نظاماً واحداً أم مقارنة تنفيذية بين عدة أنظمة؟</span>
            </div>
            <p className="text-[11px] text-slate-300 mt-0.5">
              في وضع المقارنة يتم إنشاء جدول مقارنة تنفيذي في بداية التقرير متبوعاً بصفحة تفصيلية مستقلة لكل خيار.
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
              <span>مقارنة أنظمة + تقرير تنفيذي</span>
            </button>
          </div>
        </div>

        {/* Sections 1 & 2 */}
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
                <span className="text-[10px] text-amber-400">(تلقائي إذا تُرك فارغاً)</span>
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

          {/* 2. System Selection (Ready or Custom with Mandatory Battery Qty×Cap & Multi-Battery) */}
          <div className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center gap-2 font-bold text-slate-200">
                <Sun className="w-4 h-4 text-amber-400" />
                <span>2. مواصفات النظام والمكونات</span>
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
                        className={`p-2 rounded-xl border text-center transition ${
                          active
                            ? 'bg-amber-500/15 border-amber-500 text-amber-300 font-black'
                            : 'bg-slate-900 border-slate-800 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        <div className="font-mono font-black text-sm">{preset.kw}kW</div>
                        <div className="text-[10px] text-emerald-400 font-mono font-bold mt-0.5">
                          {formatMoney(preset.total)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {preset.panels} لوح · {preset.batteries}×{preset.batteryCapacityKwh}kWh
                        </div>
                      </button>
                    );
                  })}
                </div>

                {solarSystems.length > 0 && (
                  <select
                    value={readySystemId}
                    onChange={(e) => {
                      const found = solarSystems.find((s) => s.id === e.target.value);
                      if (found) applyCatalogSystem(found);
                      else setReadySystemId('');
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="">-- أو اختر باقة من الأنظمة الجاهزة بالكتالوج --</option>
                    {solarSystems
                      .filter((s) => s.isActive !== false)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.capacityKW} kW — {formatMoney(s.price)})
                        </option>
                      ))}
                  </select>
                )}

                <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 space-y-1.5 text-[11px] text-slate-300">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5 text-amber-400" />
                      {panelQty} لوح {panelBrand} ({panelPower}W = {currentTotalKwp} kWp)
                    </span>
                    <span className="text-sky-300 flex items-center gap-1">
                      <Cpu className="w-3.5 h-3.5" />
                      {inverterBrand} {inverterModel}
                    </span>
                  </div>
                  <div className="border-t border-slate-800 pt-1.5 flex flex-wrap items-center justify-between gap-2 text-cyan-300">
                    <span className="flex items-center gap-1 font-bold">
                      <BatteryCharging className="w-3.5 h-3.5" />
                      {batterySummary.summaryTextAr}
                    </span>
                    <span className="font-mono font-black text-emerald-300">
                      {batterySummary.qtyCapTextAr}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Panels + Inverter Selectors */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-slate-400 mb-1">الألواح من المخزون</label>
                    <select
                      value={panelProductId}
                      onChange={(e) => handleSelectPanelProduct(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-white"
                    >
                      <option value="">-- اختيار صنف لوح --</option>
                      {panelProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.brand} {p.model || p.name} ({formatMoney(p.sellingPrice)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">الانفيرتر من المخزون</label>
                    <select
                      value={inverterProductId}
                      onChange={(e) => handleSelectInverterProduct(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-white"
                    >
                      <option value="">-- اختيار صنف انفيرتر --</option>
                      {inverterProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.brand} {p.model || p.name} ({formatMoney(p.sellingPrice)})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div>
                    <label className="block text-slate-400 mb-1">عدد الألواح</label>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setPanelQty((q) => Math.max(0, q - 1))}
                        className="w-7 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={0}
                        value={panelQty}
                        onChange={(e) => setPanelQty(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono text-center"
                      />
                      <button
                        type="button"
                        onClick={() => setPanelQty((q) => q + 1)}
                        className="w-7 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">قدرة اللوح (W)</label>
                    <input
                      type="number"
                      min={100}
                      value={panelPower}
                      onChange={(e) => setPanelPower(Math.max(100, Number(e.target.value) || 620))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">نوع النظام</label>
                    <select
                      value={systemType}
                      onChange={(e) =>
                        setSystemType(e.target.value as 'On-Grid' | 'Hybrid' | 'Off-Grid')
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white"
                    >
                      <option value="Hybrid">Hybrid</option>
                      <option value="On-Grid">On-Grid</option>
                      <option value="Off-Grid">Off-Grid</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">الشبكة</label>
                    <select
                      value={phaseType}
                      onChange={(e) => setPhaseType(e.target.value as '1-Phase' | '3-Phase')}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white"
                    >
                      <option value="1-Phase">1-Phase</option>
                      <option value="3-Phase">3-Phase</option>
                    </select>
                  </div>
                </div>
              </div>
            )}

            {/* Always editable Battery Breakdown right inside Section 2 */}
            <div className="bg-slate-900/80 border border-cyan-500/25 rounded-xl p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-cyan-300 flex items-center gap-1.5">
                  <BatteryCharging className="w-3.5 h-3.5" />
                  <span>البطاريات (الموديل · العدد × السعة لكل بطارية)</span>
                </span>
                <div className="flex items-center gap-1.5">
                  {batteryEntries.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setBatteryEntries([])}
                      className="text-[10px] px-2 py-0.5 rounded bg-slate-950 border border-slate-700 text-slate-300 hover:text-rose-300"
                    >
                      بدون بطاريات
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleAddBatteryEntry}
                    className="text-[10px] px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-500/40 text-cyan-200 font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>إضافة بطارية</span>
                  </button>
                </div>
              </div>

              {batteryEntries.map((bat, bIdx) => (
                <div
                  key={bat.id}
                  className="grid grid-cols-12 gap-1.5 items-center bg-slate-950/90 border border-slate-800 rounded-lg p-1.5 text-[11px]"
                >
                  <select
                    value={bat.productId || ''}
                    onChange={(e) => {
                      const prod = batteryProducts.find((p) => p.id === e.target.value);
                      if (!prod) return;
                      const cap = parseBatteryCapacityFromProduct(prod, 5);
                      const vType = parseBatteryVoltageTypeFromProduct(prod);
                      const price = resolveLiveProductSellingPrice(
                        matahtSourceProducts,
                        prod.id,
                        Number(prod.sellingPrice) || 2760
                      );
                      setBatteryEntries((prev) =>
                        prev.map((entry, idx) =>
                          idx === bIdx
                            ? {
                                ...entry,
                                productId: prod.id,
                                brand: prod.brand || 'Deye',
                                model: prod.model || prod.name,
                                type: vType,
                                capacityPerBatteryKwh: cap,
                                unitPriceIls: price,
                              }
                            : entry
                        )
                      );
                    }}
                    className="col-span-5 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-white"
                  >
                    <option value="">
                      {bat.brand} {bat.model}
                    </option>
                    {batteryProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.brand} {p.model || p.name} ({parseBatteryCapacityFromProduct(p)} kWh)
                      </option>
                    ))}
                  </select>

                  <div className="col-span-3 flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        setBatteryEntries((prev) =>
                          prev.map((entry, idx) =>
                            idx === bIdx
                              ? { ...entry, quantity: Math.max(1, entry.quantity - 1) }
                              : entry
                          )
                        )
                      }
                      className="w-6 h-6 rounded bg-slate-800 text-white flex items-center justify-center shrink-0"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      value={bat.quantity}
                      onChange={(e) => {
                        const q = Math.max(1, Number(e.target.value) || 1);
                        setBatteryEntries((prev) =>
                          prev.map((entry, idx) => (idx === bIdx ? { ...entry, quantity: q } : entry))
                        );
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-amber-300 font-mono font-bold text-center"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setBatteryEntries((prev) =>
                          prev.map((entry, idx) =>
                            idx === bIdx ? { ...entry, quantity: entry.quantity + 1 } : entry
                          )
                        )
                      }
                      className="w-6 h-6 rounded bg-slate-800 text-white flex items-center justify-center shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="col-span-2 flex items-center gap-1">
                    <input
                      type="number"
                      step="0.5"
                      min={0.5}
                      value={bat.capacityPerBatteryKwh}
                      onChange={(e) => {
                        const cap = Math.max(0.5, Number(e.target.value) || 5);
                        setBatteryEntries((prev) =>
                          prev.map((entry, idx) =>
                            idx === bIdx ? { ...entry, capacityPerBatteryKwh: cap } : entry
                          )
                        );
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-cyan-300 font-mono font-bold text-center"
                    />
                    <span className="text-[9px] text-slate-400">kWh</span>
                  </div>

                  <div className="col-span-2 flex items-center justify-between gap-1">
                    <span className="font-mono font-black text-emerald-300 text-[10px]">
                      ={Number((bat.quantity * bat.capacityPerBatteryKwh).toFixed(1))}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setBatteryEntries((prev) => prev.filter((_, idx) => idx !== bIdx))
                      }
                      className="p-1 text-rose-400 hover:bg-rose-500/20 rounded"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-0.5">
                <span className="text-slate-400">
                  التخزين الكلي: <strong className="font-mono text-emerald-300">{batterySummary.qtyCapTextAr}</strong>
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-400">BMS HV:</span>
                  <input
                    type="number"
                    min={0}
                    value={bmsQty}
                    onChange={(e) => setBmsQty(Math.max(0, Number(e.target.value) || 0))}
                    className="w-12 bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-white font-mono text-center"
                  />
                </div>
              </div>
            </div>

            {/* Quick Extra Components */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) handleAddExtraComponent(e.target.value);
                }}
                className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-slate-200 flex-1"
              >
                <option value="">+ إضافة قاطع / كابل / ملحق للنظام الحالي...</option>
                {accessoryProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {formatMoney(p.sellingPrice)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => handleAddExtraComponent()}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold"
              >
                + بند مخصص
              </button>
            </div>

            {customExtraItems.length > 0 && (
              <div className="space-y-1">
                {customExtraItems.map((it, idx) => (
                  <div
                    key={it.id}
                    className="flex items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[11px]"
                  >
                    <input
                      type="text"
                      value={it.name}
                      onChange={(e) =>
                        setCustomExtraItems((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                        )
                      }
                      className="flex-1 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-white"
                    />
                    <input
                      type="number"
                      min={1}
                      value={it.quantity}
                      onChange={(e) =>
                        setCustomExtraItems((prev) =>
                          prev.map((x, i) =>
                            i === idx ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x
                          )
                        )
                      }
                      className="w-12 bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-white font-mono text-center"
                    />
                    <input
                      type="number"
                      min={0}
                      value={it.unitPriceIls}
                      onChange={(e) =>
                        setCustomExtraItems((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? { ...x, unitPriceIls: Math.max(0, Number(e.target.value) || 0) }
                              : x
                          )
                        )
                      }
                      className="w-20 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-white font-mono"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setCustomExtraItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1 text-rose-400 hover:bg-rose-500/20 rounded"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* 3. Fully Dynamic Synchronized Pricing (Current System) */}
        <div className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-slate-200 flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-amber-400" />
                3. التسعير المباشر للنظام الحالي (يتحدث تلقائياً مع أي تغيير)
              </span>
              {canViewFinancials && (
                <span className="text-[11px] font-mono tabular-nums text-emerald-400 font-bold">
                  التكلفة الكلية: {formatMoney(totalCostBeforeProfit)} · الهامش: {profitMarginPct}%
                  {currentTotalBatteryKwh > 0 && ` · ${formatMoney(currentPricePerKwh)}/kWh`}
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
                      prev.map((o) =>
                        recalculateSolarOption(o, matahtSourceProducts, { kwhTariffIls: nextTariff })
                      )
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

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <div>
              <label className="block text-slate-400 mb-1">المواد والمعدات</label>
              <div className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 font-mono text-slate-200 tabular-nums">
                {formatMoney(materialsCost)}
              </div>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">الحديد والهياكل</label>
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
              <label className="block text-slate-400 mb-1">الكوابل</label>
              <input
                type="number"
                min={0}
                value={cablesCost}
                onChange={(e) => setCablesCost(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">التركيب والعمالة</label>
              <input
                type="number"
                min={0}
                value={installationCost}
                onChange={(e) => setInstallationCost(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">تكاليف إضافية ونقل</label>
              <input
                type="number"
                min={0}
                value={extraCosts}
                onChange={(e) => setExtraCosts(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">الخصم (₪)</label>
              <input
                type="number"
                min={0}
                value={discountIls}
                onChange={(e) => setDiscountIls(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-rose-300 font-mono tabular-nums"
              />
            </div>
            {canViewFinancials && (
              <div>
                <label className="block text-emerald-400 mb-1 font-bold">صافي الربح (₪)</label>
                <input
                  type="number"
                  value={netProfitAfterDiscount}
                  onChange={(e) => {
                    const targetNetProfit = Number(e.target.value) || 0;
                    setProfit(Math.max(0, Math.round(targetNetProfit + discountIls)));
                  }}
                  className="w-full bg-slate-900 border border-emerald-500/40 rounded-xl px-3 py-2 text-emerald-300 font-mono font-bold tabular-nums"
                />
              </div>
            )}
            <div>
              <label className="block text-cyan-300 mb-1">السعر لكل kWh</label>
              <div className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 font-mono text-cyan-300 font-bold tabular-nums">
                {currentTotalBatteryKwh > 0 ? formatMoney(currentPricePerKwh) : '—'}
              </div>
            </div>
            <div>
              <label className="block text-amber-400 mb-1 font-black">السعر النهائي للعميل</label>
              <input
                type="number"
                min={0}
                value={effectiveFinalCustomerPrice}
                onChange={(e) => {
                  const desiredFinal = Math.max(0, Number(e.target.value) || 0);
                  setProfit(Math.max(0, Math.round(desiredFinal + discountIls - totalCostBeforeProfit)));
                }}
                className="w-full bg-amber-500/10 border border-amber-500/60 rounded-xl px-3 py-2 text-amber-300 font-mono font-black tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* 4. Multi-System Comparison Builder */}
        {quoteMode === 'comparison' && (
          <div className="bg-slate-950/85 border border-amber-500/40 rounded-2xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
              <div>
                <div className="font-black text-amber-300 flex items-center gap-1.5">
                  <GitCompare className="w-4 h-4" />
                  <span>4. الأنظمة المضافة للمقارنة ({comparisonOffers.length})</span>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  لكل خيار مكوناته المستقلة وبطارياته (العدد × سعة البطارية) وتكاليفه. اضغط «المكونات والتسعير» داخل أي خيار لتعديله أو «تكرار» لنسخه.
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
                  + {preset.kw}kW · {preset.batteries}×{preset.batteryCapacityKwh}kWh ({formatMoney(preset.total)})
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
                لم تتم إضافة أي أنظمة للمقارنة بعد. اضغط على «إضافة سريعة» أو «إضافة النظام المختار أعلاه» لبدء المقارنة.
              </div>
            ) : (
              <div className="space-y-3">
                {comparisonOffers.map((offer, idx) => (
                  <ComparisonOfferCard
                    key={offer.id}
                    offer={offer}
                    index={idx}
                    products={matahtSourceProducts}
                    kwhTariffIls={kwhTariffIls}
                    canViewFinancials={canViewFinancials}
                    formatMoney={formatMoney}
                    onUpdate={(updated) => handleUpdateComparisonOffer(idx, updated)}
                    onClone={() => handleCloneComparisonOffer(idx)}
                    onMarkRecommended={() => handleMarkRecommended(idx)}
                    onRemove={() => handleRemoveComparisonOffer(idx)}
                  />
                ))}

                {/* Live Side-by-Side Comparison Preview Table */}
                {comparisonOffers.length > 1 && (
                  <div className="bg-slate-900/95 border border-slate-800 rounded-xl p-3 space-y-2">
                    <div className="font-bold text-slate-200 text-[11px]">
                      معاينة جدول المقارنة التنفيذي (مباشر):
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-[11px] border-collapse min-w-[560px]">
                        <thead>
                          <tr className="bg-slate-950 text-slate-300 border-b border-slate-800">
                            <th className="p-2 text-right font-bold">المعيار</th>
                            {comparisonOffers.map((o) => (
                              <th
                                key={`th-${o.id}`}
                                className={`p-2 text-center font-black ${
                                  o.isRecommended ? 'text-amber-300 bg-amber-500/10' : 'text-white'
                                }`}
                              >
                                {o.label} — {o.title} {o.isRecommended ? '★' : ''}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/80">
                          <tr>
                            <td className="p-2 font-bold text-slate-400">الانفيرتر</td>
                            {comparisonOffers.map((o) => (
                              <td key={`inv-${o.id}`} className="p-2 text-center text-slate-200">
                                {o.inverterLabel} ({o.phaseType === '3-Phase' ? '3 فاز' : '1 فاز'})
                              </td>
                            ))}
                          </tr>
                          <tr>
                            <td className="p-2 font-bold text-slate-400">الألواح والقدرة</td>
                            {comparisonOffers.map((o) => (
                              <td key={`pan-${o.id}`} className="p-2 text-center font-mono text-slate-200">
                                {o.panelCount} × {o.panelPowerW}W ({o.capacityKw} kWp)
                              </td>
                            ))}
                          </tr>
                          <tr>
                            <td className="p-2 font-bold text-cyan-300">الشركة والموديل (البطاريات)</td>
                            {comparisonOffers.map((o) => {
                              const bm = normalizeOfferBatteries(o);
                              return (
                                <td key={`bm-${o.id}`} className="p-2 text-center text-slate-200">
                                  {bm.totalKwh > 0 ? bm.summaryTextAr : 'بدون بطاريات'}
                                </td>
                              );
                            })}
                          </tr>
                          <tr>
                            <td className="p-2 font-bold text-cyan-300">عدد البطاريات</td>
                            {comparisonOffers.map((o) => {
                              const bm = normalizeOfferBatteries(o);
                              return (
                                <td key={`bq-${o.id}`} className="p-2 text-center font-mono font-bold text-amber-300">
                                  {bm.totalUnits}
                                </td>
                              );
                            })}
                          </tr>
                          <tr>
                            <td className="p-2 font-bold text-cyan-300">سعة البطارية الواحدة (kWh)</td>
                            {comparisonOffers.map((o) => {
                              const bm = normalizeOfferBatteries(o);
                              return (
                                <td key={`bc-${o.id}`} className="p-2 text-center font-mono text-cyan-300">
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
                            <td className="p-2 font-bold text-emerald-300">إجمالي التخزين (kWh)</td>
                            {comparisonOffers.map((o) => {
                              const bm = normalizeOfferBatteries(o);
                              return (
                                <td key={`bt-${o.id}`} className="p-2 text-center font-mono font-black text-emerald-300">
                                  {bm.totalKwh} kWh
                                </td>
                              );
                            })}
                          </tr>
                          <tr>
                            <td className="p-2 font-bold text-amber-400">السعر النهائي للعميل</td>
                            {comparisonOffers.map((o) => (
                              <td key={`fp-${o.id}`} className="p-2 text-center font-mono font-black text-amber-300">
                                {formatMoney(o.finalPriceIls)}
                                {o.batteryKwh > 0 && (
                                  <div className="text-[10px] font-normal text-cyan-300">
                                    {formatMoney(o.pricePerKwhIls || Math.round(o.finalPriceIls / o.batteryKwh))}/kWh
                                  </div>
                                )}
                              </td>
                            ))}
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
