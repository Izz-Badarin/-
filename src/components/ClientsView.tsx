import React, { useMemo, useState } from 'react';
import {
  CheckRecord,
  Client,
  CustomerPricingTier,
  DailySale,
  Invoice,
  Project,
  SavedContract,
  SavedQuotation,
} from '../types';
import {
  Users,
  Plus,
  Phone,
  Mail,
  MapPin,
  Edit3,
  X,
  FileText,
  Printer,
  Search,
  MessageCircle,
  Download,
  FileSignature,
  Receipt,
  FolderOpen,
  AlertTriangle,
} from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import { RawafidLogo } from './RawafidLogo';
import { convertIlsToDisplay } from '../utils/settings';
import { COMPANY_INFO, CONTRACT_CURRENCY_META } from '../mockData';
import {
  getEffectiveQuotationStatus,
  QUOTATION_STATUS_META,
  resolveQuotationFinancials,
} from '../services/quotationWorkflow';
import { recalculateContractMilestonesAndSummary } from '../utils/contractCalculator';

interface ClientsViewProps {
  clients: Client[];
  invoices: Invoice[];
  dailySales?: DailySale[];
  projects?: Project[];
  checks?: CheckRecord[];
  savedContracts?: SavedContract[];
  savedQuotations?: SavedQuotation[];
  onAddClient: (client: Client) => void;
  onUpdateClient: (client: Client) => void;
}

const CLIENT_PRICING_TIER_LABELS: Record<CustomerPricingTier, string> = {
  retail: 'تجزئة (قياسي)',
  contractor: 'مقاول / فني',
  wholesale: 'جملة / تاجر',
  large_project: 'مشاريع كبرى',
  repeat: 'عميل متكرر',
};

interface ClientStatementLine {
  id: string;
  ref: string;
  source: string;
  date: string;
  description: string;
  statusLabel: string;
  isPaid: boolean;
  debitIls: number;
  creditIls: number;
  runningBalanceIls: number;
}

