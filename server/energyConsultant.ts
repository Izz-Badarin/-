import crypto from 'node:crypto';
import { GoogleGenAI, Type } from '@google/genai';
import {
  buildRagConsultation,
  DEFAULT_LOCAL_FALLBACK_AR,
  DEFAULT_LOCAL_FALLBACK_EN,
  parseEngineeringIntent,
  type CalculatorContextPayload,
  type CompanyKnowledgeBase,
  type ConsultantLanguage,
  type ConsultantSection,
  type EnergyConsultantRequest,
  type EnergyConsultantResponse,
  type KbArticleInput,
  type ParsedEngineeringIntent,
} from '../src/utils/solarKnowledgeEngine.js';

export type {
  ConsultantLanguage,
  ConsultantMatchedItem,
  ConsultantQuoteDraft,
  ConsultantSection,
  EnergyConsultantRequest,
  EnergyConsultantResponse,
} from '../src/utils/solarKnowledgeEngine.js';

export {
  MANDATORY_DISCLAIMER_AR,
  MANDATORY_DISCLAIMER_EN,
} from '../src/utils/solarKnowledgeEngine.js';

export type AiErrorCategory =
  | 'RATE_LIMIT'
  | 'QUOTA_EXCEEDED'
  | 'AUTHENTICATION_ERROR'
  | 'INVALID_MODEL'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'PARSING_ERROR'
  | 'UPSTREAM_OVERLOAD'
  | 'MISSING_API_KEY'
  | 'UNKNOWN';

export class EnergyConsultantUpstreamError extends Error {
  statusCode: number;
  errorCategory: AiErrorCategory;
  diagnosticDetail: string;
  constructor(
    message: string,
    statusCode = 502,
    errorCategory: AiErrorCategory = 'UNKNOWN',
    diagnosticDetail = ''
  ) {
    super(message);
    this.name = 'EnergyConsultantUpstreamError';
    this.statusCode = statusCode;
    this.errorCategory = errorCategory;
    this.diagnosticDetail = diagnosticDetail;
  }
}

export interface GeminiModelVerificationSummary {
  status: 'verified' | 'partial' | 'none_verified' | 'api_unreachable' | 'missing_key' | 'unchecked';
  checkedAtIso: string | null;
  verifiedModels: string[];
  rejectedModels: string[];
}

export interface EnergyConsultantMonitorSnapshot {
  startedAtIso: string;
  totalRequests: number;
  geminiSuccessCount: number;
  groqSuccessCount: number;
  cacheHitCount: number;
  fallbackCount: number;
  guardBlockedCount: number;
  cacheEntries: number;
  fallbackEnabled: boolean;
  cacheEnabled: boolean;
  keyLoaded: boolean;
  groqKeyLoaded: boolean;
  keySource: 'GEMINI_API_KEY' | 'AI_CONSULTANT_API_KEY' | 'none';
  configuredProvider: string;
  plannedModels: string[];
  modelVerification: GeminiModelVerificationSummary;
  errorsByCategory: Record<AiErrorCategory, number>;
  lastError: {
    timestampIso: string;
    category: AiErrorCategory;
    httpStatus: number;
    model: string;
    detail: string;
  } | null;
}

const monitorState: {
  startedAtIso: string;
  totalRequests: number;
  geminiSuccessCount: number;
  groqSuccessCount: number;
  cacheHitCount: number;
  fallbackCount: number;
  guardBlockedCount: number;
  errorsByCategory: Record<AiErrorCategory, number>;
  lastError: EnergyConsultantMonitorSnapshot['lastError'];
} = {
  startedAtIso: new Date().toISOString(),
  totalRequests: 0,
  geminiSuccessCount: 0,
  groqSuccessCount: 0,
  cacheHitCount: 0,
  fallbackCount: 0,
  guardBlockedCount: 0,
  errorsByCategory: {
    RATE_LIMIT: 0,
    QUOTA_EXCEEDED: 0,
    AUTHENTICATION_ERROR: 0,
    INVALID_MODEL: 0,
    NETWORK_ERROR: 0,
    TIMEOUT: 0,
    PARSING_ERROR: 0,
    UPSTREAM_OVERLOAD: 0,
    MISSING_API_KEY: 0,
    UNKNOWN: 0,
  },
  lastError: null,
};

export function recordGuardBlockedInMonitor(): void {
  monitorState.totalRequests += 1;
  monitorState.guardBlockedCount += 1;
}

function recordMonitorError(
  category: AiErrorCategory,
  httpStatus: number,
  model: string,
  detail: string
): void {
  monitorState.errorsByCategory[category] = (monitorState.errorsByCategory[category] || 0) + 1;
  monitorState.lastError = {
    timestampIso: new Date().toISOString(),
    category,
    httpStatus,
    model,
    detail: detail.slice(0, 650),
  };
}

interface CacheEntry {
  expiresAt: number;
  response: EnergyConsultantResponse;
}

// 24-hour Cache retention per specification
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 500;
const responseCache = new Map<string, CacheEntry>();

export function clearEnergyConsultantCacheForTests(): void {
  responseCache.clear();
}

export function isAiFallbackEnabled(): boolean {
  return String(process.env.ENABLE_AI_FALLBACK ?? 'true').trim().toLowerCase() !== 'false';
}

export function isAiCacheEnabled(): boolean {
  return String(process.env.ENABLE_AI_CACHE ?? 'true').trim().toLowerCase() !== 'false';
}

function buildCacheKey(ctx: {
  question: string;
  language: ConsultantLanguage;
  mode: 'explain' | 'chat';
  systemPreference: string;
  calculatorContext?: CalculatorContextPayload | null;
}): string | null {
  if (!isAiCacheEnabled()) return null;
  const normalizedQ = ctx.question.toLowerCase().replace(/\s+/g, ' ').trim();
  const c = ctx.calculatorContext;
  const calculationResultKey = JSON.stringify(
    c
      ? {
          systemType: c.systemType,
          monthlyBill: c.monthlyBillIls ?? 0,
          phase: c.phase || '3p',
          energyConsumption: c.monthlyKwh,
          nightKwh: c.nightKwh ?? 0,
          recommendedSystem: c.estimatedKw,
          panels: c.panelsCount,
          panelWatt: c.panelWatt,
          inverter: c.recommendedInverter,
          battery: c.batteryKwh,
          voltageClass: c.voltageClass ?? '',
        }
      : { noCalc: true }
  );
  return `${ctx.language}::${ctx.mode}::${ctx.systemPreference}::${calculationResultKey}::${normalizedQ}`;
}

