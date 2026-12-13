import { getFirestoreRestContext } from './firebaseAuthGuard.js';

export type FirestoreValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { timestampValue: string }
  | { nullValue: null }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } };

export interface FirestoreDocument {
  name?: string;
  fields?: Record<string, FirestoreValue>;
  createTime?: string;
  updateTime?: string;
}

export interface ServerAiLogEntry {
  id: string;
  workspaceId: string;
  timestampIso: string;
  provider: 'gemini' | 'groq' | 'local' | 'cache' | 'guard';
  status: 'success' | 'fallback' | 'cache_hit' | 'rate_limited' | 'error';
  error: string;
  responseTime: number;
  userId: string;
}

export interface ServerAiUsageLogEntry {
  id: string;
  workspaceId: string;
  timestampIso: string;
  userLabel: string;
  requestCount: number;
  charCount: number;
  status:
    | 'success'
    | 'rate_limited'
    | 'cooldown'
    | 'domain_blocked'
    | 'validation_rejected'
    | 'fallback'
    | 'error';
  provider:
    | 'gemini-free-tier'
    | 'groq'
    | 'local-knowledge-engine'
    | 'openai-compatible-free'
    | 'cache'
    | 'guard';
  mode: 'explain' | 'chat';
  systemType?: string;
  errorReason?: string;
}

export interface ServerSolarKbArticle {
  id: string;
  workspaceId: string;
  category: 'solar_article' | 'deye' | 'jinko' | 'hv_battery' | 'faq';
  title: string;
  content: string;
  keywords: string[];
  isPublished: boolean;
  sortOrder: number;
}

export const DEFAULT_SERVER_SOLAR_KB_ARTICLES: ServerSolarKbArticle[] = [
  {
    id: 'kb-solar-basics-1',
    workspaceId: 'rawafid-main',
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
    workspaceId: 'rawafid-main',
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
    workspaceId: 'rawafid-main',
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
    workspaceId: 'rawafid-main',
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
    workspaceId: 'rawafid-main',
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
    workspaceId: 'rawafid-main',
    category: 'faq',
    title: 'الأسئلة الشائعة: الفائض النهاري والغيوم والصيانة الدورية',
    content:
      'في الأنظمة المتصلة بالشبكة والهجينة يُستخدم الإنتاج النهاري لتغطية أحمالك مباشرة ويُشحن الفائض في البطاريات أو يُصدّر وفق نظام شركة الكهرباء. في أيام الغيوم تعمل ألواح Jinko N-Type بكفاءة جيدة وتُكمل البطاريات أو الشبكة أي نقص تلقائياً. الصيانة الأساسية تقتصر على تنظيف الألواح دورياً وفحص قواطع الحماية والتأريض مرة سنوياً.',
    keywords: ['غيوم', 'شتاء', 'صيانة', 'تنظيف', 'تصدير', 'شبكة', 'سؤال', 'انقطاع', 'حماية'],
    isPublished: true,
    sortOrder: 60,
  },
];

const WORKSPACE_ID = 'rawafid-main';
const REST_TIMEOUT_MS = 5000;

export function encodeFirestoreValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) {
    return { nullValue: null };
  }
  if (typeof val === 'boolean') {
    return { booleanValue: val };
  }
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return { integerValue: '0' };
    if (Number.isInteger(val)) {
      return { integerValue: String(val) };
    }
    return { doubleValue: val };
  }
  if (typeof val === 'string') {
    return { stringValue: val };
  }
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val.map((item) => encodeFirestoreValue(item)),
      },
    };
  }
  if (typeof val === 'object') {
    const record = val as Record<string, unknown>;
    if (
      typeof record.__firestoreTimestamp === 'string' &&
      Object.keys(record).length === 1
    ) {
      return { timestampValue: record.__firestoreTimestamp };
    }
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(record)) {
      if (v !== undefined) {
        fields[k] = encodeFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export function encodeFirestoreFields(obj: Record<string, unknown>): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = encodeFirestoreValue(v);
    }
  }
  return fields;
}

export function decodeFirestoreValue(val: FirestoreValue | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue.values || []).map((v) => decodeFirestoreValue(v));
  }
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      out[k] = decodeFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

export function decodeFirestoreDoc(doc: FirestoreDocument): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields || {})) {
    out[k] = decodeFirestoreValue(v);
  }
  if (!out.id && doc.name) {
    const parts = doc.name.split('/');
    out.id = parts[parts.length - 1] || '';
  }
  return out;
}

