import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  CheckRecord,
  ContractCurrencyCode,
  ContractEquipmentItem,
  Currency,
  DailySale,
  ExpenseRecord,
  Invoice,
  JournalEntry,
  OfficialCurrencyCode,
  Partner,
  Product,
  SavedContract,
  SavedQuotation,
  TechnicianPayroll,
} from '../types';
import {
  TrendingUp,
  Landmark,
  ArrowUpRight,
  ArrowDownLeft,
  PieChart as PieIcon,
  UserCheck,
  Users,
  Printer,
  Download,
  FileSpreadsheet,
  FileText,
  CheckCircle2,
  BookOpen,
  Calendar,
  FileDown,
  Eye,
  EyeOff,
  Coins,
  FileSignature,
  Award,
  Clock,
} from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, PieChart, Pie, Cell, CartesianGrid } from 'recharts';
import { exportFinancialCsv, exportFinancialXlsx, ExportScope } from '../utils/financialExport';
import { exportA4PagesToPdf } from '../utils/pdfExport';
import {
  CURRENCY_META,
  convertIlsToDisplay,
  formatMoney as formatMoneyWithSettings,
  getCurrencySymbol,
  getStoredExchangeRates,
  resolveCurrencySettings,
} from '../utils/settings';
import {
  calculateContractPricingSummary,
  computeSmartContractPricing,
  extractPanelAndSystemCounts,
  recalculateContractMilestonesAndSummary,
} from '../utils/contractCalculator';
import { getEffectiveQuotationStatus, resolveQuotationFinancials } from '../services/quotationWorkflow';
import { useAppSettings } from '../contexts/SettingsContext';
import { COMPANY_INFO } from '../mockData';
import { RawafidLogo } from './RawafidLogo';
import { AiFinancialConsultantPanel } from './AiFinancialConsultantPanel';