function getCachedResponse(key: string | null): EnergyConsultantResponse | null {
  if (!key || !isAiCacheEnabled()) return null;
  const hit = responseCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  responseCache.delete(key);
  responseCache.set(key, hit);
  return hit.response;
}

function setCachedResponse(key: string | null, response: EnergyConsultantResponse): void {
  if (!key || !isAiCacheEnabled()) return;
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    response,
  });
}

export interface EnergyConsultantProvider {
  readonly id: EnergyConsultantResponse['providerId'];
  readonly label: string;
  isAvailable: () => boolean;
  consult: (ctx: ConsultantContext) => Promise<EnergyConsultantResponse>;
}

interface ConsultantContext {
  question: string;
  language: ConsultantLanguage;
  systemPreference: 'hybrid' | 'ongrid' | 'offgrid' | 'auto';
  electricityBillKwh?: number;
  calculatorContext?: CalculatorContextPayload | null;
  kbArticles?: KbArticleInput[];
  mode: 'explain' | 'chat';
  kb: CompanyKnowledgeBase;
  intent: ParsedEngineeringIntent;
  ragContextPrompt: string;
  deterministicResult: EnergyConsultantResponse;
}

const SOLAR_ENGINEER_SYSTEM_PROMPT = [
  'أنت مهندس طاقة شمسية في شركة الروافد للطاقة المتجددة (الخليل - فلسطين).',
  'مهمتك الأساسية: اشرح للعميل سبب اختيار النظام المقترح بلغة بسيطة وودية وغير هندسية معقدة، وأجب عن سؤاله مباشرة بناءً على نتائج الحاسبة الجاهزة المرسلة إليك فقط.',
  'التزم بالتالي:',
  '- اعتمد حصراً على نتائج الحاسبة المرسلة (لا تعِد حساب الألواح أو البطاريات من الصفر).',
  '- اشرح فوائد النظام المقترح، وإنفرترات Deye، وألواح Jinko Solar، وبطاريات الجهد المنخفض LV (48V/51.2V) أو الجهد العالي HV (وحدات 5kWh) حسب توصية الحاسبة بأسلوب مبسط يفهمه أي عميل.',
  '- قدّم نصائح عملية بسيطة لتحسين التشغيل (مثل تشغيل الأحمال الكبيرة نهاراً وقت الذروة الشمسية).',
  'ممنوع:',
  '- لا تعرض أو تقدّر أسعاراً أو تكاليف مالية أو عملات.',
  '- لا تطلب رفع ملفات أو صور.',
  '- لا تذكر أي معلومات تقنية عن أخطاء الأنظمة أو مفاتيح الـ API.',
  '- إذا كان السؤال خارج مجال الطاقة الشمسية، وجّه العميل بلطف للتواصل مع فريق شركة الروافد للطاقة المتجددة.',
].join('\n');

const SERVER_CURATED_KB_ARTICLES: KbArticleInput[] = [
  {
    id: 'kb-solar-basics',
    category: 'solar_article',
    title: 'لماذا نختار المنظومة الهجينة أو المتصلة بالشبكة؟',
    content:
      'المنظومة المتصلة بالشبكة (On-Grid) تخفض فاتورة الكهرباء نهاراً بأعلى عائد، بينما المنظومة الهجينة (Hybrid) تضيف بطاريات ليثيوم لتغطية الاستهلاك الليلي وتأمين المنزل أو المنشأة عند انقطاع الكهرباء.',
  },
  {
    id: 'kb-deye-info',
    category: 'deye',
    title: 'مميزات إنفرترات Deye',
    content:
      'تتميز إنفرترات Deye بمتعدد مداخل MPPT، مقاومة للغبار والمطر بمعيار IP65، تحول فوري عند الانقطاع أقل من 10ms، ومراقبة ذكية عبر التطبيق مع كفالة مصنعية معتمدة.',
  },
  {
    id: 'kb-jinko-info',
    category: 'jinko',
    title: 'ألواح Jinko N-Type ثنائية الوجه',
    content:
      'ألواح Jinko Tiger Neo N-Type تقدم كفاءة إنتاج عالية في الحرارة المرتفعة وفي الأجواء الغائمة والشتوية مع ضمان أداء خطي يمتد 25–30 سنة.',
  },
  {
    id: 'kb-hv-battery-info',
    category: 'hv_battery',
    title: 'بطاريات الجهد العالي High Voltage 5kWh',
    content:
      'بطاريات الليثيوم فوسفات الحديد LiFePO4 بجهد عالٍ (وحدات 5kWh داخل خزانات 19 إنش مع وحدة تحكم BMS) توفر أكثر من 6000 دورة شحن وكفاءة تقارب 92% للأحمال الليلية الثقيلة.',
  },
  {
    id: 'kb-faq-general',
    category: 'faq',
    title: 'الأسئلة الشائعة حول الأداء الشتوي والصيانة',
    content:
      'تستمر المنظومة بالعمل بكفاءة في الشتاء والغيوم وتُكمل البطاريات أو الشبكة أي نقص تلقائياً، وتحتاج المنظومة فقط لتنظيف دوري للألواح وفحص سنوي للتأريض والحماية.',
  },
];

