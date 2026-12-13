import React, { useMemo, useState } from 'react';
import {
  ContractCurrencyCode,
  LandedCostAllocationMethod,
  LandedCostBreakdown,
  PricingMethod,
  Product,
} from '../../types';
import { useAppSettings } from '../../contexts/SettingsContext';
import {
  computeLandedCostBatchAllocation,
  computeSellingPriceFromCost,
  getCurrencyExchangeRateToIls,
  resolveEffectivePricingRule,
  roundPricingMoney,
} from '../../services/pricingEngine';
import { Calculator, CheckCircle2, Plus, Ship, Trash2, X } from 'lucide-react';

interface BatchLineDraft {
  productId: string;
  quantity: number;
  supplierUnitPrice: number;
  weightKg: number;
  manualExpenseShareIls: number;
}

interface LandedCostCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  onApplyProductsUpdate: (
    updates: Array<{
      product: Product;
      reason: string;
    }>
  ) => void;
}

export const LandedCostCalculatorModal: React.FC<LandedCostCalculatorModalProps> = ({
  isOpen,
  onClose,
  products,
  onApplyProductsUpdate,
}) => {
  const { settings, formatMoney } = useAppSettings();

  const [purchaseCurrency, setPurchaseCurrency] = useState<ContractCurrencyCode>('USD');
  const [exchangeRateToIls, setExchangeRateToIls] = useState<number>(() =>
    getCurrencyExchangeRateToIls('USD', settings)
  );
  const [allocationMethod, setAllocationMethod] =
    useState<LandedCostAllocationMethod>('value');
  const [updateRecommendedSelling, setUpdateRecommendedSelling] = useState(true);
  const [applyMethodToProducts, setApplyMethodToProducts] = useState(false);

  const [internationalShipping, setInternationalShipping] = useState<number>(0);
  const [customsClearance, setCustomsClearance] = useState<number>(0);
  const [localTransport, setLocalTransport] = useState<number>(0);
  const [insurance, setInsurance] = useState<number>(0);
  const [importHandling, setImportHandling] = useState<number>(0);
  const [otherExpense, setOtherExpense] = useState<number>(0);

  const [selectedAddProductId, setSelectedAddProductId] = useState<string>(
    products[0]?.id || ''
  );
  const [lines, setLines] = useState<BatchLineDraft[]>(() =>
    products.slice(0, 3).map((p) => ({
      productId: p.id,
      quantity: Math.max(1, p.stockQty || 10),
      supplierUnitPrice: roundPricingMoney(
        p.supplierPurchasePrice || (p.supplierPrice || p.costPrice || 0) / getCurrencyExchangeRateToIls('USD', settings)
      ),
      weightKg: 25,
      manualExpenseShareIls: 0,
    }))
  );

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const allocationResult = useMemo(() => {
    const batchInputs = lines
      .map((l) => {
        const prod = productMap.get(l.productId);
        if (!prod) return null;
        return {
          id: prod.id,
          name: prod.name,
          quantity: l.quantity,
          supplierUnitPrice: l.supplierUnitPrice,
          weightKg: l.weightKg,
          manualExpenseShareIls: l.manualExpenseShareIls,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    return computeLandedCostBatchAllocation({
      lines: batchInputs,
      expenses: {
        internationalShipping,
        customsClearance,
        localTransport,
        insurance,
        importHandling,
        otherExpense,
      },
      allocationMethod,
      purchaseCurrency,
      exchangeRateToIls,
    });
  }, [
    lines,
    productMap,
    internationalShipping,
    customsClearance,
    localTransport,
    insurance,
    importHandling,
    otherExpense,
    allocationMethod,
    purchaseCurrency,
    exchangeRateToIls,
  ]);

  if (!isOpen) return null;

  const handleCurrencySwitch = (nextCur: ContractCurrencyCode) => {
    setPurchaseCurrency(nextCur);
    setExchangeRateToIls(getCurrencyExchangeRateToIls(nextCur, settings));
  };

  const handleAddLine = () => {
    if (!selectedAddProductId) return;
    if (lines.some((l) => l.productId === selectedAddProductId)) return;
    const prod = productMap.get(selectedAddProductId);
    if (!prod) return;
    const fx = purchaseCurrency === 'ILS' ? 1 : exchangeRateToIls || 1;
    setLines((prev) => [
      ...prev,
      {
        productId: prod.id,
        quantity: Math.max(1, prod.stockQty || 10),
        supplierUnitPrice: roundPricingMoney(
          prod.supplierPurchasePrice || (prod.supplierPrice || prod.costPrice || 0) / fx
        ),
        weightKg: 25,
        manualExpenseShareIls: 0,
      },
    ]);
  };

  const handleApplyToInventory = () => {
    const nowIso = new Date().toISOString();
    const totalBatchQty = Math.max(
      1,
      allocationResult.lines.reduce((s, l) => s + l.quantity, 0)
    );
    const updates = allocationResult.lines
      .map((resLine) => {
        const prod = productMap.get(resLine.id);
        const draftLine = lines.find((d) => d.productId === resLine.id);
        if (!prod || !draftLine) return null;

        const breakdown: LandedCostBreakdown = {
          supplierPurchasePrice: draftLine.supplierUnitPrice,
          purchaseCurrency,
          exchangeRateAtPurchase: allocationResult.exchangeRateToIls,
          internationalShipping,
          customsClearance,
          localTransport,
          insurance,
          importHandling,
          otherExpense,
          allocationMethod,
          allocatedLandedCostPerUnit: resLine.allocatedImportExpensePerUnitIls,
          effectiveLandedCostIls: resLine.effectiveLandedUnitCostIls,
          calculatedAtIso: nowIso,
        };

        const resolvedRule = resolveEffectivePricingRule({
          settings,
          productRule:
            typeof prod.pricingRulePercent === 'number'
              ? { method: prod.pricingRuleMethod, percent: prod.pricingRulePercent }
              : null,
          category: prod.category,
        });

        const method: PricingMethod = resolvedRule.method;
        const pct = resolvedRule.percent;
        const recSelling = computeSellingPriceFromCost(
          resLine.effectiveLandedUnitCostIls,
          method,
          pct
        );

        const nextProduct: Product = {
          ...prod,
          costPrice: resLine.effectiveLandedUnitCostIls,
          supplierPrice: resLine.effectiveLandedUnitCostIls,
          supplierPurchasePrice: draftLine.supplierUnitPrice,
          costCurrency: purchaseCurrency,
          exchangeRateAtPurchase: allocationResult.exchangeRateToIls,
          landedCostBreakdown: breakdown,
          recommendedSellingPrice: recSelling,
          ...(updateRecommendedSelling
            ? {
                sellingPrice: recSelling,
                standardSellingPrice: recSelling,
                profitPercentage: pct,
              }
            : {}),
          ...(applyMethodToProducts
            ? {
                pricingRuleMethod: method,
                pricingRulePercent: pct,
              }
            : {}),
        };

        return {
          product: nextProduct,
          reason: `تحديث تكلفة الاستيراد والوصول (${allocationMethod} · ${totalBatchQty} وحدة · ${purchaseCurrency})`,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));

    if (updates.length > 0) {
      onApplyProductsUpdate(updates);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 rounded-2xl max-w-5xl w-full max-h-[92vh] overflow-y-auto shadow-2xl p-5 sm:p-6 space-y-5 text-xs"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-lg font-black text-white flex items-center gap-2">
              <Ship className="w-5 h-5 text-amber-400" />
              <span>حاسبة تكلفة الاستيراد والوصول (Landed Cost Engine)</span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              توزيع مصاريف الشحن الدولي والجمارك والنقل المحلي والتأمين والتخليص على أصناف الشحنة دون ازدواجية في احتساب سعر المورد، وتحديث التكلفة الفعلية بالمخزون.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Shipment Currency, FX & Allocation Method */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/60 border border-slate-800 rounded-xl p-3.5">
          <div>
            <label className="block text-slate-300 font-bold mb-1">عملة فاتورة المورد</label>
            <select
              value={purchaseCurrency}
              onChange={(e) => handleCurrencySwitch(e.target.value as ContractCurrencyCode)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-semibold"
            >
              <option value="USD">دولار أمريكي (USD $)</option>
              <option value="ILS">شيكل إسرائيلي (ILS ₪)</option>
              <option value="JOD">دينار أردني (JOD د.أ)</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-bold mb-1">
              سعر الصرف وقت الشراء (1 {purchaseCurrency} = ؟ ₪)
            </label>
            <input
              type="number"
              min={0.01}
              step="0.01"
              disabled={purchaseCurrency === 'ILS'}
              value={purchaseCurrency === 'ILS' ? 1 : exchangeRateToIls}
              onChange={(e) => setExchangeRateToIls(Math.max(0.01, Number(e.target.value) || 1))}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono disabled:opacity-50"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-bold mb-1">طريقة توزيع المصاريف اللوجستية</label>
            <select
              value={allocationMethod}
              onChange={(e) => setAllocationMethod(e.target.value as LandedCostAllocationMethod)}
              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-amber-300 font-bold"
            >
              <option value="value">حسب القيمة الشرائية (Value-based)</option>
              <option value="quantity">حسب عدد الوحدات (Quantity-based)</option>
              <option value="weight">حسب الوزن الإجمالي كغم (Weight-based)</option>
              <option value="manual">توزيع يدوي مخصص (Manual Allocation)</option>
            </select>
          </div>
        </div>

        {/* Shipment Import Expenses (in ILS) */}
        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2.5">
          <div className="font-bold text-white flex items-center gap-1.5">
            <Calculator className="w-4 h-4 text-amber-400" />
            <span>مصاريف الشحن والتخليص والوصول الإضافية (مقومة بالشيكل ₪)</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">شحن دولي / بحري</label>
              <input
                type="number"
                min={0}
                value={internationalShipping}
                onChange={(e) => setInternationalShipping(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">جمارك وضرائب استيراد</label>
              <input
                type="number"
                min={0}
                value={customsClearance}
                onChange={(e) => setCustomsClearance(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">نقل داخلي وتفريغ</label>
              <input
                type="number"
                min={0}
                value={localTransport}
                onChange={(e) => setLocalTransport(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">تأمين الشحنة</label>
              <input
                type="number"
                min={0}
                value={insurance}
                onChange={(e) => setInsurance(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">عمولة مخلص / موانئ</label>
              <input
                type="number"
                min={0}
                value={importHandling}
                onChange={(e) => setImportHandling(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">مصاريف أخرى</label>
              <input
                type="number"
                min={0}
                value={otherExpense}
                onChange={(e) => setOtherExpense(Math.max(0, Number(e.target.value) || 0))}
                className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
              />
            </div>
          </div>
        </div>

        {/* Add Product Line to Shipment */}
        <div className="flex flex-wrap items-center gap-2 bg-slate-950/50 border border-slate-800 rounded-xl p-3">
          <select
            value={selectedAddProductId}
            onChange={(e) => setSelectedAddProductId(e.target.value)}
            className="flex-1 min-w-[220px] bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white"
          >
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.brand} · {p.model})
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleAddLine}
            className="px-3.5 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold hover:bg-amber-400 flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة الصنف للشحنة</span>
          </button>
        </div>

        {/* Batch Lines Table */}
        <div className="overflow-x-auto border border-slate-800 rounded-xl bg-slate-950/60">
          <table className="w-full text-right text-[11px] text-slate-200">
            <thead className="bg-slate-900 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="p-2.5">الصنف</th>
                <th className="p-2.5">الكمية</th>
                <th className="p-2.5">سعر المورد ({purchaseCurrency})</th>
                {allocationMethod === 'weight' && <th className="p-2.5">الوزن/وحدة (كغم)</th>}
                {allocationMethod === 'manual' && <th className="p-2.5">حصة المصاريف يدوياً</th>}
                <th className="p-2.5">شراء بالشيكل</th>
                <th className="p-2.5">مصروف الاستيراد/وحدة</th>
                <th className="p-2.5">التكلفة الفعلية للوحدة</th>
                <th className="p-2.5"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {lines.map((line, idx) => {
                const prod = productMap.get(line.productId);
                const computed = allocationResult.lines.find((l) => l.id === line.productId);
                if (!prod) return null;
                return (
                  <tr key={line.productId} className="hover:bg-slate-900/40">
                    <td className="p-2.5 font-bold text-white">{prod.name}</td>
                    <td className="p-2.5">
                      <input
                        type="number"
                        min={1}
                        value={line.quantity}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, quantity: Math.max(1, Number(e.target.value) || 1) }
                                : item
                            )
                          )
                        }
                        className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono"
                      />
                    </td>
                    <td className="p-2.5">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={line.supplierUnitPrice}
                        onChange={(e) =>
                          setLines((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? {
                                    ...item,
                                    supplierUnitPrice: Math.max(0, Number(e.target.value) || 0),
                                  }
                                : item
                            )
                          )
                        }
                        className="w-24 bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-amber-300"
                      />
                    </td>
                    {allocationMethod === 'weight' && (
                      <td className="p-2.5">
                        <input
                          type="number"
                          min={0}
                          step="0.1"
                          value={line.weightKg}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? { ...item, weightKg: Math.max(0, Number(e.target.value) || 0) }
                                  : item
                              )
                            )
                          }
                          className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono"
                        />
                      </td>
                    )}
                    {allocationMethod === 'manual' && (
                      <td className="p-2.5">
                        <input
                          type="number"
                          min={0}
                          value={line.manualExpenseShareIls}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      manualExpenseShareIls: Math.max(
                                        0,
                                        Number(e.target.value) || 0
                                      ),
                                    }
                                  : item
                              )
                            )
                          }
                          className="w-24 bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono"
                        />
                      </td>
                    )}
                    <td className="p-2.5 font-mono tabular-nums text-slate-300">
                      {formatMoney(computed?.supplierUnitPriceIls || 0)}
                    </td>
                    <td className="p-2.5 font-mono tabular-nums text-sky-300">
                      +{formatMoney(computed?.allocatedImportExpensePerUnitIls || 0)}
                    </td>
                    <td className="p-2.5 font-mono tabular-nums font-black text-emerald-400">
                      {formatMoney(computed?.effectiveLandedUnitCostIls || 0)}
                    </td>
                    <td className="p-2.5">
                      <button
                        type="button"
                        onClick={() =>
                          setLines((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1.5 rounded bg-rose-500/10 text-rose-400 hover:bg-rose-500/20"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
            <span className="text-slate-400 block">إجمالي قيمة الشراء (بالشيكل)</span>
            <strong className="text-base font-mono font-black text-white tabular-nums">
              {formatMoney(allocationResult.totalSupplierPurchaseIls)}
            </strong>
          </div>
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
            <span className="text-slate-400 block">إجمالي مصاريف الاستيراد والوصول</span>
            <strong className="text-base font-mono font-black text-sky-400 tabular-nums">
              {formatMoney(allocationResult.totalImportExpensesIls)}
            </strong>
          </div>
          <div className="bg-emerald-500/10 border border-emerald-500/35 rounded-xl p-3">
            <span className="text-emerald-300 block">التكلفة الفعلية الإجمالية للشحنة (Landed)</span>
            <strong className="text-base font-mono font-black text-emerald-400 tabular-nums">
              {formatMoney(allocationResult.totalLandedBatchCostIls)}
            </strong>
          </div>
        </div>

        {/* Apply Options & Footer */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-800">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 cursor-pointer text-slate-200 font-semibold">
              <input
                type="checkbox"
                checked={updateRecommendedSelling}
                onChange={(e) => setUpdateRecommendedSelling(e.target.checked)}
                className="w-4 h-4 accent-amber-500"
              />
              <span>تحديث سعر البيع تلقائياً وفق قاعدة ربح كل فئة</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-slate-300">
              <input
                type="checkbox"
                checked={applyMethodToProducts}
                onChange={(e) => setApplyMethodToProducts(e.target.checked)}
                className="w-4 h-4 accent-amber-500"
              />
              <span>حفظ قاعدة التسعير على الصنف</span>
            </label>
          </div>
          <div className="flex items-center gap-2 justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 font-semibold"
            >
              إلغاء
            </button>
            <button
              type="button"
              disabled={allocationResult.lines.length === 0}
              onClick={handleApplyToInventory}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>اعتماد التكلفة الفعلية في المستودع ({allocationResult.lines.length})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
