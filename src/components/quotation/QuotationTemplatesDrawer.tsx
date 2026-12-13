import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkPlus,
  CheckCircle2,
  Layers,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  CompanyPricingSettings,
  EnergySettings,
  Product,
  QuotationComparisonOffer,
  QuotationExtraCharges,
  QuotationItem,
  QuotationProductGroup,
  QuotationTemplateBundle,
  SavedOptionTemplateRecord,
} from '../../types';
import {
  computeQuotationTotals,
  deleteQuotationTemplate,
  instantiateQuotationBundle,
  loadQuotationTemplates,
  saveQuotationTemplate,
  sumQuotationExtraCharges,
} from '../../services/quotationWorkflow';
import {
  deleteOptionTemplate,
  instantiateOptionFromTemplate,
  saveOptionTemplate,
  subscribeOptionTemplates,
} from '../../services/optionTemplateService';

interface QuotationTemplatesDrawerProps {
  products?: Product[];
  currentProjectName?: string;
  currentSystemDescription?: string;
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
  // Option-level comparison templates
  initialTab?: 'bundles' | 'options';
  comparisonOffers?: QuotationComparisonOffer[];
  energySettings?: EnergySettings;
  pricingConfig?: CompanyPricingSettings;
  reservedByProductId?: Record<string, number>;
  kwhTariffIls?: number;
  actorName?: string;
  onInsertComparisonOption?: (offer: QuotationComparisonOffer, warningText?: string) => void;
}

type TemplateCategoryFilter = 'all' | NonNullable<QuotationTemplateBundle['category']>;

const CATEGORY_FILTERS: Array<{ id: TemplateCategoryFilter; label: string }> = [
  { id: 'all', label: 'الكل' },
  { id: 'off-grid', label: 'أوف-جريد' },
  { id: 'residential', label: 'منزلي' },
  { id: 'hybrid', label: 'فلل وهجين' },
  { id: 'commercial', label: 'تجاري 3 فاز' },
  { id: 'industrial', label: 'صناعي HV' },
  { id: 'agricultural', label: 'زراعي' },
  { id: 'protection', label: 'حماية وتوسعة' },
  { id: 'custom', label: 'مخصصة' },
];

const CATEGORY_BADGE_MAP: Record<
  NonNullable<QuotationTemplateBundle['category']>,
  { label: string; cls: string }