export function isRealSecret(val: unknown): val is string {
  if (typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length < 8) return false;
  if (/^https?:\/\//i.test(trimmed)) return false;
  if (/\s/.test(trimmed)) return false;
  return !/xxxx|your[-_]|placeholder|changeme|google_app_password|app_password|api[-_]?keys?/i.test(
    trimmed
  );
}

export function resolveGeminiApiKeyDetails(): {
  apiKey: string;
  keySource: 'GEMINI_API_KEY' | 'AI_CONSULTANT_API_KEY' | 'none';
} {
  if (isRealSecret(process.env.GEMINI_API_KEY)) {
    return {
      apiKey: process.env.GEMINI_API_KEY.trim(),
      keySource: 'GEMINI_API_KEY',
    };
  }
  const provider = (process.env.AI_CONSULTANT_PROVIDER || 'gemini').trim().toLowerCase();
  const compatKey = process.env.AI_CONSULTANT_API_KEY;
  if (
    (provider === 'gemini' || provider === 'gemini-free-tier' || provider === 'auto') &&
    isRealSecret(compatKey) &&
    !compatKey.trim().startsWith('sk-or-') &&
    !compatKey.trim().startsWith('gsk_')
  ) {
    return {
      apiKey: compatKey.trim(),
      keySource: 'AI_CONSULTANT_API_KEY',
    };
  }
  return { apiKey: '', keySource: 'none' };
}

export function resolveGeminiApiKey(): string {
  return resolveGeminiApiKeyDetails().apiKey;
}

export function resolveGroqApiKey(): string {
  if (isRealSecret(process.env.GROQ_API_KEY)) {
    return process.env.GROQ_API_KEY.trim();
  }
  return '';
}

export function resolveGroqEndpoint(): string {
  const custom = process.env.GROQ_API_URL?.trim();
  if (custom && custom.startsWith('https://')) {
    return custom;
  }
  return 'https://api.groq.com/openai/v1/chat/completions';
}

export function resolveGroqModel(): string {
  return process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile';
}

export const DEFAULT_GEMINI_PRIMARY_MODEL = 'gemini-4-hydrogen';
export const DEFAULT_GEMINI_FALLBACK_MODEL = 'gemini-3.5-flash-lite';

export const DEPRECATED_UNSUPPORTED_GEMINI_MODELS = new Set<string>([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-3.1-flash-lite',
]);

function normalizeModelId(raw: string): string {
  return raw.trim().replace(/^models\//i, '');
}

export function isDeprecatedGeminiModelId(modelId: string): boolean {
  return DEPRECATED_UNSUPPORTED_GEMINI_MODELS.has(normalizeModelId(modelId).toLowerCase());
}

export function resolveGeminiPrimaryModel(): string {
  const configured = normalizeModelId(process.env.GEMINI_MODEL || '');
  if (!configured || isDeprecatedGeminiModelId(configured)) {
    return DEFAULT_GEMINI_PRIMARY_MODEL;
  }
  return configured;
}

export function resolveGeminiFallbackModels(): string[] {
  const primary = resolveGeminiPrimaryModel();
  const rawList =
    process.env.GEMINI_FALLBACK_MODELS?.trim() ||
    process.env.GEMINI_FALLBACK_MODEL?.trim() ||
    DEFAULT_GEMINI_FALLBACK_MODEL;
  const parsed = rawList
    .split(',')
    .map((m) => normalizeModelId(m))
    .filter((m) => Boolean(m) && m !== primary && !isDeprecatedGeminiModelId(m));
  if (parsed.length === 0 && primary !== DEFAULT_GEMINI_FALLBACK_MODEL) {
    return [DEFAULT_GEMINI_FALLBACK_MODEL];
  }
  return Array.from(new Set(parsed));
}

export function resolveGeminiModelChain(): string[] {
  const primary = resolveGeminiPrimaryModel();
  const fallbacks = resolveGeminiFallbackModels();
  return Array.from(new Set([primary, ...fallbacks]));
}

const MODEL_VERIFICATION_TTL_MS = 15 * 60 * 1000;
let verificationCache: {
  cacheKey: string;
  expiresAtMs: number;
  summary: GeminiModelVerificationSummary;
} | null = null;
const runtimeUnsupportedModels = new Map<string, number>();

export function clearGeminiModelVerificationCacheForTests(): void {
  verificationCache = null;
  runtimeUnsupportedModels.clear();
}

export function markGeminiModelUnsupportedTemporarily(modelId: string): void {
  const clean = normalizeModelId(modelId);
  if (!clean) return;
  runtimeUnsupportedModels.set(clean, Date.now() + MODEL_VERIFICATION_TTL_MS);
  if (verificationCache) {
    verificationCache.summary = {
      ...verificationCache.summary,
      verifiedModels: verificationCache.summary.verifiedModels.filter((m) => m !== clean),
      rejectedModels: Array.from(new Set([...verificationCache.summary.rejectedModels, clean])),
    };
  }
}

export async function verifyConfiguredGeminiModels(options?: {
  forceRefresh?: boolean;
}): Promise<GeminiModelVerificationSummary> {
  const { apiKey } = resolveGeminiApiKeyDetails();
  const rawEnvModels = [
    process.env.GEMINI_MODEL?.trim() || '',
    ...(process.env.GEMINI_FALLBACK_MODELS || process.env.GEMINI_FALLBACK_MODEL || '')
      .split(',')
      .map((s) => s.trim()),
  ].filter(Boolean);
  const deprecatedRejected = rawEnvModels
    .map((m) => normalizeModelId(m))
    .filter((m) => isDeprecatedGeminiModelId(m));

  const configuredChain = resolveGeminiModelChain();
  if (!apiKey) {
    return {
      status: 'missing_key',
      checkedAtIso: new Date().toISOString(),
      verifiedModels: [],
      rejectedModels: Array.from(new Set(deprecatedRejected)),
    };
  }

  const keyHash = crypto
    .createHash('sha256')
    .update(`${apiKey}::${configuredChain.join(',')}::${deprecatedRejected.join(',')}`)
    .digest('hex');

  if (
    !options?.forceRefresh &&
    verificationCache &&
    verificationCache.cacheKey === keyHash &&
    verificationCache.expiresAtMs > Date.now()
  ) {
    return verificationCache.summary;
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  try {
    const listPromise = (async () => {
      const supportedSet = new Set<string>();
      const pager = await ai.models.list({ config: { pageSize: 100 } });
      for await (const modelItem of pager) {
        const cleanName = normalizeModelId(String(modelItem?.name || ''));
        if (!cleanName) continue;
        const actions = Array.isArray((modelItem as any)?.supportedActions)
          ? ((modelItem as any).supportedActions as string[])
          : null;
        if (actions && actions.length > 0 && !actions.includes('generateContent')) {
          continue;
        }
        supportedSet.add(cleanName);
      }
      return supportedSet;
    })();

    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Gemini models.list timeout')), 4000)
    );

    const supportedSet = await Promise.race([listPromise, timeoutPromise]);
    if (supportedSet.size === 0) {
      const fallbackSummary: GeminiModelVerificationSummary = {
        status: 'api_unreachable',
        checkedAtIso: new Date().toISOString(),
        verifiedModels: [],
        rejectedModels: Array.from(new Set(deprecatedRejected)),
      };
      verificationCache = {
        cacheKey: keyHash,
        expiresAtMs: Date.now() + 2 * 60 * 1000,
        summary: fallbackSummary,
      };
      return fallbackSummary;
    }

    const now = Date.now();
    const candidates = Array.from(
      new Set([...configuredChain, DEFAULT_GEMINI_PRIMARY_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL])
    );
    const verifiedModels: string[] = [];
    const rejectedModels = [...deprecatedRejected];

    for (const candidate of candidates) {
      const exp = runtimeUnsupportedModels.get(candidate) || 0;
      if (exp > now) {
        rejectedModels.push(candidate);
        continue;
      }
      if (supportedSet.has(candidate)) {
        verifiedModels.push(candidate);
      } else if (configuredChain.includes(candidate)) {
        rejectedModels.push(candidate);
      }
    }

    const status: GeminiModelVerificationSummary['status'] =
      verifiedModels.length === 0
        ? 'none_verified'
        : rejectedModels.length === 0
          ? 'verified'
          : 'partial';

    const summary: GeminiModelVerificationSummary = {
      status,
      checkedAtIso: new Date().toISOString(),
      verifiedModels,
      rejectedModels: Array.from(new Set(rejectedModels)),
    };
    verificationCache = {
      cacheKey: keyHash,
      expiresAtMs: Date.now() + MODEL_VERIFICATION_TTL_MS,
      summary,
    };
    return summary;
  } catch {
    const summary: GeminiModelVerificationSummary = {
      status: 'api_unreachable',
      checkedAtIso: new Date().toISOString(),
      verifiedModels: [],
      rejectedModels: Array.from(new Set(deprecatedRejected)),
    };
    verificationCache = {
      cacheKey: keyHash,
      expiresAtMs: Date.now() + 2 * 60 * 1000,
      summary,
    };
    return summary;
  }
}

export async function resolveVerifiedGeminiModelChain(): Promise<string[]> {
  const configured = resolveGeminiModelChain();
  const verification = await verifyConfiguredGeminiModels();
  const now = Date.now();
  const isNotRuntimeBlocked = (m: string) => (runtimeUnsupportedModels.get(m) || 0) <= now;

  if (verification.verifiedModels.length > 0) {
    const activeVerified = verification.verifiedModels.filter(isNotRuntimeBlocked);
    if (activeVerified.length > 0) {
      return activeVerified;
    }
  }

  const filtered = configured.filter(isNotRuntimeBlocked);
  if (filtered.length > 0) {
    return filtered;
  }
  return Array.from(new Set([DEFAULT_GEMINI_PRIMARY_MODEL, DEFAULT_GEMINI_FALLBACK_MODEL]));
}

export function getEnergyConsultantMonitorSnapshot(): EnergyConsultantMonitorSnapshot {
  const keyInfo = resolveGeminiApiKeyDetails();
  const modelVerification: GeminiModelVerificationSummary = verificationCache?.summary
    ? { ...verificationCache.summary }
    : {
        status: keyInfo.apiKey ? 'unchecked' : 'missing_key',
        checkedAtIso: null,
        verifiedModels: [],
        rejectedModels: [],
      };
  return {
    startedAtIso: monitorState.startedAtIso,
    totalRequests: monitorState.totalRequests,
    geminiSuccessCount: monitorState.geminiSuccessCount,
    groqSuccessCount: monitorState.groqSuccessCount,
    cacheHitCount: monitorState.cacheHitCount,
    fallbackCount: monitorState.fallbackCount,
    guardBlockedCount: monitorState.guardBlockedCount,
    cacheEntries: responseCache.size,
    fallbackEnabled: isAiFallbackEnabled(),
    cacheEnabled: isAiCacheEnabled(),
    keyLoaded: Boolean(keyInfo.apiKey),
    groqKeyLoaded: Boolean(resolveGroqApiKey()),
    keySource: keyInfo.keySource,
    configuredProvider: (process.env.AI_CONSULTANT_PROVIDER || 'gemini').trim().toLowerCase(),
    plannedModels: [...resolveGeminiModelChain(), resolveGroqModel()],
    modelVerification,
    errorsByCategory: { ...monitorState.errorsByCategory },
    lastError: monitorState.lastError ? { ...monitorState.lastError } : null,
  };
}

export function resolveOpenAiChatEndpoint(rawUrl: unknown): string | null {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
  try {
    const url = new URL(rawUrl.trim());
    if (url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    if (host === 'generativelanguage.googleapis.com' && !url.pathname.includes('/openai')) {
      return null;
    }
    const cleanPath = url.pathname.replace(/\/+$/, '');
    url.pathname = cleanPath.endsWith('/chat/completions')
      ? cleanPath
      : `${cleanPath}/chat/completions`;
    return url.toString();
  } catch {
    return null;
  }
}

export function extractJsonObject(raw: string): Record<string, unknown> {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned || '{}') as Record<string, unknown>;
  } catch {
    const match = cleaned.match(/\{[\s\S]*\}/);
    if (match) {
      return JSON.parse(match[0]) as Record<string, unknown>;
    }
    throw new SyntaxError('Invalid JSON payload');
  }
}

function buildSanitizedFinalResultsPayload(calc?: CalculatorContextPayload | null) {
  if (!calc) return null;
  const voltageTag = calc.voltageClass === 'LV' ? 'LV (48V/51.2V)' : 'HV';
  return {
    monthlyBill: calc.monthlyBillIls ?? undefined,
    adjustedMonthlyBillWith25PercentBuffer: calc.adjustedMonthlyBillIls ?? undefined,
    energyConsumption: calc.monthlyKwh,
    dailyConsumption: calc.dailyKwh,
    nightConsumption: calc.nightKwh ?? 0,
    phase: calc.phase === '1p' ? '1-Phase (230V)' : '3-Phase (380V)',
    systemType: calc.systemType,
    recommendedSystem: calc.estimatedKw,
    panels: calc.panelsCount,
    panelWatt: calc.panelWatt,
    inverter: calc.recommendedInverter,
    battery:
      calc.batteryKwh > 0
        ? `${calc.batteryKwh}kWh ${voltageTag}${calc.selectedBatteryModel ? ` (${calc.selectedBatteryModel})` : ''}`
        : 'None (On-Grid)',
    voltageClass: calc.voltageClass ?? (calc.batteryKwh > 0 ? 'HV' : 'None'),
    batteryUnitsCount: calc.batteryCount ?? calc.hvModulesCount ?? 0,
    hvModules: calc.voltageClass === 'HV' ? (calc.hvModulesCount ?? calc.batteryCount ?? 0) : 0,
    bmsCount: calc.voltageClass === 'HV' ? (calc.bmsCount ?? 0) : 0,
    cabinets: calc.voltageClass === 'HV' ? (calc.storageCabinetsCount ?? 0) : 0,
    coveragePercent: calc.coveragePercent ?? undefined,
    annualSavingsIls: calc.annualSavingsIls ?? undefined,
    paybackYears: calc.paybackYears ?? undefined,
  };
}

function buildResultsOnlyPrompt(ctx: ConsultantContext): string {
  const resultsPayload = buildSanitizedFinalResultsPayload(ctx.calculatorContext);
  const langDirective =
    ctx.language === 'en'
      ? 'Language: Respond in friendly, easy-to-understand English (avoid heavy engineering jargon).'
      : 'اللغة: أجب بالعربية بأسلوب بسيط وواضح للعميل غير المتخصص.';

  return [
    langDirective,
    resultsPayload
      ? `نتائج الحاسبة النهائية:\n${JSON.stringify(resultsPayload)}`
      : ctx.electricityBillKwh
        ? `الاستهلاك الشهري المقدر: ${ctx.electricityBillKwh} kWh/شهر (${ctx.systemPreference})`
        : `نوع النظام المفضل: ${ctx.systemPreference}`,
    'المطلوب: اشرح للعميل سبب اختيار النظام المقترح بلغة بسيطة وغير هندسية معقدة وأجب عن سؤاله الحالي بدقة.',
    `سؤال العميل: ${ctx.question}`,
  ].join('\n\n');
}

function classifyProviderError(
  err: any,
  secretKey: string
): {
  category: AiErrorCategory;
  httpStatus: number;
  errCode: string;
  safeMsg: string;
} {
  const status = Number(err?.status || err?.statusCode || err?.response?.status || 0);
  const rawMsg = String(err?.message || err || '');
  const safeMsg = secretKey ? rawMsg.split(secretKey).join('[REDACTED]') : rawMsg;
  const errCode = String(err?.cause?.code || err?.code || '').trim();

  if (err?.name === 'AbortError' || errCode === 'ETIMEDOUT' || /timeout|aborted/i.test(safeMsg)) {
    return {
      category: 'TIMEOUT',
      httpStatus: 504,
      errCode,
      safeMsg,
    };
  }

  if (
    errCode === 'ENOTFOUND' ||
    errCode === 'ECONNREFUSED' ||
    errCode === 'ECONNRESET' ||
    /fetch failed|network|socket hang up|eai_again/i.test(safeMsg)
  ) {
    return {
      category: 'NETWORK_ERROR',
      httpStatus: 502,
      errCode,
      safeMsg,
    };
  }

  if (status === 429 || /resource_exhausted|quota|rate limit|too many requests|429/i.test(safeMsg)) {
    const isDailyOrZeroQuota =
      /perday|daily|limit:\s*0|quota exceeded|billing|project/i.test(safeMsg) &&
      !/perminute|rpm|tpm/i.test(safeMsg);
    return {
      category: isDailyOrZeroQuota ? 'QUOTA_EXCEEDED' : 'RATE_LIMIT',
      httpStatus: 429,
      errCode,
      safeMsg,
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    /api_key_invalid|invalid api key|api key not valid|api key expired|permission_denied|unauthenticated|unauthorized/i.test(
      safeMsg
    )
  ) {
    return {
      category: 'AUTHENTICATION_ERROR',
      httpStatus: status || 401,
      errCode,
      safeMsg,
    };
  }

  if (
    status === 404 ||
    /not_found|model not available|is no longer available|not found|does not exist/i.test(safeMsg)
  ) {
    return {
      category: 'INVALID_MODEL',
      httpStatus: 404,
      errCode,
      safeMsg,
    };
  }

  if (status >= 500 && status <= 599 || /unavailable|high demand|overloaded|server error/i.test(safeMsg)) {
    return {
      category: 'UPSTREAM_OVERLOAD',
      httpStatus: status || 503,
      errCode,
      safeMsg,
    };
  }

  return {
    category: status === 400 ? 'AUTHENTICATION_ERROR' : 'UNKNOWN',
    httpStatus: status || 502,
    errCode,
    safeMsg,
  };
}

export async function askGemini(ctx: ConsultantContext): Promise<EnergyConsultantResponse> {
  const { apiKey } = resolveGeminiApiKeyDetails();
  if (!apiKey) {
    recordMonitorError('MISSING_API_KEY', 503, 'gemini', 'GEMINI_API_KEY missing');
    throw new EnergyConsultantUpstreamError(
      'GEMINI_API_KEY missing',
      503,
      'MISSING_API_KEY',
      'MISSING_GEMINI_API_KEY'
    );
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const promptContents = buildResultsOnlyPrompt(ctx);
  const verifiedModels = await resolveVerifiedGeminiModelChain();
  const modelPlan: Array<{ model: string; delayBeforeMs: number }> = verifiedModels.map(
    (model, idx) => ({
      model,
      delayBeforeMs: idx === 0 ? 0 : 150,
    })
  );

  let usedModel = modelPlan[0]?.model || resolveGeminiPrimaryModel();
  try {
    let resp: any = null;
    for (let idx = 0; idx < modelPlan.length; idx++) {
      const step = modelPlan[idx];
      if (step.delayBeforeMs > 0) {
        await new Promise((r) => setTimeout(r, step.delayBeforeMs));
      }
      const attemptController = new AbortController();
      const attemptTimer = setTimeout(() => attemptController.abort(), 8500);
      try {
        usedModel = step.model;
        resp = await ai.models.generateContent({
          model: step.model,
          contents: promptContents,
          config: {
            abortSignal: attemptController.signal,
            systemInstruction: SOLAR_ENGINEER_SYSTEM_PROMPT,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: {
                  type: Type.STRING,
                  description:
                    'ملخص واضح وبسيط للعميل (2-4 جمل) يشرح سبب اختيار المنظومة المقترحة بلغة غير هندسية، بدون ذكر أسعار.',
                },
                sections: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      bullets: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                    },
                    required: ['title', 'bullets'],
                  },
                },
              },
              required: ['summary', 'sections'],
            },
          },
        });
        clearTimeout(attemptTimer);
        break;
      } catch (attemptErr: any) {
        clearTimeout(attemptTimer);
        const classifiedAttempt = classifyProviderError(attemptErr, apiKey);
        if (classifiedAttempt.category === 'INVALID_MODEL') {
          markGeminiModelUnsupportedTemporarily(step.model);
        }
        recordMonitorError(
          classifiedAttempt.category,
          classifiedAttempt.httpStatus,
          step.model,
          classifiedAttempt.safeMsg.slice(0, 650)
        );
        const canRetrySecondary =
          classifiedAttempt.category === 'UPSTREAM_OVERLOAD' ||
          classifiedAttempt.category === 'RATE_LIMIT' ||
          classifiedAttempt.category === 'QUOTA_EXCEEDED' ||
          classifiedAttempt.category === 'INVALID_MODEL' ||
          classifiedAttempt.category === 'NETWORK_ERROR' ||
          classifiedAttempt.category === 'TIMEOUT';
        if (idx < modelPlan.length - 1 && canRetrySecondary) {
          continue;
        }
        throw Object.assign(attemptErr, { _classified: classifiedAttempt });
      }
    }

    const rawText = typeof resp?.text === 'string' ? resp.text : '';
    const parsed = extractJsonObject(rawText) as {
      summary?: string;
      sections?: ConsultantSection[];
    };

    if (!parsed.summary || !Array.isArray(parsed.sections) || parsed.sections.length === 0) {
      recordMonitorError('PARSING_ERROR', 502, usedModel, 'Incomplete Gemini JSON response');
      throw new EnergyConsultantUpstreamError(
        'Incomplete Gemini response',
        502,
        'PARSING_ERROR',
        'Incomplete schema'
      );
    }

    return {
      ...ctx.deterministicResult,
      providerId: 'gemini-free-tier',
      modelUsed: usedModel,
      providerLabel:
        ctx.language === 'en'
          ? `Al-Rawafid Smart Consultant (Gemini)`
          : `مستشار الروافد الذكي (Gemini)`,
      summary: parsed.summary.trim(),
      sections: parsed.sections.slice(0, 5).map((sec) => ({
        title: String(sec.title || '').trim(),
        bullets: Array.isArray(sec.bullets)
          ? sec.bullets.map((b) => String(b || '').trim()).filter(Boolean).slice(0, 6)
          : [],
      })),
    };
  } catch (err: any) {
    if (err instanceof EnergyConsultantUpstreamError) {
      throw err;
    }
    const classified = err?._classified || classifyProviderError(err, apiKey);
    throw new EnergyConsultantUpstreamError(
      `Gemini ${classified.category}`,
      classified.httpStatus,
      classified.category,
      classified.safeMsg.slice(0, 520)
    );
  }
}

