import React, { useMemo, useState } from 'react';
import {
  Check,
  Eye,
  Package,
  Plus,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import { Product, ProductConnectionType, PublicProductItem } from '../../types';
import { isSvgFallbackImage } from '../../utils/imageCompress';
import { getCategoryFallbackImage } from '../../utils/productThumbnails';

const CATEGORY_LABELS: Record<Product['category'] | 'all', string> = {
  all: 'جميع المنتجات',
  panels: 'ألواح شمسية',
  inverters: 'عواكس وإنفرترات',
  batteries: 'بطاريات تخزين',
  wind: 'طاقة الرياح',
  breakers: 'قواطع وحماية',
  cables: 'كوابل وتمديدات',
  mounting: 'هياكل وتثبيت',
  accessories: 'إكسسوارات',
};

const CATEGORY_ORDER: Array<Product['category'] | 'all'> = [
  'all',
  'panels',
  'inverters',
  'batteries',
  'wind',
  'breakers',
  'cables',
  'mounting',
  'accessories',
];

const STOCK_LABEL: Record<PublicProductItem['stockStatus'], { text: string; tone: string }> = {
  available: { text: 'متوفر بالمستودع', tone: 'text-emerald-600 dark:text-emerald-400' },
  low: { text: 'كمية محدودة', tone: 'text-amber-600 dark:text-amber-400' },
  on_order: { text: 'متاح بالتوريد', tone: 'text-slate-500 dark:text-slate-400' },
  out_of_stock: { text: 'غير متوفر حالياً بالمخزن', tone: 'text-rose-600 dark:text-rose-400' },
};

interface PublicCatalogSectionProps {
  products: PublicProductItem[];
  inquiryIds: Set<string>;
  inquiryCount: number;
  onAddToInquiry: (product: PublicProductItem) => void;
  onOpenInquiryDrawer: () => void;
  sectionTag?: string;
  sectionTitle?: string;
  sectionSubtitle?: string;
}

export const PublicCatalogSection: React.FC<PublicCatalogSectionProps> = ({
  products,
  inquiryIds,
  inquiryCount,
  onAddToInquiry,
  onOpenInquiryDrawer,
  sectionTag,
  sectionTitle,
  sectionSubtitle,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<Product['category'] | 'all'>('all');
  const [selectedConnectionType, setSelectedConnectionType] = useState<'all' | ProductConnectionType>('all');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [activeProduct, setActiveProduct] = useState<PublicProductItem | null>(null);
  const [selectedModalImg, setSelectedModalImg] = useState<string>('');
  const [showAll, setShowAll] = useState(false);

  const openProductModal = (product: PublicProductItem) => {
    setActiveProduct(product);
    const fallback = getCategoryFallbackImage(
      product.category,
      product.model || product.brand || product.name
    );
    setSelectedModalImg(product.imageUrl || product.thumbnailUrl || fallback);
  };

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: products.length };
    for (const p of products) {
      counts[p.category] = (counts[p.category] || 0) + 1;
    }
    return counts;
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (selectedConnectionType !== 'all' && (p.connectionType || 'هجين') !== selectedConnectionType) {
        return false;
      }
      if (onlyAvailable && (p.stockStatus === 'on_order' || p.stockStatus === 'out_of_stock')) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.model.toLowerCase().includes(q) ||
        (p.specs || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery, selectedCategory, selectedConnectionType, onlyAvailable]);

  const displayedProducts = useMemo(() => {
    if (showAll || searchQuery.trim() || selectedCategory !== 'all' || selectedConnectionType !== 'all') {
      return filteredProducts;
    }
    return filteredProducts.slice(0, 9);
  }, [filteredProducts, showAll, searchQuery, selectedCategory, selectedConnectionType]);

  return (
    <section id="products" className="py-10 lg:py-14">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* Section Heading + Inquiry Drawer Trigger */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="text-xs font-bold text-[#06294e] dark:text-[#ff944d]">
              {sectionTag || 'الكتالوج المباشر للمستودع'}
            </div>
            <h2 className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white">
              {sectionTitle || 'معرض المنتجات والمعدات المعتمدة'}
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              {sectionSubtitle ||
                'تشكيلة محدّثة مباشرة من مستودع الشركة لألواح Jinko، انفرترات Deye، بطاريات الليثيوم، ومستلزمات التركيب والحماية.'}
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenInquiryDrawer}
            className="self-start lg:self-auto px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-[#06294e]/25 dark:border-[#f37021]/40 text-[#06294e] dark:text-[#ff944d] text-xs sm:text-sm font-bold flex items-center gap-2 transition whitespace-nowrap shrink-0 shadow-sm dark:shadow-none"
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span>قائمة الاستفسار وطلب عرض السعر</span>
            <span className="font-mono tabular-nums text-white bg-[#06294e] dark:bg-[#f37021] px-2 py-0.5 rounded-md">
              {inquiryCount}
            </span>
          </button>
        </div>

        {/* Search + Availability Filter Toolbar */}
        <div className="bg-white dark:bg-slate-900/80 border border-[#d5e0ec] dark:border-slate-800 rounded-2xl p-4 space-y-4 shadow-[0_4px_20px_-6px_rgba(6,41,78,0.06)] dark:shadow-none">
          <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث باسم المنتج، الماركة (Deye, Jinko)، الموديل أو السعة..."
                aria-label="بحث في المنتجات"
                className="w-full bg-[#f4f7fb] dark:bg-slate-950 border border-[#d5e0ec] dark:border-slate-800 rounded-xl pr-10 pl-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#06294e] dark:focus:border-[#f37021]"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setOnlyAvailable((v) => !v)}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold border transition whitespace-nowrap shrink-0 ${
                  onlyAvailable
                    ? 'bg-[#06294e] text-white border-[#06294e] dark:bg-[#f37021] dark:border-[#f37021]'
                    : 'bg-[#f4f7fb] dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-[#d5e0ec] dark:border-slate-800 hover:border-slate-400 dark:hover:border-slate-700'
                }`}
              >
                {onlyAvailable ? 'عرض المتوفر بالمستودع فقط' : 'تصفية: المتوفر حالياً'}
              </button>
              {(searchQuery || selectedCategory !== 'all' || selectedConnectionType !== 'all' || onlyAvailable) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedCategory('all');
                    setSelectedConnectionType('all');
                    setOnlyAvailable(false);
                  }}
                  className="px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 transition whitespace-nowrap shrink-0"
                >
                  إعادة ضبط
                </button>
              )}
            </div>
          </div>

          {/* Connection Type Quick Filter */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">نوع النظام:</span>
            {(['all', 'أون-جريد', 'أوف-جريد', 'هجين'] as const).map((ct) => {
              const active = selectedConnectionType === ct;
              return (
                <button
                  key={ct}
                  type="button"
                  onClick={() => setSelectedConnectionType(ct)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#f37021] text-white shadow-xs'
                      : 'bg-[#f4f7fb] dark:bg-slate-950/90 text-slate-700 dark:text-slate-300 border border-[#d5e0ec] dark:border-slate-800 hover:border-[#06294e]/40'
                  }`}
                >
                  {ct === 'all' ? 'جميع الأنظمة' : ct}
                </button>
              );
            })}
          </div>

          {/* Interactive Category Tabs */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {CATEGORY_ORDER.filter((cat) => cat === 'all' || (categoryCounts[cat] || 0) > 0).map(
              (cat) => {
                const isActive = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-[#06294e] text-white dark:bg-[#f37021] shadow-sm'
                        : 'bg-[#f4f7fb] dark:bg-slate-950/90 text-slate-700 dark:text-slate-300 hover:text-[#06294e] dark:hover:text-white border border-[#d5e0ec] dark:border-slate-800 hover:border-[#06294e]/35 dark:hover:border-slate-700'
                    }`}
                  >
                    <span>{CATEGORY_LABELS[cat]}</span>
                    <span
                      className={`text-[11px] font-mono tabular-nums ${
                        isActive ? 'text-white/90' : 'text-slate-500'
                      }`}
                    >
                      ({categoryCounts[cat] || 0})
                    </span>
                  </button>
                );
              }
            )}
          </div>
        </div>

        {/* Empty Search State */}
        {filteredProducts.length === 0 ? (
          <div className="bg-white dark:bg-slate-900/60 border border-[#d5e0ec] dark:border-slate-800 rounded-2xl p-10 text-center space-y-3 shadow-sm dark:shadow-none">
            <Package className="w-10 h-10 text-slate-400 dark:text-slate-500 mx-auto" />
            <div className="text-base font-bold text-slate-900 dark:text-white">
              لا توجد منتجات مطابقة لخيارات البحث الحالية
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              جرّب تغيير كلمة البحث أو استعراض جميع التصنيفات المتاحة في المستودع.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('all');
                setSelectedConnectionType('all');
                setOnlyAvailable(false);
              }}
              className="px-4 py-2 rounded-xl bg-[#f37021] text-white text-xs font-bold hover:bg-[#d95d14] transition"
            >
              عرض جميع المنتجات
            </button>
          </div>
        ) : (
          <>
            {/* Uniform Product Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {displayedProducts.map((product) => {
                const isAdded = inquiryIds.has(product.id);
                const stockMeta = STOCK_LABEL[product.stockStatus];
                const fallbackThumb = getCategoryFallbackImage(
                  product.category,
                  product.model || product.brand || product.name
                );
                const cardImageSrc = product.thumbnailUrl || product.imageUrl || fallbackThumb;
                const distinctGallery = Array.from(
                  new Set(
                    [product.imageUrl, ...(product.galleryImages || [])].filter(
                      (u): u is string => Boolean(u) && !isSvgFallbackImage(u)
                    )
                  )
                );

                return (
                  <article
                    key={product.id}
                    className="bg-white dark:bg-slate-900/90 border border-[#d5e0ec] dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col justify-between hover:border-[#06294e]/45 dark:hover:border-[#f37021]/60 hover:-translate-y-0.5 transition-all shadow-[0_4px_18px_-6px_rgba(6,41,78,0.08)] dark:shadow-none"
                  >
                    {/* Visual Backdrop */}
                    <div className="aspect-[4/3] bg-[#f4f7fb] dark:bg-slate-950 border-b border-[#e1eaf3] dark:border-slate-800/80 relative overflow-hidden flex items-center justify-center p-4">
                      <img
                        src={cardImageSrc}
                        alt={product.name}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (target.src !== fallbackThumb) {
                            target.src = fallbackThumb;
                          }
                        }}
                        className="w-full h-full object-contain rounded-lg"
                      />
                      {distinctGallery.length > 1 && (
                        <span className="absolute bottom-2.5 left-2.5 px-2 py-0.5 rounded-lg bg-[#06294e]/85 text-white text-[10px] font-bold backdrop-blur-sm">
                          {distinctGallery.length} صور
                        </span>
                      )}
                    </div>

                    {/* Product Body */}
                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-[#d95d14] dark:text-[#ff944d] font-bold truncate">
                            {CATEGORY_LABELS[product.category]} · {product.brand || 'معتمد'}
                          </span>
                          <span className={`font-semibold whitespace-nowrap shrink-0 ${stockMeta.tone}`}>
                            {stockMeta.text}
                          </span>
                        </div>

                        <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
                          {product.name}
                        </h3>

                        {product.specs && (
                          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                            {product.specs}
                          </p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-slate-200 dark:border-slate-800/80 space-y-3">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-500 dark:text-slate-400">
                            النظام:{' '}
                            <strong className="text-[#06294e] dark:text-slate-200">
                              {product.connectionType || 'هجين'}
                            </strong>
                            {' · '}
                            وحدة: <strong className="text-slate-800 dark:text-slate-200">{product.unit}</strong>
                          </span>
                          {product.model && (
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate max-w-[130px]">
                              {product.model}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onAddToInquiry(product)}
                            className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition whitespace-nowrap ${
                              isAdded
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/40'
                                : product.stockStatus === 'out_of_stock'
                                  ? 'bg-[#f4f7fb] dark:bg-slate-800 hover:bg-[#e8eff7] dark:hover:bg-slate-700 border border-rose-500/35 text-rose-700 dark:text-rose-300'
                                  : 'bg-[#f37021] hover:bg-[#d95d14] text-white'
                            }`}
                          >
                            {isAdded ? (
                              <>
                                <Check className="w-3.5 h-3.5 shrink-0" />
                                <span>في قائمة الاستفسار</span>
                              </>
                            ) : product.stockStatus === 'out_of_stock' ? (
                              <>
                                <Plus className="w-3.5 h-3.5 shrink-0" />
                                <span>استفسر عن موعد التوفر</span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-3.5 h-3.5 shrink-0" />
                                <span>أضف للاستفسار</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => openProductModal(product)}
                            className="py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
                            aria-label={`عرض تفاصيل ${product.name}`}
                          >
                            <Eye className="w-3.5 h-3.5 shrink-0" />
                            <span>التفاصيل</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Expand Remaining Products Button */}
            {filteredProducts.length > displayedProducts.length && (
              <div className="text-center pt-2">
                <button
                  type="button"
                  onClick={() => setShowAll(true)}
                  className="px-6 py-2.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-bold transition shadow-sm dark:shadow-none"
                >
                  عرض جميع المنتجات المتوفرة ({filteredProducts.length})
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Product Specification Quick-View Modal */}
      {activeProduct && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={activeProduct.name}
        >
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="text-xs font-bold text-[#d95d14] dark:text-[#ff944d]">
                {CATEGORY_LABELS[activeProduct.category]} · {activeProduct.brand || 'معتمد'}
              </div>
              <button
                type="button"
                onClick={() => setActiveProduct(null)}
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                aria-label="إغلاق تفاصيل المنتج"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              {(() => {
                const modalFallback = getCategoryFallbackImage(
                  activeProduct.category,
                  activeProduct.model || activeProduct.brand || activeProduct.name
                );
                const modalGallery = Array.from(
                  new Set(
                    [activeProduct.imageUrl, ...(activeProduct.galleryImages || [])].filter(
                      (u): u is string => Boolean(u) && !isSvgFallbackImage(u)
                    )
                  )
                );
                const currentImg =
                  selectedModalImg || activeProduct.imageUrl || modalFallback;

                return (
                  <div className="space-y-2.5">
                    <div className="aspect-[16/9] bg-[#f4f7fb] dark:bg-slate-950 rounded-xl border border-[#d5e0ec] dark:border-slate-800 flex items-center justify-center p-4">
                      <img
                        src={currentImg}
                        alt={activeProduct.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const target = e.currentTarget;
                          if (target.src !== modalFallback) {
                            target.src = modalFallback;
                          }
                        }}
                        className="max-h-full max-w-full object-contain rounded-lg"
                      />
                    </div>
                    {modalGallery.length > 1 && (
                      <div className="flex items-center gap-2 overflow-x-auto pb-1">
                        {modalGallery.map((imgUrl, idx) => {
                          const active = currentImg === imgUrl;
                          return (
                            <button
                              key={`${activeProduct.id}-gal-${idx}`}
                              type="button"
                              onClick={() => setSelectedModalImg(imgUrl)}
                              className={`w-16 h-12 rounded-lg border p-1 bg-[#f4f7fb] dark:bg-slate-950 shrink-0 transition overflow-hidden ${
                                active
                                  ? 'border-[#f37021] ring-2 ring-[#f37021]/30'
                                  : 'border-[#d5e0ec] dark:border-slate-800 hover:border-[#06294e]/45'
                              }`}
                              aria-label={`صورة ${idx + 1}`}
                            >
                              <img
                                src={imgUrl}
                                alt={`${activeProduct.name} ${idx + 1}`}
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  const target = e.currentTarget;
                                  if (target.src !== modalFallback) {
                                    target.src = modalFallback;
                                  }
                                }}
                                className="w-full h-full object-contain"
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="space-y-2">
                <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white leading-snug">
                  {activeProduct.name}
                </h3>
                {activeProduct.specs && (
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {activeProduct.specs}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#f4f7fb] dark:bg-slate-950/70 border border-[#d5e0ec] dark:border-slate-800 rounded-xl p-3.5 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">الموديل</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white">
                    {activeProduct.model || 'قياسي'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">نوع النظام</span>
                  <span className="font-bold text-[#06294e] dark:text-[#ff944d]">
                    {activeProduct.connectionType || 'هجين'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">التوفر</span>
                  <span className={`font-bold ${STOCK_LABEL[activeProduct.stockStatus].tone}`}>
                    {STOCK_LABEL[activeProduct.stockStatus].text}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">وحدة التوريد</span>
                  <span className="font-bold text-[#06294e] dark:text-[#ff944d]">
                    {activeProduct.unit}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    onAddToInquiry(activeProduct);
                    setActiveProduct(null);
                  }}
                  className="flex-1 py-3 px-4 rounded-xl bg-[#f37021] hover:bg-[#d95d14] text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 transition"
                >
                  <Plus className="w-4 h-4" />
                  <span>إضافة لقائمة الاستفسار وطلب عرض السعر</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveProduct(null)}
                  className="py-3 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-bold transition"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
