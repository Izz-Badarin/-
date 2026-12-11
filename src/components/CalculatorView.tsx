import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Sun,
  Zap,
  ArrowRight,
  Check,
  AlertTriangle,
  Cable,
  Gauge,
} from 'lucide-react';
import { Project, Product } from '../types';
import { useAppSettings } from '../contexts/SettingsContext';

interface CalculatorViewProps {
  products: Product[];
  onAddProject: (proj: Project) => void;
}

const STANDARD_CABLE_SIZES = [2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150];

export const CalculatorView: React.FC<CalculatorViewProps> = ({ products, onAddProject }) => {
  const { settings, formatMoney } = useAppSettings();

  // Solar / Storage inputs (completely uncapped)
  const [dailyKWh, setDailyKWh] = useState<number>(30);
  const [sunHours, setSunHours] = useState<number>(5.5);
  const [autonomyDays, setAutonomyDays] = useState<number>(1);
  const [panelWattage, setPanelWattage] = useState<number>(720);
  const [clientName, setClientName] = useState<string>('عميل جديد - حاسبة الطاقة');
  const [successMsg, setSuccessMsg] = useState<string>('');

  // Cable & Voltage Drop inputs (completely uncapped)
  const [circuitMode, setCircuitMode] = useState<'dc' | 'ac_1p' | 'ac_3p'>('dc');
  const [conductorMaterial, setConductorMaterial] = useState<'copper' | 'aluminum'>('copper');
  const [systemVoltageV, setSystemVoltageV] = useState<number>(48);
  const [currentAmps, setCurrentAmps] = useState<number>(60);
  const [cableLengthM, setCableLengthM] = useState<number>(25);
  const [cableSectionMm2, setCableSectionMm2] = useState<number>(16);

  // Calculations for Solar System (ILS base pricing)
  const safeSunHours = sunHours > 0 ? sunHours : 0.1;
  const safePanelW = panelWattage > 0 ? panelWattage : 1;
  const peakPowerKW = Number((dailyKWh / safeSunHours).toFixed(2));
  const panelsCount = Math.max(0, Math.ceil((peakPowerKW * 1000) / safePanelW));
  const inverterSizeKW = Math.max(0, Math.ceil(peakPowerKW * 1.2));
  const batteryCapacityKWh = Math.max(0, Math.ceil(dailyKWh * autonomyDays * 1.2));

  // Estimate in ILS base
  const estimatedCostIls = Math.round(
    panelsCount * 380 + inverterSizeKW * 650 + (batteryCapacityKWh / 16) * 6000 + 2500
  );

  // Cable Sizing & Voltage Drop Calculations
  const cableMetrics = useMemo(() => {
    // Resistivity (ohm·mm²/m) at operating temp ~70°C: Copper ≈ 0.021, Aluminum ≈ 0.034
    const rho = conductorMaterial === 'copper' ? 0.021 : 0.034;
    const phaseFactor = circuitMode === 'ac_3p' ? Math.sqrt(3) : 2;
    const safeArea = cableSectionMm2 > 0 ? cableSectionMm2 : 0.0001;
    const safeVolts = systemVoltageV > 0 ? systemVoltageV : 1;

    const voltageDropV = (phaseFactor * rho * cableLengthM * currentAmps) / safeArea;
    const voltageDropPercent = (voltageDropV / safeVolts) * 100;
    const powerLossW =
      circuitMode === 'ac_3p'
        ? 3 * Math.pow(currentAmps, 2) * ((rho * cableLengthM) / safeArea)
        : phaseFactor * Math.pow(currentAmps, 2) * ((rho * cableLengthM) / safeArea);

    // Recommended minimum section for <= 3% voltage drop
    const targetDropV = safeVolts * 0.03;
    const recommendedExactMm2 = targetDropV > 0 ? (phaseFactor * rho * cableLengthM * currentAmps) / targetDropV : 0;
    const recommendedStandardMm2 =
      STANDARD_CABLE_SIZES.find((s) => s >= recommendedExactMm2) || Math.ceil(recommendedExactMm2);

    // Approximate safe ampacity for copper/aluminum in conduit
    const approxMaxAmps = Math.round(
      Math.pow(Math.max(0, cableSectionMm2), 0.72) * (conductorMaterial === 'copper' ? 14.5 : 11.2)
    );

    return {
      voltageDropV: Number(voltageDropV.toFixed(2)),
      voltageDropPercent: Number(voltageDropPercent.toFixed(2)),
      powerLossW: Number(powerLossW.toFixed(1)),
      recommendedExactMm2: Number(recommendedExactMm2.toFixed(2)),
      recommendedStandardMm2,
      approxMaxAmps,
    };
  }, [circuitMode, conductorMaterial, systemVoltageV, currentAmps, cableLengthM, cableSectionMm2]);

  // Advisory Non-Blocking Warnings
  const systemWarnings: string[] = [];
  if (settings.showEngineeringWarnings) {
    if (dailyKWh <= 0) systemWarnings.push('تنبيه: الاستهلاك اليومي صفر أو سالب.');
    if (sunHours < 2.5 || sunHours > 9)
      systemWarnings.push('تنبيه هندسي: ساعات ذروة الشمس الاعتيادية في فلسطين تتراوح بين 4.5 و 6.5 ساعات.');
    if (panelWattage < 100 || panelWattage > 1000)
      systemWarnings.push('تنبيه هندسي: قدرة اللوح المدخلة خارج النطاق التجاري المعتاد (300W–750W).');
    if (autonomyDays < 0 || autonomyDays > 7)
      systemWarnings.push('تنبيه: أيام الاستقلالية غير اعتيادية — تحقق من سعة البطاريات والتكلفة.');
  }

  const cableWarnings: string[] = [];
  if (settings.showEngineeringWarnings) {
    if (cableSectionMm2 <= 0 || cableLengthM < 0 || systemVoltageV <= 0) {
      cableWarnings.push('تنبيه هندسي: تأكد من قيم الجهد أو مقطع الكابل أو الطول (يُقبل أي رقم بدون قيود لكن القيم الصفرية غير فيزيائية).');
    } else {
      if (cableMetrics.voltageDropPercent > 3) {
        cableWarnings.push(
          `تحذير هبوط الجهد: هبوط الجهد ${cableMetrics.voltageDropPercent}% يتجاوز الحد القياسي (3%) — يُنصح برفع مقطع الكابل إلى ${cableMetrics.recommendedStandardMm2} ملم² على الأقل.`
        );
      }
      if (currentAmps > cableMetrics.approxMaxAmps) {
        cableWarnings.push(
          `تنبيه حراري: التيار (${currentAmps}A) يتجاوز التحمل التقديري للمقطع (${cableMetrics.approxMaxAmps}A) وقد يسبب سخونة في الكابل.`
        );
      }
      if (cableSectionMm2 > 400) {
        cableWarnings.push('ملاحظة: المقطع المدخل أكبر من الكابلات القياسية الفردية (>400 ملم²) — تأكد إذا كان المقصود عدة مسارات متوازية.');
      }
    }
  }

  const handleConvertToProject = () => {
    const newProj: Project = {
      id: `proj-${Date.now()}`,
      clientId: `cli-${Date.now()}`,
      clientName: clientName,
      clientPhone: '0590000000',
      clientAddress: settings.locationAr || 'الخليل - فلسطين',
      projectName: `منظومة طاقة شمسية محسوبة (${inverterSizeKW} كيلوواط)`,
      status: 'quotation',
      totalContractValue: estimatedCostIls,
      startDate: new Date().toISOString().split('T')[0],
      assignedEngineer: settings.managers[0]?.name || 'م. مالك حريبات',
      materials: [
        {
          productId: products[0]?.id || 'p1',
          productName: `لوح شمسي ${panelWattage} واط (${panelsCount} لوح)`,
          quantity: panelsCount,
          unitCost: 380,
        },
        {
          productId: products[1]?.id || 'p2',
          productName: `عاكس هجين Deye ${inverterSizeKW} كيلوواط`,
          quantity: 1,
          unitCost: 6100,
        },
      ],
      milestones: [
        {
          id: `m-${Date.now()}`,
          title: 'دفعة مقدمة',
          amount: Math.round(estimatedCostIls * 0.5),
          dueDate: new Date().toISOString().split('T')[0],
          status: 'pending',
        },
      ],
      sitePhotos: [],
      notes: `تم توليد هذا العرض عبر الحاسبة الهندسية (${settings.companyNameAr}) — كابل مقترح ${cableSectionMm2}mm² بطول ${cableLengthM}m.`,
    };

    onAddProject(newProj);
    setSuccessMsg('تم تحويل المقترح الهندسي إلى عرض سعر / مشروع بنجاح!');
    setTimeout(() => setSuccessMsg(''), 4000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg">
        <h2 className="text-xl font-bold text-white flex items-center gap-2">
          <Calculator className="w-6 h-6 text-amber-400" />
          الحاسبة الهندسية الحرة للطاقة والكابلات (بدون قيود حد أعلى أو أدنى)
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          أدخل أي رقم تريده بحرية تامة في الأحمال أو مقاطع وأطوال الكابلات — مع تنبيهات هندسية ذكية لحماية النظام من هبوط الجهد أو الحرارة.
        </p>
      </div>

      {/* Section 1: Solar Sizing */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-slate-900/90 rounded-2xl p-6 border border-slate-800 shadow-lg space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Zap className="w-5 h-5 text-amber-400" /> مدخلات الأحمال واستهلاك الموقع (إدخال رقمي حر)
          </h3>

          <div className="space-y-4 text-xs">
            <div>
              <label className="block text-slate-300 font-medium mb-1">اسم العميل أو المشروع المقترح</label>
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:ring-1 focus:ring-amber-400"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-300 font-medium mb-1">
                  الاستهلاك اليومي (kWh / يوم)
                </label>
                <input
                  type="number"
                  step="any"
                  value={dailyKWh}
                  onChange={(e) => setDailyKWh(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
                <input
                  type="range"
                  min="5"
                  max="500"
                  step="5"
                  value={Math.min(500, Math.max(5, dailyKWh || 0))}
                  onChange={(e) => setDailyKWh(Number(e.target.value))}
                  className="w-full accent-amber-500 mt-1.5"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">ساعات ذروة الشمس اليومية</label>
                <input
                  type="number"
                  step="any"
                  value={sunHours}
                  onChange={(e) => setSunHours(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
                <input
                  type="range"
                  min="2"
                  max="10"
                  step="0.5"
                  value={Math.min(10, Math.max(2, sunHours || 0))}
                  onChange={(e) => setSunHours(Number(e.target.value))}
                  className="w-full accent-amber-500 mt-1.5"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">قدرة اللوح الواحد (Watt)</label>
                <input
                  type="number"
                  step="any"
                  value={panelWattage}
                  onChange={(e) => setPanelWattage(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">أيام الاستقلالية (Autonomy Days)</label>
                <input
                  type="number"
                  step="any"
                  value={autonomyDays}
                  onChange={(e) => setAutonomyDays(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>
            </div>

            {systemWarnings.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 space-y-1">
                {systemWarnings.map((w, i) => (
                  <div key={i} className="flex items-start gap-1.5 text-[11px] font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Results Output */}
        <div className="bg-slate-900/90 rounded-2xl p-6 border border-amber-500/30 shadow-lg flex flex-col justify-between space-y-5">
          <div className="space-y-4">
            <h3 className="text-base font-bold text-amber-400 flex items-center gap-2 border-b border-slate-800 pb-3">
              <Sun className="w-5 h-5 text-amber-400" /> المقترح الهندسي الموصى به ({settings.companyNameAr})
            </h3>

            <div className="grid grid-cols-2 gap-4">
              <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 text-center">
                <span className="text-xs text-slate-400">عدد الألواح المطلوبة ({panelWattage}W)</span>
                <p className="text-2xl font-black text-white mt-1">
                  {panelsCount} <span className="text-xs font-normal text-amber-400">لوح</span>
                </p>
              </div>

              <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 text-center">
                <span className="text-xs text-slate-400">قدرة الإنفرتر الهجين</span>
                <p className="text-2xl font-black text-white mt-1">
                  {inverterSizeKW} <span className="text-xs font-normal text-amber-400">كيلوواط</span>
                </p>
              </div>

              <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 text-center">
                <span className="text-xs text-slate-400">سعة بطاريات التخزين</span>
                <p className="text-2xl font-black text-white mt-1">
                  {batteryCapacityKWh} <span className="text-xs font-normal text-amber-400">كيلوواط ساعة</span>
                </p>
              </div>

              <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 text-center">
                <span className="text-xs text-slate-400">التكلفة الإجمالية التقديرية</span>
                <p className="text-xl font-black text-emerald-400 mt-1 font-mono">{formatMoney(estimatedCostIls)}</p>
              </div>
            </div>

            {successMsg && (
              <div className="p-3 bg-emerald-950/40 border border-emerald-500/30 rounded-xl text-emerald-400 text-xs text-center flex items-center justify-center gap-2">
                <Check className="w-4 h-4" /> {successMsg}
              </div>
            )}
          </div>

          <button
            onClick={handleConvertToProject}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 transition flex items-center justify-center gap-2"
          >
            تحويل المقترح إلى عرض سعر / مشروع رسمي
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Section 2: Uncapped Cable Sizing & Voltage Drop Calculator */}
      <div className="bg-slate-900/90 rounded-2xl p-6 border border-slate-800 shadow-lg space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Cable className="w-5 h-5 text-amber-400" />
              حاسبة مقاطع الكابلات وهبوط الجهد (DC / AC Cable & Voltage Drop — بدون حدود)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              اختر مقطعاً قياسياً أو اكتب أي مقطع مخصص (مثل 1.5 أو 120 أو 400 ملم²) وأي طول أو تيار مع تنبيه فوري عند تجاوز 3% هبوط جهد.
            </p>
          </div>
          <span
            className={`px-3 py-1 rounded-xl text-xs font-bold border ${
              cableMetrics.voltageDropPercent <= 3
                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                : 'bg-red-500/15 border-red-500/30 text-red-400'
            }`}
          >
            هبوط الجهد الحالي: {cableMetrics.voltageDropPercent}% ({cableMetrics.voltageDropV}V)
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 text-xs">
          <div className="lg:col-span-2 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-300 font-medium mb-1">نوع الدائرة</label>
                <select
                  value={circuitMode}
                  onChange={(e) => setCircuitMode(e.target.value as 'dc' | 'ac_1p' | 'ac_3p')}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                >
                  <option value="dc">تيار مستمر (DC - ألواح/بطاريات)</option>
                  <option value="ac_1p">تيار متردد (AC 1-Phase 220V)</option>
                  <option value="ac_3p">تيار متردد (AC 3-Phase 380V)</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">مادة الموصل</label>
                <select
                  value={conductorMaterial}
                  onChange={(e) => setConductorMaterial(e.target.value as 'copper' | 'aluminum')}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                >
                  <option value="copper">نحاس نقي (Copper)</option>
                  <option value="aluminum">ألمنيوم (Aluminum)</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">الجهد التشغيلي (Volt)</label>
                <input
                  type="number"
                  step="any"
                  value={systemVoltageV}
                  onChange={(e) => setSystemVoltageV(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">التيار المار (Ampere)</label>
                <input
                  type="number"
                  step="any"
                  value={currentAmps}
                  onChange={(e) => setCurrentAmps(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">طول المسار أحادي الاتجاه (متر)</label>
                <input
                  type="number"
                  step="any"
                  value={cableLengthM}
                  onChange={(e) => setCableLengthM(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">مقطع الكابل المختار (mm² — حر)</label>
                <input
                  type="number"
                  step="any"
                  value={cableSectionMm2}
                  onChange={(e) => setCableSectionMm2(Number(e.target.value))}
                  className="w-full bg-slate-950 border border-amber-500/40 rounded-xl px-3 py-2 text-amber-300 font-mono font-bold"
                />
              </div>
            </div>

            {/* Quick Select Cable Gauge Buttons */}
            <div>
              <span className="block text-slate-400 mb-2">اختيار سريع للمقاسات القياسية (أو اكتب أي رقم يدوياً أعلاه):</span>
              <div className="flex flex-wrap gap-1.5">
                {STANDARD_CABLE_SIZES.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setCableSectionMm2(sz)}
                    className={`px-2.5 py-1.5 rounded-lg font-mono font-bold transition border ${
                      cableSectionMm2 === sz
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-amber-500/40'
                    }`}
                  >
                    {sz} mm²
                  </button>
                ))}
              </div>
            </div>

            {cableWarnings.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 space-y-1.5">
                {cableWarnings.map((w, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs font-semibold">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-slate-950/70 rounded-2xl p-4 border border-slate-800 space-y-3 flex flex-col justify-between">
            <h4 className="font-bold text-amber-400 flex items-center gap-1.5 border-b border-slate-800 pb-2">
              <Gauge className="w-4 h-4" /> نتائج فحص الكابل الهندسية
            </h4>

            <div className="space-y-2.5">
              <div className="flex justify-between">
                <span className="text-slate-400">هبوط الجهد (فولت):</span>
                <span className="font-mono font-bold text-white">{cableMetrics.voltageDropV} V</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">نسبة الفاقد بالجهد:</span>
                <span
                  className={`font-mono font-bold ${
                    cableMetrics.voltageDropPercent <= 3 ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {cableMetrics.voltageDropPercent}%
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">الفاقد الحراري بالكابل:</span>
                <span className="font-mono font-bold text-amber-400">{cableMetrics.powerLossW} W</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">التحمل الأمبيري التقديري:</span>
                <span className="font-mono font-bold text-sky-400">{cableMetrics.approxMaxAmps} A</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-800">
                <span className="text-slate-300 font-bold">المقطع الموصى به (≤3%):</span>
                <span className="font-mono font-black text-emerald-400">
                  {cableMetrics.recommendedStandardMm2} mm²
                </span>
              </div>
            </div>

            <div className="text-[11px] text-slate-400 bg-slate-900/90 p-2.5 rounded-xl border border-slate-800">
              المقطع النظري الدقيق: <span className="font-mono text-white">{cableMetrics.recommendedExactMm2} mm²</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