export async function askGroq(ctx: ConsultantContext): Promise<EnergyConsultantResponse> {
  const apiKey = resolveGroqApiKey();
  if (!apiKey) {
    recordMonitorError('MISSING_API_KEY', 503, 'groq', 'GROQ_API_KEY missing');
    throw new EnergyConsultantUpstreamError(
      'GROQ_API_KEY missing',
      503,
      'MISSING_API_KEY',
      'MISSING_GROQ_API_KEY'
    );
  }

  const endpoint = resolveGroqEndpoint();
  const model = resolveGroqModel();
  const promptContents = buildResultsOnlyPrompt(ctx);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9500);

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_tokens: 900,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              `${SOLAR_ENGINEER_SYSTEM_PROMPT}\n` +
              `Reply ONLY with valid JSON matching {"summary": string, "sections": [{"title": string, "bullets": string[]}]}.`,
          },
          {
            role: 'user',
            content: promptContents,
          },
        ],
      }),
    });

    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      const classified = classifyProviderError(
        { status: resp.status, message: `Groq HTTP ${resp.status}: ${errBody.slice(0, 200)}` },
        apiKey
      );
      recordMonitorError(classified.category, classified.httpStatus, `groq:${model}`, classified.safeMsg);
      throw new EnergyConsultantUpstreamError(
        `Groq ${classified.category}`,
        classified.httpStatus,
        classified.category,
        classified.safeMsg
      );
    }

    const data = (await resp.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = data.choices?.[0]?.message?.content || '{}';
    const parsed = extractJsonObject(rawContent) as {
      summary?: string;
      sections?: ConsultantSection[];
    };

    if (!parsed.summary || !Array.isArray(parsed.sections) || parsed.sections.length === 0) {
      recordMonitorError('PARSING_ERROR', 502, `groq:${model}`, 'Incomplete Groq JSON response');
      throw new EnergyConsultantUpstreamError(
        'Incomplete Groq response',
        502,
        'PARSING_ERROR',
        'Incomplete Groq schema'
      );
    }

    return {
      ...ctx.deterministicResult,
      providerId: 'groq',
      modelUsed: model,
      providerLabel:
        ctx.language === 'en'
          ? `Al-Rawafid Smart Consultant (Groq)`
          : `مستشار الروافد الذكي (Groq)`,
      summary: parsed.summary.trim(),
      sections: parsed.sections.slice(0, 5).map((sec) => ({
        title: String(sec.title || '').trim(),
        bullets: Array.isArray(sec.bullets)
          ? sec.bullets.map((b) => String(b || '').trim()).filter(Boolean).slice(0, 6)
          : [],
      })),
    };
  } catch (err: any) {
    if (err instanceof EnergyConsultantUpstreamError) {
      throw err;
    }
    const classified = classifyProviderError(err, apiKey);
    recordMonitorError(classified.category, classified.httpStatus, `groq:${model}`, classified.safeMsg);
    throw new EnergyConsultantUpstreamError(
      `Groq ${classified.category}`,
      classified.httpStatus,
      classified.category,
      classified.safeMsg
    );
  } finally {
    clearTimeout(timer);
  }
}