interface ReportsViewProps {
  invoices: Invoice[];
  expenses: ExpenseRecord[];
  dailySales: DailySale[];
  payrolls: TechnicianPayroll[];
  partners?: Partner[];
  journalEntries?: JournalEntry[];
  products?: Product[];
  checks?: CheckRecord[];
  currencies?: Currency[];
  savedContracts?: SavedContract[];
  savedQuotations?: SavedQuotation[];
  catalog?: ContractEquipmentItem[];
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  invoices,
  expenses,
  dailySales,
  payrolls,
  partners = [],
  journalEntries = [],
  products = [],
  checks = [],
  currencies = [],
  savedContracts = [],
  savedQuotations = [],
  catalog = [],
}) => {
  const { settings } = useAppSettings();
  const [reportCurrency, setReportCurrency] = useState<OfficialCurrencyCode>(settings.officialCurrency);
  const [exportScope, setExportScope] = useState<ExportScope>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [showOfficialPreview, setShowOfficialPreview] = useState(false);
  const officialReportRef = useRef<HTMLDivElement | null>(null);
  const effectiveLogoUrl = settings.logoDataUrl || '';

  useEffect(() => {
    setReportCurrency(settings.officialCurrency);
  }, [settings.officialCurrency]);

  const reportCurrencySettings = useMemo(
    () => resolveCurrencySettings(settings, reportCurrency, currencies),
    [settings, reportCurrency, currencies]
  );

  const exchangeRates = useMemo(
    () => getStoredExchangeRates(settings, currencies),
    [settings, currencies]
  );

  const currencySymbol = getCurrencySymbol(reportCurrencySettings);
  const formatMoney = (amountInIls: number) => formatMoneyWithSettings(amountInIls, reportCurrencySettings);
  const convertChartAmount = (amountInIls: number) => convertIlsToDisplay(amountInIls, reportCurrencySettings);

  const isWithinDateRange = (dateStr: string) => {
    if (!dateStr) return true;
    if (startDate && dateStr < startDate) return false;
    if (endDate && dateStr > endDate) return false;
    return true;
  };

  const filteredJournalEntries = useMemo(
    () => journalEntries.filter((j) => isWithinDateRange(j.date)),
    [journalEntries, startDate, endDate]
  );

  const filteredInvoices = useMemo(
    () => invoices.filter((i) => i.status !== 'canceled' && isWithinDateRange(i.issueDate)),
    [invoices, startDate, endDate]
  );

  const filteredDailySales = useMemo(
    () => dailySales.filter((s) => s.status !== 'canceled' && isWithinDateRange(s.date)),
    [dailySales, startDate, endDate]
  );

  const filteredExpenses = useMemo(
    () => expenses.filter((e) => isWithinDateRange(e.date)),
    [expenses, startDate, endDate]
  );

  const filteredPayrolls = useMemo(
    () => payrolls.filter((p) => isWithinDateRange(p.date)),
    [payrolls, startDate, endDate]
  );

  const filteredContracts = useMemo(
    () => savedContracts.filter((c) => isWithinDateRange(c.state.contractDate)),
    [savedContracts, startDate, endDate]
  );

  const contractAnalytics = useMemo(() => {
    const toIls = (amount: number, currency?: ContractCurrencyCode) => {
      if (currency === 'USD') return amount * (exchangeRates.ilsPerUsd || 3.65);
      if (currency === 'JOD') return amount * (exchangeRates.ilsPerJod || 5.15);
      return amount;
    };

    let activeCount = 0;
    let completedCount = 0;
    let canceledCount = 0;
    let totalSalesIls = 0;
    let totalProfitsIls = 0;

    const topProductMap = new Map<
      string,
      { key: string; name: string; unit: string; totalQty: number; totalSalesIls: number; dealsCount: number }
    >();

    const recordProductSale = (key: string, name: string, unit: string, qty: number, lineSalesIls: number) => {
      if (!name || qty <= 0) return;
      const existing = topProductMap.get(key);
      if (existing) {
        existing.totalQty += qty;
        existing.totalSalesIls += lineSalesIls;
        existing.dealsCount += 1;
      } else {
        topProductMap.set(key, {
          key,
          name,
          unit: unit || 'قطعة',
          totalQty: qty,
          totalSalesIls: lineSalesIls,
          dealsCount: 1,
        });
      }
    };

    filteredContracts.forEach((sc) => {
      const st = sc.state;
      const status = st.contractStatus || 'active';
      if (status === 'canceled') {
        canceledCount += 1;
        return;
      }
      if (status === 'completed') completedCount += 1;
      else activeCount += 1;

      const counts = extractPanelAndSystemCounts(st.selectedItems || [], catalog);
      const hasSmartInputs =
        Boolean(st.selectedWarehouseProducts?.length) ||
        st.steelMountingCost !== undefined ||
        st.breakersAccessoriesCost !== undefined ||
        st.additionalCosts !== undefined ||
        st.pricingPaymentMethod !== undefined ||
        st.defaultProfitOverride !== undefined;

      let contractSalesLocal = Number(st.contractTotal) || 0;
      let contractProfitLocal = 0;

      if (st.smartPricingSnapshot) {
        contractSalesLocal = st.smartPricingSnapshot.finalPrice;
        contractProfitLocal = st.smartPricingSnapshot.netProfit;
      } else if (hasSmartInputs) {
        const smart = computeSmartContractPricing({
          panelCount: st.panelCountOverride !== undefined ? st.panelCountOverride : counts.panelCount,
          selectedWarehouseProducts: st.selectedWarehouseProducts || [],
          steelMountingCost: st.steelMountingCost,
          breakersAccessoriesCost: st.breakersAccessoriesCost ?? 0,
          additionalCosts: st.additionalCosts ?? 0,
          paymentMethod: st.pricingPaymentMethod || 'cash',
          priceMode: st.priceMode || 'auto',
          manualFinalPrice: st.contractTotal,
          defaultProfitOverride: st.defaultProfitOverride,
          currency: st.currency,
          ilsPerUsd: exchangeRates.ilsPerUsd,
          ilsPerJod: exchangeRates.ilsPerJod,
        });
        contractSalesLocal = smart.finalPrice;
        contractProfitLocal = smart.netProfit;
      } else {
        const legacy = calculateContractPricingSummary({
          selectedItems: st.selectedItems || [],
          catalog,
          appendix2Items: st.appendix2Items || [],
          includeAppendix2Cost: st.includeAppendix2 !== false,
          laborCost: st.contractType === 'turnkey' ? st.laborCost ?? 0 : 0,
          targetMarginPercent: st.targetMarginPercent ?? 18,
          taxMode: st.taxMode,
          clientCashPercent: st.clientCashPercent ?? 50,
          installmentsCount: st.installmentsCount,
          currentContractTotal: st.contractTotal,
        });
        contractSalesLocal = st.contractTotal || legacy.suggestedContractTotal;
        contractProfitLocal = legacy.expectedMarginAmount;
      }

      totalSalesIls += toIls(contractSalesLocal, st.currency);
      totalProfitsIls += toIls(contractProfitLocal, st.currency);

      if (st.selectedWarehouseProducts && st.selectedWarehouseProducts.length > 0) {
        st.selectedWarehouseProducts.forEach((line) => {
          const lineLocal = (Number(line.qty) || 0) * (Number(line.unitSellingPrice) || 0);
          recordProductSale(
            `prod:${line.productId || line.name.trim().toLowerCase()}`,
            line.name,
            line.unit || 'قطعة',
            Number(line.qty) || 0,
            toIls(lineLocal, st.currency)
          );
        });
      } else {
        (st.selectedItems || []).forEach((it) => {
          const eq = catalog.find((c) => c.id === it.eqId);
          if (!eq) return;
          const linked = eq.linkedProductId
            ? products.find((p) => p.id === eq.linkedProductId)
            : products.find((p) => p.name.trim().toLowerCase() === eq.name.trim().toLowerCase());
          const sup = eq.suppliers.find((s) => s.supplierId === it.supplierId) || eq.suppliers[0];
          const unitSellingIls = linked?.sellingPrice || toIls(sup?.cost || 0, st.currency);
          recordProductSale(
            `prod:${linked?.id || eq.id}`,
            linked?.name || eq.name,
            linked?.unit || 'قطعة',
            Number(it.qty) || 0,
            (Number(it.qty) || 0) * unitSellingIls
          );
        });
      }
    });

    filteredInvoices
      .filter((inv) => inv.status !== 'canceled')
      .forEach((inv) => {
        (inv.items || []).forEach((item) => {
          const matchedProd = products.find(
            (p) => p.name.trim().toLowerCase() === item.description.trim().toLowerCase()
          );
          const itemQty = Number(item.qty) || 0;
          const itemTotal = Number(item.total) || itemQty * (Number(item.price) || 0);
          recordProductSale(
            `prod:${matchedProd?.id || item.description.trim().toLowerCase()}`,
            matchedProd?.name || item.description,
            matchedProd?.unit || 'قطعة',
            itemQty,
            itemTotal
          );
        });
      });

    const topSellingProducts = Array.from(topProductMap.values())
      .sort((a, b) => b.totalSalesIls - a.totalSalesIls || b.totalQty - a.totalQty)
      .slice(0, 10);

    return {
      totalContracts: filteredContracts.length,
      activeCount,
      completedCount,
      canceledCount,
      totalSalesIls: Math.round(totalSalesIls),
      totalProfitsIls: Math.round(totalProfitsIls),
      topSellingProducts,
    };
  }, [filteredContracts, filteredInvoices, catalog, products, exchangeRates]);

  const saleInvoiceNumbers = useMemo(
    () => new Set(filteredDailySales.map((s) => s.invoiceNumber.trim().toLowerCase()).filter(Boolean)),
    [filteredDailySales]
  );
  const nonDupFilteredInvoices = useMemo(
    () =>
      filteredInvoices.filter(
        (inv) => !saleInvoiceNumbers.has(inv.invoiceNumber.trim().toLowerCase())
      ),
    [filteredInvoices, saleInvoiceNumbers]
  );

  const totalRevenue =
    filteredDailySales.reduce((sum, s) => sum + s.amount, 0) +
    nonDupFilteredInvoices.reduce((sum, i) => sum + i.totalAmount, 0);
  const totalExpenses = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);
  const totalPayrolls = filteredPayrolls.filter(p => p.status === 'paid').reduce((sum, p) => sum + p.amount, 0);
  const netProfit = totalRevenue - (totalExpenses + totalPayrolls);
  const totalJournalVolume = filteredJournalEntries.reduce((sum, j) => sum + j.amount, 0);

  const financialClarity = useMemo(() => {
    const toIls = (amount: number, currency?: ContractCurrencyCode) => {
      if (currency === 'USD') return amount * (exchangeRates.ilsPerUsd || 3.65);
      if (currency === 'JOD') return amount * (exchangeRates.ilsPerJod || 5.15);
      return amount;
    };

    const collectedFromSales = filteredDailySales
      .filter((s) => s.status !== 'unpaid')
      .reduce((sum, s) => sum + s.amount, 0);
    const collectedFromInvoices = nonDupFilteredInvoices
      .filter((i) => i.status === 'paid')
      .reduce((sum, i) => sum + i.totalAmount, 0);
    const collectedFromInvoicedOps = collectedFromSales + collectedFromInvoices;

    let contractPaidIls = 0;
    let contractOverdueIls = 0;
    let contractOverdueCount = 0;
    let contractRemainingIls = 0;
    filteredContracts.forEach((sc) => {
      const st = sc.state.contractStatus || 'active';
      if (st === 'canceled' || st === 'draft') return;
      const summary = recalculateContractMilestonesAndSummary(sc.state);
      contractPaidIls += toIls(summary.paidAmount, sc.state.currency);
      contractRemainingIls += toIls(summary.remainingBalance, sc.state.currency);
      contractOverdueIls += toIls(summary.overdueAmount, sc.state.currency);
      contractOverdueCount += summary.overdueCount;
    });

    const openPipelineQuotations = savedQuotations.filter((q) => {
      if (!isWithinDateRange(q.date)) return false;
      const eff = getEffectiveQuotationStatus(q);
      return eff === 'pending' || eff === 'sent' || eff === 'negotiation' || eff === 'accepted';
    });
    const vatRatePct = settings.vatRate ?? 16;
    const pipelineQuotationsIls = openPipelineQuotations.reduce(
      (sum, q) => sum + resolveQuotationFinancials(q, vatRatePct).finalTotal,
      0
    );

    const unpaidReceivablesIls =
      filteredDailySales
        .filter((s) => s.status === 'unpaid')
        .reduce((sum, s) => sum + s.amount, 0) +
      nonDupFilteredInvoices
        .filter((i) => i.status !== 'paid')
        .reduce((sum, i) => sum + i.totalAmount, 0);

    return {
      actualCashCollectedIls: collectedFromInvoicedOps + contractPaidIls,
      contractRemainingIls,
      contractOverdueIls,
      contractOverdueCount,
      unpaidReceivablesIls,
      pipelineCount: openPipelineQuotations.length,
      pipelineQuotationsIls,
    };
  }, [
    filteredDailySales,
    nonDupFilteredInvoices,
    filteredContracts,
    savedQuotations,
    exchangeRates,
    startDate,
    endDate,
  ]);

  // Live Monthly Sales Chart Data (last 6 months from dailySales + non-duplicate invoices)
  const monthlySalesData = useMemo(() => {
    const arabicMonths = [
      'يناير',
      'فبراير',
      'مارس',
      'أبريل',
      'مايو',
      'يونيو',
      'يوليو',
      'أغسطس',
      'سبتمبر',
      'أكتوبر',
      'نوفمبر',
      'ديسمبر',
    ];
    const now = new Date();
    const buckets: Array<{ key: string; month: string; sales: number }> = [];
    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      buckets.push({
        key,
        month: arabicMonths[d.getMonth()],
        sales: 0,
      });
    }
    const bucketMap = new Map(buckets.map((b) => [b.key, b]));
    filteredDailySales.forEach((s) => {
      const key = (s.date || '').slice(0, 7);
      const target = bucketMap.get(key);
      if (target) target.sales += s.amount || 0;
    });
    nonDupFilteredInvoices.forEach((inv) => {
      const key = (inv.issueDate || '').slice(0, 7);
      const target = bucketMap.get(key);
      if (target) target.sales += inv.totalAmount || 0;
    });
    return buckets.map(({ month, sales }) => ({ month, sales: Math.round(sales) }));
  }, [filteredDailySales, nonDupFilteredInvoices]);

  const hasMonthlySalesData = useMemo(
    () => monthlySalesData.some((m) => m.sales > 0),
    [monthlySalesData]
  );

  // Live Expense Distribution Chart Data by category (zero fake fallback data)
  const expenseCategories: Record<string, number> = {};
  filteredExpenses.forEach(e => {
    expenseCategories[e.category] = (expenseCategories[e.category] || 0) + e.amount;
  });

  const pieData = Object.keys(expenseCategories).map((cat) => ({
    name:
      cat === 'transport'
        ? 'نقل وشحن'
        : cat === 'fuel'
        ? 'وقود وسيارات'
        : cat === 'office'
        ? 'مكتبية وإدارية'
        : cat === 'tools'
        ? 'أدوات ومعدات'
        : cat === 'salaries'
        ? 'رواتب'
        : cat === 'maintenance'
        ? 'صيانة'
        : 'أخرى',
    value: expenseCategories[cat],
  }));

  const COLORS = ['#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899'];

  const handlePrintReport = () => {
    window.print();
  };

  const handleExportPdf = async () => {
    if (isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const dateStamp = new Date().toISOString().split('T')[0];
      const scopeSuffix =
        exportScope === 'journal'
          ? 'journal-entries'
          : exportScope === 'summary'
          ? 'financial-summary'
          : 'full-financial-report';
      const filename = await exportA4PagesToPdf(
        officialReportRef.current,
        `rawafid-${scopeSuffix}-${dateStamp}.pdf`,
        { pageSelector: '.official-a4-page' }
      );
      setExportFeedback(`تم تصدير التقرير المالي بصيغة PDF على الورق الرسمي (${filename}) بنجاح.`);
      setTimeout(() => {
        setExportFeedback((prev) => (prev && prev.includes(filename) ? null : prev));
      }, 5000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر إنشاء ملف PDF للتقرير المالي.';
      setExportFeedback(msg);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const hasDateFilter = Boolean(startDate || endDate);
  const periodLabel =
    startDate && endDate
      ? `من ${startDate} إلى ${endDate}`
      : startDate
      ? `من تاريخ ${startDate}`
      : endDate
      ? `حتى تاريخ ${endDate}`
      : 'كامل الفترات المسجلة';

  const handleExport = (format: 'csv' | 'xlsx') => {
    const payload = {
      journalEntries: filteredJournalEntries,
      invoices: filteredInvoices,
      expenses: filteredExpenses,
      dailySales: filteredDailySales,
      payrolls: filteredPayrolls,
      partners,
      periodLabel,
    };

    const filename =
      format === 'csv'
        ? exportFinancialCsv(payload, exportScope, reportCurrencySettings)
        : exportFinancialXlsx(payload, exportScope, reportCurrencySettings);

    setExportFeedback(`تم تصدير وأرشفة الملف المالي (${filename}) بنجاح.`);
    setTimeout(() => {
      setExportFeedback((prev) => (prev && prev.includes(filename) ? null : prev));
    }, 5000);
  };

  const totalPendingPayrolls = filteredPayrolls
    .filter((p) => p.status !== 'paid')
    .reduce((sum, p) => sum + p.amount, 0);
  const totalInvoiced = filteredInvoices.reduce((sum, i) => sum + i.totalAmount, 0);
  const totalPaidInvoices = filteredInvoices
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + i.totalAmount, 0);

  const expenseBreakdownList = Object.entries(expenseCategories).map(([cat, amount]) => ({
    label:
      cat === 'transport'
        ? 'نقل وشحن'
        : cat === 'fuel'
        ? 'وقود وسيارات'
        : cat === 'office'
        ? 'مكتبية وإدارية'
        : cat === 'tools'
        ? 'أدوات ومعدات'
        : cat === 'salaries'
        ? 'رواتب'
        : cat === 'maintenance'
        ? 'صيانة'
        : 'أخرى',
    amount,
  }));

  const journalChunks = useMemo(() => {
    const chunkSize = 16;
    const chunks: JournalEntry[][] = [];
    for (let i = 0; i < filteredJournalEntries.length; i += chunkSize) {
      chunks.push(filteredJournalEntries.slice(i, i + chunkSize));
    }
    return chunks;
  }, [filteredJournalEntries]);

  const showSummaryInA4 = exportScope === 'all' || exportScope === 'summary';
  const showJournalInA4 = exportScope === 'all' || exportScope === 'journal';
  const showOperationsInA4 =
    exportScope === 'all' && (filteredDailySales.length > 0 || filteredExpenses.length > 0);
  const effectiveJournalChunks = showJournalInA4
    ? journalChunks.length > 0
      ? journalChunks
      : [[]]
    : [];
  const totalA4Pages =
    (showSummaryInA4 ? 1 : 0) + effectiveJournalChunks.length + (showOperationsInA4 ? 1 : 0);

  const m0 = settings.managers[0] || COMPANY_INFO.managers[0];
  const m1 = settings.managers[1] || COMPANY_INFO.managers[1];
  const issueDateIso = new Date().toISOString().split('T')[0];

  const renderOfficialHeader = (docSubtitle: string) => (
    <div className="flex justify-between items-center border-b-[2.5px] border-[#06294e] pb-2.5 mb-3 gap-2.5">
      <div className="text-right flex-1">
        <h2 className="text-[1.12rem] font-black text-[#06294e] leading-tight">{settings.companyNameAr}</h2>
        <div className="text-[0.74rem] font-bold text-[#f37021]">{settings.taglineAr}</div>
        <div className="text-[0.68rem] text-[#475569] mt-0.5">
          {settings.locationAr} | إدارة: {m0.name} ({m0.phone}) {m1 ? `• ${m1.name} (${m1.phone})` : ''}
        </div>
      </div>

      <div className="shrink-0 text-center flex flex-col items-center justify-center">
        <RawafidLogo variant="full" width={114} height={76} customSrc={effectiveLogoUrl || undefined} />
        <div className="text-[0.64rem] font-extrabold text-[#f37021] mt-0.5">{docSubtitle}</div>
      </div>

      <div className="text-left flex-1" dir="ltr">
        <h2 className="text-[0.88rem] font-black text-[#06294e] tracking-wide">{settings.companyNameEn}</h2>
        <div className="text-[0.7rem] font-bold text-[#f37021]">{settings.taglineEn}</div>
        <div className="text-[0.68rem] text-[#475569] mt-0.5">
          {settings.locationEn} | {settings.agentsEn}
        </div>
      </div>
    </div>
  );

  const renderOfficialWatermark = () => (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-0">
      <div className="opacity-[0.06] -rotate-12">
        <RawafidLogo variant="full" width={400} height={260} customSrc={effectiveLogoUrl || undefined} />
      </div>
    </div>
  );

  const renderOfficialFooter = (pageNum: number) => (
    <div className="relative z-10 border-t-[1.5px] border-[#06294e] pt-1.5 mt-2.5 flex justify-between items-center text-[0.7rem] text-[#475569] font-bold">
      <div>
        {settings.companyNameAr} — {settings.locationAr} | {m0.phone}
        {m1 ? ` / ${m1.phone}` : ''}
      </div>
      <div>وثيقة مالية رسمية صادرة من نظام المحاسبة ERP</div>
      <div className="bg-[#06294e] text-white px-2.5 py-0.5 rounded-md font-extrabold text-[0.73rem] tabular-nums">
        صفحة {pageNum}/{Math.max(1, totalA4Pages)}
      </div>
    </div>
  );

  let currentPageCursor = 0;

  return (
    <div className="space-y-6">
      <div className="space-y-6 no-print">
      {/* Header & Export Toolbar */}
      <div className="bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg space-y-4">
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <Landmark className="w-6 h-6 text-amber-400" />
              التقارير المالية ونظام توزيع الأرباح والخسائر (P&L & Partner Distribution)
            </h2>
            <p className="text-xs text-slate-400 mt-1">تقرير مالي متكامل مع توزيع صافي الأرباح على الشركاء وقيود اليومية وتصدير PDF على الورق الرسمي A4.</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            <button
              type="button"
              disabled={isExportingPdf}
              onClick={handleExportPdf}
              className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition flex items-center gap-2 shadow-lg shadow-amber-500/20 disabled:opacity-60"
            >
              <FileDown className="w-4 h-4" />
              {isExportingPdf ? 'جاري التجهيز...' : 'تصدير PDF (A4 رسمي)'}
            </button>
            <button
              type="button"
              onClick={handlePrintReport}
              className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 text-xs font-bold transition flex items-center gap-2"
            >
              <Printer className="w-4 h-4" />
              طباعة رسمية A4
            </button>
            <button
              type="button"
              onClick={() => setShowOfficialPreview((v) => !v)}
              className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition flex items-center gap-1.5"
            >
              {showOfficialPreview ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              {showOfficialPreview ? 'إخفاء معاينة A4' : 'معاينة الورق الرسمي'}
            </button>
            <button
              type="button"
              onClick={() => handleExport('xlsx')}
              title="تصدير وأرشفة البيانات المالية في ملف Excel متعدد الأوراق (.xlsx)"
              className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-lg shadow-emerald-600/20"
            >
              <FileSpreadsheet className="w-4 h-4" />
              أرشفة Excel (.xlsx)
            </button>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              title="تصدير البيانات المالية بصيغة CSV متوافقة مع برامج الجداول"
              className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              تصدير CSV
            </button>
          </div>
        </div>

        {/* Export Scope, Currency Converter & Date Filter Controls */}
        <div className="pt-4 border-t border-slate-800 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 no-print">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-400 font-semibold flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-amber-400" />
              نطاق التصدير:
            </span>
            <select
              value={exportScope}
              onChange={(e) => setExportScope(e.target.value as ExportScope)}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-amber-500"
            >
              <option value="all">كامل البيانات المالية (الملخص + قيود اليومية + الفواتير والمبيعات والمصاريف)</option>
              <option value="journal">قيود اليومية المحاسبية فقط ({filteredJournalEntries.length} قيد)</option>
              <option value="summary">التقرير الملخص وتوزيع أرباح الشركاء</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-400 font-semibold flex items-center gap-1.5">
              <Coins className="w-4 h-4 text-amber-400" />
              عملة العرض والطباعة:
            </span>
            <div className="flex items-center gap-1 bg-slate-950 border border-slate-700 rounded-xl p-1">
              {(['ILS', 'JOD', 'USD'] as OfficialCurrencyCode[]).map((code) => {
                const active = reportCurrency === code;
                const meta = CURRENCY_META[code];
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setReportCurrency(code)}
                    className={`px-2.5 py-1 rounded-lg font-bold transition whitespace-nowrap tabular-nums ${
                      active
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    {code} ({meta.symbol})
                  </button>
                );
              })}
            </div>
            <span className="text-[11px] text-slate-400 font-mono tabular-nums">
              1 USD = {exchangeRates.ilsPerUsd} ₪ · 1 JOD = {exchangeRates.ilsPerJod} ₪
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-400 font-semibold flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-amber-400" />
              الفترة:
            </span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              aria-label="من تاريخ"
              className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-amber-500"
            />
            <span className="text-slate-500">إلى</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              aria-label="إلى تاريخ"
              className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white text-xs focus:outline-none focus:border-amber-500"
            />
            {hasDateFilter && (
              <button
                onClick={() => {
                  setStartDate('');
                  setEndDate('');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] font-medium transition"
              >
                عرض الكل
              </button>
            )}
          </div>
        </div>

        {/* Export Feedback Banner */}
        {exportFeedback && (
          <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-semibold no-print">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{exportFeedback}</span>
          </div>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-lg space-y-1">
          <p className="text-xs text-slate-400">إجمالي الإيرادات (المبيعات)</p>
          <h3 className="text-2xl font-black text-emerald-400 font-mono">{formatMoney(totalRevenue)}</h3>
          <span className="text-[11px] text-emerald-500 flex items-center gap-1">
            <ArrowUpRight className="w-3.5 h-3.5" /> تدفقات داخلة معتمدة
          </span>
        </div>

        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-lg space-y-1">
          <p className="text-xs text-slate-400">إجمالي المصاريف التشغيلية</p>
          <h3 className="text-2xl font-black text-red-400 font-mono">{formatMoney(totalExpenses)}</h3>
          <span className="text-[11px] text-red-400 flex items-center gap-1">
            <ArrowDownLeft className="w-3.5 h-3.5" /> مصاريف يومية ونقل
          </span>
        </div>

        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-lg space-y-1">
          <p className="text-xs text-slate-400">إجمالي أجور الفنيين والمقاولين</p>
          <h3 className="text-2xl font-black text-purple-400 font-mono">{formatMoney(totalPayrolls)}</h3>
          <span className="text-[11px] text-purple-400 flex items-center gap-1">
            <UserCheck className="w-3.5 h-3.5" /> أجور مشاريع مسددة
          </span>
        </div>

        <div className="bg-slate-900/90 rounded-2xl p-5 border border-amber-500/35 shadow-lg space-y-1">
          <p className="text-xs text-slate-400">صافي الربح التشغيلي الإجمالي (Net Profit)</p>
          <h3 className="text-2xl font-black text-amber-400 font-mono">{formatMoney(netProfit)}</h3>
          <span className="text-[11px] text-amber-400 flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5" /> قابل للتوزيع على الشركاء
          </span>
        </div>
      </div>

      {/* Financial Clarity Strip: Cash Collected vs Receivables/Overdue vs Open Quotations Pipeline */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-slate-900/90 rounded-2xl p-4 border border-emerald-500/25 shadow-lg space-y-1">
          <span className="text-xs text-slate-400 block">النقد المحصّل فعلياً (فواتير + دفعات العقود)</span>
          <div className="text-xl font-black text-emerald-400 font-mono tabular-nums">
            {formatMoney(financialClarity.actualCashCollectedIls)}
          </div>
          <span className="text-[11px] text-slate-400 block">
            منفصل تماماً عن عروض الأسعار غير المعتمدة لمنع ازدواجية الاحتساب
          </span>
        </div>
        <div className="bg-slate-900/90 rounded-2xl p-4 border border-rose-500/25 shadow-lg space-y-1">
          <span className="text-xs text-slate-400 block">ذمم مستحقة ودفعات عقود متأخرة</span>
          <div className="text-xl font-black text-rose-300 font-mono tabular-nums">
            {formatMoney(financialClarity.unpaidReceivablesIls + financialClarity.contractRemainingIls)}
          </div>
          <span className="text-[11px] text-rose-300/90 block tabular-nums">
            {financialClarity.contractOverdueCount > 0
              ? `منها ${financialClarity.contractOverdueCount} دفعات متأخرة (${formatMoney(financialClarity.contractOverdueIls)})`
              : 'متابعة التحصيل الفوري'}
          </span>
        </div>
        <div className="bg-slate-900/90 rounded-2xl p-4 border border-sky-500/25 shadow-lg space-y-1">
          <span className="text-xs text-slate-400 block">عروض الأسعار المفتوحة (Pipeline — لا تُحتسب إيراداً)</span>
          <div className="text-xl font-black text-sky-400 font-mono tabular-nums">
            {formatMoney(financialClarity.pipelineQuotationsIls)}
          </div>
          <span className="text-[11px] text-slate-400 block tabular-nums">
            {financialClarity.pipelineCount} عروض أسعار قيد المتابعة أو الموافقة
          </span>
        </div>
      </div>

      {/* AI Financial Consultant Panel */}
      <AiFinancialConsultantPanel
        journalEntries={filteredJournalEntries}
        invoices={filteredInvoices}
        expenses={filteredExpenses}
        dailySales={filteredDailySales}
        payrolls={filteredPayrolls}
        products={products}
        checks={checks}
        currencies={currencies}
      />

      {/* Partners Profit Distribution Section */}
      <div className="bg-slate-900/90 rounded-2xl p-6 border border-slate-800 shadow-lg space-y-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-amber-400" />
              لوحة توزيع أرباح الشركاء المستقلة (Partner P&L Distribution Dashboard)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">توزيع صافي أرباح الشركة ({formatMoney(netProfit)}) على الشركاء حسب النسبة ورأس المال المستثمر.</p>
          </div>
          <span className="text-xs px-3 py-1.5 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 font-bold font-mono">
            إجمالي الحصص: {partners.reduce((sum, p) => sum + p.sharePercentage, 0)}%
          </span>
        </div>

        {/* Individual Partner Profit Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {partners.map(partner => {
            const partnerProfit = Math.round((netProfit * partner.sharePercentage) / 100);
            const totalPartnerEquity = partner.investedCapital + partnerProfit;
            const roi = partner.investedCapital > 0 ? ((partnerProfit / partner.investedCapital) * 100).toFixed(1) : '0';

            return (
              <div key={partner.id} className="bg-slate-950/80 rounded-xl p-5 border border-slate-800 space-y-3 relative overflow-hidden group hover:border-amber-500/50 transition">
                <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/5 rounded-bl-full pointer-events-none group-hover:bg-amber-500/10 transition"></div>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs px-2.5 py-1 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 font-bold">
                      حصة {partner.sharePercentage}%
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-semibold">
                      {partner.role || 'شريك وإدارة'}
                    </span>
                  </div>
                  <span className="text-[11px] text-emerald-400 font-mono font-bold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                    عائد ROI: +{roi}%
                  </span>
                </div>
                <div>
                  <h4 className="font-bold text-white text-base">{partner.name}</h4>
                  <p className="text-[11px] text-slate-400">{partner.notes || partner.role || 'شريك وإدارة'}</p>
                </div>
                <div className="space-y-1.5 pt-2 border-t border-slate-800/80 text-xs font-mono">
                  <div className="flex justify-between text-slate-300">
                    <span>رأس المال المستثمر:</span>
                    <span>{formatMoney(partner.investedCapital)}</span>
                  </div>
                  <div className="flex justify-between text-emerald-400 font-bold">
                    <span>صافي حصة الربح:</span>
                    <span>+{formatMoney(partnerProfit)}</span>
                  </div>
                  <div className="flex justify-between text-amber-400 font-bold pt-1 border-t border-slate-900">
                    <span>إجمالي حقوق الملكية:</span>
                    <span>{formatMoney(totalPartnerEquity)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Detailed P&L Distribution Table */}
        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-950 text-slate-400 uppercase border-b border-slate-800">
              <tr>
                <th className="p-3">اسم الشريك</th>
                <th className="p-3">المسمى / الصفة</th>
                <th className="p-3">رقم التواصل</th>
                <th className="p-3">نسبة الحصة</th>
                <th className="p-3">رأس المال المستثمر</th>
                <th className="p-3 text-emerald-400">حصة الأرباح الصافية</th>
                <th className="p-3 text-amber-400">إجمالي الحساب (رأس المال + الأرباح)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-200">
              {partners.map(partner => {
                const partnerProfit = Math.round((netProfit * partner.sharePercentage) / 100);
                const totalPartnerEquity = partner.investedCapital + partnerProfit;
                return (
                  <tr key={partner.id} className="hover:bg-slate-800/40 transition">
                    <td className="p-3 font-bold text-white">{partner.name}</td>
                    <td className="p-3 text-slate-300">{partner.role || 'شريك وإدارة'}</td>
                    <td className="p-3 font-mono text-slate-400">{partner.phone}</td>
                    <td className="p-3 font-mono font-bold text-amber-400">{partner.sharePercentage}%</td>
                    <td className="p-3 font-mono">{formatMoney(partner.investedCapital)}</td>
                    <td className="p-3 font-mono font-bold text-emerald-400">+{formatMoney(partnerProfit)}</td>
                    <td className="p-3 font-mono font-bold text-amber-400">{formatMoney(totalPartnerEquity)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Contracts & Top-Selling Products Analytics */}
      <div className="bg-slate-900/90 rounded-2xl p-6 border border-slate-800 shadow-lg space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <FileSignature className="w-5 h-5 text-amber-400" />
              تقارير العقود وأفضل الأصناف مبيعاً (Contracts &amp; Top Products)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              إحصائيات حية مرتبطة بالعقود المحفوظة والفواتير وتصنيف حالة العقود والأكثر مبيعاً.
            </p>
          </div>
          <span className="text-xs px-3 py-1.5 rounded-xl bg-slate-950 text-slate-300 border border-slate-800 font-bold font-mono tabular-nums">
            إجمالي العقود: {contractAnalytics.totalContracts}
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-1">
            <span className="text-[11px] text-slate-400">إجمالي العقود</span>
            <div className="text-xl font-black text-white font-mono tabular-nums">
              {contractAnalytics.totalContracts}
            </div>
            <span className="text-[10px] text-slate-500">
              {contractAnalytics.canceledCount > 0 ? `منها ${contractAnalytics.canceledCount} ملغى` : 'جميع العقود المسجلة'}
            </span>
          </div>
          <div className="bg-slate-950/80 border border-sky-500/25 rounded-xl p-4 space-y-1">
            <span className="text-[11px] text-slate-400 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-sky-400" />
              قيد التنفيذ
            </span>
            <div className="text-xl font-black text-sky-400 font-mono tabular-nums">
              {contractAnalytics.activeCount}
            </div>
            <span className="text-[10px] text-sky-400/80">عقود فعالة جارية</span>
          </div>
          <div className="bg-slate-950/80 border border-emerald-500/25 rounded-xl p-4 space-y-1">
            <span className="text-[11px] text-slate-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              عقود مكتملة
            </span>
            <div className="text-xl font-black text-emerald-400 font-mono tabular-nums">
              {contractAnalytics.completedCount}
            </div>
            <span className="text-[10px] text-emerald-400/80">تم التسليم والإغلاق</span>
          </div>
          <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 space-y-1">
            <span className="text-[11px] text-slate-400">إجمالي مبيعات العقود</span>
            <div className="text-lg font-black text-amber-400 font-mono tabular-nums">
              {formatMoney(contractAnalytics.totalSalesIls)}
            </div>
            <span className="text-[10px] text-slate-500">قيمة العقود النشطة والمكتملة</span>
          </div>
          <div className="bg-slate-950/80 border border-emerald-500/35 rounded-xl p-4 space-y-1">
            <span className="text-[11px] text-slate-400">إجمالي أرباح العقود</span>
            <div className="text-lg font-black text-emerald-400 font-mono tabular-nums">
              {formatMoney(contractAnalytics.totalProfitsIls)}
            </div>
            <span className="text-[10px] text-emerald-400/80">صافي ربح العقود</span>
          </div>
        </div>

        {/* Top-Selling Products Table */}
        <div className="space-y-2.5">
          <h4 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
            <Award className="w-4 h-4" />
            أفضل الأصناف مبيعاً (من العقود والفواتير المعتمدة)
          </h4>
          {contractAnalytics.topSellingProducts.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400 bg-slate-950/60 rounded-xl border border-slate-800">
              لا توجد أصناف مباعة مسجلة في العقود أو الفواتير ضمن الفترة المحددة.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-right text-xs">
                <thead className="bg-slate-950 text-slate-400 uppercase border-b border-slate-800">
                  <tr>
                    <th className="p-3 w-12 text-center">#</th>
                    <th className="p-3">اسم الصنف</th>
                    <th className="p-3 text-center">الكمية المباعة</th>
                    <th className="p-3 text-center">عدد العقود / الفواتير</th>
                    <th className="p-3 text-emerald-400 text-left">إجمالي المبيعات ({currencySymbol})</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 text-slate-200">
                  {contractAnalytics.topSellingProducts.map((item, idx) => (
                    <tr key={item.key} className="hover:bg-slate-800/40 transition">
                      <td className="p-3 text-center font-mono font-bold text-amber-400 tabular-nums">
                        {idx + 1}
                      </td>
                      <td className="p-3 font-bold text-white">{item.name}</td>
                      <td className="p-3 text-center font-mono tabular-nums">
                        {item.totalQty} <span className="text-slate-400 text-[11px]">{item.unit}</span>
                      </td>
                      <td className="p-3 text-center font-mono text-sky-300 tabular-nums">
                        {item.dealsCount}
                      </td>
                      <td className="p-3 font-mono font-bold text-emerald-400 text-left tabular-nums">
                        {formatMoney(item.totalSalesIls)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Interactive Recharts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Monthly Sales Bar Chart */}
        <div className="bg-slate-900/90 rounded-2xl p-6 border border-slate-800 shadow-lg space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-amber-400" /> حجم المبيعات الشهرية (آخر 6 أشهر)
          </h3>
          {hasMonthlySalesData ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySalesData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} />
                  <YAxis
                    stroke="#94a3b8"
                    fontSize={12}
                    tickFormatter={(value: number) => convertChartAmount(Number(value) || 0).toLocaleString()}
                  />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '0.75rem', color: '#fff' }}
                    formatter={(value: any) => [formatMoney(Number(value) || 0), 'المبيعات']}
                  />
                  <Bar dataKey="sales" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-72 flex items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/50 text-xs text-slate-400 text-center px-6">
              لا توجد مبيعات مسجلة في آخر 6 أشهر حتى الآن. سيظهر الرسم البياني تلقائياً بمجرد تسجيل أول فاتورة أو عملية بيع.
            </div>
          )}
        </div>

        {/* Expense Distribution Pie Chart */}
        <div className="bg-slate-900/90 rounded-2xl p-6 border border-slate-800 shadow-lg space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <PieIcon className="w-5 h-5 text-amber-400" /> توزيع المصاريف التشغيلية (Expense Distribution)
          </h3>
          {pieData.length > 0 ? (
            <div className="h-72 w-full flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    outerRadius={90}
                    dataKey="value"
                    label={({ name, percent }: { name?: string; percent?: number }) => `${name || ''} (${((percent || 0) * 100).toFixed(0)}%)`}
                    labelLine={false}
                  >
                    {pieData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '0.75rem', color: '#fff' }}
                    formatter={(value: any) => [formatMoney(Number(value) || 0), 'المبلغ']}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-72 flex items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/50 text-xs text-slate-400 text-center px-6">
              لا توجد مصاريف تشغيلية مسجلة ضمن الفترة المحددة.
            </div>
          )}
        </div>

      </div>

      {/* Journal Entries Summary Section */}
      <div className="bg-slate-900/90 rounded-2xl p-6 border border-slate-800 shadow-lg space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-amber-400" />
              سجل قيود اليومية المشمول بالتصدير (Journal Entries Ledger)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              إجمالي {filteredJournalEntries.length} قيد محاسبي بقيمة إجمالية {formatMoney(totalJournalVolume)} جاهزة للتصدير.
            </p>
          </div>
          <div className="flex items-center gap-2 no-print">
            <button
              type="button"
              onClick={() => {
                const payload = {
                  journalEntries: filteredJournalEntries,
                  invoices: filteredInvoices,
                  expenses: filteredExpenses,
                  dailySales: filteredDailySales,
                  payrolls: filteredPayrolls,
                  partners,
                  periodLabel,
                };
                const filename = exportFinancialXlsx(payload, 'journal', reportCurrencySettings);
                setExportFeedback(`تم تصدير قيود اليومية (${filename}) بنجاح.`);
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-emerald-500/30 text-[11px] font-bold transition flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              تصدير القيود Excel
            </button>
            <button
              type="button"
              onClick={() => {
                const payload = {
                  journalEntries: filteredJournalEntries,
                  invoices: filteredInvoices,
                  expenses: filteredExpenses,
                  dailySales: filteredDailySales,
                  payrolls: filteredPayrolls,
                  partners,
                  periodLabel,
                };
                const filename = exportFinancialCsv(payload, 'journal', reportCurrencySettings);
                setExportFeedback(`تم تصدير قيود اليومية (${filename}) بنجاح.`);
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-400 border border-amber-500/30 text-[11px] font-bold transition flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              تصدير القيود CSV
            </button>
          </div>
        </div>

        {filteredJournalEntries.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            لا توجد قيود يومية مطابقة لنطاق التاريخ المحدد.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-950 text-slate-400 uppercase border-b border-slate-800">
                <tr>
                  <th className="p-3">التاريخ</th>
                  <th className="p-3">البيان (الوصف)</th>
                  <th className="p-3 text-emerald-400">الحساب المدين (Debit)</th>
                  <th className="p-3 text-purple-400">الحساب الدائن (Credit)</th>
                  <th className="p-3 text-amber-400">المبلغ ({currencySymbol})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 text-slate-200">
                {filteredJournalEntries.map((je) => (
                  <tr key={je.id} className="hover:bg-slate-800/40 transition">
                    <td className="p-3 font-mono text-slate-400 whitespace-nowrap">{je.date}</td>
                    <td className="p-3 font-semibold text-white">{je.description}</td>
                    <td className="p-3 text-emerald-400">{je.debitAccount}</td>
                    <td className="p-3 text-purple-400">{je.creditAccount}</td>
                    <td className="p-3 font-mono font-bold text-amber-400">{formatMoney(je.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      </div>

      {/* Official Company A4 Letterhead Report (for Direct PDF Export, A4 Print, and Optional On-Screen Preview) */}
      <div
        ref={officialReportRef}
        className={`${
          showOfficialPreview
            ? 'flex flex-col items-center gap-6 overflow-x-auto pb-8 pt-2 print:block'
            : 'hidden print:block'
        } print-only-container`}
      >
        {showSummaryInA4 && (() => {
          currentPageCursor += 1;
          const pageNo = currentPageCursor;
          return (
            <div className="official-a4-page">
              {renderOfficialWatermark()}
              <div className="relative z-10 flex-1 space-y-3">
                {renderOfficialHeader('التقرير المالي الرسمي')}

                <div className="bg-[#06294e] text-white rounded-lg px-4 py-2 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-black text-sm">التقرير المالي التنفيذي وتوزيع أرباح الشركاء</div>
                    <div className="text-[0.7rem] text-amber-300 font-bold mt-0.5">
                      الفترة: {periodLabel} · العملة: {reportCurrency} ({currencySymbol})
                      {reportCurrency !== 'ILS' &&
                        ` · سعر الصرف: 1 ${reportCurrency} = ${
                          reportCurrency === 'USD' ? exchangeRates.ilsPerUsd : exchangeRates.ilsPerJod
                        } ₪`}
                    </div>
                  </div>
                  <div className="text-left font-mono text-[0.72rem] tabular-nums">
                    <div>تاريخ الإصدار: {issueDateIso}</div>
                    <div>عدد القيود: {filteredJournalEntries.length}</div>
                  </div>
                </div>

                {/* Executive Financial Summary Grid */}
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="border border-[#cbd5e1] rounded-lg p-2 bg-slate-50">
                    <div className="text-[0.68rem] text-[#475569] font-bold">إجمالي الإيرادات</div>
                    <div className="text-[0.95rem] font-black text-[#047857] font-mono tabular-nums mt-0.5">
                      {formatMoney(totalRevenue)}
                    </div>
                  </div>
                  <div className="border border-[#cbd5e1] rounded-lg p-2 bg-slate-50">
                    <div className="text-[0.68rem] text-[#475569] font-bold">المصاريف التشغيلية</div>
                    <div className="text-[0.95rem] font-black text-[#b91c1c] font-mono tabular-nums mt-0.5">
                      {formatMoney(totalExpenses)}
                    </div>
                  </div>
                  <div className="border border-[#cbd5e1] rounded-lg p-2 bg-slate-50">
                    <div className="text-[0.68rem] text-[#475569] font-bold">الأجور المسددة</div>
                    <div className="text-[0.95rem] font-black text-[#06294e] font-mono tabular-nums mt-0.5">
                      {formatMoney(totalPayrolls)}
                    </div>
                  </div>
                  <div className="border-[1.5px] border-[#f37021] rounded-lg p-2 bg-[#fff5ee]">
                    <div className="text-[0.68rem] text-[#475569] font-bold">صافي الربح التشغيلي</div>
                    <div className="text-[0.95rem] font-black text-[#f37021] font-mono tabular-nums mt-0.5">
                      {formatMoney(netProfit)}
                    </div>
                  </div>
                </div>

                {/* Detailed Financial Summary Table */}
                <div>
                  <h4 className="text-[0.82rem] font-black text-[#06294e] mb-1.5 border-r-4 border-[#f37021] pr-2">
                    أولاً: ملخص قائمة الدخل والفوترة
                  </h4>
                  <table className="w-full border-collapse text-[0.76rem] bg-white/95">
                    <thead>
                      <tr>
                        <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold text-right">
                          البند المالي
                        </th>
                        <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold text-center w-[24%]">
                          القيمة المعتمدة
                        </th>
                        <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold text-right w-[36%]">
                          بيان وتفاصيل
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="border border-[#94a3b8] p-1.5 font-bold">إجمالي المبيعات والإيرادات</td>
                        <td className="border border-[#94a3b8] p-1.5 text-center font-mono font-bold text-[#047857] tabular-nums">
                          {formatMoney(totalRevenue)}
                        </td>
                        <td className="border border-[#94a3b8] p-1.5">{filteredDailySales.length} عملية بيع يومية</td>
                      </tr>
                      <tr>
                        <td className="border border-[#94a3b8] p-1.5 font-bold">إجمالي المصاريف التشغيلية</td>
                        <td className="border border-[#94a3b8] p-1.5 text-center font-mono font-bold text-[#b91c1c] tabular-nums">
                          {formatMoney(totalExpenses)}
                        </td>
                        <td className="border border-[#94a3b8] p-1.5">{filteredExpenses.length} سند مصروف</td>
                      </tr>
                      <tr>
                        <td className="border border-[#94a3b8] p-1.5 font-bold">أجور الفنيين والمقاولين (المسددة)</td>
                        <td className="border border-[#94a3b8] p-1.5 text-center font-mono font-bold tabular-nums">
                          {formatMoney(totalPayrolls)}
                        </td>
                        <td className="border border-[#94a3b8] p-1.5">
                          أجور معلقة قيد الصرف: {formatMoney(totalPendingPayrolls)}
                        </td>
                      </tr>
                      <tr>
                        <td className="border border-[#94a3b8] p-1.5 font-bold">إجمالي الفواتير الصادرة / المحصلة</td>
                        <td className="border border-[#94a3b8] p-1.5 text-center font-mono font-bold tabular-nums">
                          {formatMoney(totalInvoiced)}
                        </td>
                        <td className="border border-[#94a3b8] p-1.5">
                          المحصل فعلياً: {formatMoney(totalPaidInvoices)} ({filteredInvoices.length} فاتورة)
                        </td>
                      </tr>
                      <tr className="bg-[#fff5ee]">
                        <td className="border border-[#94a3b8] p-1.5 font-black text-[#06294e]">
                          صافي الربح التشغيلي القابل للتوزيع
                        </td>
                        <td className="border border-[#94a3b8] p-1.5 text-center font-mono font-black text-[#f37021] tabular-nums">
                          {formatMoney(netProfit)}
                        </td>
                        <td className="border border-[#94a3b8] p-1.5 font-bold text-[#06294e]">
                          الإيرادات − (المصاريف التشغيلية + الأجور المسددة)
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Partners Distribution Table */}
                <div>
                  <h4 className="text-[0.82rem] font-black text-[#06294e] mb-1.5 border-r-4 border-[#f37021] pr-2">
                    ثانياً: جدول توزيع صافي الأرباح وحقوق ملكية الشركاء
                  </h4>
                  <table className="w-full border-collapse text-[0.75rem] bg-white/95">
                    <thead>
                      <tr>
                        <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold text-right">
                          الشريك
                        </th>
                        <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold text-center">
                          الحصة
                        </th>
                        <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold text-center">
                          رأس المال
                        </th>
                        <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold text-center">
                          حصة الربح الصافي
                        </th>
                        <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold text-center">
                          إجمالي حقوق الملكية
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {partners.map((partner) => {
                        const partnerProfit = Math.round((netProfit * partner.sharePercentage) / 100);
                        const totalPartnerEquity = partner.investedCapital + partnerProfit;
                        return (
                          <tr key={`a4-part-${partner.id}`}>
                            <td className="border border-[#94a3b8] p-1.5 font-bold text-[#06294e]">
                              {partner.name}
                              {partner.phone ? (
                                <span className="text-[0.68rem] text-[#475569] font-normal block font-mono">
                                  {partner.phone}
                                </span>
                              ) : null}
                            </td>
                            <td className="border border-[#94a3b8] p-1.5 text-center font-mono font-bold tabular-nums">
                              {partner.sharePercentage}%
                            </td>
                            <td className="border border-[#94a3b8] p-1.5 text-center font-mono tabular-nums">
                              {formatMoney(partner.investedCapital)}
                            </td>
                            <td className="border border-[#94a3b8] p-1.5 text-center font-mono font-bold text-[#047857] tabular-nums">
                              {partnerProfit >= 0 ? `+${formatMoney(partnerProfit)}` : formatMoney(partnerProfit)}
                            </td>
                            <td className="border border-[#94a3b8] p-1.5 text-center font-mono font-black text-[#06294e] tabular-nums">
                              {formatMoney(totalPartnerEquity)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Contracts Summary in A4 */}
                <div>
                  <h4 className="text-[0.82rem] font-black text-[#06294e] mb-1.5 border-r-4 border-[#f37021] pr-2">
                    ثالثاً: ملخص العقود وأفضل الأصناف مبيعاً
                  </h4>
                  <div className="grid grid-cols-4 gap-2 text-center mb-2">
                    <div className="border border-[#cbd5e1] rounded p-1.5 bg-slate-50">
                      <div className="text-[0.65rem] text-[#475569] font-bold">إجمالي العقود</div>
                      <div className="text-[0.85rem] font-black text-[#06294e] font-mono tabular-nums">
                        {contractAnalytics.totalContracts}
                      </div>
                    </div>
                    <div className="border border-[#cbd5e1] rounded p-1.5 bg-slate-50">
                      <div className="text-[0.65rem] text-[#475569] font-bold">قيد التنفيذ / مكتملة</div>
                      <div className="text-[0.85rem] font-black text-[#047857] font-mono tabular-nums">
                        {contractAnalytics.activeCount} / {contractAnalytics.completedCount}
                      </div>
                    </div>
                    <div className="border border-[#cbd5e1] rounded p-1.5 bg-slate-50">
                      <div className="text-[0.65rem] text-[#475569] font-bold">مبيعات العقود</div>
                      <div className="text-[0.85rem] font-black text-[#06294e] font-mono tabular-nums">
                        {formatMoney(contractAnalytics.totalSalesIls)}
                      </div>
                    </div>
                    <div className="border border-[#cbd5e1] rounded p-1.5 bg-slate-50">
                      <div className="text-[0.65rem] text-[#475569] font-bold">أرباح العقود</div>
                      <div className="text-[0.85rem] font-black text-[#f37021] font-mono tabular-nums">
                        {formatMoney(contractAnalytics.totalProfitsIls)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Expense Categories Breakdown */}
                {expenseBreakdownList.length > 0 && (
                  <div>
                    <h4 className="text-[0.82rem] font-black text-[#06294e] mb-1.5 border-r-4 border-[#f37021] pr-2">
                      رابعاً: تحليل المصاريف التشغيلية حسب الفئة
                    </h4>
                    <table className="w-full border-collapse text-[0.74rem] bg-white/95">
                      <thead>
                        <tr>
                          <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold text-right">
                            فئة المصروف
                          </th>
                          <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold text-center w-[28%]">
                            المبلغ
                          </th>
                          <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold text-center w-[20%]">
                            النسبة
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {expenseBreakdownList.map((row) => (
                          <tr key={`a4-expcat-${row.label}`}>
                            <td className="border border-[#94a3b8] p-1 font-bold">{row.label}</td>
                            <td className="border border-[#94a3b8] p-1 text-center font-mono tabular-nums">
                              {formatMoney(row.amount)}
                            </td>
                            <td className="border border-[#94a3b8] p-1 text-center font-mono tabular-nums">
                              {totalExpenses > 0 ? `${((row.amount / totalExpenses) * 100).toFixed(1)}%` : '0%'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Official Approval & Signatures */}
                <div className="grid grid-cols-2 gap-4 pt-3 mt-2 border-t border-[#cbd5e1] text-[0.76rem]">
                  <div className="border border-[#cbd5e1] rounded-lg p-2.5 bg-slate-50 min-h-[74px]">
                    <div className="font-extrabold text-[#06294e] mb-1">اعتماد الإدارة المالية / المحاسب</div>
                    <div className="text-[#475569]">الاسم والتوقيع: ...................................................</div>
                  </div>
                  <div className="border border-[#cbd5e1] rounded-lg p-2.5 bg-slate-50 min-h-[74px]">
                    <div className="font-extrabold text-[#06294e] mb-1">مصادقة الشركاء / الإدارة العامة</div>
                    <div className="text-[#475569]">الختم والتوقيع: ...................................................</div>
                  </div>
                </div>
              </div>
              {renderOfficialFooter(pageNo)}
            </div>
          );
        })()}

        {/* Paginated Journal Entries Ledger A4 Pages */}
        {effectiveJournalChunks.map((chunk, chunkIdx) => {
          currentPageCursor += 1;
          const pageNo = currentPageCursor;
          const isLastJournalChunk = chunkIdx === effectiveJournalChunks.length - 1;
          return (
            <div key={`a4-je-page-${chunkIdx}`} className="official-a4-page">
              {renderOfficialWatermark()}
              <div className="relative z-10 flex-1 space-y-3">
                {renderOfficialHeader('سجل قيود اليومية')}

                <div className="bg-[#06294e] text-white rounded-lg px-4 py-2 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-black text-sm">
                      دفتر قيود اليومية المحاسبية
                      {effectiveJournalChunks.length > 1
                        ? ` (${chunkIdx + 1} من ${effectiveJournalChunks.length})`
                        : ''}
                    </div>
                    <div className="text-[0.7rem] text-amber-300 font-bold mt-0.5">
                      الفترة: {periodLabel} · إجمالي القيود: {filteredJournalEntries.length}
                    </div>
                  </div>
                  <div className="font-mono text-[0.75rem] font-bold tabular-nums">
                    إجمالي الحركة: {formatMoney(totalJournalVolume)}
                  </div>
                </div>

                {chunk.length === 0 ? (
                  <div className="border border-[#cbd5e1] rounded-lg p-6 text-center text-xs text-[#475569]">
                    لا توجد قيود يومية مسجلة ضمن الفترة المحددة ({periodLabel}).
                  </div>
                ) : (
                  <table className="w-full border-collapse text-[0.72rem] bg-white/95">
                    <thead>
                      <tr>
                        <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[12%] text-center">
                          التاريخ
                        </th>
                        <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold text-right">
                          البيان (الوصف)
                        </th>
                        <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[22%] text-right">
                          الحساب المدين
                        </th>
                        <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[22%] text-right">
                          الحساب الدائن
                        </th>
                        <th className="border border-[#94a3b8] p-1.5 bg-slate-100 text-[#06294e] font-extrabold w-[15%] text-center">
                          المبلغ
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {chunk.map((je) => (
                        <tr key={`a4-je-${je.id}`}>
                          <td className="border border-[#94a3b8] p-1.5 text-center font-mono tabular-nums whitespace-nowrap">
                            {je.date}
                          </td>
                          <td className="border border-[#94a3b8] p-1.5 font-semibold">{je.description}</td>
                          <td className="border border-[#94a3b8] p-1.5 text-[#047857]">{je.debitAccount}</td>
                          <td className="border border-[#94a3b8] p-1.5 text-[#4338ca]">{je.creditAccount}</td>
                          <td className="border border-[#94a3b8] p-1.5 text-center font-mono font-bold text-[#06294e] tabular-nums">
                            {formatMoney(je.amount)}
                          </td>
                        </tr>
                      ))}
                      {isLastJournalChunk && (
                        <tr className="bg-[#fff5ee]">
                          <td colSpan={4} className="border border-[#94a3b8] p-1.5 font-black text-[#06294e]">
                            الإجمالي العام لقيود اليومية ({filteredJournalEntries.length} قيد)
                          </td>
                          <td className="border border-[#94a3b8] p-1.5 text-center font-mono font-black text-[#f37021] tabular-nums">
                            {formatMoney(totalJournalVolume)}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                )}
              </div>
              {renderOfficialFooter(pageNo)}
            </div>
          );
        })}

        {/* Operations Detail Page (Daily Sales & Operating Expenses) for Scope === 'all' */}
        {showOperationsInA4 && (() => {
          currentPageCursor += 1;
          const pageNo = currentPageCursor;
          return (
            <div className="official-a4-page">
              {renderOfficialWatermark()}
              <div className="relative z-10 flex-1 space-y-3">
                {renderOfficialHeader('سجل المبيعات والمصاريف')}

                <div className="bg-[#06294e] text-white rounded-lg px-4 py-2 flex items-center justify-between text-xs">
                  <div className="font-black text-sm">ملحق حركة المبيعات اليومية والمصاريف التشغيلية</div>
                  <div className="text-[0.7rem] text-amber-300 font-bold">الفترة: {periodLabel}</div>
                </div>

                {filteredDailySales.length > 0 && (
                  <div>
                    <h4 className="text-[0.8rem] font-black text-[#06294e] mb-1 border-r-4 border-[#f37021] pr-2">
                      حركة المبيعات اليومية (أحدث {Math.min(10, filteredDailySales.length)} سجلات)
                    </h4>
                    <table className="w-full border-collapse text-[0.72rem] bg-white/95">
                      <thead>
                        <tr>
                          <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold text-center">
                            التاريخ
                          </th>
                          <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold text-right">
                            رقم الفاتورة / العميل
                          </th>
                          <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold text-right">
                            المشروع / البيان
                          </th>
                          <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold text-center">
                            المبلغ
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredDailySales.slice(0, 10).map((s) => (
                          <tr key={`a4-sale-${s.id}`}>
                            <td className="border border-[#94a3b8] p-1 text-center font-mono tabular-nums">{s.date}</td>
                            <td className="border border-[#94a3b8] p-1 font-bold">
                              {s.invoiceNumber} — {s.clientName}
                            </td>
                            <td className="border border-[#94a3b8] p-1">{s.projectName}</td>
                            <td className="border border-[#94a3b8] p-1 text-center font-mono font-bold text-[#047857] tabular-nums">
                              {formatMoney(s.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {filteredExpenses.length > 0 && (
                  <div>
                    <h4 className="text-[0.8rem] font-black text-[#06294e] mb-1 border-r-4 border-[#f37021] pr-2">
                      سجل المصاريف التشغيلية (أحدث {Math.min(10, filteredExpenses.length)} سجلات)
                    </h4>
                    <table className="w-full border-collapse text-[0.72rem] bg-white/95">
                      <thead>
                        <tr>
                          <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold text-center">
                            التاريخ
                          </th>
                          <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold text-right">
                            البيان
                          </th>
                          <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold text-center">
                            الجهة المسددة
                          </th>
                          <th className="border border-[#94a3b8] p-1 bg-slate-100 text-[#06294e] font-extrabold text-center">
                            المبلغ
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredExpenses.slice(0, 10).map((exp) => (
                          <tr key={`a4-exp-${exp.id}`}>
                            <td className="border border-[#94a3b8] p-1 text-center font-mono tabular-nums">
                              {exp.date}
                            </td>
                            <td className="border border-[#94a3b8] p-1 font-semibold">{exp.description}</td>
                            <td className="border border-[#94a3b8] p-1 text-center">
                              {exp.paidSource === 'partner' && exp.paidByPartnerName
                                ? `شريك: ${exp.paidByPartnerName}`
                                : exp.paidSource === 'bank'
                                ? 'الحساب البنكي'
                                : 'الصندوق الرئيسي'}
                            </td>
                            <td className="border border-[#94a3b8] p-1 text-center font-mono font-bold text-[#b91c1c] tabular-nums">
                              {formatMoney(exp.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              {renderOfficialFooter(pageNo)}
            </div>
          );
        })()}
      </div>
    </div>
  );
};