function getDocumentRelativeName(collection: string, docId: string): string {
  const { projectId, databaseId } = getFirestoreRestContext();
  return `projects/${projectId}/databases/${databaseId}/documents/${collection}/${docId}`;
}

function sanitizeDocId(raw: unknown, prefix: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .slice(0, 80);
  if (cleaned && /^[a-zA-Z0-9._-]+$/.test(cleaned)) {
    return cleaned;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

async function firestoreFetch(
  url: string,
  init: RequestInit,
  idToken?: string | null
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        ...(init.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function runStructuredQuery(
  structuredQuery: Record<string, unknown>,
  idToken?: string | null
): Promise<{ ok: boolean; status: number; docs: FirestoreDocument[] }> {
  const { documentsBaseUrl } = getFirestoreRestContext();
  if (!documentsBaseUrl) {
    return { ok: false, status: 503, docs: [] };
  }
  try {
    const resp = await firestoreFetch(
      `${documentsBaseUrl}:runQuery`,
      {
        method: 'POST',
        body: JSON.stringify({ structuredQuery }),
      },
      idToken
    );
    if (!resp.ok) {
      return { ok: false, status: resp.status, docs: [] };
    }
    const rows = (await resp.json().catch(() => [])) as Array<{ document?: FirestoreDocument }>;
    const docs = Array.isArray(rows)
      ? rows.map((r) => r.document).filter((d): d is FirestoreDocument => Boolean(d?.fields))
      : [];
    return { ok: true, status: 200, docs };
  } catch {
    return { ok: false, status: 502, docs: [] };
  }
}

async function commitWrites(
  writes: Array<Record<string, unknown>>,
  idToken?: string | null
): Promise<{ ok: boolean; status: number }> {
  const { documentsBaseUrl } = getFirestoreRestContext();
  if (!documentsBaseUrl) {
    return { ok: false, status: 503 };
  }
  if (writes.length === 0) {
    return { ok: true, status: 200 };
  }
  try {
    const resp = await firestoreFetch(
      `${documentsBaseUrl}:commit`,
      {
        method: 'POST',
        body: JSON.stringify({ writes }),
      },
      idToken
    );
    return { ok: resp.ok, status: resp.status };
  } catch {
    return { ok: false, status: 502 };
  }
}

function normalizeUsageStatus(raw: unknown): ServerAiUsageLogEntry['status'] {
  const allowed: ServerAiUsageLogEntry['status'][] = [
    'success',
    'rate_limited',
    'cooldown',
    'domain_blocked',
    'validation_rejected',
    'fallback',
    'error',
  ];
  const str = String(raw || 'fallback');
  return (allowed.includes(str as any) ? str : 'fallback') as ServerAiUsageLogEntry['status'];
}

function normalizeUsageProvider(raw: unknown): ServerAiUsageLogEntry['provider'] {
  const allowed: ServerAiUsageLogEntry['provider'][] = [
    'gemini-free-tier',
    'groq',
    'local-knowledge-engine',
    'openai-compatible-free',
    'cache',
    'guard',
  ];
  const str = String(raw || 'local-knowledge-engine');
  return (allowed.includes(str as any)
    ? str
    : 'local-knowledge-engine') as ServerAiUsageLogEntry['provider'];
}

function normalizeAiLogProvider(raw: unknown): ServerAiLogEntry['provider'] {
  const allowed: ServerAiLogEntry['provider'][] = ['gemini', 'groq', 'local', 'cache', 'guard'];
  const str = String(raw || 'local');
  return (allowed.includes(str as any) ? str : 'local') as ServerAiLogEntry['provider'];
}

function normalizeAiLogStatus(raw: unknown): ServerAiLogEntry['status'] {
  const allowed: ServerAiLogEntry['status'][] = [
    'success',
    'fallback',
    'cache_hit',
    'rate_limited',
    'error',
  ];
  const str = String(raw || 'fallback');
  return (allowed.includes(str as any) ? str : 'fallback') as ServerAiLogEntry['status'];
}

export async function listAiUsageLogsFromFirestore(
  idToken: string,
  maxRows = 80
): Promise<{ ok: boolean; status: number; logs: ServerAiUsageLogEntry[] }> {
  const res = await runStructuredQuery(
    {
      from: [{ collectionId: 'ai_usage_logs' }],
      orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
      limit: Math.max(1, Math.min(200, maxRows)),
    },
    idToken
  );

  if (!res.ok) {
    return { ok: false, status: res.status, logs: [] };
  }

  const logs: ServerAiUsageLogEntry[] = res.docs.map((doc) => {
    const d = decodeFirestoreDoc(doc);
    return {
      id: String(d.id || ''),
      workspaceId: String(d.workspaceId || WORKSPACE_ID),
      timestampIso: String(d.timestampIso || new Date().toISOString()),
      userLabel: String(d.userLabel || 'guest'),
      requestCount: Math.max(1, Math.round(Number(d.requestCount) || 1)),
      charCount: Math.max(0, Math.round(Number(d.charCount) || 0)),
      status: normalizeUsageStatus(d.status),
      provider: normalizeUsageProvider(d.provider),
      mode: d.mode === 'explain' ? 'explain' : 'chat',
      ...(typeof d.systemType === 'string' && d.systemType ? { systemType: d.systemType } : {}),
      ...(typeof d.errorReason === 'string' && d.errorReason
        ? { errorReason: d.errorReason }
        : {}),
    };
  });

  return { ok: true, status: 200, logs };
}

export async function createAiUsageLogInFirestore(
  input: {
    userLabel: string;
    requestCount?: number;
    charCount?: number;
    status?: unknown;
    provider?: unknown;
    mode?: unknown;
    systemType?: unknown;
    errorReason?: unknown;
  },
  idToken?: string | null
): Promise<{ ok: boolean; status: number; log: ServerAiUsageLogEntry }> {
  const id = sanitizeDocId(`ailog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, 'ailog');
  const log: ServerAiUsageLogEntry = {
    id,
    workspaceId: WORKSPACE_ID,
    timestampIso: new Date().toISOString(),
    userLabel: String(input.userLabel || 'guest').slice(0, 120) || 'guest',
    requestCount: Math.max(1, Math.min(5000, Math.round(Number(input.requestCount) || 1))),
    charCount: Math.max(0, Math.min(5000, Math.round(Number(input.charCount) || 0))),
    status: normalizeUsageStatus(input.status),
    provider: normalizeUsageProvider(input.provider),
    mode: input.mode === 'explain' ? 'explain' : 'chat',
    ...(typeof input.systemType === 'string' && input.systemType.trim()
      ? { systemType: input.systemType.trim().slice(0, 40) }
      : {}),
    ...(typeof input.errorReason === 'string' && input.errorReason.trim()
      ? { errorReason: input.errorReason.trim().slice(0, 240) }
      : {}),
  };

  const docPath = getDocumentRelativeName('ai_usage_logs', id);
  const result = await commitWrites(
    [
      {
        update: {
          name: docPath,
          fields: encodeFirestoreFields({ ...log }),
        },
        currentDocument: { exists: false },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      },
    ],
    idToken
  );

  return { ok: result.ok, status: result.status, log };
}

export async function listAiLogsFromFirestore(
  idToken: string,
  maxRows = 80
): Promise<{ ok: boolean; status: number; logs: ServerAiLogEntry[] }> {
  const res = await runStructuredQuery(
    {
      from: [{ collectionId: 'ai_logs' }],
      orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
      limit: Math.max(1, Math.min(200, maxRows)),
    },
    idToken
  );

  if (!res.ok) {
    return { ok: false, status: res.status, logs: [] };
  }

  const logs: ServerAiLogEntry[] = res.docs.map((doc) => {
    const d = decodeFirestoreDoc(doc);
    return {
      id: String(d.id || ''),
      workspaceId: String(d.workspaceId || WORKSPACE_ID),
      timestampIso: String(d.timestampIso || new Date().toISOString()),
      provider: normalizeAiLogProvider(d.provider),
      status: normalizeAiLogStatus(d.status),
      error: typeof d.error === 'string' ? d.error.slice(0, 400) : '',
      responseTime: Math.max(0, Math.round(Number(d.responseTime) || 0)),
      userId: String(d.userId || 'guest').slice(0, 120),
    };
  });

  return { ok: true, status: 200, logs };
}

export async function createAiLogInFirestore(
  input: {
    provider?: unknown;
    status?: unknown;
    error?: unknown;
    responseTime?: unknown;
    userId: string;
  },
  idToken?: string | null
): Promise<{ ok: boolean; status: number; log: ServerAiLogEntry }> {
  const id = sanitizeDocId(`ailog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, 'ailog');
  const log: ServerAiLogEntry = {
    id,
    workspaceId: WORKSPACE_ID,
    timestampIso: new Date().toISOString(),
    provider: normalizeAiLogProvider(input.provider),
    status: normalizeAiLogStatus(input.status),
    error: String(input.error || '').slice(0, 400),
    responseTime: Math.max(0, Math.min(600000, Math.round(Number(input.responseTime) || 0))),
    userId: String(input.userId || 'guest').slice(0, 120) || 'guest',
  };

  const docPath = getDocumentRelativeName('ai_logs', id);
  const result = await commitWrites(
    [
      {
        update: {
          name: docPath,
          fields: encodeFirestoreFields({ ...log }),
        },
        currentDocument: { exists: false },
        updateTransforms: [
          { fieldPath: 'timestamp', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      },
    ],
    idToken
  );

  return { ok: result.ok, status: result.status, log };
}

function normalizeSolarKbArticle(raw: any, idx: number): ServerSolarKbArticle {
  const category = ['solar_article', 'deye', 'jinko', 'hv_battery', 'faq'].includes(raw?.category)
    ? raw.category
    : 'solar_article';
  return {
    id: sanitizeDocId(raw?.id || `kb-${Date.now()}-${idx}`, 'kb'),
    workspaceId: WORKSPACE_ID,
    category,
    title: String(raw?.title || '').trim().slice(0, 200),
    content: String(raw?.content || '').trim().slice(0, 6000),
    keywords: Array.isArray(raw?.keywords)
      ? raw.keywords.slice(0, 20).map((k: unknown) => String(k || '').trim().slice(0, 40)).filter(Boolean)
      : [],
    isPublished: raw?.isPublished !== false,
    sortOrder: Math.max(0, Math.min(10000, Number(raw?.sortOrder) || idx * 10)),
  };
}

function parseKbDocsWithMeta(docs: FirestoreDocument[]): Array<{
  article: ServerSolarKbArticle;
  createdAtTimestamp?: string;
}> {
  return docs
    .map((doc, idx) => {
      const decoded = decodeFirestoreDoc(doc);
      const article = normalizeSolarKbArticle(decoded, idx);
      const createdAtField = doc.fields?.createdAt;
      const createdAtTimestamp =
        createdAtField && 'timestampValue' in createdAtField
          ? createdAtField.timestampValue
          : undefined;
      return { article, createdAtTimestamp };
    })
    .filter((entry) => entry.article.id && entry.article.title && entry.article.content)
    .sort((a, b) => a.article.sortOrder - b.article.sortOrder);
}

export async function listSolarKbFromFirestore(
  idToken?: string | null,
  includeUnpublished = false
): Promise<{ ok: boolean; status: number; articles: ServerSolarKbArticle[]; seededFallback: boolean }> {
  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId: 'solar_knowledge_base' }],
    limit: 120,
  };

  if (!includeUnpublished || !idToken) {
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: 'isPublished' },
        op: 'EQUAL',
        value: { booleanValue: true },
      },
    };
  }

  const res = await runStructuredQuery(structuredQuery, includeUnpublished ? idToken : undefined);
  if (!res.ok) {
    const fallback = includeUnpublished
      ? DEFAULT_SERVER_SOLAR_KB_ARTICLES
      : DEFAULT_SERVER_SOLAR_KB_ARTICLES.filter((a) => a.isPublished);
    return { ok: false, status: res.status, articles: fallback, seededFallback: true };
  }

  const parsed = parseKbDocsWithMeta(res.docs).map((entry) => entry.article);
  if (parsed.length === 0) {
    return {
      ok: true,
      status: 200,
      articles: DEFAULT_SERVER_SOLAR_KB_ARTICLES,
      seededFallback: true,
    };
  }

  return {
    ok: true,
    status: 200,
    articles: includeUnpublished ? parsed : parsed.filter((a) => a.isPublished),
    seededFallback: false,
  };
}

