import React, { useMemo, useState } from 'react';
import {
  CheckRecord,
  Client,
  DailySale,
  ExpenseRecord,
  Invoice,
  JournalEntry,
  Partner,
  PartnerMovement,
  Product,
  Supplier,
  TechnicianPayroll,
} from '../types';
import { Landmark, FileSpreadsheet, Plus, TrendingUp, AlertTriangle, Search } from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';

interface FinancialsViewProps {
  journalEntries: JournalEntry[];
  clients?: Client[];
  suppliers?: Supplier[];
  products?: Product[];
  dailySales?: DailySale[];
  invoices?: Invoice[];
  expenses?: ExpenseRecord[];
  payrolls?: TechnicianPayroll[];
  checks?: CheckRecord[];
  partners?: Partner[];
  partnerMovements?: PartnerMovement[];
  onAddJournalEntry: (entry: JournalEntry) => void;
}

export const FinancialsView: React.FC<FinancialsViewProps> = ({
  journalEntries,
  clients = [],
  suppliers = [],
  products = [],
  dailySales = [],
  invoices = [],
  expenses = [],
  payrolls = [],
  checks = [],
  partners = [],
  partnerMovements = [],
  onAddJournalEntry,
}) => {
  const { settings, currencySymbol, formatMoney, convertToIls } = useAppSettings();
  const [showAddModal, setShowAddModal] = useState(false);
  const [journalSearch, setJournalSearch] = useState('');
  const [newEntry, setNewEntry] = useState({
    description: '',
    debitAccount: 'الصندوق الرئيسي (1110)',
    creditAccount: 'حساب الموردين (2110)',
    amount: 1000,
  });

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const entry: JournalEntry = {
      id: `je-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      description: newEntry.description,
      debitAccount: newEntry.debitAccount,
      creditAccount: newEntry.creditAccount,
      amount: convertToIls(Number(newEntry.amount) || 0),
    };
    onAddJournalEntry(entry);
    setShowAddModal(false);
    setNewEntry({
      description: '',
      debitAccount: 'الصندوق الرئيسي (1110)',
      creditAccount: 'حساب الموردين (2110)',
      amount: 1000,
    });
  };

  // Compute live Chart of Accounts balances from real ERP records
  const accounts = useMemo(() => {
    const validDailySales = dailySales.filter((s) => s.status !== 'canceled');
    const validInvoices = invoices.filter((i) => i.status !== 'canceled');
    const saleNumbers = new Set(validDailySales.map((s) => s.invoiceNumber.trim().toLowerCase()).filter(Boolean));
    const nonDupInvoices = validInvoices.filter((inv) => !saleNumbers.has(inv.invoiceNumber.trim().toLowerCase()));

    const cashDeposits = partnerMovements
      .filter((m) => m.type === 'capital_deposit' && m.fundAccount === 'cashbox')
      .reduce((s, m) => s + m.amount, 0);
    const bankDeposits = partnerMovements
      .filter((m) => m.type === 'capital_deposit' && m.fundAccount === 'bank')
      .reduce((s, m) => s + m.amount, 0);

    const cashWithdrawals = partnerMovements
      .filter(
        (m) =>
          (m.type === 'withdrawal' || m.type === 'profit_payout' || m.type === 'reimbursement') &&
          m.fundAccount === 'cashbox'
      )
      .reduce((s, m) => s + m.amount, 0);
    const bankWithdrawals = partnerMovements
      .filter(
        (m) =>
          (m.type === 'withdrawal' || m.type === 'profit_payout' || m.type === 'reimbursement') &&
          m.fundAccount === 'bank'
      )
      .reduce((s, m) => s + m.amount, 0);

    const cashSales = validDailySales
      .filter((s) => s.paymentMethod === 'cash' && s.status !== 'unpaid')
      .reduce((sum, s) => sum + s.amount, 0);
    const bankSales = validDailySales
      .filter((s) => s.paymentMethod === 'bank_transfer' && s.status !== 'unpaid')
      .reduce((sum, s) => sum + s.amount, 0);
    const paidInvoicesTotal = nonDupInvoices
      .filter((i) => i.status === 'paid')
      .reduce((sum, i) => sum + i.totalAmount, 0);

    const clearedInChecks = checks
      .filter((c) => c.type === 'incoming' && c.status === 'cleared')
      .reduce((s, c) => s + c.amount, 0);
    const clearedOutChecks = checks
      .filter((c) => c.type === 'outgoing' && c.status === 'cleared')
      .reduce((s, c) => s + c.amount, 0);

    const cashExpenses = expenses
      .filter((e) => e.paidSource === 'cashbox' || (!e.paidSource && e.paymentMethod === 'cash'))
      .reduce((s, e) => s + e.amount, 0);
    const bankExpenses = expenses
      .filter((e) => e.paidSource === 'bank' || (!e.paidSource && e.paymentMethod === 'bank_transfer'))
      .reduce((s, e) => s + e.amount, 0);
    const paidPayrolls = payrolls.filter((p) => p.status === 'paid').reduce((s, p) => s + p.amount, 0);

    const supplierCashOut = suppliers.reduce(
      (sum, sup) =>
        sum +
        (sup.transactions || [])
          .filter((tx) => tx.paymentMethod === 'cash' && (tx.type === 'payment' || tx.type === 'purchase'))
          .reduce((a, b) => a + b.amount, 0),
      0
    );
    const supplierBankOut = suppliers.reduce(
      (sum, sup) =>
        sum +
        (sup.transactions || [])
          .filter((tx) => tx.paymentMethod === 'bank_transfer' && (tx.type === 'payment' || tx.type === 'purchase'))
          .reduce((a, b) => a + b.amount, 0),
      0
    );

    const cashboxBalance = cashDeposits + cashSales - cashExpenses - paidPayrolls - cashWithdrawals - supplierCashOut;
    const bankBalance =
      bankDeposits + bankSales + paidInvoicesTotal + clearedInChecks - bankExpenses - clearedOutChecks - bankWithdrawals - supplierBankOut;

    const pendingIncomingChecks = checks
      .filter((c) => c.type === 'incoming' && c.status === 'pending')
      .reduce((s, c) => s + c.amount, 0);
    const pendingOutgoingChecks = checks
      .filter((c) => c.type === 'outgoing' && c.status === 'pending')
      .reduce((s, c) => s + c.amount, 0);

    const clientsReceivables = clients.reduce((s, c) => s + Math.max(0, c.balance), 0);
    const inventoryValue = products.reduce((s, p) => s + p.costPrice * p.stockQty, 0);
    const suppliersPayables = suppliers.reduce((s, sup) => s + Math.max(0, sup.balance), 0);
    const vatCollected =
      validDailySales.reduce((s, x) => s + x.tax, 0) + nonDupInvoices.reduce((s, i) => s + i.taxAmount, 0);
    const partnerCapital = partners.reduce((s, p) => s + p.investedCapital, 0);
    const totalRevenue =
      validDailySales.reduce((s, x) => s + x.amount, 0) + nonDupInvoices.reduce((s, i) => s + i.totalAmount, 0);
    const totalOperatingExpenses = expenses.reduce((s, e) => s + e.amount, 0) + paidPayrolls;

    return [
      { code: '1110', name: 'الصندوق الرئيسي (نقدية)', type: 'أصول متداولة', balanceIls: cashboxBalance },
      { code: '1120', name: 'الحساب البنكي (بنك فلسطين)', type: 'أصول متداولة', balanceIls: bankBalance },
      { code: '1130', name: 'أوراق القبض (شيكات واردة معلقة)', type: 'أصول متداولة', balanceIls: pendingIncomingChecks },
      { code: '1210', name: 'حساب العملاء (الذمم المدينة)', type: 'أصول متداولة', balanceIls: clientsReceivables },
      { code: '1310', name: 'مخزون المستودع والمعدات', type: 'أصول متداولة', balanceIls: inventoryValue },
      { code: '2110', name: 'حساب الموردين (الذمم الدائنة)', type: 'خصوم متداولة', balanceIls: suppliersPayables },
      { code: '2120', name: 'أوراق الدفع (شيكات صادرة معلقة)', type: 'خصوم متداولة', balanceIls: pendingOutgoingChecks },
      { code: '2210', name: 'ضريبة القيمة المضافة (VAT)', type: 'خصوم متداولة', balanceIls: vatCollected },
      { code: '3100', name: 'رأس مال الشركاء المسجل', type: 'حقوق ملكية', balanceIls: partnerCapital },
      { code: '4110', name: 'إيرادات عقود التركيب والمبيعات', type: 'إيرادات', balanceIls: totalRevenue },
      { code: '5100', name: 'المصاريف التشغيلية وأجور الفنيين', type: 'مصروفات', balanceIls: totalOperatingExpenses },
    ];
  }, [clients, suppliers, products, dailySales, invoices, expenses, payrolls, checks, partners, partnerMovements]);

  const filteredJournalEntries = useMemo(() => {
    const q = journalSearch.trim().toLowerCase();
    if (!q) return journalEntries;
    return journalEntries.filter(
      (je) =>
        je.description.toLowerCase().includes(q) ||
        je.debitAccount.toLowerCase().includes(q) ||
        je.creditAccount.toLowerCase().includes(q) ||
        je.date.includes(q)
    );
  }, [journalEntries, journalSearch]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Landmark className="w-6 h-6 text-amber-400" />
            الحسابات العامة وشجرة الحسابات الحية (General Ledger)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            أرصدة الحسابات تُحتسب مباشرة من المبيعات، المشتريات، الشيكات، المخزون، المصاريف، وقيود اليومية المزدوجة.
          </p>
        </div>
        <button
          onClick={() => setShowAddModal(true)}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 transition flex items-center gap-2"
        >
          <Plus className="w-5 h-5" />
          تسجيل قيد يومية جديد
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Chart of Accounts */}
        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-lg space-y-4">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-amber-400" /> شجرة الحسابات الحية (Chart of Accounts)
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs text-slate-300">
              <thead className="bg-slate-950 text-slate-400 uppercase">
                <tr>
                  <th className="p-3">الكود</th>
                  <th className="p-3">اسم الحساب</th>
                  <th className="p-3">التصنيف</th>
                  <th className="p-3">الرصيد الحي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {accounts.map((acc) => (
                  <tr key={acc.code} className="hover:bg-slate-800/40">
                    <td className="p-3 font-mono text-amber-400 font-bold">{acc.code}</td>
                    <td className="p-3 text-white font-medium">{acc.name}</td>
                    <td className="p-3 text-slate-400">{acc.type}</td>
                    <td
                      className={`p-3 font-mono font-bold tabular-nums ${
                        acc.balanceIls < 0 ? 'text-red-400' : 'text-white'
                      }`}
                    >
                      {formatMoney(acc.balanceIls)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Journal Entries */}
        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-lg space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-amber-400" /> قيود اليومية الأخيرة ({filteredJournalEntries.length})
            </h3>
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={journalSearch}
                onChange={(e) => setJournalSearch(e.target.value)}
                placeholder="بحث في القيود..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pr-8 pl-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>
          <div className="space-y-3 max-h-[430px] overflow-y-auto">
            {filteredJournalEntries.map((je) => (
              <div key={je.id} className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white">{je.description}</span>
                  <span className="text-slate-400 font-mono shrink-0">{je.date}</span>
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-800/80 text-[11px]">
                  <div>
                    <span className="text-slate-500 block">مدين (Debit):</span>
                    <span className="text-emerald-400 font-medium">{je.debitAccount}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">دائن (Credit):</span>
                    <span className="text-purple-400 font-medium">{je.creditAccount}</span>
                  </div>
                </div>
                <div className="text-left font-bold font-mono text-amber-400 text-sm tabular-nums">
                  {formatMoney(je.amount)}
                </div>
              </div>
            ))}
            {filteredJournalEntries.length === 0 && (
              <p className="text-center py-8 text-xs text-slate-500">لا توجد قيود مطابقة للبحث.</p>
            )}
          </div>
        </div>
      </div>

      {/* Add Journal Entry Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">تسجيل قيد يومية محاسبي</h3>
              <button onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-white">
                ✕
              </button>
            </div>

            <form onSubmit={handleAdd} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">وصف القيد (البيان)</label>
                <input
                  type="text"
                  required
                  value={newEntry.description}
                  onChange={(e) => setNewEntry({ ...newEntry, description: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                  placeholder="مثلاً: سداد دفعة للمورد جينكو سولار"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">الحساب المدين (Debit)</label>
                <select
                  value={newEntry.debitAccount}
                  onChange={(e) => setNewEntry({ ...newEntry, debitAccount: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                >
                  {accounts.map((a) => (
                    <option key={a.code} value={`${a.name} (${a.code})`}>
                      {a.name} ({a.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">الحساب الدائن (Credit)</label>
                <select
                  value={newEntry.creditAccount}
                  onChange={(e) => setNewEntry({ ...newEntry, creditAccount: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                >
                  {accounts.map((a) => (
                    <option key={a.code} value={`${a.name} (${a.code})`}>
                      {a.name} ({a.code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">المبلغ ({currencySymbol})</label>
                <input
                  type="number"
                  step="any"
                  required
                  value={newEntry.amount}
                  onChange={(e) => setNewEntry({ ...newEntry, amount: Number(e.target.value) })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none"
                />
                {settings.showPriceWarnings && newEntry.amount <= 0 && (
                  <p className="text-[10px] text-amber-400 mt-1 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> تنبيه: المبلغ صفري أو سالب
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold hover:bg-amber-400"
                >
                  حفظ القيد المحاسبي
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
