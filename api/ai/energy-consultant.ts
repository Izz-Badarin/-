import {
  EnergyConsultantUpstreamError,
  handleEnergyConsultantRequest,
  isAiFallbackEnabled,
  localFallback,
  recordGuardBlockedInMonitor,
  resolveGeminiPrimaryModel,
} from '../../server/energyConsultant.js';
import {
  evaluateEnergyConsultantGuardAsync,
  sanitizeCalculatorContextForAi,
  sanitizeKbArticlesForAi,
} from '../../server/energyConsultantGuard.js';
import {
  createAiLogInFirestore,
  createAiUsageLogInFirestore,
} from '../../server/firestoreRest.js';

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

  let guard: Awaited<ReturnType<typeof evaluateEnergyConsultantGuardAsync>> | null = null;
  try {
    guard = await evaluateEnergyConsultantGuardAsync(req, body);
    if (guard.ok === false) {
      recordGuardBlockedInMonitor();
      void createAiUsageLogInFirestore({
        userLabel: guard.usageMeta.userKey,
        requestCount: guard.usageMeta.requestCountInHour || 1,
        charCount: guard.usageMeta.charCount,
        status: guard.status,
        provider: 'guard',
        mode: guard.usageMeta.mode,
        errorReason: guard.status,
      }).catch(() => {});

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

    const result = await handleEnergyConsultantRequest(normalizedReq, normalizedReq.catalogSnapshot);
    const elapsed = result.responseTimeMs ?? Date.now() - startedAt;

    await Promise.allSettled([
      createAiLogInFirestore({
        provider: result.cacheHit
          ? 'cache'
          : result.providerId === 'gemini-free-tier'
            ? 'gemini'
            : result.providerId === 'groq'
              ? 'groq'
              : 'local',
        status: result.cacheHit
          ? 'cache_hit'
          : result.fallbackUsed || result.providerId === 'local-knowledge-engine'
            ? 'fallback'
            : 'success',
        error: result.fallbackErrorCode || '',
        responseTime: elapsed,
        userId: guard.userKey,
      }),
      createAiUsageLogInFirestore({
        userLabel: guard.userKey,
        requestCount: guard.hourCount,
        charCount: guard.charCount,
        status: result.providerId === 'local-knowledge-engine' ? 'fallback' : 'success',
        provider: result.cacheHit ? 'cache' : result.providerId,
        mode: guard.mode,
        systemType: calculatorContext?.systemType,
        ...(result.fallbackErrorCode ? { errorReason: result.fallbackErrorCode } : {}),
      }),
    ]);

    res.status(200).json({
      ...result,
      responseTimeMs: elapsed,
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

    const elapsed = Date.now() - startedAt;
    const errorCategory =
      err instanceof EnergyConsultantUpstreamError ? err.errorCategory : 'SERVER_FALLBACK';

    if (guard?.ok) {
      await Promise.allSettled([
        createAiLogInFirestore({
          provider: 'local',
          status: 'fallback',
          error: errorCategory,
          responseTime: elapsed,
          userId: guard.userKey,
        }),
        createAiUsageLogInFirestore({
          userLabel: guard.userKey,
          requestCount: guard.hourCount,
          charCount: guard.charCount,
          status: 'fallback',
          provider: 'local-knowledge-engine',
          mode: guard.mode,
          systemType: calculatorContext?.systemType,
          errorReason: errorCategory,
        }),
      ]);
    }

    const fallback = localFallback(
      {
        question: guard?.ok ? guard.question : String(body?.question || ''),
        language: body?.language === 'en' ? 'en' : 'ar',
        calculatorContext,
        kbArticles,
        mode: (body?.mode === 'explain' ? 'explain' : 'chat') as 'explain' | 'chat',
      },
      undefined,
      errorCategory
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
        responseTimeMs: elapsed,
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
      responseTimeMs: elapsed,
      usageMeta: {
        ...fallbackMeta,
        status: 'error',
      },
    });
  }
}
