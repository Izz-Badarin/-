import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileSignature,
  MessageCircle,
  Phone,
  X,
} from 'lucide-react';
import { Product, SavedContract, SavedQuotation } from '../../types';
import {
  canConvertQuotationToContract,
  getEffectiveQuotationStatus,
  getQuotationExpiryDate,
  isQuotationLockedForDirectEdit,
  QUOTATION_STATUS_META,
} from '../../services/quotationWorkflow';
import { buildWhatsAppUrl } from '../../utils/whatsapp';
import { CustomerCard } from './CustomerCard';
import { PricingSummary } from './PricingSummary';
import { SystemSummary } from './SystemSummary';
import { KPICards } from './KPICards';
import { VersionHistory } from './VersionHistory';
import { ActivityTimeline } from './ActivityTimeline';
import { QuickActions } from './QuickActions';

interface QuotationDetailsDrawerProps {
  quotation: SavedQuotation | null;
  products: Product[];
  savedContracts?: SavedContract[];
  formatMoney: (ils: number) => string;
  vatRate?: number;
  isExportingPdf?: boolean;
  buildWaText: (q: SavedQuotation) => string;
  buildMailtoUrl: (q: SavedQuotation) => string;
  onClose: () => void;
  onPreview?: (q: SavedQuotation) => void;
  onPrint?: (q: SavedQuotation) => void;
  onEdit: (q: SavedQuotation) => void;
  onDuplicate: (q: SavedQuotation) => void;
  onExportPdf: (q: SavedQuotation) => void;
  onArchiveToggle: (q: SavedQuotation) => void;
  onDelete: (q: SavedQuotation) => void;
  onCreateNewVersion: (q: SavedQuotation) => void;
  onRestoreVersion: (q: SavedQuotation, versionNo: number) => void;
  onOpenCompare: (q: SavedQuotation) => void;
  onConvertToContract?: (q: SavedQuotation, versionNo?: number) => void;
}

