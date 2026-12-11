import React, { useState } from 'react';
import { TechnicianPayroll } from '../types';
import { UserCheck, Plus, DollarSign, Calendar, CheckCircle2, AlertTriangle } from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';

interface PayrollViewProps {
  payrolls: TechnicianPayroll[];
  onAddPayroll: (payroll: TechnicianPayroll) => void;
  onToggleStatus: (id: string) => void;
}

export const PayrollView: React.FC<PayrollViewProps> = ({ payrolls, onAddPayroll, onToggleStatus }) => {
  const { settings, currencySymbol, formatMoney, convertToIls } = useAppSettings();
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [newPay, setNewPay] = useState({
    technicianName: 'م. مالك حريبات',
    projectName: '',
    amount: 1000,
    status: 'pending' as 'paid' | 'pending'
  });

  const totalPayrollPaid = payrolls.filter(p => p.status === 'paid').reduce((sum, p) => sum + p.amount, 0);
  const totalPayrollPending = payrolls.filter(p => p.status === 'pending').reduce((sum, p) => sum + p.amount, 0);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const pay: TechnicianPayroll = {
      id: `pay-${Date.now()}`,
      technicianName: newPay.technicianName,
      projectName: newPay.projectName,
      amount: convertToIls(Number(newPay.amount) || 0),
      date: new Date().toISOString().split('T')[0],
      status: newPay.status
    };
    onAddPayroll(pay);
    setIsModalOpen(false);
    setNewPay({
      technicianName: 'م. مالك حريبات',
      projectName: '',
      amount: 1000,
      status: 'pending'
    });
  };

  return (
    <div className="space-y-6">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <UserCheck className="w-6 h-6 text-amber-400" />
            إدارة أجور الفنيين ومقاولين الباطن (Technician & Subcontractor Payroll)
          </h2>
          <p className="text-xs text-slate-400 mt-1">حساب وتتبع أجور التركيب وأتعاب الفنيين لكل مشروع لخصمها من تكلفة المشروع وصافي الأرباح.</p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 transition flex items-center gap-2"
        >
          <Plus className="w-5 h-5" />
          إضافة استحقاق أجر جديد
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-lg flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400">إجمالي الأجور المسددة</span>
            <h3 className="text-2xl font-black text-emerald-400 font-mono mt-1">{formatMoney(totalPayrollPaid)}</h3>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-lg flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400">إجمالي الأجور قيد الانتظار (معلقة)</span>
            <h3 className="text-2xl font-black text-amber-400 font-mono mt-1">{formatMoney(totalPayrollPending)}</h3>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Payroll Table */}
      <div className="bg-slate-900/90 rounded-2xl border border-slate-800 shadow-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm text-slate-300">
            <thead className="text-xs text-slate-400 bg-slate-950/50 uppercase border-b border-slate-800">
              <tr>
                <th className="px-5 py-3.5">التاريخ</th>
                <th className="px-5 py-3.5">اسم الفني / المقاول</th>
                <th className="px-5 py-3.5">المشروع المرتبط</th>
                <th className="px-5 py-3.5">المبلغ ({currencySymbol})</th>
                <th className="px-5 py-3.5">حالة السداد</th>
                <th className="px-5 py-3.5 text-center">إجراء السداد</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {payrolls.map(pay => (
                <tr key={pay.id} className="hover:bg-slate-800/40 transition">
                  <td className="px-5 py-4 text-xs font-mono text-slate-400 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-amber-400" /> {pay.date}
                  </td>
                  <td className="px-5 py-4 text-xs font-bold text-white">{pay.technicianName}</td>
                  <td className="px-5 py-4 text-xs text-slate-300">{pay.projectName}</td>
                  <td className="px-5 py-4 text-xs font-bold font-mono text-amber-400">{formatMoney(pay.amount)}</td>
                  <td className="px-5 py-4 text-xs">
                    <span className={`px-2.5 py-1 rounded-full border text-[11px] font-medium ${
                      pay.status === 'paid' ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' : 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                    }`}>
                      {pay.status === 'paid' ? 'تم السداد' : 'قيد الانتظار'}
                    </span>
                  </td>
                  <td className="px-5 py-4 text-center">
                    <button
                      onClick={() => onToggleStatus(pay.id)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium transition ${
                        pay.status === 'paid' ? 'bg-slate-800 text-slate-300 hover:bg-slate-700' : 'bg-emerald-600 text-white hover:bg-emerald-500'
                      }`}
                    >
                      {pay.status === 'paid' ? 'إلغاء السداد' : 'تأكيد السداد'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Payroll Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">تسجيل استحقاق أجر فني أو مقاول</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم الفني أو المقاول</label>
                <input
                  type="text"
                  required
                  value={newPay.technicianName}
                  onChange={(e) => setNewPay({ ...newPay, technicianName: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="اسم الفني"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم المشروع المرتبط</label>
                <input
                  type="text"
                  required
                  value={newPay.projectName}
                  onChange={(e) => setNewPay({ ...newPay, projectName: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="مثال: مشروع مصنع النور 50kW"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">المبلغ ({currencySymbol})</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={newPay.amount}
                    onChange={(e) => setNewPay({ ...newPay, amount: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                  {settings.showPriceWarnings && newPay.amount <= 0 && (
                    <p className="text-[10px] text-amber-400 mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> تنبيه: المبلغ المدخل صفر أو سالب
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">حالة السداد</label>
                  <select
                    value={newPay.status}
                    onChange={(e) => setNewPay({ ...newPay, status: e.target.value as any })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="pending">قيد الانتظار</option>
                    <option value="paid">تم السداد</option>
                  </select>
                </div>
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
                  حفظ الاستحقاق
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
