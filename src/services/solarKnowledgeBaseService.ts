import type { Unsubscribe } from 'firebase/firestore';
import { getFirebaseAuthHeaders, WORKSPACE_ID } from '../firebase';
import type { SolarKnowledgeArticle, SolarKnowledgeCategory } from '../types';

export const SOLAR_KB_COLLECTION = 'solar_knowledge_base';

export const DEFAULT_SOLAR_KNOWLEDGE_ARTICLES: SolarKnowledgeArticle[] = [
  {
    id: 'kb-solar-basics-1',
    workspaceId: WORKSPACE_ID,
    category: 'solar_article',
    title: 'كيف تختار نوع المنظومة الشمسية المناسب لمنزلك أو منشأتك؟',
    content:
      'المنظومة المتصلة بالشبكة (On-Grid) مناسبة عندما تكون كهرباء البلدية مستقرة وتريد خفض الفاتورة الشهرية بأعلى عائد استثماري. المنظومة الهجينة (Hybrid) تجمع بين تقليل الفاتورة وتوفير كهرباء احتياطية ليلاً وعند الانقطاع عبر بطاريات الليثيوم. أما الأنظمة المستقلة (Off-Grid) فتناسب المزارع والآبار والمواقع البعيدة عن الشبكة.',
    keywords: ['منظومة', 'هجينة', 'متصلة', 'مستقلة', 'on-grid', 'hybrid', 'off-grid', 'فاتورة', 'استهلاك'],
    isPublished: true,
    sortOrder: 10,
  },
  {
    id: 'kb-solar-loads-2',
    workspaceId: WORKSPACE_ID,
    category: 'solar_article',
    title: 'تنظيم الأحمال النهارية وتوفير الطاقة في فلسطين',
    content:
      'أعلى إنتاج للألواح الشمسية يكون بين الساعة 9:30 صباحاً و3:30 عصراً بمتوسط ~4.5 إلى 5.4 ساعات ذروة شمسية. تشغيل الأجهزة الثقيلة مثل سخانات المياه والغسالات ومضخات الري خلال هذه الفترة يرفع الاستفادة المباشرة من الشمس ويقلل الضغط على البطاريات ليلاً.',
    keywords: ['أحمال', 'نهاري', 'ليلي', 'إنتاج', 'ذروة', 'شمس', 'تكييف', 'سخان'],
    isPublished: true,
    sortOrder: 20,
  },
  {
    id: 'kb-deye-inverters-1',
    workspaceId: WORKSPACE_ID,
    category: 'deye',
    title: 'مواصفات ومزايا إنفرترات Deye المعتمدة لدى الروافد',
    content:
      'تُعد إنفرترات Deye (من 5kW أحادي الطور حتى 50kW ثلاثي الطور High Voltage) الخيار القياسي في مشاريع الروافد بفضل مداخل MPPT المتعددة، حماية IP65 المقاومة للغبار والأمطار، سرعة تحويل فائقة (<10ms UPS)، ودعم الربط المتوازي لعدة أجهزة ومدخل المولد الاحتياطي مع كفالة مصنعية تصل إلى 5 سنوات.',
    keywords: ['deye', 'ديي', 'انفرتر', 'عاكس', 'mppt', 'ip65', 'ثلاثي', 'فاز', 'أحادي', 'كفالة'],
    isPublished: true,
    sortOrder: 30,
  },
  {
    id: 'kb-jinko-panels-1',
    workspaceId: WORKSPACE_ID,
    category: 'jinko',
    title: 'ألواح Jinko Tiger Neo N-Type TOPCon ثنائية الوجه',
    content:
      'توفر شركة الروافد ألواح Jinko N-Type بقدرات 585W–620W بتقنية TOPCon، والتي تتميز بانخفاض فقد الكفاءة مع ارتفاع الحرارة، وإنتاجية إضافية في الإضاءة الغائمة وفي الشتاء من الوجه الخلفي (Bifacial)، مع ضمان أداء خطي يمتد 25–30 سنة.',
    keywords: ['jinko', 'جينكو', 'ألواح', 'لوح', 'n-type', 'topcon', '585', '610', 'ضمان', 'شتاء'],
    isPublished: true,
    sortOrder: 40,
  },
  {
    id: 'kb-hv-battery-1',
    workspaceId: WORKSPACE_ID,
    category: 'hv_battery',
    title: 'بطاريات High Voltage 5kWh LFP ونظام BMS وكبائن التجميع',
    content:
      'تستخدم أنظمة التخزين عالية الجهد (HV) وحدات بطارية 5kWh بجهد 51.2V LiFePO4 تُركّب على التوالي داخل كبائن قياسية 19 إنش مع وحدة تحكم رئيسية HV BMS Master. توفر أكثر من 6000 دورة شحن وكفاءة تشغيلية تقارب 92%، مما يضمن أماناً عالياً وثباتاً للأحمال الليلية الثقيلة والمكيفات.',
    keywords: ['بطارية', 'بطاريات', 'hv', 'high voltage', '5kwh', 'bms', 'كابينة', 'ليثيوم', 'lifepo4', 'ليلي'],
    isPublished: true,
    sortOrder: 50,
  },
  {
    id: 'kb-faq-net-metering-1',
    workspaceId: WORKSPACE_ID,
    category: 'faq',
    title: 'الأسئلة الشائعة: الفائض النهاري والغيوم والصيانة الدورية',
    content:
      'في الأنظمة المتصلة بالشبكة والهجينة يُستخدم الإنتاج النهاري لتغطية أحمالك مباشرة ويُشحن الفائض في البطاريات أو يُصدّر وفق نظام شركة الكهرباء. في أيام الغيوم تعمل ألواح Jinko N-Type بكفاءة جيدة وتُكمل البطاريات أو الشبكة أي نقص تلقائياً. الصيانة الأساسية تقتصر على تنظيف الألواح دورياً وفحص قواطع الحماية والتأريض مرة سنوياً.',
    keywords: ['غيوم', 'شتاء', 'صيانة', 'تنظيف', 'تصدير', 'شبكة', 'سؤال', 'انقطاع', 'حماية'],
    isPublished: true,
    sortOrder: 60,
  },
];

