import React, { useMemo, useState } from 'react';
import { CheckRecord, Client, Supplier } from '../types';
import { CreditCard, Plus, Calendar, Building2, AlertTriangle, Search } from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';

interface ChecksViewProps {
  checks: CheckRecord[];
  clients?: Client[];
  suppliers?: Supplier[];
  onAddCheck: (chk: CheckRecord) => void;
  onUpdateStatus: (id: string, status: CheckRecord['status']) => void;
}

export const ChecksView: React.FC<ChecksViewProps> = ({
  checks,
  clients = [],
  suppliers = [],
  onAddCheck,
  onUpdateStatus,
}) => {
  const { settings, currencySymbol, formatMoney, convertToIls } = useAppSettings();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [filterType, setFilterType] = useState<'all' | 'incoming' | 'outgoing'>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | CheckRecord['status']>('all');
  const [searchTerm, setSearchTerm] = useState('');

  const [newChk, setNewChk] = useState({
    checkNumber: 'CHK-',
    bankName: 'بنك فلسطين',
    amount: 5000,
    dueDate: new Date().toISOString().split('T')[0],
    drawerName: '',
    clientId: '',
    supplierId: '',
    type: 'incoming' as 'incoming' | 'outgoing',
    notes: ''
  });

  const filteredChecks = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return checks.filter((c) => {
      const matchType = filterType === 'all' || c.type === filterType;
      const matchStatus = filterStatus === 'all' || c.status === filterStatus;
      const matchQuery =
        !q ||
        c.checkNumber.toLowerCase().includes(q) ||
        c.drawerName.toLowerCase().includes(q) ||
        c.bankName.toLowerCase().includes(q) ||
        (c.notes || '').toLowerCase().includes(q);
      return matchType && matchStatus && matchQuery;
    });
  }, [checks, filterType, filterStatus, searchTerm]);

  const totalIncomingPending = checks.filter(c => c.type === 'incoming' && c.status === 'pending').reduce((sum, c) => sum + c.amount, 0);
  const totalOutgoingPending = checks.filter(c => c.type === 'outgoing' && c.status === 'pending').reduce((sum, c) => sum + c.amount, 0);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const chk: CheckRecord = {
      id: `chk-${Date.now()}`,
      checkNumber: newChk.checkNumber,
      bankName: newChk.bankName,
      amount: convertToIls(Number(newChk.amount) || 0),
      dueDate: newChk.dueDate,
      drawerName: newChk.drawerName,
      ...(newChk.type === 'incoming' && newChk.clientId ? { clientId: newChk.clientId } : {}),
      ...(newChk.type === 'outgoing' && newChk.supplierId ? { supplierId: newChk.supplierId } : {}),
      type: newChk.type,
      status: 'pending',
      notes: newChk.notes
    };
    onAddCheck(chk);
    setIsModalOpen(false);
    setNewChk({
      checkNumber: 'CHK-',
      bankName: 'بنك فلسطين',
      amount: 5000,
      dueDate: new Date().toISOString().split('T')[0],
      drawerName: '',
      clientId: '',
      supplierId: '',
      type: 'incoming',
      notes: ''
    });
  };

  return (
    <div className="space-y-6">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <CreditCard className="w-6 h-6 text-amber-400" />
            إدارة الشيكات البنكية (Checks Management)
          </h2>
          <p className="text-xs text-slate-400 mt-1">تتبع الشيكات الواردة من العملاء والشيكات الصادرة للموردين، تواريخ الاستحقاق، وحالات التحصيل.</p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 transition flex items-center gap-2"
        >
          <Plus className="w-5 h-5" />
          إضافة شيك جديد
        </button>
      </div>

      {/* Summary & Filters */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-lg flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400">شيكات واردة برسم التحصيل (من العملاء)</span>
            <h3 className="text-2xl font-black text-amber-400 font-mono mt-1 tabular-nums">{formatMoney(totalIncomingPending)}</h3>
          </div>
          <div className="w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
            <CreditCard className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-lg flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400">شيكات صادرة معلقة (للموردين)</span>
            <h3 className="text-2xl font-black text-purple-400 font-mono mt-1 tabular-nums">{formatMoney(totalOutgoingPending)}</h3>
          </div>
          <div className="w-11 h-11 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400">
            <CreditCard className="w-5 h-5" />
          </div>
        </div>
      </div>

      <div className="bg-slate-900/80 rounded-2xl p-3.5 border border-slate-800 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setFilterType('all')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${filterType === 'all' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'}`}
          >
            الكل ({checks.length})
          </button>
          <button
            onClick={() => setFilterType('incoming')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${filterType === 'incoming' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'}`}
          >
            واردة من العملاء
          </button>
          <button
            onClick={() => setFilterType('outgoing')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${filterType === 'outgoing' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'}`}
          >
            صادرة للموردين
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 flex-1 lg:max-w-md">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="بحث برقم الشيك، البنك، أو الساحب..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl pr-9 pl-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
            />
          </div>
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as any)}
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
          >
            <option value="all">كل الحالات</option>
            <option value="pending">معلق</option>
            <option value="cleared">تم التحصيل</option>
            <option value="bounced">مرتد</option>
            <option value="canceled">ملغى</option>
          </select>
        </div>
      </div>

      {/* Checks Table */}
      <div className="bg-slate-900/90 rounded-2xl border border-slate-800 shadow-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm text-slate-300">
            <thead className="text-xs text-slate-400 bg-slate-950/50 uppercase border-b border-slate-800">
              <tr>
                <th className="px-5 py-3.5">رقم الشيك</th>
                <th className="px-5 py-3.5">البنك المسحب عليه</th>
                <th className="px-5 py-3.5">اسم الساحب / المستفيد</th>
                <th className="px-5 py-3.5">تاريخ الاستحقاق</th>
                <th className="px-5 py-3.5">المبلغ ({currencySymbol})</th>
                <th className="px-5 py-3.5">النوع</th>
                <th className="px-5 py-3.5">الحالة</th>
                <th className="px-5 py-3.5 text-center">إجراءات التحصيل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredChecks.map(chk => {
                const statusBadge =
                  chk.status === 'cleared'
                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                    : chk.status === 'bounced'
                    ? 'bg-red-500/20 text-red-400 border-red-500/30'
                    : chk.status === 'canceled'
                    ? 'bg-slate-700/40 text-slate-400 border-slate-600/40'
                    : 'bg-amber-500/20 text-amber-400 border-amber-500/30';

                const statusLabel =
                  chk.status === 'cleared'
                    ? 'تم التحصيل'
                    : chk.status === 'bounced'
                    ? 'مرتد (مرفوض)'
                    : chk.status === 'canceled'
                    ? 'ملغى / متراجع عنه'
                    : 'معلق بانتظار الاستحقاق';

                return (
                  <tr key={chk.id} className={`hover:bg-slate-800/40 transition ${chk.status === 'canceled' ? 'opacity-65' : ''}`}>
                    <td className="px-5 py-4 font-mono font-bold text-amber-400">{chk.checkNumber}</td>
                    <td className="px-5 py-4 text-xs font-medium text-white flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-amber-400" /> {chk.bankName}
                    </td>
                    <td className="px-5 py-4 text-xs text-white">{chk.drawerName}</td>
                    <td className="px-5 py-4 text-xs font-mono text-slate-300 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-amber-400" /> {chk.dueDate}
                    </td>
                    <td className={`px-5 py-4 font-bold font-mono text-white ${chk.status === 'canceled' ? 'line-through text-slate-400' : ''}`}>
                      {formatMoney(chk.amount)}
                    </td>
                    <td className="px-5 py-4 text-xs">
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-medium ${chk.type === 'incoming' ? 'bg-blue-500/20 text-blue-400' : 'bg-purple-500/20 text-purple-400'}`}>
                        {chk.type === 'incoming' ? 'شيك وارد' : 'شيك صادر'}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-xs">
                      <span className={`px-2.5 py-1 rounded-full border text-[11px] font-medium ${statusBadge}`}>
                        {statusLabel}
                      </span>
                    </td>
                    <td className="px-5 py-4 text-center">
                      <select
                        value={chk.status}
                        disabled={chk.status === 'canceled'}
                        onChange={(e) => onUpdateStatus(chk.id, e.target.value as any)}
                        className="bg-slate-800 text-white text-xs rounded px-2.5 py-1.5 border border-slate-700 focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <option value="pending">معلق</option>
                        <option value="cleared">تحصيل (Cleared)</option>
                        <option value="bounced">مرتد (Bounced)</option>
                        <option value="canceled">ملغى</option>
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Check Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">إضافة شيك جديد</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>

            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">نوع الشيك</label>
                  <select
                    value={newChk.type}
                    onChange={(e) =>
                      setNewChk({
                        ...newChk,
                        type: e.target.value as any,
                        clientId: '',
                        supplierId: '',
                      })
                    }
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="incoming">شيك وارد من عميل</option>
                    <option value="outgoing">شيك صادر لمورد</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">رقم الشيك</label>
                  <input
                    type="text"
                    required
                    value={newChk.checkNumber}
                    onChange={(e) => setNewChk({ ...newChk, checkNumber: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">اسم البنك المسحب عليه</label>
                  <input
                    type="text"
                    required
                    value={newChk.bankName}
                    onChange={(e) => setNewChk({ ...newChk, bankName: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">المبلغ ({currencySymbol})</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={newChk.amount}
                    onChange={(e) => setNewChk({ ...newChk, amount: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                  {settings.showPriceWarnings && newChk.amount <= 0 && (
                    <p className="text-[10px] text-amber-400 mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> تنبيه: قيمة الشيك غير موجبة
                    </p>
                  )}
                </div>
              </div>

              {newChk.type === 'incoming' && clients.length > 0 && (
                <div>
                  <label className="block text-slate-300 font-medium mb-1">ربط بعميل مسجل (اختياري)</label>
                  <select
                    value={newChk.clientId}
                    onChange={(e) => {
                      const c = clients.find((cl) => cl.id === e.target.value);
                      setNewChk({
                        ...newChk,
                        clientId: e.target.value,
                        drawerName: c ? c.name : newChk.drawerName,
                      });
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="">-- إدخال يدوي --</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {newChk.type === 'outgoing' && suppliers.length > 0 && (
                <div>
                  <label className="block text-slate-300 font-medium mb-1">ربط بمورد مسجل (اختياري)</label>
                  <select
                    value={newChk.supplierId}
                    onChange={(e) => {
                      const s = suppliers.find((sup) => sup.id === e.target.value);
                      setNewChk({
                        ...newChk,
                        supplierId: e.target.value,
                        drawerName: s ? s.name : newChk.drawerName,
                      });
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="">-- إدخال يدوي --</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم الساحب / المستفيد</label>
                <input
                  type="text"
                  required
                  value={newChk.drawerName}
                  onChange={(e) => setNewChk({ ...newChk, drawerName: e.target.value, clientId: '', supplierId: '' })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="اسم الشخص أو الشركة"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">تاريخ الاستحقاق</label>
                <input
                  type="date"
                  required
                  value={newChk.dueDate}
                  onChange={(e) => setNewChk({ ...newChk, dueDate: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">ملاحظات</label>
                <input
                  type="text"
                  value={newChk.notes}
                  onChange={(e) => setNewChk({ ...newChk, notes: e.target.value })}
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
                  حفظ الشيك
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
