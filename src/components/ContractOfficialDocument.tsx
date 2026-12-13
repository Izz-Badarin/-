import React from 'react';
import {
  AppSettings,
  ContractAccessoryLine,
  ContractCurrencyCode,
  ContractEquipmentItem,
  ContractMountingSurface,
  ContractState,
  MaintenanceReason,
} from '../types';
import { COMPANY_INFO, CONTRACT_CURRENCY_META } from '../mockData';
import { MOUNTING_SURFACE_META, recalculateContractMilestonesAndSummary } from '../utils/contractCalculator';
import {
  computeBatteryWarrantyInfo,
  ContractPowerSourceBadgeInfo,
} from '../utils/batteryWarrantyMonitor';
import { RawafidLogo } from './RawafidLogo';

export interface ContractDocumentMetrics {
  inverterKw: number;
  solarKwp: number;
  windKw: number;
  batteryKwh: number;
  panelCount: number;
}

export interface ContractDocumentSystemCounts {
  panelCount: number;
  inverterKw: number;
  windKw: number;
  batteryCount: number;
  solarKwp: number;
  batteryKwh: number;
}

interface ContractOfficialDocumentProps {
  state: ContractState;
  settings: AppSettings;
  catalog: ContractEquipmentItem[];
  metrics: ContractDocumentMetrics;
  systemCounts: ContractDocumentSystemCounts;
  effectiveSurface: ContractMountingSurface;
  appendix2Lines: ContractAccessoryLine[];
  showAppendix2InPrint: boolean;
  effectiveLogoUrl?: string | null;
  formatMoney: (amount: number, currency?: ContractCurrencyCode) => string;
  addMonthsIso: (baseIso: string, monthsToAdd: number) => string;
}

function splitTermsIntoBullets(rawText?: string): string[] {
  if (!rawText) return [];
  return rawText
    .split(/\r?\n/)
    .map((line) => line.replace(/^[•\-–*\d.)\s]+/, '').trim())
    .filter(Boolean);
}

function computeVatBreakdown(total: number, taxMode: 'inclusive' | 'exclusive', vatRatePercent: number) {
  const safeTotal = Math.max(0, Number(total) || 0);
  const safeVat = Math.max(0, Number(vatRatePercent) || 16);
  const factor = 1 + safeVat / 100;

  if (taxMode === 'inclusive') {
    const netAmount = factor > 0 ? Number((safeTotal / factor).toFixed(2)) : safeTotal;
    const vatAmount = Number((safeTotal - netAmount).toFixed(2));
    return {
      vatRate: safeVat,
      netAmount,
      vatAmount,
      grossTotal: safeTotal,
      isInclusive: true,
    };
  }

  const vatAmount = Number(((safeTotal * safeVat) / 100).toFixed(2));
  const grossTotal = Number((safeTotal + vatAmount).toFixed(2));
  return {
    vatRate: safeVat,
    netAmount: safeTotal,
    vatAmount,
    grossTotal,
    isInclusive: false,
  };
}

