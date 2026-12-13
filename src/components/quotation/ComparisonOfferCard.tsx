import React, { useMemo, useState } from 'react';
import {
  BatteryCharging,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Minus,
  Plus,
  Star,
  Sun,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  ComparisonBatteryEntry,
  ComparisonExtraItem,
  PricingMethod,
  Product,
  QuotationComparisonOffer,
} from '../../types';
import { PRICING_RULE_SOURCE_LABELS } from '../../services/pricingEngine';
import {
  BMS_SELL_PRICE_ILS,
  normalizeOfferBatteries,
  parseBatteryCapacityFromProduct,
  parseBatteryVoltageTypeFromProduct,
  parseInverterKwFromProduct,
  parseInverterPhaseFromProduct,
  parsePanelWattageFromProduct,
  recalculateSolarOption,
  resolveLiveProductSellingPrice,
} from '../../services/quotationWorkflow';

interface ComparisonOfferCardProps {
  offer: QuotationComparisonOffer;
  index: number;
  products: Product[];
  kwhTariffIls: number;
  canViewFinancials: boolean;
  formatMoney: (ils: number) => string;
  defaultExpanded?: boolean;
  onUpdate: (updatedOffer: QuotationComparisonOffer) => void;
  onClone: () => void;
  onMarkRecommended: () => void;
  onRemove: () => void;
}

