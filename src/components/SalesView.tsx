import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckRecord, Client, Currency, DailySale, Invoice, OfficialCurrencyCode } from '../types';
import {
  FileText,
  Plus,
  Printer,
  Share2,
  X,
  CheckCircle2,
  AlertTriangle,
  Copy,
  ExternalLink,
  Coins,
  Edit3,
  Ban,
  Trash2,
  Download,
  Loader2,
} from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';
import {
  CURRENCY_META,
  convertDisplayToIls,
  convertIlsToDisplay,
  formatMoney as formatMoneyWithSettings,
  getCurrencySymbol,
  getStoredExchangeRates,
  resolveCurrencySettings,
} from '../utils/settings';
import { buildWhatsAppUrl } from '../utils/whatsapp';
import { getNextInvoiceNumber } from '../utils/invoiceNumber';
import { exportA4PagesToPdf } from '../utils/pdfExport';
import { InvoiceA4PrintSheet } from './InvoiceA4PrintSheet';

interface SalesViewProps {
  invoices: Invoice[];
  dailySales?: DailySale[];
  clients?: Client[];
  currencies?: Currency[];
  checks?: CheckRecord[];
  onAddInvoice: (inv: Invoice) => void;
  onUpdateInvoice?: (inv: Invoice) => void;
  onCancelInvoice?: (id: string, reason: string) => void;
  onUpdateInvoiceStatus?: (id: string, status: Invoice['status']) => void;
}

