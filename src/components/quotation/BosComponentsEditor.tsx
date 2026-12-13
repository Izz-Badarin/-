import React, { useState } from 'react';
import { Layers, Minus, Plus, Trash2, Wrench } from 'lucide-react';
import {
  ComparisonBosCategory,
  ComparisonExtraItem,
  Product,
} from '../../types';
import { resolveLiveProductSellingPrice } from '../../services/quotationWorkflow';
import { useAppSettings } from '../../contexts/SettingsContext';
import { SearchableEquipmentPicker } from './SearchableEquipmentPicker';

export const BOS_CATEGORY_META: Record<
  ComparisonBosCategory,
  { ar: string; en: string; legacyCat: string }
> = {
  dc_breakers: { ar: 'قواطع DC', en: 'DC Breakers', legacyCat: 'breakers' },
  ac_breakers: { ar: 'قواطع AC', en: 'AC Breakers', legacyCat: 'breakers' },
  distribution_boards: { ar: 'لوحات التوزيع', en: 'Distribution Boards', legacyCat: 'breakers' },
  protection: { ar: 'أجهزة الحماية والتأريض (SPD)', en: 'Protection & SPD', legacyCat: 'breakers' },
  cables: { ar: 'كوابل DC / AC', en: 'Cables', legacyCat: 'cables' },
  connectors: { ar: 'موصلات MC4 ومرابط', en: 'Connectors', legacyCat: 'accessories' },
  mounting: { ar: 'قواعد وتثبيت الألواح', en: 'Mounting Structures', legacyCat: 'mounting' },
  iron_metal: { ar: 'أعمال الحديد والهياكل المعدنية', en: 'Iron & Metal Work', legacyCat: 'mounting' },
  installation_materials: { ar: 'مواد التركيب والتمديد', en: 'Installation Materials', legacyCat: 'accessories' },
  labor: { ar: 'أجور التركيب والتشغيل', en: 'Labor', legacyCat: 'service' },
  transport: { ar: 'نقل وتوصيل المعدات', en: 'Transportation', legacyCat: 'service' },
  accessories: { ar: 'إكسسوارات ومستلزمات إضافية', en: 'Additional Accessories', legacyCat: 'accessories' },
};

const BOS_CATEGORIES_ORDERED = Object.keys(BOS_CATEGORY_META) as ComparisonBosCategory[];

interface BosComponentsEditorProps {
  items: ComparisonExtraItem[];
  products: Product[];
  reservedByProductId?: Record<string, number>;
  formatMoney: (ils: number) => string;
  locked?: boolean;
  lang?: 'ar' | 'en';
  onChange: (nextItems: ComparisonExtraItem[]) => void;
}