export const ComparisonOfferCard: React.FC<ComparisonOfferCardProps> = ({
  offer,
  index,
  products,
  kwhTariffIls,
  canViewFinancials,
  formatMoney,
  defaultExpanded = false,
  onUpdate,
  onClone,
  onMarkRecommended,
  onRemove,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);

  const computed = useMemo(
    () => recalculateSolarOption(offer, products, { kwhTariffIls }),
    [offer, products, kwhTariffIls]
  );

  const batMeta = useMemo(() => normalizeOfferBatteries(computed), [computed]);

  const panelProducts = useMemo(
    () => products.filter((p) => p.category === 'panels'),
    [products]
  );
  const inverterProducts = useMemo(
    () => products.filter((p) => p.category === 'inverters'),
    [products]
  );
  const batteryProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          p.category === 'batteries' &&
          !/bms/i.test(`${p.name} ${p.model || ''}`) &&
          p.id !== 'mts-bat-bms-hv'
      ),
    [products]
  );
  const accessoryProducts = useMemo(
    () =>
      products.filter((p) =>
        ['breakers', 'cables', 'accessories', 'mounting'].includes(p.category)
      ),
    [products]
  );

  const commitPatch = (
    patch: Partial<QuotationComparisonOffer>,
    hints: Parameters<typeof recalculateSolarOption>[2] = { editedField: 'components' }
  ) => {
    const next = recalculateSolarOption(
      { ...computed, ...patch },
      products,
      { ...hints, kwhTariffIls }
    );
    onUpdate(next);
  };

  const handleSelectPanelProduct = (productId: string) => {
    const prod = panelProducts.find((p) => p.id === productId);
    if (!prod) return;
    const watt = parsePanelWattageFromProduct(prod, computed.panelPowerW || 620);
    const price = resolveLiveProductSellingPrice(products, prod.id, Number(prod.sellingPrice) || 385);
    commitPatch({
      panelProductId: prod.id,
      panelBrand: prod.brand || prod.name,
      panelModel: prod.model || `${watt}W`,
      panelPowerW: watt,
      panelUnitPriceIls: price,
    });
  };

  const handleSelectInverterProduct = (productId: string) => {
    const prod = inverterProducts.find((p) => p.id === productId);
    if (!prod) return;
    const kw = parseInverterKwFromProduct(prod, computed.inverterPowerKw || 10);
    const phase = parseInverterPhaseFromProduct(prod);
    const price = resolveLiveProductSellingPrice(products, prod.id, Number(prod.sellingPrice) || 6900);
    commitPatch({
      inverterProductId: prod.id,
      inverterBrand: prod.brand || 'Deye',
      inverterModel: prod.model || prod.name,
      inverterPowerKw: kw,
      inverterLabel: `${prod.brand || 'Deye'} ${prod.model || prod.name}`.trim(),
      phaseType: phase,
      inverterUnitPriceIls: price,
    });
  };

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

  const handleSelectBatteryEntryProduct = (entryIdx: number, productId: string) => {
    const prod = batteryProducts.find((p) => p.id === productId);
    if (!prod) return;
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
      batteryProducts.find((p) => !batMeta.entries.some((e) => e.productId === p.id)) ||
      batteryProducts[0];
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

  const handleAddExtraItem = (productId?: string) => {
    const prod = productId ? products.find((p) => p.id === productId) : undefined;
    const newItem: ComparisonExtraItem = prod
      ? {
          id: `ext-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          productId: prod.id,
          name: `${prod.brand ? `${prod.brand} ` : ''}${prod.name}`.trim(),
          category: (['breakers', 'cables', 'mounting', 'accessories'].includes(prod.category)
            ? prod.category
            : 'accessories') as ComparisonExtraItem['category'],
          quantity: 1,
          unitPriceIls: resolveLiveProductSellingPrice(products, prod.id, Number(prod.sellingPrice) || 0),
        }
      : {
          id: `ext-${Date.now()}-${Math.floor(Math.random() * 999)}`,
          name: 'قاطع حماية / كوابل إضافية',
          category: 'breakers',
          quantity: 1,
          unitPriceIls: 250,
        };
    commitPatch({
      customExtraItems: [...(computed.customExtraItems || []), newItem],
    });
  };

  return (
    <div
      className={`rounded-2xl border transition-all text-xs ${
        computed.isRecommended
          ? 'bg-amber-500/10 border-amber-500/55 shadow-lg shadow-amber-500/5'
          : 'bg-slate-900/90 border-slate-800'
      }`}
    >
      {/* Header Row */}
      <div className="p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
            <span className="px-2 py-0.5 rounded-md bg-slate-950 border border-slate-700 text-[10px] font-mono text-slate-400">
              #{index + 1}
            </span>
            <input
              type="text"
              value={computed.label}
              onChange={(e) => commitPatch({ label: e.target.value })}
              aria-label="تسمية الخيار"
              className="w-24 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-amber-300 font-bold text-[11px]"
            />
            <input
              type="text"
              value={computed.title}
              onChange={(e) => commitPatch({ title: e.target.value })}
              aria-label="عنوان النظام"
              className="flex-1 min-w-[180px] bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-bold text-[11px]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border transition ${
                expanded
                  ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                  : 'bg-slate-950 text-slate-200 border-slate-700 hover:border-sky-500/40'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>{expanded ? 'إخفاء التفاصيل' : 'المكونات والتسعير'}</span>
              {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={onClone}
              title="تكرار هذا الخيار وتعديله بشكل مستقل"
              className="px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1"
            >
              <Copy className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">تكرار</span>
            </button>

            <button
              type="button"
              onClick={onMarkRecommended}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 border ${
                computed.isRecommended
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-slate-950 text-slate-400 border-slate-700 hover:text-amber-300'
              }`}
            >
              <Star className="w-3.5 h-3.5" />
              <span>{computed.isRecommended ? 'موصى به' : 'توصية'}</span>
            </button>

            <button
              type="button"
              onClick={onRemove}
              className="p-1.5 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 border border-rose-500/20"
              title="حذف الخيار"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Always-visible Equipment + Mandatory Battery Qty × Capacity Banner */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-stretch">
          {/* Solar & Inverter Badge */}
          <div className="md:col-span-4 bg-slate-950/75 border border-slate-800 rounded-xl p-2.5 flex flex-col justify-between gap-1">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-400 flex items-center gap-1">
                <Sun className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                الألواح:
              </span>
              <span className="font-bold text-slate-100 font-mono">
                {computed.panelCount} × {computed.panelPowerW}W ={' '}
                <span className="text-emerald-300">{computed.capacityKw} kWp</span>
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-400 flex items-center gap-1">
                <Cpu className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                الانفيرتر:
              </span>
              <span className="font-bold text-slate-200 truncate max-w-[200px]" title={computed.inverterLabel}>
                {computed.inverterLabel} ({computed.phaseType === '3-Phase' ? '3 فاز' : '1 فاز'})
              </span>
            </div>
          </div>

          {/* Mandatory Battery Manufacturer + Quantity × Capacity per Battery + Total kWh */}
          <div className="md:col-span-5 bg-slate-950/85 border border-cyan-500/25 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-cyan-300 flex items-center gap-1">
                <BatteryCharging className="w-3.5 h-3.5 shrink-0" />
                <span>البطاريات والتخزين</span>
              </span>
              <span className="text-[11px] font-black font-mono text-emerald-300">
                الإجمالي: {batMeta.totalKwh} kWh
              </span>
            </div>

            {batMeta.entries.length === 0 ? (
              <div className="text-[11px] text-slate-400 flex items-center justify-between">
                <span>بدون بطاريات تخزين (On-Grid)</span>
                <button
                  type="button"
                  onClick={handleAddBatteryModel}
                  className="text-[10px] font-bold text-cyan-300 hover:underline"
                >
                  + إضافة بطارية
                </button>
              </div>
            ) : (
              <div className="space-y-1">
                {batMeta.entries.map((bat, bIdx) => (
                  <div
                    key={bat.id}
                    className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] bg-slate-900/90 border border-slate-800 rounded-lg px-2 py-1"
                  >
                    <div className="truncate max-w-[175px]" title={`${bat.brand} ${bat.model}`}>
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
                        className="w-5 h-5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
                        aria-label="تقليل عدد البطاريات"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="font-black text-amber-300 min-w-[20px] text-center">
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
                        className="w-5 h-5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center"
                        aria-label="زيادة عدد البطاريات"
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

          {/* Direct Final Price & Synchronized Financial Summary */}
          <div className="md:col-span-3 bg-slate-950/90 border border-amber-500/35 rounded-xl p-2.5 flex flex-col justify-between gap-1.5">
            <div>
              <label className="block text-[10px] font-bold text-amber-400 mb-0.5">
                السعر النهائي للعميل (₪)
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
                className="w-full bg-amber-500/10 border border-amber-500/50 rounded-lg px-2 py-1 text-amber-300 font-mono font-black text-sm tabular-nums"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono tabular-nums">
              {canViewFinancials ? (
                <>
                  <span className="text-slate-400">
                    التكلفة: <strong className="text-slate-200">{formatMoney(computed.totalSystemCostIls || 0)}</strong>
                  </span>
                  <span
                    className={`font-bold ${
                      (computed.profitAmountIls || 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    الربح: {formatMoney(computed.profitAmountIls || 0)} (هامش {computed.profitPercentage ?? 0}% · إضافة {computed.markupPercentage ?? 0}%)
                  </span>
                </>
              ) : (
                <span className="text-slate-400">
                  الإنتاج: ≈ {computed.expectedMonthlyKwh.toLocaleString('en-US')} kWh/شهر
                </span>
              )}
              {computed.sellingPricePerKwIls ? (
                <span className="text-sky-300">
                  {formatMoney(computed.sellingPricePerKwIls)}/kWp
                </span>
              ) : null}
              {batMeta.totalKwh > 0 && (
                <span className="text-cyan-300">
                  {formatMoney(computed.batterySellingPricePerKwhIls || computed.pricePerKwhIls || 0)}/kWh
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Monthly Production Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-slate-950/60 border border-slate-800/80 rounded-lg px-2.5 py-1.5 text-slate-400">
          <span>
            الإنتاج الشهري والتوفير المتوقع:{' '}
            <strong className="font-mono text-emerald-300 tabular-nums">
              ≈ {computed.expectedMonthlyKwh.toLocaleString('en-US')} kWh ·{' '}
              {formatMoney(computed.expectedMonthlySavingsIls)}/شهر
            </strong>
          </span>
          {(computed.discountIls || 0) > 0 && computed.beforeDiscountPriceIls && (
            <span className="text-amber-300 font-mono">
              قبل الخصم: {formatMoney(computed.beforeDiscountPriceIls)} (خصم {formatMoney(computed.discountIls || 0)})
            </span>
          )}
        </div>
      </div>

      {/* Expandable Full Component & Dynamic Cost Editor */}
      {expanded && (
        <div className="border-t border-slate-800 bg-slate-950/65 p-3.5 space-y-4 rounded-b-2xl">
          {/* A. Panels & Inverter Selectors */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {/* Panels */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 space-y-2.5">
              <div className="font-bold text-amber-300 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Sun className="w-3.5 h-3.5" />
                  الألواح الشمسية
                </span>
                <span className="font-mono text-[11px] text-emerald-300">
                  {computed.capacityKw} kWp · {formatMoney(computed.panelCount * (computed.panelUnitPriceIls || 0))}
                </span>
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">اختيار من المخزون</label>
                <select
                  value={computed.panelProductId || ''}
                  onChange={(e) => handleSelectPanelProduct(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-[11px]"
                >
                  <option value="">-- اختيار لوح شمسي من الأصناف --</option>
                  {panelProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.brand} {p.model || p.name} ({parsePanelWattageFromProduct(p)}W — {formatMoney(p.sellingPrice)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">عدد الألواح</label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        commitPatch({ panelCount: Math.max(0, computed.panelCount - 1) })
                      }
                      className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <input
                      type="number"
                      min={0}
                      value={computed.panelCount}
                      onChange={(e) =>
                        commitPatch({ panelCount: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono text-center"
                    />
                    <button
                      type="button"
                      onClick={() => commitPatch({ panelCount: computed.panelCount + 1 })}
                      className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">قدرة اللوح (W)</label>
                  <input
                    type="number"
                    min={100}
                    value={computed.panelPowerW}
                    onChange={(e) =>
                      commitPatch({ panelPowerW: Math.max(100, Number(e.target.value) || 620) })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">سعر اللوح (₪)</label>
                  <input
                    type="number"
                    min={0}
                    value={computed.panelUnitPriceIls ?? 0}
                    onChange={(e) =>
                      commitPatch({ panelUnitPriceIls: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Inverter */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 space-y-2.5">
              <div className="font-bold text-sky-300 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5" />
                  الانفيرتر والشبكة
                </span>
                <span className="font-mono text-[11px] text-sky-300">
                  {formatMoney((computed.inverterQty || 1) * (computed.inverterUnitPriceIls || 0))}
                </span>
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">اختيار من المخزون</label>
                <select
                  value={computed.inverterProductId || ''}
                  onChange={(e) => handleSelectInverterProduct(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-[11px]"
                >
                  <option value="">-- اختيار انفيرتر من الأصناف --</option>
                  {inverterProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.brand} {p.model || p.name} — {formatMoney(p.sellingPrice)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">نوع النظام</label>
                  <select
                    value={computed.systemType}
                    onChange={(e) =>
                      commitPatch({
                        systemType: e.target.value as QuotationComparisonOffer['systemType'],
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white"
                  >
                    <option value="Hybrid">Hybrid</option>
                    <option value="On-Grid">On-Grid</option>
                    <option value="Off-Grid">Off-Grid</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">الفاز</label>
                  <select
                    value={computed.phaseType}
                    onChange={(e) =>
                      commitPatch({ phaseType: e.target.value as '1-Phase' | '3-Phase' })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white"
                  >
                    <option value="1-Phase">1 فاز</option>
                    <option value="3-Phase">3 فاز</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">الكمية</label>
                  <input
                    type="number"
                    min={0}
                    value={computed.inverterQty ?? 1}
                    onChange={(e) =>
                      commitPatch({ inverterQty: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">سعر الانفيرتر (₪)</label>
                  <input
                    type="number"
                    min={0}
                    value={computed.inverterUnitPriceIls ?? 0}
                    onChange={(e) =>
                      commitPatch({ inverterUnitPriceIls: Math.max(0, Number(e.target.value) || 0) })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* B. Batteries Configuration (Mandatory Separate Qty & Capacity + Multi-Battery) */}
          <div className="bg-slate-900/80 border border-cyan-500/30 rounded-xl p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-cyan-300 flex items-center gap-1.5">
                <BatteryCharging className="w-4 h-4" />
                <span>تكوين البطاريات (الشركة والموديل · العدد · السعة لكل بطارية · الإجمالي)</span>
              </div>
              <div className="flex items-center gap-2">
                {batMeta.entries.length > 0 && (
                  <button
                    type="button"
                    onClick={() => updateBatteryEntries([])}
                    className="px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-slate-300 hover:text-rose-300 text-[10px] font-bold"
                  >
                    بدون بطاريات
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddBatteryModel}
                  className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-[11px] font-bold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة موديل بطارية</span>
                </button>
              </div>
            </div>

            {batMeta.entries.length === 0 ? (
              <div className="text-[11px] text-slate-400 py-2">
                النظام مضبوط حالياً بدون بطاريات تخزين (0 بطارية · 0 kWh). اضغط «إضافة موديل بطارية» لإضافة بطاريات.
              </div>
            ) : (
              <div className="space-y-2">
                {batMeta.entries.map((bat, bIdx) => (
                  <div
                    key={bat.id}
                    className="bg-slate-950/90 border border-slate-800 rounded-xl p-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-end"
                  >
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] text-slate-400 mb-1">
                        موديل البطارية (من المخزون)
                      </label>
                      <select
                        value={bat.productId || ''}
                        onChange={(e) => handleSelectBatteryEntryProduct(bIdx, e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white text-[11px]"
                      >
                        <option value="">
                          {bat.brand} {bat.model} (مخصص)
                        </option>
                        {batteryProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.brand} {p.model || p.name} ({parseBatteryCapacityFromProduct(p)} kWh —{' '}
                            {formatMoney(p.sellingPrice)})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-slate-400 mb-1">عدد البطاريات</label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            const nextQty = Math.max(1, bat.quantity - 1);
                            updateBatteryEntries(
                              batMeta.entries.map((e, i) => (i === bIdx ? { ...e, quantity: nextQty } : e))
                            );
                          }}
                          className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          value={bat.quantity}
                          onChange={(e) => {
                            const q = Math.max(1, Number(e.target.value) || 1);
                            updateBatteryEntries(
                              batMeta.entries.map((ev, i) => (i === bIdx ? { ...ev, quantity: q } : ev))
                            );
                          }}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1 text-amber-300 font-mono font-bold text-center"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateBatteryEntries(
                              batMeta.entries.map((e, i) =>
                                i === bIdx ? { ...e, quantity: e.quantity + 1 } : e
                              )
                            )
                          }
                          className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-slate-400 mb-1">
                        سعة البطارية (kWh)
                      </label>
                      <input
                        type="number"
                        step="0.5"
                        min={0.5}
                        value={bat.capacityPerBatteryKwh}
                        onChange={(e) => {
                          const cap = Math.max(0.5, Number(e.target.value) || 5);
                          updateBatteryEntries(
                            batMeta.entries.map((ev, i) =>
                              i === bIdx ? { ...ev, capacityPerBatteryKwh: cap } : ev
                            )
                          );
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-cyan-300 font-mono font-bold"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-slate-400 mb-1">سعر الوحدة (₪)</label>
                      <input
                        type="number"
                        min={0}
                        value={bat.unitPriceIls}
                        onChange={(e) => {
                          const p = Math.max(0, Number(e.target.value) || 0);
                          updateBatteryEntries(
                            batMeta.entries.map((ev, i) => (i === bIdx ? { ...ev, unitPriceIls: p } : ev))
                          );
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                      />
                    </div>

                    <div className="sm:col-span-2 flex items-center justify-between gap-1 bg-slate-900/90 border border-slate-800 rounded-lg px-2 py-1.5">
                      <div className="font-mono text-[10px] leading-tight">
                        <div className="text-emerald-300 font-black">
                          {Number((bat.quantity * bat.capacityPerBatteryKwh).toFixed(1))} kWh
                        </div>
                        <div className="text-slate-400">
                          {formatMoney(bat.quantity * bat.unitPriceIls)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => updateBatteryEntries(batMeta.entries.filter((_, i) => i !== bIdx))}
                        className="p-1 rounded text-rose-400 hover:bg-rose-500/20"
                        title="حذف هذا الموديل"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-[11px]">
              <div className="bg-slate-950/75 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
                <span className="text-slate-400">إجمالي البطاريات والتخزين:</span>
                <span className="font-mono font-black text-emerald-300">{batMeta.qtyCapTextAr}</span>
              </div>
              <div className="bg-slate-950/75 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                <span className="text-slate-400">وحدات BMS HV:</span>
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
                  className="w-16 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-white font-mono text-center"
                />
              </div>
              <div className="bg-slate-950/75 border border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center justify-between">
                <span className="text-slate-400">سعر وحدة BMS (₪):</span>
                <input
                  type="number"
                  min={0}
                  value={computed.bmsUnitPriceIls ?? BMS_SELL_PRICE_ILS}
                  onChange={(e) =>
                    commitPatch({ bmsUnitPriceIls: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-20 bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-white font-mono text-center"
                />
              </div>
            </div>
          </div>

          {/* C. Extra Components & Custom Accessories */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-200">
                مكونات إضافية (قواطع، كوابل، هياكل، إكسسوارات)
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {accessoryProducts.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      if (e.target.value) handleAddExtraItem(e.target.value);
                    }}
                    className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-slate-200"
                  >
                    <option value="">+ إضافة صنف من المخزون...</option>
                    {accessoryProducts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {formatMoney(p.sellingPrice)}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  onClick={() => handleAddExtraItem()}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-[11px] font-bold flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  <span>بند مخصص</span>
                </button>
              </div>
            </div>

            {(computed.customExtraItems || []).length > 0 && (
              <div className="space-y-1.5">
                {(computed.customExtraItems || []).map((item, eIdx) => (
                  <div
                    key={item.id}
                    className="grid grid-cols-12 gap-2 items-center bg-slate-950 border border-slate-800 rounded-lg p-2"
                  >
                    <input
                      type="text"
                      value={item.name}
                      onChange={(e) =>
                        commitPatch({
                          customExtraItems: (computed.customExtraItems || []).map((it, i) =>
                            i === eIdx ? { ...it, name: e.target.value } : it
                          ),
                        })
                      }
                      className="col-span-5 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white text-[11px]"
                    />
                    <div className="col-span-2 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          commitPatch({
                            customExtraItems: (computed.customExtraItems || []).map((it, i) =>
                              i === eIdx ? { ...it, quantity: Math.max(1, it.quantity - 1) } : it
                            ),
                          })
                        }
                        className="w-6 h-6 rounded bg-slate-800 text-white flex items-center justify-center"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="font-mono text-white min-w-[20px] text-center">{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() =>
                          commitPatch({
                            customExtraItems: (computed.customExtraItems || []).map((it, i) =>
                              i === eIdx ? { ...it, quantity: it.quantity + 1 } : it
                            ),
                          })
                        }
                        className="w-6 h-6 rounded bg-slate-800 text-white flex items-center justify-center"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <input
                      type="number"
                      min={0}
                      value={item.unitPriceIls}
                      onChange={(e) =>
                        commitPatch({
                          customExtraItems: (computed.customExtraItems || []).map((it, i) =>
                            i === eIdx
                              ? { ...it, unitPriceIls: Math.max(0, Number(e.target.value) || 0) }
                              : it
                          ),
                        })
                      }
                      className="col-span-2 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-white font-mono text-[11px]"
                    />
                    <div className="col-span-2 font-mono font-bold text-emerald-300 text-left">
                      {formatMoney(item.quantity * item.unitPriceIls)}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        commitPatch({
                          customExtraItems: (computed.customExtraItems || []).filter((_, i) => i !== eIdx),
                        })
                      }
                      className="col-span-1 p-1 rounded text-rose-400 hover:bg-rose-500/20 justify-self-end"
                      title="حذف البند"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* D. All 10 Synchronized Pricing Metrics */}
          <div className="bg-slate-900/90 border border-amber-500/25 rounded-xl p-3 space-y-2.5">
            <div className="font-bold text-amber-300 flex items-center justify-between">
              <span>التكاليف والتسعير الديناميكي للخيار (يتحدث فورياً مع أي تعديل)</span>
              {canViewFinancials && (
                <span className="font-mono text-[11px] text-emerald-300">
                  التكلفة الكلية: {formatMoney(computed.totalSystemCostIls || 0)} · الربح:{' '}
                  {formatMoney(computed.profitAmountIls || 0)} ({computed.profitPercentage ?? 0}%)
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">1. تكلفة المواد (تلقائي)</label>
                <div className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 font-mono font-bold text-slate-200">
                  {formatMoney(computed.materialsCostIls || 0)}
                </div>
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">2. الحديد والهياكل (₪)</label>
                <input
                  type="number"
                  min={0}
                  value={computed.ironAndMountingCostIls || 0}
                  onChange={(e) =>
                    commitPatch({
                      ironAndMountingCostIls: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">3. القواطع والحماية (₪)</label>
                <input
                  type="number"
                  min={0}
                  value={computed.breakersAndAccessoriesCostIls || 0}
                  onChange={(e) =>
                    commitPatch({
                      breakersAndAccessoriesCostIls: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">4. الكوابل (₪)</label>
                <input
                  type="number"
                  min={0}
                  value={computed.cablesCostIls || 0}
                  onChange={(e) =>
                    commitPatch({ cablesCostIls: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">5. التركيب والعمالة (₪)</label>
                <input
                  type="number"
                  min={0}
                  value={computed.installationAndLaborCostIls || 0}
                  onChange={(e) =>
                    commitPatch({
                      installationAndLaborCostIls: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">6. تكاليف إضافية ونقل (₪)</label>
                <input
                  type="number"
                  min={0}
                  value={computed.additionalCostsIls || 0}
                  onChange={(e) =>
                    commitPatch({ additionalCostsIls: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">7. الخصم (₪)</label>
                <input
                  type="number"
                  min={0}
                  value={computed.discountIls || 0}
                  onChange={(e) =>
                    commitPatch(
                      {},
                      {
                        editedField: 'discount',
                        targetDiscountIls: Math.max(0, Number(e.target.value) || 0),
                      }
                    )
                  }
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-rose-300 font-mono"
                />
              </div>
              {canViewFinancials && (
                <div>
                  <label className="block text-[10px] text-emerald-400 mb-1 font-bold">
                    8. صافي الربح (₪)
                  </label>
                  <input
                    type="number"
                    value={computed.profitAmountIls ?? 0}
                    onChange={(e) =>
                      commitPatch(
                        {},
                        {
                          editedField: 'profit',
                          targetProfitAmountIls: Number(e.target.value) || 0,
                        }
                      )
                    }
                    className="w-full bg-slate-950 border border-emerald-500/40 rounded-lg px-2 py-1.5 text-emerald-300 font-mono font-bold"
                  />
                </div>
              )}
              <div>
                <label className="block text-[10px] text-amber-400 mb-1 font-bold">
                  9. السعر النهائي للعميل (₪)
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
                  className="w-full bg-amber-500/15 border border-amber-500/60 rounded-lg px-2 py-1.5 text-amber-300 font-mono font-black"
                />
              </div>
              <div>
                <label className="block text-[10px] text-cyan-300 mb-1">10. السعر لكل kWh</label>
                <div className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 font-mono font-bold text-cyan-300">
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
                    تسعير الخيار حسب القاعدة ({PRICING_RULE_SOURCE_LABELS[computed.appliedPricingRuleSource || 'company_default']?.ar})
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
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
                      className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white text-[10px]"
                    >
                      <option value="margin">Margin (هامش الربح)</option>
                      <option value="markup">Markup (إضافة على التكلفة)</option>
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
                      className="w-16 bg-slate-900 border border-slate-700 rounded-lg px-1.5 py-1 text-amber-300 font-mono text-center text-[10px]"
                    />
                    <span className="text-[10px] text-slate-400">%</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[10px] font-mono tabular-nums">
                  <div className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1">
                    <span className="text-slate-400 font-sans block">تكلفة/kWp</span>
                    <strong className="text-slate-200">{formatMoney(computed.costPerKwIls || 0)}</strong>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1">
                    <span className="text-slate-400 font-sans block">سعر بيع/kWp</span>
                    <strong className="text-sky-300">{formatMoney(computed.sellingPricePerKwIls || 0)}</strong>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1">
                    <span className="text-slate-400 font-sans block">تكلفة بطارية/kWh</span>
                    <strong className="text-slate-200">{formatMoney(computed.batteryCostPerKwhIls || 0)}</strong>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1">
                    <span className="text-slate-400 font-sans block">الحد الأدنى للبيع</span>
                    <strong className="text-amber-300">{formatMoney(computed.minSellingPriceIls || 0)}</strong>
                  </div>
                  <div className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-1">
                    <span className="text-slate-400 font-sans block">هامش / إضافة</span>
                    <strong className="text-emerald-300">
                      {computed.profitPercentage ?? 0}% / {computed.markupPercentage ?? 0}%
                    </strong>
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">الكفالة</label>
                <input
                  type="text"
                  value={computed.warrantySummary}
                  onChange={(e) => commitPatch({ warrantySummary: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-[11px]"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-400 mb-1">ملخص المواصفات الرئيسية بالتقرير</label>
                <input
                  type="text"
                  value={computed.keySpecsSummary || ''}
                  onChange={(e) => commitPatch({ keySpecsSummary: e.target.value })}
                  placeholder="مثال: منظومة هجينة 3 فاز مع حماية متكاملة وتخزين ليلي"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-[11px]"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