export const SalesView: React.FC<SalesViewProps> = ({
  invoices,
  dailySales = [],
  clients = [],
  currencies = [],
  checks = [],
  onAddInvoice,
  onUpdateInvoice,
  onCancelInvoice,
  onUpdateInvoiceStatus,
}) => {
  const { settings } = useAppSettings();
  const [invoiceCurrency, setInvoiceCurrency] = useState<OfficialCurrencyCode>(settings.officialCurrency);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [waPanelOpen, setWaPanelOpen] = useState(false);
  const [waPhone, setWaPhone] = useState('');
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const invoicePrintRef = useRef<HTMLDivElement | null>(null);

  // Edit & Cancel modal states
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [editInvForm, setEditInvForm] = useState<{
    clientId: string;
    clientName: string;
    issueDate: string;
    dueDate: string;
    notes: string;
    items: { description: string; qty: number; priceDisplay: number }[];
  }>({
    clientId: '',
    clientName: '',
    issueDate: '',
    dueDate: '',
    notes: '',
    items: [],
  });
  const [cancelTarget, setCancelTarget] = useState<Invoice | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  useEffect(() => {
    setInvoiceCurrency(settings.officialCurrency);
  }, [settings.officialCurrency]);

  const invoiceCurrencySettings = useMemo(
    () => resolveCurrencySettings(settings, invoiceCurrency, currencies),
    [settings, invoiceCurrency, currencies]
  );

  const exchangeRates = useMemo(
    () => getStoredExchangeRates(settings, currencies),
    [settings, currencies]
  );

  const currencySymbol = getCurrencySymbol(invoiceCurrencySettings);
  const formatMoney = (amountInIls: number) => formatMoneyWithSettings(amountInIls, invoiceCurrencySettings);

  const computeInvoicePaymentBreakdown = (inv: Invoice) => {
    const total = Math.max(0, Number(inv.totalAmount) || 0);
    if (inv.status === 'canceled') {
      return { paidAmount: 0, remainingAmount: 0 };
    }
    if (inv.status === 'paid') {
      return { paidAmount: total, remainingAmount: 0 };
    }
    const clearedLinkedChecks = checks
      .filter(
        (c) =>
          c.type === 'incoming' &&
          c.status === 'cleared' &&
          ((inv.contractId && c.contractId === inv.contractId) ||
            (inv.clientId && c.clientId === inv.clientId && (c.notes || '').includes(inv.invoiceNumber)))
      )
      .reduce((sum, c) => sum + Math.max(0, Number(c.amount) || 0), 0);

    const paidAmount = Math.min(total, clearedLinkedChecks);
    const remainingAmount = Math.max(0, total - paidAmount);
    return { paidAmount, remainingAmount };
  };

  // New invoice form
  const [newInv, setNewInv] = useState({
    clientId: '',
    clientName: '',
    projectName: '',
    amount: 12000,
    dueDate: new Date().toISOString().split('T')[0],
  });

  const openInvoicePreview = (inv: Invoice) => {
    const matchedClient =
      clients.find((c) => inv.clientId && c.id === inv.clientId) ||
      clients.find((c) => c.name.trim().toLowerCase() === inv.clientName.trim().toLowerCase());
    setSelectedInvoice(inv);
    setWaPhone(matchedClient?.phone || '');
    setWaPanelOpen(false);
    setShareToast(null);
  };

  const handleExportInvoicePdf = async () => {
    if (!selectedInvoice || !invoicePrintRef.current) return;
    setIsExportingPdf(true);
    try {
      const savedName = await exportA4PagesToPdf(
        invoicePrintRef.current,
        `${selectedInvoice.invoiceNumber}.pdf`,
        { pageSelector: '.invoice-a4-page' }
      );
      setShareToast(`تم تصدير الفاتورة بصيغة PDF (${savedName}) بنجاح.`);
      setTimeout(() => setShareToast(null), 3500);
    } catch (err) {
      setShareToast(
        err instanceof Error ? err.message : 'تعذر تصدير ملف PDF. يمكنك استخدام زر طباعة A4.'
      );
      setTimeout(() => setShareToast(null), 4000);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const buildInvoiceWaText = (inv: Invoice) => {
    const itemsSummary = inv.items
      .map((it, idx) => `${idx + 1}. ${it.description} (${it.qty} × ${formatMoney(it.price)})`)
      .join('\n');
    const statusText =
      inv.status === 'paid'
        ? 'مدفوعة بالكامل'
        : inv.status === 'partial'
        ? 'مدفوعة جزئياً'
        : inv.status === 'canceled'
        ? 'ملغاة / مرتجع'
        : 'غير مدفوعة';
    return [
      `*${settings.companyNameAr}*`,
      `فاتورة ضريبية رقم: ${inv.invoiceNumber} (${invoiceCurrency})`,
      `العميل: ${inv.clientName}`,
      `تاريخ الإصدار: ${inv.issueDate} | الاستحقاق: ${inv.dueDate}`,
      `---`,
      itemsSummary,
      `---`,
      `الصافي قبل الضريبة: ${formatMoney(inv.subTotal)}`,
      `ضريبة القيمة المضافة (${settings.vatRate}%): ${formatMoney(inv.taxAmount)}`,
      `*الإجمالي المستحق: ${formatMoney(inv.totalAmount)}*`,
      `الحالة: ${statusText}`,
    ].join('\n');
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const totalInIls = convertDisplayToIls(Number(newInv.amount) || 0, invoiceCurrencySettings);
    const vatFactor = 1 + (settings.vatRate || 0) / 100;
    const subTotal = vatFactor > 0 ? totalInIls / vatFactor : totalInIls;
    const taxAmount = totalInIls - subTotal;

    const matchedClient =
      clients.find((c) => c.id === newInv.clientId) ||
      clients.find((c) => c.name.trim().toLowerCase() === newInv.clientName.trim().toLowerCase());

    const invoice: Invoice = {
      id: `inv-${Date.now()}`,
      invoiceNumber: getNextInvoiceNumber(dailySales, invoices),
      clientId: matchedClient?.id || undefined,
      clientName: newInv.clientName,
      issueDate: new Date().toISOString().split('T')[0],
      dueDate: newInv.dueDate,
      subTotal: Number(subTotal.toFixed(2)),
      taxAmount: Number(taxAmount.toFixed(2)),
      totalAmount: totalInIls,
      status: 'unpaid',
      items: [
        {
          description: `عقد توريد وتركيب منظومة طاقة شمسية - ${newInv.projectName}`,
          qty: 1,
          price: Number(subTotal.toFixed(2)),
          total: Number(subTotal.toFixed(2)),
        },
      ],
    };

    onAddInvoice(invoice);
    setIsModalOpen(false);
    setNewInv({
      clientId: '',
      clientName: '',
      projectName: '',
      amount: 12000,
      dueDate: new Date().toISOString().split('T')[0],
    });
  };

  const openEditInvoiceModal = (inv: Invoice) => {
    if (inv.status === 'canceled') return;
    setEditingInvoice(inv);
    setEditInvForm({
      clientId: inv.clientId || '',
      clientName: inv.clientName,
      issueDate: inv.issueDate,
      dueDate: inv.dueDate,
      notes: inv.notes || '',
      items:
        inv.items.length > 0
          ? inv.items.map((it) => ({
              description: it.description,
              qty: it.qty,
              priceDisplay: convertIlsToDisplay(it.price, invoiceCurrencySettings),
            }))
          : [
              {
                description: 'توريد وتركيب منظومة طاقة شمسية',
                qty: 1,
                priceDisplay: convertIlsToDisplay(inv.subTotal, invoiceCurrencySettings),
              },
            ],
    });
  };

  const editSummary = useMemo(() => {
    const vatRate = (settings.vatRate || 0) / 100;
    const subTotalIls = editInvForm.items.reduce((sum, it) => {
      const unitIls = convertDisplayToIls(Number(it.priceDisplay) || 0, invoiceCurrencySettings);
      return sum + (Number(it.qty) || 0) * unitIls;
    }, 0);
    const taxIls = Number((subTotalIls * vatRate).toFixed(2));
    const totalIls = Number((subTotalIls + taxIls).toFixed(2));
    return {
      subTotalIls: Number(subTotalIls.toFixed(2)),
      taxIls,
      totalIls,
    };
  }, [editInvForm.items, settings.vatRate, invoiceCurrencySettings]);

  const handleSaveEditInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingInvoice || !onUpdateInvoice) return;

    const matchedClient =
      clients.find((c) => c.id === editInvForm.clientId) ||
      clients.find((c) => c.name.trim().toLowerCase() === editInvForm.clientName.trim().toLowerCase());

    const mappedItems = editInvForm.items.map((it) => {
      const priceIls = convertDisplayToIls(Number(it.priceDisplay) || 0, invoiceCurrencySettings);
      const qty = Math.max(0, Number(it.qty) || 0);
      return {
        description: it.description.trim() || 'بند فاتورة',
        qty,
        price: Number(priceIls.toFixed(2)),
        total: Number((qty * priceIls).toFixed(2)),
      };
    });

    const updated: Invoice = {
      ...editingInvoice,
      clientId: matchedClient?.id || editInvForm.clientId || undefined,
      clientName: editInvForm.clientName.trim(),
      issueDate: editInvForm.issueDate || editingInvoice.issueDate,
      dueDate: editInvForm.dueDate || editingInvoice.dueDate,
      notes: editInvForm.notes.trim() || undefined,
      items: mappedItems,
      subTotal: editSummary.subTotalIls,
      taxAmount: editSummary.taxIls,
      totalAmount: editSummary.totalIls,
    };

    onUpdateInvoice(updated);
    if (selectedInvoice?.id === updated.id) {
      setSelectedInvoice(updated);
    }
    setEditingInvoice(null);
  };

  const handleConfirmCancelInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget || !onCancelInvoice) return;
    const reason = cancelReason.trim() || 'إلغاء الفاتورة / تراجع عن البيع';
    onCancelInvoice(cancelTarget.id, reason);
    if (selectedInvoice?.id === cancelTarget.id) {
      setSelectedInvoice({
        ...selectedInvoice,
        status: 'canceled',
        cancelReason: reason,
        canceledAt: new Date().toISOString(),
      });
    }
    setCancelTarget(null);
    setCancelReason('');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className={`${selectedInvoice ? 'no-print ' : ''}bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg space-y-4`}>
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <FileText className="w-6 h-6 text-amber-400" />
              المبيعات وعروض الأسعار والفوترة (Smart Invoicing & VAT)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              إصدار الفواتير الضريبية المعتمدة، تعديل البنود، أو إلغاء الفاتورة مع عكس الذمم والقيود تلقائياً.
            </p>
          </div>
          <button
            onClick={() => setIsModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 transition flex items-center gap-2"
          >
            <Plus className="w-5 h-5" />
            إصدار فاتورة جديدة
          </button>
        </div>

        <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-400 font-semibold flex items-center gap-1.5">
              <Coins className="w-4 h-4 text-amber-400" />
              تحويل عملة الفواتير للعرض والطباعة:
            </span>
            <div className="flex items-center gap-1 bg-slate-950 border border-slate-700 rounded-xl p-1">
              {(['ILS', 'JOD', 'USD'] as OfficialCurrencyCode[]).map((code) => {
                const active = invoiceCurrency === code;
                const meta = CURRENCY_META[code];
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setInvoiceCurrency(code)}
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
          </div>
          <span className="text-[11px] text-slate-400 font-mono tabular-nums">
            سعر الصرف المخزن: 1 USD = {exchangeRates.ilsPerUsd} ₪ · 1 JOD = {exchangeRates.ilsPerJod} ₪
          </span>
        </div>
      </div>

      {/* Invoices Table */}
      <div className={`${selectedInvoice ? 'no-print ' : ''}bg-slate-900/90 rounded-2xl border border-slate-800 shadow-lg overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm text-slate-300">
            <thead className="text-xs text-slate-400 bg-slate-950/50 uppercase border-b border-slate-800">
              <tr>
                <th className="px-4 py-3.5">رقم الفاتورة</th>
                <th className="px-4 py-3.5">العميل</th>
                <th className="px-4 py-3.5">تاريخ الإصدار</th>
                <th className="px-4 py-3.5">تاريخ الاستحقاق</th>
                <th className="px-4 py-3.5">الإجمالي</th>
                <th className="px-4 py-3.5">المدفوع</th>
                <th className="px-4 py-3.5">المتبقي</th>
                <th className="px-4 py-3.5">الحالة</th>
                <th className="px-4 py-3.5 text-center">الإجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {invoices.map((inv) => {
                const isCanceled = inv.status === 'canceled';
                const { paidAmount, remainingAmount } = computeInvoicePaymentBreakdown(inv);
                const statusBadge =
                  inv.status === 'paid'
                    ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30'
                    : inv.status === 'partial'
                    ? 'bg-amber-500/20 text-amber-400 border-amber-500/30'
                    : isCanceled
                    ? 'bg-slate-700/40 text-slate-400 border-slate-600/40'
                    : 'bg-red-500/20 text-red-400 border-red-500/30';

                const statusLabel =
                  inv.status === 'paid'
                    ? 'مدفوعة'
                    : inv.status === 'partial'
                    ? 'جزئي'
                    : isCanceled
                    ? 'ملغاة'
                    : 'مستحقة';

                return (
                  <tr key={inv.id} className={`hover:bg-slate-800/40 transition ${isCanceled ? 'opacity-65' : ''}`}>
                    <td className="px-4 py-4 font-mono font-bold text-amber-400 whitespace-nowrap">
                      {inv.invoiceNumber}
                    </td>
                    <td className="px-4 py-4 text-white font-medium">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{inv.clientName}</span>
                        {inv.editedAt && !isCanceled && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30">
                            معدّلة
                          </span>
                        )}
                      </div>
                      {isCanceled && inv.cancelReason && (
                        <div className="text-[10px] text-rose-300 mt-0.5">سبب الإلغاء: {inv.cancelReason}</div>
                      )}
                    </td>
                    <td className="px-4 py-4 text-xs text-slate-300 font-mono whitespace-nowrap">{inv.issueDate}</td>
                    <td className="px-4 py-4 text-xs text-slate-300 font-mono whitespace-nowrap">{inv.dueDate}</td>
                    <td
                      className={`px-4 py-4 font-bold font-mono tabular-nums whitespace-nowrap ${
                        isCanceled ? 'line-through text-slate-400' : 'text-white'
                      }`}
                    >
                      {formatMoney(inv.totalAmount)}
                    </td>
                    <td className="px-4 py-4 font-bold font-mono tabular-nums text-emerald-400 whitespace-nowrap">
                      {formatMoney(paidAmount)}
                    </td>
                    <td
                      className={`px-4 py-4 font-bold font-mono tabular-nums whitespace-nowrap ${
                        remainingAmount > 0 ? 'text-amber-400' : 'text-slate-400'
                      }`}
                    >
                      {formatMoney(remainingAmount)}
                    </td>
                    <td className="px-4 py-4">
                      {onUpdateInvoiceStatus && !isCanceled ? (
                        <select
                          value={inv.status}
                          onChange={(e) => onUpdateInvoiceStatus(inv.id, e.target.value as Invoice['status'])}
                          aria-label={`تغيير حالة الفاتورة ${inv.invoiceNumber}`}
                          className={`text-xs px-2.5 py-1 rounded-full border font-semibold bg-slate-950 focus:outline-none cursor-pointer ${statusBadge}`}
                        >
                          <option value="paid">مدفوعة</option>
                          <option value="partial">جزئي</option>
                          <option value="unpaid">مستحقة</option>
                        </select>
                      ) : (
                        <span className={`text-xs px-2.5 py-1 rounded-full border whitespace-nowrap ${statusBadge}`}>
                          {statusLabel}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-4 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => openInvoicePreview(inv)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-amber-400 hover:bg-slate-700 text-xs font-medium transition inline-flex items-center gap-1"
                        >
                          <FileText className="w-3.5 h-3.5" /> معاينة
                        </button>
                        {!isCanceled && onUpdateInvoice && (
                          <button
                            type="button"
                            onClick={() => openEditInvoiceModal(inv)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 text-sky-300 hover:bg-slate-700 text-xs font-medium transition inline-flex items-center gap-1"
                            title="تعديل الفاتورة"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> تعديل
                          </button>
                        )}
                        {!isCanceled && onCancelInvoice && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelTarget(inv);
                              setCancelReason('');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 border border-rose-500/35 text-xs font-medium transition inline-flex items-center gap-1"
                            title="إلغاء الفاتورة / تراجع عن البيع"
                          >
                            <Ban className="w-3.5 h-3.5" /> إلغاء
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {invoices.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-10 text-center text-xs text-slate-400">
                    لا توجد فواتير ضريبية مسجلة حالياً.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Invoice Preview Modal (A4 Print & PDF Ready) */}
      {selectedInvoice && (() => {
        const { paidAmount, remainingAmount } = computeInvoicePaymentBreakdown(selectedInvoice);
        const matchedClient =
          clients.find((c) => selectedInvoice.clientId && c.id === selectedInvoice.clientId) ||
          clients.find(
            (c) => c.name.trim().toLowerCase() === selectedInvoice.clientName.trim().toLowerCase()
          );
        return (
          <div className="invoice-print-backdrop fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-start justify-center p-3 sm:p-6 overflow-y-auto">
            <div className="invoice-print-shell w-full max-w-[224mm] space-y-4 my-auto">
              {/* Top Interactive Controls (Hidden on Print) */}
              <div className="no-print bg-slate-900 border border-slate-700 rounded-2xl p-4 shadow-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="text-slate-300 font-bold flex items-center gap-1.5">
                      <Coins className="w-4 h-4 text-amber-400" />
                      العملة المعروضة والمطبوعة:
                    </span>
                    <div className="flex items-center gap-1">
                      {(['ILS', 'JOD', 'USD'] as OfficialCurrencyCode[]).map((code) => (
                        <button
                          key={`inv-cur-${code}`}
                          type="button"
                          onClick={() => setInvoiceCurrency(code)}
                          className={`px-2.5 py-1 rounded-lg font-bold transition tabular-nums ${
                            invoiceCurrency === code
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                          }`}
                        >
                          {code} ({CURRENCY_META[code].symbol})
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 transition"
                    >
                      <Printer className="w-4 h-4" /> طباعة A4
                    </button>
                    <button
                      type="button"
                      disabled={isExportingPdf}
                      onClick={() => void handleExportInvoicePdf()}
                      className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-60 text-white font-bold text-xs flex items-center gap-1.5 transition"
                    >
                      {isExportingPdf ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      <span>تصدير PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setWaPanelOpen((prev) => !prev)}
                      className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white hover:bg-emerald-500 font-bold text-xs flex items-center gap-1.5 transition"
                    >
                      <Share2 className="w-4 h-4" /> واتساب
                    </button>
                    {onUpdateInvoiceStatus &&
                      selectedInvoice.status !== 'paid' &&
                      selectedInvoice.status !== 'canceled' && (
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateInvoiceStatus(selectedInvoice.id, 'paid');
                            setSelectedInvoice({ ...selectedInvoice, status: 'paid' });
                          }}
                          className="px-3.5 py-2 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30 font-bold text-xs flex items-center gap-1.5 transition"
                        >
                          <CheckCircle2 className="w-4 h-4" /> تحديد كمدفوعة
                        </button>
                      )}
                    {selectedInvoice.status !== 'canceled' && onUpdateInvoice && (
                      <button
                        type="button"
                        onClick={() => openEditInvoiceModal(selectedInvoice)}
                        className="px-3 py-2 rounded-xl bg-slate-800 text-sky-300 hover:bg-slate-700 font-bold text-xs flex items-center gap-1.5 transition"
                      >
                        <Edit3 className="w-4 h-4" /> تعديل
                      </button>
                    )}
                    {selectedInvoice.status !== 'canceled' && onCancelInvoice && (
                      <button
                        type="button"
                        onClick={() => {
                          setCancelTarget(selectedInvoice);
                          setCancelReason('');
                        }}
                        className="px-3 py-2 rounded-xl bg-rose-500/15 text-rose-300 border border-rose-500/35 hover:bg-rose-500/25 font-bold text-xs flex items-center gap-1.5 transition"
                      >
                        <Ban className="w-4 h-4" /> إلغاء
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setSelectedInvoice(null)}
                      className="px-3.5 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-bold text-xs"
                    >
                      إغلاق
                    </button>
                  </div>
                </div>

                {shareToast && (
                  <div className="px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{shareToast}</span>
                  </div>
                )}

                {waPanelOpen && (
                  <div className="bg-emerald-950/30 border border-emerald-500/35 rounded-xl p-3.5 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-300 flex items-center gap-1.5">
                        <Share2 className="w-4 h-4" /> إرسال تفاصيل الفاتورة عبر واتساب
                      </span>
                      <button
                        type="button"
                        onClick={() => setWaPanelOpen(false)}
                        className="text-slate-400 hover:text-white"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={waPhone}
                        onChange={(e) => setWaPhone(e.target.value)}
                        placeholder="رقم هاتف العميل (مثال: 0599123456)"
                        className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                      />
                      <a
                        href={buildWhatsAppUrl(waPhone, buildInvoiceWaText(selectedInvoice))}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-1.5 transition"
                      >
                        <ExternalLink className="w-4 h-4" /> فتح في واتساب
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(buildInvoiceWaText(selectedInvoice));
                            setShareToast('تم نسخ ملخص الفاتورة إلى الحافظة بنجاح.');
                          } catch {
                            setShareToast('تعذر النسخ التلقائي — يمكنك استخدام زر فتح واتساب مباشرة.');
                          }
                          setTimeout(() => setShareToast(null), 3500);
                        }}
                        className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center justify-center gap-1.5"
                      >
                        <Copy className="w-3.5 h-3.5" /> نسخ النص
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* A4 Printable Invoice Sheet */}
              <div ref={invoicePrintRef} className="overflow-x-auto pb-2 print:overflow-visible print:pb-0">
                <InvoiceA4PrintSheet
                  invoice={selectedInvoice}
                  client={matchedClient}
                  settings={settings}
                  invoiceCurrency={invoiceCurrency}
                  currencySymbol={currencySymbol}
                  exchangeRates={exchangeRates}
                  paidAmount={paidAmount}
                  remainingAmount={remainingAmount}
                  formatMoney={formatMoney}
                />
              </div>
            </div>
          </div>
        );
      })()}

      {/* New Invoice Modal */}
      {isModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-md w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">إصدار فاتورة ضريبية جديدة</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              {clients.length > 0 && (
                <div>
                  <label className="block text-slate-300 font-medium mb-1">اختيار من العملاء المسجلين (اختياري)</label>
                  <select
                    value={newInv.clientId}
                    onChange={(e) => {
                      const c = clients.find((cl) => cl.id === e.target.value);
                      if (c) {
                        setNewInv({ ...newInv, clientId: c.id, clientName: c.name });
                      } else {
                        setNewInv({ ...newInv, clientId: '' });
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                  >
                    <option value="">-- عميل جديد / كتابة يدوية --</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم العميل</label>
                <input
                  type="text"
                  required
                  value={newInv.clientName}
                  onChange={(e) => setNewInv({ ...newInv, clientName: e.target.value, clientId: '' })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                  placeholder="اسم العميل"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">اسم المشروع / الخدمة</label>
                <input
                  type="text"
                  required
                  value={newInv.projectName}
                  onChange={(e) => setNewInv({ ...newInv, projectName: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                  placeholder="منظومة 10 كيلوواط"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">
                  المبلغ الإجمالي (شامل الضريبة {settings.vatRate}%) ({currencySymbol})
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={newInv.amount}
                  onChange={(e) => setNewInv({ ...newInv, amount: Number(e.target.value) })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none"
                />
                {settings.showPriceWarnings && newInv.amount <= 0 && (
                  <p className="text-[10px] text-amber-400 mt-1 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" /> تنبيه: قيمة الفاتورة صفرية أو سالبة (مسموح بالحفظ)
                  </p>
                )}
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">تاريخ الاستحقاق</label>
                <input
                  type="date"
                  required
                  value={newInv.dueDate}
                  onChange={(e) => setNewInv({ ...newInv, dueDate: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 font-medium"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold hover:bg-amber-400 transition"
                >
                  إصدار الفاتورة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Invoice Modal */}
      {editingInvoice && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-sky-500/40 rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-white">تعديل الفاتورة الضريبية</h3>
                <span className="text-xs font-mono text-amber-400">{editingInvoice.invoiceNumber}</span>
              </div>
              <button type="button" onClick={() => setEditingInvoice(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditInvoice} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">اسم العميل</label>
                  <input
                    type="text"
                    required
                    value={editInvForm.clientName}
                    onChange={(e) => setEditInvForm({ ...editInvForm, clientName: e.target.value, clientId: '' })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">تاريخ الإصدار</label>
                  <input
                    type="date"
                    required
                    value={editInvForm.issueDate}
                    onChange={(e) => setEditInvForm({ ...editInvForm, issueDate: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">تاريخ الاستحقاق</label>
                  <input
                    type="date"
                    required
                    value={editInvForm.dueDate}
                    onChange={(e) => setEditInvForm({ ...editInvForm, dueDate: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-200">بنود الفاتورة ({currencySymbol} قبل الضريبة)</span>
                  <button
                    type="button"
                    onClick={() =>
                      setEditInvForm((prev) => ({
                        ...prev,
                        items: [...prev.items, { description: '', qty: 1, priceDisplay: 0 }],
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-400 font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" /> إضافة بند
                  </button>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {editInvForm.items.map((it, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-12 gap-2 items-center bg-slate-950/70 p-2 rounded-xl border border-slate-800"
                    >
                      <input
                        type="text"
                        required
                        value={it.description}
                        onChange={(e) =>
                          setEditInvForm((prev) => ({
                            ...prev,
                            items: prev.items.map((row, i) => (i === idx ? { ...row, description: e.target.value } : row)),
                          }))
                        }
                        placeholder="وصف البند"
                        className="col-span-6 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                      />
                      <input
                        type="number"
                        step="any"
                        min={0}
                        required
                        value={it.qty}
                        onChange={(e) =>
                          setEditInvForm((prev) => ({
                            ...prev,
                            items: prev.items.map((row, i) => (i === idx ? { ...row, qty: Number(e.target.value) } : row)),
                          }))
                        }
                        placeholder="الكمية"
                        className="col-span-2 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono text-center"
                      />
                      <input
                        type="number"
                        step="any"
                        min={0}
                        required
                        value={it.priceDisplay}
                        onChange={(e) =>
                          setEditInvForm((prev) => ({
                            ...prev,
                            items: prev.items.map((row, i) =>
                              i === idx ? { ...row, priceDisplay: Number(e.target.value) } : row
                            ),
                          }))
                        }
                        placeholder="السعر"
                        className="col-span-3 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono text-center"
                      />
                      <button
                        type="button"
                        disabled={editInvForm.items.length <= 1}
                        onClick={() =>
                          setEditInvForm((prev) => ({
                            ...prev,
                            items: prev.items.filter((_, i) => i !== idx),
                          }))
                        }
                        className="col-span-1 p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 disabled:opacity-30 flex items-center justify-center"
                        title="حذف البند"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">ملاحظات الفاتورة</label>
                <input
                  type="text"
                  value={editInvForm.notes}
                  onChange={(e) => setEditInvForm({ ...editInvForm, notes: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                  placeholder="ملاحظات التعديل أو شروط السداد..."
                />
              </div>

              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-1 text-xs font-mono tabular-nums">
                <div className="flex justify-between text-slate-300">
                  <span>الصافي قبل الضريبة:</span>
                  <span>{formatMoney(editSummary.subTotalIls)}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>الضريبة ({settings.vatRate}%):</span>
                  <span>{formatMoney(editSummary.taxIls)}</span>
                </div>
                <div className="flex justify-between text-amber-400 font-black pt-1 border-t border-slate-800">
                  <span>الإجمالي الجديد:</span>
                  <span>{formatMoney(editSummary.totalIls)}</span>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingInvoice(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300"
                >
                  تراجع
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-sky-500 text-slate-950 font-bold hover:bg-sky-400"
                >
                  حفظ تعديلات الفاتورة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Invoice Modal ("بطلنا بايعين") */}
      {cancelTarget && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-rose-500/40 rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-rose-300 flex items-center gap-2">
                <Ban className="w-5 h-5" />
                إلغاء الفاتورة / مرتجع بيع
              </h3>
              <button type="button" onClick={() => setCancelTarget(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-rose-950/30 border border-rose-500/30 rounded-xl p-3 text-xs text-slate-200">
              سيتم إلغاء الفاتورة <strong className="font-mono text-amber-400">{cancelTarget.invoiceNumber}</strong> للعميل{' '}
              <strong>{cancelTarget.clientName}</strong> بقيمة{' '}
              <strong className="font-mono text-rose-300">{formatMoney(cancelTarget.totalAmount)}</strong> وعكس رصيد الذمم
              والقيد المحاسبي الخاص بها.
            </div>

            <form onSubmit={handleConfirmCancelInvoice} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">سبب الإلغاء / التراجع عن البيع</label>
                <input
                  type="text"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="مثال: تراجع العميل / إلغاء الاتفاق..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setCancelTarget(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300"
                >
                  إبقاء الفاتورة
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold"
                >
                  تأكيد إلغاء الفاتورة
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
