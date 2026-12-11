import React, { useState } from 'react';
import { ExpenseRecord, Partner } from '../types';
import { ReceiptText, Plus, Calendar, DollarSign, UserCheck, AlertTriangle, X, Wallet } from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';

interface DailyExpensesViewProps {
  expenses: ExpenseRecord[];
  partners?: Partner[];
  onAddExpense: (exp: ExpenseRecord) => void;
}

export const DailyExpensesView: React.FC<DailyExpensesViewProps> = ({
  expenses,
  partners = [],
  onAddExpense,
}) => {
  const { settings, currencySymbol, formatMoney, convertFromIls, convertToIls } = useAppSettings();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  const [newExp, setNewExp] = useState({
    date: new Date().toISOString().split('T')[0],
    category: 'transport' as ExpenseRecord['category'],
    amountDisplay: convertFromIls(100),
    description: '',
    paidSource: 'cashbox' as 'cashbox' | 'bank' | 'partner',
    paidByPartnerId: partners[0]?.id || '',
    recordedBy: partners[0]?.name || 'م. عز الدين بدارين',
  });

  const categories = [
    { id: 'all', label: 'جميع المصاريف' },
    { id: 'transport', label: 'نقل وشحن' },
    { id: 'tools', label: 'أدوات ومعدات تركيب' },
    { id: 'fuel', label: 'وقود وسيارات' },
    { id: 'salaries', label: 'أجور وروزنامة عمال' },
    { id: 'office', label: 'مصاريف مكتبية وضيافة' },
    { id: 'maintenance', label: 'صيانة أدوات' },
  ];

  const filteredExpenses = expenses.filter((e) => selectedCategory === 'all' || e.category === selectedCategory);
  const totalExpenses = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const matchedPartner =
      newExp.paidSource === 'partner' ? partners.find((p) => p.id === newExp.paidByPartnerId) : undefined;

    const record: ExpenseRecord = {
      id: `exp-${Date.now()}`,
      date: newExp.date,
      category: newExp.category,
      amount: convertToIls(Number(newExp.amountDisplay)),
      description: newExp.description,
      paymentMethod: newExp.paidSource === 'bank' ? 'bank_transfer' : 'cash',
      paidSource: newExp.paidSource,
      paidByPartnerId: matchedPartner?.id,
      paidByPartnerName: matchedPartner?.name,
      recordedBy: newExp.recordedBy,
    };
    onAddExpense(record);
    setIsModalOpen(false);
    setNewExp({
      date: new Date().toISOString().split('T')[0],
      category: 'transport',
      amountDisplay: convertFromIls(100),
      description: '',
      paidSource: 'cashbox',
      paidByPartnerId: partners[0]?.id || '',
      recordedBy: partners[0]?.name || 'م. عز الدين بدارين',
    });
  };

  const categoryLabels: Record<string, string> = {
    transport: 'نقل وشحن',
    tools: 'أدوات ومعدات',
    fuel: 'وقود وسيارات',
    salaries: 'أجور وروزنامة',
    office: 'مكتبية وضيافة',
    maintenance: 'صيانة',
    other: 'أخرى',
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <ReceiptText className="w-6 h-6 text-amber-400" />
            دفتر المصاريف اليومية وتحديد الجهة الدافعة («مين دفع»)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            تسجيل ومتابعة المصاريف التشغيلية اليومية مع تحديد هل دُفعت من الصندوق أو البنك أو من حساب شريك شخصي.
          </p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 transition flex items-center gap-2"
        >
          <Plus className="w-5 h-5" />
          تسجيل مصروف جديد اليوم
        </button>
      </div>

      {/* Summary card & filters */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-lg col-span-1 flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400">إجمالي المصاريف المعروضة</span>
            <h3 className="text-2xl font-black text-amber-400 font-mono mt-1">{formatMoney(totalExpenses)}</h3>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-slate-900/80 rounded-2xl p-4 border border-slate-800 col-span-3 flex flex-wrap gap-2 items-center">
          {categories.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-medium transition ${
                selectedCategory === cat.id
                  ? 'bg-amber-500 text-slate-950 font-bold shadow-md'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Expenses Table */}
      <div className="bg-slate-900/90 rounded-2xl border border-slate-800 shadow-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm text-slate-300">
            <thead className="text-xs text-slate-400 bg-slate-950/50 uppercase border-b border-slate-800">
              <tr>
                <th className="px-5 py-3.5">التاريخ</th>
                <th className="px-5 py-3.5">التصنيف</th>
                <th className="px-5 py-3.5">وصف المصروف والبيان</th>
                <th className="px-5 py-3.5">الجهة الدافعة (مين دفع؟)</th>
                <th className="px-5 py-3.5">المسؤول عن التسجيل</th>
                <th className="px-5 py-3.5 text-left">المبلغ ({currencySymbol})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredExpenses.map((exp) => {
                const isPartnerPaid = exp.paidSource === 'partner';
                const isBankPaid = exp.paidSource === 'bank' || (!isPartnerPaid && exp.paymentMethod === 'bank_transfer');
                return (
                  <tr key={exp.id} className="hover:bg-slate-800/40 transition">
                    <td className="px-5 py-4 text-xs font-mono text-slate-400 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-amber-400" /> {exp.date}
                    </td>
                    <td className="px-5 py-4 text-xs">
                      <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-amber-400 font-medium border border-slate-700">
                        {categoryLabels[exp.category] || exp.category}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-xs text-white font-medium">{exp.description}</td>
                    <td className="px-5 py-4 text-xs">
                      {isPartnerPaid ? (
                        <span className="px-2.5 py-1 rounded-lg bg-sky-500/15 text-sky-400 border border-sky-500/30 font-bold inline-flex items-center gap-1">
                          <Wallet className="w-3 h-3" /> دفعه: {exp.paidByPartnerName || 'شريك'}
                        </span>
                      ) : isBankPaid ? (
                        <span className="px-2.5 py-1 rounded-lg bg-blue-500/15 text-blue-400 border border-blue-500/30 font-semibold">
                          الحساب البنكي
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-semibold">
                          الصندوق الرئيسي (كاش)
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-300 flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-amber-400" /> {exp.recordedBy}
                    </td>
                    <td className="px-5 py-4 text-left text-sm font-bold font-mono text-amber-400">
                      {formatMoney(exp.amount)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Expense Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">تسجيل مصروف يومي جديد</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">التاريخ</label>
                  <input
                    type="date"
                    required
                    value={newExp.date}
                    onChange={(e) => setNewExp({ ...newExp, date: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">التصنيف</label>
                  <select
                    value={newExp.category}
                    onChange={(e) => setNewExp({ ...newExp, category: e.target.value as any })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="transport">نقل وشحن</option>
                    <option value="tools">أدوات ومعدات تركيب</option>
                    <option value="fuel">وقود وسيارات</option>
                    <option value="salaries">أجور وروزنامة عمال</option>
                    <option value="office">مصاريف مكتبية وضيافة</option>
                    <option value="maintenance">صيانة</option>
                    <option value="other">أخرى</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">المبلغ ({currencySymbol}) — إدخال حر</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={newExp.amountDisplay}
                    onChange={(e) => setNewExp({ ...newExp, amountDisplay: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الجهة الدافعة (مين دفع؟)</label>
                  <select
                    value={newExp.paidSource}
                    onChange={(e) =>
                      setNewExp({ ...newExp, paidSource: e.target.value as 'cashbox' | 'bank' | 'partner' })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="cashbox">الصندوق الرئيسي (كاش المحل)</option>
                    <option value="bank">الحساب البنكي للشركة</option>
                    {partners.length > 0 && <option value="partner">شريك دفع من ماله الشخصي</option>}
                  </select>
                </div>
              </div>

              {newExp.paidSource === 'partner' && partners.length > 0 && (
                <div className="bg-sky-500/10 border border-sky-500/30 rounded-xl p-3">
                  <label className="block text-sky-300 font-bold mb-1">اختر الشريك الذي دفع المصروف:</label>
                  <select
                    value={newExp.paidByPartnerId}
                    onChange={(e) => setNewExp({ ...newExp, paidByPartnerId: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    required
                  >
                    {partners.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-sky-300/80 mt-1">
                    سيُقيَّد المبلغ تلقائياً كحركة له في سجل الشركاء («مين دفع ومين سحب»).
                  </p>
                </div>
              )}

              {settings.showPriceWarnings && newExp.amountDisplay <= 0 && (
                <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 flex items-center gap-1.5 text-[11px]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>تنبيه: مبلغ المصروف صفر أو سالب — يرجى التأكد قبل الحفظ.</span>
                </div>
              )}

              <div>
                <label className="block text-slate-300 font-medium mb-1">وصف المصروف والبيان</label>
                <input
                  type="text"
                  required
                  value={newExp.description}
                  onChange={(e) => setNewExp({ ...newExp, description: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="مثال: شراء أجنحة تثبيت ألواح إضافية"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">المسؤول عن التسجيل</label>
                <input
                  type="text"
                  required
                  value={newExp.recordedBy}
                  onChange={(e) => setNewExp({ ...newExp, recordedBy: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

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
                  حفظ وتسجيل المصروف
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
