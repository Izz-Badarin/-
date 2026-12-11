import React from 'react';
import { Mail, MapPin, MessageCircle, Phone, User } from 'lucide-react';
import { SavedQuotation } from '../../types';
import { buildWhatsAppUrl } from '../../utils/whatsapp';

interface CustomerCardProps {
  quotation: SavedQuotation;
  waMessageText?: string;
}

export const CustomerCard: React.FC<CustomerCardProps> = ({ quotation, waMessageText }) => {
  const cleanTel = (quotation.clientPhone || '').replace(/[^\d+]/g, '');
  const waHref = buildWhatsAppUrl(
    quotation.clientPhone || '',
    waMessageText || `مرحباً ${quotation.clientName}، بخصوص عرض السعر رقم ${quotation.quotationNumber}`
  );

  return (
    <div className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
          <User className="w-4 h-4 text-amber-400 shrink-0" />
          <span>بيانات العميل</span>
        </div>
        {quotation.assignedEngineer && (
          <span className="text-[11px] text-slate-400 truncate max-w-[160px]">
            م. {quotation.assignedEngineer}
          </span>
        )}
      </div>

      <div className="space-y-2 text-xs">
        <div>
          <span className="text-[11px] text-slate-400 block">الاسم</span>
          <span className="font-black text-white text-sm">{quotation.clientName || '—'}</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="flex items-center gap-1.5 text-slate-200 font-mono tabular-nums">
            <Phone className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span dir="ltr">{quotation.clientPhone || 'غير مسجل'}</span>
          </div>
          <div className="flex items-center gap-1.5 text-slate-300 truncate">
            <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">{quotation.clientAddress || 'غير محدد'}</span>
          </div>
        </div>

        {quotation.clientEmail && (
          <div className="flex items-center gap-1.5 text-slate-300 truncate">
            <Mail className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span className="truncate font-mono text-[11px]" dir="ltr">
              {quotation.clientEmail}
            </span>
          </div>
        )}

        {quotation.notes && (
          <div className="bg-slate-900/90 border border-slate-800/90 rounded-xl p-2.5 text-[11px] text-slate-300 leading-relaxed">
            <span className="text-slate-400 font-bold block mb-0.5">ملاحظات:</span>
            {quotation.notes}
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2 pt-1">
        <a
          href={cleanTel ? `tel:${cleanTel}` : undefined}
          aria-disabled={!cleanTel}
          className={`flex-1 min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition border ${
            cleanTel
              ? 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border-sky-500/35'
              : 'bg-slate-900 text-slate-500 border-slate-800 pointer-events-none'
          }`}
        >
          <Phone className="w-3.5 h-3.5 shrink-0" />
          <span>اتصال</span>
        </a>
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          className="flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/35 text-xs font-bold flex items-center justify-center gap-1.5 transition"
        >
          <MessageCircle className="w-3.5 h-3.5 shrink-0" />
          <span>واتساب</span>
        </a>
      </div>
    </div>
  );
};
