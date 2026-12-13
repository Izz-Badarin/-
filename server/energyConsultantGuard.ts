import type {
  CalculatorContextPayload,
  KbArticleInput,
} from '../src/utils/solarKnowledgeEngine.js';
import {
  checkDistributedFixedWindow,
  getRateLimiterBackendMode,
} from './rateLimiter.js';

export interface GuardSuccessResult {
  ok: true;
  question: string;
  mode: 'explain' | 'chat';
  userKey: string;
  ip: string;
  hourCount: number;
  dailyCount: number;
  minuteCount: number;
  charCount: number;
}

export interface GuardFailureResult {
  ok: false;
  httpStatus: 400 | 403 | 429;
  status: 'validation_rejected' | 'domain_blocked' | 'cooldown' | 'rate_limited';
  error: string;
  retryAfterSeconds?: number;
  usageMeta: {
    charCount: number;
    requestCountInHour: number;
    dailyRequestCount: number;
    status: 'validation_rejected' | 'domain_blocked' | 'cooldown' | 'rate_limited';
    userKey: string;
    modelUsed: 'guard';
    mode: 'explain' | 'chat';
  };
}

export type EnergyGuardResult = GuardSuccessResult | GuardFailureResult;

interface QuotaWindow {
  dayKey: string;
  dayCount: number;
  hourKey: string;
  hourCount: number;
  minuteKey: string;
  minuteCount: number;
}

const MAX_QUESTION_CHARS = 600;
const MIN_QUESTION_CHARS = 3;
// Spec: 10 requests / minute per IP, 50 requests / hour per user
export const MAX_IP_PER_MINUTE = 10;
export const MAX_USER_HOURLY_REQUESTS = 50;
const MAX_IP_HOURLY_REQUESTS = 120;
const MAX_USER_DAILY_REQUESTS = 200;
const MAX_IP_DAILY_REQUESTS = 400;

const ipQuotaMap = new Map<string, QuotaWindow>();
const userQuotaMap = new Map<string, QuotaWindow>();

export function resetGuardQuotaForTests(): void {
  ipQuotaMap.clear();
  userQuotaMap.clear();
}

function getTimeKeys(now: number): { dayKey: string; hourKey: string; minuteKey: string } {
  const iso = new Date(now).toISOString();
  return {
    dayKey: iso.slice(0, 10),
    hourKey: iso.slice(0, 13),
    minuteKey: iso.slice(0, 16),
  };
}

function pruneMapIfNeeded(map: Map<string, QuotaWindow>, currentDay: string): void {
  if (map.size < 4000) return;
  for (const [k, v] of map.entries()) {
    if (v.dayKey !== currentDay) {
      map.delete(k);
    }
  }
}

export function extractGuardClientIp(req: any): string {
  const fwd = req?.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim().slice(0, 80);
  }
  const realIp = req?.headers?.['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim().slice(0, 80);
  }
  return String(req?.ip || req?.socket?.remoteAddress || 'local').slice(0, 80);
}

export function extractSanitizedUserKey(body: Record<string, any>, ip: string): string {
  const rawId = typeof body?.clientSessionId === 'string' ? body.clientSessionId.trim() : '';
  if (/^[a-zA-Z0-9._:@-]{6,80}$/.test(rawId)) {
    return `usr:${rawId}`;
  }
  return `ip:${ip}`;
}

