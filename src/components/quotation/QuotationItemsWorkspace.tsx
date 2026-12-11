import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  Copy,
  FolderPlus,
  GripVertical,
  Layers,
  Minus,
  Plus,
  RefreshCw,
  Tag,
  Trash2,
} from 'lucide-react';
import { Product, QuotationItem, QuotationProductGroup } from '../../types';
import { getProductAvailability } from '../../services/inventoryReservation';
import {
  computeGroupFinancials,
  computeItemLineFinancials,
} from '../../services/quotationWorkflow';

const UNIT_OPTIONS = ['قطعة', 'لوح', 'متر', 'طقم', 'كيلوواط', 'خدمة', 'ساعة', 'لفة'];
const WARRANTY_SUGGESTIONS = [
  '12 سنة مصنعية + 25 سنة إنتاج',
  '5 سنوات على الانفيرتر',
  '5 سنوات للبطارية',
  '5 سنوات استبدال',
  'سنتان تركيب وتشغيل',
];

interface QuotationItemsWorkspaceProps {
  items: QuotationItem[];
  groups: QuotationProductGroup[];
  products: Product[];
  reservedByProductId: Record<string, number>;
  pricingMode: 'sell_prices' | 'cost_plus';
  currencySymbol: string;
  canViewFinancials: boolean;
  convertFromIls: (ils: number) => number;
  convertToIls: (displayVal: number) => number;
  formatMoney: (ils: number) => string;
  onAddGroup: (title?: string) => string;
  onUpdateGroup: (groupId: string, patch: Partial<QuotationProductGroup>) => void;
  onDeleteGroup: (groupId: string) => void;
  onDuplicateGroup: (groupId: string) => void;
  onMoveGroup: (groupId: string, dir: -1 | 1) => void;
  onUpdateItem: (idx: number, patch: Partial<QuotationItem>) => void;
  onDuplicateItem: (idx: number) => void;
  onRemoveItemRequest: (idx: number) => void;
  onMoveItem: (idx: number, dir: -1 | 1) => void;
  onReorderItemTo: (fromIdx: number, toIdx: number, targetGroupId?: string) => void;
  onSwapItemProduct: (idx: number, newProductId: string) => void;
  onAddQuickCustomItem: (groupId?: string) => void;
  onDropProductFromCatalog: (productId: string, targetGroupId?: string) => void;
  onSwitchToSellPricesMode?: () => void;
  onOpenCatalogForGroup?: (groupId?: string) => void;
}