> = {
  'off-grid': {
    label: 'أوف-جريد',
    cls: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  },
  residential: {
    label: 'منزلي',
    cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  hybrid: {
    label: 'فلل وهجين',
    cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  commercial: {
    label: 'تجاري',
    cls: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  },
  industrial: {
    label: 'صناعي HV',
    cls: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  },
  agricultural: {
    label: 'زراعي',
    cls: 'bg-lime-500/15 text-lime-300 border-lime-500/30',
  },
  protection: {
    label: 'حماية وتوسعة',
    cls: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  },
  custom: {
    label: 'مخصص',
    cls: 'bg-slate-700/60 text-slate-200 border-slate-600',
  },
};

export const QuotationTemplatesDrawer: React.FC<QuotationTemplatesDrawerProps> = ({
  products = [],
  currentProjectName,
  currentSystemDescription,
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
  initialTab = 'bundles',
  comparisonOffers = [],
  energySettings,
  pricingConfig,
  reservedByProductId = {},
  kwhTariffIls = 0.75,
  actorName,
  onInsertComparisonOption,
}) => {
  const [activeTab, setActiveTab] = useState<'bundles' | 'options'>(initialTab);
  const [templates, setTemplates] = useState<QuotationTemplateBundle[]>(() =>
    loadQuotationTemplates()
  );
  const [optionTemplates, setOptionTemplates] = useState<SavedOptionTemplateRecord[]>([]);
  const [refreshLivePrices, setRefreshLivePrices] = useState(true);
  const [selectedOfferToSaveId, setSelectedOfferToSaveId] = useState(
    () => comparisonOffers[0]?.id || ''
  );
  const [optTplName, setOptTplName] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<TemplateCategoryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [newTplName, setNewTplName] = useState('');
  const [newTplDesc, setNewTplDesc] = useState('');
  const [newTplCat, setNewTplCat] = useState<NonNullable<QuotationTemplateBundle['category']>>('custom');
  const [showSaveForm, setShowSaveForm] = useState(false);

  useEffect(() => {
    const unsub = subscribeOptionTemplates(setOptionTemplates);
    return () => unsub();
  }, []);

  useEffect(() => {
    if (comparisonOffers.length > 0 && !comparisonOffers.some((o) => o.id === selectedOfferToSaveId)) {
      setSelectedOfferToSaveId(comparisonOffers[0].id);
    }
  }, [comparisonOffers, selectedOfferToSaveId]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: templates.length };
    for (const tpl of templates) {
      const cat = tpl.category || 'custom';
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (categoryFilter !== 'all' && (tpl.category || 'custom') !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      const itemText = tpl.items
        .map((it) => `${it.name} ${it.sku || ''} ${it.brand || ''} ${it.model || ''}`)
        .join(' ');
      const haystack = `${tpl.name} ${tpl.description || ''} ${tpl.defaultProjectName || ''} ${itemText}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [templates, categoryFilter, searchQuery]);

  const handleSaveCurrentAsTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newTplName.trim();
    if (!cleanName || currentItems.length === 0) return;

    const nowIso = new Date().toISOString();
    const nextList = saveQuotationTemplate({
      id: `qtpl-${Date.now()}`,
      name: cleanName,
      description: newTplDesc.trim() || `${currentItems.length} بنود محفوظة`,
      category: newTplCat,
      defaultProjectName: currentProjectName?.trim() || cleanName,
      systemDescription: currentSystemDescription?.trim() || undefined,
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
    setNewTplCat('custom');
    setShowSaveForm(false);
    onNotify(`تم حفظ قالب العرض «${cleanName}» لإعادة الاستخدام السريع.`);
  };

  const handleDeleteCustomTemplate = (id: string, name: string) => {
    const nextList = deleteQuotationTemplate(id);
    setTemplates(nextList);
    onNotify(`تم حذف القالب «${name}».`);
  };

  const handleSaveOptionTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetOffer = comparisonOffers.find((o) => o.id === selectedOfferToSaveId) || comparisonOffers[0];
    if (!targetOffer) return;
    const saved = await saveOptionTemplate({
      name: optTplName.trim() || targetOffer.commercialName || targetOffer.title,
      offer: targetOffer,
      createdBy: actorName,
    });
    setOptTplName('');
    onNotify(`تم حفظ قالب الخيار «${saved.name}» بنجاح.`);
  };

  const handleDeleteOptionTemplate = async (id: string, name: string) => {
    await deleteOptionTemplate(id);
    onNotify(`تم حذف قالب الخيار «${name}».`);
  };

  const handleApplyOptionTemplate = (tpl: SavedOptionTemplateRecord) => {
    const res = instantiateOptionFromTemplate(tpl, products, {
      indexNum: comparisonOffers.length + 1,
      refreshProductPricesFromInventory: refreshLivePrices,
      pricingConfig,
      energySettings,
      reservedByProductId,
      kwhTariffIls,
    });
    const alerts: string[] = [];
    if (res.missingProducts.length > 0) {
      alerts.push(`أصناف غير موجودة بالمخزون: ${res.missingProducts.join('، ')}`);
    }
    if (res.inactiveProducts.length > 0) {
      alerts.push(`أصناف غير نشطة: ${res.inactiveProducts.join('، ')}`);
    }
    onInsertComparisonOption?.(res.offer, alerts.length > 0 ? alerts.join(' · ') : undefined);
  };

  return (
    <div className="space-y-3 text-xs">
      {onInsertComparisonOption && (
        <div className="grid grid-cols-2 bg-slate-950 border border-slate-800 rounded-xl p-1 gap-1 text-[11px]">
          <button
            type="button"
            onClick={() => setActiveTab('bundles')}
            className={`py-1.5 rounded-lg font-bold transition ${
              activeTab === 'bundles'
                ? 'bg-[#2457C5] text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            قوالب العروض الكاملة ({templates.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('options')}
            className={`py-1.5 rounded-lg font-bold transition ${
              activeTab === 'options'
                ? 'bg-[#2457C5] text-white'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            قوالب خيارات المقارنة ({optionTemplates.length})
          </button>
        </div>
      )}

      {activeTab === 'options' && onInsertComparisonOption ? (
        <div className="space-y-3">
          {comparisonOffers.length > 0 && (
            <form
              onSubmit={handleSaveOptionTemplate}
              className="bg-slate-950 border border-[#2457C5]/40 rounded-xl p-3 space-y-2"
            >
              <div className="font-bold text-sky-300 flex items-center gap-1.5">
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>حفظ خيار من العرض الحالي كقالب متكرر</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={selectedOfferToSaveId}
                  onChange={(e) => setSelectedOfferToSaveId(e.target.value)}
                  className="min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
                >
                  {comparisonOffers.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label} — {o.commercialName || o.title}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={optTplName}
                  onChange={(e) => setOptTplName(e.target.value)}
                  placeholder="اسم القالب (اختياري)..."
                  className="min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="min-h-[34px] px-3 py-1 rounded-lg bg-[#2457C5] hover:bg-[#1e4ab0] text-white font-bold"
                >
                  حفظ قالب الخيار
                </button>
              </div>
            </form>
          )}

          <label className="flex items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 cursor-pointer">
            <span className="flex items-center gap-1.5 text-slate-200 font-bold">
              <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
              <span>تحديث أسعار المعدات تلقائياً من المخزون عند الإدراج</span>
            </span>
            <input
              type="checkbox"
              checked={refreshLivePrices}
              onChange={(e) => setRefreshLivePrices(e.target.checked)}
              className="accent-[#2457C5] w-4 h-4"
            />
          </label>

          {optionTemplates.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/60 p-5 text-center text-slate-400">
              لا توجد قوالب خيارات محفوظة بعد. احفظ أي خيار لاستخدامه فوراً في عروض أخرى.
            </div>
          ) : (
            <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
              {optionTemplates.map((tpl) => {
                const missingCount = [
                  ...(tpl.offerSnapshot.panels || []).map((p) => p.productId),
                  ...(tpl.offerSnapshot.inverters || []).map((i) => i.productId),
                  ...(tpl.offerSnapshot.batteries || []).map((b) => b.productId),
                ]
                  .filter(Boolean)
                  .filter((pid) => !products.some((p) => p.id === pid && p.active !== false)).length;

                return (
                  <div
                    key={tpl.id}
                    className="rounded-xl border border-slate-800 hover:border-[#2457C5]/60 bg-slate-950/90 p-3 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-black text-white text-xs truncate">{tpl.name}</div>
                        <div className="text-[10px] text-slate-400 truncate mt-0.5">
                          {tpl.systemType} · {tpl.phaseType} · {tpl.capacityKw} kWp ·{' '}
                          {tpl.offerSnapshot.batteryKwh > 0
                            ? `${tpl.offerSnapshot.batteryKwh} kWh`
                            : 'بدون بطاريات'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteOptionTemplate(tpl.id, tpl.name)}
                        className="p-1.5 rounded-lg bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 shrink-0"
                        title="حذف القالب"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {missingCount > 0 && (
                      <div className="text-[10px] text-amber-300 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>يحتوي على {missingCount} صنف غير نشط أو غير موجود بالمخزون</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-800/80">
                      <span className="font-mono font-bold text-emerald-300">
                        {formatMoney(tpl.offerSnapshot.finalPriceIls || 0)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleApplyOptionTemplate(tpl)}
                        className="min-h-[32px] px-3 py-1 rounded-lg bg-[#2457C5] hover:bg-[#1e4ab0] text-white font-bold flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>إدراج للمقارنة</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-black text-white flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>قوالب وباقات العروض الجاهزة ({templates.length})</span>
              </h4>
              <p className="text-[11px] text-slate-400">
                أنظمة متكاملة من أصناف المستودع الفعلي، طبّق أي باقة بضغطة واحدة أو احفظ العرض الحالي كقالب.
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
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={newTplDesc}
              onChange={(e) => setNewTplDesc(e.target.value)}
              placeholder="وصف مختصر للقالب (اختياري)"
              className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-300"
            />
            <select
              value={newTplCat}
              onChange={(e) =>
                setNewTplCat(e.target.value as NonNullable<QuotationTemplateBundle['category']>)
              }
              className="w-full min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-200"
            >
              <option value="custom">التصنيف: مخصص</option>
              <option value="off-grid">أوف-جريد</option>
              <option value="residential">منزلي هجين</option>
              <option value="hybrid">فلل وهجين متقدم</option>
              <option value="commercial">تجاري 3 فاز</option>
              <option value="industrial">صناعي HV</option>
              <option value="agricultural">زراعي</option>
              <option value="protection">حماية وتوسعة</option>
            </select>
          </div>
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

      {/* Search & Category Filter Bar */}
      <div className="space-y-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ابحث بالقدرة (5kW، 30kW)، اسم الصنف، أو Deye / Jinko..."
            className="w-full min-h-[38px] bg-slate-950 border border-slate-800 focus:border-amber-500/60 rounded-xl pr-8 pl-8 py-1.5 text-white placeholder:text-slate-500 outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="مسح البحث"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CATEGORY_FILTERS.map((cat) => {
            const count = categoryCounts[cat.id] || 0;
            if (cat.id !== 'all' && count === 0) return null;
            const active = categoryFilter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${
                  active
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600'
                }`}
              >
                {cat.label} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Templates List */}
      <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5">
        {filteredTemplates.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 bg-slate-950/60 p-5 text-center text-slate-400">
            لا توجد قوالب مطابقة للبحث أو التصنيف المحدد.
          </div>
        ) : (
          filteredTemplates.map((tpl) => {
            const hydrated = instantiateQuotationBundle(tpl, products);
            const extrasTotal = sumQuotationExtraCharges(hydrated.extraCharges);
            const calc = computeQuotationTotals(
              hydrated.items,
              hydrated.discount || 0,
              hydrated.taxMode || 'inclusive',
              vatRate,
              extrasTotal,
              hydrated.groups
            );
            const catKey = tpl.category || 'custom';
            const catMeta = CATEGORY_BADGE_MAP[catKey] || CATEGORY_BADGE_MAP.custom;

            const topEquipment = hydrated.items
              .slice(0, 3)
              .map((it) => `${it.qty}× ${it.model || it.name.split(' - ')[0]}`);

            return (
              <div
                key={tpl.id}
                className="rounded-xl border border-slate-800 hover:border-amber-500/45 bg-slate-950/90 p-3 space-y-2 transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${catMeta.cls}`}
                      >
                        {catMeta.label}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {hydrated.taxMode === 'exclusive'
                          ? 'قبل الضريبة'
                          : hydrated.taxMode === 'none'
                            ? 'معفى'
                            : 'شامل الضريبة'}
                      </span>
                    </div>
                    <div className="font-black text-white text-xs leading-snug">{tpl.name}</div>
                    {tpl.description && (
                      <div className="text-[11px] text-slate-400 line-clamp-2">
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

                {/* Key equipment highlights */}
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-300">
                  {topEquipment.map((label, idx) => (
                    <span
                      key={idx}
                      className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 truncate max-w-[190px]"
                    >
                      {label}
                    </span>
                  ))}
                  {hydrated.items.length > 3 && (
                    <span className="text-slate-500">+{hydrated.items.length - 3} أصناف</span>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-800/70">
                  <div className="flex flex-wrap items-center gap-2 text-slate-400 font-mono">
                    <span className="inline-flex items-center gap-1">
                      <Layers className="w-3 h-3 text-amber-400" />
                      {tpl.groups.length} مجموعات · {tpl.items.length} بنود
                    </span>
                    {extrasTotal > 0 && (
                      <span className="inline-flex items-center gap-1 text-slate-400">
                        <Wrench className="w-3 h-3 text-sky-400" />
                        تركيب: {formatMoney(extrasTotal)}
                      </span>
                    )}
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
          })
        )}
      </div>
        </>
      )}
    </div>
  );
};