export async function upsertSolarKbInFirestore(opts: {
  idToken: string;
  rawArticles: any[];
  replaceAll?: boolean;
  canDelete?: boolean;
}): Promise<{ ok: boolean; status: number; articles: ServerSolarKbArticle[] }> {
  const sanitized = opts.rawArticles
    .slice(0, 50)
    .filter((a) => a && typeof a.title === 'string' && typeof a.content === 'string')
    .map((a, idx) => normalizeSolarKbArticle(a, idx))
    .filter((a) => a.title.length > 0 && a.content.length > 0);

  if (sanitized.length === 0) {
    return { ok: false, status: 400, articles: [] };
  }

  const existingQuery = await runStructuredQuery(
    {
      from: [{ collectionId: 'solar_knowledge_base' }],
      limit: 150,
    },
    opts.idToken
  );

  const existingEntries = existingQuery.ok ? parseKbDocsWithMeta(existingQuery.docs) : [];
  const existingMap = new Map(existingEntries.map((e) => [e.article.id, e]));

  const writes: Array<Record<string, unknown>> = [];
  for (const article of sanitized) {
    const prev = existingMap.get(article.id);
    const docPath = getDocumentRelativeName('solar_knowledge_base', article.id);
    if (prev && prev.createdAtTimestamp) {
      writes.push({
        update: {
          name: docPath,
          fields: encodeFirestoreFields({
            ...article,
            createdAt: { __firestoreTimestamp: prev.createdAtTimestamp },
          }),
        },
        currentDocument: { exists: true },
        updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
      });
    } else {
      writes.push({
        update: {
          name: docPath,
          fields: encodeFirestoreFields({ ...article }),
        },
        currentDocument: { exists: false },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      });
    }
  }

  if (opts.replaceAll && opts.canDelete) {
    const incomingIds = new Set(sanitized.map((a) => a.id));
    for (const prev of existingEntries) {
      if (!incomingIds.has(prev.article.id)) {
        writes.push({
          delete: getDocumentRelativeName('solar_knowledge_base', prev.article.id),
        });
      }
    }
  }

  const commitRes = await commitWrites(writes, opts.idToken);
  if (!commitRes.ok) {
    return { ok: false, status: commitRes.status, articles: [] };
  }

  const mergedMap = new Map<string, ServerSolarKbArticle>();
  if (!opts.replaceAll) {
    for (const prev of existingEntries) {
      mergedMap.set(prev.article.id, prev.article);
    }
  }
  for (const item of sanitized) {
    mergedMap.set(item.id, item);
  }
  const merged = Array.from(mergedMap.values()).sort((a, b) => a.sortOrder - b.sortOrder);
  return { ok: true, status: 200, articles: merged };
}

