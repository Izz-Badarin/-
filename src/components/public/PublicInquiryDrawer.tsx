import React, { useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { submitPublicInquiry } from '../../services/publicCatalogSync';

export interface PublicInquiryItem {
  id: string;
  title: string;
  subtitle?: string;
  qty: number;
}

interface PublicInquiryDrawerProps {
  open: boolean;
  onClose: () => void;
  items: PublicInquiryItem[];
  onUpdateQty: (id: string, delta: number) => void;
  onRemoveItem: (id: string) => void;
  onClearItems: () => void;
  onSendWhatsApp: (customerInfo: {
    name: string;
    phone: string;
    city: string;
    notes: string;
  }) => void;
}

export const PublicInquiryDrawer: React.FC<PublicInquiryDrawerProps> = ({
  open,
  onClose,
  items,
  onUpdateQty,
  onRemoveItem,
  onClearItems,
  onSendWhatsApp,
}) => {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  if (!open) return null;

  const handleSubmitServerInquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (items.length === 0) {
      setFeedback({ type: 'err', text: 'يرجى إضافة منتج أو باقة واحدة على الأقل.' });
      return;
    }
    if (name.trim().length < 2 || phone.trim().length < 7) {
      setFeedback({ type: 'err', text: 'يرجى إدخال الاسم ورقم الهاتف الصحيحين للتواصل.' });
      return;
    }

    setSubmitting(true);
    const itemsSummary = items.map((i) => `${i.title} (الكمية: ${i.qty})`);
    const res = await submitPublicInquiry({
      name: name.trim(),
      phone: phone.trim(),
      city: city.trim(),
      notes: notes.trim(),
      itemsSummary,
    });
    setSubmitting(false);

    if (res.ok) {
      setFeedback({
        type: 'ok',
        text: res.emailDelivered
          ? 'تم تسجيل طلب الاستفسار وإرساله عبر البريد إلى فريق شركة الروافد الهندسي بنجاح.'
          : 'تم حفظ طلب الاستفسار في سجل الشركة بنجاح (إشعار البريد غير مفعّل حالياً — يمكنك أيضاً الضغط على زر واتساب للإرسال المباشر).',
      });
      onClearItems();
      setNotes('');
    } else {
      setFeedback({
        type: 'err',
        text: res.error || 'تعذر تسجيل الطلب على الخادم، يمكنك الإرسال عبر واتساب مباشرة.',
      });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="قائمة الاستفسار وطلب السعر"
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 h-full flex flex-col shadow-2xl">
        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-[#d5e0ec] dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2 text-[#06294e] dark:text-white font-black text-base">
            <ShoppingBag className="w-5 h-5 text-[#f37021] dark:text-[#ff944d]" />
            <span>قائمة الاستفسار وطلب عرض السعر</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            aria-label="إغلاق قائمة الاستفسار"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Items List */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {items.length === 0 ? (
            <div className="bg-[#f4f7fb] dark:bg-slate-950/60 border border-dashed border-[#c7d5e5] dark:border-slate-800 rounded-2xl p-8 text-center space-y-2">
              <ShoppingBag className="w-9 h-9 text-slate-400 dark:text-slate-500 mx-auto" />
              <div className="text-sm font-bold text-slate-800 dark:text-slate-200">
                قائمة الاستفسار فارغة حالياً
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                أضف المنتجات أو باقات الأنظمة من الكتالوج لطلب تسعيرة موحّدة من الفريق الهندسي.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="bg-[#f4f7fb] dark:bg-slate-950/80 border border-[#d5e0ec] dark:border-slate-800 rounded-xl p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                        {item.title}
                      </div>
                      {item.subtitle && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-2">
                          {item.subtitle}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.id)}
                      className="text-red-500 dark:text-red-400 hover:text-red-600 dark:hover:text-red-300 p-1 shrink-0"
                      aria-label={`إزالة ${item.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.id, -1)}
                        className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-white flex items-center justify-center"
                        aria-label="إنقاص الكمية"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="text-xs font-mono font-bold text-slate-900 dark:text-white w-7 text-center tabular-nums">
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.id, 1)}
                        className="w-7 h-7 rounded-lg bg-slate-200 dark:bg-slate-800 hover:bg-slate-300 dark:hover:bg-slate-700 text-slate-900 dark:text-white flex items-center justify-center"
                        aria-label="زيادة الكمية"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <span className="text-[11px] text-[#d95d14] dark:text-[#ff944d] font-semibold">
                      عرض سعر حسب الطلب
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Customer Contact Fields */}
          <form
            onSubmit={handleSubmitServerInquiry}
            className="space-y-3 pt-2 border-t border-[#d5e0ec] dark:border-slate-800"
          >
            <div className="text-xs font-bold text-[#06294e] dark:text-[#ff944d]">
              بيانات التواصل لإرسال التسعيرة
            </div>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="الاسم الكامل *"
              className="w-full bg-[#f4f7fb] dark:bg-slate-950 border border-[#d5e0ec] dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#06294e] dark:focus:border-[#f37021]"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="tel"
                required
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="059xxxxxxx *"
                className="w-full bg-[#f4f7fb] dark:bg-slate-950 border border-[#d5e0ec] dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white font-mono focus:outline-none focus:border-[#06294e] dark:focus:border-[#f37021]"
              />
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="المدينة / المنطقة"
                className="w-full bg-[#f4f7fb] dark:bg-slate-950 border border-[#d5e0ec] dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#06294e] dark:focus:border-[#f37021]"
              />
            </div>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="ملاحظات إضافية (نوع السطح، استهلاك الكهرباء...)"
              className="w-full bg-[#f4f7fb] dark:bg-slate-950 border border-[#d5e0ec] dark:border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-[#06294e] dark:focus:border-[#f37021]"
            />

            {feedback && (
              <div
                className={`p-3 rounded-xl text-xs font-bold flex items-start gap-2 ${
                  feedback.type === 'ok'
                    ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                    : 'bg-red-500/15 border border-red-500/40 text-red-700 dark:text-red-200'
                }`}
              >
                {feedback.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />}
                <span>{feedback.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2 pt-1">
              <button
                type="button"
                disabled={items.length === 0}
                onClick={() => onSendWhatsApp({ name, phone, city, notes })}
                className="w-full py-3 px-4 rounded-xl bg-[#f37021] hover:bg-[#d95d14] disabled:opacity-50 text-white text-xs font-black flex items-center justify-center gap-2 transition"
              >
                <MessageCircle className="w-4 h-4" />
                <span>إرسال القائمة مباشرة عبر واتساب</span>
              </button>
              <button
                type="submit"
                disabled={submitting || items.length === 0}
                className="w-full py-2.5 px-4 rounded-xl bg-[#06294e] dark:bg-slate-800 hover:bg-[#0b3a6c] dark:hover:bg-slate-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-2 transition"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>تسجيل طلب عرض السعر لدى فريقنا</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
