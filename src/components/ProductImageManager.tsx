import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Globe,
  Image as ImageIcon,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { Product } from '../types';
type ProductCategory = Product['category'];
import {
  isSafeImageUrl,
  isSvgFallbackImage,
  processImageWithThumbnail,
  sanitizeImageUrl,
} from '../utils/imageCompress';
import { getCategoryFallbackImage } from '../utils/productThumbnails';
import { getFirebaseAuthHeaders } from '../firebase';

export interface ProductImageCandidate {
  url: string;
  thumbnailUrl?: string;
  title?: string;
  source?: string;
}

export interface ProductImagePayload {
  imageUrl: string;
  thumbnailUrl?: string;
  galleryImages: string[];
}

const CLIENT_FALLBACK_KEYWORDS: Record<string, string[]> = {
  panels: ['photovoltaic solar panel', 'monocrystalline solar panel'],
  inverters: ['solar power inverter', 'hybrid solar inverter'],
  batteries: ['lithium battery energy storage', 'LiFePO4 battery pack'],
  wind: ['wind turbine generator', 'wind power turbine'],
  breakers: ['circuit breaker electrical', 'surge protection electrical'],
  cables: ['solar power cable wire', 'electrical copper cable'],
  mounting: ['solar panel mounting bracket', 'aluminum solar rail'],
  accessories: ['MC4 solar connector', 'solar electrical tool'],
};

