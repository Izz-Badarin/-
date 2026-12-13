import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  CheckCircle2,
  Coins,
  FileCheck2,
  FileSpreadsheet,
  Filter,
  Lock,
  Percent,
  RotateCcw,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Client,
  DailySale,
  Invoice,
  Product,
  SavedContract,
  SavedQuotation,
} from '../types';
import { useAppSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import {
  aggregateProfitabilityMetrics,
  getRolePricingPermissions,
  ProfitabilityDashboardFilters,
  ProfitabilityRecordItem,
} from '../services/pricingEngine';

interface ProfitabilityDashboardViewProps {
  quotations: SavedQuotation[];
  savedContracts: SavedContract[];
  invoices: Invoice[];
  dailySales: DailySale[];
  products: Product[];
  clients: Client[];
  onOpenQuotation?: (quotationId: string) => void;
}

const DEFAULT_FILTERS: ProfitabilityDashboardFilters = {
  datePreset: 'all',
  startDate: '',
  endDate: '',
  quotationStatus: 'all',
  currency: 'all',
  clientId: 'all',
  employee: 'all',
  category: 'all',
  minCapacityKw: undefined,
  maxCapacityKw: undefined,
};

export const ProfitabilityDashboardView: React.FC<ProfitabilityDashboardViewProps> = ({
  quotations,
  savedContracts,
  invoices,
  dailySales,
  products,
  clients,
  onOpenQuotation,
}) => {
  const { settings, formatMoney } = useAppSettings();
  const { profile } = useAuth();
  const isEn = settings.uiLang === 'en';
  const tr = (ar: string, en: string) => (isEn ? en : ar);

  const permissions = useMemo(
    () => getRolePricingPermissions(profile?.role, settings),
    [profile?.role, settings]
  );

  const [filters, setFilters] = useState<ProfitabilityDashboardFilters>(DEFAULT_FILTERS);
  const [activeRecordTab, setActiveRecordTab] = useState<'all' | 'top' | 'alerts'>('all');

  const unfilteredMetrics = useMemo(
    () =>
      aggregateProfitabilityMetrics({
        quotations,
        savedContracts,
        invoices,
        dailySales,
        products,
        settings,
        filters: DEFAULT_FILTERS,
      }),
    [quotations, savedContracts, invoices, dailySales, products, settings]
  );

  const metrics = useMemo(
    () =>
      aggregateProfitabilityMetrics({
        quotations,
        savedContracts,
        invoices,
        dailySales,
        products,
        settings,
        filters,
      }),
    [quotations, savedContracts, invoices, dailySales, products, settings, filters]
  );

  const uniqueEmployees = useMemo(() => {
    const set = new Set<string>();
    for (const r of unfilteredMetrics.records) {
      if (r.employee && r.employee.trim()) set.add(r.employee.trim());
    }
    return Array.from(set).sort();
  }, [unfilteredMetrics.records]);

  const uniqueCategories = useMemo(() => {
    const set = new Set<string>();
    for (const r of unfilteredMetrics.records) {
      if (r.category && r.category.trim()) set.add(r.category.trim());
    }
    return Array.from(set).sort();
  }, [unfilteredMetrics.records]);

  const alertRecords = useMemo(() => {
    const seen = new Set<string>();
    const combined: ProfitabilityRecordItem[] = [];
    for (const r of metrics.records) {
      if (r.isBelowMinPrice || r.isBelowTargetMargin || r.profitIls <= 0) {
        if (!seen.has(r.id)) {
          seen.add(r.id);
          combined.push(r);
        }
      }
    }
    for (const r of metrics.lowOrNegativeProfit) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        combined.push(r);
      }
    }
    return combined;
  }, [metrics.records, metrics.lowOrNegativeProfit]);

  if (!permissions.canViewCostsAndProfit) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-slate-900/90 p-8 text-center shadow-lg">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
          <Lock className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-extrabold text-white">
          {tr('لوحة الربحية مخصصة للإدارة فقط', 'Profitability Dashboard Is Restricted to Management')}
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
          {tr(
            'لا يملك دورك الحالي صلاحية الاطلاع على التكاليف الفعلية أو هوامش الربح التفصيلية. تواصل مع مدير النظام لتفعيل الصلاحية عند الحاجة.',
            'Your current role does not have permission to inspect actual system costs or profit margins. Contact an administrator if access is required.'
          )}
        </p>
      </div>
    );
  }

  const stageLabel = (stage: ProfitabilityRecordItem['stage']) => {
    switch (stage) {
      case 'estimated_draft':
        return {
          text: tr('ربح تقديري (عروض قيد الدراسة)', 'Estimated (Draft/Active)'),
          cls: 'bg-slate-700/60 text-slate-200 border-slate-600/70',
        };
      case 'expected_approved':
        return {
          text: tr('ربح متوقع (عروض معتمدة)', 'Expected (Approved)'),
          cls: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
        };
      case 'contracted':
        return {
          text: tr('ربح متعاقد عليه (عقود)', 'Contracted'),
          cls: 'bg-[#2457C5]/20 text-blue-300 border-[#2457C5]/50',
        };
      case 'realized':
        return {
          text: tr('ربح محقق (فواتير ومبيعات)', 'Realized'),
          cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
        };
    }
  };

  const visibleTableRecords =
    activeRecordTab === 'top'
      ? metrics.topProfitable
      : activeRecordTab === 'alerts'
      ? alertRecords
      : metrics.records;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#2457C5]/30 bg-slate-900/90 p-5 shadow-lg">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#2457C5] text-white shadow">
              <BarChart3 className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-lg font-black text-white">
                {tr(
                  'لوحة مراقبة الربحية وتحليل الهوامش (للإدارة)',
                  'Profitability & Margin Monitoring Dashboard (Management)'
                )}
              </h2>
              <p className="text-xs text-slate-400">
                {tr(
                  'فصل دقيق بين الربح التقديري (المسودات) والمتوقع (المعتمد) والمتعاقد عليه والمحقق فعلياً — باستثناء الضريبة من الربح.',
                  'Clear separation between Estimated, Expected, Contracted, and Realized profit — excluding tax from profit.'
                )}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs">
            <span className="text-slate-400">{tr('متوسط الهامش:', 'Avg Margin:')}</span>{' '}
            <span className="font-black text-emerald-400 tabular-nums">
              {metrics.averageMarginPercent.toFixed(1)}%
            </span>
          </div>
          <div className="rounded-xl border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs">
            <span className="text-slate-400">{tr('متوسط الزيادة (Markup):', 'Avg Markup:')}</span>{' '}
            <span className="font-black text-sky-300 tabular-nums">
              {metrics.averageMarkupPercent.toFixed(1)}%
            </span>
          </div>
        </div>
      </div>

      {/* Filters Panel */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-4 shadow-md space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
            <Filter className="h-4 w-4 text-[#60A5FA]" />
            <span>{tr('فلاتر تحليل الربحية', 'Profitability Filters')}</span>
          </div>
          <button
            type="button"
            onClick={() => setFilters(DEFAULT_FILTERS)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:bg-slate-700 hover:text-white transition"
          >
            <RotateCcw className="h-3 w-3" />
            <span>{tr('إعادة ضبط الفلاتر', 'Reset Filters')}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-400">
              {tr('الفترة الزمنية', 'Date Period')}
            </label>
            <select
              value={filters.datePreset}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  datePreset: e.target.value as ProfitabilityDashboardFilters['datePreset'],
                }))
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-[#2457C5] focus:outline-none"
            >
              <option value="all">{tr('كل الفترات', 'All Time')}</option>
              <option value="today">{tr('اليوم', 'Today')}</option>
              <option value="week">{tr('آخر 7 أيام', 'Last 7 Days')}</option>
              <option value="month">{tr('هذا الشهر', 'This Month')}</option>
              <option value="year">{tr('هذه السنة', 'This Year')}</option>
              <option value="custom">{tr('نطاق مخصص', 'Custom Range')}</option>
            </select>
          </div>

          {filters.datePreset === 'custom' && (
            <>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                  {tr('من تاريخ', 'From Date')}
                </label>
                <input
                  type="date"
                  value={filters.startDate || ''}
                  onChange={(e) => setFilters((prev) => ({ ...prev, startDate: e.target.value }))}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-[#2457C5] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-slate-400">
                  {tr('إلى تاريخ', 'To Date')}
                </label>
                <input
                  type="date"
                  value={filters.endDate || ''}
                  onChange={(e) => setFilters((prev) => ({ ...prev, endDate: e.target.value }))}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-[#2457C5] focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-400">
              {tr('حالة العرض', 'Quotation Status')}
            </label>
            <select
              value={filters.quotationStatus || 'all'}
              onChange={(e) => setFilters((prev) => ({ ...prev, quotationStatus: e.target.value }))}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-[#2457C5] focus:outline-none"
            >
              <option value="all">{tr('الكل', 'All Statuses')}</option>
              <option value="draft">{tr('مسودة', 'Draft')}</option>
              <option value="pending">{tr('قيد المراجعة', 'Pending')}</option>
              <option value="awaiting_approval">{tr('بانتظار موافقة إدارية', 'Awaiting Approval')}</option>
              <option value="sent">{tr('مرسل للعميل', 'Sent')}</option>
              <option value="negotiation">{tr('قيد التفاوض', 'Negotiation')}</option>
              <option value="approved">{tr('معتمد إدارياً', 'Approved')}</option>
              <option value="accepted">{tr('مقبول من العميل', 'Accepted')}</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-400">
              {tr('العملة', 'Currency')}
            </label>
            <select
              value={filters.currency || 'all'}
              onChange={(e) => setFilters((prev) => ({ ...prev, currency: e.target.value }))}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-[#2457C5] focus:outline-none"
            >
              <option value="all">{tr('كل العملات', 'All Currencies')}</option>
              <option value="ILS">ILS (₪)</option>
              <option value="USD">USD ($)</option>
              <option value="JOD">JOD (د.أ)</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-400">
              {tr('العميل', 'Client')}
            </label>
            <select
              value={filters.clientId || 'all'}
              onChange={(e) => setFilters((prev) => ({ ...prev, clientId: e.target.value }))}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-[#2457C5] focus:outline-none"
            >
              <option value="all">{tr('كل العملاء', 'All Clients')}</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-400">
              {tr('الموظف / المسؤول', 'Employee / Rep')}
            </label>
            <select
              value={filters.employee || 'all'}
              onChange={(e) => setFilters((prev) => ({ ...prev, employee: e.target.value }))}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-[#2457C5] focus:outline-none"
            >
              <option value="all">{tr('الكل', 'All Employees')}</option>
              {uniqueEmployees.map((emp) => (
                <option key={emp} value={emp}>
                  {emp}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-400">
              {tr('الفئة / نوع النظام', 'System Category')}
            </label>
            <select
              value={filters.category || 'all'}
              onChange={(e) => setFilters((prev) => ({ ...prev, category: e.target.value }))}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-[#2457C5] focus:outline-none"
            >
              <option value="all">{tr('كل الفئات', 'All Categories')}</option>
              {uniqueCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-400">
              {tr('أدنى قدرة (kW)', 'Min Capacity (kW)')}
            </label>
            <input
              type="number"
              min={0}
              step={1}
              placeholder="0"
              value={filters.minCapacityKw ?? ''}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  minCapacityKw: e.target.value === '' ? undefined : Number(e.target.value),
                }))
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white tabular-nums focus:border-[#2457C5] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-400">
              {tr('أقصى قدرة (kW)', 'Max Capacity (kW)')}
            </label>
            <input
              type="number"
              min={0}
              step={1}
              placeholder="100"
              value={filters.maxCapacityKw ?? ''}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  maxCapacityKw: e.target.value === '' ? undefined : Number(e.target.value),
                }))
              }
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white tabular-nums focus:border-[#2457C5] focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* 4-Stage Profit KPIs */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border border-slate-700/80 bg-slate-900/90 p-4 shadow-md">
          <div className="flex items-center justify-between text-xs font-bold text-slate-300">
            <span>{tr('1. ربح تقديري (العروض النشطة/المسودات)', '1. Estimated Profit (Draft/Pending)')}</span>
            <FileSpreadsheet className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-black text-white tabular-nums">
            {formatMoney(metrics.estimatedDraftProfitIls)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
            {tr('الإيراد التقديري قبل الضريبة:', 'Est. Revenue (pre-tax):')}{' '}
            <span className="font-bold text-slate-200">{formatMoney(metrics.estimatedRevenueIls)}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-sky-500/35 bg-slate-900/90 p-4 shadow-md">
          <div className="flex items-center justify-between text-xs font-bold text-sky-300">
            <span>{tr('2. ربح متوقع (عروض معتمدة ومقبولة)', '2. Expected Profit (Approved/Accepted)')}</span>
            <CheckCircle2 className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 text-2xl font-black text-sky-300 tabular-nums">
            {formatMoney(metrics.expectedApprovedProfitIls)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
            {tr('الإيراد المتوقع قبل الضريبة:', 'Expected Revenue (pre-tax):')}{' '}
            <span className="font-bold text-slate-200">{formatMoney(metrics.expectedRevenueIls)}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-[#2457C5]/45 bg-slate-900/90 p-4 shadow-md">
          <div className="flex items-center justify-between text-xs font-bold text-blue-300">
            <span>{tr('3. ربح متعاقد عليه (العقود الموقعة)', '3. Contracted Profit (Contracts)')}</span>
            <Briefcase className="h-4 w-4 text-[#60A5FA]" />
          </div>
          <div className="mt-2 text-2xl font-black text-blue-300 tabular-nums">
            {formatMoney(metrics.contractedProfitIls)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
            {tr('قيمة العقود قبل الضريبة:', 'Contracted Revenue (pre-tax):')}{' '}
            <span className="font-bold text-slate-200">{formatMoney(metrics.contractedRevenueIls)}</span>
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-500/40 bg-slate-900/90 p-4 shadow-md">
          <div className="flex items-center justify-between text-xs font-bold text-emerald-300">
            <span>{tr('4. ربح محقق فعلياً (فواتير ومبيعات)', '4. Realized Profit (Invoices & Sales)')}</span>
            <Coins className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-black text-emerald-400 tabular-nums">
            {formatMoney(metrics.realizedProfitIls)}
          </div>
          <div className="mt-1 text-[11px] text-slate-400 tabular-nums">
            {tr('الإيراد المحقق قبل الضريبة:', 'Realized Revenue (pre-tax):')}{' '}
            <span className="font-bold text-slate-200">{formatMoney(metrics.realizedRevenueIls)}</span>
          </div>
        </div>
      </div>

      {/* Aggregate Health & Compliance Summary */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="text-[11px] text-slate-400">{tr('إجمالي الإيراد (قبل الضريبة)', 'Total Revenue (Excl. Tax)')}</div>
          <div className="mt-1 text-base font-black text-white tabular-nums">{formatMoney(metrics.totalRevenueIls)}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="text-[11px] text-slate-400">{tr('إجمالي التكلفة الفعلية', 'Total Actual Cost')}</div>
          <div className="mt-1 text-base font-black text-slate-200 tabular-nums">{formatMoney(metrics.totalCostIls)}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="text-[11px] text-slate-400">{tr('صافي الربح الإجمالي', 'Aggregate Net Profit')}</div>
          <div
            className={`mt-1 text-base font-black tabular-nums ${
              metrics.totalProfitIls >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatMoney(metrics.totalProfitIls)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
          <div className="flex items-center gap-1 text-[11px] text-slate-400">
            <Percent className="h-3 w-3 text-[#60A5FA]" />
            <span>{tr('متوسط هامش الربح', 'Avg Profit Margin')}</span>
          </div>
          <div className="mt-1 text-base font-black text-white tabular-nums">
            {metrics.averageMarginPercent.toFixed(1)}%
          </div>
        </div>
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
          <div className="flex items-center gap-1 text-[11px] text-amber-300">
            <AlertTriangle className="h-3 w-3" />
            <span>{tr('دون الهامش المستهدف', 'Below Target Margin')}</span>
          </div>
          <div className="mt-1 text-base font-black text-amber-300 tabular-nums">
            {metrics.belowTargetMarginCount}
          </div>
        </div>
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3">
          <div className="flex items-center gap-1 text-[11px] text-rose-300">
            <ShieldAlert className="h-3 w-3" />
            <span>{tr('دون الحد الأدنى للبيع', 'Below Min Sell Price')}</span>
          </div>
          <div className="mt-1 text-base font-black text-rose-300 tabular-nums">
            {metrics.belowMinSellingPriceCount}
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-md">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#60A5FA]" />
              <span>{tr('تطور الربحية حسب المرحلة والفترة', 'Profit Stages Trend by Period')}</span>
            </h3>
            <span className="text-[11px] text-slate-400">{tr('بالشيكل (ILS)', 'in ILS')}</span>
          </div>
          {metrics.trendSeries.length === 0 ? (
            <div className="flex h-[260px] items-center justify-center text-xs text-slate-500">
              {tr('لا توجد بيانات مطابقة للفلاتر الحالية.', 'No data matching current filters.')}
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.trendSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="period" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#334155',
                      borderRadius: 12,
                      color: '#F8FAFC',
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    dataKey="draftProfit"
                    name={tr('تقديري', 'Estimated')}
                    fill="#94A3B8"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="expectedProfit"
                    name={tr('متوقع', 'Expected')}
                    fill="#38BDF8"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="contractedProfit"
                    name={tr('متعاقد عليه', 'Contracted')}
                    fill="#2457C5"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="realizedProfit"
                    name={tr('محقق', 'Realized')}
                    fill="#10B981"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-md">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-white flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-emerald-400" />
              <span>{tr('الإيراد مقابل التكلفة والربح حسب الفئة', 'Revenue vs Cost vs Profit by Category')}</span>
            </h3>
            <span className="text-[11px] text-slate-400">{tr('قبل الضريبة', 'Excl. Tax')}</span>
          </div>
          {metrics.categoryBreakdown.length === 0 ? (
            <div className="flex h-[260px] items-center justify-center text-xs text-slate-500">
              {tr('لا توجد بيانات فئات مطابقة.', 'No category breakdown available.')}
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={metrics.categoryBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                  <XAxis dataKey="category" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                  <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      borderColor: '#334155',
                      borderRadius: 12,
                      color: '#F8FAFC',
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    dataKey="revenue"
                    name={tr('الإيراد', 'Revenue')}
                    fill="#2457C5"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="cost"
                    name={tr('التكلفة', 'Cost')}
                    fill="#64748B"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="profit"
                    name={tr('الربح', 'Profit')}
                    fill="#10B981"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Records / Top Profitable / Margin Alerts Table */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 shadow-md space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-950 p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => setActiveRecordTab('all')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                activeRecordTab === 'all'
                  ? 'bg-[#2457C5] text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {tr(`كافة السجلات (${metrics.records.length})`, `All Records (${metrics.records.length})`)}
            </button>
            <button
              type="button"
              onClick={() => setActiveRecordTab('top')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition flex items-center gap-1 ${
                activeRecordTab === 'top'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <TrendingUp className="h-3.5 w-3.5" />
              <span>
                {tr(
                  `الأعلى ربحية (${metrics.topProfitable.length})`,
                  `Top Profitable (${metrics.topProfitable.length})`
                )}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveRecordTab('alerts')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition flex items-center gap-1 ${
                activeRecordTab === 'alerts'
                  ? 'bg-rose-600 text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <TrendingDown className="h-3.5 w-3.5" />
              <span>
                {tr(
                  `تنبيهات الهامش والحد الأدنى (${alertRecords.length})`,
                  `Low Margin / Floor Alerts (${alertRecords.length})`
                )}
              </span>
            </button>
          </div>
          <span className="text-[11px] text-slate-400">
            {tr('انقر على "فتح العرض" لمراجعة التسعير والموافقات مباشرة', 'Click "Open Quote" to inspect pricing & approvals')}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] text-slate-400">
                <th className="py-2.5 px-2">{tr('المرجع', 'Ref')}</th>
                <th className="py-2.5 px-2">{tr('المرحلة', 'Stage')}</th>
                <th className="py-2.5 px-2">{tr('العميل / المشروع', 'Client / Project')}</th>
                <th className="py-2.5 px-2">{tr('الفئة', 'Category')}</th>
                <th className="py-2.5 px-2">{tr('القدرة', 'kW')}</th>
                <th className="py-2.5 px-2">{tr('التكلفة الفعلية', 'Actual Cost')}</th>
                <th className="py-2.5 px-2">{tr('الإيراد قبل الضريبة', 'Pre-Tax Revenue')}</th>
                <th className="py-2.5 px-2">{tr('الربح', 'Profit')}</th>
                <th className="py-2.5 px-2">{tr('الهامش / الزيادة', 'Margin / Markup')}</th>
                <th className="py-2.5 px-2">{tr('التنبيهات', 'Compliance')}</th>
                <th className="py-2.5 px-2">{tr('إجراء', 'Action')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {visibleTableRecords.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-slate-500">
                    {tr('لا توجد سجلات مطابقة في هذا التصنيف.', 'No matching records in this view.')}
                  </td>
                </tr>
              ) : (
                visibleTableRecords.map((rec) => {
                  const st = stageLabel(rec.stage);
                  return (
                    <tr key={`${rec.sourceType}-${rec.id}`} className="hover:bg-slate-800/40 transition-colors">
                      <td className="py-2.5 px-2 font-bold text-white whitespace-nowrap tabular-nums">
                        <div>{rec.refNumber}</div>
                        <div className="text-[10px] font-normal text-slate-400">{rec.date.slice(0, 10)}</div>
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <span className={`inline-flex rounded-lg border px-2 py-0.5 text-[10px] font-bold ${st.cls}`}>
                          {st.text}
                        </span>
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="font-bold text-slate-100">{rec.clientName}</div>
                        <div className="text-[10px] text-slate-400 truncate max-w-[200px]">
                          {rec.projectName}
                          {rec.employee ? ` • ${rec.employee}` : ''}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-slate-300 whitespace-nowrap">{rec.category}</td>
                      <td className="py-2.5 px-2 text-slate-200 tabular-nums whitespace-nowrap">
                        {rec.capacityKw > 0 ? `${rec.capacityKw} kW` : '—'}
                      </td>
                      <td className="py-2.5 px-2 text-slate-300 tabular-nums whitespace-nowrap">
                        {formatMoney(rec.actualCostIls)}
                      </td>
                      <td className="py-2.5 px-2 font-bold text-slate-100 tabular-nums whitespace-nowrap">
                        {formatMoney(rec.revenueBeforeTaxIls)}
                      </td>
                      <td
                        className={`py-2.5 px-2 font-black tabular-nums whitespace-nowrap ${
                          rec.profitIls >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {formatMoney(rec.profitIls)}
                      </td>
                      <td className="py-2.5 px-2 tabular-nums whitespace-nowrap">
                        <span
                          className={`font-bold ${
                            rec.isBelowTargetMargin ? 'text-amber-300' : 'text-emerald-300'
                          }`}
                        >
                          {rec.marginPercent.toFixed(1)}%
                        </span>
                        <span className="text-[10px] text-slate-400"> / {rec.markupPercent.toFixed(1)}%</span>
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <div className="flex flex-wrap gap-1">
                          {rec.isBelowMinPrice && (
                            <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-bold text-rose-300 border border-rose-500/40">
                              {tr('دون الحد الأدنى', 'Below Floor')}
                            </span>
                          )}
                          {rec.isBelowTargetMargin && (
                            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 border border-amber-500/40">
                              {tr('هامش منخفض', 'Low Margin')}
                            </span>
                          )}
                          {!rec.isBelowMinPrice && !rec.isBelowTargetMargin && (
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                              {tr('متوافق', 'Compliant')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        {rec.sourceType === 'quotation' && onOpenQuotation ? (
                          <button
                            type="button"
                            onClick={() => onOpenQuotation(rec.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#2457C5]/20 border border-[#2457C5]/50 px-2.5 py-1 text-[11px] font-bold text-blue-300 hover:bg-[#2457C5] hover:text-white transition"
                          >
                            <span>{tr('فتح العرض', 'Open Quote')}</span>
                            <ArrowUpRight className="h-3 w-3" />
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-500">{rec.statusLabel}</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
