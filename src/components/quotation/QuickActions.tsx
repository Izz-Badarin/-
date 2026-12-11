import React from 'react';
import {
  Archive,
  ArchiveRestore,
  Copy,
  Edit3,
  Eye,
  FileDown,
  FileSignature,
  Mail,
  MessageCircle,
  Printer,
  Trash2,
} from 'lucide-react';
import { SavedContract, SavedQuotation } from '../../types';
import {
  canConvertQuotationToContract,
  getEffectiveQuotationStatus,
} from '../../services/quotationWorkflow';
import { buildWhatsAppUrl } from '../../utils/whatsapp';

interface QuickActionsProps {
  quotation: SavedQuotation;
  savedContracts?: SavedContract[];
  waMessageText: string;
  mailtoUrl: string;
  isExportingPdf?: boolean;
  onPreview?: () => void;
  onPrint?: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onExportPdf: () => void;
  onConvertToContract?: () => void;
  onArchiveToggle?: () => void;
  onDelete: () => void;
}

export const QuickActions: React.FC<QuickActionsProps> = ({
  quotation,
  savedContracts = [],
  waMessageText,
  mailtoUrl,
  isExportingPdf = false,
  onPreview,
  onPrint,
  onEdit,
  onDuplicate,
  onExportPdf,
  onConvertToContract,
  onArchiveToggle,
  onDelete,
}) => {
  const waHref = buildWhatsAppUrl(quotation.clientPhone || '', waMessageText);
  const normStatus = getEffectiveQuotationStatus(quotation);
  const convertCheck = canConvertQuotationToContract(quotation, savedContracts);
  const canConvert = convertCheck.allowed;

  return (
    <div className="bg-slate-950/85 border border-slate-800 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap gap-2 text-xs">
        {onPreview && (
          <button
            type="button"
            onClick={onPreview}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>معاينة العرض</span>
          </button>
        )}

        <button
          type="button"
          onClick={onEdit}
          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
        >
          <Edit3 className="w-3.5 h-3.5" />
          <span>تعديل</span>
        </button>

        <button
          type="button"
          onClick={onDuplicate}
          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-teal-300 font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
        >
          <Copy className="w-3.5 h-3.5" />
          <span>نسخ عرض السعر</span>
        </button>

        <button
          type="button"
          disabled={isExportingPdf}
          onClick={onExportPdf}
          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold flex items-center gap-1.5 transition disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <FileDown className="w-3.5 h-3.5" />
          <span>{isExportingPdf ? 'جاري التصدير...' : 'تحميل PDF'}</span>
        </button>

        {onPrint && (
          <button
            type="button"
            onClick={onPrint}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5 text-amber-400" />
            <span>طباعة مباشرة</span>
          </button>
        )}

        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 text-emerald-300 font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
        >
          <MessageCircle className="w-3.5 h-3.5" />
          <span>واتساب</span>
        </a>

        <a
          href={mailtoUrl}
          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/35 text-indigo-300 font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
        >
          <Mail className="w-3.5 h-3.5" />
          <span>إرسال بريد إلكتروني</span>
        </a>

        {onArchiveToggle && (
          <button
            type="button"
            onClick={onArchiveToggle}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          >
            {quotation.isArchived ? (
              <>
                <ArchiveRestore className="w-3.5 h-3.5" />
                <span>استعادة من الأرشيف</span>
              </>
            ) : (
              <>
                <Archive className="w-3.5 h-3.5" />
                <span>أرشفة</span>
              </>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={onDelete}
          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>حذف</span>
        </button>
      </div>

      {onConvertToContract && (
        <button
          type="button"
          disabled={!canConvert}
          onClick={() => {
            if (canConvert) onConvertToContract();
          }}
          title={
            canConvert
              ? 'تحويل عرض السعر المعتمد إلى عقد رسمي'
              : 'يجب تغيير حالة العرض إلى «مقبول» قبل التحويل إلى عقد رسمي'
          }
          className={`w-full min-h-[46px] px-4 py-2.5 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 transition ${
            canConvert
              ? 'bg-sky-500 hover:bg-sky-400 text-slate-950 shadow-lg shadow-sky-500/20'
              : 'bg-slate-800 text-slate-400 border border-slate-700 cursor-not-allowed opacity-75'
          }`}
        >
          <FileSignature className="w-4 h-4 shrink-0" />
          <span>
            {normStatus === 'converted'
              ? `محول لعقد مسبقاً${quotation.convertedContractNumber ? ` (${quotation.convertedContractNumber})` : ''}`
              : canConvert
                ? 'تحويل إلى عقد رسمي'
                : 'تحويل إلى عقد رسمي (يتطلب حالة «مقبول» أولاً)'}
          </span>
        </button>
      )}
    </div>
  );
};
