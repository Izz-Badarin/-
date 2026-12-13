import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BatteryCharging,
  BookmarkPlus,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  HelpCircle,
  Lock,
  Minus,
  Plus,
  RotateCcw,
  ShieldAlert,
  Square,
  Star,
  Sun,
  Trash2,
  Unlock,
  Wrench,
} from 'lucide-react';
import {
  CompanyPricingSettings,
  ComparisonBatteryEntry,
  ComparisonComponentLockKey,
  ComparisonInverterEntry,
  ComparisonPanelEntry,
  EnergySettings,
  PricingMethod,
  Product,
  QuotationComparisonOffer,
} from '../../types';
import { PRICING_RULE_SOURCE_LABELS } from '../../services/pricingEngine';
import {
  BMS_SELL_PRICE_ILS,
  normalizeOfferBatteries,
  normalizeOfferInverters,
  normalizeOfferPanels,
  parseBatteryCapacityFromProduct,
  parseBatteryVoltageTypeFromProduct,
  parseInverterKwFromProduct,
  parseInverterPhaseFromProduct,
  parsePanelWattageFromProduct,
  recalculateSolarOption,
  resolveLiveProductSellingPrice,
} from '../../services/quotationWorkflow';
import { restoreOfferTechnicalName, syncOfferNames } from '../../services/systemNamingEngine';
import { validateSolarOfferConfiguration } from '../../services/compatibilityValidator';
import { generateDynamicSolarPreset } from '../../services/presetGenerator';
import { SearchableEquipmentPicker } from './SearchableEquipmentPicker';
import { BosComponentsEditor } from './BosComponentsEditor';
import { StockReplacementPopover } from './StockReplacementPopover';
import { useAppSettings } from '../../contexts/SettingsContext';

interface ComparisonOfferCardProps {
  offer: QuotationComparisonOffer;
  index: number;
  products: Product[];
  reservedByProductId?: Record<string, number>;
  energySettings?: EnergySettings;
  pricingConfig?: CompanyPricingSettings;
  kwhTariffIls: number;
  taxMode?: 'exclusive' | 'inclusive' | 'none';
  vatRatePercent?: number;
  minAllowedMarginPercent?: number;
  canChangePricingMethod?: boolean;
  canViewFinancials: boolean;
  formatMoney: (ils: number) => string;
  defaultExpanded?: boolean;
  lang?: 'ar' | 'en';
  selectedForBulk?: boolean;
  onToggleBulkSelect?: () => void;
  isBaseline?: boolean;
  onSetBaseline?: () => void;
  onSaveAsTemplate?: () => void;
  baselineDeltas?: {
    priceDeltaVsBaselineIls?: number;
    profitDeltaVsBaselineIls?: number;
    kwhDeltaVsBaseline?: number;
    kwpDeltaVsBaseline?: number;
  };
  onUpdate: (updatedOffer: QuotationComparisonOffer) => void;
  onClone: () => void;
  onMarkRecommended: () => void;
  onRemove: () => void;
}