export const QuotationDetailsDrawer: React.FC<QuotationDetailsDrawerProps> = ({
  quotation,
  products,
  savedContracts = [],
  formatMoney,
  vatRate = 16,
  isExportingPdf = false,
  buildWaText,
  buildMailtoUrl,
  onClose,
  onPreview,
  onPrint,
  onEdit,
  onDuplicate,
  onExportPdf,
  onArchiveToggle,
  onDelete,
  onCreateNewVersion,
  onRestoreVersion,
  onOpenCompare,
  onConvertToContract,
}) => {
  const [selectedVersionNo, setSelectedVersionNo] = useState<number>(
    quotation?.currentVersion || 1
  );
  const [confirmConvertOpen, setConfirmConvertOpen] = useState(false);

  useEffect(() => {
    if (quotation) {
      setSelectedVersionNo(quotation.currentVersion || 1);
      setConfirmConvertOpen(false);
    }
  }, [quotation?.id, quotation?.currentVersion]);

  const effectiveQuotation = useMemo<SavedQuotation | null>(() => {
    if (!quotation) return null;
    const currentVer = quotation.currentVersion || 1;
    if (selectedVersionNo === currentVer || !quotation.versions?.length) {
      return quotation;
    }
    const ver = quotation.versions.find((v) => v.version === selectedVersionNo);
    if (!ver) return quotation;
    return {
      ...quotation,
      status: ver.status,
      clientName: ver.customer.name,
      clientPhone: ver.customer.phone,
      clientAddress: ver.customer.location,
      clientEmail: ver.customer.email,
      projectName: ver.projectName,
      systemSpec: ver.system,
      pricing: ver.pricing,
      items: ver.items,
      groups: ver.groups ?? quotation.groups,
      discount: ver.discount,
      taxMode: ver.taxMode,
      notes: ver.notes,
      templateType: ver.templateType || quotation.templateType,
      preparedBy: ver.preparedBy || quotation.preparedBy,
      reviewedBy: ver.reviewedBy || quotation.reviewedBy,
      systemDescription: ver.systemDescription || quotation.systemDescription,
      showItemPrices: ver.showItemPrices ?? quotation.showItemPrices,
      isComparisonOffer: ver.isComparisonOffer ?? quotation.isComparisonOffer,
      comparisonOffers: ver.comparisonOffers ?? quotation.comparisonOffers,
      currency: ver.currency ?? quotation.currency,
      exchangeRate: ver.exchangeRate ?? quotation.exchangeRate,
      extraCharges: ver.extraCharges ?? quotation.extraCharges,
      paymentTerms: ver.paymentTerms ?? quotation.paymentTerms,
      deliveryTerms: ver.deliveryTerms ?? quotation.deliveryTerms,
      documentLang: ver.documentLang ?? quotation.documentLang,
    };
  }, [quotation, selectedVersionNo]);

  if (!quotation || !effectiveQuotation) return null;

  const statusKey = getEffectiveQuotationStatus(effectiveQuotation);
  const statusMeta = QUOTATION_STATUS_META[statusKey];
  const convertCheck = canConvertQuotationToContract(quotation, savedContracts);
  const isLockedRecord = isQuotationLockedForDirectEdit(quotation.status);
  const expiryIso = getQuotationExpiryDate(quotation.date, quotation.validityDays);
  const currentVer = quotation.currentVersion || 1;
  const waText = buildWaText(effectiveQuotation);
  const mailtoHref = buildMailtoUrl(effectiveQuotation);
  const cleanTel = (effectiveQuotation.clientPhone || '').replace(/[^\d+]/g, '');
  const waHref = buildWhatsAppUrl(effectiveQuotation.clientPhone || '', waText);

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex justify-start overflow-hidden"
      onClick={onClose}
    >
      {/* Slide-Over Panel: Mobile 100%, Tablet 80%, Desktop >=1280px 900px */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`تفاصيل عرض السعر ${quotation.quotationNumber}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full md:w-[80%] xl:w-[900px] max-w-full h-full bg-slate-900 border-l border-slate-800 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Sticky Drawer Header */}
        <header className="px-4 sm:px-6 py-3.5 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5 min-w-0">
            <span className="font-mono font-black text-amber-400 text-sm sm:text-base tabular-nums">
              {quotation.quotationNumber}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-[11px] font-bold ${statusMeta.badgeClass}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${statusMeta.dotColorClass}`} />
              <span>{statusMeta.label}</span>
            </span>
            <span className="font-mono text-xs font-black px-2 py-0.5 rounded-md bg-slate-800 text-slate-200 border border-slate-700 tabular-nums">
              V{selectedVersionNo}
              {selectedVersionNo === currentVer ? ' (الحالي)' : ''}
            </span>
            <span className="hidden sm:inline text-[11px] text-slate-400 font-mono tabular-nums">
              · انتهاء: {expiryIso}
            </span>
            {isLockedRecord && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300">
                سجل معتمد محمي
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة التفاصيل"
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 shrink-0 transition"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">إغلاق</span>
          </button>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-4 sm:p-6 space-y-4 pb-24 md:pb-6">
          {/* Row 1: Customer Card + Pricing Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <CustomerCard quotation={effectiveQuotation} waMessageText={waText} />
            <PricingSummary
              quotation={effectiveQuotation}
              products={products}
              formatMoney={formatMoney}
              vatRate={vatRate}
            />
          </div>

          {/* Row 2: Proposed System */}
          <SystemSummary
            quotation={effectiveQuotation}
            products={products}
            vatRate={vatRate}
          />

          {(effectiveQuotation.internalNotes?.trim() || (effectiveQuotation.groups && effectiveQuotation.groups.length > 0)) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {effectiveQuotation.groups && effectiveQuotation.groups.length > 0 && (
                <div className="bg-slate-950/75 border border-slate-800 rounded-2xl p-3.5 text-xs space-y-1.5">
                  <div className="font-bold text-slate-200">
                    مجموعات العرض ({effectiveQuotation.groups.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {effectiveQuotation.groups.map((g) => (
                      <span
                        key={g.id}
                        className="px-2 py-0.5 rounded-md bg-slate-800/90 border border-slate-700 text-slate-300 text-[11px]"
                      >
                        {g.title}
                        {g.discountPercent ? ` (-${g.discountPercent}%)` : ''}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {effectiveQuotation.internalNotes?.trim() && (
                <div className="bg-amber-950/20 border border-amber-500/30 rounded-2xl p-3.5 text-xs space-y-1">
                  <div className="font-bold text-amber-300">ملاحظات داخلية للفريق (لا تظهر للعميل)</div>
                  <p className="text-slate-300 whitespace-pre-line leading-relaxed text-[11px]">
                    {effectiveQuotation.internalNotes.trim()}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Row 3: Quick KPI Strip */}
          <KPICards
            quotation={effectiveQuotation}
            products={products}
            formatMoney={formatMoney}
            vatRate={vatRate}
          />

          {/* Row 4: Version History + Activity Timeline */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <VersionHistory
              quotation={quotation}
              products={products}
              selectedVersionNo={selectedVersionNo}
              onSelectVersion={setSelectedVersionNo}
              onRestoreVersion={(verNo) => onRestoreVersion(quotation, verNo)}
              onOpenCompare={() => onOpenCompare(quotation)}
              onCreateNewVersion={() => onCreateNewVersion(quotation)}
              formatMoney={formatMoney}
              vatRate={vatRate}
            />
            <ActivityTimeline logs={quotation.activityLogs} />
          </div>

          {/* Row 5: Quick Actions */}
          <QuickActions
            quotation={effectiveQuotation}
            savedContracts={savedContracts}
            waMessageText={waText}
            mailtoUrl={mailtoHref}
            isExportingPdf={isExportingPdf}
            onPreview={onPreview ? () => onPreview(effectiveQuotation) : undefined}
            onPrint={onPrint ? () => onPrint(effectiveQuotation) : undefined}
            onEdit={() => onEdit(quotation)}
            onDuplicate={() => onDuplicate(quotation)}
            onExportPdf={() => onExportPdf(effectiveQuotation)}
            onArchiveToggle={() => onArchiveToggle(quotation)}
            onDelete={() => onDelete(quotation)}
            onConvertToContract={
              onConvertToContract && convertCheck.allowed
                ? () => setConfirmConvertOpen(true)
                : onConvertToContract
                  ? () => setConfirmConvertOpen(true)
                  : undefined
            }
          />
        </div>

        {/* Mobile Sticky One-Handed Bottom Bar (Call + WhatsApp + Convert) */}
        <div className="md:hidden shrink-0 border-t border-slate-800 bg-slate-950/95 px-3 py-2.5 flex items-center gap-2">
          <a
            href={cleanTel ? `tel:${cleanTel}` : undefined}
            className={`min-h-[44px] px-3 rounded-xl flex items-center justify-center gap-1.5 text-xs font-bold border ${
              cleanTel
                ? 'bg-sky-500/15 border-sky-500/35 text-sky-300'
                : 'bg-slate-900 border-slate-800 text-slate-500 pointer-events-none'
            }`}
          >
            <Phone className="w-4 h-4" />
            <span>اتصال</span>
          </a>
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 min-h-[44px] px-3 rounded-xl bg-emerald-600 text-white text-xs font-black flex items-center justify-center gap-1.5"
          >
            <MessageCircle className="w-4 h-4" />
            <span>واتساب</span>
          </a>
          {onConvertToContract && (
            <button
              type="button"
              disabled={!convertCheck.allowed}
              onClick={() => {
                if (convertCheck.allowed) setConfirmConvertOpen(true);
              }}
              className={`flex-1 min-h-[44px] px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 ${
                convertCheck.allowed
                  ? 'bg-sky-500 text-slate-950'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed'
              }`}
            >
              <FileSignature className="w-4 h-4" />
              <span>{statusKey === 'converted' ? 'محول لعقد' : 'تحويل لعقد'}</span>
            </button>
          )}
        </div>
      </aside>

      {/* Safe Convert-to-Contract Confirmation Dialog */}
      {confirmConvertOpen && convertCheck.allowed && onConvertToContract && (
        <div
          className="fixed inset-0 z-60 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setConfirmConvertOpen(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-sky-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-sky-500/15 text-sky-400 shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 text-xs">
                <h3 className="text-base font-black text-white">هل تريد تحويل العرض إلى عقد رسمي؟</h3>
                <div className="text-slate-300 space-y-1">
                  <div>
                    عرض السعر:{' '}
                    <span className="font-mono font-bold text-amber-400">
                      {quotation.quotationNumber}
                    </span>
                  </div>
                  <div>
                    الإصدار:{' '}
                    <span className="font-mono font-bold text-white">V{selectedVersionNo}</span>
                  </div>
                  <div>
                    العميل: <strong className="text-white">{effectiveQuotation.clientName}</strong>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
                  سيتم نسخ جميع المكونات والتسعير والملاحظات تلقائياً إلى شاشة العقود الرسمية للمراجعة النهائية وإضافة الدفعات وشروط التعاقد.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setConfirmConvertOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmConvertOpen(false);
                  onConvertToContract(quotation, selectedVersionNo);
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-black flex items-center gap-1.5"
              >
                <FileSignature className="w-4 h-4" />
                <span>تحويل إلى عقد</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