async function searchWikimediaDirectClient(queryText: string): Promise<ProductImageCandidate[]> {
  try {
    const endpoint =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6` +
      `&gsrsearch=${encodeURIComponent(queryText)}&gsrlimit=6&prop=imageinfo&iiprop=url|mime|size` +
      `&iiurlwidth=640&format=json&origin=*`;
    const resp = await fetch(endpoint);
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{ url?: string; thumburl?: string; mime?: string; width?: number }>;
          }
        >;
      };
    };
    const pages = Object.values(data.query?.pages || {});
    const out: ProductImageCandidate[] = [];
    for (const p of pages) {
      const info = p.imageinfo?.[0];
      if (!info?.url || !info.url.startsWith('https://')) continue;
      if (info.mime && !/^image\/(jpeg|jpg|png|webp)$/i.test(info.mime)) continue;
      if (info.width && info.width < 200) continue;
      out.push({
        url: info.thumburl || info.url,
        thumbnailUrl: info.thumburl || info.url,
        title: String(p.title || queryText).replace(/^File:/i, '').slice(0, 120),
        source: 'wikimedia',
      });
    }
    return out.slice(0, 6);
  } catch {
    return [];
  }
}

const CLIENT_ARABIC_TERM_MAP: Array<[string, string]> = [
  ['لوح', 'solar panel'],
  ['عاكس', 'solar inverter'],
  ['انفرتر', 'solar inverter'],
  ['بطارية', 'LiFePO4 battery'],
  ['توربين', 'wind turbine'],
  ['قاطع', 'MCB circuit breaker'],
  ['اسكوار', 'aluminum mounting bracket'],
  ['كابل', 'electrical copper cable'],
  ['كيبل', 'solar cable'],
  ['مضخة', 'solar water pump'],
  ['صواعق', 'surge protector DIN rail'],
  ['مرابط', 'solar mounting clamp'],
];

export async function searchProductImagesOnline(params: {
  name?: string;
  brand?: string;
  model?: string;
  category?: ProductCategory | string;
}): Promise<ProductImageCandidate[]> {
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    if (authHeaders.Authorization) {
      const resp = await fetch('/api/products/search-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          name: params.name || '',
          brand: params.brand || '',
          model: params.model || '',
          category: params.category || 'accessories',
        }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { candidates?: ProductImageCandidate[] };
        const list = Array.isArray(data.candidates)
          ? data.candidates.filter((c) => c && isSafeImageUrl(c.url))
          : [];
        if (list.length > 0) return list;
      }
    }
  } catch {
    // Fallback to direct Wikimedia CORS query below
  }

  const catKey = String(params.category || 'accessories').toLowerCase();
  const terms = CLIENT_FALLBACK_KEYWORDS[catKey] || CLIENT_FALLBACK_KEYWORDS.accessories;
  const rawName = String(params.name || '');
  const matchedAr = CLIENT_ARABIC_TERM_MAP.find(([ar]) => rawName.includes(ar))?.[1] || '';
  const english = [params.brand, params.model, matchedAr || terms[0]]
    .filter((s): s is string => Boolean(s && /[a-zA-Z0-9]/.test(s)))
    .join(' ')
    .trim();
  const primary = await searchWikimediaDirectClient(english || terms[0]);
  if (primary.length > 0) return primary;
  return searchWikimediaDirectClient(terms[1] || terms[0]);
}

export async function autoFetchBestProductImage(params: {
  name?: string;
  brand?: string;
  model?: string;
  category: ProductCategory;
}): Promise<{ imageUrl: string; thumbnailUrl?: string; matchedOnline: boolean }> {
  const candidates = await searchProductImagesOnline(params);
  const first = candidates[0];
  if (first && isSafeImageUrl(first.url)) {
    return {
      imageUrl: sanitizeImageUrl(first.url, 60_000),
      thumbnailUrl: sanitizeImageUrl(first.thumbnailUrl || first.url, 45_000) || undefined,
      matchedOnline: true,
    };
  }
  return {
    imageUrl: getCategoryFallbackImage(params.category, params.model || params.brand || params.name),
    thumbnailUrl: undefined,
    matchedOnline: false,
  };
}

interface ProductImageManagerProps {
  name: string;
  category: ProductCategory;
  brand?: string;
  model?: string;
  specs?: string;
  imageUrl: string;
  thumbnailUrl?: string;
  galleryImages?: string[];
  onChange: (next: ProductImagePayload) => void;
  onSuggestedSpecs?: (specs: string) => void;
}

export const ProductImageManager: React.FC<ProductImageManagerProps> = ({
  name,
  category,
  brand = '',
  model = '',
  specs = '',
  imageUrl,
  thumbnailUrl,
  galleryImages = [],
  onChange,
  onSuggestedSpecs,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [urlInput, setUrlInput] = useState('');
  const [showUrlPanel, setShowUrlPanel] = useState(false);
  const [searchingWeb, setSearchingWeb] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [candidates, setCandidates] = useState<ProductImageCandidate[]>([]);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const fallbackImg = getCategoryFallbackImage(category, model || brand || name);
  const activePrimary = sanitizeImageUrl(imageUrl, 180_000) || fallbackImg;
  const activeGallery = Array.isArray(galleryImages)
    ? galleryImages.filter((g) => Boolean(g) && !isSvgFallbackImage(g)).slice(0, 6)
    : [];
  const isFallback = isSvgFallbackImage(activePrimary);

  const commitChange = (
    nextPrimary: string,
    nextThumb?: string,
    nextGallery: string[] = activeGallery
  ) => {
    const cleanPrimary = sanitizeImageUrl(nextPrimary, 180_000) || fallbackImg;
    const cleanGallery = Array.from(
      new Set(
        nextGallery
          .map((g) => sanitizeImageUrl(g, 180_000))
          .filter((g) => Boolean(g) && !isSvgFallbackImage(g))
      )
    ).slice(0, 6);

    onChange({
      imageUrl: cleanPrimary,
      thumbnailUrl: nextThumb ? sanitizeImageUrl(nextThumb, 45_000) : undefined,
      galleryImages: cleanGallery,
    });
  };

  const applyNewPhoto = (url: string, thumb?: string, addToGallery = true) => {
    const nextGallery =
      addToGallery && !isSvgFallbackImage(url)
        ? [url, ...activeGallery.filter((g) => g !== url)].slice(0, 6)
        : activeGallery;
    commitChange(url, thumb, nextGallery);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setStatusMsg(null);
    try {
      const { imageUrl: mainDataUrl, thumbnailUrl: thumbnailDataUrl } =
        await processImageWithThumbnail(file);
      applyNewPhoto(mainDataUrl, thumbnailDataUrl, true);
      setStatusMsg({ type: 'ok', text: 'تم رفع وضغط الصورة وإضافتها لمعرض المنتج.' });
    } catch {
      setStatusMsg({ type: 'err', text: 'تعذر قراءة ملف الصورة، يرجى اختيار صورة JPG أو PNG أو WebP صالحة.' });
    }
  };

  const handleApplyExternalUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed || !isSafeImageUrl(trimmed) || trimmed.startsWith('data:image/svg+xml')) {
      setStatusMsg({ type: 'err', text: 'يرجى إدخال رابط صورة يبدأ بـ https:// أو http:// بشكل صحيح.' });
      return;
    }
    applyNewPhoto(trimmed, trimmed, true);
    setUrlInput('');
    setShowUrlPanel(false);
    setStatusMsg({ type: 'ok', text: 'تم اعتماد رابط الصورة الخارجي وإضافته للمعرض.' });
  };

  const handleWebSearch = async () => {
    setSearchingWeb(true);
    setStatusMsg(null);
    try {
      const results = await searchProductImagesOnline({ name, brand, model, category });
      setCandidates(results);
      if (results.length === 0) {
        setStatusMsg({
          type: 'err',
          text: 'لم يتم العثور على صور مطابقة عبر البحث التلقائي؛ يمكنك التوليد بالذكاء الاصطناعي أو إدخال رابط مباشر.',
        });
      } else {
        setStatusMsg({
          type: 'ok',
          text: `تم العثور على ${results.length} صور مقترحة — اختر الصورة الأنسب أو أضفها للمعرض.`,
        });
      }
    } finally {
      setSearchingWeb(false);
    }
  };

  const handleAiGenerate = async () => {
    if (!name.trim()) {
      setStatusMsg({ type: 'err', text: 'يرجى كتابة اسم الصنف أولاً قبل توليد الصورة بالذكاء الاصطناعي.' });
      return;
    }
    setGeneratingAi(true);
    setStatusMsg(null);
    try {
      const authHeaders = await getFirebaseAuthHeaders();
      if (!authHeaders.Authorization) {
        setStatusMsg({
          type: 'err',
          text: 'يرجى تسجيل الدخول بحساب مخوّل لتوليد صور المنتجات بالذكاء الاصطناعي.',
        });
        return;
      }
      const resp = await fetch('/api/ai/generate-product-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({
          name: name.trim(),
          category,
          brand: brand.trim(),
          model: model.trim(),
          specs: specs.trim(),
        }),
      });
      const data = await resp.json().catch(() => ({}));
      const rawGeneratedUrl =
        typeof data?.imageUrl === 'string'
          ? data.imageUrl
          : typeof data?.dataUrl === 'string'
            ? data.dataUrl
            : '';
      if (!resp.ok || !rawGeneratedUrl) {
        setStatusMsg({
          type: 'err',
          text: typeof data?.error === 'string' ? data.error : 'تعذر توليد الصورة حالياً.',
        });
        return;
      }

      let finalMain = rawGeneratedUrl;
      let finalThumb: string | undefined;
      try {
        const compressed = await processImageWithThumbnail(finalMain);
        finalMain = compressed.imageUrl;
        finalThumb = compressed.thumbnailUrl;
      } catch {
        // Use returned dataUrl if canvas conversion unavailable
      }
      applyNewPhoto(finalMain, finalThumb, true);
      if (typeof data.suggestedSpecs === 'string' && data.suggestedSpecs.trim() && onSuggestedSpecs) {
        onSuggestedSpecs(data.suggestedSpecs.trim());
      }
      setStatusMsg({ type: 'ok', text: 'تم توليد صورة تجارية احترافية بالذكاء الاصطناعي وإضافتها للمعرض.' });
    } catch {
      setStatusMsg({ type: 'err', text: 'تعذر الاتصال بخدمة التوليد؛ تأكد من استقرار الشبكة.' });
    } finally {
      setGeneratingAi(false);
    }
  };

  const handleMoveGallery = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= activeGallery.length) return;
    const copy = [...activeGallery];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    commitChange(activePrimary, thumbnailUrl, copy);
  };

  const handleRemoveGalleryItem = (url: string) => {
    const remaining = activeGallery.filter((g) => g !== url);
    if (activePrimary === url) {
      const nextPrimary = remaining[0] || fallbackImg;
      commitChange(nextPrimary, remaining[0] ? undefined : undefined, remaining);
    } else {
      commitChange(activePrimary, thumbnailUrl, remaining);
    }
  };

  return (
    <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-amber-400" />
          <span className="text-xs font-bold text-slate-200">
            إدارة صور المنتج ({activeGallery.length}/6 في المعرض)
          </span>
          <span
            className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
              isFallback
                ? 'bg-slate-800 text-slate-300 border border-slate-700'
                : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
            }`}
          >
            {isFallback ? 'صورة فئة افتراضية' : 'صورة مخصصة معتمدة'}
          </span>
        </div>

        {!isFallback && (
          <button
            type="button"
            onClick={() => commitChange(fallbackImg, undefined, activeGallery)}
            className="text-[11px] text-slate-400 hover:text-amber-400 flex items-center gap-1 transition"
          >
            <RefreshCw className="w-3 h-3" />
            استعادة افتراضي الفئة
          </button>
        )}
      </div>

      {/* Primary Preview + 4 Acquisition Actions */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
        <div className="w-28 h-24 rounded-xl bg-slate-900 border border-slate-700 overflow-hidden shrink-0 flex items-center justify-center relative">
          <img
            src={activePrimary}
            alt={name || 'معاينة المنتج'}
            referrerPolicy="no-referrer"
            onError={(e) => {
              const target = e.currentTarget;
              if (target.src !== fallbackImg) target.src = fallbackImg;
            }}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="flex-1 w-full space-y-2">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {/* 1. Manual Upload */}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-bold text-slate-200 flex items-center justify-center gap-1.5 transition"
            >
              <Upload className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>رفع من الجهاز</span>
            </button>

            {/* 2. External Link */}
            <button
              type="button"
              onClick={() => setShowUrlPanel((v) => !v)}
              className={`px-2.5 py-2 rounded-lg border text-[11px] font-bold flex items-center justify-center gap-1.5 transition ${
                showUrlPanel
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
              }`}
            >
              <Link2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>رابط خارجي</span>
            </button>

            {/* 3. Auto Internet Search */}
            <button
              type="button"
              disabled={searchingWeb}
              onClick={handleWebSearch}
              className="px-2.5 py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-[11px] font-bold text-sky-300 flex items-center justify-center gap-1.5 transition disabled:opacity-60"
            >
              {searchingWeb ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Globe className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{searchingWeb ? 'جاري البحث...' : 'بحث من الإنترنت'}</span>
            </button>

            {/* 4. AI Generation */}
            <button
              type="button"
              disabled={generatingAi}
              onClick={handleAiGenerate}
              className="px-2.5 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-[11px] font-bold text-amber-300 flex items-center justify-center gap-1.5 transition disabled:opacity-60"
            >
              {generatingAi ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{generatingAi ? 'جاري التوليد...' : 'توليد بالذكاء'}</span>
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileUpload}
            className="hidden"
          />

          {!isFallback && !activeGallery.includes(activePrimary) && activeGallery.length < 6 && (
            <button
              type="button"
              onClick={() => applyNewPhoto(activePrimary, thumbnailUrl, true)}
              className="text-[11px] text-amber-400 hover:text-amber-300 inline-flex items-center gap-1 font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              إضافة الصورة الحالية إلى معرض المنتج
            </button>
          )}
        </div>
      </div>

      {/* External URL Input Drawer */}
      {showUrlPanel && (
        <div className="flex flex-col sm:flex-row gap-2 bg-slate-900/90 border border-slate-700 rounded-xl p-2.5">
          <input
            type="url"
            dir="ltr"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://example.com/product-image.jpg"
            className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
          />
          <button
            type="button"
            onClick={handleApplyExternalUrl}
            className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 transition shrink-0"
          >
            تطبيق الرابط
          </button>
        </div>
      )}

      {/* Status Notice */}
      {statusMsg && (
        <div
          className={`flex items-center gap-2 text-[11px] px-3 py-2 rounded-lg border ${
            statusMsg.type === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-red-500/10 border-red-500/30 text-red-300'
          }`}
        >
          {statusMsg.type === 'ok' ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* Online Search Candidate Grid */}
      {candidates.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-sky-300">
              نتائج البحث من الإنترنت — اضغط لاعتماد الصورة:
            </span>
            <button
              type="button"
              onClick={() => setCandidates([])}
              className="text-[10px] text-slate-400 hover:text-slate-200"
            >
              إخفاء النتائج
            </button>
          </div>
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
            {candidates.map((cand, idx) => (
              <div
                key={`${cand.url}-${idx}`}
                className="group relative rounded-lg overflow-hidden border border-slate-700 bg-slate-900 aspect-square"
              >
                <img
                  src={cand.thumbnailUrl || cand.url}
                  alt={cand.title || 'نتيجة بحث'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-slate-950/75 opacity-0 group-hover:opacity-100 transition flex flex-col items-center justify-center gap-1 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      applyNewPhoto(cand.url, cand.thumbnailUrl || cand.url, true);
                      setStatusMsg({ type: 'ok', text: 'تم تعيين الصورة كرئيسية وإضافتها للمعرض.' });
                    }}
                    className="w-full py-1 rounded bg-amber-500 text-slate-950 text-[10px] font-bold"
                  >
                    اعتماد
                  </button>
                  {activeGallery.length < 6 && (
                    <button
                      type="button"
                      onClick={() => {
                        const updated = Array.from(new Set([...activeGallery, cand.url])).slice(0, 6);
                        commitChange(activePrimary, thumbnailUrl, updated);
                        setStatusMsg({ type: 'ok', text: 'أضيفت الصورة إلى معرض المنتج.' });
                      }}
                      className="w-full py-1 rounded bg-slate-800 text-slate-200 text-[10px] font-bold"
                    >
                      + للمعرض
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Gallery Strip */}
      {activeGallery.length > 0 && (
        <div className="space-y-1.5 pt-1 border-t border-slate-800/80">
          <span className="text-[11px] font-bold text-slate-300 block">
            معرض صور المنتج (تظهر في نافذة المعاينة بالموقع العام):
          </span>
          <div className="flex flex-wrap gap-2">
            {activeGallery.map((gUrl, idx) => {
              const isMain = gUrl === activePrimary;
              return (
                <div
                  key={`${gUrl.slice(0, 40)}-${idx}`}
                  className={`relative w-20 rounded-lg overflow-hidden border bg-slate-900 p-1 space-y-1 ${
                    isMain ? 'border-amber-500 ring-1 ring-amber-500/40' : 'border-slate-700'
                  }`}
                >
                  <div className="w-full h-14 rounded overflow-hidden bg-slate-950">
                    <img
                      src={gUrl}
                      alt={`صورة ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.src = fallbackImg;
                      }}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-0.5">
                    <button
                      type="button"
                      title="تعيين كصورة رئيسية"
                      onClick={() => commitChange(gUrl, gUrl.startsWith('http') ? gUrl : undefined, activeGallery)}
                      className={`p-1 rounded transition ${
                        isMain
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300 hover:text-amber-400'
                      }`}
                    >
                      <Star className="w-2.5 h-2.5" />
                    </button>
                    <button
                      type="button"
                      title="تحريك لليمين"
                      disabled={idx === 0}
                      onClick={() => handleMoveGallery(idx, -1)}
                      className="p-0.5 text-slate-400 hover:text-white disabled:opacity-30"
                    >
                      <ChevronRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title="تحريك لليسار"
                      disabled={idx === activeGallery.length - 1}
                      onClick={() => handleMoveGallery(idx, 1)}
                      className="p-0.5 text-slate-400 hover:text-white disabled:opacity-30"
                    >
                      <ChevronLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      title="حذف من المعرض"
                      onClick={() => handleRemoveGalleryItem(gUrl)}
                      className="p-0.5 text-red-400 hover:text-red-300"
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