export const ContractOfficialDocument: React.FC<ContractOfficialDocumentProps> = ({
  state,
  settings,
  catalog,
  metrics,
  systemCounts,
  effectiveSurface,
  appendix2Lines,
  showAppendix2InPrint,
  effectiveLogoUrl,
  formatMoney,
  addMonthsIso,
}) => {
  const vatRate = settings.vatRate ?? 16;
  const vatBreakdown = computeVatBreakdown(state.contractTotal, state.taxMode, vatRate);
  const embeddedMaintMonths = state.freeMaintMonths === 12 ? 12 : 6;
  const embeddedMaintLabel = embeddedMaintMonths === 12 ? 'سنة كاملة (12 شهراً)' : '6 أشهر';
  const milestoneSummary = recalculateContractMilestonesAndSummary({
    contractTotal: state.contractTotal,
    paymentMilestones: state.paymentMilestones,
    paymentHistory: state.paymentHistory,
    downPayment: state.downPayment,
  });

  const renderPageWatermark = () => (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-0">
      <div className="opacity-[0.075] -rotate-10">
        <RawafidLogo variant="full" width={420} height={280} customSrc={effectiveLogoUrl || undefined} />
      </div>
    </div>
  );

  const renderPageHeader = (copyLabel: string) => {
    const m0 = settings.managers[0] || COMPANY_INFO.managers[0];
    const m1 = settings.managers[1] || COMPANY_INFO.managers[1];
    return (
      <div className="flex justify-between items-center border-b-[2px] border-[#06294e] pb-2 mb-2.5 gap-2.5">
        <div className="text-right flex-1">
          <h2 className="text-[1.08rem] font-black text-[#06294e] leading-tight">{settings.companyNameAr}</h2>
          <div className="text-[0.72rem] font-bold text-[#f37021]">{settings.taglineAr}</div>
          <div className="text-[0.67rem] text-[#475569] mt-0.5 tabular-nums">
            {settings.locationAr} | إدارة: {m0.name} ({m0.phone}) {m1 ? `• ${m1.name} (${m1.phone})` : ''}
          </div>
        </div>

        <div className="shrink-0 text-center flex flex-col items-center justify-center">
          <RawafidLogo variant="full" width={110} height={74} customSrc={effectiveLogoUrl || undefined} />
          <div className="text-[0.63rem] font-extrabold text-[#f37021] mt-0.5">{copyLabel}</div>
        </div>

        <div className="text-left flex-1" dir="ltr">
          <h2 className="text-[0.86rem] font-black text-[#06294e] tracking-wide">{settings.companyNameEn}</h2>
          <div className="text-[0.69rem] font-bold text-[#f37021]">{settings.taglineEn}</div>
          <div className="text-[0.66rem] text-[#475569] mt-0.5">
            {settings.locationEn} | {settings.agentsEn}
          </div>
        </div>
      </div>
    );
  };

  const renderPageFooter = (pageNum: number, totalPages: number, copyLabel: string) => {
    const m0 = settings.managers[0] || COMPANY_INFO.managers[0];
    const m1 = settings.managers[1] || COMPANY_INFO.managers[1];
    return (
      <div className="relative z-10 border-t-[1.5px] border-[#06294e] pt-1.5 mt-2 flex justify-between items-center text-[0.7rem] text-[#475569] font-bold">
        <div className="tabular-nums">
          {settings.companyNameAr} — {settings.locationAr} | {m0.phone}
          {m1 ? ` / ${m1.phone}` : ''}
        </div>
        <div>{copyLabel}</div>
        <div className="bg-[#06294e] text-white px-2.5 py-0.5 rounded font-extrabold text-[0.72rem] tabular-nums">
          صفحة {pageNum} من {totalPages}
        </div>
      </div>
    );
  };

  const renderDocTitleBar = (title: string, metaItems: string[]) => (
    <div className="bg-[#06294e] text-white py-2 px-3.5 rounded-lg flex flex-wrap justify-between items-center gap-2 mb-2.5 border-b-[3px] border-[#f37021]">
      <h3 className="text-[0.94rem] font-black leading-snug">{title}</h3>
      <div className="flex items-center gap-2 text-[0.72rem] font-bold font-mono tabular-nums">
        {metaItems.map((m, idx) => (
          <React.Fragment key={idx}>
            {idx > 0 && <span className="text-white/40">|</span>}
            <span>{m}</span>
          </React.Fragment>
        ))}
      </div>
    </div>
  );

  const renderPartiesTable = (firstRole: string, secondRole: string) => {
    const m0 = settings.managers[0] || COMPANY_INFO.managers[0];
    const m1 = settings.managers[1] || COMPANY_INFO.managers[1];
    return (
      <table className="w-full border-collapse mb-2.5 text-[0.76rem] bg-white/95">
        <thead>
          <tr>
            <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[18%] text-center">
              البيان
            </th>
            <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[41%] text-center">
              الطرف الأول ({firstRole})
            </th>
            <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[41%] text-center">
              الطرف الثاني ({secondRole})
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border border-[#94a3b8] p-1.5 bg-slate-50 font-bold text-[#06294e] text-center">
              الاسم / الجهة
            </td>
            <td className="border border-[#94a3b8] p-1.5 font-bold">{settings.companyNameAr}</td>
            <td className="border border-[#94a3b8] p-1.5 font-bold">{state.clientName || '—'}</td>
          </tr>
          <tr>
            <td className="border border-[#94a3b8] p-1.5 bg-slate-50 font-bold text-[#06294e] text-center">
              العنوان / الموقع
            </td>
            <td className="border border-[#94a3b8] p-1.5">{settings.locationAr}</td>
            <td className="border border-[#94a3b8] p-1.5">{state.clientAddress || '—'}</td>
          </tr>
          <tr>
            <td className="border border-[#94a3b8] p-1.5 bg-slate-50 font-bold text-[#06294e] text-center">
              الهوية / التسجيل
            </td>
            <td className="border border-[#94a3b8] p-1.5">{settings.agentsAr}</td>
            <td className="border border-[#94a3b8] p-1.5 font-mono tabular-nums">{state.clientId || '—'}</td>
          </tr>
          <tr>
            <td className="border border-[#94a3b8] p-1.5 bg-slate-50 font-bold text-[#06294e] text-center">
              المفوض / الهاتف
            </td>
            <td className="border border-[#94a3b8] p-1.5 tabular-nums">
              {m0.name} ({m0.phone}) {m1 ? `/ ${m1.name} (${m1.phone})` : ''}
            </td>
            <td className="border border-[#94a3b8] p-1.5 font-mono tabular-nums">{state.clientPhone || '—'}</td>
          </tr>
        </tbody>
      </table>
    );
  };

  const renderClauseBlock = (articleNum: string, title: string, bullets: React.ReactNode[], extraTop?: React.ReactNode) => (
    <div className="mb-2.5">
      <div className="flex items-center gap-2 bg-slate-100/95 border border-[#cbd5e1] border-b-[#06294e] rounded-t-md py-1 px-2.5">
        <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-[#06294e] text-white text-[0.68rem] font-black shrink-0">
          {articleNum}
        </span>
        <span className="text-[0.83rem] font-extrabold text-[#06294e] leading-tight">{title}</span>
      </div>
      <div className="border border-t-0 border-[#cbd5e1] rounded-b-md bg-white/95 px-3 py-1.5 space-y-1.5">
        {extraTop}
        <ul className="list-disc pr-4 space-y-1 text-[0.755rem] text-[#1e293b] leading-[1.5]">
          {bullets.map((b, idx) => (
            <li key={idx}>{b}</li>
          ))}
        </ul>
      </div>
    </div>
  );

  const renderComprehensivePricingBox = (mode: 'turnkey' | 'supply' | 'maintenance') => {
    const totalVal = Math.max(0, Number(state.contractTotal) || 0);
    const downPay = Math.max(0, Number(state.downPayment) || 0);
    const remaining = Math.max(0, totalVal - downPay);
    const eachInstallment = state.installmentsCount > 0 ? remaining / state.installmentsCount : 0;
    const downPct = totalVal > 0 ? Math.round((downPay / totalVal) * 100) : 0;
    const remPct = Math.max(0, 100 - downPct);
    const currencyFull = CONTRACT_CURRENCY_META[state.currency].name;

    const scopePoints =
      mode === 'turnkey'
        ? [
            'توريد كافة المعدات والألواح والعاكس والبطاريات المعتمدة في ملحق رقم (1) جديدة ومطابقة للمواصفات المصنعية.',
            'توريد الهياكل المعدنية المجلفنة والكوابل والقواطع وأنظمة الحماية والتأريض المعتمدة في ملحق رقم (2).',
            'أعمال التركيب الهندسي والتمديدات والفحص والبرمجة والتشغيل التجريبي وتفعيل تطبيق المراقبة الذكي عبر Wi-Fi.',
            `الصيانة الوقائية والدورية الرسمية المدمجة لمدة (${embeddedMaintLabel}) دون أي رسوم كشف أو عمالة إضافية.`,
            vatBreakdown.isInclusive
              ? `السعر المعتمد شامل بالكامل لضريبة القيمة المضافة (${vatBreakdown.vatRate}%) ولا يترتب على العميل أي إضافات مخفية لنفس النطاق.`
              : `السعر المعتمد أساسي قبل الضريبة (${vatBreakdown.vatRate}%)، والإجمالي النهائي المستحق شاملاً الضريبة هو (${formatMoney(vatBreakdown.grossTotal)}).`,
          ]
        : mode === 'supply'
          ? [
              'توريد وتسليم كافة المعدات والأجهزة المحددة في ملحق رقم (1) بحالة جديدة ومغلفة مع كفالاتها المصنعية الأصلية.',
              'تسليم المعدات في موقع التسليم المتفق عليه أو مستودعات الشركة وفق محضر الاستلام الموقّع.',
              'السعر يقتصر على قيمة المعدات الموردة فقط ولا يشمل الهياكل أو التركيب الميداني أو أجور العمالة.',
              vatBreakdown.isInclusive
                ? `السعر شامل لضريبة القيمة المضافة (${vatBreakdown.vatRate}%) حسب الأصول القانونية.`
                : `السعر أساسي قبل الضريبة (${vatBreakdown.vatRate}%)، والإجمالي شاملاً الضريبة هو (${formatMoney(vatBreakdown.grossTotal)}).`,
            ]
          : [
              `تنفيذ (${state.visitsPerYear || 4}) زيارات صيانة تفقدية وقائية مجدولة سنوياً حسب القائمة الهندسية (Check List).`,
              'تغطية كافة مصاريف تنقلات الطواقم الهندسية والفنية إلى موقع العميل والدعم الفني والمتابعة عن بُعد.',
              'تحديث برمجيات العاكس ومعايرة إعدادات البطاريات وفحص القواطع والتأريض والتوصيلات الحرارية.',
              'لا يشمل السعر أثمان قطع الغيار المستبدلة خارج الكفالة المصنعية أو أعمال التنظيف المتكرر ما لم يُنص عليه بالملحق.',
            ];

    return (
      <div className="space-y-1.5">
        <table className="w-full border-collapse text-[0.74rem] bg-white">
          <thead>
            <tr className="bg-[#06294e] text-white">
              <th className="border border-[#06294e] p-1.5 text-center">
                {mode === 'maintenance' ? 'رسوم الصيانة السنوية' : 'السعر الإجمالي للعقد'}
              </th>
              <th className="border border-[#06294e] p-1.5 text-center">الدفعة الأولى عند التوقيع</th>
              <th className="border border-[#06294e] p-1.5 text-center">الرصيد المتبقي</th>
              <th className="border border-[#06294e] p-1.5 text-center">جدولة الأقساط / الشيكات</th>
            </tr>
          </thead>
          <tbody>
            <tr className="text-center font-extrabold tabular-nums">
              <td className="border border-[#94a3b8] p-1.5 bg-[#fff5ee]">
                <div className="text-[0.95rem] font-black text-[#f37021]">{formatMoney(totalVal)}</div>
                <div className="text-[0.65rem] text-[#06294e] font-bold">{currencyFull}</div>
              </td>
              <td className="border border-[#94a3b8] p-1.5">
                <div className="text-[0.86rem] font-black text-emerald-700">{formatMoney(downPay)}</div>
                <div className="text-[0.65rem] text-slate-600">نسبة {downPct}%</div>
              </td>
              <td className="border border-[#94a3b8] p-1.5">
                <div className="text-[0.86rem] font-black text-[#06294e]">{formatMoney(remaining)}</div>
                <div className="text-[0.65rem] text-slate-600">نسبة {remPct}%</div>
              </td>
              <td className="border border-[#94a3b8] p-1.5">
                {state.installmentsCount > 0 && remaining > 0 ? (
                  <>
                    <div className="text-[0.84rem] font-black text-[#06294e]">
                      {state.installmentsCount} × {formatMoney(eachInstallment)}
                    </div>
                    <div className="text-[0.65rem] text-slate-600">دفعة / شيك شهري</div>
                  </>
                ) : (
                  <div className="text-[0.8rem] font-black text-emerald-700">مسدد بالكامل عند التوقيع</div>
                )}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Tax Clarity Bar */}
        <div className="grid grid-cols-3 gap-1.5 bg-slate-50 border border-[#cbd5e1] rounded-md px-2.5 py-1 text-[0.71rem] tabular-nums">
          <div>
            <span className="text-slate-600">المبلغ الأساسي: </span>
            <strong className="text-[#06294e] font-mono">{formatMoney(vatBreakdown.netAmount)}</strong>
          </div>
          <div className="text-center">
            <span className="text-slate-600">ضريبة ق.م ({vatBreakdown.vatRate}%): </span>
            <strong className="text-[#06294e] font-mono">
              {vatBreakdown.isInclusive ? `مشمولة (${formatMoney(vatBreakdown.vatAmount)})` : formatMoney(vatBreakdown.vatAmount)}
            </strong>
          </div>
          <div className="text-left">
            <span className="text-slate-600">الإجمالي الشامل: </span>
            <strong className="text-[#f37021] font-mono">{formatMoney(vatBreakdown.grossTotal)}</strong>
          </div>
        </div>

        {milestoneSummary.milestones.length > 0 && (
          <div className="border border-[#cbd5e1] rounded-md overflow-hidden bg-white">
            <div className="bg-slate-100 px-2.5 py-1 text-[0.71rem] font-black text-[#06294e] border-b border-[#cbd5e1]">
              جدول الدفعات والمراحل المالية المعتمد:
            </div>
            <table className="w-full border-collapse text-[0.69rem] tabular-nums">
              <thead>
                <tr className="bg-slate-50 text-[#06294e]">
                  <th className="border-b border-[#cbd5e1] p-1 text-center w-[7%]">#</th>
                  <th className="border-b border-[#cbd5e1] p-1 text-right">المرحلة</th>
                  <th className="border-b border-[#cbd5e1] p-1 text-center w-[12%]">النسبة</th>
                  <th className="border-b border-[#cbd5e1] p-1 text-center w-[20%]">المبلغ</th>
                  <th className="border-b border-[#cbd5e1] p-1 text-center w-[18%]">الاستحقاق</th>
                  <th className="border-b border-[#cbd5e1] p-1 text-center w-[16%]">الحالة</th>
                </tr>
              </thead>
              <tbody>
                {milestoneSummary.milestones.map((m, idx) => (
                  <tr key={m.id || idx} className="border-b border-slate-200 last:border-b-0">
                    <td className="p-1 text-center font-mono font-bold">{idx + 1}</td>
                    <td className="p-1 font-bold text-slate-900">{m.title}</td>
                    <td className="p-1 text-center font-mono">{m.percentage}%</td>
                    <td className="p-1 text-center font-mono font-bold text-[#06294e]">{formatMoney(m.amount)}</td>
                    <td className="p-1 text-center font-mono text-slate-700">{m.dueDate || '—'}</td>
                    <td className="p-1 text-center font-bold">
                      {m.status === 'paid' ? 'مدفوعة' : m.status === 'partial' ? 'جزئية' : m.status === 'overdue' ? 'متأخرة' : 'غير مدفوعة'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Comprehensive Scope Box */}
        <div className="bg-[#f8fafc] border border-[#cbd5e1] rounded-md px-2.5 py-1.5">
          <div className="text-[0.72rem] font-black text-[#06294e] mb-0.5">
            {mode === 'supply' ? 'نطاق شمولية السعر المتفق عليه (التوريد):' : 'بيان ما يشمله السعر المتفق عليه:'}
          </div>
          <ul className="list-disc pr-4 space-y-0.5 text-[0.71rem] text-[#1e293b] leading-[1.42]">
            {scopePoints.map((pt, i) => (
              <li key={i}>{pt}</li>
            ))}
          </ul>
        </div>
      </div>
    );
  };

  const renderAppendixTable = () => {
    const customTermLines = splitTermsIntoBullets(state.customTerms);
    const totalVal = Math.max(0, Number(state.contractTotal) || 0);
    const downPay = Math.max(0, Number(state.downPayment) || 0);
    const remaining = Math.max(0, totalVal - downPay);

    return (
      <>
        <div className="grid grid-cols-5 gap-2 bg-[#fff5ee]/95 border-[1.5px] border-[#f37021] rounded-lg p-2 mb-2 text-center tabular-nums">
          <div>
            <div className="text-[0.66rem] text-[#475569] font-bold">قدرة العاكس</div>
            <div className="text-[0.88rem] font-black text-[#06294e]">{metrics.inverterKw.toFixed(1)} kW</div>
          </div>
          <div>
            <div className="text-[0.66rem] text-[#475569] font-bold">قدرة الألواح الشمسية</div>
            <div className="text-[0.88rem] font-black text-[#06294e]">{metrics.solarKwp.toFixed(2)} kWp</div>
          </div>
          <div>
            <div className="text-[0.66rem] text-[#475569] font-bold">سعة تخزين البطاريات</div>
            <div className="text-[0.88rem] font-black text-emerald-700">{metrics.batteryKwh.toFixed(1)} kWh</div>
          </div>
          <div>
            <div className="text-[0.66rem] text-[#475569] font-bold">عدد الألواح / الرياح</div>
            <div className="text-[0.88rem] font-black text-[#06294e]">
              {systemCounts.panelCount} لوح{metrics.windKw > 0 ? ` · ${metrics.windKw.toFixed(1)} kW` : ''}
            </div>
          </div>
          <div>
            <div className="text-[0.66rem] text-[#475569] font-bold">الإجمالي الشامل</div>
            <div className="text-[0.88rem] font-black text-[#f37021]">{formatMoney(vatBreakdown.grossTotal)}</div>
          </div>
        </div>

        <div className="border border-sky-300 bg-sky-50/90 rounded-lg px-2.5 py-1 mb-2 text-[0.71rem] text-[#06294e] leading-snug">
          <strong>توضيح فني معتمد:</strong> قدرة النظام (<strong>kW / kWp</strong>) تمثل الاستطاعة الكهربائية الفورية للتشغيل والتوليد، بينما سعة البطاريات (<strong>kWh</strong>) تمثل مخزون الطاقة الفعلي بالبطاريات.
        </div>

        <table className="w-full border-collapse mb-2.5 text-[0.76rem] bg-white/95 tabular-nums">
          <thead>
            <tr>
              <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[6%]">#</th>
              <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[17%]">
                التصنيف
              </th>
              <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold text-right">
                المعدات والمواصفات الفنية المعتمدة
              </th>
              <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[10%]">
                الكمية
              </th>
              <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[23%]">
                الكفالة والضمان
              </th>
            </tr>
          </thead>
          <tbody>
            {state.selectedItems.map((item, idx) => {
              const eq = catalog.find((c) => c.id === item.eqId);
              const whLine = !eq
                ? (state.selectedWarehouseProducts || []).find(
                    (w) => w.productId === item.eqId || w.name === item.eqId
                  )
                : undefined;
              const displayName = eq?.name || whLine?.name || item.eqId;
              const displayCat = eq?.category || 'مكونات ومستلزمات';
              const displayWarranty = eq?.warranty || state.warrantySummary || 'حسب كفالة المصنع';
              return (
                <tr key={`${item.eqId}-${idx}`}>
                  <td className="border border-[#94a3b8] p-1.5 text-center font-extrabold">{idx + 1}</td>
                  <td className="border border-[#94a3b8] p-1.5 text-center font-bold text-[#06294e]">{displayCat}</td>
                  <td className="border border-[#94a3b8] p-1.5 font-bold">{displayName}</td>
                  <td className="border border-[#94a3b8] p-1.5 text-center font-black text-[0.84rem]">{item.qty}</td>
                  <td className="border border-[#94a3b8] p-1.5 text-center">{displayWarranty}</td>
                </tr>
              );
            })}
            <tr className="bg-[#fff5ee]/95">
              <td colSpan={3} className="border border-[#94a3b8] p-2 text-right font-black text-[#06294e]">
                <div>
                  السعر الإجمالي الشامل للعقد ({vatBreakdown.isInclusive ? `شامل ض.ق.م ${vatBreakdown.vatRate}%` : `قبل الضريبة — مع ض.ق.م ${vatBreakdown.vatRate}% = ${formatMoney(vatBreakdown.grossTotal)}`})
                </div>
                <div className="text-[0.68rem] font-semibold text-slate-600">
                  الدفعة الأولى: {formatMoney(downPay)} · المتبقي: {formatMoney(remaining)} · السعر إجمالي للباقة الكاملة دون تجزئة البنود
                </div>
              </td>
              <td colSpan={2} className="border border-[#94a3b8] p-2 text-center font-black text-[0.98rem] text-[#f37021]">
                {formatMoney(totalVal)}
              </td>
            </tr>
          </tbody>
        </table>

        {(state.clientNeedsSummary ||
          state.executionDays ||
          state.warrantySummary ||
          state.termsConfig?.deliveryTerms ||
          state.termsConfig?.warrantyClause ||
          state.termsConfig?.penaltyClause ||
          customTermLines.length > 0 ||
          (state.contractType === 'maintenance' && state.linkedInstallContract)) && (
          <div className="border border-[#94a3b8] rounded-lg p-2.5 bg-slate-50/95 text-[0.74rem] text-[#1e293b] mb-2.5">
            <div className="font-extrabold text-[#06294e] border-b border-slate-300 pb-1 mb-1.5">
              مواصفات الاحتياج والشروط الخاصة المعتمدة:
            </div>
            <ul className="list-disc pr-4 space-y-1">
              {state.contractType === 'maintenance' &&
                state.maintenanceReason !== 'external' &&
                state.linkedInstallContract && (
                  <li>
                    <strong>المرجع التعاقدي (تجديد صيانة):</strong> تجديد عقد الصيانة بعد انتهاء المدة الأساسية لعقد التوريد والتركيب رقم{' '}
                    <span className="font-mono font-bold">{state.linkedInstallContract}</span>.
                  </li>
                )}
              {state.clientNeedsSummary && (
                <li>
                  <strong>نطاق الاحتياج والموقع:</strong> {state.clientNeedsSummary}
                </li>
              )}
              {state.executionDays && (
                <li>
                  <strong>
                    {state.contractType === 'supply'
                      ? 'مدة التوريد والتسليم المتفق عليها:'
                      : 'مدة التنفيذ والتركيب والتشغيل المتفق عليها:'}
                  </strong>{' '}
                  خلال ({state.executionDays}) يوم عمل من تاريخ توقيع العقد واستلام الدفعة الأولى.
                </li>
              )}
              {state.warrantySummary && (
                <li>
                  <strong>الضمان والكفالة:</strong> {state.warrantySummary}
                </li>
              )}
              {state.termsConfig?.deliveryTerms && (
                <li>
                  <strong>شروط التوريد والتسليم:</strong> {state.termsConfig.deliveryTerms}
                </li>
              )}
              {state.termsConfig?.warrantyClause && (
                <li>
                  <strong>بند الكفالة التشغيلية:</strong> {state.termsConfig.warrantyClause}
                </li>
              )}
              {state.termsConfig?.penaltyClause && (
                <li>
                  <strong>شروط التأخير والإخلال:</strong> {state.termsConfig.penaltyClause}
                </li>
              )}
              {customTermLines.map((line, i) => (
                <li key={`ct-${i}`}>{line}</li>
              ))}
            </ul>
          </div>
        )}
      </>
    );
  };

  const renderAppendix2Table = () => (
    <>
      <div className="grid grid-cols-3 gap-2 bg-slate-50 border border-[#94a3b8] rounded-lg p-2 mb-2.5 text-center text-[0.75rem] tabular-nums">
        <div>
          <div className="text-[0.66rem] text-[#475569] font-bold">عدد الألواح المعتمدة</div>
          <div className="text-[0.88rem] font-black text-[#06294e]">{systemCounts.panelCount} لوح شمسي</div>
        </div>
        <div>
          <div className="text-[0.66rem] text-[#475569] font-bold">طبيعة ومكان التثبيت</div>
          <div className="text-[0.84rem] font-black text-[#06294e]">
            {MOUNTING_SURFACE_META[effectiveSurface].shortLabel}
          </div>
        </div>
        <div>
          <div className="text-[0.66rem] text-[#475569] font-bold">مسافة الكوابل التقديرية</div>
          <div className="text-[0.88rem] font-black text-[#f37021]">~{state.cableDistanceMeters ?? 20} متر</div>
        </div>
      </div>

      <table className="w-full border-collapse mb-2.5 text-[0.74rem] bg-white/95 tabular-nums">
        <thead>
          <tr>
            <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold w-[5%]">#</th>
            <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold w-[19%]">التصنيف</th>
            <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold text-right">
              البيان والمواصفات (حديد / كوابل / إكسسوارات)
            </th>
            <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold w-[13%]">الوحدة</th>
            <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold w-[12%]">
              الكمية التقديرية
            </th>
          </tr>
        </thead>
        <tbody>
          {appendix2Lines.map((acc, idx) => (
            <tr key={acc.id}>
              <td className="border border-[#94a3b8] p-1 text-center font-extrabold">{idx + 1}</td>
              <td className="border border-[#94a3b8] p-1 text-center font-bold text-[#06294e]">{acc.category}</td>
              <td className="border border-[#94a3b8] p-1 font-semibold">
                {acc.name}
                {acc.notes ? <span className="text-[0.66rem] text-slate-500 block">{acc.notes}</span> : null}
              </td>
              <td className="border border-[#94a3b8] p-1 text-center">{acc.unit}</td>
              <td className="border border-[#94a3b8] p-1 text-center font-black text-[#06294e]">{acc.qty}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="border border-[#94a3b8] rounded-lg p-2 bg-[#fff5ee]/80 text-[0.72rem] text-[#334155] mb-2.5">
        <ul className="list-disc pr-4 space-y-0.5">
          <li>
            الكميات أعلاه محسوبة هندسياً بصورة تقديرية بناءً على عدد الألواح (<strong>{systemCounts.panelCount}</strong> لوح) ونوع التثبيت (<strong>{MOUNTING_SURFACE_META[effectiveSurface].shortLabel}</strong>).
          </li>
          <li>
            تخضع التعديلات الطفيفة في الموقع الفعلي للمسار الهندسي المعتمد دون المساس بالسلامة والمتانة الإنشائية ودون تغيير على السعر الإجمالي المتفق عليه.
          </li>
        </ul>
      </div>
    </>
  );

  const renderSignatures = (firstTitle: string, secondTitle: string) => {
    const m0 = settings.managers[0] || COMPANY_INFO.managers[0];
    const m1 = settings.managers[1] || COMPANY_INFO.managers[1];
    return (
      <div className="grid grid-cols-2 gap-4 mt-3 pt-2.5 border-t-2 border-[#06294e]">
        <div className="border border-[#cbd5e1] rounded-lg p-2.5 px-3 bg-slate-50/90 min-h-[102px]">
          <h4 className="text-[0.82rem] font-extrabold text-[#06294e] mb-1.5 border-b border-dashed border-[#94a3b8] pb-1">
            الطرف الأول ({firstTitle}): {settings.companyNameAr}
          </h4>
          <div className="text-[0.75rem] mb-1 text-[#334155]">
            <strong>المفوض بالتوقيع:</strong> {m0.name} {m1 ? `/ ${m1.name}` : ''}
          </div>
          <div className="text-[0.75rem] mb-1 text-[#334155]">
            <strong>التوقيع والختم:</strong> ....................................................
          </div>
          <div className="text-[0.75rem] text-[#334155] tabular-nums">
            <strong>التاريخ:</strong> {state.contractDate}
          </div>
        </div>

        <div className="border border-[#cbd5e1] rounded-lg p-2.5 px-3 bg-slate-50/90 min-h-[102px]">
          <h4 className="text-[0.82rem] font-extrabold text-[#06294e] mb-1.5 border-b border-dashed border-[#94a3b8] pb-1">
            الطرف الثاني ({secondTitle}): {state.clientName}
          </h4>
          <div className="text-[0.75rem] mb-1 text-[#334155]">
            <strong>الاسم الكامل:</strong> {state.clientName}
          </div>
          <div className="text-[0.75rem] mb-1 text-[#334155]">
            <strong>التوقيع والختم:</strong> ....................................................
          </div>
          <div className="text-[0.75rem] text-[#334155] tabular-nums">
            <strong>التاريخ:</strong> {state.contractDate}
          </div>
        </div>
      </div>
    );
  };

  const renderSupplyCopy = (copyIndex: number, copyLabel: string) => {
    const totalPages = 4;
    return (
      <React.Fragment key={copyIndex}>
        {/* Page 1 */}
        <div className="contract-a4-page">
          {renderPageWatermark()}
          <div className="relative z-10 flex-1">
            {renderPageHeader(copyLabel)}
            {renderDocTitleBar('عقد بيع وشراء وتوريد معدات طاقة متجددة (توريد فقط بدون تركيب)', [
              `رقم: ${state.contractNumber}`,
              `التاريخ: ${state.contractDate}`,
            ])}
            <p className="text-[0.75rem] text-[#1e293b] mb-2">
              إنه في يوم <strong>{state.contractDate}</strong> في <strong>{state.signingLocation}</strong>، تم الاتفاق والتراضي بين الطرفين بكامل الأهلية القانونية:
            </p>
            {renderPartiesTable('البائع / المورد', 'المشتري')}

            {renderClauseBlock('المادة (1)', 'التمهيد ومكونات العقد', [
              'تعتبر المقدمة أعلاه وبيانات الطرفين جزءاً لا يتجزأ من هذا العقد.',
              'يُعد ملحق المواصفات الفنية رقم (1) ومحضر الاستلام الموقّع جزءاً مكملاً ومفسراً لأحكام هذا العقد.',
              'يُقرأ ويفسر هذا العقد وملاحقه كوحدة قانونية واحدة مترابطة.',
            ])}

            {renderClauseBlock('المادة (2)', 'موضوع البيع والتوريد (بدون تركيب أو عمالة)', [
              <>
                يلتزم البائع بتوريد المعدات المبينة في <strong>ملحق رقم (1)</strong> بقدرات: عاكس{' '}
                <strong>{metrics.inverterKw.toFixed(1)} kW</strong>، ألواح{' '}
                <strong>{metrics.solarKwp.toFixed(2)} kWp</strong>، رياح{' '}
                <strong>{metrics.windKw.toFixed(1)} kW</strong>
                {metrics.batteryKwh > 0 && (
                  <>
                    ، وسعة تخزين بطاريات <strong>{metrics.batteryKwh.toFixed(1)} kWh</strong> (مخزون الطاقة)
                  </>
                )}
                .
              </>,
              'تُسلّم كافة المعدات بحالة جديدة وأصلية ومطابقة تماماً للمواصفات المصنعية المعتمدة.',
              'يقتصر هذا العقد على بيع وتسليم المعدات فقط، ولا يشمل أي أعمال تركيب أو هياكل أو تمديدات أو أجور عمالة.',
              'تنتهي التزامات البائع التسليمية فور توقيع محضر التسليم والاستلام ما لم يُبرم عقد تركيب مستقل.',
            ])}

            {renderClauseBlock(
              'المادة (3)',
              'السعر الشامل والضريبة وآلية السداد (قانون التجارة رقم 12 لسنة 1966م)',
              [
                <>
                  <strong>آلية السداد المعتمدة:</strong> {state.paymentNotes || 'حسب الجدول المالي أعلاه'}.
                </>,
                'تُعد الشيكات أو الكمبيالات أداة وفاء وفق قانون التجارة رقم (12) لسنة 1966م ولا تبرأ الذمة إلا بالتحصيل الفعلي في حساب البائع.',
              ],
              renderComprehensivePricingBox('supply')
            )}
          </div>
          {renderPageFooter(1, totalPages, copyLabel)}
        </div>

        {/* Page 2 */}
        <div className="contract-a4-page">
          {renderPageWatermark()}
          <div className="relative z-10 flex-1">
            {renderPageHeader(copyLabel)}
            {renderClauseBlock('المادة (4)', 'احتفاظ البائع بالملكية وحقوق الضمان (القرار بقانون رقم 11 لسنة 2016م)', [
              'يحتفظ البائع بالملكية القانونية الكاملة لكافة المعدات الموردة لحين سداد كامل الثمن وتحصيل جميع الشيكات والأقساط فعلياً.',
              'لا يُعتبر تسليم المعدات أو حيازتها لدى المشتري انتقالاً للملكية قبل إتمام السداد التام.',
              'يحق للبائع تسجيل إشعار ضمان في سجل حقوق الضمان في الأموال المنقولة وفق القرار بقانون رقم (11) لسنة 2016م.',
            ])}

            {renderClauseBlock('المادة (5)', 'الحيازة وتحمل المخاطر وحظر التصرف قبل السداد', [
              'تنتقل حيازة المعدات وتبعة الهلاك أو الفقد أو التلف أو السرقة إلى المشتري من لحظة تسلمها من مستودعات البائع أو في موقع التسليم.',
              'يحظر على المشتري قبل سداد كامل الثمن بيع المعدات أو رهنها أو تأجيرها أو نقل حيازتها للغير دون موافقة خطية مسبقة من البائع.',
              'يلتزم المشتري بالمحافظة على المعدات وسلامة أرقامها التسلسلية طوال فترة بقاء الرصيد مستحقاً.',
            ])}

            {renderClauseBlock('المادة (6)', 'شروط التركيب الخارجي والكفالات المصنعية', [
              'تخضع المعدات للكفالات المصنعية الموضحة في ملحق رقم (1) وتغطي العيوب المصنعية فقط لدى الوكيل أو الشركة المصنعة.',
              'يلتزم المشتري بتنفيذ التركيب والتشغيل عبر مهندس أو فني مختص وفق دليل الشركة المصنعة واشتراطات التأريض والقواطع.',
              'يسقط الضمان المصنعي فوراً في حال سوء التركيب أو التوصيل الخاطئ أو زيادة الأحمال أو العبث بالبرمجة أو فتح الأجهزة.',
            ])}

            {renderClauseBlock('المادة (7)', 'الفحص عند الاستلام وحماية المستهلك (قانون رقم 21 لسنة 2005م)', [
              'يلتزم المشتري بمعاينة المعدات وفحص مطابقتها للمواصفات والكميات والأرقام التسلسلية ظاهرياً وقت التسليم.',
              'يُعتبر توقيع المشتري على محضر الاستلام إقراراً بسلامة المعدات الظاهرية واكتمال عددها.',
              'لا يخل التوقيع بحق المشتري في الرجوع ضمن الكفالة المصنعية عن أي عيب مصنعي خفي وفق قانون حماية المستهلك رقم (21) لسنة 2005م.',
            ])}
          </div>
          {renderPageFooter(2, totalPages, copyLabel)}
        </div>

        {/* Page 3 */}
        <div className="contract-a4-page">
          {renderPageWatermark()}
          <div className="relative z-10 flex-1">
            {renderPageHeader(copyLabel)}
            {renderClauseBlock('المادة (8)', 'الإخلال بالسداد وحقوق البائع التنفيذية', [
              'يُعد تأخر المشتري عن سداد أي قسط مستحق أو ارتجاع أي شيك لأكثر من (15) يوماً إخلالاً جوهرياً بالعقد.',
              'يخول الإخلال البائع اعتبار كامل الرصيد المتبقي حالّ الأداء فوراً دون حاجة لإخطار عدلي، أو فسخ العقد واسترداد المعدات.',
              'تُسترد المعدات طوعاً أو عبر دائرة التنفيذ المختصة استناداً للقرار بقانون رقم (11) لسنة 2016م مع حفظ حق البائع بالتعويض.',
            ])}

            {renderClauseBlock('المادة (9)', 'القوة القاهرة والقانون الواجب التطبيق والاختصاص القضائي', [
              'تسري أحكام القوة القاهرة والظروف الطارئة وفق مجلة الأحكام العدلية والقوانين المدنية السارية في دولة فلسطين.',
              'يخضع هذا العقد ويفسر وفق التشريعات النافذة في دولة فلسطين وتختص محاكم مدينة الخليل النظامية بأي نزاع ينشأ عنه.',
              'لا يعتد بأي تعديل أو ملحق لهذا العقد ما لم يكن محرراً وموقعاً من كلا الطرفين.',
              'حرر هذا العقد من نسختين أصليتين باللغة العربية، بيد كل طرف نسخة للعمل بموجبها بعد التوقيع.',
            ])}

            {renderSignatures('البائع', 'المشتري')}
          </div>
          {renderPageFooter(3, totalPages, copyLabel)}
        </div>

        {/* Page 4 */}
        <div className="contract-a4-page">
          {renderPageWatermark()}
          <div className="relative z-10 flex-1">
            {renderPageHeader(copyLabel)}
            {renderDocTitleBar('ملحق رقم (1) — جدول المعدات الموردة والمواصفات الفنية (بدون تركيب)', [
              `تابع للعقد: ${state.contractNumber}`,
            ])}
            {renderAppendixTable()}
            {renderSignatures('البائع', 'المشتري')}
          </div>
          {renderPageFooter(4, totalPages, copyLabel)}
        </div>
      </React.Fragment>
    );
  };

  const renderTurnkeyCopy = (copyIndex: number, copyLabel: string) => {
    const totalPages = showAppendix2InPrint ? 5 : 4;
    const instStartRef = state.installationDate || state.contractDate;
    const embeddedMaintEnd = addMonthsIso(instStartRef, embeddedMaintMonths);
    const estAnnualFee = Number(state.annualMaintFee) || 1800;

    return (
      <React.Fragment key={copyIndex}>
        {/* Page 1 */}
        <div className="contract-a4-page">
          {renderPageWatermark()}
          <div className="relative z-10 flex-1">
            {renderPageHeader(copyLabel)}
            {renderDocTitleBar('عقد موحد: توريد وتركيب وتشغيل وصيانة نظام طاقة شمسية وطاقة رياح', [
              `رقم: ${state.contractNumber}`,
              `التاريخ: ${state.contractDate}`,
            ])}
            <p className="text-[0.75rem] text-[#1e293b] mb-2">
              إنه في يوم <strong>{state.contractDate}</strong> في <strong>{state.signingLocation}</strong>، تم الاتفاق والتراضي بين الطرفين بكامل الأهلية القانونية:
            </p>
            {renderPartiesTable('الطرف الأول / المقاول المنفذ', 'الطرف الثاني / صاحب العمل')}

            {renderClauseBlock('المادة (1)', 'التمهيد والملاحق المرجعية', [
              'تُعتبر المقدمة أعلاه وجدول بيانات الطرفين جزءاً أساسياً لا يتجزأ من هذا العقد الموحد.',
              showAppendix2InPrint
                ? 'يشمل العقد كوحدة متكاملة: ملحق المعدات رقم (1)، ملحق الهياكل والكوابل رقم (2)، المخططات الهندسية، ومحضر التشغيل الفعلي.'
                : 'يشمل العقد كوحدة متكاملة: ملحق المعدات رقم (1)، المخططات الهندسية، ومحضر التشغيل والاستلام الفعلي.',
            ])}

            {renderClauseBlock('المادة (2)', 'نطاق الأعمال والقدرة الفنية المعتمدة', [
              <>
                يلتزم الطرف الأول بتوريد وتركيب وبرمجة وتشغيل نظام طاقة متجددة بقدرة عاكس{' '}
                <strong>{metrics.inverterKw.toFixed(1)} kW</strong> وقدرة ألواح شمسية{' '}
                <strong>{metrics.solarKwp.toFixed(2)} kWp</strong>
                {metrics.windKw > 0 ? <> وقدرة توربينات رياح <strong>{metrics.windKw.toFixed(1)} kW</strong></> : null}
                {metrics.batteryKwh > 0 && (
                  <>
                    {' '}مع سعة تخزين بطاريات منفصلة <strong>{metrics.batteryKwh.toFixed(1)} kWh</strong> (مخزون الطاقة الفعلي)
                  </>
                )}
                .
              </>,
              'تشمل الأعمال كافة الهياكل المعدنية والتمديدات الكهربائية وقواطع الحماية في موقع الطرف الثاني المحدد أعلاه.',
              <>
                يتضمن العقد صيانة وقائية رسمية مدمجة لمدة <strong>{embeddedMaintLabel}</strong> تبدأ من تاريخ التشغيل الفعلي.
              </>,
            ])}

            {renderClauseBlock(
              'المادة (3)',
              'مدة التنفيذ والسعر الشامل والضريبة وجدول الدفعات',
              [
                <>
                  <strong>مدة التنفيذ والتركيب:</strong> خلال <strong>({state.executionDays || 10})</strong> يوم عمل من تاريخ التوقيع واستلام الدفعة الأولى (ما لم تحل ظروف جوية قاهرة).
                </>,
                <>
                  <strong>آلية السداد المتفق عليها:</strong> {state.paymentNotes || 'حسب الجدول المالي أعلاه'}.
                </>,
                'تُعد الشيكات أداة وفاء وفق قانون التجارة رقم (12) لسنة 1966م ولا تبرأ الذمة إلا بالتحصيل الفعلي.',
              ],
              renderComprehensivePricingBox('turnkey')
            )}
          </div>
          {renderPageFooter(1, totalPages, copyLabel)}
        </div>

        {/* Page 2 */}
        <div className="contract-a4-page">
          {renderPageWatermark()}
          <div className="relative z-10 flex-1">
            {renderPageHeader(copyLabel)}
            {renderClauseBlock('المادة (4)', 'احتفاظ الطرف الأول بالملكية (القرار بقانون رقم 11 لسنة 2016م)', [
              'يحتفظ الطرف الأول بالملكية القانونية الكاملة لكافة المعدات والأجهزة الموردة والمركبة لحين تحصيل كامل قيمة العقد وجميع الشيكات فعلياً.',
              'لا تنتقل الملكية القانونية بالتركيب أو التشغيل المؤقت قبل السداد التام وفق القرار بقانون رقم (11) لسنة 2016م.',
            ])}

            {renderClauseBlock('المادة (5)', 'التزامات الطرف الأول (الروافد) والمعايير الهندسية', [
              'تنفيذ جميع الأعمال وفق الأصول الهندسية ومتطلبات سلطة الطاقة والموارد الطبيعية وشركات توزيع الكهرباء الفلسطينية.',
              'تثبيت الهياكل المعدنية المجلفنة بمعايير متانة عالية ومقاومة للرياح والعوامل الجوية.',
              'برمجة العاكس وتفعيل نظام المراقبة الذكي عبر Wi-Fi وتدريب العميل على المتابعة اليومية.',
              'إجراء الفحص الهندسي والتشغيل التجريبي وتسليم النظام جاهزاً بموجب محضر استلام وتشغيل.',
            ])}

            {renderClauseBlock('المادة (6)', 'التزامات الطرف الثاني (العميل) والتأريض والموافقات', [
              'تجهيز الموقع وتوفير نقطة تأريض (Earthing) سليمة ومطابقة للمواصفات الهندسية.',
              'استصدار تصاريح وموافقات ورسوم شركة الكهرباء البلدية أو الإقليمية عند الربط على الشبكة العامة.',
              'تمكين الطواقم الفنية من الوصول الآمن للموقع وتوفير مصدر كهرباء ومياه للعمل أثناء التركيب.',
              'الالتزام بسداد الدفعة الأولى والأقساط/الشيكات في مواعيد استحقاقها المحددة.',
            ])}

            {renderClauseBlock('المادة (7)', `الصيانة الوقائية الرسمية المدمجة لمدة (${embeddedMaintLabel})`, [
              <>
                يُعد هذا العقد <strong>عقداً موحداً شاملاً للتوريد والتركيب والصيانة</strong> دون حاجة لإبرام عقد صيانة منفصل.
              </>,
              <>
                تلتزم <strong>{settings.companyNameAr}</strong> بتقديم الصيانة الوقائية والمراقبة الحثيثة عن بُعد وميدانياً لمدة (<strong>{embeddedMaintLabel}</strong>) من تاريخ (<strong>{instStartRef}</strong>) وحتى (<strong>{embeddedMaintEnd}</strong>).
              </>,
              <>
                يشمل البرنامج عدد (<strong>{state.visitsPerYear || 4}</strong>) زيارات وقائية مجدولة سنوياً حسب الحاجة الفنية.
              </>,
              'تُقدّم خدمات الكشف والعمالة الوقائية طوال المدة المدمجة مجاناً دون أي رسوم إضافية على العميل.',
            ])}

            {renderClauseBlock('المادة (8)', 'تجديد خدمة الصيانة اختيارياً بعد انتهاء المدة الأساسية', [
              <>
                عند انقضاء مدة الصيانة المدمجة بتاريخ (<strong>{embeddedMaintEnd}</strong>)، يحق للطرف الثاني اختيارياً تجديد الصيانة بعقد سنوي منفصل.
              </>,
              <>
                البدل السنوي التقديري للتجديد الاختياري هو <strong>{formatMoney(estAnnualFee)}</strong> (أو ما يتفق عليه الطرفان حينه) لضمان استمرار المتابعة وكفاءة الإنتاج.
              </>,
            ])}
          </div>
          {renderPageFooter(2, totalPages, copyLabel)}
        </div>

        {/* Page 3 */}
        <div className="contract-a4-page">
          {renderPageWatermark()}
          <div className="relative z-10 flex-1">
            {renderPageHeader(copyLabel)}
            {renderClauseBlock('المادة (9)', 'الكفالات المصنعية وحدود الإنتاجية', [
              'تسري الكفالات المصنعية للمعدات وفق المدد والشروط الموضحة في ملحق رقم (1) وبطاقات الوكيل المعتمد.',
              'تُقدّر الإنتاجية الكهربائية وفق الظروف المعيارية العالمية (STC) وسرعات الرياح التصميمية للمنطقة.',
              'لا يتحمل المقاول مسؤولية تغير الإنتاجية الناتج عن تقلبات الطقس أو التظليل المستجد أو ارتفاع أحمال المبنى.',
            ])}

            {renderClauseBlock('المادة (10)', 'سلامة الشبكة الكهربائية الداخلية للمبنى', [
              'تخلي الروافد مسؤوليتها عن أي أعطال كهربائية سابقة في شبكة المبنى الداخلية أو نقاط التوزيع الخاصة بالعميل.',
              'لا يشمل الضمان الأعطال الناتجة عن أحمال غير متوازنة تتجاوز قدرة النظام التصميمية أو تذبذبات الشبكة العمومية.',
            ])}

            {renderClauseBlock('المادة (11)', 'حظر العبث أو التعديل من أطراف خارجية', [
              'يلتزم الطرف الثاني بعدم السماح لأي جهة غير معتمدة خطياً من الروافد بفتح الأجهزة أو صيانتها.',
              'يُحظر تعديل برمجة العاكس أو إضافة ألواح أو بطاريات أو توربينات دون تنسيق هندسي مسبق مع الروافد.',
              'يؤدي الإخلال بأي مما سبق إلى سقوط كفالة التركيب والصيانة فوراً.',
            ])}

            {renderClauseBlock('المادة (12)', 'الإخلال والتأخر في السداد والشيكات', [
              'يُعد التأخر عن سداد أي دفعة أو ارتجاع أي شيك لأكثر من (15) يوماً إخلالاً جوهرياً بالتزامات الطرف الثاني.',
              'يحق للطرف الأول عند الإخلال تعليق أعمال الصيانة والضمان واستيفاء كامل الرصيد المتبقي فوراً.',
              'يحق للطرف الأول فسخ العقد واسترداد المعدات المملوكة له قانوناً وفق القرار بقانون رقم (11) لسنة 2016م وقانون التجارة رقم (12) لسنة 1966م مع حفظ حق التعويض.',
            ])}

            {renderClauseBlock('المادة (13)', 'القوة القاهرة والقانون الفلسطيني والاختصاص القضائي', [
              'تسري أحكام القوة القاهرة والظروف الطارئة وفق مجلة الأحكام العدلية والقوانين المدنية السارية.',
              'يخضع هذا العقد ويفسر وفق القوانين والأنظمة النافذة في دولة فلسطين.',
              'تختص محاكم مدينة الخليل النظامية بالنظر في أي نزاع ينشأ عن تنفيذ هذا العقد أو تفسيره.',
              'حرر هذا العقد من نسختين أصليتين باللغة العربية بيد كل طرف نسخة للعمل بموجبها.',
            ])}

            {renderSignatures('الطرف الأول', 'الطرف الثاني')}
          </div>
          {renderPageFooter(3, totalPages, copyLabel)}
        </div>

        {/* Page 4 */}
        <div className="contract-a4-page">
          {renderPageWatermark()}
          <div className="relative z-10 flex-1">
            {renderPageHeader(copyLabel)}
            {renderDocTitleBar('ملحق رقم (1) — مكونات النظام والمواصفات الفنية المعتمدة', [
              `تابع للعقد: ${state.contractNumber}`,
            ])}
            {renderAppendixTable()}
            {renderSignatures('الطرف الأول', 'الطرف الثاني')}
          </div>
          {renderPageFooter(4, totalPages, copyLabel)}
        </div>

        {/* Page 5: Appendix 2 */}
        {showAppendix2InPrint && (
          <div className="contract-a4-page">
            {renderPageWatermark()}
            <div className="relative z-10 flex-1">
              {renderPageHeader(copyLabel)}
              {renderDocTitleBar('ملحق رقم (2) — كشف الحديد والهياكل والكوابل والإكسسوارات التقديرية', [
                `تابع للعقد: ${state.contractNumber}`,
              ])}
              {renderAppendix2Table()}
              {renderSignatures('الطرف الأول', 'الطرف الثاني')}
            </div>
            {renderPageFooter(5, totalPages, copyLabel)}
          </div>
        )}
      </React.Fragment>
    );
  };

  const renderMaintenanceCopy = (copyIndex: number, copyLabel: string) => {
    const totalPages = 3;
    const maintReason: MaintenanceReason =
      state.maintenanceReason || (state.linkedInstallContract ? 'renewal' : 'external');
    const maintDocTitle =
      maintReason === 'renewal'
        ? 'عقد صيانة دورية ووقائية سنوي (تجديد بعد انتهاء المدة الأساسية)'
        : 'عقد صيانة دورية ووقائية سنوي (عملاء خارجيون)';

    return (
      <React.Fragment key={copyIndex}>
        {/* Page 1 */}
        <div className="contract-a4-page">
          {renderPageWatermark()}
          <div className="relative z-10 flex-1">
            {renderPageHeader(copyLabel)}
            {renderDocTitleBar(maintDocTitle, [
              `رقم: ${state.contractNumber}`,
              `التاريخ: ${state.contractDate}`,
            ])}
            <p className="text-[0.75rem] text-[#1e293b] mb-2">
              إنه في يوم <strong>{state.contractDate}</strong> في <strong>{state.signingLocation}</strong>، تم الاتفاق بين الطرفين على عقد خدمات الصيانة الدورية وفق الآتي:
            </p>
            {renderPartiesTable('مقدم خدمة الصيانة', 'العميل / المستفيد')}

            {renderClauseBlock('المادة (1)', 'التمهيد ونطاق الصيانة', [
              <>
                تلتزم <strong>{settings.companyNameAr}</strong> بتقديم خدمات الصيانة الدورية والوقائية والفحص الفني للمعدات المحددة في <strong>ملحق رقم (1)</strong> في موقع العميل.
              </>,
              maintReason === 'renewal' ? (
                <>
                  يصدر هذا العقد بصفته <strong>تجديداً لخدمة الصيانة</strong> بعد انتهاء المدة الأساسية المدمجة
                  {state.linkedInstallContract ? (
                    <>
                      {' '}لعقد التوريد والتركيب المرجعي رقم (<strong>{state.linkedInstallContract}</strong>)
                    </>
                  ) : null}
                  .
                </>
              ) : (
                <>
                  يصدر هذا العقد لعميل/جهة لم تُنفّذ لها أعمال التوريد والتركيب لدى الطرف الأول سابقاً، وذلك بعد إجراء المعاينة الفنية الميدانية للمنظومة.
                </>
              ),
            ])}

            {renderClauseBlock('المادة (2)', 'مدة سريان العقد السنوي والتجديد', [
              <>
                تبدأ سريان التغطية السنوية اعتباراً من تاريخ <strong>{state.maintStart}</strong>.
              </>,
              <>
                تنتهي المدة التعاقدية السنوية بتاريخ <strong>{state.maintEnd}</strong>.
              </>,
              <>
                يبدأ إشعار التذكير بالتجديد السنوي قبل الانتهاء اعتباراً من تاريخ <strong>{state.maintRenew}</strong>.
              </>,
            ])}

            {renderClauseBlock('المادة (3)', 'برنامج الزيارات التفقدية (Check List) والدعم الفني', [
              <>
                يتضمن العقد عدد <strong>({state.visitsPerYear})</strong> زيارات تفقدية مجدولة سنوياً، بالإضافة إلى الزيارات الطارئة عند البلاغ الفني والدعم الهاتفي والمراقبة عن بُعد.
              </>,
              'إعداد تقرير فني موثق في كل زيارة وفق القائمة التفقدية (Check List) لفحص الألواح، العاكس، البطاريات، التأريض، القواطع، والتوصيلات الحرارية.',
              'تحديث برمجيات العاكس ومنظمات الشحن (Firmware Upgrade) ومعايرة إعدادات البطاريات عند اللزوم.',
            ])}

            {renderClauseBlock(
              'المادة (4)',
              'الرسوم السنوية الشاملة وآلية السداد',
              [
                <>
                  <strong>تفاصيل السداد المتفق عليها:</strong> {state.paymentNotes || 'تسدد عند توقيع العقد'}.
                </>,
                'تغطي الرسوم السنوية أعمال الفحص والصيانة الوقائية وزيارات الطاقم الفني المحددة بالعقد.',
              ],
              renderComprehensivePricingBox('maintenance')
            )}
          </div>
          {renderPageFooter(1, totalPages, copyLabel)}
        </div>

        {/* Page 2 */}
        <div className="contract-a4-page">
          {renderPageWatermark()}
          <div className="relative z-10 flex-1">
            {renderPageHeader(copyLabel)}
            {renderClauseBlock('المادة (5)', 'التنقلات والتغطية الميدانية', [
              'يشمل العقد كافة مصاريف تنقلات الطواقم الهندسية والفنية التابعة للروافد إلى موقع العميل المحدد بصدر العقد.',
              'تغطي التنقلات الزيارات الدورية المجدولة واستجابات الأعطال الفنية المشمولة بنطاق العقد.',
            ])}

            {renderClauseBlock('المادة (6)', 'قطع الغيار الأصلية وحظر تدخل الغير أو التحويل', [
              'لا يجوز تحويل هذا العقد إلى طرف ثالث أو نقل المعدات لموقع آخر دون موافقة خطية مسبقة من الروافد.',
              'يلتزم العميل بعدم استخدام قطع غيار أو بطاريات غير أصلية أو السماح بتدخل فنيين من خارج الروافد.',
              'يلتغي التزام الصيانة والكفالة فوراً في حال مخالفة أي من الشروط أعلاه.',
            ])}

            {renderClauseBlock('المادة (7)', 'التزامات العميل وسلامة الموقع والوصول الآمن', [
              'تمكين الطواقم الفنية من الوصول الآمن إلى السطح وغرفة العاكس والبطاريات أثناء مواعيد الصيانة.',
              'توفير مصدر إنارة وتأريض سليم في غرفة المعدات لضمان سلامة الفحص والتشغيل.',
              'الإبلاغ الفوري للروافد عن أي إنذار أو خلل ظاهر دون محاولة الإصلاح أو الفتح الذاتي.',
            ])}

            {renderClauseBlock('المادة (8)', 'حدود المسؤولية والقوة القاهرة', [
              'لا تتحمل الروافد مسؤولية الأعطال الناتجة عن القوة القاهرة وفق مجلة الأحكام العدلية أو الصواعق أو الحريق.',
              'لا يشمل العقد الأضرار الناتجة عن سوء الاستخدام أو ارتفاعات الجهد المفاجئة من الشبكة العامة أو العبث بالأجهزة.',
            ])}

            {renderClauseBlock('المادة (9)', 'التجديد والإنهاء والقانون الفلسطيني والاختصاص', [
              'يجدد هذا العقد سنوياً بموافقة الطرفين ما لم يخطر أحد الطرفين الآخر خطياً بعدم رغبته بالتجديد قبل (30) يوماً على الأقل من انتهاء المدة.',
              'يخضع العقد للقوانين النافذة في دولة فلسطين وتختص محاكم مدينة الخليل النظامية بالنظر في أي نزاع.',
              'حرر هذا العقد من نسختين أصليتين باللغة العربية بيد كل طرف نسخة للعمل بموجبها.',
            ])}

            {renderSignatures('الطرف الأول (الروافد)', 'الطرف الثاني (العميل)')}
          </div>
          {renderPageFooter(2, totalPages, copyLabel)}
        </div>

        {/* Page 3 */}
        <div className="contract-a4-page">
          {renderPageWatermark()}
          <div className="relative z-10 flex-1">
            {renderPageHeader(copyLabel)}
            {renderDocTitleBar('ملحق رقم (1) — المعدات المشمولة بعقد الصيانة', [
              `تابع لعقد الصيانة: ${state.contractNumber}`,
            ])}
            {renderAppendixTable()}
            {renderSignatures('الطرف الأول (الروافد)', 'الطرف الثاني (العميل)')}
          </div>
          {renderPageFooter(3, totalPages, copyLabel)}
        </div>
      </React.Fragment>
    );
  };

  return (
    <>
      {Array.from({ length: state.copies }, (_, idx) => idx + 1).map((copyIndex) => {
        const isClientCopy = copyIndex === state.copies;
        const copyLabel =
          state.copies === 2
            ? copyIndex === 1
              ? 'نسخة أصلية (1/2) — خاصة بالطرف الأول (الروافد)'
              : 'نسخة أصلية (2/2) — خاصة بالطرف الثاني (العميل)'
            : 'نسخة أصلية معتمدة';

        return (
          <div
            key={copyIndex}
            className={`${
              isClientCopy ? 'contract-copy-client' : 'contract-copy-company'
            } flex flex-col items-center gap-6 print:block`}
          >
            {state.copies === 2 && (
              <div className="no-print bg-[#06294e] text-white px-4 py-1.5 rounded-xl text-xs font-bold shadow border border-[#f37021]/40">
                {copyIndex === 1
                  ? 'النسخة الأولى (1/2) — خاصة بالروافد لحلول الطاقة البديلة'
                  : 'النسخة الثانية (2/2) — خاصة بالعميل / المشتري'}
              </div>
            )}
            {state.contractType === 'supply'
              ? renderSupplyCopy(copyIndex, copyLabel)
              : state.contractType === 'turnkey'
                ? renderTurnkeyCopy(copyIndex, copyLabel)
                : renderMaintenanceCopy(copyIndex, copyLabel)}
          </div>
        );
      })}
    </>
  );
};

interface ContractSummaryPdfSheetProps {
  state: ContractState;
  settings: AppSettings;
  catalog: ContractEquipmentItem[];
  metrics: ContractDocumentMetrics;
  systemCounts: ContractDocumentSystemCounts;
  activeContractPowerBadge: ContractPowerSourceBadgeInfo;
  effectiveLogoUrl?: string | null;
  expiryStr?: string;
  formatMoney: (amount: number, currency?: ContractCurrencyCode) => string;
}

export const ContractSummaryPdfSheet: React.FC<ContractSummaryPdfSheetProps> = ({
  state,
  settings,
  catalog,
  metrics,
  systemCounts,
  activeContractPowerBadge,
  effectiveLogoUrl,
  expiryStr,
  formatMoney,
}) => {
  const m0 = settings.managers[0] || COMPANY_INFO.managers[0];
  const m1 = settings.managers[1] || COMPANY_INFO.managers[1];
  const batWarranty = computeBatteryWarrantyInfo(state, catalog);
  const vatRate = settings.vatRate ?? 16;
  const vatBreakdown = computeVatBreakdown(state.contractTotal, state.taxMode, vatRate);
  const remainingVal = Math.max(0, (Number(state.contractTotal) || 0) - (Number(state.downPayment) || 0));
  const instVal = state.installmentsCount > 0 ? remainingVal / state.installmentsCount : 0;
  const totalGenerationKw = Number((metrics.solarKwp + metrics.windKw).toFixed(2));
  const contractKindLabel =
    state.contractType === 'turnkey'
      ? 'عقد توريد وتركيب وتشغيل'
      : state.contractType === 'supply'
        ? 'عقد بيع وتوريد معدات'
        : 'عقد صيانة سنوي';

  return (
    <div
      dir="rtl"
      className="contract-summary-a4-page w-[794px] min-h-[1122px] bg-white text-slate-900 p-8 flex flex-col justify-between"
      style={{ fontFamily: 'Cairo, sans-serif' }}
    >
      <div className="space-y-4">
        <div className="bg-[#06294e] text-white rounded-2xl px-6 py-4 border-b-4 border-[#f37021] flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="bg-white rounded-xl p-1.5 shadow shrink-0">
              <RawafidLogo variant="full" width={108} height={70} customSrc={effectiveLogoUrl || undefined} />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-black tracking-tight leading-snug">{settings.companyNameAr}</h2>
              <div className="text-xs font-bold text-amber-300">{settings.taglineAr}</div>
              <div className="text-[11px] text-slate-200">
                {settings.locationAr} · {settings.agentsAr}
              </div>
            </div>
          </div>
          <div className="text-left shrink-0 space-y-1 tabular-nums">
            <div className="inline-block px-3 py-1 rounded-lg bg-[#f37021] text-white text-xs font-black">
              {contractKindLabel}
            </div>
            <div className="text-lg font-black font-mono">{state.contractNumber}</div>
            <div className="text-[11px] text-slate-200 font-mono">تاريخ التحرير: {state.contractDate}</div>
            {expiryStr && (
              <div className="text-[11px] text-amber-200 font-mono">الانتهاء: {expiryStr}</div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-b-2 border-[#06294e] pb-2">
          <h3 className="text-base font-black text-[#06294e]">
            بطاقة تفاصيل العقد والمواصفات الفنية والسعر الشامل
          </h3>
          <span className="text-xs font-bold text-slate-500">{state.signingLocation || settings.locationAr}</span>
        </div>

        <table className="w-full border-collapse text-xs">
          <tbody>
            <tr>
              <td className="border border-slate-300 bg-slate-100 font-bold text-[#06294e] px-3 py-2 w-32">
                اسم العميل / الجهة
              </td>
              <td className="border border-slate-300 px-3 py-2 font-black text-slate-900">
                {state.clientName || '—'}
              </td>
              <td className="border border-slate-300 bg-slate-100 font-bold text-[#06294e] px-3 py-2 w-32">
                رقم الهاتف
              </td>
              <td className="border border-slate-300 px-3 py-2 font-mono font-bold tabular-nums">
                {state.clientPhone || '—'}
              </td>
            </tr>
            <tr>
              <td className="border border-slate-300 bg-slate-100 font-bold text-[#06294e] px-3 py-2">
                العنوان وموقع التركيب
              </td>
              <td className="border border-slate-300 px-3 py-2">{state.clientAddress || '—'}</td>
              <td className="border border-slate-300 bg-slate-100 font-bold text-[#06294e] px-3 py-2">
                رقم الهوية / التسجيل
              </td>
              <td className="border border-slate-300 px-3 py-2 font-mono tabular-nums">{state.clientId || '—'}</td>
            </tr>
          </tbody>
        </table>

        <div className="space-y-2">
          <div className="text-sm font-black text-[#06294e]">
            المواصفات الهندسية المعتمدة للنظام
          </div>
          <div className="grid grid-cols-4 gap-3 tabular-nums">
            <div className="rounded-xl border-2 border-[#06294e] bg-slate-50 p-3 text-center">
              <div className="text-[11px] font-bold text-slate-600">قدرة النظام الكلية</div>
              <div className="text-lg font-black text-[#06294e] font-mono mt-1">
                {metrics.inverterKw > 0 ? `${metrics.inverterKw.toFixed(1)} kW` : `${totalGenerationKw} kWp`}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                ألواح {metrics.solarKwp.toFixed(2)} kWp
                {metrics.windKw > 0 ? ` · رياح ${metrics.windKw.toFixed(1)} kW` : ''}
              </div>
            </div>

            <div className="rounded-xl border-2 border-emerald-600 bg-emerald-50/70 p-3 text-center">
              <div className="text-[11px] font-bold text-emerald-900">سعة البطاريات</div>
              <div className="text-lg font-black text-emerald-700 font-mono mt-1">
                {metrics.batteryKwh.toFixed(1)} kWh
              </div>
              <div className="text-[10px] text-emerald-800 mt-0.5">
                {systemCounts.batteryCount > 0 ? `${systemCounts.batteryCount} وحدة تخزين` : 'بدون بطاريات تخزين'}
              </div>
            </div>

            <div className="rounded-xl border-2 border-[#f37021] bg-orange-50/70 p-3 text-center">
              <div className="text-[11px] font-bold text-orange-950">عدد الألواح الشمسية</div>
              <div className="text-lg font-black text-[#f37021] font-mono mt-1">
                {systemCounts.panelCount} لوح
              </div>
              <div className="text-[10px] text-orange-900 mt-0.5">
                إجمالي {metrics.solarKwp.toFixed(2)} kWp
              </div>
            </div>

            <div className="rounded-xl border-2 border-sky-700 bg-sky-50/70 p-3 text-center">
              <div className="text-[11px] font-bold text-sky-950">نوع النظام</div>
              <div className="text-sm font-black text-sky-900 mt-1.5 leading-snug">
                {activeContractPowerBadge.shortText}
              </div>
              <div className="text-[10px] text-sky-800 mt-0.5">{activeContractPowerBadge.badgeText}</div>
            </div>
          </div>

          {batWarranty && (
            <div className="rounded-lg bg-slate-100 border border-slate-300 px-3.5 py-1.5 text-[11px] text-slate-700 flex items-center justify-between gap-3">
              <span>
                <strong className="text-[#06294e]">توضيح فني:</strong> قدرة النظام (kW) تمثل الاستطاعة الفورية، بينما سعة البطاريات (kWh) تمثل الطاقة المخزنة.
              </span>
              <span className="font-mono font-bold text-emerald-800 shrink-0 tabular-nums">
                ضمان البطاريات حتى: {state.batteryWarrantyEndDate || batWarranty.warrantyEndDate}
              </span>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <div className="text-sm font-black text-[#06294e]">جدول المعدات والمكونات المشمولة بالعقد</div>
          <table className="w-full border-collapse text-xs tabular-nums">
            <thead>
              <tr className="bg-[#06294e] text-white">
                <th className="border border-[#06294e] px-2.5 py-1.5 text-center w-10">#</th>
                <th className="border border-[#06294e] px-3 py-1.5 text-right">الصنف / المعدة</th>
                <th className="border border-[#06294e] px-3 py-1.5 text-right w-32">التصنيف</th>
                <th className="border border-[#06294e] px-2.5 py-1.5 text-center w-20">الكمية</th>
                <th className="border border-[#06294e] px-3 py-1.5 text-center w-28">الكفالة</th>
              </tr>
            </thead>
            <tbody>
              {state.selectedItems.slice(0, 12).map((item, idx) => {
                const eq = catalog.find((c) => c.id === item.eqId);
                const whLine = !eq
                  ? (state.selectedWarehouseProducts || []).find(
                      (w) => w.productId === item.eqId || w.name === item.eqId
                    )
                  : undefined;
                return (
                  <tr key={`${item.eqId}-${idx}`} className={idx % 2 === 1 ? 'bg-slate-50' : ''}>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono">{idx + 1}</td>
                    <td className="border border-slate-300 px-3 py-1.5 font-bold text-slate-900">
                      {eq?.name || whLine?.name || item.eqId}
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 text-slate-700">{eq?.category || 'مكونات ومستلزمات'}</td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-center font-mono font-black">
                      {item.qty}
                    </td>
                    <td className="border border-slate-300 px-3 py-1.5 text-center text-slate-700">
                      {eq?.warranty || 'حسب شروط العقد'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {state.selectedItems.length > 12 && (
            <div className="text-[10px] text-slate-500 mt-1">
              + ({state.selectedItems.length - 12}) بنود إضافية مدرجة بالكامل في ملحق رقم (1) للعقد.
            </div>
          )}
        </div>

        {/* Section 4: Comprehensive Financial Summary */}
        <div className="space-y-2">
          <div className="text-sm font-black text-[#06294e]">الملخص المالي الشامل للعقد</div>
          <table className="w-full border-collapse text-xs text-center tabular-nums">
            <thead>
              <tr className="bg-amber-50 text-[#06294e]">
                <th className="border border-slate-300 px-3 py-2">قيمة العقد المعتمدة</th>
                <th className="border border-slate-300 px-3 py-2">الضريبة ({vatBreakdown.vatRate}%)</th>
                <th className="border border-slate-300 px-3 py-2">الدفعة الأولى</th>
                <th className="border border-slate-300 px-3 py-2">المبلغ المتبقي</th>
                <th className="border border-slate-300 px-3 py-2">جدولة الأقساط</th>
              </tr>
            </thead>
            <tbody>
              <tr className="font-black font-mono">
                <td className="border border-slate-300 px-3 py-2 text-sm text-[#06294e]">
                  {formatMoney(state.contractTotal)}
                </td>
                <td className="border border-slate-300 px-3 py-2 text-slate-800">
                  {vatBreakdown.isInclusive
                    ? `شامل (${formatMoney(vatBreakdown.vatAmount)})`
                    : `تضاف (${formatMoney(vatBreakdown.vatAmount)})`}
                </td>
                <td className="border border-slate-300 px-3 py-2 text-emerald-700">
                  {formatMoney(state.downPayment)}
                </td>
                <td className="border border-slate-300 px-3 py-2 text-slate-900">{formatMoney(remainingVal)}</td>
                <td className="border border-slate-300 px-3 py-2 text-slate-800">
                  {state.installmentsCount > 0
                    ? `${state.installmentsCount} × ${formatMoney(instVal)}`
                    : 'دفعة واحدة'}
                </td>
              </tr>
            </tbody>
          </table>
          <div className="rounded-lg bg-slate-50 border border-slate-300 px-3 py-2 text-[11px] text-slate-700 flex flex-wrap items-center justify-between gap-2 tabular-nums">
            <span>
              <strong>آلية السداد:</strong> {state.paymentNotes || 'حسب الاتفاق'}
            </span>
            <span>
              <strong>الإجمالي النهائي الشامل للضريبة:</strong>{' '}
              <span className="font-mono font-black text-[#f37021]">{formatMoney(vatBreakdown.grossTotal)}</span>
            </span>
          </div>
          {(state.paymentMilestones || []).length > 0 && (() => {
            const sum = recalculateContractMilestonesAndSummary({
              contractTotal: state.contractTotal,
              paymentMilestones: state.paymentMilestones,
              paymentHistory: state.paymentHistory,
              downPayment: state.downPayment,
            });
            return (
              <div className="rounded-lg border border-slate-300 overflow-hidden bg-white">
                <div className="bg-slate-100 px-3 py-1 text-[11px] font-black text-[#06294e] border-b border-slate-300 flex justify-between">
                  <span>جدول الدفعات المجدول ({sum.milestones.length} دفعات)</span>
                  <span className="font-mono">
                    المدفوع: {formatMoney(sum.paidAmount)} · المتبقي: {formatMoney(sum.remainingBalance)}
                  </span>
                </div>
                <table className="w-full border-collapse text-[11px] tabular-nums">
                  <thead>
                    <tr className="bg-slate-50 text-[#06294e]">
                      <th className="border-b border-slate-300 px-2 py-1 text-right">الدفعة</th>
                      <th className="border-b border-slate-300 px-2 py-1 text-center">النسبة</th>
                      <th className="border-b border-slate-300 px-2 py-1 text-center">المبلغ</th>
                      <th className="border-b border-slate-300 px-2 py-1 text-center">تاريخ الاستحقاق</th>
                      <th className="border-b border-slate-300 px-2 py-1 text-center">الحالة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sum.milestones.map((m, idx) => (
                      <tr key={m.id || idx} className="border-b border-slate-200 last:border-b-0">
                        <td className="px-2 py-1 font-bold text-slate-900">{m.title}</td>
                        <td className="px-2 py-1 text-center font-mono">{m.percentage}%</td>
                        <td className="px-2 py-1 text-center font-mono font-bold text-[#06294e]">{formatMoney(m.amount)}</td>
                        <td className="px-2 py-1 text-center font-mono text-slate-700">{m.dueDate || '—'}</td>
                        <td className="px-2 py-1 text-center font-bold">
                          {m.status === 'paid' ? 'مدفوعة' : m.status === 'partial' ? 'جزئية' : m.status === 'overdue' ? 'متأخرة' : 'غير مدفوعة'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </div>
      </div>

      <div className="pt-4 border-t-2 border-[#06294e] flex items-center justify-between text-[11px] text-slate-600 font-bold">
        <div className="tabular-nums">
          {settings.companyNameAr} — {settings.locationAr} | {m0.name} ({m0.phone})
          {m1 ? ` · ${m1.name} (${m1.phone})` : ''}
        </div>
        <div className="text-[#06294e]">مستند تفاصيل العقد الرسمي (PDF)</div>
      </div>
    </div>
  );
};
