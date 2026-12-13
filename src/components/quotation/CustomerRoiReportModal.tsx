import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AreaChart as AreaChartIcon,
  BatteryCharging,
  Check,
  FileDown,
  Globe,
  Printer,
  ShieldCheck,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppSettings, CustomerRoiAssumptions } from '../../types';
import {
  computeCustomerRoiReport,
  ROI_REGION_PRESETS,
} from '../../services/roiEngine';
import { exportA4PagesToPdf } from '../../utils/pdfExport';

interface CustomerRoiReportModalProps {
  open: boolean;
  quotationNumber: string;
  clientName: string;
  clientAddress?: string;
  systemKwp: number;
  batteryTotalKwh: number;
  systemPriceIls: number;
  defaultTariffIls: number;
  initialAssumptions?: CustomerRoiAssumptions;
  settings?: AppSettings;
  formatMoney: (ils: number) => string;
  onClose: () => void;
  onSaveAssumptions?: (assumptions: CustomerRoiAssumptions) => void;
}

export const CustomerRoiReportModal: React.FC<CustomerRoiReportModalProps> = ({
  open,
  quotationNumber,
  clientName,
  clientAddress,
  systemKwp,
  batteryTotalKwh,
  systemPriceIls,
  defaultTariffIls,
  initialAssumptions,
  settings,
  formatMoney,
  onClose,
  onSaveAssumptions,
}) => {
  const [lang, setLang] = useState<'ar' | 'en'>('ar');
  const [exportingPdf, setExportingPdf] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const pdfContainerRef = useRef<HTMLDivElement>(null);

  const inferRegionPreset = (addr?: string) => {
    const low = (addr || '').toLowerCase();
    if (low.includes('أريحا') || low.includes('jericho')) return ROI_REGION_PRESETS[3];
    if (low.includes('نابلس') || low.includes('جنين') || low.includes('طولكرم'))
      return ROI_REGION_PRESETS[2];
    if (low.includes('رام الله') || low.includes('القدس')) return ROI_REGION_PRESETS[1];
    if (low.includes('غزة')) return ROI_REGION_PRESETS[4];
    return ROI_REGION_PRESETS[0];
  };

  const [assumptions, setAssumptions] = useState<CustomerRoiAssumptions>(() => {
    const preset = inferRegionPreset(clientAddress);
    return {
      monthlyConsumptionKwh: initialAssumptions?.monthlyConsumptionKwh ?? 900,
      electricityTariffIls:
        initialAssumptions?.electricityTariffIls ?? (defaultTariffIls > 0 ? defaultTariffIls : 0.72),
      monthlyBillIls:
        initialAssumptions?.monthlyBillIls ??
        Math.round(900 * (defaultTariffIls > 0 ? defaultTariffIls : 0.72)),
      systemKwp: initialAssumptions?.systemKwp ?? systemKwp,
      regionPeakSunHours: initialAssumptions?.regionPeakSunHours ?? preset.peakSunHours,
      systemLossPercent: initialAssumptions?.systemLossPercent ?? 14,
      selfConsumptionPercent: initialAssumptions?.selfConsumptionPercent ?? 55,
      exportTariffIls: initialAssumptions?.exportTariffIls ?? 0.35,
      systemPriceIls: initialAssumptions?.systemPriceIls ?? systemPriceIls,
      annualOmCostIls: initialAssumptions?.annualOmCostIls ?? 350,
      annualDegradationPercent: initialAssumptions?.annualDegradationPercent ?? 0.5,
      batteryTotalKwh: initialAssumptions?.batteryTotalKwh ?? batteryTotalKwh,
      batteryUsableFraction: initialAssumptions?.batteryUsableFraction ?? 0.85,
      analysisYears: initialAssumptions?.analysisYears ?? 20,
      regionLabel: initialAssumptions?.regionLabel ?? preset.labelAr,
    };
  });

  useEffect(() => {
    if (!open) return;
    const preset = inferRegionPreset(clientAddress);
    setAssumptions((prev) => ({
      ...prev,
      systemKwp: systemKwp > 0 ? systemKwp : prev.systemKwp,
      batteryTotalKwh: batteryTotalKwh >= 0 ? batteryTotalKwh : prev.batteryTotalKwh,
      systemPriceIls: systemPriceIls > 0 ? systemPriceIls : prev.systemPriceIls,
      electricityTariffIls:
        initialAssumptions?.electricityTariffIls ??
        (defaultTariffIls > 0 ? defaultTariffIls : prev.electricityTariffIls),
      monthlyConsumptionKwh:
        initialAssumptions?.monthlyConsumptionKwh ?? prev.monthlyConsumptionKwh,
      regionPeakSunHours:
        initialAssumptions?.regionPeakSunHours ?? preset.peakSunHours,
      regionLabel: initialAssumptions?.regionLabel ?? preset.labelAr,
    }));
  }, [
    open,
    systemKwp,
    batteryTotalKwh,
    systemPriceIls,
    defaultTariffIls,
    clientAddress,
    initialAssumptions,
  ]);

  const report = useMemo(() => computeCustomerRoiReport(assumptions), [assumptions]);

  if (!open) return null;

  const isEn = lang === 'en';

  const handleExportPdf = async () => {
    if (!report.isValid) return;
    setExportingPdf(true);
    try {
      await exportA4PagesToPdf(
        pdfContainerRef.current,
        `ROI-Report-${quotationNumber || 'Solar'}.pdf`,
        { pageSelector: '.official-a4-page', scale: 2 }
      );
    } finally {
      setExportingPdf(false);
    }
  };

  const handleSave = () => {
    onSaveAssumptions?.(assumptions);
    setSavedNotice(isEn ? 'ROI assumptions saved to quotation.' : 'تم حفظ فرضيات العائد ضمن عرض السعر.');
    setTimeout(() => setSavedNotice(null), 3500);
  };

  const chartMonthlyData = report.monthlySeries.map((m) => ({
    name: isEn ? m.monthEn : m.monthAr,
    [isEn ? 'Generation (kWh)' : 'الإنتاج (kWh)']: Math.round(m.generationKwh),
    [isEn ? 'Consumption (kWh)' : 'الاستهلاك (kWh)']: Math.round(m.consumptionKwh),
  }));

  const chartYearlyData = report.yearlySeries.map((y) => ({
    name: `${y.year}`,
    [isEn ? 'Cumulative Savings' : 'التوفير التراكمي']: Math.round(y.cumulativeSavingsIls),
    [isEn ? 'System Investment' : 'تكلفة النظام']: Math.round(assumptions.systemPriceIls),
  }));

  const companyName = isEn
    ? settings?.companyNameEn || 'RAWAFID RENEWABLE ENERGY'
    : settings?.companyNameAr || 'شركة روافد للطاقة المتجددة';

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-[#2457C5]/45 rounded-2xl max-w-6xl w-full p-4 sm:p-6 space-y-4 shadow-2xl my-auto max-h-[94vh] overflow-y-auto text-xs"
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-[#2457C5]" />
              <span>
                {isEn
                  ? `Customer ROI, Savings & Payback Report (${quotationNumber})`
                  : `تقرير العائد على الاستثمار والتوفير وفترة الاسترداد للعميل (${quotationNumber})`}
              </span>
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {isEn
                ? 'Transparent customer-ready analysis based on real tariff, irradiance, self-consumption, and battery shifting without double counting.'
                : 'تحليل شفاف للعميل بناءً على التعرفة والإشعاع الشمسي والاستهلاك الذاتي وتخزين البطاريات دون احتساب مزدوج أو إظهار أي تكاليف داخلية.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-black flex items-center gap-1.5"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{isEn ? 'AR' : 'EN'}</span>
            </button>
            {onSaveAssumptions && (
              <button
                type="button"
                onClick={handleSave}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>{isEn ? 'Save to Quote' : 'حفظ بالعرض'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={!report.isValid || exportingPdf}
              onClick={() => void handleExportPdf()}
              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-[#2457C5] hover:bg-[#1D46A3] disabled:opacity-50 text-white font-black flex items-center gap-1.5"
            >
              <FileDown className="w-4 h-4" />
              <span>
                {exportingPdf
                  ? isEn
                    ? 'Exporting...'
                    : 'جاري التصدير...'
                  : isEn
                    ? 'Export Customer PDF'
                    : 'تصدير PDF للعميل'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center gap-1"
            >
              <X className="w-4 h-4" />
              <span>{isEn ? 'Close' : 'إغلاق'}</span>
            </button>
          </div>
        </div>

        {savedNotice && (
          <div className="px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-bold">
            {savedNotice}
          </div>
        )}

        {/* Customer Assumptions Form */}
        <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
            <span className="font-black text-sky-300 flex items-center gap-1.5">
              <Sun className="w-4 h-4 text-amber-400" />
              <span>{isEn ? 'Customer Site & Consumption Inputs' : 'مدخلات الاستهلاك والمنطقة والتعرفة'}</span>
            </span>
            <select
              value={assumptions.regionLabel || ''}
              onChange={(e) => {
                const preset = ROI_REGION_PRESETS.find((r) => r.labelAr === e.target.value);
                if (preset) {
                  setAssumptions((p) => ({
                    ...p,
                    regionLabel: preset.labelAr,
                    regionPeakSunHours: preset.peakSunHours,
                  }));
                }
              }}
              className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-200"
            >
              <option value="">-- {isEn ? 'Region Irradiance Preset' : 'اختر المنطقة الشمسية'} --</option>
              {ROI_REGION_PRESETS.map((r) => (
                <option key={r.id} value={r.labelAr}>
                  {isEn ? r.labelEn : r.labelAr} ({r.peakSunHours} h/day)
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                {isEn ? 'Monthly Consumption (kWh)*' : 'الاستهلاك الشهري (kWh)*'}
              </label>
              <input
                type="number"
                min={0}
                value={assumptions.monthlyConsumptionKwh}
                onChange={(e) => {
                  const val = Math.max(0, Number(e.target.value) || 0);
                  setAssumptions((p) => ({
                    ...p,
                    monthlyConsumptionKwh: val,
                    monthlyBillIls: Math.round(val * p.electricityTariffIls),
                  }));
                }}
                className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                {isEn ? 'Electricity Tariff (₪/kWh)*' : 'تعرفة الكهرباء (₪/kWh)*'}
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={assumptions.electricityTariffIls}
                onChange={(e) =>
                  setAssumptions((p) => ({
                    ...p,
                    electricityTariffIls: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-amber-300 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                {isEn ? 'System Capacity (kWp)*' : 'قدرة المنظومة (kWp)*'}
              </label>
              <input
                type="number"
                min={0}
                step="0.1"
                value={assumptions.systemKwp}
                onChange={(e) =>
                  setAssumptions((p) => ({
                    ...p,
                    systemKwp: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                {isEn ? 'Battery Storage (kWh)' : 'تخزين البطاريات (kWh)'}
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={assumptions.batteryTotalKwh}
                onChange={(e) =>
                  setAssumptions((p) => ({
                    ...p,
                    batteryTotalKwh: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-cyan-300 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                {isEn ? 'Customer Price (₪)*' : 'سعر المنظومة للعميل (₪)*'}
              </label>
              <input
                type="number"
                min={0}
                value={assumptions.systemPriceIls}
                onChange={(e) =>
                  setAssumptions((p) => ({
                    ...p,
                    systemPriceIls: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-emerald-300 font-mono font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                {isEn ? 'Peak Sun Hours*' : 'ساعات الذروة الشمسية*'}
              </label>
              <input
                type="number"
                min={0}
                step="0.1"
                value={assumptions.regionPeakSunHours}
                onChange={(e) =>
                  setAssumptions((p) => ({
                    ...p,
                    regionPeakSunHours: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                {isEn ? 'Direct Self-Use (%)' : 'الاستهلاك النهاري المباشر (%)'}
              </label>
              <input
                type="number"
                min={0}
                max={100}
                value={assumptions.selfConsumptionPercent}
                onChange={(e) =>
                  setAssumptions((p) => ({
                    ...p,
                    selfConsumptionPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                  }))
                }
                className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                {isEn ? 'Export Tariff (₪/kWh)' : 'تعرفة الفائض المصدر (₪/kWh)'}
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={assumptions.exportTariffIls}
                onChange={(e) =>
                  setAssumptions((p) => ({
                    ...p,
                    exportTariffIls: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                {isEn ? 'System Losses (%)' : 'فواقد النظام (%)'}
              </label>
              <input
                type="number"
                min={0}
                max={50}
                value={assumptions.systemLossPercent}
                onChange={(e) =>
                  setAssumptions((p) => ({
                    ...p,
                    systemLossPercent: Math.min(50, Math.max(0, Number(e.target.value) || 0)),
                  }))
                }
                className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                {isEn ? 'Annual O&M (₪)' : 'صيانة سنوية تقديرية (₪)'}
              </label>
              <input
                type="number"
                min={0}
                value={assumptions.annualOmCostIls}
                onChange={(e) =>
                  setAssumptions((p) => ({
                    ...p,
                    annualOmCostIls: Math.max(0, Number(e.target.value) || 0),
                  }))
                }
                className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                {isEn ? 'Annual Degradation (%)' : 'التراجع السنوي (%)'}
              </label>
              <input
                type="number"
                min={0}
                max={5}
                step="0.1"
                value={assumptions.annualDegradationPercent}
                onChange={(e) =>
                  setAssumptions((p) => ({
                    ...p,
                    annualDegradationPercent: Math.min(5, Math.max(0, Number(e.target.value) || 0)),
                  }))
                }
                className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">
                {isEn ? 'Analysis Years*' : 'سنوات الدراسة*'}
              </label>
              <input
                type="number"
                min={1}
                max={30}
                value={assumptions.analysisYears}
                onChange={(e) =>
                  setAssumptions((p) => ({
                    ...p,
                    analysisYears: Math.min(30, Math.max(0, Number(e.target.value) || 0)),
                  }))
                }
                className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* Blocking Validation Banner when required fields are missing */}
        {!report.isValid ? (
          <div className="bg-rose-950/40 border border-rose-500/45 rounded-xl p-5 space-y-2">
            <div className="font-black text-rose-300 flex items-center gap-2 text-sm">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>
                {isEn
                  ? 'Missing required inputs — ROI report generation is blocked until completed:'
                  : 'الحقول التالية مطلوبة لإصدار تقرير العائد على الاستثمار:'}
              </span>
            </div>
            <ul className="list-disc pr-5 text-rose-200 space-y-1">
              {report.missingFields.map((f) => (
                <li key={f.key}>{isEn ? f.labelEn : f.labelAr}</li>
              ))}
            </ul>
          </div>
        ) : (
          <>
            {/* KPI Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <div className="text-[10px] text-slate-400">
                  {isEn ? 'Est. Annual Generation' : 'الإنتاج السنوي التقديري'}
                </div>
                <div className="font-mono font-black text-amber-300 text-base tabular-nums mt-1">
                  {Math.round(report.estimatedAnnualGenerationKwh).toLocaleString('en-US')} kWh
                </div>
                <div className="text-[10px] text-slate-400 font-mono">
                  ≈ {Math.round(report.estimatedMonthlyGenerationKwh).toLocaleString('en-US')} kWh/{isEn ? 'mo' : 'شهر'}
                </div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <div className="text-[10px] text-slate-400">
                  {isEn ? 'Annual Net Savings' : 'التوفير السنوي الصافي'}
                </div>
                <div className="font-mono font-black text-emerald-400 text-base tabular-nums mt-1">
                  {formatMoney(report.estimatedAnnualNetSavingsIls)}
                </div>
                <div className="text-[10px] text-slate-400 font-mono">
                  ≈ {formatMoney(report.estimatedMonthlySavingsIls)}/{isEn ? 'mo' : 'شهر'}
                </div>
              </div>
              <div className="bg-slate-950 border border-[#2457C5]/40 rounded-xl p-3">
                <div className="text-[10px] text-sky-300">
                  {isEn ? 'Cumulative Payback' : 'فترة الاسترداد التراكمية'}
                </div>
                <div className="font-mono font-black text-white text-base tabular-nums mt-1">
                  {report.cumulativePaybackYears > 0
                    ? `${report.cumulativePaybackYears} ${isEn ? 'yrs' : 'سنة'}`
                    : '—'}
                </div>
                <div className="text-[10px] text-slate-400 font-mono">
                  {isEn ? 'Simple:' : 'البسيطة:'} {report.simplePaybackYears} {isEn ? 'yrs' : 'سنة'}
                </div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                <div className="text-[10px] text-slate-400">
                  {isEn ? `${assumptions.analysisYears}-Yr Net Benefit` : `صافي الربح خلال ${assumptions.analysisYears} سنة`}
                </div>
                <div className="font-mono font-black text-emerald-300 text-base tabular-nums mt-1">
                  {formatMoney(report.totalNetSavingsOverHorizonIls)}
                </div>
                <div className="text-[10px] text-sky-300 font-mono font-bold">
                  ROI: {report.roiPercent}%
                </div>
              </div>
              <div className="bg-slate-950 border border-cyan-500/30 rounded-xl p-3 col-span-2 lg:col-span-1">
                <div className="text-[10px] text-cyan-300 flex items-center gap-1">
                  <BatteryCharging className="w-3.5 h-3.5" />
                  <span>{isEn ? 'Energy Allocation' : 'توزيع الطاقة السنوية'}</span>
                </div>
                <div className="text-[10px] font-mono text-slate-200 mt-1 space-y-0.5 tabular-nums">
                  <div>
                    {isEn ? 'Direct:' : 'مباشر:'} {Math.round(report.directSelfConsumedKwh).toLocaleString()} kWh
                  </div>
                  <div>
                    {isEn ? 'Battery:' : 'بطاريات:'} {Math.round(report.batteryShiftedKwh).toLocaleString()} kWh
                  </div>
                  <div>
                    {isEn ? 'Export:' : 'تصدير:'} {Math.round(report.exportedSurplusKwh).toLocaleString()} kWh
                  </div>
                </div>
              </div>
            </div>

            {/* Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <div className="font-bold text-slate-200 flex items-center gap-1.5">
                  <Sun className="w-4 h-4 text-amber-400" />
                  <span>{isEn ? 'Monthly Generation vs Consumption (kWh)' : 'الإنتاج الشمسي مقابل الاستهلاك الشهري (kWh)'}</span>
                </div>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartMonthlyData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} />
                      <YAxis stroke="#94a3b8" fontSize={10} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: '1px solid #334155',
                          borderRadius: '10px',
                          fontSize: '11px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Bar
                        dataKey={isEn ? 'Generation (kWh)' : 'الإنتاج (kWh)'}
                        fill="#2457C5"
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey={isEn ? 'Consumption (kWh)' : 'الاستهلاك (kWh)'}
                        fill="#f59e0b"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <div className="font-bold text-slate-200 flex items-center gap-1.5">
                  <AreaChartIcon className="w-4 h-4 text-emerald-400" />
                  <span>{isEn ? 'Cumulative Payback & Cashflow' : 'منحنى الاسترداد والتدفق التراكمي'}</span>
                </div>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartYearlyData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} />
                      <YAxis stroke="#94a3b8" fontSize={10} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0f172a',
                          border: '1px solid #334155',
                          borderRadius: '10px',
                          fontSize: '11px',
                        }}
                      />
                      <Legend wrapperStyle={{ fontSize: '11px' }} />
                      <Area
                        type="monotone"
                        dataKey={isEn ? 'Cumulative Savings' : 'التوفير التراكمي'}
                        stroke="#10b981"
                        fill="#10b981"
                        fillOpacity={0.2}
                      />
                      <Area
                        type="monotone"
                        dataKey={isEn ? 'System Investment' : 'تكلفة النظام'}
                        stroke="#2457C5"
                        fill="#2457C5"
                        fillOpacity={0.08}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            {/* Yearly Cashflow Table (Preview First 10 + Final Year) */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden">
              <div className="px-3.5 py-2 border-b border-slate-800 font-bold text-slate-200">
                {isEn ? 'Yearly Cashflow Projection' : 'جدول التدفق النقدي والتوفير السنوي'}
              </div>
              <div className="overflow-x-auto max-h-60">
                <table className="w-full text-[11px] border-collapse">
                  <thead className="sticky top-0 bg-slate-900 text-slate-300">
                    <tr>
                      <th className="p-2 text-center">{isEn ? 'Year' : 'السنة'}</th>
                      <th className="p-2 text-center">{isEn ? 'Generation (kWh)' : 'الإنتاج (kWh)'}</th>
                      <th className="p-2 text-center">{isEn ? 'Gross Savings' : 'التوفير الإجمالي'}</th>
                      <th className="p-2 text-center">{isEn ? 'O&M Cost' : 'الصيانة'}</th>
                      <th className="p-2 text-center">{isEn ? 'Net Savings' : 'الصافي السنوي'}</th>
                      <th className="p-2 text-center">{isEn ? 'Cumulative' : 'التراكمي'}</th>
                      <th className="p-2 text-center">{isEn ? 'Net Position' : 'صافي الموقف'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
                    {report.yearlySeries.map((y) => (
                      <tr key={y.year} className="hover:bg-slate-900/60">
                        <td className="p-1.5 text-center font-bold text-white">{y.year}</td>
                        <td className="p-1.5 text-center text-slate-300">
                          {Math.round(y.generationKwh).toLocaleString()}
                        </td>
                        <td className="p-1.5 text-center text-sky-300">{formatMoney(y.grossSavingsIls)}</td>
                        <td className="p-1.5 text-center text-slate-400">{formatMoney(y.omCostIls)}</td>
                        <td className="p-1.5 text-center text-emerald-300 font-bold">
                          {formatMoney(y.netSavingsIls)}
                        </td>
                        <td className="p-1.5 text-center text-white font-bold">
                          {formatMoney(y.cumulativeSavingsIls)}
                        </td>
                        <td
                          className={`p-1.5 text-center font-black ${
                            y.netPositionIls >= 0 ? 'text-emerald-400' : 'text-amber-300'
                          }`}
                        >
                          {formatMoney(y.netPositionIls)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Non-Guarantee Disclaimer */}
            <div className="bg-amber-500/10 border border-amber-500/35 rounded-xl px-3.5 py-2.5 flex items-start gap-2 text-[11px] text-amber-200">
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{isEn ? report.disclaimerEn : report.disclaimerAr}</span>
            </div>
          </>
        )}
      </div>

      {/* Offscreen Branded A4 Customer ROI Sheet for PDF Export (Zero Internal Costs/Margins) */}
      <div
        ref={pdfContainerRef}
        aria-hidden="true"
        style={{
          position: 'fixed',
          left: '-20000px',
          top: 0,
          width: '210mm',
          pointerEvents: 'none',
          opacity: 1,
        }}
      >
        {report.isValid && (
          <div
            className="official-a4-page"
            dir={isEn ? 'ltr' : 'rtl'}
            style={{
              width: '210mm',
              minHeight: '297mm',
              backgroundColor: '#ffffff',
              color: '#0f172a',
              padding: '14mm 14mm 12mm',
              fontFamily: 'Tajawal, Cairo, Arial, sans-serif',
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
            }}
          >
            <div>
              {/* Header */}
              <div
                style={{
                  borderBottom: '3px solid #2457C5',
                  paddingBottom: '10px',
                  marginBottom: '12px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ fontSize: '18px', fontWeight: 900, color: '#172B4D' }}>
                    {companyName}
                  </div>
                  <div style={{ fontSize: '12px', fontWeight: 700, color: '#2457C5', marginTop: '2px' }}>
                    {isEn
                      ? 'Customer Solar ROI, Savings & Payback Analysis'
                      : 'دراسة العائد على الاستثمار والتوفير وفترة الاسترداد'}
                  </div>
                </div>
                <div style={{ textAlign: isEn ? 'right' : 'left', fontSize: '10px', color: '#475569' }}>
                  <div>
                    <strong>{isEn ? 'Quote Ref:' : 'رقم العرض:'}</strong> {quotationNumber}
                  </div>
                  <div>
                    <strong>{isEn ? 'Client:' : 'العميل:'}</strong> {clientName}
                  </div>
                  <div>
                    <strong>{isEn ? 'System:' : 'القدرة:'}</strong> {assumptions.systemKwp} kWp
                    {assumptions.batteryTotalKwh > 0 ? ` · ${assumptions.batteryTotalKwh} kWh` : ''}
                  </div>
                </div>
              </div>

              {/* KPI Strip */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, 1fr)',
                  gap: '8px',
                  marginBottom: '12px',
                }}
              >
                {[
                  {
                    label: isEn ? 'System Investment' : 'قيمة المنظومة للعميل',
                    val: formatMoney(assumptions.systemPriceIls),
                    color: '#172B4D',
                  },
                  {
                    label: isEn ? 'Annual Net Savings' : 'التوفير السنوي الصافي',
                    val: formatMoney(report.estimatedAnnualNetSavingsIls),
                    color: '#047857',
                  },
                  {
                    label: isEn ? 'Cumulative Payback' : 'فترة الاسترداد',
                    val: `${report.cumulativePaybackYears || report.simplePaybackYears} ${isEn ? 'Yrs' : 'سنة'}`,
                    color: '#2457C5',
                  },
                  {
                    label: isEn ? `${assumptions.analysisYears}-Yr Net Benefit` : `صافي العائد (${assumptions.analysisYears} سنة)`,
                    val: formatMoney(report.totalNetSavingsOverHorizonIls),
                    color: '#047857',
                  },
                ].map((box) => (
                  <div
                    key={box.label}
                    style={{
                      border: '1px solid #cbd5e1',
                      borderRadius: '8px',
                      padding: '8px',
                      backgroundColor: '#f8fafc',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '9px', color: '#475569', fontWeight: 700 }}>{box.label}</div>
                    <div style={{ fontSize: '13px', fontWeight: 900, color: box.color, marginTop: '3px', fontFamily: 'monospace' }}>
                      {box.val}
                    </div>
                  </div>
                ))}
              </div>

              {/* Assumptions & Energy Breakdown */}
              <div
                style={{
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  padding: '9px 11px',
                  marginBottom: '12px',
                  backgroundColor: '#f1f5f9',
                  fontSize: '9.5px',
                  lineHeight: 1.6,
                }}
              >
                <div style={{ fontWeight: 900, color: '#172B4D', marginBottom: '4px' }}>
                  {isEn ? 'Engineering & Energy Allocation Summary (Non-Double-Counted)' : 'ملخص الفرضيات وتوزيع الطاقة السنوية'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px' }}>
                  <div>
                    {isEn ? 'Monthly Consumption:' : 'الاستهلاك الشهري:'}{' '}
                    <strong>{assumptions.monthlyConsumptionKwh} kWh</strong>
                  </div>
                  <div>
                    {isEn ? 'Electricity Tariff:' : 'التعرفة الكهربائية:'}{' '}
                    <strong>{assumptions.electricityTariffIls} ₪/kWh</strong>
                  </div>
                  <div>
                    {isEn ? 'Peak Sun Hours:' : 'ساعات الذروة:'}{' '}
                    <strong>{assumptions.regionPeakSunHours} h/day</strong>
                  </div>
                  <div>
                    {isEn ? 'Direct Solar Use:' : 'استهلاك مباشر:'}{' '}
                    <strong>{Math.round(report.directSelfConsumedKwh).toLocaleString()} kWh</strong>
                  </div>
                  <div>
                    {isEn ? 'Battery Shifted:' : 'طاقة من البطاريات:'}{' '}
                    <strong>{Math.round(report.batteryShiftedKwh).toLocaleString()} kWh</strong>
                  </div>
                  <div>
                    {isEn ? 'Grid Export:' : 'تصدير فائض:'}{' '}
                    <strong>{Math.round(report.exportedSurplusKwh).toLocaleString()} kWh</strong>
                  </div>
                </div>
              </div>

              {/* Yearly Cashflow Table */}
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '9px',
                }}
              >
                <thead>
                  <tr style={{ backgroundColor: '#172B4D', color: '#ffffff' }}>
                    <th style={{ padding: '5px', border: '1px solid #334155' }}>{isEn ? 'Year' : 'السنة'}</th>
                    <th style={{ padding: '5px', border: '1px solid #334155' }}>{isEn ? 'Est. kWh' : 'الإنتاج (kWh)'}</th>
                    <th style={{ padding: '5px', border: '1px solid #334155' }}>{isEn ? 'Gross Savings' : 'التوفير الإجمالي'}</th>
                    <th style={{ padding: '5px', border: '1px solid #334155' }}>{isEn ? 'O&M' : 'الصيانة'}</th>
                    <th style={{ padding: '5px', border: '1px solid #334155' }}>{isEn ? 'Net Savings' : 'الصافي السنوي'}</th>
                    <th style={{ padding: '5px', border: '1px solid #334155' }}>{isEn ? 'Cumulative' : 'التراكمي'}</th>
                    <th style={{ padding: '5px', border: '1px solid #334155' }}>{isEn ? 'Net Position' : 'صافي الموقف'}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.yearlySeries.map((y, idx) => (
                    <tr
                      key={y.year}
                      style={{
                        backgroundColor: idx % 2 === 0 ? '#ffffff' : '#f8fafc',
                        fontFamily: 'monospace',
                      }}
                    >
                      <td style={{ padding: '4px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 800 }}>
                        {y.year}
                      </td>
                      <td style={{ padding: '4px', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                        {Math.round(y.generationKwh).toLocaleString()}
                      </td>
                      <td style={{ padding: '4px', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                        {formatMoney(y.grossSavingsIls)}
                      </td>
                      <td style={{ padding: '4px', border: '1px solid #cbd5e1', textAlign: 'center' }}>
                        {formatMoney(y.omCostIls)}
                      </td>
                      <td style={{ padding: '4px', border: '1px solid #cbd5e1', textAlign: 'center', color: '#047857', fontWeight: 700 }}>
                        {formatMoney(y.netSavingsIls)}
                      </td>
                      <td style={{ padding: '4px', border: '1px solid #cbd5e1', textAlign: 'center', fontWeight: 700 }}>
                        {formatMoney(y.cumulativeSavingsIls)}
                      </td>
                      <td
                        style={{
                          padding: '4px',
                          border: '1px solid #cbd5e1',
                          textAlign: 'center',
                          fontWeight: 800,
                          color: y.netPositionIls >= 0 ? '#047857' : '#b45309',
                        }}
                      >
                        {formatMoney(y.netPositionIls)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Footer Disclaimer */}
            <div
              style={{
                borderTop: '1px solid #cbd5e1',
                paddingTop: '8px',
                marginTop: '10px',
                fontSize: '8.5px',
                color: '#475569',
                lineHeight: 1.5,
              }}
            >
              <strong>{isEn ? 'Notice:' : 'ملاحظة تقديرية:'}</strong>{' '}
              {isEn ? report.disclaimerEn : report.disclaimerAr}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