function extractHostname(rawHeader: unknown): string | null {
  if (typeof rawHeader !== 'string' || !rawHeader.trim()) return null;
  const first = rawHeader.split(',')[0].trim();
  try {
    const parsed = first.includes('://') ? new URL(first) : new URL(`https://${first}`);
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

function isHostnameMatchRule(hostname: string, rule: string): boolean {
  const cleanRule = rule
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split(':')[0];
  if (!cleanRule) return false;
  if (cleanRule.startsWith('.')) {
    return hostname === cleanRule.slice(1) || hostname.endsWith(cleanRule);
  }
  if (cleanRule.startsWith('*.')) {
    const suffix = cleanRule.slice(1);
    return hostname === cleanRule.slice(2) || hostname.endsWith(suffix);
  }
  return hostname === cleanRule || hostname.endsWith(`.${cleanRule}`);
}

export function isAllowedRequestDomain(req: any): { allowed: boolean; reason?: string } {
  const headers = req?.headers || {};
  const originHost = extractHostname(headers.origin);
  const refererHost = extractHostname(headers.referer);
  const requestTargetHost =
    extractHostname(headers['x-forwarded-host']) || extractHostname(headers.host);

  const candidateHost = originHost || refererHost;
  const strictMode = String(process.env.STRICT_AI_DOMAIN_ALLOWLIST || '').toLowerCase() === 'true';

  if (!candidateHost) {
    if (strictMode) {
      return {
        allowed: false,
        reason: 'الطلب غير مصرح به لعدم توفر نطاق موثوق.',
      };
    }
    return { allowed: true };
  }

  if (requestTargetHost && candidateHost === requestTargetHost) {
    return { allowed: true };
  }

  const isLocalProxyHost =
    !requestTargetHost ||
    requestTargetHost === 'localhost' ||
    requestTargetHost === '127.0.0.1' ||
    requestTargetHost === '0.0.0.0';

  if (
    isLocalProxyHost &&
    (candidateHost === 'localhost' ||
      candidateHost === '127.0.0.1' ||
      /^ais-(dev|pre)-[a-z0-9-]+(\.[a-z0-9-]+)*\.run\.app$/.test(candidateHost) ||
      candidateHost.endsWith('.usercontent.goog') ||
      candidateHost.endsWith('.aistudio.google.com'))
  ) {
    return { allowed: true };
  }

  const configuredRules = String(process.env.ALLOWED_AI_DOMAINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (configuredRules.some((rule) => isHostnameMatchRule(candidateHost, rule))) {
    return { allowed: true };
  }

  if (strictMode && configuredRules.length > 0) {
    return {
      allowed: false,
      reason: 'هذا النطاق غير مصرح له بالوصول إلى مستشار الطاقة الذكي.',
    };
  }

  const defaultTrustedPatterns = [
    'localhost',
    '127.0.0.1',
    '.run.app',
    '.vercel.app',
    '.web.app',
    '.firebaseapp.com',
    '.aistudio.google.com',
    '.usercontent.goog',
    '.googleusercontent.com',
  ];

  if (defaultTrustedPatterns.some((rule) => isHostnameMatchRule(candidateHost, rule))) {
    return { allowed: true };
  }

  return {
    allowed: false,
    reason: 'النطاق غير مدرج ضمن النطاقات المعتمدة لشركة الروافد.',
  };
}

function inspectWindow(
  map: Map<string, QuotaWindow>,
  key: string,
  now: number,
  maxPerMinute: number | null,
  maxHour: number,
  maxDay: number
):
  | { allowed: true; record: QuotaWindow }
  | {
      allowed: false;
      status: 'rate_limited';
      error: string;
      retryAfterSeconds?: number;
      hourCount: number;
      dayCount: number;
    } {
  const { dayKey, hourKey, minuteKey } = getTimeKeys(now);
  pruneMapIfNeeded(map, dayKey);

  const prev = map.get(key);
  if (!prev) {
    const fresh: QuotaWindow = {
      dayKey,
      dayCount: 0,
      hourKey,
      hourCount: 0,
      minuteKey,
      minuteCount: 0,
    };
    map.set(key, fresh);
    return { allowed: true, record: fresh };
  }

  if (prev.dayKey !== dayKey) {
    prev.dayKey = dayKey;
    prev.dayCount = 0;
  }
  if (prev.hourKey !== hourKey) {
    prev.hourKey = hourKey;
    prev.hourCount = 0;
  }
  if (prev.minuteKey !== minuteKey) {
    prev.minuteKey = minuteKey;
    prev.minuteCount = 0;
  }

  if (maxPerMinute !== null && prev.minuteCount >= maxPerMinute) {
    return {
      allowed: false,
      status: 'rate_limited',
      retryAfterSeconds: 60,
      hourCount: prev.hourCount,
      dayCount: prev.dayCount,
      error:
        'استناداً إلى سجل الاستشارات الحالي، يرجى الانتظار دقيقة واحدة قبل إرسال سؤال جديد أو مراجعة التوصية الهندسية الجاهزة أدناه.',
    };
  }

  if (prev.hourCount >= maxHour) {
    return {
      allowed: false,
      status: 'rate_limited',
      retryAfterSeconds: 300,
      hourCount: prev.hourCount,
      dayCount: prev.dayCount,
      error:
        'تم الوصول إلى الحد الأقصى المسموح للاستشارات خلال هذه الساعة. يمكنك متابعة التوصية الهندسية المحلية أو التواصل مع فريق الروافد.',
    };
  }

  if (prev.dayCount >= maxDay) {
    return {
      allowed: false,
      status: 'rate_limited',
      retryAfterSeconds: 3600,
      hourCount: prev.hourCount,
      dayCount: prev.dayCount,
      error:
        'تم الوصول إلى الحد اليومي للاستشارات الفورية. يمكنك التواصل مع مهندسي الروافد عبر واتساب مباشرة.',
    };
  }

  return { allowed: true, record: prev };
}

export function sanitizeCalculatorContextForAi(
  rawCalc: Record<string, any> | null | undefined
): CalculatorContextPayload | null {
  if (!rawCalc || typeof rawCalc !== 'object') return null;

  return {
    systemType: (['hybrid', 'ongrid', 'offgrid', 'pumping'].includes(rawCalc.systemType)
      ? rawCalc.systemType
      : 'hybrid') as 'hybrid' | 'ongrid' | 'offgrid' | 'pumping',
    monthlyBillIls:
      typeof rawCalc.monthlyBillIls === 'number' && Number.isFinite(rawCalc.monthlyBillIls)
        ? Math.max(0, Math.min(2000000, Math.round(rawCalc.monthlyBillIls)))
        : undefined,
    kwhPrice:
      typeof rawCalc.kwhPrice === 'number' && Number.isFinite(rawCalc.kwhPrice)
        ? Math.max(0.05, Math.min(50, Number(rawCalc.kwhPrice.toFixed(3))))
        : undefined,
    dailyKwh: Math.max(0, Math.min(50000, Number(rawCalc.dailyKwh) || 0)),
    monthlyKwh: Math.max(0, Math.min(1500000, Number(rawCalc.monthlyKwh) || 0)),
    sunHours: Number(rawCalc.sunHours) > 0 ? Math.min(8, Number(rawCalc.sunHours)) : 5.2,
    panelWatt: Math.max(300, Math.min(900, Number(rawCalc.panelWatt) || 620)),
    panelsCount: Math.max(1, Math.min(10000, Number(rawCalc.panelsCount) || 1)),
    estimatedKw: Math.max(1, Math.min(2000, Number(rawCalc.estimatedKw) || 5)),
    recommendedInverter:
      typeof rawCalc.recommendedInverter === 'string'
        ? rawCalc.recommendedInverter.slice(0, 140)
        : '',
    batteryKwh: Math.max(0, Math.min(5000, Number(rawCalc.batteryKwh) || 0)),
    voltageClass:
      rawCalc.voltageClass === 'LV' || rawCalc.voltageClass === 'HV' || rawCalc.voltageClass === 'None'
        ? rawCalc.voltageClass
        : undefined,
    selectedBatteryModel:
      typeof rawCalc.selectedBatteryModel === 'string'
        ? rawCalc.selectedBatteryModel.slice(0, 120)
        : undefined,
    batteryUnitKwh:
      typeof rawCalc.batteryUnitKwh === 'number' && Number.isFinite(rawCalc.batteryUnitKwh)
        ? Math.max(0, Math.min(500, Number(rawCalc.batteryUnitKwh)))
        : undefined,
    hvModulesCount:
      typeof rawCalc.hvModulesCount === 'number'
        ? Math.max(0, Math.min(500, Math.floor(rawCalc.hvModulesCount)))
        : undefined,
    bmsCount:
      typeof rawCalc.bmsCount === 'number'
        ? Math.max(0, Math.min(100, Math.floor(rawCalc.bmsCount)))
        : undefined,
    storageCabinetsCount:
      typeof rawCalc.storageCabinetsCount === 'number'
        ? Math.max(0, Math.min(50, Math.floor(rawCalc.storageCabinetsCount)))
        : undefined,
    adjustedMonthlyBillIls:
      typeof rawCalc.adjustedMonthlyBillIls === 'number' && Number.isFinite(rawCalc.adjustedMonthlyBillIls)
        ? Math.max(0, Math.min(2500000, Math.round(rawCalc.adjustedMonthlyBillIls)))
        : undefined,
    coveragePercent:
      typeof rawCalc.coveragePercent === 'number'
        ? Math.max(0, Math.min(100, Math.round(rawCalc.coveragePercent)))
        : undefined,
    annualSavingsIls:
      typeof rawCalc.annualSavingsIls === 'number' && Number.isFinite(rawCalc.annualSavingsIls)
        ? Math.max(0, Math.min(50000000, Math.round(rawCalc.annualSavingsIls)))
        : undefined,
    paybackYears:
      typeof rawCalc.paybackYears === 'number' && Number.isFinite(rawCalc.paybackYears)
        ? Math.max(0, Math.min(50, Number(rawCalc.paybackYears.toFixed(1))))
        : undefined,
    phase: (rawCalc.phase === '1p' ? '1p' : '3p') as '1p' | '3p',
    dayKwh: Math.max(0, Math.min(2000, Number(rawCalc.dayKwh) || 0)),
    nightKwh: Math.max(0, Math.min(2000, Number(rawCalc.nightKwh) || 0)),
    backupHours: [4, 8, 12, 24].includes(Number(rawCalc.backupHours))
      ? Number(rawCalc.backupHours)
      : 8,
    batteryCount: Math.max(0, Math.min(500, Math.floor(Number(rawCalc.batteryCount) || 0))),
    batteryRuntimeHours: Math.max(0, Math.min(240, Number(rawCalc.batteryRuntimeHours) || 0)),
    autonomyDays: Math.max(0, Math.min(30, Number(rawCalc.autonomyDays) || 0)),
    expectedDailyProductionKwh: Math.max(
      0,
      Math.min(50000, Number(rawCalc.expectedDailyProductionKwh) || 0)
    ),
    panelRecommendation:
      typeof rawCalc.panelRecommendation === 'string'
        ? rawCalc.panelRecommendation.slice(0, 160)
        : '',
    batteryRecommendation:
      typeof rawCalc.batteryRecommendation === 'string'
        ? rawCalc.batteryRecommendation.slice(0, 200)
        : '',
    batteryReason:
      typeof rawCalc.batteryReason === 'string' ? rawCalc.batteryReason.slice(0, 400) : '',
    solarSizingReason:
      typeof rawCalc.solarSizingReason === 'string' ? rawCalc.solarSizingReason.slice(0, 400) : '',
    inverterReason:
      typeof rawCalc.inverterReason === 'string' ? rawCalc.inverterReason.slice(0, 400) : '',
  };
}

export function sanitizeKbArticlesForAi(rawArticles: unknown): KbArticleInput[] {
  if (!Array.isArray(rawArticles)) return [];
  return rawArticles
    .slice(0, 6)
    .filter((item) => item && typeof item.title === 'string' && typeof item.content === 'string')
    .map((item) => ({
      id: typeof item.id === 'string' ? item.id.slice(0, 80) : undefined,
      category: typeof item.category === 'string' ? item.category.slice(0, 40) : undefined,
      title: String(item.title).trim().slice(0, 200),
      content: String(item.content).trim().slice(0, 1000),
      keywords: Array.isArray(item.keywords)
        ? item.keywords.slice(0, 12).map((k: unknown) => String(k).slice(0, 40))
        : undefined,
    }));
}

export function evaluateEnergyConsultantGuard(
  req: any,
  body: Record<string, any>
): EnergyGuardResult {
  const ip = extractGuardClientIp(req);
  const userKey = extractSanitizedUserKey(body, ip);
  const mode: 'explain' | 'chat' = body?.mode === 'explain' ? 'explain' : 'chat';
  const rawQuestion = typeof body?.question === 'string' ? body.question.trim() : '';
  const charCount = rawQuestion.length;

  const makeFailure = (
    httpStatus: 400 | 403 | 429,
    status: GuardFailureResult['status'],
    error: string,
    extra?: { retryAfterSeconds?: number; hourCount?: number; dayCount?: number }
  ): GuardFailureResult => ({
    ok: false,
    httpStatus,
    status,
    error,
    retryAfterSeconds: extra?.retryAfterSeconds,
    usageMeta: {
      charCount,
      requestCountInHour: extra?.hourCount ?? 0,
      dailyRequestCount: extra?.dayCount ?? 0,
      status,
      userKey,
      modelUsed: 'guard',
      mode,
    },
  });

  // 1. Domain Restriction
  const domainCheck = isAllowedRequestDomain(req);
  if (!domainCheck.allowed) {
    return makeFailure(
      403,
      'domain_blocked',
      domainCheck.reason || 'النطاق غير مصرح به.'
    );
  }

  // 2. Automated scraper UA block
  const ua = String(req?.headers?.['user-agent'] || '').toLowerCase();
  if (/scrapy|nikto|sqlmap|masscan|python-urllib|zgrab|headlesschrome\/0\./i.test(ua)) {
    return makeFailure(403, 'domain_blocked', 'تم رفض الطلب الآلي لحماية الخدمة.');
  }

  // 3. Enforce Text-Only Consultant (no image/file analysis)
  const hasForbiddenMedia =
    (typeof body?.attachmentSummary === 'string' && body.attachmentSummary.trim().length > 0) ||
    (Array.isArray(body?.attachments) && body.attachments.length > 0) ||
    (Array.isArray(body?.images) && body.images.length > 0) ||
    (Array.isArray(body?.files) && body.files.length > 0) ||
    Boolean(body?.image) ||
    Boolean(body?.file);
  if (hasForbiddenMedia) {
    return makeFailure(
      400,
      'validation_rejected',
      'المستشار الذكي مخصص للاستشارات النصية والهندسية فقط ولا يقبل رفع الملفات أو تحليل الصور.'
    );
  }

  // 4. Message Length Control
  if (charCount < MIN_QUESTION_CHARS) {
    return makeFailure(
      400,
      'validation_rejected',
      `يرجى كتابة سؤالك الهندسي (${MIN_QUESTION_CHARS} أحرف على الأقل) للحصول على الاستشارة.`
    );
  }
  if (charCount > MAX_QUESTION_CHARS) {
    return makeFailure(
      400,
      'validation_rejected',
      `الرسالة تتجاوز الحد المسموح (${MAX_QUESTION_CHARS} حرفاً). يرجى اختصار السؤال لحماية الحصة المجانية.`
    );
  }

  // 5. Rate Limits: 10 req/min per IP & 50 req/hour per user
  const now = Date.now();

  const ipCheck = inspectWindow(
    ipQuotaMap,
    ip,
    now,
    MAX_IP_PER_MINUTE,
    MAX_IP_HOURLY_REQUESTS,
    MAX_IP_DAILY_REQUESTS
  );
  if (ipCheck.allowed === false) {
    return makeFailure(429, ipCheck.status, ipCheck.error, {
      retryAfterSeconds: ipCheck.retryAfterSeconds,
      hourCount: ipCheck.hourCount,
      dayCount: ipCheck.dayCount,
    });
  }

  const userCheck = inspectWindow(
    userQuotaMap,
    userKey,
    now,
    null,
    MAX_USER_HOURLY_REQUESTS,
    MAX_USER_DAILY_REQUESTS
  );
  if (userCheck.allowed === false) {
    return makeFailure(429, userCheck.status, userCheck.error, {
      retryAfterSeconds: userCheck.retryAfterSeconds,
      hourCount: userCheck.hourCount,
      dayCount: userCheck.dayCount,
    });
  }

  // Record accepted usage increment atomically
  ipCheck.record.dayCount += 1;
  ipCheck.record.hourCount += 1;
  ipCheck.record.minuteCount += 1;

  if (userKey !== `ip:${ip}`) {
    userCheck.record.dayCount += 1;
    userCheck.record.hourCount += 1;
    userCheck.record.minuteCount += 1;
  }

  return {
    ok: true,
    question: rawQuestion,
    mode,
    userKey,
    ip,
    hourCount: userCheck.record.hourCount,
    dailyCount: userCheck.record.dayCount,
    minuteCount: ipCheck.record.minuteCount,
    charCount,
  };
}

export async function evaluateEnergyConsultantGuardAsync(
  req: any,
  body: Record<string, any>
): Promise<EnergyGuardResult> {
  const syncResult = evaluateEnergyConsultantGuard(req, body);
  if (!syncResult.ok || getRateLimiterBackendMode() !== 'upstash-redis-rest') {
    return syncResult;
  }

  const [ipMinCheck, userHourCheck] = await Promise.all([
    checkDistributedFixedWindow({
      namespace: 'energy-ip-min',
      key: syncResult.ip,
      maxHits: MAX_IP_PER_MINUTE,
      windowMs: 60 * 1000,
      limitMessage:
        'استناداً إلى سجل الاستشارات الحالي، يرجى الانتظار دقيقة واحدة قبل إرسال سؤال جديد أو مراجعة التوصية الهندسية الجاهزة أدناه.',
    }),
    checkDistributedFixedWindow({
      namespace: 'energy-user-hr',
      key: syncResult.userKey,
      maxHits: MAX_USER_HOURLY_REQUESTS,
      windowMs: 60 * 60 * 1000,
      limitMessage:
        'تم الوصول إلى الحد الأقصى المسموح للاستشارات خلال هذه الساعة. يمكنك متابعة التوصية الهندسية المحلية أو التواصل مع فريق الروافد.',
    }),
  ]);

  if (!ipMinCheck.allowed) {
    return {
      ok: false,
      httpStatus: 429,
      status: 'rate_limited',
      error:
        ipMinCheck.reason ||
        'استناداً إلى سجل الاستشارات الحالي، يرجى الانتظار دقيقة واحدة قبل إرسال سؤال جديد أو مراجعة التوصية الهندسية الجاهزة أدناه.',
      retryAfterSeconds: ipMinCheck.retryAfterSeconds ?? 60,
      usageMeta: {
        charCount: syncResult.charCount,
        requestCountInHour: syncResult.hourCount,
        dailyRequestCount: syncResult.dailyCount,
        status: 'rate_limited',
        userKey: syncResult.userKey,
        modelUsed: 'guard',
        mode: syncResult.mode,
      },
    };
  }

  if (!userHourCheck.allowed) {
    return {
      ok: false,
      httpStatus: 429,
      status: 'rate_limited',
      error:
        userHourCheck.reason ||
        'تم الوصول إلى الحد الأقصى المسموح للاستشارات خلال هذه الساعة. يمكنك متابعة التوصية الهندسية المحلية أو التواصل مع فريق الروافد.',
      retryAfterSeconds: userHourCheck.retryAfterSeconds ?? 300,
      usageMeta: {
        charCount: syncResult.charCount,
        requestCountInHour: MAX_USER_HOURLY_REQUESTS,
        dailyRequestCount: syncResult.dailyCount,
        status: 'rate_limited',
        userKey: syncResult.userKey,
        modelUsed: 'guard',
        mode: syncResult.mode,
      },
    };
  }

  return syncResult;
}

