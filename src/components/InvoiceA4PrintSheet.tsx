import React from 'react';
import { AppSettings, Client, Invoice, OfficialCurrencyCode } from '../types';
import { RawafidLogo } from './RawafidLogo';

interface InvoiceA4PrintSheetProps {
  invoice: Invoice;
  client?: Client;
  settings: AppSettings;
  invoiceCurrency: OfficialCurrencyCode;
  currencySymbol: string;
  exchangeRates: { ilsPerUsd: number; ilsPerJod: number };
  paidAmount: number;
  remainingAmount: number;
  formatMoney: (amountInIls: number) => string;
}

const STATUS_LABEL_MAP: Record<Invoice['status'], { ar: string; en: string; colorClass: string }> = {
  paid: { ar: 'مدفوعة بالكامل', en: 'PAID', colorClass: 'text-emerald-800 border-emerald-300 bg-emerald-50' },
  partial: { ar: 'مدفوعة جزئياً', en: 'PARTIAL', colorClass: 'text-amber-800 border-amber-300 bg-amber-50' },
  unpaid: { ar: 'مستحقة للدفع', en: 'UNPAID', colorClass: 'text-rose-800 border-rose-300 bg-rose-50' },
  canceled: { ar: 'ملغاة / مرتجع', en: 'CANCELED', colorClass: 'text-slate-700 border-slate-300 bg-slate-100' },
};