export async function deleteSolarKbFromFirestore(
  idToken: string,
  docId: string
): Promise<{ ok: boolean; status: number; articles: ServerSolarKbArticle[] }> {
  const cleanId = docId.trim();
  if (!cleanId || !/^[a-zA-Z0-9._-]+$/.test(cleanId)) {
    return { ok: false, status: 400, articles: [] };
  }
  const { documentsBaseUrl } = getFirestoreRestContext();
  if (!documentsBaseUrl) {
    return { ok: false, status: 503, articles: [] };
  }
  try {
    const resp = await firestoreFetch(
      `${documentsBaseUrl}/solar_knowledge_base/${encodeURIComponent(cleanId)}`,
      { method: 'DELETE' },
      idToken
    );
    if (!resp.ok && resp.status !== 404) {
      return { ok: false, status: resp.status, articles: [] };
    }
    const refreshed = await listSolarKbFromFirestore(idToken, true);
    const remaining = refreshed.seededFallback
      ? []
      : refreshed.articles.filter((a) => a.id !== cleanId);
    return { ok: true, status: 200, articles: remaining };
  } catch {
    return { ok: false, status: 502, articles: [] };
  }
}

export async function createAuditLogInFirestore(
  idToken: string,
  auditRecord: {
    id?: string;
    entityType: 'product' | 'price' | 'inventory' | 'supplier' | 'user' | 'security' | 'quotation';
    entityId: string;
    entityName: string;
    operationType: string;
    reason?: string;
    performedBy: string;
    performedByName?: string;
    performedByRole?: string;
    timestampIso?: string;
    status?: 'success' | 'failed';
  }
): Promise<{ ok: boolean; status: number }> {
  const id = sanitizeDocId(
    auditRecord.id || `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    'audit'
  );
  const docPath = getDocumentRelativeName('erp_audit_logs', id);
  return commitWrites(
    [
      {
        update: {
          name: docPath,
          fields: encodeFirestoreFields({
            id,
            workspaceId: WORKSPACE_ID,
            entityType: auditRecord.entityType,
            entityId: String(auditRecord.entityId || 'api').slice(0, 160),
            entityName: String(auditRecord.entityName || 'API Event').slice(0, 260),
            operationType: String(auditRecord.operationType || 'permission_denied'),
            ...(auditRecord.reason ? { reason: String(auditRecord.reason).slice(0, 400) } : {}),
            performedBy: String(auditRecord.performedBy || 'unknown').slice(0, 160),
            ...(auditRecord.performedByName
              ? { performedByName: String(auditRecord.performedByName).slice(0, 140) }
              : {}),
            ...(auditRecord.performedByRole
              ? { performedByRole: String(auditRecord.performedByRole).slice(0, 40) }
              : {}),
            timestampIso: auditRecord.timestampIso || new Date().toISOString(),
            status: auditRecord.status || 'failed',
          }),
        },
        currentDocument: { exists: false },
        updateTransforms: [
          { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
          { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
        ],
      },
    ],
    idToken
  );
}