let cachedArticles: SolarKnowledgeArticle[] | null = null;
let cachedAtMs = 0;
const KB_CLIENT_CACHE_MS = 10 * 60 * 1000;
const kbListeners = new Set<(articles: SolarKnowledgeArticle[]) => void>();

function normalizeArticleList(rawList: any[]): SolarKnowledgeArticle[] {
  return rawList
    .map((raw) => ({
      id: String(raw?.id || ''),
      workspaceId: String(raw?.workspaceId || WORKSPACE_ID),
      category: (raw?.category || 'solar_article') as SolarKnowledgeCategory,
      title: String(raw?.title || ''),
      content: String(raw?.content || ''),
      keywords: Array.isArray(raw?.keywords) ? raw.keywords.map(String) : [],
      isPublished: raw?.isPublished !== false,
      sortOrder: Number(raw?.sortOrder) || 0,
    }))
    .filter((a) => a.id && a.title && a.content)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

function notifyKbListeners(articles: SolarKnowledgeArticle[]): void {
  kbListeners.forEach((cb) => {
    try {
      cb(articles);
    } catch {
      // Ignore subscriber errors
    }
  });
}

export function getDefaultSolarKnowledgeArticles(): SolarKnowledgeArticle[] {
  return DEFAULT_SOLAR_KNOWLEDGE_ARTICLES;
}

export async function fetchPublishedSolarKnowledgeBase(
  forceRefresh = false
): Promise<SolarKnowledgeArticle[]> {
  if (!forceRefresh && cachedArticles && Date.now() - cachedAtMs < KB_CLIENT_CACHE_MS) {
    return cachedArticles.filter((a) => a.isPublished !== false);
  }

  try {
    const resp = await fetch('/api/ai/knowledge-base', { cache: 'no-store' });
    if (!resp.ok) {
      return DEFAULT_SOLAR_KNOWLEDGE_ARTICLES;
    }
    const data = (await resp.json().catch(() => null)) as { ok?: boolean; articles?: any[] } | null;
    const loaded = Array.isArray(data?.articles) ? normalizeArticleList(data.articles) : [];
    const finalList = loaded.length > 0 ? loaded : DEFAULT_SOLAR_KNOWLEDGE_ARTICLES;
    cachedArticles = finalList;
    cachedAtMs = Date.now();
    return finalList.filter((a) => a.isPublished !== false);
  } catch {
    return DEFAULT_SOLAR_KNOWLEDGE_ARTICLES;
  }
}

export function subscribeSolarKnowledgeBase(
  onData: (articles: SolarKnowledgeArticle[]) => void,
  _onError?: (err: Error) => void
): Unsubscribe {
  kbListeners.add(onData);
  let active = true;

  const pull = async () => {
    try {
      const resp = await fetch('/api/ai/knowledge-base', { cache: 'no-store' });
      if (resp.ok) {
        const data = (await resp.json().catch(() => null)) as { ok?: boolean; articles?: any[] } | null;
        const loaded = Array.isArray(data?.articles) ? normalizeArticleList(data.articles) : [];
        const list = loaded.length > 0 ? loaded : DEFAULT_SOLAR_KNOWLEDGE_ARTICLES;
        cachedArticles = list;
        cachedAtMs = Date.now();
        if (active) onData(list);
        return;
      }
    } catch {
      // Fallback gracefully
    }
    if (active) onData(cachedArticles || DEFAULT_SOLAR_KNOWLEDGE_ARTICLES);
  };

  void pull();

  return () => {
    active = false;
    kbListeners.delete(onData);
  };
}

export async function saveSolarKnowledgeArticle(
  article: Omit<SolarKnowledgeArticle, 'workspaceId'>,
  _isNew = false
): Promise<void> {
  const docId = article.id.trim();
  const payload = {
    id: docId,
    workspaceId: WORKSPACE_ID,
    category: article.category,
    title: article.title.trim().slice(0, 200),
    content: article.content.trim().slice(0, 6000),
    keywords: (article.keywords || []).map((k) => String(k).trim()).filter(Boolean).slice(0, 20),
    isPublished: Boolean(article.isPublished),
    sortOrder: Math.max(0, Math.min(10000, Number(article.sortOrder) || 0)),
  };

  const authHeaders = await getFirebaseAuthHeaders();
  const resp = await fetch('/api/ai/knowledge-base', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify({ article: payload }),
  });

  if (!resp.ok) {
    throw new Error('تعذر حفظ المقال في قاعدة المعرفة.');
  }

  const data = (await resp.json().catch(() => null)) as { articles?: any[] } | null;
  const updated = Array.isArray(data?.articles)
    ? normalizeArticleList(data.articles)
    : DEFAULT_SOLAR_KNOWLEDGE_ARTICLES;
  cachedArticles = updated;
  cachedAtMs = Date.now();
  notifyKbListeners(updated);
}