export const BosComponentsEditor: React.FC<BosComponentsEditorProps> = ({
  items,
  products,
  reservedByProductId = {},
  formatMoney,
  locked = false,
  lang,
  onChange,
}) => {
  const { uiLang } = useAppSettings();
  const isEn = (lang || uiLang) === 'en';
  const [selectedBosCat, setSelectedBosCat] = useState<ComparisonBosCategory>('dc_breakers');
  const [customName, setCustomName] = useState('');
  const [customUnit] = useState(isEn ? 'pcs' : 'قطعة');
  const [customPrice, setCustomPrice] = useState(150);

  const handleAddFromInventory = (prod: Product) => {
    if (locked) return;
    const price = resolveLiveProductSellingPrice(products, prod.id, Number(prod.sellingPrice) || 0);
    let inferredBos: ComparisonBosCategory = selectedBosCat;
    if (prod.category === 'cables') inferredBos = 'cables';
    else if (prod.category === 'mounting') inferredBos = 'mounting';
    else if (prod.category === 'breakers') {
      inferredBos = /ac/i.test(`${prod.name} ${prod.model || ''}`) ? 'ac_breakers' : 'dc_breakers';
    }
    const newItem: ComparisonExtraItem = {
      id: `bos-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      productId: prod.id,
      name: `${prod.brand ? `${prod.brand} ` : ''}${prod.name}`.trim(),
      category: BOS_CATEGORY_META[inferredBos].legacyCat,
      bosCategory: inferredBos,
      unit: prod.unit || (isEn ? 'pcs' : 'قطعة'),
      isCustom: false,
      quantity: 1,
      unitPriceIls: price,
    };
    onChange([...items, newItem]);
  };

  const handleAddCustomBosItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (locked) return;
    const label = customName.trim() || BOS_CATEGORY_META[selectedBosCat][isEn ? 'en' : 'ar'];
    const newItem: ComparisonExtraItem = {
      id: `bos-cust-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      name: label,
      category: BOS_CATEGORY_META[selectedBosCat].legacyCat,
      bosCategory: selectedBosCat,
      unit: customUnit.trim() || (isEn ? 'pcs' : 'قطعة'),
      isCustom: true,
      quantity: 1,
      unitPriceIls: Math.max(0, Number(customPrice) || 0),
    };
    onChange([...items, newItem]);
    setCustomName('');
  };

  const totalExtraIls = items.reduce((s, it) => s + it.quantity * it.unitPriceIls, 0);

  return (
    <div dir={isEn ? 'ltr' : 'rtl'} className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold text-slate-200 flex items-center gap-1.5 text-[11px]">
          <Layers className="w-3.5 h-3.5 text-amber-400" />
          <span>
            {isEn
              ? 'BOS, Protection, Mounting & Custom Items'
              : 'مكونات الحماية والتمديد والتركيب (BOS & Custom Items)'}
          </span>
        </span>
        <span className="font-mono font-bold text-amber-300 text-[11px] tabular-nums">
          {items.length} {isEn ? 'items' : 'بند'} · {formatMoney(totalExtraIls)}
        </span>
      </div>

      {!locked && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 bg-slate-950/75 border border-slate-800 rounded-xl p-2.5">
          <div className="space-y-1.5 min-w-0">
            <label className="block text-[10px] text-slate-400 font-bold">
              {isEn
                ? 'Add BOS item from live inventory (breakers, cables, mounting, accessories)'
                : 'إضافة مكون BOS من المخزون الفعلي (قواطع، كوابل، هياكل، إكسسوارات)'}
            </label>
            <SearchableEquipmentPicker
              products={products}
              categories={['breakers', 'cables', 'mounting', 'accessories']}
              reservedByProductId={reservedByProductId}
              placeholder={
                isEn
                  ? '+ Search breaker / cable / mounting / SPD...'
                  : '+ ابحث لإضافة قاطع / كابل / قاعدة / حماية...'
              }
              formatMoney={formatMoney}
              compact
              onSelect={handleAddFromInventory}
            />
          </div>

          <form onSubmit={handleAddCustomBosItem} className="space-y-1.5 min-w-0">
            <label className="block text-[10px] text-amber-300 font-bold">
              {isEn
                ? 'Or add custom line (steel, labor, transport, custom accessories)'
                : 'أو إضافة بند مخصص (حديد، عمالة، نقل، توزيع، مواد غير مخزنة)'}
            </label>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
              <select
                value={selectedBosCat}
                onChange={(e) => setSelectedBosCat(e.target.value as ComparisonBosCategory)}
                className="min-h-[36px] max-w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[10px] text-sky-300 font-bold"
              >
                {BOS_CATEGORIES_ORDERED.map((cat) => (
                  <option key={cat} value={cat}>
                    {BOS_CATEGORY_META[cat][isEn ? 'en' : 'ar']}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={isEn ? 'Custom item name...' : 'اسم البند المخصص...'}
                className="flex-1 min-w-[110px] min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-white"
              />
              <input
                type="number"
                min={0}
                value={customPrice}
                onChange={(e) => setCustomPrice(Math.max(0, Number(e.target.value) || 0))}
                placeholder="₪"
                className="w-20 min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-amber-300 font-mono text-center"
              />
              <button
                type="submit"
                className="min-h-[36px] px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-[11px] flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isEn ? 'Add' : 'إضافة'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {items.length > 0 && (
        <div className="space-y-1.5">
          {items.map((item, idx) => {
            const catBadge =
              item.bosCategory && BOS_CATEGORY_META[item.bosCategory]
                ? BOS_CATEGORY_META[item.bosCategory][isEn ? 'en' : 'ar']
                : item.category || (isEn ? 'Custom' : 'مخصص');
            return (
              <div
                key={item.id}
                className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-lg p-2 text-[11px]"
              >
                <div className="flex items-center gap-1.5 flex-1 min-w-[160px]">
                  <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-sky-300 text-[9px] font-bold shrink-0">
                    {catBadge}
                  </span>
                  <input
                    type="text"
                    disabled={locked}
                    value={item.name}
                    onChange={(e) =>
                      onChange(
                        items.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it))
                      )
                    }
                    className="w-full min-w-0 bg-transparent border-b border-transparent focus:border-slate-600 text-white text-[11px] focus:outline-none"
                  />
                  {item.isCustom && (
                    <span className="px-1 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[9px] shrink-0">
                      {isEn ? 'Custom' : 'مخصص'}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() =>
                      onChange(
                        items.map((it, i) =>
                          i === idx ? { ...it, quantity: Math.max(1, it.quantity - 1) } : it
                        )
                      )
                    }
                    className="w-7 h-7 rounded bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center disabled:opacity-40"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <input
                    type="number"
                    disabled={locked}
                    min={1}
                    value={item.quantity}
                    onChange={(e) =>
                      onChange(
                        items.map((it, i) =>
                          i === idx
                            ? { ...it, quantity: Math.max(1, Number(e.target.value) || 1) }
                            : it
                        )
                      )
                    }
                    className="w-11 min-h-[28px] bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-white font-mono text-center"
                  />
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() =>
                      onChange(
                        items.map((it, i) =>
                          i === idx ? { ...it, quantity: it.quantity + 1 } : it
                        )
                      )
                    }
                    className="w-7 h-7 rounded bg-slate-800 hover:bg-slate-700 text-white flex items-center justify-center disabled:opacity-40"
                  >
                    <Plus className="w-3 h-3" />
                  </button>

                  <input
                    type="number"
                    disabled={locked}
                    min={0}
                    value={item.unitPriceIls}
                    onChange={(e) =>
                      onChange(
                        items.map((it, i) =>
                          i === idx
                            ? { ...it, unitPriceIls: Math.max(0, Number(e.target.value) || 0) }
                            : it
                        )
                      )
                    }
                    className="w-20 min-h-[28px] bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-white font-mono text-center"
                  />
                  <span className="w-20 font-mono font-bold text-emerald-300 text-left tabular-nums">
                    {formatMoney(item.quantity * item.unitPriceIls)}
                  </span>
                  {!locked && (
                    <button
                      type="button"
                      onClick={() => onChange(items.filter((_, i) => i !== idx))}
                      className="p-1.5 rounded text-rose-400 hover:bg-rose-500/20"
                      title={isEn ? 'Remove item' : 'حذف البند'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {items.length === 0 && (
        <div className="text-[11px] text-slate-400 flex items-center gap-1.5 py-1">
          <Wrench className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span>
            {isEn
              ? 'No detailed BOS lines added — relying on aggregate estimates below, or add lines above.'
              : 'لا توجد بنود BOS تفصيلية مضافة — يتم الاعتماد على التقديرات الإجمالية بالأسفل أو أضف بنوداً من الأعلى.'}
          </span>
        </div>
      )}
    </div>
  );
};