export const QuotationItemsWorkspace: React.FC<QuotationItemsWorkspaceProps> = ({
  items,
  groups,
  products,
  reservedByProductId,
  pricingMode,
  currencySymbol,
  canViewFinancials,
  convertFromIls,
  convertToIls,
  formatMoney,
  onAddGroup,
  onUpdateGroup,
  onDeleteGroup,
  onDuplicateGroup,
  onMoveGroup,
  onUpdateItem,
  onDuplicateItem,
  onRemoveItemRequest,
  onMoveItem,
  onReorderItemTo,
  onSwapItemProduct,
  onAddQuickCustomItem,
  onDropProductFromCatalog,
  onSwitchToSellPricesMode,
  onOpenCatalogForGroup,
}) => {
  const [expandedDetailsByIdx, setExpandedDetailsByIdx] = useState<Record<number, boolean>>({});
  const [swapItemIdx, setSwapItemIdx] = useState<number | null>(null);
  const [dragOverZone, setDragOverZone] = useState<string | null>(null);
  const [newGroupNameInput, setNewGroupNameInput] = useState('');

  const sortedGroups = useMemo(
    () => [...groups].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [groups]
  );

  const groupFinancials = useMemo(
    () => computeGroupFinancials(items, sortedGroups),
    [items, sortedGroups]
  );

  const groupIdSet = useMemo(() => new Set(sortedGroups.map((g) => g.id)), [sortedGroups]);

  const indexedItems = useMemo(
    () => items.map((item, idx) => ({ item, idx })),
    [items]
  );

  const ungroupedEntries = useMemo(
    () => indexedItems.filter(({ item }) => !item.groupId || !groupIdSet.has(item.groupId)),
    [indexedItems, groupIdSet]
  );

  const handleZoneDrop = (e: React.DragEvent, targetGroupId?: string, targetItemIdx?: number) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverZone(null);

    const movedIdxRaw = e.dataTransfer.getData('application/x-rawafid-item-idx');
    if (movedIdxRaw !== '') {
      const fromIdx = Number(movedIdxRaw);
      if (Number.isInteger(fromIdx) && fromIdx >= 0 && fromIdx < items.length) {
        const destIdx = typeof targetItemIdx === 'number' ? targetItemIdx : items.length - 1;
        onReorderItemTo(fromIdx, destIdx, targetGroupId);
      }
      return;
    }

    const prodId =
      e.dataTransfer.getData('application/x-rawafid-product') ||
      e.dataTransfer.getData('text/plain');
    if (prodId) {
      onDropProductFromCatalog(prodId, targetGroupId);
    }
  };

  const handleCreateGroupSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onAddGroup(newGroupNameInput.trim() || undefined);
    setNewGroupNameInput('');
  };

  const renderDesktopRows = (entries: Array<{ item: QuotationItem; idx: number }>, zoneGroupId?: string) => (
    <div className="hidden md:block overflow-x-auto">
      <table className="w-full text-right text-xs border-collapse">
        <thead>
          <tr className="bg-slate-950/90 text-slate-400 border-b border-slate-800 text-[11px]">
            <th className="py-2.5 px-2 w-14 text-center">#</th>
            <th className="py-2.5 px-2.5 min-w-[210px]">البند والمواصفات</th>
            <th className="py-2.5 px-2 w-28 text-center">الكمية</th>
            <th className="py-2.5 px-2 w-24">الوحدة</th>
            <th className="py-2.5 px-2 w-28">سعر الوحدة ({currencySymbol})</th>
            {canViewFinancials && (
              <th className="py-2.5 px-2 w-24">التكلفة ({currencySymbol})</th>
            )}
            <th className="py-2.5 px-2 w-28 text-center">الخصم (% / {currencySymbol})</th>
            <th className="py-2.5 px-2.5 w-28 text-left">الصافي</th>
            <th className="py-2.5 px-2 w-28 text-center">إجراءات</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/70">
          {entries.map(({ item, idx }) => {
            const linkedProd = products.find((p) => p.id === item.productId);
            const avail = linkedProd ? getProductAvailability(linkedProd, reservedByProductId) : null;
            const unitCostIls =
              typeof item.costPriceSnapshot === 'number' && item.costPriceSnapshot >= 0
                ? item.costPriceSnapshot
                : linkedProd
                  ? Number(linkedProd.costPrice || linkedProd.supplierPrice || 0)
                  : Math.round((Number(item.price) || 0) * 0.78);
            const lineFin = computeItemLineFinancials(item);
            const effectiveUnitPrice =
              lineFin.qty > 0 ? lineFin.netTotal / lineFin.qty : lineFin.unitPrice;
            const lineDisplayTotal =
              pricingMode === 'cost_plus' ? item.qty * unitCostIls : lineFin.netTotal;
            const belowMinPrice =
              Boolean(
                linkedProd?.minSellingPrice &&
                  linkedProd.minSellingPrice > 0 &&
                  effectiveUnitPrice < linkedProd.minSellingPrice
              );
            const belowCostPrice =
              Boolean(
                canViewFinancials &&
                  unitCostIls > 0 &&
                  effectiveUnitPrice > 0 &&
                  effectiveUnitPrice < unitCostIls
              );
            const isExpanded = Boolean(expandedDetailsByIdx[idx]);

            return (
              <React.Fragment key={`${item.productId}-${idx}`}>
                <tr
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-rawafid-item-idx', String(idx));
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleZoneDrop(e, zoneGroupId, idx)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setExpandedDetailsByIdx((p) => ({ ...p, [idx]: false }));
                      if (swapItemIdx === idx) setSwapItemIdx(null);
                    }
                  }}
                  className={`group transition hover:bg-slate-900/70 ${
                    belowMinPrice || belowCostPrice ? 'bg-rose-950/15' : ''
                  }`}
                >
                  <td className="py-2 px-2 text-center align-top">
                    <div className="inline-flex items-center gap-1 pt-1">
                      <GripVertical className="w-3.5 h-3.5 text-slate-600 cursor-grab shrink-0" />
                      <span className="font-mono font-bold text-amber-400 tabular-nums">
                        {idx + 1}
                      </span>
                    </div>
                  </td>

                  <td className="py-2 px-2.5 align-top space-y-1">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={item.name}
                        onChange={(e) => onUpdateItem(idx, { name: e.target.value })}
                        className="flex-1 min-w-0 min-h-[34px] bg-slate-950/80 border border-slate-800 focus:border-amber-500 rounded-lg px-2 py-1 text-white font-bold focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedDetailsByIdx((p) => ({ ...p, [idx]: !p[idx] }))
                        }
                        title="الوصف والكفالة والمجموعة"
                        className={`min-h-[32px] px-2 rounded-lg border text-[10px] font-bold transition shrink-0 ${
                          isExpanded
                            ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        تفاصيل
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                      {item.sku && <span className="font-mono">SKU: {item.sku}</span>}
                      {item.variantLabel && (
                        <span className="text-amber-300 font-semibold">{item.variantLabel}</span>
                      )}
                      {avail ? (
                        <span
                          className={`font-semibold ${
                            avail.availableQty <= 0
                              ? 'text-rose-400'
                              : avail.availableQty <= 15
                                ? 'text-amber-300'
                                : 'text-emerald-400'
                          }`}
                        >
                          متاح: {avail.availableQty}
                        </span>
                      ) : (
                        <span>{item.isCustom ? 'بند مخصص' : 'بند نظام'}</span>
                      )}
                      {linkedProd?.wholesalePrice && linkedProd.wholesalePrice > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            if (pricingMode === 'cost_plus') onSwitchToSellPricesMode?.();
                            onUpdateItem(idx, { price: linkedProd.wholesalePrice });
                          }}
                          className="text-sky-300 hover:underline font-semibold"
                        >
                          تطبيق الجملة ({formatMoney(linkedProd.wholesalePrice)})
                        </button>
                      )}
                    </div>
                  </td>

                  <td className="py-2 px-2 align-top">
                    <div className="inline-flex w-full items-center bg-slate-950 border border-slate-700 rounded-lg overflow-hidden">
                      <button
                        type="button"
                        onClick={() => onUpdateItem(idx, { qty: Math.max(1, item.qty - 1) })}
                        className="p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                        aria-label="إنقاص"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <input
                        type="number"
                        min={1}
                        value={item.qty}
                        onChange={(e) =>
                          onUpdateItem(idx, { qty: Math.max(1, Number(e.target.value) || 1) })
                        }
                        className="w-11 bg-transparent text-white text-center font-mono font-bold text-xs py-1 focus:outline-none tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={() => onUpdateItem(idx, { qty: item.qty + 1 })}
                        className="p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
                        aria-label="زيادة"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </td>

                  <td className="py-2 px-2 align-top">
                    <select
                      value={item.unit || 'قطعة'}
                      onChange={(e) => onUpdateItem(idx, { unit: e.target.value })}
                      className="w-full min-h-[34px] bg-slate-950 border border-slate-800 rounded-lg px-1.5 py-1 text-slate-200 text-[11px]"
                    >
                      {!UNIT_OPTIONS.includes(item.unit || 'قطعة') && item.unit && (
                        <option value={item.unit}>{item.unit}</option>
                      )}
                      {UNIT_OPTIONS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </td>

                  <td className="py-2 px-2 align-top space-y-1">
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={Number(convertFromIls(item.price).toFixed(2))}
                      onChange={(e) => {
                        const nextSell = convertToIls(Math.max(0, Number(e.target.value) || 0));
                        if (pricingMode === 'cost_plus') {
                          onSwitchToSellPricesMode?.();
                        }
                        onUpdateItem(idx, { price: nextSell });
                      }}
                      className={`w-full min-h-[34px] bg-slate-950 rounded-lg px-2 py-1 text-center font-mono tabular-nums border ${
                        belowMinPrice
                          ? 'border-rose-500 text-rose-300 font-bold'
                          : pricingMode === 'sell_prices'
                            ? 'border-amber-500/55 text-amber-300 font-bold'
                            : 'border-slate-700 text-slate-300'
                      }`}
                    />
                    {belowMinPrice && linkedProd?.minSellingPrice && (
                      <div className="text-[9px] text-rose-400 font-bold flex items-center gap-0.5 leading-tight">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>حد: {formatMoney(linkedProd.minSellingPrice)}</span>
                      </div>
                    )}
                    {belowCostPrice && (
                      <div className="text-[9px] text-amber-400 font-bold flex items-center gap-0.5 leading-tight">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>أقل من التكلفة!</span>
                      </div>
                    )}
                  </td>

                  {canViewFinancials && (
                    <td className="py-2 px-2 align-top">
                      <input
                        type="number"
                        min={0}
                        step="any"
                        value={Number(convertFromIls(unitCostIls).toFixed(2))}
                        onChange={(e) =>
                          onUpdateItem(idx, {
                            costPriceSnapshot: convertToIls(
                              Math.max(0, Number(e.target.value) || 0)
                            ),
                          })
                        }
                        className={`w-full min-h-[34px] bg-slate-950 rounded-lg px-2 py-1 text-center font-mono tabular-nums border ${
                          pricingMode === 'cost_plus'
                            ? 'border-sky-500/60 text-sky-200 font-bold'
                            : 'border-slate-800 text-slate-400'
                        }`}
                      />
                    </td>
                  )}

                  <td className="py-2 px-2 align-top">
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step="0.5"
                        title="خصم نسبة مئوية %"
                        value={item.discountPercent || 0}
                        onChange={(e) =>
                          onUpdateItem(idx, {
                            discountPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                            discountAmount: 0,
                          })
                        }
                        className="w-14 min-h-[34px] bg-slate-950 border border-slate-800 rounded-lg px-1 py-1 text-center font-mono text-rose-300 tabular-nums"
                      />
                      <input
                        type="number"
                        min={0}
                        step="any"
                        title={`خصم ثابت (${currencySymbol})`}
                        placeholder={currencySymbol}
                        value={
                          item.discountAmount
                            ? Number(convertFromIls(item.discountAmount).toFixed(2))
                            : ''
                        }
                        onChange={(e) => {
                          const amt = convertToIls(Math.max(0, Number(e.target.value) || 0));
                          onUpdateItem(idx, {
                            discountAmount: amt,
                            discountPercent: amt > 0 ? 0 : item.discountPercent,
                          });
                        }}
                        className="w-16 min-h-[34px] bg-slate-950 border border-slate-800 rounded-lg px-1 py-1 text-center font-mono text-amber-300 placeholder:text-slate-600 tabular-nums"
                      />
                    </div>
                  </td>

                  <td className="py-2 px-2.5 align-top text-left">
                    <div className="font-mono font-black text-amber-400 tabular-nums pt-1.5">
                      {formatMoney(lineDisplayTotal)}
                    </div>
                  </td>

                  <td className="py-2 px-2 align-top">
                    <div className="flex items-center justify-center gap-1 pt-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMoveItem(idx, -1)}
                        className="p-1 rounded-md bg-slate-950 hover:bg-slate-800 disabled:opacity-30 text-slate-300"
                        title="للأعلى"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === items.length - 1}
                        onClick={() => onMoveItem(idx, 1)}
                        className="p-1 rounded-md bg-slate-950 hover:bg-slate-800 disabled:opacity-30 text-slate-300"
                        title="للأسفل"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateItem(idx)}
                        className="p-1 rounded-md bg-slate-950 hover:bg-slate-800 text-teal-300"
                        title="تكرار البند"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      {products.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSwapItemIdx(swapItemIdx === idx ? null : idx)}
                          className="p-1 rounded-md bg-slate-950 hover:bg-slate-800 text-sky-300"
                          title="تبديل بصنف آخر"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveItemRequest(idx)}
                        className="p-1 rounded-md bg-rose-500/10 hover:bg-rose-500/20 text-rose-400"
                        title="حذف البند"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>

                {swapItemIdx === idx && (
                  <tr className="bg-slate-950/90">
                    <td colSpan={canViewFinancials ? 9 : 8} className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <select
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) {
                              onSwapItemProduct(idx, e.target.value);
                              setSwapItemIdx(null);
                            }
                          }}
                          className="flex-1 bg-slate-900 border border-sky-500/40 rounded-lg px-2.5 py-1.5 text-[11px] text-white"
                        >
                          <option value="">-- اختر منتجاً بديلاً من المستودع --</option>
                          {products.map((p) => {
                            const pAvail = getProductAvailability(p, reservedByProductId);
                            return (
                              <option key={p.id} value={p.id} disabled={pAvail.availableQty <= 0}>
                                {p.name} ({formatMoney(p.sellingPrice)}) — متاح: {pAvail.availableQty}
                              </option>
                            );
                          })}
                        </select>
                        <button
                          type="button"
                          onClick={() => setSwapItemIdx(null)}
                          className="px-2.5 py-1 text-[11px] text-slate-400 hover:text-white"
                        >
                          إلغاء
                        </button>
                      </div>
                    </td>
                  </tr>
                )}

                {isExpanded && (
                  <tr className="bg-slate-950/60">
                    <td colSpan={canViewFinancials ? 9 : 8} className="px-4 py-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">
                            الوصف الفني (يظهر بالتقرير)
                          </label>
                          <input
                            type="text"
                            value={item.description || ''}
                            onChange={(e) => onUpdateItem(idx, { description: e.target.value })}
                            placeholder="المواصفات الفنية..."
                            className="w-full min-h-[34px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-200"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">الكفالة</label>
                          <input
                            type="text"
                            list="workspace-warranty-suggestions"
                            value={item.warranty || ''}
                            onChange={(e) => onUpdateItem(idx, { warranty: e.target.value })}
                            placeholder="مثال: 5 سنوات"
                            className="w-full min-h-[34px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-emerald-300"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">المجموعة</label>
                          <select
                            value={item.groupId || ''}
                            onChange={(e) =>
                              onUpdateItem(idx, { groupId: e.target.value || undefined })
                            }
                            className="w-full min-h-[34px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white"
                          >
                            <option value="">بدون مجموعة (بنود عامة)</option>
                            {sortedGroups.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.title}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] text-slate-400 mb-1">
                            خصائص ومواصفات إضافية (Specs)
                          </label>
                          <input
                            type="text"
                            value={item.specs || ''}
                            onChange={(e) => onUpdateItem(idx, { specs: e.target.value })}
                            placeholder="مثال: IP65 / 48V / N-Type TopCon"
                            className="w-full min-h-[34px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-200"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">
                            ملاحظة خاصة بالبند
                          </label>
                          <input
                            type="text"
                            value={item.notes || ''}
                            onChange={(e) => onUpdateItem(idx, { notes: e.target.value })}
                            placeholder="ملاحظة داخلية أو للتنفيذ..."
                            className="w-full min-h-[34px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-200"
                          />
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const renderMobileCards = (entries: Array<{ item: QuotationItem; idx: number }>) => (
    <div className="md:hidden space-y-2.5 p-2.5">
      {entries.map(({ item, idx }) => {
        const linkedProd = products.find((p) => p.id === item.productId);
        const avail = linkedProd ? getProductAvailability(linkedProd, reservedByProductId) : null;
        const unitCostIls =
          typeof item.costPriceSnapshot === 'number' && item.costPriceSnapshot >= 0
            ? item.costPriceSnapshot
            : linkedProd
              ? Number(linkedProd.costPrice || linkedProd.supplierPrice || 0)
              : Math.round((Number(item.price) || 0) * 0.78);
        const lineFin = computeItemLineFinancials(item);
        const effectiveUnitPrice =
          lineFin.qty > 0 ? lineFin.netTotal / lineFin.qty : lineFin.unitPrice;
        const lineDisplayTotal =
          pricingMode === 'cost_plus' ? item.qty * unitCostIls : lineFin.netTotal;
        const belowMinPrice =
          Boolean(
            linkedProd?.minSellingPrice &&
              linkedProd.minSellingPrice > 0 &&
              effectiveUnitPrice < linkedProd.minSellingPrice
          );
        const belowCostPrice =
          Boolean(
            canViewFinancials &&
              unitCostIls > 0 &&
              effectiveUnitPrice > 0 &&
              effectiveUnitPrice < unitCostIls
          );
        const isExpanded = Boolean(expandedDetailsByIdx[idx]);

        return (
          <div
            key={`mob-${item.productId}-${idx}`}
            className={`rounded-xl border p-3 space-y-2.5 bg-slate-950/90 ${
              belowMinPrice || belowCostPrice ? 'border-rose-500/60' : 'border-slate-800'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-1">
                  <span className="font-mono font-black text-amber-400">#{idx + 1}</span>
                  {avail && (
                    <span className={avail.availableQty <= 0 ? 'text-rose-400' : 'text-emerald-400'}>
                      · متاح {avail.availableQty}
                    </span>
                  )}
                  {item.sku && <span className="font-mono">· {item.sku}</span>}
                </div>
                <input
                  type="text"
                  value={item.name}
                  onChange={(e) => onUpdateItem(idx, { name: e.target.value })}
                  className="w-full min-h-[44px] bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-1.5 text-white font-bold text-xs"
                />
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => onDuplicateItem(idx)}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-900 border border-slate-700 text-teal-300 flex items-center justify-center"
                  aria-label="تكرار"
                >
                  <Copy className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveItemRequest(idx)}
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center"
                  aria-label="حذف"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="block text-[10px] text-slate-400 mb-1">الكمية ({item.unit || 'قطعة'})</span>
                <div className="inline-flex w-full items-center bg-slate-900 border border-slate-700 rounded-xl overflow-hidden">
                  <button
                    type="button"
                    onClick={() => onUpdateItem(idx, { qty: Math.max(1, item.qty - 1) })}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-200 hover:bg-slate-800"
                    aria-label="إنقاص"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <input
                    type="number"
                    min={1}
                    value={item.qty}
                    onChange={(e) =>
                      onUpdateItem(idx, { qty: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className="w-full min-h-[44px] bg-transparent text-white text-center font-mono font-bold text-sm focus:outline-none tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => onUpdateItem(idx, { qty: item.qty + 1 })}
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-200 hover:bg-slate-800"
                    aria-label="زيادة"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-[10px] text-slate-400 mb-1">
                  سعر الوحدة ({currencySymbol})
                </span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={Number(convertFromIls(item.price).toFixed(2))}
                  onChange={(e) => {
                    const nextSell = convertToIls(Math.max(0, Number(e.target.value) || 0));
                    if (pricingMode === 'cost_plus') onSwitchToSellPricesMode?.();
                    onUpdateItem(idx, { price: nextSell });
                  }}
                  className="w-full min-h-[44px] bg-slate-900 border border-amber-500/50 rounded-xl px-2.5 text-center font-mono font-bold text-amber-300 text-sm tabular-nums"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-800/80 text-xs">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setExpandedDetailsByIdx((p) => ({ ...p, [idx]: !p[idx] }))}
                  className="min-h-[44px] px-3 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 text-[11px] font-bold"
                >
                  {isExpanded ? 'إخفاء التفاصيل' : 'خصم · وصف · ملاحظة'}
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMoveItem(idx, -1)}
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-900 border border-slate-800 text-slate-300 flex items-center justify-center disabled:opacity-35"
                    aria-label="للأعلى"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === items.length - 1}
                    onClick={() => onMoveItem(idx, 1)}
                    className="min-w-[44px] min-h-[44px] rounded-xl bg-slate-900 border border-slate-800 text-slate-300 flex items-center justify-center disabled:opacity-35"
                    aria-label="للأسفل"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="font-mono font-black text-amber-400 text-sm tabular-nums">
                {formatMoney(lineDisplayTotal)}
              </div>
            </div>

            {belowMinPrice && linkedProd?.minSellingPrice && (
              <div className="text-[11px] text-rose-400 font-bold flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>أقل من الحد الأدنى المسموح ({formatMoney(linkedProd.minSellingPrice)})</span>
              </div>
            )}
            {belowCostPrice && (
              <div className="text-[11px] text-amber-400 font-bold flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>تحذير: سعر البيع أقل من سعر التكلفة ({formatMoney(unitCostIls)})</span>
              </div>
            )}

            {isExpanded && (
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800 text-[11px]">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-1">الوحدة</label>
                  <select
                    value={item.unit || 'قطعة'}
                    onChange={(e) => onUpdateItem(idx, { unit: e.target.value })}
                    className="w-full min-h-[42px] bg-slate-900 border border-slate-700 rounded-lg px-2 text-white"
                  >
                    {UNIT_OPTIONS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] text-rose-300 mb-1">خصم البند %</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={item.discountPercent || 0}
                    onChange={(e) =>
                      onUpdateItem(idx, {
                        discountPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                        discountAmount: 0,
                      })
                    }
                    className="w-full min-h-[42px] bg-slate-900 border border-slate-700 rounded-lg px-2 text-center font-mono text-rose-300"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-amber-300 mb-1">
                    خصم ثابت ({currencySymbol})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={
                      item.discountAmount
                        ? Number(convertFromIls(item.discountAmount).toFixed(2))
                        : 0
                    }
                    onChange={(e) => {
                      const amt = convertToIls(Math.max(0, Number(e.target.value) || 0));
                      onUpdateItem(idx, {
                        discountAmount: amt,
                        discountPercent: amt > 0 ? 0 : item.discountPercent,
                      });
                    }}
                    className="w-full min-h-[42px] bg-slate-900 border border-slate-700 rounded-lg px-2 text-center font-mono text-amber-300"
                  />
                </div>
                {canViewFinancials && (
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">
                      التكلفة ({currencySymbol})
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={Number(convertFromIls(unitCostIls).toFixed(2))}
                      onChange={(e) =>
                        onUpdateItem(idx, {
                          costPriceSnapshot: convertToIls(
                            Math.max(0, Number(e.target.value) || 0)
                          ),
                        })
                      }
                      className="w-full min-h-[42px] bg-slate-900 border border-slate-700 rounded-lg px-2 text-center font-mono text-sky-300"
                    />
                  </div>
                )}
                <div className={canViewFinancials ? 'col-span-2' : ''}>
                  <label className="block text-[10px] text-slate-400 mb-1">المجموعة</label>
                  <select
                    value={item.groupId || ''}
                    onChange={(e) => onUpdateItem(idx, { groupId: e.target.value || undefined })}
                    className="w-full min-h-[42px] bg-slate-900 border border-slate-700 rounded-lg px-2 text-white"
                  >
                    <option value="">بدون مجموعة</option>
                    {sortedGroups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2">
                  <input
                    type="text"
                    value={item.description || ''}
                    onChange={(e) => onUpdateItem(idx, { description: e.target.value })}
                    placeholder="الوصف الفني بالتقرير"
                    className="w-full min-h-[42px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 text-slate-200"
                  />
                </div>
                <div className="col-span-2">
                  <input
                    type="text"
                    value={item.specs || ''}
                    onChange={(e) => onUpdateItem(idx, { specs: e.target.value })}
                    placeholder="المواصفات الفنية الإضافية (Specs)"
                    className="w-full min-h-[42px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 text-slate-200"
                  />
                </div>
                <div className="col-span-2">
                  <input
                    type="text"
                    value={item.warranty || ''}
                    onChange={(e) => onUpdateItem(idx, { warranty: e.target.value })}
                    placeholder="الكفالة"
                    className="w-full min-h-[42px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 text-emerald-300"
                  />
                </div>
                <div className="col-span-2">
                  <input
                    type="text"
                    value={item.notes || ''}
                    onChange={(e) => onUpdateItem(idx, { notes: e.target.value })}
                    placeholder="ملاحظة خاصة بالبند"
                    className="w-full min-h-[42px] bg-slate-900 border border-slate-700 rounded-lg px-2.5 text-slate-200"
                  />
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-3">
      {/* Group Creation & Quick Actions Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-950/75 border border-slate-800 rounded-2xl p-3">
        <div className="flex items-center gap-2 text-xs">
          <Layers className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="font-black text-white">بنود ومجموعات عرض السعر ({items.length})</span>
          {sortedGroups.length > 0 && (
            <span className="text-[11px] text-slate-400 font-mono">
              · {sortedGroups.length} مجموعات
            </span>
          )}
        </div>

        <form onSubmit={handleCreateGroupSubmit} className="flex flex-wrap items-center gap-1.5">
          <input
            type="text"
            value={newGroupNameInput}
            onChange={(e) => setNewGroupNameInput(e.target.value)}
            placeholder="اسم مجموعة جديدة (مثلاً: نظام البطاريات)"
            className="min-h-[38px] bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white flex-1 sm:w-56"
          />
          <button
            type="submit"
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-bold text-xs flex items-center gap-1 whitespace-nowrap"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>+ مجموعة</span>
          </button>
          <button
            type="button"
            onClick={() => onAddQuickCustomItem(sortedGroups[0]?.id)}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 font-bold text-xs flex items-center gap-1 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>بند مخصص</span>
          </button>
        </form>
      </div>

      {/* Render Each Product Group */}
      {sortedGroups.map((group, gIdx) => {
        const groupEntries = indexedItems.filter(({ item }) => item.groupId === group.id);
        const fin = groupFinancials.byGroupId[group.id] || {
          subtotal: 0,
          discountAmount: 0,
          netTotal: 0,
          itemCount: 0,
        };
        const isZoneOver = dragOverZone === group.id;

        return (
          <div
            key={group.id}
            onDragOver={(e) => {
              e.preventDefault();
              if (dragOverZone !== group.id) setDragOverZone(group.id);
            }}
            onDragLeave={() => {
              if (dragOverZone === group.id) setDragOverZone(null);
            }}
            onDrop={(e) => handleZoneDrop(e, group.id)}
            className={`rounded-2xl border bg-slate-900/95 overflow-hidden transition ${
              isZoneOver ? 'border-amber-500 ring-2 ring-amber-500/30' : 'border-slate-800'
            }`}
          >
            {/* Group Header */}
            <div className="bg-slate-950/85 border-b border-slate-800 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onUpdateGroup(group.id, { collapsed: !group.collapsed })}
                    className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white shrink-0"
                    aria-label={group.collapsed ? 'توسيع المجموعة' : 'طي المجموعة'}
                  >
                    {group.collapsed ? (
                      <ChevronLeft className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  <input
                    type="text"
                    value={group.title}
                    onChange={(e) => onUpdateGroup(group.id, { title: e.target.value })}
                    className="min-w-0 flex-1 bg-transparent border border-transparent focus:border-amber-500/60 focus:bg-slate-900 rounded-lg px-2 py-1 text-sm font-black text-amber-300 focus:outline-none"
                    placeholder="عنوان المجموعة"
                  />
                  <span className="text-[11px] font-mono text-slate-400 shrink-0">
                    ({groupEntries.length})
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[11px]">
                    <Tag className="w-3 h-3 text-rose-400" />
                    <span className="text-slate-400">خصم %:</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      value={group.discountPercent || 0}
                      onChange={(e) =>
                        onUpdateGroup(group.id, {
                          discountPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
                          discountAmount: 0,
                        })
                      }
                      className="w-12 bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-center font-mono text-rose-300 tabular-nums"
                    />
                  </div>

                  <div className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 font-mono text-xs font-black text-emerald-400 tabular-nums">
                    {formatMoney(fin.netTotal)}
                  </div>

                  {onOpenCatalogForGroup && (
                    <button
                      type="button"
                      onClick={() => onOpenCatalogForGroup(group.id)}
                      className="min-h-[32px] px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[11px] font-bold flex items-center gap-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>صنف</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onAddQuickCustomItem(group.id)}
                    className="min-h-[32px] px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-sky-300 text-[11px] font-bold"
                    title="بند مخصص داخل هذه المجموعة"
                  >
                    + مخصص
                  </button>

                  <button
                    type="button"
                    disabled={gIdx === 0}
                    onClick={() => onMoveGroup(group.id, -1)}
                    className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 disabled:opacity-35"
                    title="تحريك المجموعة للأعلى"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={gIdx === sortedGroups.length - 1}
                    onClick={() => onMoveGroup(group.id, 1)}
                    className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 disabled:opacity-35"
                    title="تحريك المجموعة للأسفل"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateGroup(group.id)}
                    className="p-1.5 rounded-lg bg-slate-900 border border-slate-800 text-teal-300 hover:bg-slate-800"
                    title="نسخ المجموعة وبنودها"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteGroup(group.id)}
                    className="p-1.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-400 hover:bg-rose-500/20"
                    title="حذف المجموعة (تبقى البنود ضمن البنود العامة)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {!group.collapsed && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={group.description || ''}
                    onChange={(e) => onUpdateGroup(group.id, { description: e.target.value })}
                    placeholder="وصف مختصر للمجموعة (اختياري — يظهر بالتقرير)"
                    className="bg-slate-900/70 border border-slate-800 rounded-lg px-2.5 py-1 text-[11px] text-slate-300"
                  />
                  <input
                    type="text"
                    value={group.notes || ''}
                    onChange={(e) => onUpdateGroup(group.id, { notes: e.target.value })}
                    placeholder="ملاحظة خاصة بهذه المجموعة (اختياري)"
                    className="bg-slate-900/70 border border-slate-800 rounded-lg px-2.5 py-1 text-[11px] text-slate-300"
                  />
                </div>
              )}
            </div>

            {!group.collapsed && (
              <>
                {groupEntries.length === 0 ? (
                  <div className="py-6 px-4 text-center text-xs text-slate-400">
                    اسحب أي صنف من الكتالوج إلى هنا، أو اضغط «+ صنف» للإضافة المباشرة.
                  </div>
                ) : (
                  <>
                    {renderDesktopRows(groupEntries, group.id)}
                    {renderMobileCards(groupEntries)}
                  </>
                )}
              </>
            )}
          </div>
        );
      })}

      {/* Ungrouped / Default Items Zone */}
      {(ungroupedEntries.length > 0 || sortedGroups.length === 0) && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (dragOverZone !== 'ungrouped') setDragOverZone('ungrouped');
          }}
          onDragLeave={() => {
            if (dragOverZone === 'ungrouped') setDragOverZone(null);
          }}
          onDrop={(e) => handleZoneDrop(e, undefined)}
          className={`rounded-2xl border bg-slate-900/95 overflow-hidden transition ${
            dragOverZone === 'ungrouped'
              ? 'border-amber-500 ring-2 ring-amber-500/30'
              : 'border-slate-800'
          }`}
        >
          {sortedGroups.length > 0 && (
            <div className="bg-slate-950/80 border-b border-slate-800 px-3.5 py-2 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-300">
                بنود عامة ({ungroupedEntries.length})
              </span>
              <span className="text-[11px] text-slate-500">يمكنك نقل أي بند لمجموعة عبر زر «تفاصيل»</span>
            </div>
          )}

          {ungroupedEntries.length === 0 ? (
            <div className="py-10 px-4 text-center space-y-2">
              <p className="text-slate-300 font-bold text-sm">ابدأ بإضافة المكونات من لوحة الكتالوج</p>
              <p className="text-xs text-slate-400">
                اضغط «إضافة سريعة» على أي صنف في الكتالوج، أو اختر باقة جاهزة (6kW–60kW)، أو أنشئ مجموعات منظمة.
              </p>
              <div className="pt-2 flex flex-wrap justify-center gap-2">
                {onOpenCatalogForGroup && (
                  <button
                    type="button"
                    onClick={() => onOpenCatalogForGroup(undefined)}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>تصفح الكتالوج وإضافة منتجات</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onAddQuickCustomItem(undefined)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-300 font-bold text-xs inline-flex items-center gap-1.5 border border-slate-700"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة بند مخصص</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {renderDesktopRows(ungroupedEntries, undefined)}
              {renderMobileCards(ungroupedEntries)}
            </>
          )}
        </div>
      )}

      <datalist id="workspace-warranty-suggestions">
        {WARRANTY_SUGGESTIONS.map((w) => (
          <option key={w} value={w} />
        ))}
      </datalist>
    </div>
  );
};