export async function seedDefaultSolarKnowledgeBase(): Promise<number> {
  const authHeaders = await getFirebaseAuthHeaders();
  const resp = await fetch('/api/ai/knowledge-base', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify({ articles: DEFAULT_SOLAR_KNOWLEDGE_ARTICLES }),
  });

  if (!resp.ok) {
    throw new Error('تعذر تهيئة المقالات الافتراضية لقاعدة المعرفة.');
  }

  const data = (await resp.json().catch(() => null)) as { articles?: any[] } | null;
  const updated = Array.isArray(data?.articles)
    ? normalizeArticleList(data.articles)
    : DEFAULT_SOLAR_KNOWLEDGE_ARTICLES;
  cachedArticles = updated;
  cachedAtMs = Date.now();
  notifyKbListeners(updated);
  return DEFAULT_SOLAR_KNOWLEDGE_ARTICLES.length;
}

export async function deleteSolarKnowledgeArticle(docId: string): Promise<void> {
  const authHeaders = await getFirebaseAuthHeaders();
  const resp = await fetch(`/api/ai/knowledge-base/${encodeURIComponent(docId)}`, {
    method: 'DELETE',
    headers: authHeaders,
  });
  if (!resp.ok) {
    throw new Error('تعذر حذف المقال من قاعدة المعرفة.');
  }
  const data = (await resp.json().catch(() => null)) as { articles?: any[] } | null;
  const updated = Array.isArray(data?.articles) ? normalizeArticleList(data.articles) : [];
  cachedArticles = updated;
  cachedAtMs = Date.now();
  notifyKbListeners(updated);
}

export function searchSolarKnowledgeBaseArticles(
  question: string,
  articles: SolarKnowledgeArticle[] = DEFAULT_SOLAR_KNOWLEDGE_ARTICLES,
  maxResults = 3
): SolarKnowledgeArticle[] {
  const qLower = String(question || '').toLowerCase();
  const tokens = qLower
    .split(/[\s،,.;:!?/()+-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  const scored = articles
    .filter((a) => a.isPublished !== false)
    .map((article) => {
      let score = 0;
      const hay = `${article.title} ${article.content}`.toLowerCase();
      for (const kw of article.keywords || []) {
        if (qLower.includes(kw.toLowerCase())) {
          score += 5;
        }
      }
      for (const tok of tokens) {
        if (article.title.toLowerCase().includes(tok)) score += 3;
        else if (hay.includes(tok)) score += 1;
      }
      return { article, score };
    })
    .sort((a, b) => b.score - a.score || a.article.sortOrder - b.article.sortOrder);

  const positive = scored.filter((s) => s.score > 0).map((s) => s.article);
  if (positive.length > 0) {
    return positive.slice(0, maxResults);
  }
  return articles.filter((a) => a.isPublished !== false).slice(0, maxResults);
}