const openAiCompatibleFreeProvider: EnergyConsultantProvider = {
  id: 'openai-compatible-free',
  label: 'Custom OpenAI-Compatible Provider',
  isAvailable: () =>
    Boolean(
      resolveOpenAiChatEndpoint(process.env.AI_CONSULTANT_API_URL) &&
        isRealSecret(process.env.AI_CONSULTANT_API_KEY) &&
        process.env.AI_CONSULTANT_MODEL?.trim()
    ),
  consult: async (ctx) => {
    const endpoint = resolveOpenAiChatEndpoint(process.env.AI_CONSULTANT_API_URL);
    const apiKey = isRealSecret(process.env.AI_CONSULTANT_API_KEY)
      ? process.env.AI_CONSULTANT_API_KEY.trim()
      : '';
    const model = process.env.AI_CONSULTANT_MODEL?.trim();
    if (!endpoint || !apiKey || !model) {
      throw new EnergyConsultantUpstreamError('NO_COMPAT_CONFIG', 503, 'MISSING_API_KEY');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                `${SOLAR_ENGINEER_SYSTEM_PROMPT}\n` +
                `Reply ONLY with JSON matching {"summary": string, "sections": [{"title": string, "bullets": string[]}]}.`,
            },
            {
              role: 'user',
              content: buildResultsOnlyPrompt(ctx),
            },
          ],
        }),
      });
      if (!resp.ok) {
        const classified = classifyProviderError(
          { status: resp.status, message: `Custom OpenAI HTTP ${resp.status}` },
          apiKey
        );
        throw new EnergyConsultantUpstreamError(
          classified.category,
          classified.httpStatus,
          classified.category,
          classified.safeMsg
        );
      }
      const data = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const rawContent = data.choices?.[0]?.message?.content || '{}';
      const parsed = extractJsonObject(rawContent) as {
        summary?: string;
        sections?: ConsultantSection[];
      };
      if (!parsed.summary || !Array.isArray(parsed.sections) || parsed.sections.length === 0) {
        throw new EnergyConsultantUpstreamError('EMPTY_COMPAT_RESPONSE', 502, 'PARSING_ERROR');
      }
      return {
        ...ctx.deterministicResult,
        providerId: 'openai-compatible-free',
        modelUsed: model,
        providerLabel:
          ctx.language === 'en'
            ? `Al-Rawafid Smart Consultant (${model})`
            : `مستشار الروافد الذكي (${model})`,
        summary: parsed.summary.trim(),
        sections: parsed.sections.slice(0, 5),
      };
    } finally {
      clearTimeout(timer);
    }
  },
};

