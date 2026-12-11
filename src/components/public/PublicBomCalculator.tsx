import React, { useMemo, useState } from 'react';
import { Calculator, CheckCircle2, MessageCircle, Plus } from 'lucide-react';

interface BomSummary {
  targetKw: number;
  panelWatt: number;
  panelCount: number;
  actualKwp: number;
  inverterLabel: string;
  batteryKwh: number;
  cableMeters: number;
  mc4Pairs: number;
  mode: 'hybrid' | 'ongrid' | 'offgrid';
  phase: '1p' | '3p';
}

interface PublicBomCalculatorProps {
  onSendBomWhatsApp: (summaryText: string) => void;
  onAddBomToInquiry: (title: string, summary: string) => void;
  sectionTitle?: string;
  sectionSubtitle?: string;
}

const PRESET_CAPACITIES = [5, 8, 12, 20, 30, 50];
const PANEL_WATT_OPTIONS = [580, 585, 720];

export const PublicBomCalculator: React.FC<PublicBomCalculatorProps> = ({
  onSendBomWhatsApp,
  onAddBomToInquiry,
  sectionTitle,
  sectionSubtitle,
}) => {
  const [targetKw, setTargetKw] = useState<number>(12);
  const [panelWatt, setPanelWatt] = useState<number>(720);
  const [mode, setMode] = useState<'hybrid' | 'ongrid' | 'offgrid'>('hybrid');
  const [phase, setPhase] = useState<'1p' | '3p'>('3p');
  const [addedToast, setAddedToast] = useState(false);

  const bom = useMemo<BomSummary>(() => {
    const safeKw = Math.max(3, Math.min(150, targetKw));
    const panelCount = Math.ceil((safeKw * 1000) / panelWatt);
    const actualKwp = Number(((panelCount * panelWatt) / 1000).toFixed(2));

    const effectivePhase: '1p' | '3p' = safeKw >= 12 ? '3p' : phase;
    let inverterCapacity = 5;
    if (safeKw > 35) inverterCapacity = 50;
    else if (safeKw > 20) inverterCapacity = 30;
    else if (safeKw > 12) inverterCapacity = 20;
    else if (safeKw > 8) inverterCapacity = 12;
    else if (safeKw > 5) inverterCapacity = 8;

    const inverterLabel =
      mode === 'hybrid'
        ? `عاكس هجين Deye ${inverterCapacity}kW (${effectivePhase === '3p' ? '3 فاز' : '1 فاز'})`
        : mode === 'offgrid'
          ? `عاكس معزول عن الشبكة Off-Grid Deye ${inverterCapacity}kW (${effectivePhase === '3p' ? '3 فاز' : '1 فاز'})`
          : `عاكس On-Grid Deye ${inverterCapacity}kW (${effectivePhase === '3p' ? '3 فاز' : '1 فاز'})`;

    const batteryKwh =
      mode === 'hybrid'
        ? safeKw <= 6
          ? 6.14
          : safeKw <= 12
            ? 16
            : safeKw <= 25
              ? 32
              : 61.4
        : mode === 'offgrid'
          ? safeKw <= 6
            ? 12.28
            : safeKw <= 12
              ? 32
              : safeKw <= 25
                ? 48
                : 64
          : 0;

    const cableMeters = Math.max(40, Math.round(panelCount * 5.5));
    const mc4Pairs = Math.max(4, Math.ceil(panelCount / 4) * 2);

    return {
      targetKw: safeKw,
      panelWatt,
      panelCount,
      actualKwp,
      inverterLabel,
      batteryKwh,
      cableMeters,
      mc4Pairs,
      mode,
      phase: effectivePhase,
    };
  }, [targetKw, panelWatt, mode, phase]);

  const modeTitle =
    bom.mode === 'hybrid'
      ? 'هجينة مع بطاريات'
      : bom.mode === 'offgrid'
        ? 'أوف جريد (مستقلة بدون شبكة)'
        : 'أون-جريد';

  const formattedSummary = [
    `قدرة المنظومة المطلوبة: ${bom.targetKw} kW (${modeTitle})`,
    `عدد الألواح: ${bom.panelCount} لوح Jinko بقدرة ${bom.panelWatt}W (إجمالي ${bom.actualKwp} kWp)`,
    `العاكس المقترح: ${bom.inverterLabel}`,
    bom.batteryKwh > 0
      ? `تخزين البطاريات المقترح: ${bom.batteryKwh} kWh (LiFePO4${bom.mode === 'offgrid' ? ' استقلالية كاملة عن الشبكة' : ''})`
      : 'التخزين: بدون بطاريات (ربط مباشر على الشبكة)',
    `ملحقات التمديد: ${bom.cableMeters} م كابل PV 6mm² + ${bom.mc4Pairs} زوج MC4 + حماية DC/AC SPD`,
  ].join('\n');

  return (
    <section id="calculator" className="py-10 lg:py-14">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="space-y-2 max-w-2xl">
          <div className="text-xs font-bold text-[#06294e] dark:text-[#ff944d]">
            أداة تخطيط وحصر المكونات الهندسية
          </div>
          <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
            {sectionTitle || 'حاسبة المنظومة الشمسية وجدول الكميات التقديري'}
          </h2>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
            {sectionSubtitle ||
              'حدّد القدرة المطلوبة ونوع المنظومة ليتم حساب المكونات القياسية فوراً وإرسالها لفريق الهندسة لاعتماد العرض النهائي.'}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Controls Column */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900/90 border border-[#d5e0ec] dark:border-slate-800 rounded-2xl p-6 space-y-6 flex flex-col justify-between shadow-[0_4px_18px_-6px_rgba(6,41,78,0.06)] dark:shadow-none">
            <div className="space-y-5">
              <div>
                <div className="flex items-center justify-between text-xs mb-2">
                  <label htmlFor="bom-kw-range" className="font-bold text-slate-900 dark:text-white">
                    سعة المنظومة المطلوبة (kW)
                  </label>
                  <span className="font-mono font-black text-[#f37021] dark:text-[#ff944d] text-base tabular-nums">
                    {targetKw} kW
                  </span>
                </div>
                <input
                  id="bom-kw-range"
                  type="range"
                  min={3}
                  max={100}
                  step={1}
                  value={targetKw}
                  onChange={(e) => setTargetKw(Number(e.target.value))}
                  className="w-full accent-[#f37021] cursor-pointer"
                />
                <div className="flex flex-wrap gap-1.5 mt-3">
                  {PRESET_CAPACITIES.map((kw) => (
                    <button
                      key={kw}
                      type="button"
                      onClick={() => setTargetKw(kw)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold font-mono tabular-nums transition ${
                        targetKw === kw
                          ? 'bg-[#06294e] text-white dark:bg-[#f37021]'
                          : 'bg-[#f4f7fb] dark:bg-slate-950 text-slate-700 dark:text-slate-300 border border-[#d5e0ec] dark:border-slate-800 hover:border-[#06294e]/40 dark:hover:border-slate-700'
                      }`}
                    >
                      {kw} kW
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white mb-2">
                  قدرة لوح Jinko المفضّل
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {PANEL_WATT_OPTIONS.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setPanelWatt(w)}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold font-mono tabular-nums border transition ${
                        panelWatt === w
                          ? 'bg-[#06294e] text-white border-[#06294e] dark:bg-[#f37021] dark:border-[#f37021]'
                          : 'bg-[#f4f7fb] dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-[#d5e0ec] dark:border-slate-800 hover:border-[#06294e]/40 dark:hover:border-slate-700'
                      }`}
                    >
                      {w} W
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white mb-2">نوع النظام</div>
                  <div className="grid grid-cols-3 gap-1.5 bg-[#f4f7fb] dark:bg-slate-950 p-1 rounded-xl border border-[#d5e0ec] dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setMode('hybrid')}
                      className={`py-2 px-2 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                        mode === 'hybrid'
                          ? 'bg-[#06294e] text-white dark:bg-[#f37021]'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      هجين + بطاريات
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('ongrid')}
                      className={`py-2 px-2 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                        mode === 'ongrid'
                          ? 'bg-[#06294e] text-white dark:bg-[#f37021]'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      أون-جريد
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('offgrid')}
                      className={`py-2 px-2 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                        mode === 'offgrid'
                          ? 'bg-[#06294e] text-white dark:bg-[#f37021]'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      أوف جريد - بدون شبكة
                    </button>
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white mb-2">نوع الكهرباء</div>
                  <div className="grid grid-cols-2 gap-1.5 bg-[#f4f7fb] dark:bg-slate-950 p-1 rounded-xl border border-[#d5e0ec] dark:border-slate-800">
                    <button
                      type="button"
                      disabled={targetKw >= 12}
                      onClick={() => setPhase('1p')}
                      className={`py-2 px-2 rounded-lg text-xs font-bold transition disabled:opacity-40 ${
                        bom.phase === '1p'
                          ? 'bg-[#06294e] text-white dark:bg-[#f37021]'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      1 فاز
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhase('3p')}
                      className={`py-2 px-2 rounded-lg text-xs font-bold transition ${
                        bom.phase === '3p'
                          ? 'bg-[#06294e] text-white dark:bg-[#f37021]'
                          : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                      }`}
                    >
                      3 فاز
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-4 border-t border-[#e1eaf3] dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[#06294e] dark:text-[#ff944d] shrink-0" />
              <span>الأرقام تقديرية وتخضع للمعاينة الهندسية وتوجيه الأسطح في موقع العميل.</span>
            </div>
          </div>

          {/* Output BOM Column */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900/90 border border-[#d5e0ec] dark:border-slate-800 rounded-2xl p-6 flex flex-col justify-between gap-6 shadow-[0_4px_18px_-6px_rgba(6,41,78,0.06)] dark:shadow-none">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#e1eaf3] dark:border-slate-800 pb-3">
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                  جدول الكميات والمكونات المقترحة
                </h3>
                <span className="text-xs font-mono font-bold text-[#06294e] dark:text-[#ff944d] tabular-nums">
                  {bom.actualKwp} kWp
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="bg-[#f4f7fb] dark:bg-slate-950/75 border border-[#d5e0ec] dark:border-slate-800 rounded-xl p-4 space-y-1">
                  <div className="text-slate-500 dark:text-slate-400">عدد ألواح Jinko المطلوبة</div>
                  <div className="text-xl font-black text-slate-900 dark:text-white font-mono tabular-nums">
                    {bom.panelCount} لوح ({bom.panelWatt}W)
                  </div>
                </div>

                <div className="bg-[#f4f7fb] dark:bg-slate-950/75 border border-[#d5e0ec] dark:border-slate-800 rounded-xl p-4 space-y-1">
                  <div className="text-slate-500 dark:text-slate-400">العاكس المقترح (Inverter)</div>
                  <div className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                    {bom.inverterLabel}
                  </div>
                </div>

                <div className="bg-[#f4f7fb] dark:bg-slate-950/75 border border-[#d5e0ec] dark:border-slate-800 rounded-xl p-4 space-y-1">
                  <div className="text-slate-500 dark:text-slate-400">سعة تخزين البطاريات (LiFePO4)</div>
                  <div className="text-xl font-black text-[#f37021] dark:text-[#ff944d] font-mono tabular-nums">
                    {bom.batteryKwh > 0 ? `${bom.batteryKwh} kWh` : 'بدون بطاريات'}
                  </div>
                </div>

                <div className="bg-[#f4f7fb] dark:bg-slate-950/75 border border-[#d5e0ec] dark:border-slate-800 rounded-xl p-4 space-y-1">
                  <div className="text-slate-500 dark:text-slate-400">كوابل الحماية والتوصيل</div>
                  <div className="text-sm font-bold text-slate-700 dark:text-slate-200 leading-snug tabular-nums">
                    {bom.cableMeters} م كابل PV 6mm² · {bom.mc4Pairs} زوج MC4 · حماية SPD
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {addedToast && (
                <div className="px-3.5 py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>تمت إضافة مواصفات المنظومة إلى قائمة الاستفسار وطلب السعر.</span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3">
                <button
                  type="button"
                  onClick={() => onSendBomWhatsApp(formattedSummary)}
                  className="flex-1 py-3 px-4 rounded-xl bg-[#f37021] hover:bg-[#d95d14] text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>إرسال جدول الكميات عبر واتساب</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onAddBomToInquiry(
                      `منظومة مقترحة ${bom.targetKw}kW (${bom.panelCount} لوح × ${bom.panelWatt}W)`,
                      formattedSummary
                    );
                    setAddedToast(true);
                    window.setTimeout(() => setAddedToast(false), 3500);
                  }}
                  className="py-3 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-[#d5e0ec] dark:border-slate-700 text-slate-800 dark:text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition whitespace-nowrap"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>أضف لقائمة الاستفسار</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