export const ComparisonOfferCard: React.FC<ComparisonOfferCardProps> = ({
  offer,
  index,
  products,
  reservedByProductId = {},
  energySettings,
  pricingConfig,
  kwhTariffIls,
  taxMode = 'none',
  vatRatePercent = 16,
  minAllowedMarginPercent,
  canChangePricingMethod = true,
  canViewFinancials,
  formatMoney,
  defaultExpanded = true,
  lang = 'ar',
  selectedForBulk = false,
  onToggleBulkSelect,
  isBaseline = false,
  onSetBaseline,
  onSaveAsTemplate,
  baselineDeltas,
  onUpdate,
  onClone,
  onMarkRecommended,
  onRemove,
}) => {
  const { uiLang } = useAppSettings();
  const uiIsEn = uiLang === 'en';
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [replacingIssueId, setReplacingIssueId] = useState<string | null>(null);

  const computed = useMemo(() => {
    const recalc = recalculateSolarOption(offer, products, {
      kwhTariffIls,
      taxMode,
      vatRatePercent,
      minAllowedMarginPercent,
    });
    const named = syncOfferNames(recalc, lang);
    named.validationReport = validateSolarOfferConfiguration(
      named,
      products,
      energySettings,
      reservedByProductId
    );
    return named;
  }, [
    offer,
    products,
    kwhTariffIls,
    taxMode,
    vatRatePercent,
    minAllowedMarginPercent,
    lang,
    energySettings,
    reservedByProductId,
  ]);

  const panelEntries = useMemo(() => normalizeOfferPanels(computed), [computed]);
  const inverterEntries = useMemo(() => normalizeOfferInverters(computed), [computed]);
  const batMeta = useMemo(() => normalizeOfferBatteries(computed), [computed]);

  const totalInvKw = useMemo(
    () =>
      Number(
        inverterEntries.reduce((s, inv) => s + inv.quantity * inv.powerKw, 0).toFixed(2)
      ) ||
      Number(computed.inverterPowerKw || 0),
    [inverterEntries, computed.inverterPowerKw]
  );

  const locks = useMemo(() => new Set(computed.lockedComponents || []), [computed.lockedComponents]);

  const toggleLock = (key: ComparisonComponentLockKey) => {
    const nextLocks = new Set(locks);
    if (nextLocks.has(key)) nextLocks.delete(key);
    else nextLocks.add(key);
    commitPatch({ lockedComponents: Array.from(nextLocks) });
  };

  const commitPatch = (
    patch: Partial<QuotationComparisonOffer>,
    hints: Parameters<typeof recalculateSolarOption>[2] = { editedField: 'components' }
  ) => {
    const nextRecalc = recalculateSolarOption(
      { ...computed, ...patch },
      products,
      {
        ...hints,
        kwhTariffIls,
        taxMode,
        vatRatePercent,
        minAllowedMarginPercent,
      }
    );
    const named = syncOfferNames(nextRecalc, lang);
    named.validationReport = validateSolarOfferConfiguration(
      named,
      products,
      energySettings,
      reservedByProductId
    );
    onUpdate(named);
  };

  // Multi-panel actions
  const updatePanelEntries = (nextPanels: ComparisonPanelEntry[]) => {
    const first = nextPanels[0];
    commitPatch({
      panels: nextPanels,
      panelProductId: first?.productId,
      panelBrand: first?.brand || '',
      panelModel: first?.model || '',
      panelPowerW: first?.powerW || 620,
      panelCount: nextPanels.reduce((s, p) => s + p.quantity, 0),
      panelUnitPriceIls: first?.unitPriceIls || 0,
    });
  };

  const handleSelectPanelEntryProduct = (entryIdx: number, prod: Product) => {
    const watt = parsePanelWattageFromProduct(prod, 620);
    const price = resolveLiveProductSellingPrice(products, prod.id, Number(prod.sellingPrice) || 385);
    updatePanelEntries(
      panelEntries.map((entry, idx) =>
        idx === entryIdx
          ? {
              ...entry,
              productId: prod.id,
              brand: prod.brand || prod.name,
              model: prod.model || `${watt}W`,
              powerW: watt,
              unitPriceIls: price,
            }
          : entry
      )
    );
  };

  const handleAddPanelModel = () => {
    const fallbackProd =
      products.find(
        (p) => p.category === 'panels' && p.active !== false && !panelEntries.some((e) => e.productId === p.id)
      ) || products.find((p) => p.category === 'panels');
    const watt = fallbackProd ? parsePanelWattageFromProduct(fallbackProd, 620) : 620;
    const price = fallbackProd
      ? resolveLiveProductSellingPrice(products, fallbackProd.id, Number(fallbackProd.sellingPrice) || 385)
      : 385;
    updatePanelEntries([
      ...panelEntries,
      {
        id: `pan-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        productId: fallbackProd?.id,
        brand: fallbackProd?.brand || 'Jinko',
        model: fallbackProd?.model || `${watt}W`,
        powerW: watt,
        quantity: 2,
        unitPriceIls: price,
      },
    ]);
  };

  // Multi-inverter actions
  const updateInverterEntries = (nextInvs: ComparisonInverterEntry[]) => {
    const first = nextInvs[0];
    const sumKw = Number(nextInvs.reduce((s, inv) => s + inv.quantity * inv.powerKw, 0).toFixed(2));
    const sumQty = nextInvs.reduce((s, inv) => s + inv.quantity, 0);
    const labelStr = nextInvs
      .map((inv) => `${inv.quantity > 1 ? `${inv.quantity}× ` : ''}${inv.brand || ''} ${inv.model}`.trim())
      .join(' + ');
    commitPatch({
      inverters: nextInvs,
      inverterProductId: first?.productId,
      inverterBrand: first?.brand || '',
      inverterModel: first?.model || '',
      inverterPowerKw: sumKw,
      inverterQty: sumQty,
      inverterUnitPriceIls: first?.unitPriceIls || 0,
      inverterLabel: labelStr,
      phaseType: first?.phase || computed.phaseType,
    });
  };

  const handleSelectInverterEntryProduct = (entryIdx: number, prod: Product) => {
    const kw = parseInverterKwFromProduct(prod, 10);
    const phase = parseInverterPhaseFromProduct(prod);
    const price = resolveLiveProductSellingPrice(products, prod.id, Number(prod.sellingPrice) || 6500);
    updateInverterEntries(
      inverterEntries.map((entry, idx) =>
        idx === entryIdx
          ? {
              ...entry,
              productId: prod.id,
              brand: prod.brand || 'Deye',
              model: prod.model || prod.name,
              powerKw: kw,
              unitPriceIls: price,
              phase,
            }
          : entry
      )
    );
  };

  const handleAddInverterModel = () => {
    const fallbackProd =
      products.find((p) => p.category === 'inverters' && p.active !== false) ||
      products.find((p) => p.category === 'inverters');
    const kw = fallbackProd ? parseInverterKwFromProduct(fallbackProd, 10) : 10;
    const phase = fallbackProd ? parseInverterPhaseFromProduct(fallbackProd) : computed.phaseType;
    const price = fallbackProd
      ? resolveLiveProductSellingPrice(products, fallbackProd.id, Number(fallbackProd.sellingPrice) || 6500)
      : 6500;
    updateInverterEntries([
      ...inverterEntries,
      {
        id: `inv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        productId: fallbackProd?.id,
        brand: fallbackProd?.brand || 'Deye',
        model: fallbackProd?.model || fallbackProd?.name || `${kw}kW Inverter`,
        powerKw: kw,
        quantity: 1,
        unitPriceIls: price,
        phase,
      },
    ]);
  };

  // Multi-battery actions
  const updateBatteryEntries = (nextEntries: ComparisonBatteryEntry[]) => {
    const first = nextEntries[0];
    const hasHv = nextEntries.some((b) => b.type === 'High Voltage');
    commitPatch({
      batteryType:
        nextEntries.length === 0 ? 'None' : hasHv ? 'High Voltage' : 'Low Voltage',
      batteries: nextEntries,
      batteryProductId: first?.productId,
      batteryBrand: first?.brand,
      batteryModel: first ? [first.brand, first.model].filter(Boolean).join(' ') : '',
      batteryQuantity: nextEntries.reduce((s, b) => s + b.quantity, 0),
      batteryCapacityKwh: first?.capacityPerBatteryKwh || 0,
      batteryUnitPriceIls: first?.unitPriceIls || 0,
    });
  };

  const handleSelectBatteryEntryProduct = (entryIdx: number, prod: Product) => {
    const capKwh = parseBatteryCapacityFromProduct(prod, 5);
    const vType = parseBatteryVoltageTypeFromProduct(prod);
    const price = resolveLiveProductSellingPrice(products, prod.id, Number(prod.sellingPrice) || 2760);
    const next = batMeta.entries.map((entry, idx) =>
      idx === entryIdx
        ? {
            ...entry,
            productId: prod.id,
            brand: prod.brand || (/lvtopsun/i.test(prod.name) ? 'LVTOPSUN' : 'Deye'),
            model: prod.model || prod.name,
            type: vType,
            capacityPerBatteryKwh: capKwh,
            unitPriceIls: price,
          }
        : entry
    );
    updateBatteryEntries(next);
  };

  const handleAddBatteryModel = () => {
    const fallbackProd =
      products.find(
        (p) =>
          p.category === 'batteries' &&
          p.active !== false &&
          !/bms/i.test(`${p.name} ${p.model || ''}`) &&
          !batMeta.entries.some((e) => e.productId === p.id)
      ) ||
      products.find(
        (p) =>
          p.category === 'batteries' && !/bms/i.test(`${p.name} ${p.model || ''}`)
      );
    const capKwh = fallbackProd ? parseBatteryCapacityFromProduct(fallbackProd, 5) : 5;
    const vType = fallbackProd ? parseBatteryVoltageTypeFromProduct(fallbackProd) : 'Low Voltage';
    const price = fallbackProd
      ? resolveLiveProductSellingPrice(products, fallbackProd.id, Number(fallbackProd.sellingPrice) || 2760)
      : 2760;
    const newEntry: ComparisonBatteryEntry = {
      id: `bat-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      productId: fallbackProd?.id,
      brand: fallbackProd?.brand || 'Deye',
      model: fallbackProd?.model || fallbackProd?.name || 'SE-F5 Pack 5kWh',
      type: vType,
      quantity: 1,
      capacityPerBatteryKwh: capKwh,
      unitPriceIls: price,
    };
    updateBatteryEntries([...batMeta.entries, newEntry]);
  };

  const handleResetToPreset = () => {
    const capKw = computed.presetSourceCapacityKw || Math.max(6, Math.round(totalInvKw || computed.capacityKw || 10));
    const regenerated = generateDynamicSolarPreset({
      capacityKw: capKw,
      topology: computed.systemType,
      products,
      energySettings,
      pricingConfig,
      kwhTariffIls,
      taxMode,
      vatRatePercent,
      reservedByProductId,
      indexNum: index + 1,
      isRecommended: computed.isRecommended,
      preserveLocksFrom: computed,
      lang,
    });
    onUpdate({
      ...regenerated,
      id: computed.id,
      label: computed.label,
    });
  };

  const handleApplyReplacementProduct = (
    component: string,
    oldProductId: string | undefined,
    replacement: Product
  ) => {
    if (component === 'panels') {
      const idx = panelEntries.findIndex((p) => p.productId === oldProductId);
      if (idx >= 0) handleSelectPanelEntryProduct(idx, replacement);
    } else if (component === 'inverter') {
      const idx = inverterEntries.findIndex((inv) => inv.productId === oldProductId);
      if (idx >= 0) handleSelectInverterEntryProduct(idx, replacement);
    } else if (component === 'batteries') {
      const idx = batMeta.entries.findIndex((b) => b.productId === oldProductId);
      if (idx >= 0) handleSelectBatteryEntryProduct(idx, replacement);
    } else if (component === 'bos') {
      const price = resolveLiveProductSellingPrice(products, replacement.id, replacement.sellingPrice || 0);
      commitPatch({
        customExtraItems: (computed.customExtraItems || []).map((it) =>
          it.productId === oldProductId
            ? { ...it, productId: replacement.id, name: `${replacement.brand ? `${replacement.brand} ` : ''}${replacement.name}`.trim(), unitPriceIls: price }
            : it
        ),
      });
    }
    setReplacingIssueId(null);
  };

  const validation = computed.validationReport;
  const validationMeta = useMemo(() => {
    const st = validation?.status || 'valid';
    if (st === 'invalid') {
      return {
        label: uiIsEn ? 'Engineering Conflict' : 'تعارض هندسي',
        cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
        Icon: ShieldAlert,
      };
    }
    if (st === 'warning') {
      return {
        label: uiIsEn
          ? `Warning (${validation?.issues.length || 0})`
          : `تنبيه (${validation?.issues.length || 0})`,
        cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
        Icon: AlertTriangle,
      };
    }
    if (st === 'unverified') {
      return {
        label: uiIsEn ? 'Incomplete Specs' : 'مواصفات غير مكتملة',
        cls: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
        Icon: HelpCircle,
      };
    }
    return {
      label: uiIsEn ? 'Compatible & Ready' : 'متوافق وجاهز',
      cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
      Icon: CheckCircle2,
    };
  }, [validation, uiIsEn]);

  const displayedTechName =
    uiIsEn || lang === 'en'
      ? computed.technicalNameEn || computed.technicalName
      : computed.technicalName;

  return (
    <div
      dir={uiIsEn ? 'ltr' : 'rtl'}
      className={`rounded-2xl border transition-all text-xs ${
        computed.isRecommended
          ? 'bg-amber-500/10 border-amber-500/55 shadow-lg shadow-amber-500/5'
          : 'bg-slate-900/90 border-slate-800'
      }`}
    >
      {/* Header Row */}
      <div className="p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-[200px]">
            {onToggleBulkSelect && (
              <button
                type="button"
                onClick={onToggleBulkSelect}
                className="min-h-[36px] min-w-[36px] p-1.5 rounded-lg bg-slate-950 border border-slate-700 hover:border-[#2457C5] text-slate-300 flex items-center justify-center"
                title={uiIsEn ? 'Select for bulk edit' : 'تحديد للتعديل الجماعي'}
              >
                {selectedForBulk ? (
                  <CheckSquare className="w-4 h-4 text-[#2457C5]" />
                ) : (
                  <Square className="w-4 h-4 text-slate-500" />
                )}
              </button>
            )}
            <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-700 text-[10px] font-mono text-slate-400">
              #{index + 1}
            </span>
            <input
              type="text"
              value={computed.label}
              onChange={(e) => commitPatch({ label: e.target.value })}
              aria-label={uiIsEn ? 'Option label' : 'تسمية الخيار'}
              className="w-24 min-h-[36px] bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-amber-300 font-bold text-[11px]"
            />
            <div className="flex-1 min-w-[160px] flex items-center gap-1">
              <input
                type="text"
                value={computed.commercialName || computed.title}
                onChange={(e) =>
                  commitPatch({
                    commercialName: e.target.value,
                    title: e.target.value,
                    isCommercialNameCustom: true,
                  })
                }
                aria-label={uiIsEn ? 'Commercial system name' : 'الاسم التجاري للنظام'}
                placeholder={uiIsEn ? 'Commercial option name...' : 'الاسم التجاري للعميل...'}
                className="w-full min-w-0 min-h-[36px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-bold text-[11px]"
              />
              {computed.isCommercialNameCustom && (
                <button
                  type="button"
                  onClick={() => onUpdate(restoreOfferTechnicalName(computed, lang))}
                  title={uiIsEn ? 'Restore auto technical name' : 'استعادة الاسم التقني التلقائي'}
                  className="min-h-[36px] px-2 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-sky-300 text-[10px] font-bold flex items-center gap-1 shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span className="hidden sm:inline">{uiIsEn ? 'Tech' : 'تقني'}</span>
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onSetBaseline && (
              <button
                type="button"
                onClick={onSetBaseline}
                className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-[10px] font-bold border transition ${
                  isBaseline
                    ? 'bg-[#2457C5] text-white border-[#2457C5]'
                    : 'bg-slate-950 text-slate-400 border-slate-700 hover:text-white'
                }`}
                title={uiIsEn ? 'Set as comparison baseline' : 'تعيين هذا الخيار كمرجع للمقارنة'}
              >
                {isBaseline ? (uiIsEn ? 'Baseline' : 'مرجع') : (uiIsEn ? 'Set Baseline' : 'كمقياس')}
              </button>
            )}

            <button
              type="button"
              onClick={handleResetToPreset}
              title={
                uiIsEn
                  ? 'Regenerate option from inventory rules while preserving locked components'
                  : 'إعادة توليد الخيار من قواعد المخزون مع الحفاظ على المكونات المقفلة'
              }
              className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-sky-300 text-[10px] font-bold flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" />
              <span className="hidden sm:inline">{uiIsEn ? 'Smart Preset' : 'توليد ذكي'}</span>
            </button>

            {onSaveAsTemplate && (
              <button
                type="button"
                onClick={onSaveAsTemplate}
                title={uiIsEn ? 'Save option as reusable template' : 'حفظ هذا الخيار كقالب جاهز'}
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-emerald-300 text-[10px] font-bold flex items-center gap-1"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border transition ${
                expanded
                  ? 'bg-[#2457C5]/25 text-sky-200 border-[#2457C5]'
                  : 'bg-slate-950 text-slate-200 border-slate-700 hover:border-sky-500/40'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>
                {expanded
                  ? uiIsEn
                    ? 'Hide Config'
                    : 'إخفاء التفاصيل'
                  : uiIsEn
                    ? 'Components & Pricing'
                    : 'المكونات والتسعير'}
              </span>
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={onClone}
              title={uiIsEn ? 'Clone & customize independently' : 'تكرار هذا الخيار وتعديله بشكل مستقل'}
              className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5 text-amber-400" />
            </button>

            <button
              type="button"
              onClick={onMarkRecommended}
              className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border ${
                computed.isRecommended
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-slate-950 text-slate-400 border-slate-700 hover:text-amber-300'
              }`}
            >
              <Star className="w-3.5 h-3.5" />
              <span>
                {computed.isRecommended
                  ? uiIsEn
                    ? 'Recommended'
                    : 'موصى به'
                  : uiIsEn
                    ? 'Recommend'
                    : 'توصية'}
              </span>
            </button>

            <button
              type="button"
              onClick={onRemove}
              className="min-h-[36px] min-w-[36px] p-1.5 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 border border-rose-500/20 flex items-center justify-center"
              title={uiIsEn ? 'Remove option' : 'حذف الخيار'}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Auto Technical Name + Validation + Baseline Deltas Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/75 border border-slate-800/90 rounded-xl px-2.5 py-1.5 text-[10px]">
          <div className="text-slate-300 truncate max-w-full" title={displayedTechName}>
            <span className="text-sky-400 font-bold me-1">
              {uiIsEn ? 'Technical Name:' : 'الاسم التقني:'}
            </span>
            <span>{displayedTechName}</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {baselineDeltas && !isBaseline && typeof baselineDeltas.priceDeltaVsBaselineIls === 'number' && (
              <span
                className={`px-2 py-0.5 rounded font-mono font-bold border ${
                  baselineDeltas.priceDeltaVsBaselineIls > 0
                    ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
                    : baselineDeltas.priceDeltaVsBaselineIls < 0
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                }`}
              >
                Δ {baselineDeltas.priceDeltaVsBaselineIls > 0 ? '+' : ''}
                {formatMoney(baselineDeltas.priceDeltaVsBaselineIls)}
              </span>
            )}
            {baselineDeltas && !isBaseline && canViewFinancials && typeof baselineDeltas.profitDeltaVsBaselineIls === 'number' && baselineDeltas.profitDeltaVsBaselineIls !== 0 && (
              <span className="px-2 py-0.5 rounded font-mono bg-slate-900 border border-slate-700 text-emerald-300">
                {uiIsEn ? 'Δ Profit ' : 'Δ ربح '}
                {baselineDeltas.profitDeltaVsBaselineIls > 0 ? '+' : ''}
                {formatMoney(baselineDeltas.profitDeltaVsBaselineIls)}
              </span>
            )}
            <button
              type="button"
              onClick={() => setDiagnosticsOpen((v) => !v)}
              className={`px-2 py-0.5 rounded border font-bold flex items-center gap-1 ${validationMeta.cls}`}
            >
              <validationMeta.Icon className="w-3 h-3" />
              <span>{validationMeta.label}</span>
            </button>
          </div>
        </div>

        {/* Preset adjustment notice or expanded diagnostics */}
        {computed.presetAdjustmentNotice && (
          <div className="px-2.5 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-200 text-[10px]">
            {computed.presetAdjustmentNotice}
          </div>
        )}

        {(diagnosticsOpen || (validation && validation.status === 'invalid')) && validation && validation.issues.length > 0 && (
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 space-y-1.5">
            {validation.issues.map((iss) => (
              <div
                key={iss.id}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] border ${
                  iss.severity === 'invalid'
                    ? 'bg-rose-500/10 border-rose-500/35 text-rose-200'
                    : iss.severity === 'warning'
                      ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                      : 'bg-sky-500/10 border-sky-500/35 text-sky-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{uiIsEn ? iss.messageEn : iss.messageAr}</span>
                  {(iss.code === 'insufficient_stock' || iss.code === 'inactive_product') && iss.productId && (
                    <button
                      type="button"
                      onClick={() =>
                        setReplacingIssueId((curr) => (curr === iss.id ? null : iss.id))
                      }
                      className="min-h-[32px] px-2 py-0.5 rounded bg-[#2457C5] hover:bg-[#1e4ab0] text-white font-bold text-[10px] flex items-center gap-1 shrink-0"
                    >
                      <ArrowLeftRight className="w-3 h-3" />
                      <span>{uiIsEn ? 'Find Stock Alternative' : 'بحث عن بديل بالمخزون'}</span>
                    </button>
                  )}
                </div>
                {replacingIssueId === iss.id && (
                  <StockReplacementPopover
                    issue={iss}
                    products={products}
                    reservedByProductId={reservedByProductId}
                    formatMoney={formatMoney}
                    lang={uiLang}
                    onReplace={(rep) => handleApplyReplacementProduct(iss.component, iss.productId, rep)}
                    onClose={() => setReplacingIssueId(null)}
                  />
                )}
              </div>
            ))}
          </div>
        )}

        {/* Always-visible Equipment Summary: Separate Inverter AC kW vs PV DC kWp vs Storage kWh */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-stretch">
          <div className="md:col-span-4 bg-slate-950/75 border border-slate-800 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-400 flex items-center gap-1">
                <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                {uiIsEn ? 'PV Array (DC):' : 'قدرة الألواح PV:'}
              </span>
              <span className="font-bold text-slate-100 font-mono">
                {computed.panelCount} {uiIsEn ? 'panels =' : 'لوح ='}{' '}
                <span className="text-emerald-300">{computed.capacityKw} kWp</span>
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-400 flex items-center gap-1">
                <Cpu className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                {uiIsEn ? 'Inverter (AC):' : 'قدرة العواكس AC:'}
              </span>
              <span className="font-bold text-sky-300 font-mono">
                {totalInvKw} kW · {uiIsEn ? computed.phaseType : computed.phaseType === '3-Phase' ? '3 فاز' : '1 فاز'} · {computed.systemType}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
              <span>{uiIsEn ? 'DC/AC Sizing Ratio:' : 'نسبة التحجيم DC/AC:'}</span>
              <span className="font-mono font-bold text-slate-200">{validation?.dcAcRatio || 0}</span>
            </div>
          </div>

          <div className="md:col-span-5 bg-slate-950/85 border border-cyan-500/25 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-cyan-300 flex items-center gap-1">
                <BatteryCharging className="w-3.5 h-3.5 shrink-0" />
                <span>{uiIsEn ? 'Battery Storage' : 'البطاريات والتخزين'}</span>
              </span>
              <span className="text-[11px] font-black font-mono text-emerald-300">
                {uiIsEn ? 'Total:' : 'الإجمالي:'} {batMeta.totalKwh} kWh
              </span>
            </div>

            {batMeta.entries.length === 0 ? (
              <div className="text-[11px] text-slate-400 flex items-center justify-between gap-2">
                <span>{uiIsEn ? 'Battery-Free Configuration' : 'بدون بطاريات تخزين (Battery-Free)'}</span>
                <button
                  type="button"
                  onClick={handleAddBatteryModel}
                  className="text-[10px] font-bold text-cyan-300 hover:underline shrink-0"
                >
                  {uiIsEn ? '+ Add Battery' : '+ إضافة بطارية'}
                </button>
              </div>
            ) : (
              <div className="space-y-1">
                {batMeta.entries.map((bat, bIdx) => (
                  <div
                    key={bat.id}
                    className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] bg-slate-900/90 border border-slate-800 rounded-lg px-2 py-1"
                  >
                    <div className="truncate max-w-[165px]" title={`${bat.brand} ${bat.model}`}>
                      <span className="font-bold text-white">{bat.brand}</span>{' '}
                      <span className="text-slate-300">{bat.model}</span>
                    </div>
                    <div className="flex items-center gap-1.5 font-mono">
                      <button
                        type="button"
                        onClick={() => {
                          const nextQty = Math.max(0, bat.quantity - 1);
                          if (nextQty === 0) {
                            updateBatteryEntries(batMeta.entries.filter((_, i) => i !== bIdx));
                          } else {
                            updateBatteryEntries(
                              batMeta.entries.map((e, i) => (i === bIdx ? { ...e, quantity: nextQty } : e))
                            );
                          }
                        }}
                        className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="font-black text-amber-300 min-w-[18px] text-center">
                        {bat.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateBatteryEntries(
                            batMeta.entries.map((e, i) =>
                              i === bIdx ? { ...e, quantity: e.quantity + 1 } : e
                            )
                          )
                        }
                        className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <span className="text-slate-400">×</span>
                      <span className="text-cyan-300 font-bold">{bat.capacityPerBatteryKwh} kWh</span>
                      <span className="text-slate-500">=</span>
                      <span className="text-emerald-300 font-black">
                        {Number((bat.quantity * bat.capacityPerBatteryKwh).toFixed(1))} kWh
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="md:col-span-3 bg-slate-950/90 border border-amber-500/35 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
            <div>
              <label className="block text-[10px] font-bold text-amber-400 mb-0.5">
                {uiIsEn ? 'Customer Final Price (₪)' : 'السعر النهائي للعميل (₪)'}
              </label>
              <input
                type="number"
                min={0}
                value={computed.finalPriceIls}
                onChange={(e) =>
                  commitPatch(
                    {},
                    {
                      editedField: 'finalPrice',
                      targetFinalPriceIls: Math.max(0, Number(e.target.value) || 0),
                    }
                  )
                }
                className="w-full min-h-[34px] bg-amber-500/10 border border-amber-500/50 rounded-lg px-2 py-1 text-amber-300 font-mono font-black text-sm tabular-nums"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono tabular-nums">
              {canViewFinancials ? (
                <>
                  <span className="text-slate-400">
                    {uiIsEn ? 'Cost:' : 'التكلفة:'}{' '}
                    <strong className="text-slate-200">{formatMoney(computed.totalSystemCostIls || 0)}</strong>
                  </span>
                  <span
                    className={`font-bold ${
                      (computed.profitAmountIls || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {uiIsEn ? 'Profit:' : 'الربح:'} {formatMoney(computed.profitAmountIls || 0)} ({computed.profitPercentage ?? 0}%)
                  </span>
                </>
              ) : (
                <span className="text-slate-400">
                  {uiIsEn ? 'Yield:' : 'الإنتاج:'} ≈ {computed.expectedMonthlyKwh.toLocaleString('en-US')} kWh/{uiIsEn ? 'mo' : 'شهر'}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Expandable Inline Full Multi-Component & BOS Editor */}
      {expanded && (
        <div className="border-t border-slate-800 bg-slate-950/65 p-3.5 space-y-4 rounded-b-2xl">
          {/* A1. Multi-Panels Array */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-amber-300 flex items-center gap-1.5">
                <Sun className="w-3.5 h-3.5" />
                <span>
                  {uiIsEn
                    ? `Solar Panels (Multi-Model Array) — ${computed.capacityKw} kWp`
                    : `الألواح الشمسية (مصفوفة متعددة الموديلات) — ${computed.capacityKw} kWp`}
                </span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => toggleLock('panels')}
                  className={`min-h-[32px] px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 border ${
                    locks.has('panels')
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                      : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                  title={
                    uiIsEn
                      ? 'Lock panels to prevent changes during bulk edit or preset reset'
                      : 'قفل الألواح لمنع تغييرها عند التعديل الجماعي أو التوليد الذكي'
                  }
                >
                  {locks.has('panels') ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  <span>{locks.has('panels') ? (uiIsEn ? 'Locked' : 'مقفل') : (uiIsEn ? 'Lock' : 'تثبيت')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddPanelModel}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 text-[10px] font-bold flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>{uiIsEn ? 'Add Panel Model' : 'إضافة موديل ألواح'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {panelEntries.map((pan, pIdx) => (
                <div
                  key={pan.id}
                  className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                >
                  <div className="sm:col-span-5">
                    <label className="block text-[10px] text-slate-400 mb-1">
                      {uiIsEn ? 'Select from Inventory' : 'اختيار من المخزون'}
                    </label>
                    <SearchableEquipmentPicker
                      products={products}
                      categories={['panels']}
                      selectedProductId={pan.productId}
                      reservedByProductId={reservedByProductId}
                      formatMoney={formatMoney}
                      compact
                      onSelect={(prod) => handleSelectPanelEntryProduct(pIdx, prod)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] text-slate-400 mb-1">
                      {uiIsEn ? 'Qty' : 'العدد'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={pan.quantity}
                      onChange={(e) =>
                        updatePanelEntries(
                          panelEntries.map((x, i) =>
                            i === pIdx ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x
                          )
                        )
                      }
                      className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-center"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] text-slate-400 mb-1">
                      {uiIsEn ? 'Wattage (W)' : 'القدرة (W)'}
                    </label>
                    <input
                      type="number"
                      min={50}
                      value={pan.powerW}
                      onChange={(e) =>
                        updatePanelEntries(
                          panelEntries.map((x, i) =>
                            i === pIdx ? { ...x, powerW: Math.max(50, Number(e.target.value) || 620) } : x
                          )
                        )
                      }
                      className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-emerald-300 font-mono text-center"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] text-slate-400 mb-1">
                      {uiIsEn ? 'Unit Price (₪)' : 'سعر اللوح (₪)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={pan.unitPriceIls}
                      onChange={(e) =>
                        updatePanelEntries(
                          panelEntries.map((x, i) =>
                            i === pIdx ? { ...x, unitPriceIls: Math.max(0, Number(e.target.value) || 0) } : x
                          )
                        )
                      }
                      className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-center"
                    />
                  </div>
                  <div className="sm:col-span-1 flex items-center justify-end">
                    {panelEntries.length > 1 && (
                      <button
                        type="button"
                        onClick={() => updatePanelEntries(panelEntries.filter((_, i) => i !== pIdx))}
                        className="p-2 rounded text-rose-400 hover:bg-rose-500/20"
                        title={uiIsEn ? 'Remove' : 'حذف'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* A2. Multi-Inverters & Topology */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-sky-300 flex items-center gap-1.5">
                <Cpu className="w-3.5 h-3.5" />
                <span>
                  {uiIsEn
                    ? `Inverters — Total ${totalInvKw} kW AC`
                    : `العواكس (Inverters) — الإجمالي ${totalInvKw} kW AC`}
                </span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={computed.systemType}
                  onChange={(e) =>
                    commitPatch({
                      systemType: e.target.value as QuotationComparisonOffer['systemType'],
                    })
                  }
                  className="min-h-[32px] bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white text-[10px] font-bold"
                >
                  <option value="Hybrid">Hybrid</option>
                  <option value="On-Grid">On-Grid</option>
                  <option value="Off-Grid">Off-Grid</option>
                </select>
                <select
                  value={computed.phaseType}
                  onChange={(e) =>
                    commitPatch({ phaseType: e.target.value as '1-Phase' | '3-Phase' })
                  }
                  className="min-h-[32px] bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white text-[10px] font-bold"
                >
                  <option value="1-Phase">{uiIsEn ? '1-Phase' : '1 فاز'}</option>
                  <option value="3-Phase">{uiIsEn ? '3-Phase' : '3 فاز'}</option>
                </select>
                <button
                  type="button"
                  onClick={() => toggleLock('inverter')}
                  className={`min-h-[32px] px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 border ${
                    locks.has('inverter')
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                      : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  {locks.has('inverter') ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  <span>{locks.has('inverter') ? (uiIsEn ? 'Locked' : 'مقفل') : (uiIsEn ? 'Lock' : 'تثبيت')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleAddInverterModel}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-200 text-[10px] font-bold flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>{uiIsEn ? 'Add Inverter' : 'إضافة عاكس'}</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {inverterEntries.map((inv, invIdx) => (
                <div
                  key={inv.id}
                  className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                >
                  <div className="sm:col-span-5">
                    <label className="block text-[10px] text-slate-400 mb-1">
                      {uiIsEn ? 'Select from Inventory' : 'اختيار من المخزون'}
                    </label>
                    <SearchableEquipmentPicker
                      products={products}
                      categories={['inverters']}
                      selectedProductId={inv.productId}
                      reservedByProductId={reservedByProductId}
                      formatMoney={formatMoney}
                      compact
                      onSelect={(prod) => handleSelectInverterEntryProduct(invIdx, prod)}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] text-slate-400 mb-1">
                      {uiIsEn ? 'Qty' : 'الكمية'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={inv.quantity}
                      onChange={(e) =>
                        updateInverterEntries(
                          inverterEntries.map((x, i) =>
                            i === invIdx ? { ...x, quantity: Math.max(1, Number(e.target.value) || 1) } : x
                          )
                        )
                      }
                      className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-center"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] text-slate-400 mb-1">
                      {uiIsEn ? 'Power (kW)' : 'القدرة (kW)'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="0.5"
                      value={inv.powerKw}
                      onChange={(e) =>
                        updateInverterEntries(
                          inverterEntries.map((x, i) =>
                            i === invIdx ? { ...x, powerKw: Math.max(0.5, Number(e.target.value) || 1) } : x
                          )
                        )
                      }
                      className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-sky-300 font-mono text-center"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] text-slate-400 mb-1">
                      {uiIsEn ? 'Unit Price (₪)' : 'سعر العاكس (₪)'}
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={inv.unitPriceIls}
                      onChange={(e) =>
                        updateInverterEntries(
                          inverterEntries.map((x, i) =>
                            i === invIdx ? { ...x, unitPriceIls: Math.max(0, Number(e.target.value) || 0) } : x
                          )
                        )
                      }
                      className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-center"
                    />
                  </div>
                  <div className="sm:col-span-1 flex items-center justify-end">
                    {inverterEntries.length > 1 && (
                      <button
                        type="button"
                        onClick={() => updateInverterEntries(inverterEntries.filter((_, i) => i !== invIdx))}
                        className="p-2 rounded text-rose-400 hover:bg-rose-500/20"
                        title={uiIsEn ? 'Remove inverter' : 'حذف العاكس'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* B. Batteries Configuration */}
          <div className="bg-slate-900/80 border border-cyan-500/30 rounded-xl p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-cyan-300 flex items-center gap-1.5">
                <BatteryCharging className="w-4 h-4" />
                <span>
                  {uiIsEn
                    ? `Batteries & Storage (${batMeta.qtyCapTextEn})`
                    : `البطاريات والتخزين (${batMeta.qtyCapTextAr})`}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => toggleLock('batteries')}
                  className={`min-h-[32px] px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 border ${
                    locks.has('batteries')
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                      : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  {locks.has('batteries') ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                  <span>{locks.has('batteries') ? (uiIsEn ? 'Locked' : 'مقفل') : (uiIsEn ? 'Lock' : 'تثبيت')}</span>
                </button>
                {batMeta.entries.length > 0 && (
                  <button
                    type="button"
                    onClick={() => updateBatteryEntries([])}
                    className="min-h-[32px] px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-slate-300 hover:text-rose-300 text-[10px] font-bold"
                  >
                    {uiIsEn ? 'Battery-Free' : 'بدون بطاريات'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddBatteryModel}
                  className="min-h-[32px] px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-[10px] font-bold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{uiIsEn ? 'Add Battery' : 'إضافة بطارية'}</span>
                </button>
              </div>
            </div>

            {batMeta.entries.length > 0 && (
              <div className="space-y-2">
                {batMeta.entries.map((bat, bIdx) => (
                  <div
                    key={bat.id}
                    className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                  >
                    <div className="sm:col-span-5">
                      <label className="block text-[10px] text-slate-400 mb-1">
                        {uiIsEn ? 'Battery Model' : 'موديل البطارية'}
                      </label>
                      <SearchableEquipmentPicker
                        products={products}
                        categories={['batteries']}
                        selectedProductId={bat.productId}
                        reservedByProductId={reservedByProductId}
                        formatMoney={formatMoney}
                        compact
                        onSelect={(prod) => handleSelectBatteryEntryProduct(bIdx, prod)}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-slate-400 mb-1">
                        {uiIsEn ? 'Qty' : 'العدد'}
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={bat.quantity}
                        onChange={(e) =>
                          updateBatteryEntries(
                            batMeta.entries.map((ev, i) =>
                              i === bIdx ? { ...ev, quantity: Math.max(1, Number(e.target.value) || 1) } : ev
                            )
                          )
                        }
                        className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-amber-300 font-mono font-bold text-center"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-slate-400 mb-1">
                        {uiIsEn ? 'Unit Cap (kWh)' : 'السعة (kWh)'}
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min={0.5}
                        value={bat.capacityPerBatteryKwh}
                        onChange={(e) =>
                          updateBatteryEntries(
                            batMeta.entries.map((ev, i) =>
                              i === bIdx
                                ? { ...ev, capacityPerBatteryKwh: Math.max(0.5, Number(e.target.value) || 5) }
                                : ev
                            )
                          )
                        }
                        className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-cyan-300 font-mono font-bold text-center"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-slate-400 mb-1">
                        {uiIsEn ? 'Price (₪)' : 'السعر (₪)'}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={bat.unitPriceIls}
                        onChange={(e) =>
                          updateBatteryEntries(
                            batMeta.entries.map((ev, i) =>
                              i === bIdx ? { ...ev, unitPriceIls: Math.max(0, Number(e.target.value) || 0) } : ev
                            )
                          )
                        }
                        className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-center"
                      />
                    </div>
                    <div className="sm:col-span-1 flex items-center justify-end">
                      <button
                        type="button"
                        onClick={() => updateBatteryEntries(batMeta.entries.filter((_, i) => i !== bIdx))}
                        className="p-2 rounded text-rose-400 hover:bg-rose-500/20"
                        title={uiIsEn ? 'Remove' : 'حذف'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px]">
              <div className="bg-slate-950/75 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                <span className="text-slate-400">{uiIsEn ? 'HV BMS Units:' : 'وحدات BMS HV:'}</span>
                <input
                  type="number"
                  min={0}
                  value={computed.bmsCount}
                  onChange={(e) =>
                    commitPatch({
                      bmsCount: Math.max(0, Number(e.target.value) || 0),
                      bmsUnitPriceIls: computed.bmsUnitPriceIls ?? BMS_SELL_PRICE_ILS,
                    })
                  }
                  className="w-16 min-h-[32px] bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-white font-mono text-center"
                />
              </div>
              <div className="bg-slate-950/75 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
                <span className="text-slate-400">{uiIsEn ? 'BMS Unit Price (₪):' : 'سعر وحدة BMS (₪):'}</span>
                <input
                  type="number"
                  min={0}
                  value={computed.bmsUnitPriceIls ?? BMS_SELL_PRICE_ILS}
                  onChange={(e) =>
                    commitPatch({ bmsUnitPriceIls: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-20 min-h-[32px] bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-white font-mono text-center"
                />
              </div>
            </div>
          </div>

          {/* C. Categorized BOS Components + Lock */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => toggleLock('bos')}
                className={`min-h-[32px] px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 border ${
                  locks.has('bos')
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                    : 'bg-slate-950 border-slate-700 text-slate-400 hover:text-white'
                }`}
              >
                {locks.has('bos') ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                <span>
                  {locks.has('bos')
                    ? uiIsEn
                      ? 'BOS Locked'
                      : 'أعمال BOS مقفلة'
                    : uiIsEn
                      ? 'Lock BOS'
                      : 'تثبيت BOS'}
                </span>
              </button>
            </div>
            <BosComponentsEditor
              items={computed.customExtraItems || []}
              products={products}
              reservedByProductId={reservedByProductId}
              formatMoney={formatMoney}
              locked={locks.has('bos')}
              lang={uiLang}
              onChange={(nextItems) => commitPatch({ customExtraItems: nextItems })}
            />
          </div>

          {/* D. All 10 Synchronized Pricing Metrics */}
          <div className="bg-slate-900/90 border border-amber-500/25 rounded-xl p-3 space-y-2.5">
            <div className="font-bold text-amber-300 flex flex-wrap items-center justify-between gap-2">
              <span>{uiIsEn ? 'Dynamic Option Costing & Pricing' : 'التكاليف والتسعير الديناميكي للخيار'}</span>
              {canViewFinancials && (
                <span className="font-mono text-[11px] text-emerald-300">
                  {uiIsEn ? 'Cost:' : 'التكلفة:'} {formatMoney(computed.totalSystemCostIls || 0)} ·{' '}
                  {uiIsEn ? 'Profit:' : 'الربح:'} {formatMoney(computed.profitAmountIls || 0)} ({computed.profitPercentage ?? 0}%)
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  {uiIsEn ? '1. Materials Cost' : '1. تكلفة المواد'}
                </label>
                <div className="min-h-[34px] bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 font-mono font-bold text-slate-200">
                  {formatMoney(computed.materialsCostIls || 0)}
                </div>
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  {uiIsEn ? '2. Iron & Mounting (₪)' : '2. الحديد والهياكل (₪)'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={computed.ironAndMountingCostIls || 0}
                  onChange={(e) =>
                    commitPatch({ ironAndMountingCostIls: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full min-h-[34px] bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  {uiIsEn ? '3. Breakers & Protection (₪)' : '3. القواطع والحماية (₪)'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={computed.breakersAndAccessoriesCostIls || 0}
                  onChange={(e) =>
                    commitPatch({ breakersAndAccessoriesCostIls: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full min-h-[34px] bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  {uiIsEn ? '4. Cables (₪)' : '4. الكوابل (₪)'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={computed.cablesCostIls || 0}
                  onChange={(e) =>
                    commitPatch({ cablesCostIls: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full min-h-[34px] bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  {uiIsEn ? '5. Install & Labor (₪)' : '5. التركيب والعمالة (₪)'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={computed.installationAndLaborCostIls || 0}
                  onChange={(e) =>
                    commitPatch({ installationAndLaborCostIls: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full min-h-[34px] bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  {uiIsEn ? '6. Transport & Extra (₪)' : '6. إضافي ونقل (₪)'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={computed.additionalCostsIls || 0}
                  onChange={(e) =>
                    commitPatch({ additionalCostsIls: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full min-h-[34px] bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  {uiIsEn ? '7. Discount (₪)' : '7. الخصم (₪)'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={computed.discountIls || 0}
                  onChange={(e) =>
                    commitPatch(
                      {},
                      { editedField: 'discount', targetDiscountIls: Math.max(0, Number(e.target.value) || 0) }
                    )
                  }
                  className="w-full min-h-[34px] bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-rose-300 font-mono"
                />
              </div>
              {canViewFinancials && (
                <div>
                  <label className="block text-[10px] text-emerald-400 mb-1 font-bold">
                    {uiIsEn ? '8. Net Profit (₪)' : '8. صافي الربح (₪)'}
                  </label>
                  <input
                    type="number"
                    value={computed.profitAmountIls ?? 0}
                    onChange={(e) =>
                      commitPatch(
                        {},
                        { editedField: 'profit', targetProfitAmountIls: Number(e.target.value) || 0 }
                      )
                    }
                    className="w-full min-h-[34px] bg-slate-950 border border-emerald-500/40 rounded-lg px-2 py-1.5 text-emerald-300 font-mono font-bold"
                  />
                </div>
              )}
              <div>
                <label className="block text-[10px] text-amber-400 mb-1 font-bold">
                  {uiIsEn ? '9. Final Price (₪)' : '9. السعر النهائي (₪)'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={computed.finalPriceIls}
                  onChange={(e) =>
                    commitPatch(
                      {},
                      { editedField: 'finalPrice', targetFinalPriceIls: Math.max(0, Number(e.target.value) || 0) }
                    )
                  }
                  className="w-full min-h-[34px] bg-amber-500/15 border border-amber-500/60 rounded-lg px-2 py-1.5 text-amber-300 font-mono font-black"
                />
              </div>
              <div>
                <label className="block text-[10px] text-cyan-300 mb-1">
                  {uiIsEn ? '10. Price / kWh' : '10. السعر / kWh'}
                </label>
                <div className="min-h-[34px] bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 font-mono font-bold text-cyan-300">
                  {batMeta.totalKwh > 0
                    ? formatMoney(computed.batterySellingPricePerKwhIls || computed.pricePerKwhIls || 0)
                    : '—'}
                </div>
              </div>
            </div>

            {canViewFinancials && (
              <div className="bg-slate-950/90 border border-[#2457C5]/35 rounded-xl p-2.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold text-sky-300">
                    {uiIsEn ? 'Pricing Rule' : 'قاعدة التسعير'} (
                    {PRICING_RULE_SOURCE_LABELS[computed.appliedPricingRuleSource || 'company_default']?.[
                      uiIsEn ? 'en' : 'ar'
                    ]}
                    )
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      disabled={!canChangePricingMethod}
                      value={computed.pricingMethod || 'margin'}
                      onChange={(e) =>
                        commitPatch(
                          {},
                          {
                            editedField: 'pricingRule',
                            pricingMethod: e.target.value as PricingMethod,
                            targetProfitPercent: computed.targetProfitPercent ?? 20,
                          }
                        )
                      }
                      className="min-h-[32px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white text-[10px] disabled:opacity-50"
                    >
                      <option value="margin">{uiIsEn ? 'Margin' : 'Margin (هامش الربح)'}</option>
                      <option value="markup">{uiIsEn ? 'Markup' : 'Markup (إضافة على التكلفة)'}</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      max={95}
                      step="0.5"
                      value={computed.targetProfitPercent ?? 20}
                      onChange={(e) =>
                        commitPatch(
                          {},
                          {
                            editedField: 'pricingRule',
                            pricingMethod: computed.pricingMethod || 'margin',
                            targetProfitPercent: Math.max(0, Number(e.target.value) || 0),
                          }
                        )
                      }
                      className="w-16 min-h-[32px] bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1 text-amber-300 font-mono text-center text-[10px]"
                    />
                    <span className="text-[10px] text-slate-400">%</span>
                  </div>
                </div>
                {(computed.minSellingPriceIls || 0) > 0 &&
                  computed.finalPriceIls < (computed.minSellingPriceIls || 0) && (
                    <div className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[10px] font-bold">
                      {uiIsEn
                        ? `Alert: Final price (${formatMoney(computed.finalPriceIls)}) is below minimum allowed (${formatMoney(computed.minSellingPriceIls || 0)}).`
                        : `تنبيه: السعر النهائي (${formatMoney(computed.finalPriceIls)}) أقل من الحد الأدنى المعتمد (${formatMoney(computed.minSellingPriceIls || 0)}).`}
                    </div>
                  )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  {uiIsEn ? 'Warranty Summary' : 'الكفالة'}
                </label>
                <input
                  type="text"
                  value={computed.warrantySummary}
                  onChange={(e) => commitPatch({ warrantySummary: e.target.value })}
                  className="w-full min-h-[34px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-[11px]"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">
                  {uiIsEn ? 'Report Spec Highlights' : 'ملخص المواصفات بالتقرير'}
                </label>
                <input
                  type="text"
                  value={computed.keySpecsSummary || ''}
                  onChange={(e) => commitPatch({ keySpecsSummary: e.target.value })}
                  placeholder={
                    uiIsEn
                      ? 'e.g. 3-phase hybrid system with full protection & night storage'
                      : 'مثال: منظومة هجينة 3 فاز مع حماية متكاملة وتخزين ليلي'
                  }
                  className="w-full min-h-[34px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-[11px]"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