const geminiFreeTierProvider: EnergyConsultantProvider = {
  id: 'gemini-free-tier',
  label: 'Gemini Solar Consultant',
  isAvailable: () => Boolean(resolveGeminiApiKey()),
  consult: askGemini,
};

const groqProvider: EnergyConsultantProvider = {
  id: 'groq',
  label: 'Groq Solar Consultant',
  isAvailable: () => Boolean(resolveGroqApiKey()),
  consult: askGroq,
};

function matchKbArticles(question: string, supplied?: KbArticleInput[]): KbArticleInput[] {
  const pool =
    supplied && supplied.length > 0 ? supplied : SERVER_CURATED_KB_ARTICLES;
  const qLower = String(question || '').toLowerCase();
  const tokens = qLower
    .split(/[\s،,.;:!?/()+-]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);

  const ranked = pool
    .map((art) => {
      let score = 0;
      const hay = `${art.title} ${art.content}`.toLowerCase();
      for (const kw of art.keywords || []) {
        if (qLower.includes(kw.toLowerCase())) score += 4;
      }
      for (const tok of tokens) {
        if (art.title.toLowerCase().includes(tok)) score += 3;
        else if (hay.includes(tok)) score += 1;
      }
      return { art, score };
    })
    .sort((a, b) => b.score - a.score);

  const hits = ranked.filter((r) => r.score > 0).map((r) => r.art);
  return hits.length > 0 ? hits.slice(0, 2) : pool.slice(0, 2);
}

