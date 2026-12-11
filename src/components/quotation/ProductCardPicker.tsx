import React, { useMemo, useState } from 'react';
import {
  BatteryCharging,
  Cable,
  Clock,
  Cpu,
  GripVertical,
  Hash,
  LayoutGrid,
  List,
  Minus,
  Package,
  Plus,
  Search,
  Shield,
  Star,
  Sun,
  Wrench,
  X,
} from 'lucide-react';
import { Product, ProductVariant } from '../../types';
import { getCategoryFallbackImage } from '../../utils/productThumbnails';
import { getProductAvailability } from '../../services/inventoryReservation';
import {
  getFavoriteProductIds,
  getRecentProductIds,
  recordRecentProductId,
  toggleFavoriteProductId,
} from '../../services/quotationWorkflow';
import { QuantityDialog } from './QuantityDialog';

export type PickerCategoryFilter =
  | 'all'
  | 'panels'
  | 'inverters'
  | 'batteries'
  | 'mounting'
  | 'protection'
  | 'cables'
  | 'other';

type QuickScopeFilter = 'all' | 'favorites' | 'recent';

interface ProductCardPickerProps {
  products: Product[];
  reservedByProductId?: Record<string, number>;
  selectedQtyByProductId?: Record<string, number>;
  formatMoney: (ils: number) => string;
  showCostPrice?: boolean;
  enforceStockLimit?: boolean;
  maxCardsHeightClass?: string;
  onAddProduct: (product: Product, qty: number, variant?: ProductVariant) => void;
  onAdjustProductQty?: (productId: string, delta: number, variantId?: string) => void;
  onQuickCustomItem?: (prefillName?: string) => void;
}

const CATEGORY_PILLS: Array<{
  id: PickerCategoryFilter;
  label: string;
}> = [
  { id: 'all', label: 'الكل' },
  { id: 'panels', label: 'ألواح' },
  { id: 'inverters', label: 'انفيرترات' },
  { id: 'batteries', label: 'بطاريات' },
  { id: 'mounting', label: 'هياكل' },
  { id: 'protection', label: 'حمايات' },
  { id: 'cables', label: 'كوابل' },
  { id: 'other', label: 'أخرى' },
];

function mapProductToPickerCat(cat: Product['category']): PickerCategoryFilter {
  if (cat === 'panels') return 'panels';
  if (cat === 'inverters') return 'inverters';
  if (cat === 'batteries') return 'batteries';
  if (cat === 'mounting') return 'mounting';
  if (cat === 'breakers') return 'protection';
  if (cat === 'cables') return 'cables';
  return 'other';
}

function getCategoryIcon(cat: Product['category']) {
  if (cat === 'panels') return Sun;
  if (cat === 'inverters') return Cpu;
  if (cat === 'batteries') return BatteryCharging;
  if (cat === 'breakers') return Shield;
  if (cat === 'cables') return Cable;
  if (cat === 'mounting') return Wrench;
  return Package;
}

