import { hasRoleAtLeast, verifyFirebaseRequestActor } from '../../server/firebaseAuthGuard.js';

const CATEGORY_SEARCH_KEYWORDS: Record<string, string[]> = {
  panels: ['photovoltaic solar panel', 'monocrystalline solar panel'],
  inverters: ['solar power inverter', 'hybrid solar inverter'],
  batteries: ['lithium battery energy storage', 'LiFePO4 battery pack'],
  wind: ['wind turbine generator', 'wind power turbine'],
  breakers: ['circuit breaker electrical', 'surge protection electrical'],
  cables: ['solar power cable wire', 'electrical copper cable'],
  mounting: ['solar panel mounting bracket', 'aluminum solar rail'],
  accessories: ['MC4 solar connector', 'solar electrical tool'],
};

interface ImageSearchCandidate {
  url: string;
  thumbnailUrl: string;
  title: string;
  source: 'openverse' | 'wikimedia';
}

function sanitizeSegment(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s.,+\-/()]/gu, '')
    .trim()
    .slice(0, 120);
}

async function searchOpenverseImages(queryText: string): Promise<ImageSearchCandidate[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const endpoint = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(queryText)}&page_size=8&mature=false`;
    const resp = await fetch(endpoint, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Rawafid-ERP/1.0',
      },
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      results?: Array<{ url?: string; thumbnail?: string; title?: string; width?: number }>;
    };
    const out: ImageSearchCandidate[] = [];
    for (const item of data.results || []) {
      const mainUrl = typeof item.url === 'string' && item.url.startsWith('https://') ? item.url : '';
      const thumbUrl =
        typeof item.thumbnail === 'string' && item.thumbnail.startsWith('https://')
          ? item.thumbnail
          : mainUrl;
      if (!mainUrl || /\.(svg|pdf|tif|tiff)$/i.test(mainUrl)) continue;
      if (item.width && item.width < 220) continue;
      out.push({
        url: mainUrl.slice(0, 500),
        thumbnailUrl: thumbUrl.slice(0, 500),
        title: String(item.title || queryText).slice(0, 120),
        source: 'openverse',
      });
    }
    return out.slice(0, 6);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchWikimediaImages(queryText: string): Promise<ImageSearchCandidate[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const endpoint =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6` +
      `&gsrsearch=${encodeURIComponent(queryText)}&gsrlimit=8&prop=imageinfo&iiprop=url|mime|size` +
      `&iiurlwidth=640&format=json&origin=*`;
    const resp = await fetch(endpoint, {
      signal: controller.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'Rawafid-ERP/1.0' },
    });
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
    const out: ImageSearchCandidate[] = [];
    for (const p of Object.values(data.query?.pages || {})) {
      const info = p.imageinfo?.[0];
      if (!info?.url || !info.url.startsWith('https://')) continue;
      if (info.mime && !/^image\/(jpeg|jpg|png|webp)$/i.test(info.mime)) continue;
      if (info.width && info.width < 220) continue;
      out.push({
        url: (info.thumburl || info.url).slice(0, 500),
        thumbnailUrl: (info.thumburl || info.url).slice(0, 500),
        title: String(p.title || queryText).replace(/^File:/i, '').slice(0, 120),
        source: 'wikimedia',
      });
    }
    return out.slice(0, 6);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const actor = await verifyFirebaseRequestActor(req);
  if (!actor.authenticated) {
    res.status(401).json({ error: actor.error || 'المصادقة مطلوبة للبحث عن صور المنتجات.' });
    return;
  }
  if (!hasRoleAtLeast(actor.role, 'editor')) {
    res.status(403).json({ error: 'لا تملك صلاحية البحث عن صور المنتجات.' });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const name = sanitizeSegment(body.name);
    const brand = sanitizeSegment(body.brand);
    const model = sanitizeSegment(body.model);
    const categoryKey =
      typeof body.category === 'string' ? body.category.trim().toLowerCase() : 'accessories';

    const fallbackTerms = CATEGORY_SEARCH_KEYWORDS[categoryKey] || CATEGORY_SEARCH_KEYWORDS.accessories;
    const englishTokens = [brand, model, fallbackTerms[0]]
      .filter((s) => s && /[a-zA-Z0-9]/.test(s))
      .join(' ')
      .trim();
    const primaryQuery = englishTokens || fallbackTerms[0];
    const secondaryQuery = fallbackTerms[1] || fallbackTerms[0];

    const [openverseMain, wikiMain] = await Promise.all([
      searchOpenverseImages(primaryQuery),
      searchWikimediaImages(primaryQuery),
    ]);
    let combined = [...openverseMain, ...wikiMain];
    if (combined.length < 3 && secondaryQuery !== primaryQuery) {
      const [openverseFallback, wikiFallback] = await Promise.all([
        searchOpenverseImages(secondaryQuery),
        searchWikimediaImages(secondaryQuery),
      ]);
      combined = [...combined, ...openverseFallback, ...wikiFallback];
    }

    const seen = new Set<string>();
    const deduped: ImageSearchCandidate[] = [];
    for (const item of combined) {
      if (!item.url || seen.has(item.url)) continue;
      seen.add(item.url);
      deduped.push(item);
      if (deduped.length >= 8) break;
    }

    res.status(200).json({
      ok: true,
      query: name ? `${name} (${primaryQuery})` : primaryQuery,
      candidates: deduped,
    });
  } catch {
    res.status(500).json({ error: 'تعذر البحث عن صور المنتج عبر الإنترنت.' });
  }
}
