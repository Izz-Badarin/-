import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Loader2,
  Package,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  CheckRecord,
  Currency,
  DailySale,
  ExpenseRecord,
  Invoice,
  JournalEntry,
  Product,
  TechnicianPayroll,
} from '../types';
import { useAppSettings } from '../contexts/SettingsContext';
import { getFirebaseAuthHeaders } from '../firebase';
import { formatMoney as formatMoneyWithSettings, resolveCurrencySettings } from '../utils/settings';

interface FinancialConsultantInsight {
  executiveSummary: string;
  cashFlowHealthScore: number;
  cashFlowAssessment: string;
  profitMarginInsights: Array<{
    title: string;
    detail: string;
    estimatedImpact: string;
  }>;
  inventoryOptimization: Array<{
    itemOrCategory: string;
    action: string;
    reason: string;
  }>;
  sevenDayActionPlan: string[];
  modelUsed?: string;
}

interface AiFinancialConsultantPanelProps {
  journalEntries: JournalEntry[];
  invoices: Invoice[];
  expenses: ExpenseRecord[];
  dailySales: DailySale[];
  payrolls: TechnicianPayroll[];
  products: Product[];
  checks: CheckRecord[];
  currencies?: Currency[];
}

export const AiFinancialConsultantPanel: React.FC<AiFinancialConsultantPanelProps> = ({
  journalEntries,
  invoices,
  expenses,
  dailySales,
  payrolls,
  products,
  checks,
  currencies = [],
}) => {
  const { settings } = useAppSettings();
  const displaySettings = useMemo(
    () => resolveCurrencySettings(settings, settings.officialCurrency, currencies),
    [settings, currencies]
  );
  const formatMoney = (amountIls: number) => formatMoneyWithSettings(amountIls, displaySettings);

  const [focusArea, setFocusArea] = useState<'all' | 'margins_cashflow' | 'inventory'>('all');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FinancialConsultantInsight | null>(null);

  const liveMetrics = useMemo(() => {
    const totalRevenue = dailySales.reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const totalExpenses = expenses.reduce((s, x) => s + (Number(x.amount) || 0), 0);
    const paidPayrolls = payrolls
      .filter((p) => p.status === 'paid')
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const pendingPayrolls = payrolls
      .filter((p) => p.status !== 'paid')
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const netCashFlow = totalRevenue - (totalExpenses + paidPayrolls);
    const profitMarginPct = totalRevenue > 0 ? Number(((netCashFlow / totalRevenue) * 100).toFixed(1)) : 0;

    const inventoryCapitalCost = products.reduce(
      (s, p) => s + (Number(p.stockQty) || 0) * (Number(p.costPrice) || 0),
      0
    );
    const inventoryRetailValue = products.reduce(
      (s, p) => s + (Number(p.stockQty) || 0) * (Number(p.sellingPrice) || 0),
      0
    );
    const lowStockProducts = products.filter((p) => (Number(p.stockQty) || 0) <= (Number(p.minLimit) || 0));

    const unpaidInvoicesTotal = invoices
      .filter((i) => i.status !== 'paid')
      .reduce((s, i) => s + (Number(i.totalAmount) || 0), 0);

    const incomingPendingChecks = checks
      .filter((c) => c.type === 'incoming' && c.status === 'pending')
      .reduce((s, c) => s + (Number(c.amount) || 0), 0);
    const outgoingPendingChecks = checks
      .filter((c) => c.type === 'outgoing' && c.status === 'pending')
      .reduce((s, c) => s + (Number(c.amount) || 0), 0);
    const bouncedChecksCount = checks.filter((c) => c.status === 'bounced').length;

    return {
      totalRevenue,
      totalExpenses,
      paidPayrolls,
      pendingPayrolls,
      netCashFlow,
      profitMarginPct,
      inventoryCapitalCost,
      inventoryRetailValue,
      lowStockProducts,
      unpaidInvoicesTotal,
      incomingPendingChecks,
      outgoingPendingChecks,
      bouncedChecksCount,
    };
  }, [dailySales, expenses, payrolls, products, invoices, checks]);

  const handleAnalyze = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);

    try {
      const expenseByCategory: Record<string, number> = {};
      expenses.forEach((e) => {
        expenseByCategory[e.category] = (expenseByCategory[e.category] || 0) + (Number(e.amount) || 0);
      });

      const highValueStock = [...products]
        .sort(
          (a, b) =>
            (Number(b.stockQty) || 0) * (Number(b.costPrice) || 0) -
            (Number(a.stockQty) || 0) * (Number(a.costPrice) || 0)
        )
        .slice(0, 12)
        .map((p) => ({
          name: p.name,
          category: p.category,
          unit: p.unit,
          stockQty: p.stockQty,
          minLimit: p.minLimit,
          costPrice: p.costPrice,
          sellingPrice: p.sellingPrice,
          tiedCapital: Math.round((Number(p.stockQty) || 0) * (Number(p.costPrice) || 0)),
          marginPct:
            Number(p.sellingPrice) > 0
              ? Number((((Number(p.sellingPrice) - Number(p.costPrice)) / Number(p.sellingPrice)) * 100).toFixed(1))
              : 0,
        }));

      const recentJournal = journalEntries.slice(0, 35).map((j) => ({
        date: j.date,
        description: j.description,
        debitAccount: j.debitAccount,
        creditAccount: j.creditAccount,
        amount: j.amount,
      }));

      const authHeaders = await getFirebaseAuthHeaders();
      if (!authHeaders.Authorization) {
        setError('يرجى تسجيل الدخول بحساب إداري موثق لاستخدام المستشار المالي الذكي.');
        return;
      }

      const resp = await fetch('/api/ai/financial-consultant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          focusArea,
          currency: displaySettings.officialCurrency,
          metrics: {
            totalRevenueIls: liveMetrics.totalRevenue,
            totalExpensesIls: liveMetrics.totalExpenses,
            paidPayrollsIls: liveMetrics.paidPayrolls,
            pendingPayrollsIls: liveMetrics.pendingPayrolls,
            netCashFlowIls: liveMetrics.netCashFlow,
            profitMarginPct: liveMetrics.profitMarginPct,
            unpaidInvoicesTotalIls: liveMetrics.unpaidInvoicesTotal,
            incomingPendingChecksIls: liveMetrics.incomingPendingChecks,
            outgoingPendingChecksIls: liveMetrics.outgoingPendingChecks,
            bouncedChecksCount: liveMetrics.bouncedChecksCount,
            inventoryCapitalCostIls: liveMetrics.inventoryCapitalCost,
            inventoryRetailValueIls: liveMetrics.inventoryRetailValue,
            lowStockCount: liveMetrics.lowStockProducts.length,
            journalEntriesCount: journalEntries.length,
          },
          expenseByCategory,
          lowStockItems: liveMetrics.lowStockProducts.slice(0, 15).map((p) => ({
            name: p.name,
            stockQty: p.stockQty,
            minLimit: p.minLimit,
            unit: p.unit,
            costPrice: p.costPrice,
            sellingPrice: p.sellingPrice,
          })),
          highValueStock,
          recentJournal,
        }),
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setError(data?.error || 'تعذر الحصول على تحليل المستشار المالي الذكي حالياً.');
        return;
      }
      setResult(data as FinancialConsultantInsight);
    } catch {
      setError('تعذر الاتصال بخادم التحليل المالي. يرجى التحقق من تشغيل الخادم والمحاولة مجدداً.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="no-print bg-slate-900/95 border border-amber-500/30 rounded-2xl p-5 sm:p-6 shadow-xl space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-extrabold text-amber-400">
            <Bot className="w-4 h-4" />
            <span>المستشار المالي الذكي (تحليل قيود اليومية والتدفق النقدي والمخزون)</span>
          </div>
          <h3 className="text-lg font-black text-white">
            رؤى ذكية لتحسين هوامش الربح ومستويات المخزون والسيولة
          </h3>
          <p className="text-xs text-slate-400">
            يحلّل بيانات القيود المحاسبية والمبيعات والمصاريف والشيكات ورأس المال المجمّد بالمستودع عبر الذكاء الاصطناعي المجاني.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={focusArea}
            onChange={(e) => setFocusArea(e.target.value as 'all' | 'margins_cashflow' | 'inventory')}
            className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs font-bold text-slate-200 focus:outline-none focus:border-amber-500"
          >
            <option value="all">تحليل مالي ومخزني شامل</option>
            <option value="margins_cashflow">تحسين هوامش الربح والسيولة</option>
            <option value="inventory">ضبط المخزون وتقليل رأس المال الراكد</option>
          </select>

          <button
            type="button"
            disabled={loading}
            onClick={handleAnalyze}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-2 shadow-lg shadow-amber-500/15 transition disabled:opacity-60"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{result ? 'تحديث التحليل المالي' : 'تحليل مالي ذكي الآن'}</span>
          </button>
        </div>
      </div>

      {/* Live Financial Snapshot KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-3.5">
          <span className="text-[11px] text-slate-400 block">هامش الربح الصافي</span>
          <strong
            className={`text-lg font-black font-mono tabular-nums ${
              liveMetrics.profitMarginPct >= 15 ? 'text-emerald-400' : 'text-amber-400'
            }`}
          >
            {liveMetrics.profitMarginPct}%
          </strong>
        </div>
        <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-3.5">
          <span className="text-[11px] text-slate-400 block">صافي التدفق النقدي</span>
          <strong
            className={`text-lg font-black font-mono tabular-nums ${
              liveMetrics.netCashFlow >= 0 ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {formatMoney(liveMetrics.netCashFlow)}
          </strong>
        </div>
        <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-3.5">
          <span className="text-[11px] text-slate-400 block">رأس المال بالمخزون (بسعر الشراء)</span>
          <strong className="text-lg font-black font-mono text-sky-400 tabular-nums">
            {formatMoney(liveMetrics.inventoryCapitalCost)}
          </strong>
        </div>
        <div className="bg-slate-950/75 border border-slate-800 rounded-xl p-3.5">
          <span className="text-[11px] text-slate-400 block">أصناف منخفضة المخزون</span>
          <strong
            className={`text-lg font-black font-mono tabular-nums ${
              liveMetrics.lowStockProducts.length > 0 ? 'text-amber-400' : 'text-emerald-400'
            }`}
          >
            {liveMetrics.lowStockProducts.length} صنف
          </strong>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={handleAnalyze}
            className="px-3 py-1 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 text-white font-bold shrink-0 flex items-center gap-1"
          >
            <RefreshCw className="w-3 h-3" />
            إعادة المحاولة
          </button>
        </div>
      )}

      {result && (
        <div className="space-y-4">
          {/* Executive Summary + Health Score */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-amber-400 flex items-center gap-1.5">
                  <Wallet className="w-4 h-4" />
                  التقييم التنفيذي والتدفق النقدي
                </span>
                {result.modelUsed && (
                  <span className="text-[10px] font-mono text-slate-500">{result.modelUsed}</span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-100 leading-relaxed font-semibold">
                {result.executiveSummary}
              </p>
              <p className="text-xs text-slate-300 leading-relaxed border-t border-slate-800/80 pt-2">
                {result.cashFlowAssessment}
              </p>
            </div>

            <div className="lg:col-span-4 bg-slate-950/80 border border-emerald-500/30 rounded-xl p-4 flex flex-col justify-center items-center text-center gap-1.5">
              <span className="text-xs font-bold text-slate-400">مؤشر صحة السيولة والأداء</span>
              <div className="text-3xl font-black font-mono text-emerald-400 tabular-nums">
                {Math.min(100, Math.max(0, Math.round(result.cashFlowHealthScore || 0)))} / 100
              </div>
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden mt-1">
                <div
                  className="h-full bg-gradient-to-l from-emerald-400 to-amber-400 rounded-full"
                  style={{ width: `${Math.min(100, Math.max(0, Math.round(result.cashFlowHealthScore || 0)))}%` }}
                />
              </div>
            </div>
          </div>

          {/* Profit Margin & Inventory Recommendations */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-3">
              <h4 className="text-xs font-black text-emerald-400 flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4" />
                توصيات رفع هوامش الربح والسيولة
              </h4>
              <div className="space-y-2.5">
                {(result.profitMarginInsights || []).map((item, idx) => (
                  <div
                    key={idx}
                    className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-xs text-white">{item.title}</strong>
                      <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-md">
                        {item.estimatedImpact}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-3">
              <h4 className="text-xs font-black text-sky-400 flex items-center gap-1.5">
                <Package className="w-4 h-4" />
                تحسين مستويات المخزون ورأس المال
              </h4>
              <div className="space-y-2.5">
                {(result.inventoryOptimization || []).map((item, idx) => (
                  <div
                    key={idx}
                    className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-xs text-white">{item.itemOrCategory}</strong>
                      <span className="text-[10px] font-bold text-sky-300 bg-sky-500/15 px-2 py-0.5 rounded-md">
                        {item.action}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">{item.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 7-Day Action Checklist */}
          {Array.isArray(result.sevenDayActionPlan) && result.sevenDayActionPlan.length > 0 && (
            <div className="bg-slate-950/80 border border-amber-500/25 rounded-xl p-4 space-y-2.5">
              <h4 className="text-xs font-black text-amber-400">خطوات تنفيذية فورية للأيام السبعة القادمة</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {result.sevenDayActionPlan.map((step, i) => (
                  <div
                    key={i}
                    className="flex items-start gap-2 text-xs text-slate-200 bg-slate-900/80 border border-slate-800 rounded-lg px-3 py-2"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{step}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