export const ProductCardPicker: React.FC<ProductCardPickerProps> = ({
  products,
  reservedByProductId = {},
  selectedQtyByProductId = {},
  formatMoney,
  showCostPrice = true,
  enforceStockLimit = true,
  maxCardsHeightClass = 'max-h-[460px]',
  onAddProduct,
  onAdjustProductQty,
  onQuickCustomItem,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [scopeFilter, setScopeFilter] = useState<QuickScopeFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<PickerCategoryFilter>('all');
  const [subcategoryFilter, setSubcategoryFilter] = useState<string>('all');
  const [brandFilter, setBrandFilter] = useState<string>('all');
  const [showInactive, setShowInactive] = useState(false);
  const [layoutMode, setLayoutMode] = useState<'grid' | 'compact'>('grid');
  const [selectedVariantByProd, setSelectedVariantByProd] = useState<Record<string, string>>({});
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => getFavoriteProductIds());
  const [recentIds, setRecentIds] = useState<string[]>(() => getRecentProductIds());
  const [qtyTargetProduct, setQtyTargetProduct] = useState<{
    product: Product;
    variant?: ProductVariant;
  } | null>(null);

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const recentOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    recentIds.forEach((id, i) => map.set(id, i));
    return map;
  }, [recentIds]);

  const brandOptions = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (p.brand?.trim()) set.add(p.brand.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const subcategoryOptions = useMemo(() => {
    const set = new Set<string>();
    products.forEach((p) => {
      if (
        p.subcategory?.trim() &&
        (categoryFilter === 'all' || mapProductToPickerCat(p.category) === categoryFilter)
      ) {
        set.add(p.subcategory.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [products, categoryFilter]);

  const popularProducts = useMemo(() => {
    const activeOnly = products.filter((p) => p.active !== false);
    const flagged = activeOnly.filter((p) => p.isPopular || favoriteSet.has(p.id));
    if (flagged.length > 0) return flagged.slice(0, 6);
    const priorityOrder: Product['category'][] = ['panels', 'inverters', 'batteries'];
    return [...activeOnly]
      .sort((a, b) => {
        const ai = priorityOrder.indexOf(a.category);
        const bi = priorityOrder.indexOf(b.category);
        return (ai === -1 ? 9 : ai) - (bi === -1 ? 9 : bi);
      })
      .slice(0, 5);
  }, [products, favoriteSet]);

  const filteredProducts = useMemo(() => {
    const tokens = searchTerm
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

    const list = products.filter((p) => {
      if (!showInactive && p.active === false) {
        return false;
      }
      if (scopeFilter === 'favorites' && !favoriteSet.has(p.id) && !p.isPopular) {
        return false;
      }
      if (scopeFilter === 'recent' && !recentOrderMap.has(p.id)) {
        return false;
      }
      if (categoryFilter !== 'all' && mapProductToPickerCat(p.category) !== categoryFilter) {
        return false;
      }
      if (brandFilter !== 'all' && (p.brand || '').trim() !== brandFilter) {
        return false;
      }
      if (subcategoryFilter !== 'all' && (p.subcategory || '').trim() !== subcategoryFilter) {
        return false;
      }
      if (tokens.length === 0) return true;
      const variantsText = (p.variants || [])
        .map((v) => `${v.label} ${v.sku || ''} ${v.specs || ''}`)
        .join(' ');
      const haystack = `${p.name} ${p.nameEn || ''} ${p.brand || ''} ${p.model || ''} ${p.sku || ''} ${p.barcode || ''} ${p.subcategory || ''} ${p.specs || ''} ${p.category} ${variantsText}`.toLowerCase();
      return tokens.every((tk) => haystack.includes(tk));
    });

    if (scopeFilter === 'recent') {
      return [...list].sort(
        (a, b) => (recentOrderMap.get(a.id) ?? 999) - (recentOrderMap.get(b.id) ?? 999)
      );
    }

    return [...list].sort((a, b) => {
      const aFav = favoriteSet.has(a.id) || a.isPopular ? 0 : 1;
      const bFav = favoriteSet.has(b.id) || b.isPopular ? 0 : 1;
      if (aFav !== bFav) return aFav - bFav;
      const aAvail = getProductAvailability(a, reservedByProductId).availableQty > 0 ? 0 : 1;
      const bAvail = getProductAvailability(b, reservedByProductId).availableQty > 0 ? 0 : 1;
      if (aAvail !== bAvail) return aAvail - bAvail;
      return a.name.localeCompare(b.name, 'ar');
    });
  }, [
    products,
    categoryFilter,
    subcategoryFilter,
    brandFilter,
    searchTerm,
    showInactive,
    scopeFilter,
    favoriteSet,
    recentOrderMap,
    reservedByProductId,
  ]);

  const handleInstantAdd = (prod: Product, qty: number, variant?: ProductVariant) => {
    const nextRecents = recordRecentProductId(prod.id);
    setRecentIds(nextRecents);
    onAddProduct(prod, qty, variant);
  };

  const handleToggleFavorite = (e: React.MouseEvent, prodId: string) => {
    e.stopPropagation();
    setFavoriteIds(toggleFavoriteProductId(prodId));
  };

  const resolveVariantFor = (prod: Product): ProductVariant | undefined => {
    if (!prod.variants || prod.variants.length === 0) return undefined;
    const chosenId = selectedVariantByProd[prod.id];
    return prod.variants.find((v) => v.id === chosenId) || prod.variants[0];
  };

  return (
    <div className="space-y-2.5">
      {/* Search + Quick Controls Row */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && searchTerm) {
                e.preventDefault();
                setSearchTerm('');
              }
            }}
            placeholder="بحث فوري بالاسم، الإنجليزية، SKU، الباركود، الماركة..."
            className="w-full min-h-[44px] bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl pr-9 pl-8 py-2 text-xs text-white focus:outline-none"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label="مسح البحث"
              className="absolute left-1.5 top-1/2 -translate-y-1/2 min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {onQuickCustomItem && (
            <button
              type="button"
              onClick={() => onQuickCustomItem(searchTerm.trim() || undefined)}
              className="min-h-[42px] px-2.5 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 font-bold text-[11px] flex items-center gap-1 whitespace-nowrap"
              title="إضافة بند أو خدمة مخصصة للعرض مباشرة"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>بند مخصص</span>
            </button>
          )}
          <div className="inline-flex bg-slate-950 border border-slate-800 rounded-xl p-1 gap-0.5">
            <button
              type="button"
              onClick={() => setLayoutMode('grid')}
              title="عرض بطاقات"
              className={`min-h-[34px] px-2.5 rounded-lg flex items-center justify-center transition ${
                layoutMode === 'grid' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('compact')}
              title="قائمة سريعة"
              className={`min-h-[34px] px-2.5 rounded-lg flex items-center justify-center transition ${
                layoutMode === 'compact'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>

          <label className="min-h-[42px] flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-[11px] text-slate-300 cursor-pointer shrink-0 select-none">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="accent-amber-500 w-3.5 h-3.5"
            />
            <span>غير النشطة</span>
          </label>
        </div>
      </div>

      {/* Scope Tabs (All / Favorites / Recents) + Subcategory & Manufacturer Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex bg-slate-950 border border-slate-800 rounded-xl p-1 gap-1">
          <button
            type="button"
            onClick={() => setScopeFilter('all')}
            className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${
              scopeFilter === 'all' ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:text-white'
            }`}
          >
            الكل ({products.filter((p) => showInactive || p.active !== false).length})
          </button>
          <button
            type="button"
            onClick={() => setScopeFilter('favorites')}
            className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition ${
              scopeFilter === 'favorites'
                ? 'bg-amber-500 text-slate-950'
                : 'text-amber-300 hover:bg-amber-500/10'
            }`}
          >
            <Star className="w-3 h-3 fill-current" />
            <span>المفضلة ({favoriteIds.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setScopeFilter('recent')}
            className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition ${
              scopeFilter === 'recent'
                ? 'bg-amber-500 text-slate-950'
                : 'text-sky-300 hover:bg-sky-500/10'
            }`}
          >
            <Clock className="w-3 h-3" />
            <span>المستخدمة حديثاً ({recentIds.length})</span>
          </button>
        </div>

        {brandOptions.length > 0 && (
          <select
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            aria-label="تصفية حسب الشركة المصنعة"
            className="min-h-[36px] bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1 text-[11px] text-slate-200"
          >
            <option value="all">كل الشركات المصنعة</option>
            {brandOptions.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        )}

        {subcategoryOptions.length > 0 && (
          <select
            value={subcategoryFilter}
            onChange={(e) => setSubcategoryFilter(e.target.value)}
            aria-label="تصفية حسب التصنيف الفرعي"
            className="min-h-[36px] bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1 text-[11px] text-slate-200"
          >
            <option value="all">كل التصنيفات الفرعية</option>
            {subcategoryOptions.map((sub) => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Category Filter Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {CATEGORY_PILLS.map((pill) => {
          const active = categoryFilter === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => {
                setCategoryFilter(pill.id);
                setSubcategoryFilter('all');
              }}
              className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold border transition whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                  : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
              }`}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {/* Instant 1-Click Favorites / Popular Strip */}
      {scopeFilter === 'all' && categoryFilter === 'all' && !searchTerm.trim() && popularProducts.length > 0 && (
        <div className="bg-amber-500/5 border border-amber-500/25 rounded-xl p-2 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-bold text-amber-300">
            <span className="flex items-center gap-1">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              إضافة بضغطة واحدة
            </span>
            <span className="text-[10px] text-slate-400 font-normal hidden sm:inline">
              اضغط للإضافة المباشرة أو اسحب للمجموعة
            </span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-0.5">
            {popularProducts.map((prod) => {
              const avail = getProductAvailability(prod, reservedByProductId);
              const existingQty = selectedQtyByProductId[prod.id] || 0;
              const remainingAddable = Math.max(0, avail.availableQty - existingQty);
              const disabled = enforceStockLimit && remainingAddable <= 0;
              return (
                <button
                  key={`pop-${prod.id}`}
                  type="button"
                  disabled={disabled}
                  draggable={!disabled}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-rawafid-product', prod.id);
                    e.dataTransfer.setData('text/plain', prod.id);
                  }}
                  onClick={() => handleInstantAdd(prod, 1, resolveVariantFor(prod))}
                  className="shrink-0 min-w-[155px] max-w-[185px] min-h-[44px] text-right p-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/50 transition disabled:opacity-45 flex flex-col justify-between gap-1"
                >
                  <div className="font-bold text-white text-[11px] truncate flex items-center justify-between gap-1">
                    <span className="truncate">{prod.name}</span>
                    {existingQty > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-mono text-[10px] font-black shrink-0">
                        {existingQty}×
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-mono font-bold text-emerald-400 tabular-nums">
                      {formatMoney(prod.sellingPrice)}
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        remainingAddable === 0 ? 'text-rose-400' : 'text-slate-400'
                      }`}
                    >
                      متاح: {avail.availableQty}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Product Cards or Compact List */}
      <div className={`${maxCardsHeightClass} overflow-y-auto pr-0.5`}>
        {filteredProducts.length === 0 ? (
          <div className="text-center py-8 px-3 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-400 space-y-3">
            <p>لا توجد منتجات مطابقة للبحث أو الفلاتر الحالية.</p>
            {onQuickCustomItem && (
              <button
                type="button"
                onClick={() => onQuickCustomItem(searchTerm.trim() || undefined)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-300 font-bold text-xs inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>
                  {searchTerm.trim()
                    ? `إضافة «${searchTerm.trim()}» كبند مخصص`
                    : 'إضافة بند أو خدمة مخصصة'}
                </span>
              </button>
            )}
          </div>
        ) : layoutMode === 'compact' ? (
          <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-slate-950/90 overflow-hidden">
            {filteredProducts.map((prod) => {
              const chosenVariant = resolveVariantFor(prod);
              const effPrice =
                chosenVariant && typeof chosenVariant.sellingPrice === 'number'
                  ? chosenVariant.sellingPrice
                  : prod.sellingPrice;
              const avail = getProductAvailability(prod, reservedByProductId);
              const existingQty = selectedQtyByProductId[prod.id] || 0;
              const remainingAddable = Math.max(0, avail.availableQty - existingQty);
              const disabled = enforceStockLimit && remainingAddable <= 0;
              const isFav = favoriteSet.has(prod.id);

              return (
                <div
                  key={prod.id}
                  draggable={!disabled}
                  onDragStart={(e) => {
                    if (disabled) return;
                    e.dataTransfer.setData('application/x-rawafid-product', prod.id);
                    e.dataTransfer.setData('text/plain', prod.id);
                  }}
                  className="p-2.5 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 hover:bg-slate-900/70 transition"
                >
                  <div className="min-w-0 flex-1 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => handleToggleFavorite(e, prod.id)}
                      aria-label={isFav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-amber-400 shrink-0"
                    >
                      <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400 text-amber-400' : ''}`} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-white text-xs truncate">{prod.name}</div>
                      <div className="text-[10px] text-slate-400 truncate font-mono">
                        {prod.brand}
                        {prod.sku ? ` · ${prod.sku}` : ''}
                        {prod.unit ? ` · ${prod.unit}` : ''} · متاح: {avail.availableQty}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="font-mono font-black text-emerald-400 text-xs tabular-nums">
                      {formatMoney(effPrice)}
                    </span>

                    {existingQty > 0 && onAdjustProductQty ? (
                      <div className="inline-flex items-center rounded-lg border border-amber-500/40 bg-slate-900 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => onAdjustProductQty(prod.id, -1, chosenVariant?.id)}
                          className="min-w-[42px] min-h-[42px] md:min-w-[36px] md:min-h-[36px] flex items-center justify-center text-slate-200 hover:bg-slate-800"
                          aria-label="إنقاص"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="px-2 font-mono font-black text-xs text-amber-300 tabular-nums">
                          {existingQty}
                        </span>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => handleInstantAdd(prod, 1, chosenVariant)}
                          className="min-w-[42px] min-h-[42px] md:min-w-[36px] md:min-h-[36px] flex items-center justify-center bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-40"
                          aria-label="زيادة"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => handleInstantAdd(prod, 1, chosenVariant)}
                        className="min-h-[42px] md:min-h-[36px] px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-black text-xs flex items-center gap-1 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{disabled ? 'نفذ' : 'إضافة'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => setQtyTargetProduct({ product: prod, variant: chosenVariant })}
                      title="إدخال كمية محددة"
                      className="min-w-[42px] min-h-[42px] md:min-w-[36px] md:min-h-[36px] rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 flex items-center justify-center disabled:opacity-40"
                    >
                      <Hash className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {filteredProducts.map((prod) => {
              const chosenVariant = resolveVariantFor(prod);
              const effPrice =
                chosenVariant && typeof chosenVariant.sellingPrice === 'number'
                  ? chosenVariant.sellingPrice
                  : prod.sellingPrice;
              const effCost =
                chosenVariant && typeof chosenVariant.costPrice === 'number'
                  ? chosenVariant.costPrice
                  : prod.costPrice || prod.supplierPrice;
              const avail = getProductAvailability(prod, reservedByProductId);
              const existingQty = selectedQtyByProductId[prod.id] || 0;
              const remainingAddable = Math.max(0, avail.availableQty - existingQty);
              const disabled = enforceStockLimit && remainingAddable <= 0;
              const CatIcon = getCategoryIcon(prod.category);
              const fallbackThumb = getCategoryFallbackImage(prod.category, prod.brand || prod.name);
              const imgSrc = prod.thumbnailUrl || prod.imageUrl || fallbackThumb;
              const isFav = favoriteSet.has(prod.id);

              return (
                <div
                  key={prod.id}
                  draggable={!disabled}
                  onDragStart={(e) => {
                    if (disabled) return;
                    e.dataTransfer.setData('application/x-rawafid-product', prod.id);
                    e.dataTransfer.setData('text/plain', prod.id);
                  }}
                  className={`rounded-xl border bg-slate-950/90 p-3 flex flex-col justify-between gap-2 transition ${
                    existingQty > 0
                      ? 'border-amber-500/55 ring-1 ring-amber-500/20'
                      : disabled
                        ? 'border-rose-500/25 opacity-65'
                        : 'border-slate-800 hover:border-amber-500/50 cursor-grab active:cursor-grabbing'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-slate-800 bg-slate-900 shrink-0">
                      <img
                        src={imgSrc}
                        alt={prod.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          if (e.currentTarget.src !== fallbackThumb) e.currentTarget.src = fallbackThumb;
                        }}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute bottom-0.5 left-0.5 p-0.5 rounded bg-slate-950/85 text-amber-400">
                        <CatIcon className="w-2.5 h-2.5" />
                      </span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-1">
                        <h4 className="font-bold text-white text-xs leading-snug line-clamp-2">
                          {prod.name}
                        </h4>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => handleToggleFavorite(e, prod.id)}
                            aria-label={isFav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
                            className="p-1 rounded-md text-slate-500 hover:text-amber-400"
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400 text-amber-400' : ''}`}
                            />
                          </button>
                          <GripVertical className="w-3.5 h-3.5 text-slate-600 hidden sm:block" />
                        </div>
                      </div>
                      <div className="text-[10px] text-slate-400 truncate mt-0.5">
                        {prod.brand}
                        {prod.model ? ` · ${prod.model}` : ''}
                        {prod.sku ? ` · ${prod.sku}` : ''}
                      </div>
                      {(prod.unit || prod.warranty) && (
                        <div className="text-[10px] text-slate-400 truncate mt-0.5">
                          {prod.unit || 'قطعة'}
                          {prod.warranty ? ` · ضمان: ${prod.warranty}` : ''}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Variants Dropdown if present */}
                  {prod.variants && prod.variants.length > 0 && (
                    <select
                      value={chosenVariant?.id || prod.variants[0].id}
                      onChange={(e) =>
                        setSelectedVariantByProd((prev) => ({
                          ...prev,
                          [prod.id]: e.target.value,
                        }))
                      }
                      aria-label="اختر سعة أو متغير الصنف"
                      className="w-full min-h-[34px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-[11px] text-amber-200 font-semibold"
                    >
                      {prod.variants.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                          {typeof v.sellingPrice === 'number'
                            ? ` — ${formatMoney(v.sellingPrice)}`
                            : ''}
                        </option>
                      ))}
                    </select>
                  )}

                  {/* Stock & Price strip */}
                  <div className="flex items-center justify-between gap-2 text-[11px] bg-slate-900/90 border border-slate-800/80 rounded-lg px-2.5 py-1.5">
                    <div className="flex flex-col">
                      <span className="text-[10px] text-slate-400">
                        المتاح: <strong className="font-mono text-white tabular-nums">{avail.availableQty}</strong>
                        {avail.reservedQty > 0 && (
                          <span className="text-amber-400 font-mono mr-1">({avail.reservedQty} محجوز)</span>
                        )}
                      </span>
                      <span className="text-[10px] font-bold text-slate-300 mt-0.5">
                        {avail.badgeText}
                      </span>
                    </div>

                    <div className="text-left">
                      <div className="font-mono font-black text-emerald-400 text-xs tabular-nums">
                        {formatMoney(effPrice)}
                      </div>
                      {showCostPrice && (
                        <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                          شراء: {formatMoney(effCost)}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Direct 1-click Add or Inline Stepper + Optional Bulk Qty button */}
                  <div className="flex items-center gap-1.5">
                    {existingQty > 0 && onAdjustProductQty ? (
                      <div className="flex-1 min-h-[44px] flex items-center justify-between rounded-lg border border-amber-500/50 bg-slate-900 overflow-hidden">
                        <button
                          type="button"
                          onClick={() => onAdjustProductQty(prod.id, -1, chosenVariant?.id)}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-200 hover:bg-slate-800 font-bold"
                          aria-label="إنقاص الكمية"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="font-mono font-black text-xs text-amber-300 tabular-nums">
                          في العرض: {existingQty}
                        </span>
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => handleInstantAdd(prod, 1, chosenVariant)}
                          className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-amber-500 hover:bg-amber-400 text-slate-950 disabled:bg-slate-800 disabled:text-slate-500 font-bold"
                          aria-label="إضافة وحدة واحدة"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => handleInstantAdd(prod, 1, chosenVariant)}
                        className="flex-1 min-h-[44px] py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-black text-xs flex items-center justify-center gap-1 transition whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{disabled ? 'نفذ من المخزون' : 'إضافة سريعة'}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => setQtyTargetProduct({ product: prod, variant: chosenVariant })}
                      title="تحديد كمية مخصصة"
                      className="min-w-[44px] min-h-[44px] rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-amber-300 flex items-center justify-center disabled:opacity-40 transition shrink-0"
                    >
                      <Hash className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <QuantityDialog
        open={Boolean(qtyTargetProduct)}
        product={qtyTargetProduct?.product || null}
        reservedByProductId={reservedByProductId}
        existingSelectedQty={
          qtyTargetProduct ? selectedQtyByProductId[qtyTargetProduct.product.id] || 0 : 0
        }
        formatMoney={formatMoney}
        enforceStockLimit={enforceStockLimit}
        onClose={() => setQtyTargetProduct(null)}
        onConfirm={(prod, qty) => handleInstantAdd(prod, qty, qtyTargetProduct?.variant)}
      />
    </div>
  );
};