export const ClientsView: React.FC<ClientsViewProps> = ({
  clients,
  invoices,
  dailySales = [],
  projects = [],
  checks = [],
  savedContracts = [],
  savedQuotations = [],
  onAddClient,
  onUpdateClient,
}) => {
  const { settings, currencySymbol, formatMoney, convertFromIls, convertToIls } = useAppSettings();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [statementClient, setStatementClient] = useState<Client | null>(null);
  const [profileClient, setProfileClient] = useState<Client | null>(null);
  const [profileTab, setProfileTab] = useState<'contracts' | 'quotations'>('contracts');
  const [formError, setFormError] = useState<string | null>(null);
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | Client['clientType']>('all');
  const [stmtFromDate, setStmtFromDate] = useState('');
  const [stmtToDate, setStmtToDate] = useState('');

  const filteredClients = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return clients.filter((c) => {
      const matchType = typeFilter === 'all' || c.clientType === typeFilter;
      const matchQuery =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q);
      return matchType && matchQuery;
    });
  }, [clients, searchTerm, typeFilter]);

  const totalReceivables = clients.reduce((s, c) => s + Math.max(0, c.balance), 0);

  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    taxNumber: '',
    notes: '',
    balance: 0,
    clientType: 'commercial' as Client['clientType'],
    pricingTier: 'retail' as CustomerPricingTier,
    customDiscountPercent: 0,
  });

  const handleOpenAdd = () => {
    setEditingClient(null);
    setFormError(null);
    setFormData({
      name: '',
      phone: '',
      email: '',
      address: '',
      taxNumber: '',
      notes: '',
      balance: 0,
      clientType: 'commercial',
      pricingTier: 'retail',
      customDiscountPercent: 0,
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (client: Client) => {
    setEditingClient(client);
    setFormError(null);
    setFormData({
      name: client.name,
      phone: client.phone,
      email: client.email,
      address: client.address,
      taxNumber: client.taxNumber || '',
      notes: client.notes || '',
      balance: convertFromIls(client.balance),
      clientType: client.clientType,
      pricingTier: client.pricingTier || 'retail',
      customDiscountPercent: client.customDiscountPercent || 0,
    });
    setIsModalOpen(true);
  };

  const normalizePhoneDigits = (raw: string) => raw.replace(/\D+/g, '').slice(-9);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formData.name.trim();
    const cleanPhone = formData.phone.trim();
    if (!cleanName) {
      setFormError('يرجى إدخال اسم الزبون.');
      return;
    }

    const phoneDigits = normalizePhoneDigits(cleanPhone);
    const duplicate = clients.find((c) => {
      if (editingClient && c.id === editingClient.id) return false;
      const sameName = c.name.trim().toLowerCase() === cleanName.toLowerCase();
      const samePhone = Boolean(phoneDigits) && normalizePhoneDigits(c.phone || '') === phoneDigits;
      return sameName || samePhone;
    });
    if (duplicate) {
      setFormError(
        `يوجد زبون مسجل مسبقاً بنفس الاسم أو رقم الهاتف (${duplicate.name} — ${duplicate.phone || 'بدون هاتف'}).`
      );
      return;
    }

    const balanceIls = convertToIls(Number(formData.balance) || 0);
    const customDisc = Math.max(0, Math.min(60, Number(formData.customDiscountPercent) || 0));
    if (editingClient) {
      onUpdateClient({
        ...editingClient,
        name: cleanName,
        phone: cleanPhone,
        email: formData.email.trim(),
        address: formData.address.trim(),
        taxNumber: formData.taxNumber.trim() || undefined,
        notes: formData.notes.trim() || undefined,
        balance: balanceIls,
        clientType: formData.clientType,
        pricingTier: formData.pricingTier,
        customDiscountPercent: customDisc > 0 ? customDisc : undefined,
      });
    } else {
      const newClient: Client = {
        id: `cli-${Date.now()}`,
        name: cleanName,
        phone: cleanPhone,
        email: formData.email.trim(),
        address: formData.address.trim(),
        taxNumber: formData.taxNumber.trim() || undefined,
        notes: formData.notes.trim() || undefined,
        balance: balanceIls,
        clientType: formData.clientType,
        pricingTier: formData.pricingTier,
        customDiscountPercent: customDisc > 0 ? customDisc : undefined,
      };
      onAddClient(newClient);
    }
    setFormError(null);
    setIsModalOpen(false);
  };

  const matchesClient = (recordClientId: string | undefined, recordName: string, client: Client) => {
    if (recordClientId && recordClientId === client.id) return true;
    return recordName.trim().toLowerCase() === client.name.trim().toLowerCase();
  };

  const clientActivityById = useMemo(() => {
    const map = new Map<
      string,
      { contracts: SavedContract[]; quotations: SavedQuotation[]; overdueCount: number }
    >();
    clients.forEach((client) => {
      const clientContracts = savedContracts.filter((sc) =>
        matchesClient(sc.state.clientId, sc.state.clientName, client)
      );
      const clientQuotations = savedQuotations.filter((q) =>
        matchesClient(q.clientId, q.clientName, client)
      );
      const overdueCount = clientContracts.reduce(
        (sum, sc) => sum + recalculateContractMilestonesAndSummary(sc.state).overdueCount,
        0
      );
      map.set(client.id, {
        contracts: clientContracts,
        quotations: clientQuotations,
        overdueCount,
      });
    });
    return map;
  }, [clients, savedContracts, savedQuotations]);

  const statementSummary = useMemo(() => {
    if (!statementClient) {
      return { lines: [] as ClientStatementLine[], totalDebitIls: 0, totalCreditIls: 0 };
    }

    const validClientSales = dailySales.filter(
      (s) => s.status !== 'canceled' && matchesClient(s.clientId, s.clientName, statementClient)
    );
    const saleRefSet = new Set(
      validClientSales.map((s) => s.invoiceNumber.trim().toLowerCase()).filter(Boolean)
    );

    const invLines: Omit<ClientStatementLine, 'runningBalanceIls'>[] = invoices
      .filter(
        (inv) =>
          inv.status !== 'canceled' &&
          !saleRefSet.has(inv.invoiceNumber.trim().toLowerCase()) &&
          matchesClient(inv.clientId, inv.clientName, statementClient)
      )
      .map((inv) => ({
        id: `inv-${inv.id}`,
        ref: inv.invoiceNumber,
        source: 'فاتورة مبيعات',
        date: inv.issueDate,
        description: inv.notes?.trim() || `فاتورة رقم ${inv.invoiceNumber}`,
        statusLabel:
          inv.status === 'paid' ? 'مدفوعة' : inv.status === 'partial' ? 'مدفوعة جزئياً' : 'غير مدفوعة',
        isPaid: inv.status === 'paid',
        debitIls: inv.totalAmount,
        creditIls: inv.status === 'paid' ? inv.totalAmount : 0,
      }));

    const saleLines: Omit<ClientStatementLine, 'runningBalanceIls'>[] = validClientSales.map((s) => ({
      id: `sale-${s.id}`,
      ref: s.invoiceNumber,
      source:
        s.paymentMethod === 'credit'
          ? 'مبيع آجل (ذمم)'
          : s.paymentMethod === 'bank_transfer'
            ? 'مبيع بتحويل بنكي'
            : s.paymentMethod === 'check'
              ? 'مبيع بشيك'
              : 'مبيع نقدي',
      date: s.date,
      description: s.projectName || `عملية بيع ${s.invoiceNumber}`,
      statusLabel: s.status === 'paid' ? 'محصّلة' : s.status === 'partial' ? 'جزئية' : 'آجل / معلقة',
      isPaid: s.status === 'paid',
      debitIls: s.amount,
      creditIls: s.status === 'paid' ? s.amount : 0,
    }));

    const milestoneLines: Omit<ClientStatementLine, 'runningBalanceIls'>[] = [];
    projects
      .filter(
        (pr) =>
          pr.status !== 'canceled' &&
          matchesClient(pr.clientId, pr.clientName, statementClient)
      )
      .forEach((pr) => {
        (pr.milestones || [])
          .filter((ms) => ms.status === 'paid' && ms.amount > 0)
          .forEach((ms) => {
            milestoneLines.push({
              id: `ms-${pr.id}-${ms.id}`,
              ref: pr.projectName.slice(0, 24),
              source: 'دفعة مشروع محصلة',
              date: ms.dueDate || pr.startDate,
              description: `${pr.projectName} — ${ms.title}`,
              statusLabel: 'محصّلة',
              isPaid: true,
              debitIls: 0,
              creditIls: ms.amount,
            });
          });
      });

    const checkLines: Omit<ClientStatementLine, 'runningBalanceIls'>[] = checks
      .filter(
        (ck) =>
          ck.type === 'incoming' &&
          ck.status !== 'canceled' &&
          ck.status !== 'bounced' &&
          matchesClient(ck.clientId, ck.drawerName, statementClient)
      )
      .map((ck) => ({
        id: `chk-${ck.id}`,
        ref: ck.checkNumber,
        source: `شيك وارد (${ck.bankName})`,
        date: ck.dueDate,
        description: ck.notes?.trim() || `شيك رقم ${ck.checkNumber} — ${ck.bankName}`,
        statusLabel: ck.status === 'cleared' ? 'شيك مصروف' : 'برسم التحصيل',
        isPaid: ck.status === 'cleared',
        debitIls: 0,
        creditIls: ck.status === 'cleared' ? ck.amount : 0,
      }));

    const combined = [...invLines, ...saleLines, ...milestoneLines, ...checkLines]
      .filter((row) => {
        if (stmtFromDate && row.date < stmtFromDate) return false;
        if (stmtToDate && row.date > stmtToDate) return false;
        return true;
      })
      .sort((a, b) => a.date.localeCompare(b.date));

    let running = 0;
    let totalDebitIls = 0;
    let totalCreditIls = 0;
    const withRunning: ClientStatementLine[] = combined.map((line) => {
      totalDebitIls += line.debitIls;
      totalCreditIls += line.creditIls;
      running += line.debitIls - line.creditIls;
      return {
        ...line,
        runningBalanceIls: running,
      };
    });

    return {
      lines: withRunning,
      totalDebitIls,
      totalCreditIls,
    };
  }, [statementClient, invoices, dailySales, projects, checks, stmtFromDate, stmtToDate]);

  const handleExportClientStatementCsv = () => {
    if (!statementClient) return;
    const headers = [
      'التاريخ',
      'المرجع',
      'النوع',
      'البيان',
      'الحالة',
      `عليه / فواتير (${currencySymbol})`,
      `له / مدفوعات (${currencySymbol})`,
      `الرصيد التراكمي (${currencySymbol})`,
    ];
    const escapeCell = (val: string | number) => {
      const s = String(val ?? '');
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const rows = statementSummary.lines.map((line) => [
      line.date,
      line.ref,
      line.source,
      line.description,
      line.statusLabel,
      convertIlsToDisplay(line.debitIls, settings),
      convertIlsToDisplay(line.creditIls, settings),
      convertIlsToDisplay(line.runningBalanceIls, settings),
    ]);
    const csv = `\uFEFF${[headers, ...rows].map((r) => r.map(escapeCell).join(',')).join('\r\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `كشف_حساب_عميل_${statementClient.name.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const m0 = settings.managers[0] || COMPANY_INFO.managers[0];
  const m1 = settings.managers[1] || COMPANY_INFO.managers[1];

  return (
    <div className="space-y-6">
      <div className={statementClient ? 'no-print space-y-6' : 'space-y-6'}>
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <Users className="w-6 h-6 text-amber-400" />
              إدارة الزبائن وكشوفات الحسابات (Clients &amp; Statement of Accounts)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {clients.length} عميل مسجل • إجمالي الذمم المستحقة التحصيل:{' '}
              <span className="font-mono font-bold text-amber-400 tabular-nums">{formatMoney(totalReceivables)}</span>
            </p>
          </div>
          <button
            onClick={handleOpenAdd}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 transition flex items-center gap-2"
          >
            <Plus className="w-5 h-5" />
            إضافة زبون جديد
          </button>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-col sm:flex-row gap-3 bg-slate-900/80 p-3.5 rounded-2xl border border-slate-800">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="بحث باسم الزبون، رقم الهاتف، أو العنوان..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl pr-9 pl-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | Client['clientType'])}
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
          >
            <option value="all">جميع التصنيفات ({clients.length})</option>
            <option value="commercial">تجاري</option>
            <option value="residential">سكني</option>
            <option value="industrial">صناعي / زراعي</option>
          </select>
        </div>

        {/* Clients Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredClients.map((client) => {
            const isDebt = client.balance > 0;
            const isCredit = client.balance < 0;

            return (
              <div
                key={client.id}
                className="bg-slate-900/90 rounded-2xl border border-slate-800 p-5 shadow-lg flex flex-col justify-between hover:border-amber-500/40 transition"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-amber-400">
                          {client.clientType === 'commercial'
                            ? 'تجاري'
                            : client.clientType === 'residential'
                              ? 'سكني'
                              : 'صناعي / زراعي'}
                        </span>
                        {client.pricingTier && client.pricingTier !== 'retail' && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300">
                            {CLIENT_PRICING_TIER_LABELS[client.pricingTier]}
                          </span>
                        )}
                        {typeof client.customDiscountPercent === 'number' && client.customDiscountPercent > 0 && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono">
                            خصم {client.customDiscountPercent}%
                          </span>
                        )}
                      </div>
                      <h3 className="font-bold text-white text-base mt-1">{client.name}</h3>
                    </div>
                    <button
                      onClick={() => handleOpenEdit(client)}
                      className="p-2 rounded-lg bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 transition"
                      title="تعديل بيانات الزبون"
                    >
                      <Edit3 className="w-4 h-4 text-amber-400" />
                    </button>
                  </div>

                  <div className="space-y-1.5 text-xs text-slate-300 pt-2 border-t border-slate-800">
                    <p className="flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-amber-400" /> {client.phone || '—'}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-amber-400" /> {client.email || '—'}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-amber-400" /> {client.address || '—'}
                    </p>
                  </div>

                  <div
                    className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
                      isDebt
                        ? 'bg-red-950/30 border-red-500/30 text-red-400'
                        : isCredit
                          ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-400'
                          : 'bg-slate-950/50 border-slate-800 text-slate-400'
                    }`}
                  >
                    <span>حالة الرصيد:</span>
                    <span className="font-bold font-mono text-sm tabular-nums">
                      {isDebt
                        ? `عليه دين: ${formatMoney(client.balance)}`
                        : isCredit
                          ? `له رصيد (دائن): ${formatMoney(Math.abs(client.balance))}`
                          : 'الحساب خالص (صفر)'}
                    </span>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between gap-2 flex-wrap">
                  {(() => {
                    const act = clientActivityById.get(client.id);
                    const cCount = act?.contracts.length || 0;
                    const qCount = act?.quotations.length || 0;
                    const overdue = act?.overdueCount || 0;
                    return (
                      <button
                        type="button"
                        onClick={() => {
                          setProfileTab(cCount > 0 ? 'contracts' : 'quotations');
                          setProfileClient(client);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-sky-300 text-xs font-bold transition flex items-center gap-1.5"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>
                          الملف ({cCount} عقد · {qCount} عرض)
                        </span>
                        {overdue > 0 && (
                          <span className="text-rose-300 font-black">· {overdue} متأخرة</span>
                        )}
                      </button>
                    );
                  })()}
                  <button
                    onClick={() => {
                      setStmtFromDate('');
                      setStmtToDate('');
                      setStatementClient(client);
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-slate-800 text-amber-400 hover:bg-slate-700 text-xs font-medium transition flex items-center gap-1.5"
                  >
                    <FileText className="w-3.5 h-3.5" /> كشف حساب
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Official Bilingual Al-Rawafid Client Statement Modal */}
      {statementClient && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto print:static print:inset-auto print:bg-white print:p-0 print:block">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl p-6 space-y-5 print:max-w-none print:max-h-none print:overflow-visible print:bg-white print:text-slate-950 print:border-0 print:shadow-none print:rounded-none print:p-3">
            {/* Official Bilingual Company & Client Letterhead */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b-2 border-slate-800 print:border-[#06294e] pb-4 gap-4">
              <div className="flex items-center gap-3">
                <div className="bg-white rounded-xl p-1.5 border border-slate-200 shrink-0">
                  <RawafidLogo variant="full" width={90} height={60} customSrc={settings.logoDataUrl || undefined} />
                </div>
                <div>
                  <span className="text-xs text-amber-400 print:text-[#f37021] font-extrabold block">
                    كشف حساب عميل معتمد (Statement of Account) — {settings.companyNameAr}
                  </span>
                  <h3 className="text-xl font-black text-white print:text-[#06294e]">{statementClient.name}</h3>
                  <p className="text-xs text-slate-400 print:text-slate-600 mt-0.5">
                    {statementClient.address || '—'} · هاتف: {statementClient.phone || '—'}
                    {statementClient.email ? ` · بريد: ${statementClient.email}` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="text-left text-[11px] text-slate-400 print:text-slate-600 hidden sm:block" dir="ltr">
                  <div className="font-black text-slate-200 print:text-[#06294e]">{settings.companyNameEn}</div>
                  <div>{settings.locationEn}</div>
                  <div>Date: {new Date().toISOString().split('T')[0]}</div>
                </div>
                <button
                  onClick={() => setStatementClient(null)}
                  className="no-print p-2 rounded-xl bg-slate-800 text-slate-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Summary KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-slate-950/70 print:bg-slate-50 p-3.5 rounded-xl border border-slate-800 print:border-slate-300 text-xs">
                <span className="text-slate-400 print:text-slate-600 block">إجمالي الفواتير والمبيعات (عليه / مدين)</span>
                <strong className="text-lg font-black font-mono tabular-nums text-sky-400 print:text-sky-800">
                  {formatMoney(statementSummary.totalDebitIls)}
                </strong>
              </div>
              <div className="bg-slate-950/70 print:bg-slate-50 p-3.5 rounded-xl border border-slate-800 print:border-slate-300 text-xs">
                <span className="text-slate-400 print:text-slate-600 block">إجمالي الدفعات والشيكات المصروفة (له / دائن)</span>
                <strong className="text-lg font-black font-mono tabular-nums text-emerald-400 print:text-emerald-800">
                  {formatMoney(statementSummary.totalCreditIls)}
                </strong>
              </div>
              <div className="bg-amber-500/10 print:bg-amber-50 p-3.5 rounded-xl border border-amber-500/30 print:border-amber-400 text-xs">
                <span className="text-amber-400 print:text-amber-800 block">الرصيد الصافي المسجل بالنظام</span>
                <strong className="text-lg font-black font-mono tabular-nums text-amber-400 print:text-amber-900">
                  {formatMoney(statementClient.balance)}
                </strong>
              </div>
            </div>

            {/* Filter & Export Actions */}
            <div className="no-print flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-400 font-semibold">الفترة:</span>
                <input
                  type="date"
                  value={stmtFromDate}
                  onChange={(e) => setStmtFromDate(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white font-mono"
                />
                <span className="text-slate-500">إلى</span>
                <input
                  type="date"
                  value={stmtToDate}
                  onChange={(e) => setStmtToDate(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white font-mono"
                />
                {(stmtFromDate || stmtToDate) && (
                  <button
                    type="button"
                    onClick={() => {
                      setStmtFromDate('');
                      setStmtToDate('');
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-300"
                  >
                    الكل
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportClientStatementCsv}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 text-amber-400 border border-slate-700 text-xs font-bold hover:bg-slate-700 transition flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" /> تصدير CSV
                </button>
                {buildWhatsAppUrl(
                  statementClient.phone,
                  `السلام عليكم ${statementClient.name}، نرسل لكم خلاصة كشف حسابكم لدى ${settings.companyNameAr}.\nإجمالي الفواتير: ${formatMoney(statementSummary.totalDebitIls)}\nإجمالي التحصيلات: ${formatMoney(statementSummary.totalCreditIls)}\nالرصيد الجاري: ${formatMoney(statementClient.balance)}`
                ) && (
                  <a
                    href={buildWhatsAppUrl(
                      statementClient.phone,
                      `السلام عليكم ${statementClient.name}، نرسل لكم خلاصة كشف حسابكم لدى ${settings.companyNameAr}.\nإجمالي الفواتير: ${formatMoney(statementSummary.totalDebitIls)}\nإجمالي التحصيلات: ${formatMoney(statementSummary.totalCreditIls)}\nالرصيد الجاري: ${formatMoney(statementClient.balance)}`
                    )!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-500 transition flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-4 h-4" /> واتساب
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-black hover:bg-amber-400 transition flex items-center gap-1.5"
                >
                  <Printer className="w-4 h-4" /> طباعة الكشف الرسمي
                </button>
              </div>
            </div>

            {/* Chronological Ledger Table */}
            <div className="overflow-x-auto border border-slate-800 print:border-slate-300 rounded-xl">
              <table className="w-full text-right text-xs text-slate-300 print:text-slate-900">
                <thead className="bg-slate-950 print:bg-slate-100 text-slate-400 print:text-slate-700 border-b border-slate-800 print:border-slate-300">
                  <tr>
                    <th className="p-3">التاريخ</th>
                    <th className="p-3">المرجع</th>
                    <th className="p-3">المصدر والبيان</th>
                    <th className="p-3">الحالة</th>
                    <th className="p-3 text-left">عليه / فواتير</th>
                    <th className="p-3 text-left">له / مدفوعات</th>
                    <th className="p-3 text-left">الرصيد التراكمي</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 print:divide-slate-300">
                  {statementSummary.lines.length > 0 ? (
                    statementSummary.lines.map((line) => (
                      <tr key={line.id} className="hover:bg-slate-800/40 print:hover:bg-transparent">
                        <td className="p-3 font-mono text-slate-400 print:text-slate-700 whitespace-nowrap tabular-nums">
                          {line.date}
                        </td>
                        <td className="p-3 font-mono text-amber-400 print:text-slate-900 font-bold whitespace-nowrap">
                          {line.ref}
                        </td>
                        <td className="p-3">
                          <div className="font-bold text-white print:text-slate-950">{line.source}</div>
                          <div className="text-[10px] text-slate-400 print:text-slate-600">{line.description}</div>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <span
                            className={`text-[11px] font-bold ${
                              line.isPaid
                                ? 'text-emerald-400 print:text-emerald-800'
                                : 'text-amber-400 print:text-amber-800'
                            }`}
                          >
                            {line.statusLabel}
                          </span>
                        </td>
                        <td className="p-3 text-left font-mono tabular-nums font-bold text-sky-400 print:text-sky-800">
                          {line.debitIls > 0 ? formatMoney(line.debitIls) : '—'}
                        </td>
                        <td className="p-3 text-left font-mono tabular-nums font-bold text-emerald-400 print:text-emerald-800">
                          {line.creditIls > 0 ? formatMoney(line.creditIls) : '—'}
                        </td>
                        <td className="p-3 text-left font-mono tabular-nums font-black text-amber-300 print:text-slate-950">
                          {formatMoney(line.runningBalanceIls)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="text-center py-8 text-slate-400">
                        لا توجد فواتير أو دفعات مسجلة لهذا العميل ضمن الفترة المحددة.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Official Dual Signatures Footer */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-slate-800 print:border-slate-300 text-xs">
              <div className="border border-slate-800 print:border-slate-300 rounded-xl p-3 bg-slate-950/60 print:bg-slate-50 min-h-[76px]">
                <div className="font-extrabold text-white print:text-slate-950 mb-1">
                  اعتماد المحاسب / الإدارة المالية — {settings.companyNameAr}
                </div>
                <div className="text-[11px] text-slate-400 print:text-slate-600">
                  الاسم والتوقيع: ........................................
                  {m0 ? ` (${m0.name}${m1 ? ` / ${m1.name}` : ''})` : ''}
                </div>
              </div>
              <div className="border border-slate-800 print:border-slate-300 rounded-xl p-3 bg-slate-950/60 print:bg-slate-50 min-h-[76px]">
                <div className="font-extrabold text-white print:text-slate-950 mb-1">
                  مصادقة وتوقيع العميل ({statementClient.name})
                </div>
                <div className="text-[11px] text-slate-400 print:text-slate-600">
                  التاريخ والتوقيع / الختم: ........................................
                </div>
              </div>
            </div>

            <div className="no-print flex justify-end pt-1">
              <button
                onClick={() => setStatementClient(null)}
                className="px-5 py-2 rounded-xl bg-slate-800 text-white text-xs font-medium"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Client Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">
                {editingClient ? 'تعديل بيانات الزبون' : 'إضافة زبون جديد'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white">
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم الزبون / الشركة</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="اسم الزبون"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">رقم الهاتف</label>
                  <input
                    type="text"
                    required
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    placeholder="059xxxxxxx"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">تصنيف الزبون</label>
                  <select
                    value={formData.clientType}
                    onChange={(e) => setFormData({ ...formData, clientType: e.target.value as Client['clientType'] })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="commercial">تجاري</option>
                    <option value="residential">سكني</option>
                    <option value="industrial">صناعي / زراعي</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">البريد الإلكتروني (اختياري)</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    placeholder="client@example.com"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الرصيد / الدين ({currencySymbol})</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={formData.balance}
                    onChange={(e) => setFormData({ ...formData, balance: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                    placeholder="موجب (عليه) أو سالب (له)"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    الموجب = دين عليه، السالب = رصيد له (دفعة مقدمة).
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">العنوان والمدينة</label>
                <input
                  type="text"
                  required
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="المدينة - الحي"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">شريحة التسعير (Pricing Tier)</label>
                  <select
                    value={formData.pricingTier}
                    onChange={(e) =>
                      setFormData({ ...formData, pricingTier: e.target.value as CustomerPricingTier })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    {(Object.keys(CLIENT_PRICING_TIER_LABELS) as CustomerPricingTier[]).map((tierKey) => (
                      <option key={tierKey} value={tierKey}>
                        {CLIENT_PRICING_TIER_LABELS[tierKey]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">نسبة خصم مخصصة (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    step="0.5"
                    value={formData.customDiscountPercent}
                    onChange={(e) =>
                      setFormData({ ...formData, customDiscountPercent: Number(e.target.value) })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-emerald-300 font-mono"
                    placeholder="0"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الرقم الضريبي / المشتغل (اختياري)</label>
                  <input
                    type="text"
                    value={formData.taxNumber}
                    onChange={(e) => setFormData({ ...formData, taxNumber: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                    placeholder="رقم المشتغل / الهوية"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">ملاحظات العميل (اختياري)</label>
                  <input
                    type="text"
                    value={formData.notes}
                    onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    placeholder="ملاحظات إدارية أو تفضيلات..."
                  />
                </div>
              </div>

              {formError && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-200 px-3 py-2 text-[11px] font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold hover:bg-amber-400"
                >
                  حفظ البيانات
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Client Profile Drawer/Modal (Quotations + Contracts & Payments History) */}
      {profileClient && (() => {
        const act = clientActivityById.get(profileClient.id) || {
          contracts: [],
          quotations: [],
          overdueCount: 0,
        };
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto no-print">
            <div className="bg-slate-900 border border-sky-500/35 rounded-2xl max-w-3xl w-full max-h-[88vh] overflow-y-auto shadow-2xl p-6 space-y-4">
              <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
                <div>
                  <span className="text-[11px] font-bold text-sky-300">ملف العميل الشامل والسجل التجاري</span>
                  <h3 className="text-xl font-black text-white">{profileClient.name}</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {profileClient.phone || '—'} · {profileClient.address || '—'}
                    {profileClient.taxNumber ? ` · ضريبي: ${profileClient.taxNumber}` : ''}
                  </p>
                  {profileClient.notes && (
                    <p className="text-xs text-amber-300 mt-1">{profileClient.notes}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setProfileClient(null)}
                  className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs">
                  <button
                    type="button"
                    onClick={() => setProfileTab('contracts')}
                    className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 ${
                      profileTab === 'contracts'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <FileSignature className="w-3.5 h-3.5" />
                    العقود والدفعات ({act.contracts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setProfileTab('quotations')}
                    className={`px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 ${
                      profileTab === 'quotations'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    عروض الأسعار ({act.quotations.length})
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const c = profileClient;
                    setProfileClient(null);
                    setStmtFromDate('');
                    setStmtToDate('');
                    setStatementClient(c);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-bold flex items-center gap-1.5"
                >
                  <FileText className="w-3.5 h-3.5" />
                  فتح كشف الحساب المالي
                </button>
              </div>

              {profileTab === 'contracts' ? (
                act.contracts.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400 bg-slate-950/60 rounded-xl border border-slate-800">
                    لا توجد عقود مسجلة لهذا العميل حتى الآن.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {act.contracts.map((sc) => {
                      const paySummary = recalculateContractMilestonesAndSummary(sc.state);
                      const curSym = CONTRACT_CURRENCY_META[sc.state.currency || 'ILS']?.symbol || '₪';
                      return (
                        <div
                          key={sc.id}
                          className="bg-slate-950/75 border border-slate-800 rounded-xl p-3.5 text-xs space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="font-mono font-black text-amber-300">{sc.state.contractNumber}</span>
                            <span className="text-slate-400 font-mono">{sc.state.contractDate}</span>
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                            <div className="bg-slate-900 rounded-lg p-2 border border-slate-800">
                              <span className="text-slate-400 block">قيمة العقد</span>
                              <strong className="font-mono text-white tabular-nums">
                                {paySummary.contractTotal.toLocaleString()} {curSym}
                              </strong>
                            </div>
                            <div className="bg-slate-900 rounded-lg p-2 border border-slate-800">
                              <span className="text-slate-400 block">المدفوع</span>
                              <strong className="font-mono text-emerald-400 tabular-nums">
                                {paySummary.paidAmount.toLocaleString()} {curSym}
                              </strong>
                            </div>
                            <div className="bg-slate-900 rounded-lg p-2 border border-slate-800">
                              <span className="text-slate-400 block">المتبقي</span>
                              <strong className="font-mono text-amber-300 tabular-nums">
                                {paySummary.remainingBalance.toLocaleString()} {curSym}
                              </strong>
                            </div>
                          </div>
                          {paySummary.overdueCount > 0 && (
                            <div className="text-[11px] text-rose-300 font-bold">
                              تنبيه: {paySummary.overdueCount} دفعات متأخرة بإجمالي{' '}
                              {paySummary.overdueAmount.toLocaleString()} {curSym}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )
              ) : act.quotations.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400 bg-slate-950/60 rounded-xl border border-slate-800">
                  لا توجد عروض أسعار مسجلة لهذا العميل حتى الآن.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {act.quotations.map((q) => {
                    const effStatus = getEffectiveQuotationStatus(q);
                    const meta = QUOTATION_STATUS_META[effStatus];
                    return (
                      <div
                        key={q.id}
                        className="bg-slate-950/75 border border-slate-800 rounded-xl p-3.5 text-xs flex items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-black text-sky-300">{q.quotationNumber}</span>
                            <span className="text-slate-400 font-mono">{q.date}</span>
                          </div>
                          <div className="text-white font-bold mt-0.5">{q.projectName || 'عرض سعر نظام شمسي'}</div>
                        </div>
                        <div className="text-left space-y-1">
                          <div className="font-mono font-black text-emerald-400 tabular-nums">
                            {formatMoney(resolveQuotationFinancials(q, settings.vatRate ?? 16).finalTotal)}
                          </div>
                          <span className="inline-block px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-[10px] font-bold">
                            {meta.label}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
};