export const InvoiceA4PrintSheet: React.FC<InvoiceA4PrintSheetProps> = ({
  invoice,
  client,
  settings,
  invoiceCurrency,
  currencySymbol,
  exchangeRates,
  paidAmount,
  remainingAmount,
  formatMoney,
}) => {
  const statusMeta = STATUS_LABEL_MAP[invoice.status] || STATUS_LABEL_MAP.unpaid;
  const companyPhones = settings.managers
    .map((m) => m.phone)
    .filter(Boolean)
    .slice(0, 2)
    .join(' · ');

  const isCanceled = invoice.status === 'canceled';

  return (
    <article
      className="invoice-a4-page"
      dir="rtl"
      aria-label={`فاتورة ضريبية ${invoice.invoiceNumber}`}
    >
      {isCanceled && (
        <div className="invoice-watermark-canceled" aria-hidden="true">
          ملغاة · CANCELED
        </div>
      )}

      <div className="space-y-5 relative z-10">
        {/* Official Company Letterhead */}
        <header className="invoice-avoid-break border-b-2 border-[#06294e] pb-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <RawafidLogo
                variant="icon"
                width={84}
                height={56}
                customSrc={settings.logoDataUrl}
                className="border-slate-200 shadow-none"
              />
              <div>
                <h1 className="text-lg font-black text-[#06294e] leading-snug">
                  {settings.companyNameAr || 'شركة الروافد لحلول الطاقة البديلة'}
                </h1>
                {settings.companyNameEn && (
                  <p className="text-[11px] font-bold tracking-wide text-slate-600">
                    {settings.companyNameEn}
                  </p>
                )}
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {settings.locationAr}
                  {companyPhones ? ` · ${companyPhones}` : ''}
                </p>
              </div>
            </div>

            <div className="text-left shrink-0">
              <div className="text-base font-black text-[#06294e]">فاتورة ضريبية</div>
              <div className="text-[10px] font-bold tracking-wider text-[#f37021]">
                TAX INVOICE
              </div>
              <div className="invoice-a4-num text-sm font-black text-slate-900 mt-1">
                {invoice.invoiceNumber}
              </div>
            </div>
          </div>
          <div className="invoice-a4-accent-bar mt-3" />
        </header>

        {/* Canceled Notice */}
        {isCanceled && (
          <div className="invoice-avoid-break rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs text-rose-900">
            <strong>تنبيه: هذه الفاتورة ملغاة / مرتجعة</strong>
            {invoice.cancelReason ? ` — السبب: ${invoice.cancelReason}` : ''}
          </div>
        )}

        {/* Invoice Metadata & Client Details */}
        <section className="invoice-avoid-break grid grid-cols-2 gap-4 text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5">
            <div className="text-[11px] font-bold text-[#06294e] border-b border-slate-200 pb-1">
              بيانات العميل / المفوتر إليه
            </div>
            <div className="font-bold text-slate-900 text-sm">{invoice.clientName}</div>
            {client?.phone && (
              <div className="text-slate-700">
                الهاتف: <span className="invoice-a4-num">{client.phone}</span>
              </div>
            )}
            {client?.address && <div className="text-slate-700">العنوان: {client.address}</div>}
            {invoice.notes && (
              <div className="text-slate-700 pt-1 border-t border-slate-200/80">
                <span className="font-semibold text-slate-800">ملاحظات: </span>
                {invoice.notes}
              </div>
            )}
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5">
            <div className="text-[11px] font-bold text-[#06294e] border-b border-slate-200 pb-1">
              تفاصيل الفاتورة والسداد
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">تاريخ الإصدار:</span>
              <span className="invoice-a4-num font-semibold text-slate-900">{invoice.issueDate}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">تاريخ الاستحقاق:</span>
              <span className="invoice-a4-num font-semibold text-slate-900">{invoice.dueDate}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">العملة:</span>
              <span className="font-semibold text-slate-900">
                {invoiceCurrency} ({currencySymbol})
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-600">حالة الفاتورة:</span>
              <span className={`px-2 py-0.5 rounded border text-[11px] font-bold ${statusMeta.colorClass}`}>
                {statusMeta.ar}
              </span>
            </div>
            {invoiceCurrency !== 'ILS' && (
              <div className="text-[11px] text-slate-600 pt-1 border-t border-slate-200/80">
                سعر الصرف المعتمد: <span className="invoice-a4-num">1 {invoiceCurrency} = {invoiceCurrency === 'USD' ? exchangeRates.ilsPerUsd : exchangeRates.ilsPerJod} ₪</span>
              </div>
            )}
          </div>
        </section>

        {/* Itemized Table */}
        <section>
          <table className="invoice-a4-table">
            <thead>
              <tr>
                <th className="w-10 text-center">#</th>
                <th>البيان / الوصف</th>
                <th className="w-20 text-center">الكمية</th>
                <th className="w-32 text-left">سعر الوحدة</th>
                <th className="w-36 text-left">الإجمالي</th>
              </tr>
            </thead>
            <tbody>
              {invoice.items.map((item, idx) => (
                <tr key={idx}>
                  <td className="text-center text-slate-500 invoice-a4-num">{idx + 1}</td>
                  <td className="font-medium text-slate-900">{item.description}</td>
                  <td className="text-center font-semibold text-slate-800 invoice-a4-num">
                    {item.qty}
                  </td>
                  <td className="text-left text-slate-800 invoice-a4-num">
                    {formatMoney(item.price)}
                  </td>
                  <td className="text-left font-bold text-slate-900 invoice-a4-num">
                    {formatMoney(item.total)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Financial Breakdown */}
        <section className="invoice-avoid-break flex justify-end pt-2">
          <div className="w-full sm:w-80 rounded-lg border border-slate-300 bg-slate-50 p-4 space-y-2 text-xs">
            <div className="flex items-center justify-between text-slate-700">
              <span>المبلغ غير شامل الضريبة:</span>
              <span className="invoice-a4-num font-semibold text-slate-900">
                {formatMoney(invoice.subTotal)}
              </span>
            </div>
            <div className="flex items-center justify-between text-slate-700">
              <span>ضريبة القيمة المضافة ({settings.vatRate}%):</span>
              <span className="invoice-a4-num font-semibold text-slate-900">
                {formatMoney(invoice.taxAmount)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-2 border-t-2 border-[#06294e] text-sm font-black text-[#06294e]">
              <span>الإجمالي النهائي ({invoiceCurrency}):</span>
              <span className={`invoice-a4-num ${isCanceled ? 'line-through text-slate-500' : ''}`}>
                {formatMoney(invoice.totalAmount)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1 text-emerald-800 font-bold">
              <span>المدفوع:</span>
              <span className="invoice-a4-num">{formatMoney(paidAmount)}</span>
            </div>
            <div className="flex items-center justify-between text-slate-900 font-bold">
              <span>المتبقي للتحصيل:</span>
              <span className="invoice-a4-num">{formatMoney(remainingAmount)}</span>
            </div>
          </div>
        </section>
      </div>

      {/* Signatures & Official Footer */}
      <footer className="invoice-avoid-break pt-6 mt-6 border-t border-slate-200 space-y-4">
        <div className="grid grid-cols-2 gap-8 text-xs text-slate-700 pt-2">
          <div className="text-center space-y-6">
            <div className="font-bold text-slate-800">توقيع المستلم / العميل</div>
            <div className="border-b border-dashed border-slate-400 mx-6" />
          </div>
          <div className="text-center space-y-6">
            <div className="font-bold text-slate-800">الختم والتوقيع المعتمد</div>
            <div className="border-b border-dashed border-slate-400 mx-6" />
          </div>
        </div>
        <div className="flex items-center justify-between text-[10px] text-slate-500 border-t border-slate-200 pt-2.5">
          <span>{settings.companyNameAr} — {settings.locationAr}</span>
          <span>تُعتمد هذه الفاتورة إلكترونياً ومطبوعاً وفق سجلات النظام المحاسبي</span>
        </div>
      </footer>
    </article>
  );
};
