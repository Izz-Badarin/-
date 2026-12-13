import React, { useEffect, useMemo, useState } from 'react';
import { Check, Truck, Wrench, X } from 'lucide-react';
import { InstallationCalcRules } from '../../types';
import {
  computeInstallationEstimate,
  InstallationEstimateInput,
  InstallationEstimateResult,
} from '../../services/pricingEngine';

interface InstallationCalcModalProps {
  open: boolean;
  rules: InstallationCalcRules;
  initialInput?: Partial<InstallationEstimateInput>;
  formatMoney: (ils: number) => string;
  onClose: () => void;
  onApplyEstimate: (
    estimate: InstallationEstimateResult,
    input: InstallationEstimateInput
  ) => void;
}

export const InstallationCalcModal: React.FC<InstallationCalcModalProps> = ({
  open,
  rules,
  initialInput,
  formatMoney,
  onClose,
  onApplyEstimate,
}) => {
  const [input, setInput] = useState<InstallationEstimateInput>({
    inverterKw: initialInput?.inverterKw ?? 10,
    panelCount: initialInput?.panelCount ?? 16,
    batteryCount: initialInput?.batteryCount ?? 1,
    mountingType: initialInput?.mountingType ?? 'roof',
    complexity: initialInput?.complexity ?? 'standard',
    cableLengthMeters: initialInput?.cableLengthMeters ?? 40,
    transportDistanceKm: initialInput?.transportDistanceKm ?? 25,
  });

  useEffect(() => {
    if (!open) return;
    setInput({
      inverterKw: Math.max(0, Number(initialInput?.inverterKw) || 10),
      panelCount: Math.max(0, Number(initialInput?.panelCount) || 0),
      batteryCount: Math.max(0, Number(initialInput?.batteryCount) || 0),
      mountingType: initialInput?.mountingType || 'roof',
      complexity: initialInput?.complexity || 'standard',
      cableLengthMeters: Math.max(0, Number(initialInput?.cableLengthMeters) || 40),
      transportDistanceKm: Math.max(0, Number(initialInput?.transportDistanceKm) || 25),
    });
  }, [open, initialInput]);

  const estimate = useMemo(
    () => computeInstallationEstimate(rules, input),
    [rules, input]
  );

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-[#2457C5]/45 rounded-2xl max-w-3xl w-full p-5 space-y-4 shadow-2xl my-auto max-h-[92vh] overflow-y-auto text-xs"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <Wrench className="w-5 h-5 text-[#2457C5]" />
              <span>حاسبة تكلفة التركيب والعمالة والتمديدات</span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              تُحسب تلقائياً من قواعد تسعير التركيب المعتمدة في الإعدادات وتُدرج مباشرة في تكاليف العرض.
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

        {/* Inputs Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/75 border border-slate-800 rounded-xl p-3.5">
          <div>
            <label className="block text-slate-300 font-bold mb-1">قدرة النظام / الانفيرتر (kW)</label>
            <input
              type="number"
              min={0}
              step="0.5"
              value={input.inverterKw}
              onChange={(e) =>
                setInput((p) => ({ ...p, inverterKw: Math.max(0, Number(e.target.value) || 0) }))
              }
              className="w-full min-h-[38px] bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-bold mb-1">عدد الألواح</label>
            <input
              type="number"
              min={0}
              value={input.panelCount}
              onChange={(e) =>
                setInput((p) => ({ ...p, panelCount: Math.max(0, Number(e.target.value) || 0) }))
              }
              className="w-full min-h-[38px] bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white font-mono tabular-nums"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-bold mb-1">عدد البطاريات</label>
            <input
              type="number"
              min={0}
              value={input.batteryCount}
              onChange={(e) =>
                setInput((p) => ({ ...p, batteryCount: Math.max(0, Number(e.target.value) || 0) }))
              }
              className="w-full min-h-[38px] bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white font-mono tabular-nums"
            />
          </div>

          <div>
            <label className="block text-slate-300 font-bold mb-1">نوع التثبيت</label>
            <select
              value={input.mountingType}
              onChange={(e) =>
                setInput((p) => ({
                  ...p,
                  mountingType: e.target.value === 'ground' ? 'ground' : 'roof',
                }))
              }
              className="w-full min-h-[38px] bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white"
            >
              <option value="roof">على السطح (×{rules.roofMultiplier})</option>
              <option value="ground">تثبيت أرضي (×{rules.groundMultiplier})</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-bold mb-1">صعوبة الموقع</label>
            <select
              value={input.complexity}
              onChange={(e) =>
                setInput((p) => ({
                  ...p,
                  complexity: e.target.value === 'high' ? 'high' : 'standard',
                }))
              }
              className="w-full min-h-[38px] bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-white"
            >
              <option value="standard">قياسي (×1)</option>
              <option value="high">معقد / مرتفع (×{rules.highComplexityMultiplier})</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-slate-300 font-bold mb-1">طول الكوابل (م)</label>
              <input
                type="number"
                min={0}
                value={input.cableLengthMeters}
                onChange={(e) =>
                  setInput((p) => ({
                    ...p,
                    cableLengthMeters: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full min-h-[38px] bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-slate-300 font-bold mb-1">المسافة (كم)</label>
              <input
                type="number"
                min={0}
                value={input.transportDistanceKm}
                onChange={(e) =>
                  setInput((p) => ({
                    ...p,
                    transportDistanceKm: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full min-h-[38px] bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white font-mono tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* Itemized Breakdown */}
        <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-4 space-y-2.5">
          <div className="font-black text-sky-300 flex items-center justify-between">
            <span>تفصيل التكلفة التقديرية للتركيب والنقل</span>
            <span className="font-mono text-[11px] text-slate-400">
              معامل التثبيت ×{estimate.mountingMultiplier} · الصعوبة ×{estimate.complexityFactor}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono tabular-nums text-[11px]">
            <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5">
              <span className="text-slate-400 font-sans block">رسوم التأسيس الثابتة</span>
              <strong className="text-white">{formatMoney(estimate.baseCostIls)}</strong>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5">
              <span className="text-slate-400 font-sans block">تكلفة القدرة ({input.inverterKw} kW)</span>
              <strong className="text-white">{formatMoney(estimate.kwCostIls)}</strong>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5">
              <span className="text-slate-400 font-sans block">أجور الألواح ({input.panelCount} لوح)</span>
              <strong className="text-white">{formatMoney(estimate.panelLaborIls)}</strong>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5">
              <span className="text-slate-400 font-sans block">أجور البطاريات ({input.batteryCount})</span>
              <strong className="text-white">{formatMoney(estimate.batteryLaborIls)}</strong>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5">
              <span className="text-slate-400 font-sans block">تكلفة الكوابل ({input.cableLengthMeters} م)</span>
              <strong className="text-cyan-300">{formatMoney(estimate.cablesCostIls)}</strong>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-lg p-2.5">
              <span className="text-slate-400 font-sans flex items-center gap-1">
                <Truck className="w-3 h-3" /> النقل ({input.transportDistanceKm} كم)
              </span>
              <strong className="text-cyan-300">{formatMoney(estimate.transportCostIls)}</strong>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-800">
            <div className="bg-slate-900 border border-[#2457C5]/40 rounded-xl p-3 flex items-center justify-between">
              <span className="font-bold text-slate-200">إجمالي أجور التركيب والعمالة:</span>
              <span className="font-mono font-black text-sky-300 text-sm tabular-nums">
                {formatMoney(estimate.installationLaborTotalIls)}
              </span>
            </div>
            <div className="bg-[#2457C5]/15 border border-[#2457C5]/50 rounded-xl p-3 flex items-center justify-between">
              <span className="font-black text-white">الإجمالي الشامل (تركيب + كوابل + نقل):</span>
              <span className="font-mono font-black text-amber-300 text-base tabular-nums">
                {formatMoney(estimate.grandTotalIls)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={() => {
              onApplyEstimate(estimate, input);
              onClose();
            }}
            className="min-h-[38px] px-4 py-1.5 rounded-xl bg-[#2457C5] hover:bg-[#1D46A3] text-white font-black flex items-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            <span>اعتماد وتطبيق في العرض</span>
          </button>
        </div>
      </div>
    </div>
  );
};
