import React, { useMemo, useState } from 'react';
import { Client, DailySale, Invoice } from '../types';
import {
  FileText,
  Plus,
  Calendar,
  DollarSign,
  UserCheck,
  CheckCircle2,
  AlertTriangle,
  Search,
  Edit3,
  Ban,
  X,
} from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';
import { getNextInvoiceNumber } from '../utils/invoiceNumber';

interface DailySalesViewProps {
  dailySales: DailySale[];
  invoices?: Invoice[];
  clients?: Client[];
  onAddDailySale: (sale: DailySale) => void;
  onUpdateDailySale?: (sale: DailySale) => void;
  onCancelDailySale?: (id: string, reason: string) => void;
}

const PAYMENT_METHOD_AR: Record<DailySale['paymentMethod'], string> = {
  cash: 'نقداً',
  bank_transfer: 'تحويل بنكي',
  check: 'شيك',
  credit: 'آجل (ذمم)',
};

export const DailySalesView: React.FC<DailySalesViewProps> = ({
  dailySales,
  invoices = [],
  clients = [],
  onAddDailySale,
  onUpdateDailySale,
  onCancelDailySale,
}) => {
  const { settings, currencySymbol, formatMoney, convertFromIls, convertToIls } = useAppSettings();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'all' | DailySale['paymentMethod']>('all');

  const [newSale, setNewSale] = useState({
    clientId: '',
    clientName: '',
    projectName: '',
    amount: 5000,
    paymentMethod: 'bank_transfer' as DailySale['paymentMethod'],
    salesRep: settings.managers[0]?.name || 'فريق المبيعات',
    notes: '',
  });

  // Edit & Cancel modal states
  const [editingSale, setEditingSale] = useState<DailySale | null>(null);
  const [editForm, setEditForm] = useState({
    date: '',
    clientId: '',
    clientName: '',
    projectName: '',
    amountDisplay: 0,
    paymentMethod: 'bank_transfer' as DailySale['paymentMethod'],
    status: 'paid' as DailySale['status'],
    salesRep: '',
    notes: '',
  });

  const [cancelTarget, setCancelTarget] = useState<DailySale | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const filteredSales = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return dailySales.filter((s) => {
      const matchPay = paymentFilter === 'all' || s.paymentMethod === paymentFilter;
      const matchQuery =
        !q ||
        s.clientName.toLowerCase().includes(q) ||
        s.invoiceNumber.toLowerCase().includes(q) ||
        s.projectName.toLowerCase().includes(q) ||
        s.salesRep.toLowerCase().includes(q);
      return matchPay && matchQuery;
    });
  }, [dailySales, searchTerm, paymentFilter]);

  const activeFilteredSales = filteredSales.filter((s) => s.status !== 'canceled');
  const canceledCount = filteredSales.filter((s) => s.status === 'canceled').length;
  const totalSalesAmount = activeFilteredSales.reduce((sum, s) => sum + s.amount, 0);
  const totalTaxAmount = activeFilteredSales.reduce((sum, s) => sum + s.tax, 0);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const amountInIls = convertToIls(Number(newSale.amount) || 0);
    const vatFactor = 1 + (settings.vatRate || 0) / 100;
    const subTotal = vatFactor > 0 ? amountInIls / vatFactor : amountInIls;
    const tax = amountInIls - subTotal;

    const matchedClient =
      clients.find((c) => c.id === newSale.clientId) ||
      clients.find((c) => c.name.trim().toLowerCase() === newSale.clientName.trim().toLowerCase());

    const sale: DailySale = {
      id: `sale-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      invoiceNumber: getNextInvoiceNumber(dailySales, invoices),
      clientId: matchedClient?.id || undefined,
      clientName: newSale.clientName,
      projectName: newSale.projectName,
      amount: amountInIls,
      tax: Number(tax.toFixed(2)),
      paymentMethod: newSale.paymentMethod,
      status: newSale.paymentMethod === 'credit' ? 'unpaid' : 'paid',
      salesRep: newSale.salesRep,
      ...(newSale.notes.trim() ? { notes: newSale.notes.trim() } : {}),
    };

    onAddDailySale(sale);
    setIsModalOpen(false);
    setNewSale({
      clientId: '',
      clientName: '',
      projectName: '',
      amount: 5000,
      paymentMethod: 'bank_transfer',
      salesRep: settings.managers[0]?.name || 'فريق المبيعات',
      notes: '',
    });
  };

  const openEditModal = (sale: DailySale) => {
    if (sale.status === 'canceled') return;
    setEditingSale(sale);
    setEditForm({
      date: sale.date,
      clientId: sale.clientId || '',
      clientName: sale.clientName,
      projectName: sale.projectName,
      amountDisplay: convertFromIls(sale.amount),
      paymentMethod: sale.paymentMethod,
      status: sale.status,
      salesRep: sale.salesRep,
      notes: sale.notes || '',
    });
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSale || !onUpdateDailySale) return;

    const amountInIls = convertToIls(Number(editForm.amountDisplay) || 0);
    const vatFactor = 1 + (settings.vatRate || 0) / 100;
    const subTotal = vatFactor > 0 ? amountInIls / vatFactor : amountInIls;
    const tax = Number((amountInIls - subTotal).toFixed(2));

    const matchedClient =
      clients.find((c) => c.id === editForm.clientId) ||
      clients.find((c) => c.name.trim().toLowerCase() === editForm.clientName.trim().toLowerCase());

    onUpdateDailySale({
      ...editingSale,
      date: editForm.date || editingSale.date,
      clientId: matchedClient?.id || editForm.clientId || undefined,
      clientName: editForm.clientName.trim(),
      projectName: editForm.projectName.trim(),
      amount: amountInIls,
      tax,
      paymentMethod: editForm.paymentMethod,
      status: editForm.status,
      salesRep: editForm.salesRep.trim(),
      notes: editForm.notes.trim() || undefined,
    });
    setEditingSale(null);
  };

  const handleConfirmCancel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || !onCancelDailySale) return;
    onCancelDailySale(
      cancelTarget.id,
      cancelReason.trim() || 'تم التراجع عن البيع / إلغاء العملية'
    );
    setCancelTarget(null);
    setCancelReason('');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <FileText className="w-6 h-6 text-amber-400" />
            دفتر المبيعات اليومي (Daily Sales Ledger)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            تسجيل ومتابعة المبيعات اليومية للشركة، تعديل القيود، أو إلغاء أي عملية بيع مع عكس أثرها المحاسبي.
          </p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 transition flex items-center gap-2"
        >
          <Plus className="w-5 h-5" />
          تسجيل عملية بيع جديدة
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-lg flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400">
              إجمالي مبيعات الشركة الفعالة
              {canceledCount > 0 ? ` (${canceledCount} ملغاة مستبعدة)` : ''}
            </span>
            <h3 className="text-2xl font-black text-amber-400 font-mono mt-1 tabular-nums">
              {formatMoney(totalSalesAmount)}
            </h3>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
            <DollarSign className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-slate-900/90 rounded-2xl p-5 border border-slate-800 shadow-lg flex items-center justify-between">
          <div>
            <span className="text-xs text-slate-400">إجمالي ضريبة القيمة المضافة ({settings.vatRate}%)</span>
            <h3 className="text-2xl font-black text-emerald-400 font-mono mt-1 tabular-nums">
              {formatMoney(totalTaxAmount)}
            </h3>
          </div>
          <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <CheckCircle2 className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Search & Filter */}
      <div className="flex flex-col sm:flex-row gap-3 bg-slate-900/80 p-3.5 rounded-2xl border border-slate-800">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="بحث باسم الزبون، رقم الفاتورة، المشروع، أو البائع..."
            className="w-full bg-slate-950 border border-slate-700 rounded-xl pr-9 pl-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
          />
        </div>
        <select
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value as any)}
          className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
        >
          <option value="all">جميع طرق التحصيل ({dailySales.length})</option>
          <option value="cash">نقداً (الصندوق)</option>
          <option value="bank_transfer">تحويل بنكي</option>
          <option value="check">شيك</option>
          <option value="credit">آجل (ذمم)</option>
        </select>
      </div>

      {/* Sales Table */}
      <div className="bg-slate-900/90 rounded-2xl border border-slate-800 shadow-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm text-slate-300">
            <thead className="text-xs text-slate-400 bg-slate-950/50 uppercase border-b border-slate-800">
              <tr>
                <th className="px-4 py-3.5">التاريخ</th>
                <th className="px-4 py-3.5">رقم الفاتورة</th>
                <th className="px-4 py-3.5">الزبون والمشروع</th>
                <th className="px-4 py-3.5">طريقة التحصيل والحالة</th>
                <th className="px-4 py-3.5">مسؤول المبيعات</th>
                <th className="px-4 py-3.5 text-left">المبلغ الإجمالي ({currencySymbol})</th>
                {(onUpdateDailySale || onCancelDailySale) && (
                  <th className="px-4 py-3.5 text-center">إجراءات</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredSales.map((sale) => {
                const isCanceled = sale.status === 'canceled';
                return (
                  <tr
                    key={sale.id}
                    className={`hover:bg-slate-800/40 transition ${isCanceled ? 'opacity-60' : ''}`}
                  >
                    <td className="px-4 py-4 text-xs font-mono text-slate-400 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-amber-400" /> {sale.date}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-xs font-mono font-bold text-amber-400 whitespace-nowrap">
                      {sale.invoiceNumber}
                    </td>
                    <td className="px-4 py-4 text-xs">
                      <div className="font-bold text-white flex flex-wrap items-center gap-2">
                        <span>{sale.clientName}</span>
                        {sale.editedAt && !isCanceled && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                            معدّلة
                          </span>
                        )}
                      </div>
                      <div className="text-slate-400 mt-0.5">{sale.projectName}</div>
                      {isCanceled && sale.cancelReason && (
                        <div className="text-[10px] text-rose-300 mt-1">
                          سبب الإلغاء: {sale.cancelReason}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-4 text-xs">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 border border-slate-700">
                          {PAYMENT_METHOD_AR[sale.paymentMethod] || 'أخرى'}
                        </span>
                        {isCanceled ? (
                          <span className="px-2 py-1 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/35 font-bold">
                            ملغاة / مرتجع
                          </span>
                        ) : sale.status === 'unpaid' ? (
                          <span className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            ذمم معلقة
                          </span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-4 text-xs text-slate-300 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5">
                        <UserCheck className="w-3.5 h-3.5 text-amber-400" /> {sale.salesRep}
                      </span>
                    </td>
                    <td
                      className={`px-4 py-4 text-left text-sm font-bold font-mono tabular-nums whitespace-nowrap ${
                        isCanceled ? 'line-through text-slate-400' : 'text-white'
                      }`}
                    >
                      {formatMoney(sale.amount)}
                    </td>
                    {(onUpdateDailySale || onCancelDailySale) && (
                      <td className="px-4 py-4 text-center whitespace-nowrap">
                        {isCanceled ? (
                          <span className="text-[11px] text-slate-500 font-semibold">تم الإلغاء</span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            {onUpdateDailySale && (
                              <button
                                type="button"
                                onClick={() => openEditModal(sale)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-[11px] font-bold inline-flex items-center gap-1 transition"
                                title="تعديل عملية البيع"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                تعديل
                              </button>
                            )}
                            {onCancelDailySale && (
                              <button
                                type="button"
                                onClick={() => {
                                  setCancelTarget(sale);
                                  setCancelReason('');
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/35 text-[11px] font-bold inline-flex items-center gap-1 transition"
                                title="إلغاء البيع / بطلنا بايعين وعكس الأثر المحاسبي"
                              >
                                <Ban className="w-3.5 h-3.5" />
                                إلغاء / مرتجع
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
              {filteredSales.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-xs text-slate-400">
                    لا توجد عمليات بيع يومية مسجلة حالياً.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Sale Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">تسجيل عملية بيع جديدة</h3>
              <button type="button" onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              {clients.length > 0 && (
                <div>
                  <label className="block text-slate-300 font-medium mb-1">اختيار من العملاء المسجلين (اختياري)</label>
                  <select
                    value={newSale.clientId}
                    onChange={(e) => {
                      const c = clients.find((cl) => cl.id === e.target.value);
                      if (c) {
                        setNewSale({ ...newSale, clientId: c.id, clientName: c.name });
                      } else {
                        setNewSale({ ...newSale, clientId: '' });
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="">-- عميل جديد / إدخال يدوي --</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم الزبون</label>
                <input
                  type="text"
                  required
                  value={newSale.clientName}
                  onChange={(e) => setNewSale({ ...newSale, clientName: e.target.value, clientId: '' })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="اسم الزبون أو الشركة"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم المشروع / الخدمة</label>
                <input
                  type="text"
                  required
                  value={newSale.projectName}
                  onChange={(e) => setNewSale({ ...newSale, projectName: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="مثال: منظومة طاقة منزلية 10kW"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">المبلغ الإجمالي ({currencySymbol})</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={newSale.amount}
                    onChange={(e) => setNewSale({ ...newSale, amount: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                  {settings.showPriceWarnings && newSale.amount <= 0 && (
                    <p className="text-[10px] text-amber-400 mt-1 flex items-center gap-1">
                      <AlertTriangle className="w-3 h-3" /> تنبيه: المبلغ صفري أو سالب
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">طريقة التحصيل</label>
                  <select
                    value={newSale.paymentMethod}
                    onChange={(e) => setNewSale({ ...newSale, paymentMethod: e.target.value as any })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="bank_transfer">تحويل بنكي</option>
                    <option value="cash">نقداً (الصندوق)</option>
                    <option value="check">شيك</option>
                    <option value="credit">آجل (ذمم مدينة)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">مسؤول المبيعات</label>
                <input
                  type="text"
                  required
                  value={newSale.salesRep}
                  onChange={(e) => setNewSale({ ...newSale, salesRep: e.target.value })}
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
                  حفظ وتسجيل عملية البيع
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Sale Modal */}
      {editingSale && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-slate-900 border border-sky-500/35 rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-white">تعديل عملية البيع</h3>
                <span className="text-[11px] font-mono text-amber-400">{editingSale.invoiceNumber}</span>
              </div>
              <button type="button" onClick={() => setEditingSale(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">التاريخ</label>
                  <input
                    type="date"
                    required
                    value={editForm.date}
                    onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">حالة التحصيل</label>
                  <select
                    value={editForm.status}
                    onChange={(e) => setEditForm({ ...editForm, status: e.target.value as any })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="paid">محصّلة بالكامل</option>
                    <option value="partial">محصّلة جزئياً</option>
                    <option value="unpaid">آجل / غير مدفوعة</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم الزبون</label>
                <input
                  type="text"
                  required
                  value={editForm.clientName}
                  onChange={(e) => setEditForm({ ...editForm, clientName: e.target.value, clientId: '' })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم المشروع / الخدمة</label>
                <input
                  type="text"
                  required
                  value={editForm.projectName}
                  onChange={(e) => setEditForm({ ...editForm, projectName: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">المبلغ ({currencySymbol})</label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={editForm.amountDisplay}
                    onChange={(e) => setEditForm({ ...editForm, amountDisplay: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">طريقة التحصيل</label>
                  <select
                    value={editForm.paymentMethod}
                    onChange={(e) => setEditForm({ ...editForm, paymentMethod: e.target.value as any })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  >
                    <option value="bank_transfer">تحويل بنكي</option>
                    <option value="cash">نقداً</option>
                    <option value="check">شيك</option>
                    <option value="credit">آجل (ذمم)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">مسؤول المبيعات</label>
                <input
                  type="text"
                  required
                  value={editForm.salesRep}
                  onChange={(e) => setEditForm({ ...editForm, salesRep: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">ملاحظات (اختياري)</label>
                <input
                  type="text"
                  value={editForm.notes}
                  onChange={(e) => setEditForm({ ...editForm, notes: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSale(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300"
                >
                  تراجع
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-sky-500 text-slate-950 font-bold hover:bg-sky-400"
                >
                  حفظ التعديلات
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel / Void Sale Modal ("بطلنا بايعين") */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/40 rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-rose-300 flex items-center gap-2">
                <Ban className="w-5 h-5" />
                إلغاء عملية البيع / مرتجع
              </h3>
              <button type="button" onClick={() => setCancelTarget(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-rose-950/30 border border-rose-500/30 rounded-xl p-3 text-xs text-slate-200 space-y-1">
              <p>
                سيتم تحويل العملية <strong className="font-mono text-amber-400">{cancelTarget.invoiceNumber}</strong> للعميل{' '}
                <strong>{cancelTarget.clientName}</strong> بقيمة{' '}
                <strong className="font-mono text-rose-300">{formatMoney(cancelTarget.amount)}</strong> إلى حالة{' '}
                <strong>ملغاة</strong> وعكس قيدها المحاسبي ورصيد العميل (إن كان آجلاً).
              </p>
            </div>

            <form onSubmit={handleConfirmCancel} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">سبب الإلغاء / التراجع عن البيع</label>
                <input
                  type="text"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="مثال: تراجع الزبون عن الطلب / تعديل الاتفاق..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300"
                >
                  إبقاء البيع
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold"
                >
                  تأكيد الإلغاء والعكس المحاسبي
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
