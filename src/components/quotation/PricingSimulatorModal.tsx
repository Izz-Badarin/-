import React, { useMemo, useState } from 'react';
import { Calculator, Check, Percent, SlidersHorizontal, X } from 'lucide-react';
import { PricingMethod } from '../../types';
import {
  computeSevenStagePricing,
  generatePricingScenarioTable,
} from '../../services/pricingEngine';

interface PricingSimulatorModalProps {
  open: boolean;
  actualCostIls: number;
  discountIls: number;
  taxMode: 'exclusive' | 'inclusive' | 'none';
  vatRatePercent: number;
  currentMethod: PricingMethod;
  currentTargetPercent: number;
  canChangePricingMethod: boolean;
  formatMoney: (ils: number) => string;
  onClose: () => void;
  onApplyScenario: (result: { method: PricingMethod; targetPercent: number }) => void;
}

export const PricingSimulatorModal: React.FC<PricingSimulatorModalProps> = ({
  open,
  actualCostIls,
  discountIls,
  taxMode,
  vatRatePercent,
  currentMethod,
  currentTargetPercent,
  canChangePricingMethod,
  formatMoney,
  onClose,
  onApplyScenario,
}) => {
  const [method, setMethod] = useState<PricingMethod>(currentMethod || 'margin');
  const [customPct, setCustomPct] = useState<number>(
    Number.isFinite(currentTargetPercent) && currentTargetPercent > 0
      ? currentTargetPercent
      : 22
  );

  const presets = useMemo(
    () =>
      generatePricingScenarioTable({
        actualCostIls,
        method,
        percentages: [15, 20, 25, 30],
        discountIls,
        taxMode,
        vatRatePercent,
      }),
    [actualCostIls, method, discountIls, taxMode, vatRatePercent]
  );

  const customSummary = useMemo(
    () =>
      computeSevenStagePricing({
        actualCostIls,
        method,
        targetPercent: Math.max(0, Number(customPct) || 0),
        discountIls,
        taxMode,
        vatRatePercent,
      }),
    [actualCostIls, method, customPct, discountIls, taxMode, vatRatePercent]
  );

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-[#2457C5]/45 rounded-2xl max-w-5xl w-full p-5 space-y-4 shadow-2xl my-auto max-h-[92vh] overflow-y-auto text-xs"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <SlidersHorizontal className="w-5 h-5 text-[#2457C5]" />
              <span>محاكي سيناريوهات التسعير (معاينة غير معدّلة للسجل حتى التطبيق)</span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              قارن بين نسب الهامش أو الإضافة على التكلفة الفعلية ({formatMoney(actualCostIls)}) قبل اعتماد أي تغيير في العرض.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center gap-1"
          >
            <X className="w-4 h-4" />
            <span>إغلاق</span>
          </button>
        </div>

        {/* Method & Custom Percentage Bar */}
        <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-300">طريقة التسعير:</span>
            <div className="inline-flex bg-slate-900 border border-slate-700 rounded-xl p-0.5 gap-0.5">
              <button
                type="button"
                disabled={!canChangePricingMethod}
                onClick={() => setMethod('margin')}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${
                  method === 'margin'
                    ? 'bg-[#2457C5] text-white'
                    : 'text-slate-300 hover:text-white disabled:opacity-50'
                }`}
              >
                هامش الربح (Margin)
              </button>
              <button
                type="button"
                disabled={!canChangePricingMethod}
                onClick={() => setMethod('markup')}
                className={`px-3 py-1.5 rounded-lg font-bold transition ${
                  method === 'markup'
                    ? 'bg-[#2457C5] text-white'
                    : 'text-slate-300 hover:text-white disabled:opacity-50'
                }`}
              >
                نسبة إضافة على التكلفة (Markup)
              </button>
            </div>
            {!canChangePricingMethod && (
              <span className="text-[10px] text-amber-300">
                (تغيير الطريقة مقيد حسب صلاحية الدور)
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-300 font-bold">نسبة مخصصة (%):</span>
            <div className="relative w-24">
              <input
                type="number"
                min={0}
                max={95}
                step="0.5"
                value={customPct}
                onChange={(e) => setCustomPct(Math.max(0, Math.min(95, Number(e.target.value) || 0)))}
                className="w-full min-h-[36px] bg-slate-900 border border-[#2457C5]/60 rounded-xl px-2.5 pl-7 py-1 text-white font-mono font-bold text-center tabular-nums"
              />
              <Percent className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
            </div>
          </div>
        </div>

        {/* Formula Reminder */}
        <div className="bg-[#EAF1FF]/10 border border-[#2457C5]/35 rounded-xl px-3.5 py-2 text-[11px] text-sky-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            {method === 'margin'
              ? 'معادلة الهامش: سعر البيع = التكلفة ÷ (1 - نسبة الهامش / 100)'
              : 'معادلة الإضافة (Markup): سعر البيع = التكلفة × (1 + نسبة الإضافة / 100)'}
          </span>
          <span className="font-mono text-slate-300">
            الخصم الحالي: {formatMoney(discountIls)} · الضريبة:{' '}
            {taxMode === 'none'
              ? 'بدون ضريبة'
              : `${vatRatePercent}% (${taxMode === 'inclusive' ? 'شاملة' : 'مضافة'})`}
          </span>
        </div>

        {/* Scenario Table (7 Stages) */}
        <div className="overflow-x-auto border border-slate-800 rounded-xl">
          <table className="w-full text-[11px] border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-slate-950 text-slate-300 border-b border-slate-800">
                <th className="p-2.5 text-right font-bold">السيناريو</th>
                <th className="p-2.5 text-center">1. التكلفة الفعلية</th>
                <th className="p-2.5 text-center">2. الربح المستهدف</th>
                <th className="p-2.5 text-center">3. قبل الخصم</th>
                <th className="p-2.5 text-center">4. الخصم</th>
                <th className="p-2.5 text-center">5. الصافي بعد الخصم</th>
                <th className="p-2.5 text-center">6. الضريبة</th>
                <th className="p-2.5 text-center font-black text-amber-300">7. المبلغ النهائي</th>
                <th className="p-2.5 text-center">الهامش / الإضافة</th>
                <th className="p-2.5 text-center">تطبيق</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
              {presets.map((row) => (
                <tr key={row.label} className="hover:bg-slate-800/35">
                  <td className="p-2.5 text-right font-sans font-black text-white">
                    {method === 'margin' ? 'هامش' : 'إضافة'} {row.label}
                  </td>
                  <td className="p-2.5 text-center text-slate-300">
                    {formatMoney(row.actualCostIls)}
                  </td>
                  <td className="p-2.5 text-center text-emerald-300 font-bold">
                    {formatMoney(row.actualProfitIls)}
                  </td>
                  <td className="p-2.5 text-center text-slate-200">
                    {formatMoney(row.sellingBeforeDiscountIls)}
                  </td>
                  <td className="p-2.5 text-center text-rose-300">
                    {row.discountIls > 0 ? `- ${formatMoney(row.discountIls)}` : '—'}
                  </td>
                  <td className="p-2.5 text-center text-sky-300 font-bold">
                    {formatMoney(row.sellingAfterDiscountIls)}
                  </td>
                  <td className="p-2.5 text-center text-slate-400">
                    {formatMoney(row.taxIls)}
                  </td>
                  <td className="p-2.5 text-center text-amber-300 font-black text-xs">
                    {formatMoney(row.finalCustomerAmountIls)}
                  </td>
                  <td className="p-2.5 text-center text-[10px] text-slate-300">
                    <div>هامش {row.actualMarginPercent}%</div>
                    <div className="text-slate-400">إضافة {row.actualMarkupPercent}%</div>
                  </td>
                  <td className="p-2.5 text-center font-sans">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyScenario({ method, targetPercent: row.targetPercent });
                        onClose();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#2457C5] hover:bg-[#1D46A3] text-white font-bold text-[11px] inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>تطبيق</span>
                    </button>
                  </td>
                </tr>
              ))}

              {/* Custom Scenario Row */}
              <tr className="bg-[#2457C5]/15 border-t-2 border-[#2457C5]/50">
                <td className="p-2.5 text-right font-sans font-black text-sky-200 flex items-center gap-1">
                  <Calculator className="w-3.5 h-3.5 text-[#2457C5]" />
                  <span>مخصص ({customPct}%)</span>
                </td>
                <td className="p-2.5 text-center text-slate-200">
                  {formatMoney(customSummary.actualCostIls)}
                </td>
                <td className="p-2.5 text-center text-emerald-300 font-black">
                  {formatMoney(customSummary.actualProfitIls)}
                </td>
                <td className="p-2.5 text-center text-white">
                  {formatMoney(customSummary.sellingBeforeDiscountIls)}
                </td>
                <td className="p-2.5 text-center text-rose-300">
                  {customSummary.discountIls > 0
                    ? `- ${formatMoney(customSummary.discountIls)}`
                    : '—'}
                </td>
                <td className="p-2.5 text-center text-sky-200 font-bold">
                  {formatMoney(customSummary.sellingAfterDiscountIls)}
                </td>
                <td className="p-2.5 text-center text-slate-300">
                  {formatMoney(customSummary.taxIls)}
                </td>
                <td className="p-2.5 text-center text-amber-300 font-black text-xs">
                  {formatMoney(customSummary.finalCustomerAmountIls)}
                </td>
                <td className="p-2.5 text-center text-[10px] text-slate-200">
                  <div>هامش {customSummary.actualMarginPercent}%</div>
                  <div className="text-slate-400">إضافة {customSummary.actualMarkupPercent}%</div>
                </td>
                <td className="p-2.5 text-center font-sans">
                  <button
                    type="button"
                    onClick={() => {
                      onApplyScenario({
                        method,
                        targetPercent: Math.max(0, Number(customPct) || 0),
                      });
                      onClose();
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[11px] inline-flex items-center gap-1 whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>تطبيق هذا السيناريو</span>
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
