import {
  EnergyConsultantUpstreamError,
  handleEnergyConsultantRequest,
  isAiFallbackEnabled,
  localFallback,
  recordGuardBlockedInMonitor,
  resolveGeminiPrimaryModel,
} from '../../server/energyConsultant.js';
import {
  evaluateEnergyConsultantGuard,
  sanitizeCalculatorContextForAi,
  sanitizeKbArticlesForAi,
} from '../../server/energyConsultantGuard.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const startedAt = Date.now();
  let body: Record<string, any> = {};
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  } catch {
    res.status(400).json({ error: 'تنسيق الطلب غير صالح.' });
    return;
  }

  const calculatorContext = sanitizeCalculatorContextForAi(
    body.calculatorContext && typeof body.calculatorContext === 'object'
      ? body.calculatorContext
      : null
  );
  const kbArticles = sanitizeKbArticlesForAi(body.kbArticles);

  let guard: ReturnType<typeof evaluateEnergyConsultantGuard> | null = null;
  try {
    guard = evaluateEnergyConsultantGuard(req, body);
    if (guard.ok === false) {
      recordGuardBlockedInMonitor();
      if (guard.retryAfterSeconds) {
        res.setHeader('Retry-After', String(guard.retryAfterSeconds));
      }
      const fallbackResponse =
        guard.status === 'rate_limited'
          ? localFallback(
              {
                question: String(body.question || ''),
                language: body.language === 'en' ? 'en' : 'ar',
                calculatorContext,
                kbArticles,
                mode: guard.usageMeta.mode,
              },
              undefined,
              'rate_limited'
            )
          : null;
      res.status(guard.httpStatus).json({
        ok: false,
        error: guard.error,
        status: guard.status,
        retryAfterSeconds: guard.retryAfterSeconds,
        fallbackResponse,
        responseTimeMs: Date.now() - startedAt,
        usageMeta: guard.usageMeta,
      });
      return;
    }

    const normalizedReq = {
      question: guard.question,
      language: (body.language === 'ar' || body.language === 'en' ? body.language : 'auto') as
        | 'auto'
        | 'ar'
        | 'en',
      systemPreference: (['hybrid', 'ongrid', 'offgrid', 'auto'].includes(body.systemPreference)
        ? body.systemPreference
        : 'auto') as 'hybrid' | 'ongrid' | 'offgrid' | 'auto',
      catalogSnapshot:
        body.catalogSnapshot && typeof body.catalogSnapshot === 'object' ? body.catalogSnapshot : null,
      electricityBillKwh:
        typeof body.electricityBillKwh === 'number' && Number.isFinite(body.electricityBillKwh)
          ? Math.max(0, Math.min(1500000, body.electricityBillKwh))
          : undefined,
      calculatorContext,
      kbArticles,
      clientSessionId: guard.userKey,
      mode: guard.mode,
    };

    const result = await handleEnergyConsultantRequest(normalizedReq, null);
    res.status(200).json({
      ...result,
      responseTimeMs: result.responseTimeMs ?? Date.now() - startedAt,
      usageMeta: {
        charCount: guard.charCount,
        requestCountInHour: guard.hourCount,
        dailyRequestCount: guard.dailyCount,
        status: result.providerId === 'local-knowledge-engine' ? 'fallback' : 'success',
        userKey: guard.userKey,
        modelUsed:
          result.modelUsed ||
          (result.providerId === 'gemini-free-tier' ? resolveGeminiPrimaryModel() : result.providerId),
        mode: guard.mode,
        cacheHit: Boolean(result.cacheHit),
      },
    });
  } catch (err: any) {
    console.error('[Vercel /api/ai/energy-consultant] Fallback triggered:', err?.message || err);

    const fallback = localFallback(
      {
        question: guard?.ok ? guard.question : String(body?.question || ''),
        language: body?.language === 'en' ? 'en' : 'ar',
        calculatorContext,
        kbArticles,
        mode: (body?.mode === 'explain' ? 'explain' : 'chat') as 'explain' | 'chat',
      },
      undefined,
      err instanceof EnergyConsultantUpstreamError ? err.errorCategory : 'SERVER_FALLBACK'
    );

    const fallbackMeta = {
      charCount: guard?.ok ? guard.charCount : String(body?.question || '').length,
      requestCountInHour: guard?.ok ? guard.hourCount : 0,
      dailyRequestCount: guard?.ok ? guard.dailyCount : 0,
      userKey: guard?.ok ? guard.userKey : 'unknown',
      modelUsed: 'internal-solar-kb',
      mode: (body?.mode === 'explain' ? 'explain' : 'chat') as 'explain' | 'chat',
    };

    if (isAiFallbackEnabled()) {
      res.status(200).json({
        ...fallback,
        responseTimeMs: Date.now() - startedAt,
        usageMeta: {
          ...fallbackMeta,
          status: 'fallback',
          cacheHit: false,
        },
      });
      return;
    }

    const statusCode = err instanceof EnergyConsultantUpstreamError ? err.statusCode : 502;
    res.status(statusCode).json({
      ok: false,
      error: 'تعذر إتمام الاستشارة الذكية حالياً، تم تجهيز التوصية الهندسية المحلية.',
      status: 'error',
      fallbackResponse: fallback,
      responseTimeMs: Date.now() - startedAt,
      usageMeta: {
        ...fallbackMeta,
        status: 'error',
      },
    });
  }
}