export function localFallback(
  reqBody: EnergyConsultantRequest,
  deterministicBase?: EnergyConsultantResponse,
  errorCode = ''
): EnergyConsultantResponse {
  const kbMatches = matchKbArticles(reqBody.question || '', reqBody.kbArticles);
  const ragEval = buildRagConsultation({
    ...reqBody,
    kbArticles: kbMatches,
  });
  const base = deterministicBase || ragEval.result;

  const hasCalc = Boolean(reqBody.calculatorContext);
  const c = reqBody.calculatorContext;
  const isEn = base.language === 'en';
  const qText = String(reqBody.question || '').trim();
  const qLower = qText.toLowerCase();
  const intent = parseEngineeringIntent(qText, reqBody.electricityBillKwh);
  const hasExplicitSizing = Boolean(intent.targetKw || intent.dailyKwh || intent.monthlyKwh);

  if (reqBody.mode !== 'explain' && ragEval.smartKbHit && ragEval.smartKbResponse) {
    return {
      ...ragEval.smartKbResponse,
      fallbackUsed: Boolean(errorCode),
      fallbackErrorCode: errorCode ? errorCode.slice(0, 120) : undefined,
    };
  }

  const asksOverallSystemSummary =
    reqBody.mode === 'explain' ||
    /summarize|overview|full system|explain my|اشرح منظومت|اشرح نظام|اشرح النتيج|ملخص النظام|ملخص منظومت|شرح كامل|تفاصيل المنظومه/i.test(
      qLower
    );

  const isTopicSpecificChat =
    reqBody.mode !== 'explain' &&
    !asksOverallSystemSummary &&
    Boolean(
      base.summary &&
        (intent.asksBattery ||
          intent.asksDeye ||
          intent.asksJinko ||
          intent.asksSavings ||
          base.sections.length <= 2)
    );

  let friendlySummary: string;
  if (isTopicSpecificChat) {
    friendlySummary = base.summary;
  } else if (hasCalc && c && asksOverallSystemSummary) {
    const batLabelAr =
      c.batteryKwh <= 0
        ? ''
        : c.voltageClass === 'LV'
          ? ` مع بطارية جهد منخفض LV (${c.selectedBatteryModel || `${c.batteryKwh} kWh`})`
          : ` مع بطاريات High Voltage (${c.batteryKwh} kWh)`;
    const batLabelEn =
      c.batteryKwh <= 0
        ? ''
        : c.voltageClass === 'LV'
          ? ` with ${c.batteryKwh} kWh LV battery storage`
          : ` with ${c.batteryKwh} kWh HV battery storage`;

    friendlySummary = isEn
      ? `Based on your current consumption (~${c.monthlyKwh} kWh/month), the proposed ${c.estimatedKw} kW system (${c.panelsCount} panels with ${c.recommendedInverter || 'Deye inverter'}${batLabelEn}) will cover most of your electricity needs and noticeably reduce your monthly bill. For a detailed engineering study, please contact the Al-Rawafid Renewable Energy team.`
      : `استناداً إلى استهلاكك الحالي (${c.monthlyBillIls ? `فاتورة ${c.monthlyBillIls.toLocaleString()} ₪${c.adjustedMonthlyBillIls && c.adjustedMonthlyBillIls > c.monthlyBillIls ? ` ← تصميم +25% على ${c.adjustedMonthlyBillIls.toLocaleString()} ₪` : ''} · ` : ''}${c.monthlyKwh} kWh/شهر)، فإن النظام المقترح بقدرة ${c.estimatedKw} كيلوواط (${c.panelsCount} لوح شمسي مع ${c.recommendedInverter || 'انفرتر Deye'}${batLabelAr}) سيغطي أغلب احتياجاتك الكهربائية ويقلل قيمة فاتورتك بشكل ملحوظ. للحصول على دراسة هندسية تفصيلية يرجى التواصل مع فريق الروافد للطاقة المتجددة.`;
  } else if (base.summary && (hasCalc || hasExplicitSizing || reqBody.mode === 'explain')) {
    friendlySummary = base.summary;
  } else {
    friendlySummary = isEn ? DEFAULT_LOCAL_FALLBACK_EN : DEFAULT_LOCAL_FALLBACK_AR;
  }

  return {
    ...base,
    providerId: 'local-knowledge-engine',
    modelUsed: 'internal-solar-kb',
    providerLabel: isEn
      ? 'Al-Rawafid Engineering Knowledge Base'
      : 'قاعدة المعرفة الهندسية — شركة الروافد',
    summary: friendlySummary,
    fallbackUsed: true,
    fallbackErrorCode: errorCode ? errorCode.slice(0, 120) : undefined,
    aiNotice: isEn
      ? 'Engineering analysis prepared from Al-Rawafid Solar Knowledge Base.'
      : 'تم إعداد التوصية الهندسية مباشرة عبر قاعدة المعرفة الهندسية لشركة الروافد.',
  };
}

