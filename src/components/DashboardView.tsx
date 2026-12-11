import React from 'react';
import {
  Project,
  Product,
  Invoice,
  Partner,
  PartnerMovement,
  ExpenseRecord,
  DailySale,
  Client,
  Supplier,
  CheckRecord,
  MaintenanceTicket,
  TechnicianPayroll,
  SavedContract,
  SavedQuotation,
  DailyGoal,
  ContractEquipmentItem,
  ExpiringContractAlert,
} from '../types';
import {
  TrendingUp,
  FolderKanban,
  PackageOpen,
  Wallet,
  ArrowUpRight,
  Clock,
  AlertTriangle,
  Wrench,
  FileSignature,
  Landmark,
  Settings,
  Truck,
  CreditCard,
  CheckCircle2,
  ArrowLeft,
  BatteryCharging,
  ShieldAlert,
  BarChart3,
  Flame,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from 'recharts';
import { motion } from 'motion/react';
import { useAppSettings } from '../contexts/SettingsContext';
import { DEFAULT_CONTRACT_CATALOG } from '../mockData';
import {
  BatteryWarrantyAlert,
  monitorActiveContractsBatteryWarranty,
} from '../utils/batteryWarrantyMonitor';
import {
  getContractTypeArabicLabel,
  formatContractMoney,
} from '../utils/contractWhatsAppFormatter';
import { recalculateContractMilestonesAndSummary } from '../utils/contractCalculator';
import { getEffectiveQuotationStatus, resolveQuotationFinancials } from '../services/quotationWorkflow';
import { RawafidLogo } from './RawafidLogo';
import { DashboardCalendar } from './DashboardCalendar';
import { DailyGoalsTracker } from './DailyGoalsTracker';

interface DashboardViewProps {
  projects: Project[];
  products: Product[];
  invoices: Invoice[];
  clients?: Client[];
  suppliers?: Supplier[];
  checks?: CheckRecord[];
  tickets?: MaintenanceTicket[];
  payrolls?: TechnicianPayroll[];
  partners?: Partner[];
  partnerMovements?: PartnerMovement[];
  expenses?: ExpenseRecord[];
  dailySales?: DailySale[];
  savedContracts?: SavedContract[];
  savedQuotations?: SavedQuotation[];
  catalog?: ContractEquipmentItem[];
  expiringBatteryWarranties?: BatteryWarrantyAlert[];
  expiringContracts?: ExpiringContractAlert[];
  dailyGoals?: DailyGoal[];
  onAddDailyGoal?: (goal: Omit<DailyGoal, 'id'>) => void;
  onToggleDailyGoalStatus?: (id: string) => void;
  onDeleteDailyGoal?: (id: string) => void;
  onNavigateTab: (tab: any) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  projects,
  products,
  invoices,
  clients = [],
  suppliers = [],
  checks = [],
  tickets = [],
  payrolls = [],
  partners = [],
  partnerMovements = [],
  expenses = [],
  dailySales = [],
  savedContracts = [],
  savedQuotations = [],
  catalog = DEFAULT_CONTRACT_CATALOG,
  expiringBatteryWarranties,
  expiringContracts,
  dailyGoals = [],
  onAddDailyGoal,
  onToggleDailyGoalStatus,
  onDeleteDailyGoal,
  onNavigateTab,
}) => {
  const { settings, formatMoney, convertFromIls, currencySymbol } = useAppSettings();
  const expiringWithin30Days =
    expiringBatteryWarranties ??
    monitorActiveContractsBatteryWarranty(savedContracts, catalog, {
      alertDaysBefore: 30,
    }).alerts.filter((a) => a.daysRemaining >= 0 && a.daysRemaining <= 30);

  const expiringContractsWithin30Days: ExpiringContractAlert[] = React.useMemo(() => {
    if (expiringContracts) return expiringContracts;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const list: ExpiringContractAlert[] = [];
    for (const sc of savedContracts) {
      if ((sc.state.contractStatus || 'active') !== 'active') continue;
      const rawEndDate = (sc.state.expiryDate || sc.state.maintEnd || '').trim();
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawEndDate);
      if (!match) continue;
      const endDate = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
      endDate.setHours(0, 0, 0, 0);
      if (Number.isNaN(endDate.getTime())) continue;
      const daysRemaining = Math.round((endDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      if (daysRemaining >= 0 && daysRemaining <= 30) {
        list.push({
          contractId: sc.id,
          contractNumber: sc.state.contractNumber,
          contractType: sc.state.contractType,
          clientName: sc.state.clientName || 'عميل غير محدد',
          clientPhone: sc.state.clientPhone,
          expiryDate: rawEndDate,
          daysRemaining,
          contractTotal: sc.state.contractTotal || sc.state.annualMaintFee || 0,
          currency: sc.state.currency,
        });
      }
    }
    return list.sort((a, b) => a.daysRemaining - b.daysRemaining);
  }, [expiringContracts, savedContracts]);

  // Exclude canceled/voided records across sales, invoices, projects, and checks
  const validDailySales = dailySales.filter((s) => s.status !== 'canceled');
  const validInvoices = invoices.filter((i) => i.status !== 'canceled');
  const validProjects = projects.filter((p) => p.status !== 'canceled');

  // Deduplicate invoices that already share an invoiceNumber with dailySales
  const saleInvoiceNumbers = new Set(
    validDailySales.map((s) => s.invoiceNumber.trim().toLowerCase()).filter(Boolean)
  );
  const nonDupInvoices = validInvoices.filter(
    (inv) => !saleInvoiceNumbers.has(inv.invoiceNumber.trim().toLowerCase())
  );

  const totalSalesVolume =
    validDailySales.reduce((sum, s) => sum + s.amount, 0) +
    nonDupInvoices.reduce((sum, i) => sum + i.totalAmount, 0);

  const collectedFromDailySales = validDailySales
    .filter((s) => s.status !== 'unpaid')
    .reduce((sum, s) => sum + s.amount, 0);
  const collectedFromInvoices = nonDupInvoices
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + i.totalAmount, 0);
  const totalCollectedRevenue = collectedFromDailySales + collectedFromInvoices;

  const activeProjects = validProjects.filter((p) => p.status === 'active' || p.status === 'survey');
  const activeProjectsCount = activeProjects.length;
  const lowStockItems = products
    .filter((p) => p.stockQty <= p.minLimit)
    .sort((a, b) => a.stockQty - a.minLimit - (b.stockQty - b.minLimit));
  const outOfStockCount = lowStockItems.filter((p) => p.stockQty <= 0).length;
  const nearLimitCount = Math.max(0, lowStockItems.length - outOfStockCount);
  const inventoryTotalCost = products.reduce((sum, p) => sum + p.costPrice * p.stockQty, 0);
  const inventoryTotalSellingValue = products.reduce((sum, p) => sum + p.sellingPrice * p.stockQty, 0);
  const totalInventoryUnits = products.reduce((sum, p) => sum + p.stockQty, 0);

  // Current Month Total Revenue (deduplicated across dailySales & invoices)
  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const currentMonthLabel = new Intl.DateTimeFormat('ar-EG', { month: 'long', year: 'numeric' }).format(now);
  const monthDailySales = validDailySales.filter((s) => (s.date || '').startsWith(currentMonthKey));
  const monthNonDupInvoices = nonDupInvoices.filter((inv) => (inv.issueDate || '').startsWith(currentMonthKey));
  const currentMonthRevenue =
    monthDailySales.reduce((sum, s) => sum + s.amount, 0) +
    monthNonDupInvoices.reduce((sum, inv) => sum + inv.totalAmount, 0);
  const currentMonthCollected =
    monthDailySales.filter((s) => s.status !== 'unpaid').reduce((sum, s) => sum + s.amount, 0) +
    monthNonDupInvoices.filter((inv) => inv.status === 'paid').reduce((sum, inv) => sum + inv.totalAmount, 0);
  const currentMonthEntriesCount = monthDailySales.length + monthNonDupInvoices.length;

  // Last 6 Months Monthly Sales Series (deduplicated non-canceled invoices + dailySales)
  const last6MonthsSalesData = React.useMemo(() => {
    const formatter = new Intl.DateTimeFormat('ar-EG', { month: 'short', year: '2-digit' });
    const buckets: {
      key: string;
      monthLabel: string;
      salesIls: number;
      collectedIls: number;
      salesDisplay: number;
      collectedDisplay: number;
      opsCount: number;
    }[] = [];

    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      buckets.push({
        key,
        monthLabel: formatter.format(d),
        salesIls: 0,
        collectedIls: 0,
        salesDisplay: 0,
        collectedDisplay: 0,
        opsCount: 0,
      });
    }

    const bucketMap = new Map(buckets.map((b) => [b.key, b]));

    for (const s of validDailySales) {
      const key = (s.date || '').slice(0, 7);
      const bucket = bucketMap.get(key);
      if (!bucket) continue;
      bucket.salesIls += s.amount || 0;
      if (s.status !== 'unpaid') bucket.collectedIls += s.amount || 0;
      bucket.opsCount += 1;
    }

    for (const inv of nonDupInvoices) {
      const key = (inv.issueDate || '').slice(0, 7);
      const bucket = bucketMap.get(key);
      if (!bucket) continue;
      bucket.salesIls += inv.totalAmount || 0;
      if (inv.status === 'paid') bucket.collectedIls += inv.totalAmount || 0;
      bucket.opsCount += 1;
    }

    return buckets.map((b) => ({
      ...b,
      salesDisplay: Number(convertFromIls(b.salesIls).toFixed(2)),
      collectedDisplay: Number(convertFromIls(b.collectedIls).toFixed(2)),
    }));
  }, [validDailySales, nonDupInvoices, convertFromIls]);

  const total6MonthsSalesIls = last6MonthsSalesData.reduce((sum, b) => sum + b.salesIls, 0);

  // Top 5 Most Consumed Products across non-canceled project materials
  const topConsumedProducts = React.useMemo(() => {
    const productById = new Map(products.map((p) => [p.id, p]));
    const productByName = new Map(products.map((p) => [p.name.trim().toLowerCase(), p]));

    interface AggItem {
      key: string;
      productId: string;
      name: string;
      consumedQty: number;
      projectIds: Set<string>;
      product?: Product;
    }

    const aggMap = new Map<string, AggItem>();
    for (const proj of validProjects) {
      for (const mat of proj.materials || []) {
        const qty = Number(mat.quantity) || 0;
        if (qty <= 0) continue;
        const matchedProd =
          productById.get(mat.productId) ||
          productByName.get((mat.productName || '').trim().toLowerCase());
        const key = matchedProd?.id || mat.productId || mat.productName;
        if (!key) continue;
        const existing = aggMap.get(key);
        if (existing) {
          existing.consumedQty += qty;
          existing.projectIds.add(proj.id);
        } else {
          aggMap.set(key, {
            key,
            productId: matchedProd?.id || mat.productId,
            name: matchedProd?.name || mat.productName || 'منتج غير مسمى',
            consumedQty: qty,
            projectIds: new Set([proj.id]),
            product: matchedProd,
          });
        }
      }
    }

    return Array.from(aggMap.values())
      .sort((a, b) => b.consumedQty - a.consumedQty)
      .slice(0, 5)
      .map((item) => {
        const stockQty = item.product?.stockQty ?? 0;
        const minLimit = item.product?.minLimit ?? 5;
        const isOut = item.product ? stockQty <= 0 : false;
        const isLow = item.product ? stockQty <= minLimit : false;
        return {
          ...item,
          projectsCount: item.projectIds.size,
          stockQty,
          minLimit,
          unit: item.product?.unit || 'قطعة',
          supplierName: item.product?.supplierName || '',
          isOut,
          isLow,
        };
      });
  }, [validProjects, products]);

  // Client Receivables (AR) & Supplier Payables (AP)
  const clientReceivables =
    clients.length > 0
      ? clients.reduce((sum, c) => sum + Math.max(0, c.balance), 0)
      : validInvoices.filter((i) => i.status !== 'paid').reduce((sum, i) => sum + i.totalAmount, 0);
  const debtorsCount = clients.filter((c) => c.balance > 0).length;

  const supplierPayables = suppliers.reduce((sum, s) => sum + Math.max(0, s.balance), 0);
  const activeSuppliersOwedCount = suppliers.filter((s) => s.balance > 0).length;

  // Pending Checks
  const pendingIncomingChecks = checks.filter((c) => c.type === 'incoming' && c.status === 'pending');
  const pendingOutgoingChecks = checks.filter((c) => c.type === 'outgoing' && c.status === 'pending');
  const pendingIncomingTotal = pendingIncomingChecks.reduce((s, c) => s + c.amount, 0);
  const pendingOutgoingTotal = pendingOutgoingChecks.reduce((s, c) => s + c.amount, 0);

  // Maintenance & Payrolls
  const openTickets = tickets.filter((t) => t.status !== 'resolved');
  const openOnlyTicketsCount = openTickets.filter((t) => t.status === 'open').length;
  const inProgressTicketsCount = openTickets.filter((t) => t.status === 'in_progress').length;
  const urgentTicketsCount = openTickets.filter((t) => t.priority === 'urgent').length;

  const suggestedAssignees = Array.from(
    new Set(
      [
        ...settings.managers.map((m) => m.name),
        ...tickets.map((t) => t.technician),
        ...payrolls.map((p) => p.technicianName),
        ...validDailySales.map((s) => s.salesRep),
        ...validProjects.map((p) => p.assignedEngineer),
        'فريق التركيب الميداني',
        'فريق المبيعات',
      ]
        .map((n) => (n || '').trim())
        .filter(Boolean)
    )
  );

  // Partners & Treasury (aligned with PartnersView & FinancialsView)
  const totalCapital = partners.reduce((s, p) => s + p.investedCapital, 0);
  const partnerCapitalDeposits = partnerMovements
    .filter((m) => m.type === 'capital_deposit')
    .reduce((s, m) => s + m.amount, 0);
  const companyPaidExpenses = expenses
    .filter((e) => e.paidSource !== 'partner')
    .reduce((s, e) => s + e.amount, 0);
  const paidPayrolls = payrolls
    .filter((p) => p.status === 'paid')
    .reduce((s, p) => s + p.amount, 0);
  const cashboxOrBankWithdrawals = partnerMovements
    .filter((m) => m.type === 'withdrawal' || m.type === 'profit_payout' || m.type === 'reimbursement')
    .reduce((s, m) => s + m.amount, 0);
  const supplierCashBankOutflows = suppliers.reduce(
    (sum, sup) =>
      sum +
      (sup.transactions || [])
        .filter(
          (tx) =>
            (tx.paymentMethod === 'cash' || tx.paymentMethod === 'bank_transfer') &&
            (tx.type === 'payment' || tx.type === 'purchase')
        )
        .reduce((a, b) => a + b.amount, 0),
    0
  );

  const safeCashEstimate =
    totalCapital +
    totalCollectedRevenue +
    partnerCapitalDeposits -
    companyPaidExpenses -
    paidPayrolls -
    cashboxOrBankWithdrawals -
    supplierCashBankOutflows;

  const collectionProgress =
    totalSalesVolume > 0 ? Math.min(100, Math.round((totalCollectedRevenue / totalSalesVolume) * 100)) : 100;

  const pipelineQuotations = React.useMemo(() => {
    const activeQuotes = savedQuotations.filter((q) => {
      const eff = getEffectiveQuotationStatus(q);
      return eff === 'pending' || eff === 'sent' || eff === 'negotiation' || eff === 'accepted';
    });
    return {
      count: activeQuotes.length,
      totalIls: activeQuotes.reduce(
        (s, q) => s + resolveQuotationFinancials(q, settings.vatRate ?? 16).finalTotal,
        0
      ),
    };
  }, [savedQuotations, settings.vatRate]);

  const contractsCollectionMetrics = React.useMemo(() => {
    let contractedIls = 0;
    let overdueCount = 0;
    let overdueIls = 0;
    for (const sc of savedContracts) {
      const st = sc.state.contractStatus || 'active';
      if (st === 'canceled' || st === 'draft') continue;
      const rate =
        sc.state.currency === 'USD'
          ? settings.ilsPerUsd || 3.65
          : sc.state.currency === 'JOD'
          ? settings.ilsPerJod || 5.15
          : 1;
      const summary = recalculateContractMilestonesAndSummary(sc.state);
      contractedIls += summary.contractTotal * rate;
      overdueCount += summary.overdueCount;
      overdueIls += summary.overdueAmount * rate;
    }
    return { contractedIls, overdueCount, overdueIls };
  }, [savedContracts, settings.ilsPerUsd, settings.ilsPerJod]);

  return (
    <div className="space-y-6">
      {/* Top Financial Health Summary KPI Row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab('sales')}
          className="text-right bg-slate-900/95 rounded-2xl p-5 border border-slate-800 hover:border-emerald-500/45 hover:-translate-y-0.5 transition-all duration-200 shadow-lg flex items-center justify-between gap-4 group"
        >
          <div className="space-y-1.5 min-w-0">
            <span className="text-xs text-slate-400 font-semibold block">
              إيرادات الشهر الحالي ({currentMonthLabel})
            </span>
            <h3 className="text-2xl font-black text-emerald-400 font-mono tabular-nums">
              {formatMoney(currentMonthRevenue)}
            </h3>
            <p className="text-[11px] text-slate-400 tabular-nums truncate">
              {currentMonthEntriesCount} عملية وفاتورة · محصّل {formatMoney(currentMonthCollected)}
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-400 group-hover:scale-105 transition-transform shrink-0">
            <TrendingUp className="w-6 h-6" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('maintenance')}
          className="text-right bg-slate-900/95 rounded-2xl p-5 border border-slate-800 hover:border-orange-500/45 hover:-translate-y-0.5 transition-all duration-200 shadow-lg flex items-center justify-between gap-4 group"
        >
          <div className="space-y-1.5 min-w-0">
            <span className="text-xs text-slate-400 font-semibold block">تذاكر الصيانة النشطة</span>
            <h3 className="text-2xl font-black text-orange-400 font-mono tabular-nums">
              {openTickets.length} تذاكر
            </h3>
            <p className="text-[11px] text-slate-400 tabular-nums truncate">
              {openOnlyTicketsCount} مفتوحة · {inProgressTicketsCount} قيد التنفيذ
              {urgentTicketsCount > 0 ? ` · ${urgentTicketsCount} طارئة` : ''}
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-orange-500/10 border border-orange-500/25 flex items-center justify-center text-orange-400 group-hover:scale-105 transition-transform shrink-0">
            <Wrench className="w-6 h-6" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('inventory')}
          className="text-right bg-slate-900/95 rounded-2xl p-5 border border-slate-800 hover:border-amber-500/45 hover:-translate-y-0.5 transition-all duration-200 shadow-lg flex items-center justify-between gap-4 group"
        >
          <div className="space-y-1.5 min-w-0">
            <span className="text-xs text-slate-400 font-semibold block">إجمالي قيمة المخزون</span>
            <h3 className="text-2xl font-black text-amber-400 font-mono tabular-nums">
              {formatMoney(inventoryTotalCost)}
            </h3>
            <p className="text-[11px] text-slate-400 tabular-nums truncate">
              {products.length} صنف · {totalInventoryUnits.toLocaleString()} وحدة · قيمة البيع{' '}
              {formatMoney(inventoryTotalSellingValue)}
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-400 group-hover:scale-105 transition-transform shrink-0">
            <PackageOpen className="w-6 h-6" />
          </div>
        </button>
      </div>

      {/* Executive Header with Prominent Brand Logo Showcase */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        className="relative bg-slate-900/95 rounded-2xl p-5 sm:p-7 border border-slate-800 shadow-xl overflow-hidden"
      >
        <div className="absolute -top-24 -left-24 w-72 h-72 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col xl:flex-row xl:items-center justify-between gap-6">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 min-w-0">
            <RawafidLogo
              variant="hero"
              customSrc={settings.logoDataUrl || undefined}
              className="w-36 h-24 sm:w-44 sm:h-28 transition-transform duration-200 hover:scale-[1.03]"
            />
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs text-amber-400 font-semibold">
                <span>{settings.companyNameAr}</span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-400 font-normal">{settings.locationAr}</span>
                <span aria-hidden="true">·</span>
                <span className="text-slate-400 font-normal">{settings.agentsAr}</span>
              </div>
              <h2 className="text-xl sm:text-2xl lg:text-3xl font-black text-white leading-tight">
                لوحة القيادة المالية والتشغيلية
              </h2>
              <p className="text-slate-300 text-xs sm:text-sm leading-relaxed max-w-2xl">
                ملخص فوري لحركة المبيعات والسيولة، ذمم العملاء والموردين، شيكات الاستحقاق، وحالة المشاريع والمخزون.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab('contracts')}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#f37021] to-amber-500 text-white font-bold text-xs shadow-lg shadow-orange-500/20 hover:opacity-95 active:scale-[0.98] transition-all flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <FileSignature className="w-4 h-4" />
              عقد مشروع A4
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('suppliers')}
              className="px-4 py-2.5 rounded-xl bg-teal-500/15 text-teal-300 border border-teal-500/35 font-bold text-xs hover:bg-teal-500/25 active:scale-[0.98] transition-all flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Truck className="w-4 h-4" />
              مشتريات الموردين
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('partners')}
              className="px-4 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs shadow-lg shadow-amber-500/20 hover:bg-amber-400 active:scale-[0.98] transition-all flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <ArrowUpRight className="w-4 h-4" />
              الشركاء والصندوق
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('settings')}
              className="px-3.5 py-2.5 rounded-xl bg-slate-800/90 text-slate-200 border border-slate-700 font-semibold text-xs hover:bg-slate-700 active:scale-[0.98] transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Settings className="w-4 h-4 text-amber-400" />
              الإعدادات
            </button>
          </div>
        </div>
      </motion.section>

      {/* Primary Financial KPI Row (4 Interactive Cards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab('sales')}
          className="text-right bg-slate-900/90 rounded-2xl p-5 border border-slate-800 hover:border-emerald-500/40 hover:-translate-y-0.5 transition-all duration-200 shadow-lg flex items-center justify-between group"
        >
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs text-slate-400 font-medium">الإيرادات المحصّلة</p>
            <h3 className="text-xl font-black text-emerald-400 font-mono tabular-nums">
              {formatMoney(totalCollectedRevenue)}
            </h3>
            <div className="flex items-center gap-2 text-[11px] text-slate-400 tabular-nums">
              <span>من أصل {formatMoney(totalSalesVolume)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-emerald-400 font-semibold">{collectionProgress}% تحصيل</span>
            </div>
          </div>
          <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-center text-emerald-400 group-hover:scale-105 transition-transform shrink-0">
            <TrendingUp className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('partners')}
          className="text-right bg-slate-900/90 rounded-2xl p-5 border border-slate-800 hover:border-sky-500/40 hover:-translate-y-0.5 transition-all duration-200 shadow-lg flex items-center justify-between group"
        >
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs text-slate-400 font-medium">السيولة التقديرية بالصندوق</p>
            <h3 className="text-xl font-black text-sky-400 font-mono tabular-nums">
              {formatMoney(safeCashEstimate)}
            </h3>
            <span className="text-[11px] text-slate-400 block tabular-nums">
              رأس المال المسجل: {formatMoney(totalCapital)}
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-sky-500/10 border border-sky-500/25 flex items-center justify-center text-sky-400 group-hover:scale-105 transition-transform shrink-0">
            <Landmark className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('clients')}
          className="text-right bg-slate-900/90 rounded-2xl p-5 border border-slate-800 hover:border-purple-500/40 hover:-translate-y-0.5 transition-all duration-200 shadow-lg flex items-center justify-between group"
        >
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs text-slate-400 font-medium">ذمم العملاء (لنا)</p>
            <h3 className="text-xl font-black text-white font-mono tabular-nums">
              {formatMoney(clientReceivables)}
            </h3>
            <span className="text-[11px] text-purple-400 block tabular-nums">
              {debtorsCount} عملاء عليهم أرصدة مفتوحة
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-purple-500/10 border border-purple-500/25 flex items-center justify-center text-purple-400 group-hover:scale-105 transition-transform shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('suppliers')}
          className="text-right bg-slate-900/90 rounded-2xl p-5 border border-slate-800 hover:border-amber-500/40 hover:-translate-y-0.5 transition-all duration-200 shadow-lg flex items-center justify-between group"
        >
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs text-slate-400 font-medium">مستحقات الموردين (علينا)</p>
            <h3 className="text-xl font-black text-amber-400 font-mono tabular-nums">
              {formatMoney(supplierPayables)}
            </h3>
            <span className="text-[11px] text-slate-400 block tabular-nums">
              لصالح {activeSuppliersOwedCount} من أصل {suppliers.length} موردين
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center text-amber-400 group-hover:scale-105 transition-transform shrink-0">
            <Truck className="w-5 h-5" />
          </div>
        </button>
      </div>

      {/* Operational Strip: Pending Checks, Projects, Low Stock, Maintenance */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onNavigateTab('checks')}
          className="text-right bg-slate-900/75 hover:bg-slate-900 border border-slate-800 hover:border-amber-500/35 rounded-xl px-4 py-3.5 flex items-center justify-between transition-all duration-150"
        >
          <div className="min-w-0">
            <span className="text-[11px] text-slate-400 block">شيكات برسم التحصيل / الدفع</span>
            <span className="text-xs font-bold text-white font-mono tabular-nums truncate block mt-0.5">
              واردة {formatMoney(pendingIncomingTotal)} · صادرة {formatMoney(pendingOutgoingTotal)}
            </span>
          </div>
          <CreditCard className="w-4 h-4 text-amber-400 shrink-0 mr-2" />
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('projects')}
          className="text-right bg-slate-900/75 hover:bg-slate-900 border border-slate-800 hover:border-sky-500/35 rounded-xl px-4 py-3.5 flex items-center justify-between transition-all duration-150"
        >
          <div className="min-w-0">
            <span className="text-[11px] text-slate-400 block">المشاريع قيد العمل</span>
            <span className="text-sm font-black text-sky-400 tabular-nums mt-0.5 block">
              {activeProjectsCount} مشاريع نشطة ({validProjects.length} إجمالي)
            </span>
          </div>
          <FolderKanban className="w-4 h-4 text-sky-400 shrink-0 mr-2" />
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab(lowStockItems.length > 0 ? 'inventory-low-stock' : 'inventory')}
          className="text-right bg-slate-900/75 hover:bg-slate-900 border border-slate-800 hover:border-red-500/35 rounded-xl px-4 py-3.5 flex items-center justify-between transition-all duration-150"
        >
          <div className="min-w-0">
            <span className="text-[11px] text-slate-400 block">تنبيهات نقص المخزون</span>
            <span
              className={`text-sm font-black tabular-nums mt-0.5 block ${
                lowStockItems.length > 0 ? 'text-red-400' : 'text-emerald-400'
              }`}
            >
              {lowStockItems.length > 0 ? `${lowStockItems.length} أصناف دون الحد الأدنى` : 'المخزون مكتمل'}
            </span>
          </div>
          <PackageOpen
            className={`w-4 h-4 shrink-0 mr-2 ${lowStockItems.length > 0 ? 'text-red-400' : 'text-emerald-400'}`}
          />
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('maintenance')}
          className="text-right bg-slate-900/75 hover:bg-slate-900 border border-slate-800 hover:border-orange-500/35 rounded-xl px-4 py-3.5 flex items-center justify-between transition-all duration-150"
        >
          <div className="min-w-0">
            <span className="text-[11px] text-slate-400 block">تذاكر الصيانة المفتوحة</span>
            <span className="text-sm font-black text-orange-400 tabular-nums mt-0.5 block">
              {openTickets.length} مفتوحة {urgentTicketsCount > 0 ? `(${urgentTicketsCount} طارئة)` : ''}
            </span>
          </div>
          <Wrench className="w-4 h-4 text-orange-400 shrink-0 mr-2" />
        </button>
      </div>

      {/* Pipeline & Contract Collections Clarity Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onNavigateTab('contracts')}
          className="text-right bg-slate-900/75 hover:bg-slate-900 border border-sky-500/25 rounded-xl px-4 py-3 flex items-center justify-between transition-all"
        >
          <div className="min-w-0">
            <span className="text-[11px] text-slate-400 block">عروض الأسعار المفتوحة (Pipeline — غير محتسبة كإيراد)</span>
            <span className="text-sm font-black text-sky-400 font-mono tabular-nums mt-0.5 block">
              {formatMoney(pipelineQuotations.totalIls)} ({pipelineQuotations.count} عروض)
            </span>
          </div>
          <FileSignature className="w-4 h-4 text-sky-400 shrink-0 mr-2" />
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('contracts')}
          className="text-right bg-slate-900/75 hover:bg-slate-900 border border-emerald-500/25 rounded-xl px-4 py-3 flex items-center justify-between transition-all"
        >
          <div className="min-w-0">
            <span className="text-[11px] text-slate-400 block">قيمة العقود المعتمدة والدفعات المتأخرة</span>
            <span className="text-sm font-black text-emerald-400 font-mono tabular-nums mt-0.5 block">
              {formatMoney(contractsCollectionMetrics.contractedIls)}
              {contractsCollectionMetrics.overdueCount > 0
                ? ` · متأخر ${contractsCollectionMetrics.overdueCount} (${formatMoney(contractsCollectionMetrics.overdueIls)})`
                : ' · بدون متأخرات'}
            </span>
          </div>
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mr-2" />
        </button>
      </div>

      {/* Analytics & Proactive Purchasing Row: 6-Month Sales Chart + Top 5 Consumed Products */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* 6-Month Monthly Sales Bar Chart */}
        <div className="lg:col-span-7 bg-slate-900/95 border border-slate-800 rounded-2xl p-5 shadow-lg flex flex-col justify-between space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
                <BarChart3 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-white">
                  نمو المبيعات الشهرية (آخر 6 أشهر)
                </h3>
                <p className="text-[11px] text-slate-400">
                  احتساب مجمّع من الفواتير والمبيعات اليومية المعتمدة (باستثناء الملغاة)
                </p>
              </div>
            </div>
            <div className="text-left sm:text-left shrink-0">
              <span className="text-[10px] text-slate-400 block">إجمالي 6 أشهر</span>
              <span className="text-sm font-black text-amber-400 font-mono tabular-nums">
                {formatMoney(total6MonthsSalesIls)}
              </span>
            </div>
          </div>

          <div className="h-64 w-full" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={last6MonthsSalesData}
                margin={{ top: 8, right: 8, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="monthLabel" stroke="#94a3b8" fontSize={11} />
                <YAxis
                  stroke="#94a3b8"
                  fontSize={11}
                  tickFormatter={(v: number) => Number(v || 0).toLocaleString()}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '0.75rem',
                    color: '#f8fafc',
                    fontSize: '12px',
                    direction: 'rtl',
                  }}
                  formatter={(value: any, name: any) => [
                    `${Number(value || 0).toLocaleString()} ${currencySymbol}`,
                    name === 'collectedDisplay' ? 'المحصّل فعلياً' : 'إجمالي المبيعات',
                  ]}
                />
                <Legend
                  wrapperStyle={{ fontSize: '11px', paddingTop: '6px' }}
                  formatter={(value) =>
                    value === 'collectedDisplay' ? 'المحصّل فعلياً' : 'إجمالي المبيعات'
                  }
                />
                <Bar
                  dataKey="salesDisplay"
                  name="salesDisplay"
                  fill="#f59e0b"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={38}
                />
                <Bar
                  dataKey="collectedDisplay"
                  name="collectedDisplay"
                  fill="#10b981"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={38}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {total6MonthsSalesIls === 0 && (
            <p className="text-[11px] text-slate-400 text-center pt-1">
              لا توجد مبيعات مسجلة خلال آخر 6 أشهر بعد — سيظهر منحنى النمو تلقائياً عند تسجيل أول فاتورة أو عملية بيع.
            </p>
          )}
        </div>

        {/* Top 5 Most Consumed Products Alert Panel */}
        <div className="lg:col-span-5 bg-slate-900/95 border border-slate-800 rounded-2xl p-5 shadow-lg flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-orange-500/15 border border-orange-500/35 flex items-center justify-center text-orange-400 shrink-0">
                <Flame className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-black text-white truncate">
                  الأكثر استهلاكاً في المشاريع (Top 5)
                </h3>
                <p className="text-[11px] text-slate-400 truncate">
                  لإدارة طلبات الشراء والمخزون بشكل استباقي
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('suppliers')}
              className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] whitespace-nowrap shrink-0 transition"
            >
              طلب شراء
            </button>
          </div>

          {topConsumedProducts.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8 px-4 space-y-2">
              <PackageOpen className="w-9 h-9 text-slate-500" />
              <p className="text-xs font-bold text-slate-300">
                لا توجد مواد مستهلكة في سجلات المشاريع بعد
              </p>
              <p className="text-[11px] text-slate-400 max-w-xs">
                عند ترحيل العقود أو تسجيل مواد المشاريع ستظهر هنا أكثر 5 منتجات طلباً مع تنبيهات إعادة التوريد.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 flex-1">
              {topConsumedProducts.map((item, idx) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => onNavigateTab(item.isLow ? 'suppliers' : 'inventory')}
                  className={`w-full text-right rounded-xl p-3 border transition flex items-center justify-between gap-3 ${
                    item.isOut
                      ? 'bg-red-950/35 border-red-500/45 hover:border-red-400'
                      : item.isLow
                      ? 'bg-amber-950/30 border-amber-500/40 hover:border-amber-400'
                      : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-slate-800 text-amber-400 font-mono font-black text-xs flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-white block truncate">{item.name}</span>
                      <span className="text-[10px] text-slate-400 block truncate">
                        {item.projectsCount} مشاريع · المتوفر:{' '}
                        <strong className={item.isLow ? 'text-red-400' : 'text-emerald-400'}>
                          {item.stockQty} {item.unit}
                        </strong>
                        {item.product ? ` (الحد: ${item.minLimit})` : ''}
                      </span>
                    </div>
                  </div>
                  <div className="text-left shrink-0 space-y-1">
                    <span className="text-xs font-black font-mono text-amber-400 block tabular-nums">
                      {item.consumedQty} {item.unit}
                    </span>
                    <span
                      className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-md ${
                        item.isOut
                          ? 'bg-red-500/20 text-red-300'
                          : item.isLow
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {item.isOut ? 'نفد — اطلب فوراً' : item.isLow ? 'قرب الحد الأدنى' : 'المخزون جيد'}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}

          <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
            <span className="text-slate-400">
              {topConsumedProducts.some((x) => x.isLow)
                ? `${topConsumedProducts.filter((x) => x.isLow).length} من الأكثر طلباً بحاجة للتوريد`
                : 'مقارنة فورية مع أرصدة المستودع'}
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('inventory')}
              className="text-amber-400 hover:underline font-bold flex items-center gap-1"
            >
              <span>المستودع</span>
              <ArrowLeft className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Dedicated Critical Stock Items Summary Card */}
      <div
        className={`rounded-2xl p-5 border shadow-lg transition-all ${
          lowStockItems.length > 0
            ? 'bg-gradient-to-l from-red-950/35 via-slate-900/95 to-slate-900/95 border-red-500/35'
            : 'bg-slate-900/90 border-slate-800'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <div
              className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                lowStockItems.length > 0
                  ? 'bg-red-500/15 border-red-500/35 text-red-400'
                  : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
              }`}
            >
              {lowStockItems.length > 0 ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <CheckCircle2 className="w-5 h-5" />
              )}
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black text-white flex flex-wrap items-center gap-2">
                <span>أصناف المخزون الحرجة (Critical Stock Items)</span>
                <span
                  className={`text-xs font-mono px-2 py-0.5 rounded-lg border ${
                    lowStockItems.length > 0
                      ? 'bg-red-500/20 border-red-500/40 text-red-300'
                      : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                  }`}
                >
                  {lowStockItems.length} صنف
                </span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {lowStockItems.length > 0
                  ? `${outOfStockCount} نفد تماماً (0) · ${nearLimitCount} عند أو دون الحد الأدنى للطلب`
                  : 'جميع أصناف المستودع متوفرة فوق حد التنبيه الأدنى حالياً.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('inventory-low-stock')}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0 self-start sm:self-auto ${
              lowStockItems.length > 0
                ? 'bg-red-500 hover:bg-red-400 text-white shadow-md shadow-red-500/20'
                : 'bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700'
            }`}
          >
            <span>عرض الأصناف الحرجة في المستودع</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        </div>

        {lowStockItems.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-3.5">
            {lowStockItems.slice(0, 4).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigateTab('inventory-low-stock')}
                className="text-right bg-slate-950/70 hover:bg-slate-950 border border-slate-800 hover:border-red-500/40 rounded-xl p-3 transition flex flex-col justify-between gap-2"
              >
                <div className="min-w-0">
                  <span className="text-xs font-bold text-white block truncate">{item.name}</span>
                  <span className="text-[10px] text-slate-400 block truncate mt-0.5">
                    {item.supplierName}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[11px] pt-1.5 border-t border-slate-800/70 font-mono tabular-nums">
                  <span className={item.stockQty <= 0 ? 'text-red-400 font-black' : 'text-amber-400 font-bold'}>
                    المتوفر: {item.stockQty} {item.unit}
                  </span>
                  <span className="text-slate-400">الحد: {item.minLimit}</span>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Active Contracts Battery Warranty Alert (Shown ONLY when expiring within 30 days) */}
      {expiringWithin30Days.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl p-5 border shadow-lg transition-all bg-gradient-to-l from-amber-950/45 via-slate-900/95 to-slate-900/95 border-amber-500/50"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-slate-800/80">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 bg-amber-500/15 border-amber-500/40 text-amber-400">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-white flex flex-wrap items-center gap-2">
                  <span>تنبيه انتهاء ضمان البطاريات خلال 30 يوماً</span>
                  <span className="text-xs font-mono px-2 py-0.5 rounded-lg border bg-amber-500/20 border-amber-500/40 text-amber-300">
                    {expiringWithin30Days.length} عقد نشط
                  </span>
                </h3>
                <p className="text-[11px] text-amber-200/85 mt-0.5">
                  توجد عقود نشطة أوشك ضمان بطارياتها على الانتهاء خلال الثلاثين يوماً القادمة — يرجى المتابعة مع العملاء.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('contracts')}
              className="px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0 self-start sm:self-auto bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-md shadow-amber-500/20"
            >
              <span>مراجعة العقود والضمانات</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-3.5">
            {expiringWithin30Days.map((alert) => (
              <button
                key={alert.contractId}
                type="button"
                onClick={() => onNavigateTab('contracts')}
                className="text-right bg-slate-950/75 hover:bg-slate-950 border border-amber-500/45 hover:border-amber-400 rounded-xl p-3 transition flex flex-col justify-between gap-2"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-mono font-bold text-amber-400 tabular-nums">
                      {alert.contractNumber}
                    </span>
                    <span className="font-bold px-1.5 py-0.5 rounded tabular-nums bg-amber-500/20 text-amber-300 flex items-center gap-1">
                      <BatteryCharging className="w-3 h-3" />
                      {alert.daysRemaining === 0 ? 'ينتهي اليوم' : `متبقي ${alert.daysRemaining} يوم`}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-white block truncate">{alert.clientName}</span>
                  <span className="text-[10px] text-slate-400 block truncate">
                    {alert.batteryKwh > 0 ? `سعة ${alert.batteryKwh.toFixed(1)} kWh` : 'بطاريات تخزين'}
                    {alert.batteryCount > 0 ? ` · ${alert.batteryCount} وحدة` : ''}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[10px] pt-1.5 border-t border-slate-800/70 font-mono tabular-nums">
                  <span className="text-slate-400">انتهاء الضمان:</span>
                  <span className="text-amber-300 font-bold">{alert.warrantyEndDate}</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Active Contracts Expiring Soon Alert (Shown ONLY when ending within 30 days) */}
      {expiringContractsWithin30Days.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl p-5 border shadow-lg transition-all bg-gradient-to-l from-orange-950/45 via-slate-900/95 to-slate-900/95 border-orange-500/50"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-slate-800/80">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 bg-orange-500/15 border-orange-500/40 text-orange-400">
                <FileSignature className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-black text-white flex flex-wrap items-center gap-2">
                  <span>تنبيه قرب انتهاء صلاحية العقود خلال 30 يوماً</span>
                  <span className="text-xs font-mono px-2 py-0.5 rounded-lg border bg-orange-500/20 border-orange-500/40 text-orange-300">
                    {expiringContractsWithin30Days.length} عقد نشط
                  </span>
                </h3>
                <p className="text-[11px] text-orange-200/85 mt-0.5">
                  توجد عقود نشطة قاربت مدة صلاحيتها على الانتهاء خلال الثلاثين يوماً القادمة — يرجى التواصل للتجديد أو الإغلاق.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('contracts')}
              className="px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0 self-start sm:self-auto bg-orange-500 hover:bg-orange-400 text-slate-950 shadow-md shadow-orange-500/20"
            >
              <span>مراجعة العقود وتجديدها</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-3.5">
            {expiringContractsWithin30Days.map((alert) => (
              <button
                key={alert.contractId}
                type="button"
                onClick={() => onNavigateTab('contracts')}
                className="text-right bg-slate-950/75 hover:bg-slate-950 border border-orange-500/45 hover:border-orange-400 rounded-xl p-3 transition flex flex-col justify-between gap-2"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-mono font-bold text-orange-400 tabular-nums">
                      {alert.contractNumber}
                    </span>
                    <span className="font-bold px-1.5 py-0.5 rounded tabular-nums bg-orange-500/20 text-orange-300 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {alert.daysRemaining === 0 ? 'ينتهي اليوم' : `متبقي ${alert.daysRemaining} يوم`}
                    </span>
                  </div>
                  <span className="text-xs font-bold text-white block truncate">{alert.clientName}</span>
                  <span className="text-[10px] text-slate-400 block truncate">
                    {getContractTypeArabicLabel(alert.contractType)} · {formatContractMoney(alert.contractTotal, alert.currency)}
                  </span>
                </div>
                <div className="flex items-center justify-between text-[10px] pt-1.5 border-t border-slate-800/70 font-mono tabular-nums">
                  <span className="text-slate-400">تاريخ نهاية العقد:</span>
                  <span className="text-orange-300 font-bold">{alert.expiryDate}</span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Daily Team Goals & Sales Target Tracker */}
      {onAddDailyGoal && onToggleDailyGoalStatus && onDeleteDailyGoal && (
        <DailyGoalsTracker
          goals={dailyGoals}
          suggestedAssignees={suggestedAssignees}
          onAddGoal={onAddDailyGoal}
          onToggleGoalStatus={onToggleDailyGoalStatus}
          onDeleteGoal={onDeleteDailyGoal}
        />
      )}

      {/* Interactive Contract Expiry & Solar Maintenance Calendar */}
      <DashboardCalendar
        savedContracts={savedContracts}
        tickets={tickets}
        onNavigateTab={onNavigateTab}
      />

      {/* Live Alerts & Operations Split Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Panel 1: Low Stock & Pending Checks */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-lg flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400" />
              تنبيهات المخزون والشيكات المستحقة
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab(lowStockItems.length > 0 ? 'inventory-low-stock' : 'inventory')}
              className="text-xs text-amber-400 hover:underline font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>إدارة المستودع</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-800/70 max-h-64 overflow-y-auto flex-1">
            {lowStockItems.slice(0, 4).map((item) => (
              <div
                key={item.id}
                onClick={() => onNavigateTab('inventory-low-stock')}
                className="flex items-center justify-between py-2.5 px-2 rounded-lg hover:bg-slate-800/40 cursor-pointer text-xs transition-colors"
              >
                <div className="min-w-0">
                  <span className="font-bold text-white block truncate">{item.name}</span>
                  <span className="text-[11px] text-slate-400">
                    {item.supplierName} · الحد الأدنى: {item.minLimit} {item.unit}
                  </span>
                </div>
                <span className="font-mono font-black text-red-400 tabular-nums shrink-0 mr-3">
                  متوفر {item.stockQty}
                </span>
              </div>
            ))}

            {[...pendingIncomingChecks, ...pendingOutgoingChecks].slice(0, 4).map((chk) => (
              <div
                key={chk.id}
                onClick={() => onNavigateTab('checks')}
                className="flex items-center justify-between py-2.5 px-2 rounded-lg hover:bg-slate-800/40 cursor-pointer text-xs transition-colors"
              >
                <div className="min-w-0">
                  <span className="font-bold text-white block truncate">
                    {chk.type === 'incoming' ? 'شيك وارد' : 'شيك صادر'} ({chk.checkNumber}) — {chk.drawerName}
                  </span>
                  <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                    {chk.dueDate} · {chk.bankName}
                  </span>
                </div>
                <span className="font-mono font-bold text-amber-400 tabular-nums shrink-0 mr-3">
                  {formatMoney(chk.amount)}
                </span>
              </div>
            ))}

            {lowStockItems.length === 0 && pendingIncomingChecks.length === 0 && pendingOutgoingChecks.length === 0 && (
              <div className="py-10 text-center text-xs text-emerald-400 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                لا توجد تنبيهات مخزون أو شيكات معلقة حالياً
              </div>
            )}
          </div>
        </div>

        {/* Panel 2: Active Projects & Partners Capital */}
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-lg flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-sky-400" />
              المشاريع النشطة ورأس مال الشركاء
            </h3>
            <button
              type="button"
              onClick={() => onNavigateTab('partners')}
              className="text-xs text-amber-400 hover:underline font-semibold flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <span>حسابات الشركاء</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-800/70 flex-1">
            {activeProjects.slice(0, 3).map((proj) => (
              <div
                key={proj.id}
                onClick={() => onNavigateTab('projects')}
                className="flex items-center justify-between py-2.5 px-2 rounded-lg hover:bg-slate-800/40 cursor-pointer text-xs transition-colors"
              >
                <div className="min-w-0">
                  <span className="font-bold text-white block truncate">{proj.projectName}</span>
                  <span className="text-[11px] text-slate-400">
                    {proj.clientName} · {proj.assignedEngineer}
                  </span>
                </div>
                <span className="font-mono font-bold text-sky-400 tabular-nums shrink-0 mr-3">
                  {formatMoney(proj.totalContractValue)}
                </span>
              </div>
            ))}
          </div>

          <div className="bg-slate-950/60 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400 font-medium">إجمالي رأس مال الشركاء الحالي</span>
              <span className="font-mono font-black text-emerald-400 tabular-nums">
                {formatMoney(totalCapital)}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {partners.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between bg-slate-900/90 rounded-lg px-2.5 py-1.5 text-[11px]"
                >
                  <span className="text-slate-200 font-medium truncate">
                    {p.name} ({p.sharePercentage}%)
                  </span>
                  <span className="font-mono text-amber-400 font-bold tabular-nums shrink-0 mr-2">
                    {formatMoney(p.investedCapital)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
