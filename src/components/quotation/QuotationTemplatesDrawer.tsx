import React, { useState } from 'react';
import { BookmarkPlus, CheckCircle2, Layers, Sparkles, Trash2 } from 'lucide-react';
import {
  QuotationExtraCharges,
  QuotationItem,
  QuotationProductGroup,
  QuotationTemplateBundle,
} from '../../types';
import {
  computeQuotationTotals,
  deleteQuotationTemplate,
  loadQuotationTemplates,
  saveQuotationTemplate,
} from '../../services/quotationWorkflow';

interface QuotationTemplatesDrawerProps {
  currentItems: QuotationItem[];
  currentGroups: QuotationProductGroup[];
  currentExtraCharges: QuotationExtraCharges;
  currentTaxMode: 'exclusive' | 'inclusive' | 'none';
  currentDiscount: number;
  currentPaymentTerms: string;
  currentDeliveryTerms: string;
  currentWarrantyTerms: string;
  currentNotes: string;
  vatRate: number;
  formatMoney: (ils: number) => string;
  onApplyTemplate: (bundle: QuotationTemplateBundle) => void;
  onNotify: (msg: string) => void;
}

export const QuotationTemplatesDrawer: React.FC<QuotationTemplatesDrawerProps> = ({
  currentItems,
  currentGroups,
  currentExtraCharges,
  currentTaxMode,
  currentDiscount,
  currentPaymentTerms,
  currentDeliveryTerms,
  currentWarrantyTerms,
  currentNotes,
  vatRate,
  formatMoney,
  onApplyTemplate,
  onNotify,
}) => {
  const [templates, setTemplates] = useState<QuotationTemplateBundle[]>(() =>
    loadQuotationTemplates()
  );
  const [newTplName, setNewTplName] = useState('');
  const [newTplDesc, setNewTplDesc] = useState('');
  const [showSaveForm, setShowSaveForm] = useState(false);

  const handleSaveCurrentAsTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newTplName.trim();
    if (!cleanName || currentItems.length === 0) return;

    const nowIso = new Date().toISOString();
    const nextList = saveQuotationTemplate({
      id: `qtpl-${Date.now()}`,
      name: cleanName,
      description: newTplDesc.trim() || `${currentItems.length} بنود محفوظة`,
      category: 'custom',
      groups: currentGroups,
      items: currentItems,
      extraCharges: currentExtraCharges,
      taxMode: currentTaxMode,
      discount: currentDiscount,
      paymentTerms: currentPaymentTerms,
      deliveryTerms: currentDeliveryTerms,
      warrantyTerms: currentWarrantyTerms,
      notes: currentNotes,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
    setTemplates(nextList);
    setNewTplName('');
    setNewTplDesc('');
    setShowSaveForm(false);
    onNotify(`تم حفظ قالب العرض «${cleanName}» لإعادة الاستخدام السريع.`);
  };

  const handleDeleteCustomTemplate = (id: string, name: string) => {
    const nextList = deleteQuotationTemplate(id);
    setTemplates(nextList);
    onNotify(`تم حذف القالب «${name}».`);
  };

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="font-black text-white flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>قوالب وباقات العروض القابلة لإعادة الاستخدام</span>
          </h4>
          <p className="text-[11px] text-slate-400">
            طبّق أي باقة كاملة بمجموعاتها وبنودها بضغطة واحدة، أو احفظ العرض الحالي كقالب جديد.
          </p>
        </div>

        <button
          type="button"
          disabled={currentItems.length === 0}
          onClick={() => setShowSaveForm((p) => !p)}
          className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-bold flex items-center gap-1.5 disabled:opacity-45 whitespace-nowrap"
        >
          <BookmarkPlus className="w-3.5 h-3.5" />
          <span>حفظ العرض كقالب</span>
        </button>
      </div>

      {showSaveForm && (
        <form
          onSubmit={handleSaveCurrentAsTemplate}
          className="bg-slate-950 border border-amber-500/35 rounded-xl p-3 space-y-2"
        >
          <input
            type="text"
            required
            value={newTplName}
            onChange={(e) => setNewTplName(e.target.value)}
            placeholder="اسم القالب الجديد (مثلاً: باقة مصنع 25kW مع حماية كاملة)"
            className="w-full min-h-[38px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
          />
          <input
            type="text"
            value={newTplDesc}
            onChange={(e) => setNewTplDesc(e.target.value)}
            placeholder="وصف مختصر للقالب (اختياري)"
            className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-300"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowSaveForm(false)}
              className="min-h-[36px] px-3 rounded-lg bg-slate-800 text-slate-300"
            >
              إلغاء
            </button>
            <button
              type="submit"
              className="min-h-[36px] px-4 rounded-lg bg-amber-500 text-slate-950 font-black"
            >
              حفظ القالب
            </button>
          </div>
        </form>
      )}

      <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
        {templates.map((tpl) => {
          const calc = computeQuotationTotals(
            tpl.items,
            tpl.discount || 0,
            tpl.taxMode || 'inclusive',
            vatRate,
            0,
            tpl.groups
          );

          return (
            <div
              key={tpl.id}
              className="rounded-xl border border-slate-800 hover:border-amber-500/45 bg-slate-950/90 p-3 space-y-2 transition"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-black text-white text-xs leading-snug">{tpl.name}</div>
                  {tpl.description && (
                    <div className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">
                      {tpl.description}
                    </div>
                  )}
                </div>
                {!tpl.isBuiltIn && (
                  <button
                    type="button"
                    onClick={() => handleDeleteCustomTemplate(tpl.id, tpl.name)}
                    className="p-1.5 rounded-lg bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 shrink-0"
                    title="حذف القالب"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2 text-slate-400 font-mono">
                  <span className="inline-flex items-center gap-1">
                    <Layers className="w-3 h-3 text-amber-400" />
                    {tpl.groups.length} مجموعات · {tpl.items.length} بنود
                  </span>
                  <span className="text-emerald-400 font-bold tabular-nums">
                    {formatMoney(calc.totalAmount)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => onApplyTemplate(tpl)}
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center gap-1 transition"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>تطبيق الباقة</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