function resolveProviderChain(): EnergyConsultantProvider[] {
  const configured = (process.env.AI_CONSULTANT_PROVIDER || 'gemini').trim().toLowerCase();
  if (configured === 'local' || configured === 'local-knowledge-engine' || configured === 'rag-only') {
    return [];
  }
  if (configured === 'groq') {
    return [groqProvider, geminiFreeTierProvider];
  }
  if (
    configured === 'openrouter' ||
    configured === 'openai-compatible' ||
    configured === 'openai-compatible-free'
  ) {
    return [openAiCompatibleFreeProvider, groqProvider, geminiFreeTierProvider];
  }
  // Required Tiered Fallback Chain: Gemini -> Groq (-> optional custom)
  return [geminiFreeTierProvider, groqProvider, openAiCompatibleFreeProvider];
}

export async function handleEnergyConsultantRequest(
  reqBody: EnergyConsultantRequest,
  persistedShowcase?: Record<string, unknown> | null
): Promise<EnergyConsultantResponse & { cacheHit?: boolean; fallbackResponse?: EnergyConsultantResponse }> {
  const startedAt = Date.now();
  monitorState.totalRequests += 1;

  const mergedSnapshot =
    persistedShowcase && typeof persistedShowcase === 'object'
      ? persistedShowcase
      : reqBody.catalogSnapshot;

  const matchedKb = matchKbArticles(reqBody.question || '', reqBody.kbArticles);
  const ragEval = buildRagConsultation({
    ...reqBody,
    kbArticles: matchedKb,
    catalogSnapshot: mergedSnapshot,
  });

  const aiMode = (process.env.AI_CONSULTANT_MODE || 'gemini-primary').trim().toLowerCase();
  if (aiMode === 'rag-only') {
    monitorState.fallbackCount += 1;
    const localResp = localFallback(reqBody, ragEval.result, 'rag-only');
    return {
      ...localResp,
      cacheHit: false,
      responseTimeMs: Date.now() - startedAt,
    };
  }

  const cacheKey = buildCacheKey({
    question: String(reqBody.question || ''),
    language: ragEval.result.language,
    mode: reqBody.mode === 'explain' ? 'explain' : 'chat',
    systemPreference: reqBody.systemPreference || 'auto',
    calculatorContext: reqBody.calculatorContext || null,
  });

  const cached = getCachedResponse(cacheKey);
  if (cached) {
    monitorState.cacheHitCount += 1;
    return {
      ...cached,
      cacheHit: true,
      responseTimeMs: Date.now() - startedAt,
      aiNotice:
        cached.language === 'ar'
          ? 'تم استرجاع الشرح الهندسي فوراً من الذاكرة المؤقتة (Cache - 24 ساعة).'
          : 'Served instantly from 24h engineering response cache.',
    };
  }

  // Priority 1/2: Smart Local Knowledge Base (135 Q&As + Billing Ranges) BEFORE external AI
  if (reqBody.mode !== 'explain' && ragEval.smartKbHit && ragEval.smartKbResponse) {
    const kbFinal: EnergyConsultantResponse = {
      ...ragEval.smartKbResponse,
      cacheHit: false,
      fallbackUsed: false,
      responseTimeMs: Date.now() - startedAt,
    };
    setCachedResponse(cacheKey, kbFinal);
    return kbFinal;
  }

  const ctx: ConsultantContext = {
    question: String(reqBody.question || '').trim().slice(0, 600),
    language: ragEval.result.language,
    systemPreference: reqBody.systemPreference || 'auto',
    electricityBillKwh: reqBody.electricityBillKwh,
    calculatorContext: reqBody.calculatorContext || null,
    kbArticles: matchedKb,
    mode: reqBody.mode === 'explain' ? 'explain' : 'chat',
    kb: ragEval.kb,
    intent: ragEval.intent,
    ragContextPrompt: ragEval.ragContextPrompt,
    deterministicResult: ragEval.result,
  };

  const candidates = resolveProviderChain().filter((p) => p.isAvailable());
  const errorTrace: string[] = [];

  for (let i = 0; i < candidates.length; i++) {
    const provider = candidates[i];
    try {
      const result = await provider.consult(ctx);
      if (provider.id === 'gemini-free-tier') {
        monitorState.geminiSuccessCount += 1;
      } else if (provider.id === 'groq') {
        monitorState.groqSuccessCount += 1;
      }

      const finalResult: EnergyConsultantResponse = {
        ...result,
        cacheHit: false,
        fallbackUsed: i > 0 || errorTrace.length > 0,
        fallbackErrorCode: errorTrace.length > 0 ? errorTrace.join('|').slice(0, 120) : undefined,
        responseTimeMs: Date.now() - startedAt,
      };
      setCachedResponse(cacheKey, finalResult);
      return finalResult;
    } catch (err: any) {
      const category =
        err instanceof EnergyConsultantUpstreamError ? err.errorCategory : 'UNKNOWN';
      const status =
        err instanceof EnergyConsultantUpstreamError ? err.statusCode : 502;
      errorTrace.push(`${provider.id}:${category}(${status})`);
      console.warn(
        `[EnergyConsultant] Provider "${provider.id}" failed (${category}), trying next tier...`
      );
      if (!isAiFallbackEnabled()) {
        throw err instanceof EnergyConsultantUpstreamError
          ? err
          : new EnergyConsultantUpstreamError('AI provider failed', 502, 'UNKNOWN');
      }
    }
  }

  // Tier 3: Internal Solar Knowledge Base + Predefined Engineering Answer
  monitorState.fallbackCount += 1;
  const localResp = localFallback(
    reqBody,
    ragEval.result,
    errorTrace.length > 0 ? errorTrace.join('|') : 'no-provider-key'
  );
  const finalLocal: EnergyConsultantResponse = {
    ...localResp,
    cacheHit: false,
    responseTimeMs: Date.now() - startedAt,
  };
  setCachedResponse(cacheKey, finalLocal);
  return finalLocal;
}
