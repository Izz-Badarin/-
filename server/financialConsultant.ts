import process from 'node:process';
import { GoogleGenAI, Type } from '@google/genai';
import {
  extractJsonObject,
  isRealSecret,
  markGeminiModelUnsupportedTemporarily,
  resolveGeminiApiKey,
  resolveGroqApiKey,
  resolveGroqEndpoint,
  resolveGroqModel,
  resolveOpenAiChatEndpoint,
  resolveVerifiedGeminiModelChain,
} from './energyConsultant.js';
import { checkDistributedFixedWindow } from './rateLimiter.js';

export interface FinancialConsultantOutcome {
  ok: boolean;
  statusCode: number;
  payload: Record<string, unknown>;
  retryAfterSeconds?: number;
}

const DAILY_CONSULTANT_LIMIT = 60;
const DAY_WINDOW_MS = 24 * 60 * 60 * 1000;

function isModelNotFoundError(err: any): boolean {
  const msg = String(err?.message || err || '').toLowerCase();
  const status = Number(err?.status ?? err?.statusCode ?? err?.code ?? 0);
  return status === 404 || msg.includes('not_found') || msg.includes('not found');
}

export async function handleFinancialConsultantRequest(opts: {
  body: Record<string, any>;
  actorKey: string;
}): Promise<FinancialConsultantOutcome> {
  const geminiKey = resolveGeminiApiKey();
  const openAiEndpoint = resolveOpenAiChatEndpoint(process.env.AI_CONSULTANT_API_URL);
  const openAiKey = isRealSecret(process.env.AI_CONSULTANT_API_KEY)
    ? process.env.AI_CONSULTANT_API_KEY.trim()
    : '';
  const openAiModel = process.env.AI_CONSULTANT_MODEL?.trim() || '';
  const hasOpenRouter = Boolean(openAiEndpoint && openAiKey && openAiModel);
  const groqKey = resolveGroqApiKey();
  const hasGroq = Boolean(groqKey);

  if (!geminiKey && !hasOpenRouter && !hasGroq) {
    return {
      ok: false,
      statusCode: 503,
      payload: {
        error:
          'خدمة الذكاء الاصطناعي غير مفعّلة حالياً على الخادم. يرجى ضبط مفاتيح الخدمة في إعدادات البيئة لإتمام التحليل المالي.',
      },
    };
  }

  const rate = await checkDistributedFixedWindow({
    namespace: 'financial-consultant',
    key: opts.actorKey || 'staff',
    maxHits: DAILY_CONSULTANT_LIMIT,
    windowMs: DAY_WINDOW_MS,
    cooldownMs: 2500,
    cooldownMessage: 'يرجى الانتظار لحظة قبل إرسال استشارة جديدة.',
    limitMessage: 'تم بلوغ الحد اليومي المجاني للاستشارات الذكية لهذا الحساب.',
  });

  if (!rate.allowed) {
    return {
      ok: false,
      statusCode: 429,
      retryAfterSeconds: rate.retryAfterSeconds,
      payload: {
        error: rate.reason || 'يرجى الانتظار لحظة ثم المحاولة مجدداً.',
      },
    };
  }

  const body = opts.body || {};
  const focusArea = ['all', 'margins_cashflow', 'inventory'].includes(body.focusArea)
    ? String(body.focusArea)
    : 'all';
  const currency = typeof body.currency === 'string' ? body.currency.slice(0, 12) : 'ILS';
  const metrics = body.metrics && typeof body.metrics === 'object' ? body.metrics : {};
  const expenseByCategory =
    body.expenseByCategory && typeof body.expenseByCategory === 'object'
      ? body.expenseByCategory
      : {};
  const lowStockItems = Array.isArray(body.lowStockItems) ? body.lowStockItems.slice(0, 15) : [];
  const highValueStock = Array.isArray(body.highValueStock)
    ? body.highValueStock.slice(0, 12)
    : [];
  const recentJournal = Array.isArray(body.recentJournal) ? body.recentJournal.slice(0, 35) : [];

  const focusLabel =
    focusArea === 'margins_cashflow'
      ? 'رفع هوامش الربح وضبط التدفق النقدي والشيكات'
      : focusArea === 'inventory'
        ? 'تحسين مستويات المخزون وتقليل رأس المال الراكد'
        : 'تحليل مالي ومخزني متكامل (الهوامش + السيولة + المخزون + قيود اليومية)';

  const promptText = [
    'أنت مستشار مالي ومحاسبي خبير لشركة طاقة شمسية وكهروميكانيكية ("الروافد لحلول الطاقة البديلة").',
    `مهمتك: تحليل البيانات المالية الحقيقية التالية باللغة العربية الواضحة والعملية، مع التركيز على: ${focusLabel}.`,
    `العملة الأساسية للتقارير: ${currency} (مبالغ النظام مخزنة بالشيكل ILS).`,
    'المؤشرات المالية الإجمالية:',
    JSON.stringify(metrics),
    'توزيع المصاريف حسب الفئة:',
    JSON.stringify(expenseByCategory),
    'أصناف منخفضة المخزون أو قاربت على النفاد:',
    JSON.stringify(lowStockItems),
    'أعلى الأصناف استهلاكاً لرأس المال بالمخزون (مع نسبة الربح):',
    JSON.stringify(highValueStock),
    'أحدث قيود اليومية:',
    JSON.stringify(recentJournal),
    'قدّم أرقاماً ونسباً واقعية مستندة فقط إلى البيانات أعلاه، وقدم توصيات عملية قابلة للتنفيذ الفوري لتحسين هامش الربح والسيولة وضبط المخزون.',
  ].join('\n');

  const invokeOpenAiCompat = async (endpoint: string, apiKey: string, modelName: string) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 16000);
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': 'https://rawafid-energy.local',
          'X-Title': process.env.APP_COMPANY?.trim() || 'Al Rawafid Energy',
        },
        body: JSON.stringify({
          model: modelName,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'system',
              content:
                'Reply ONLY with valid JSON matching {"executiveSummary": string, "cashFlowHealthScore": number, "cashFlowAssessment": string, "profitMarginInsights": [{"title": string, "detail": string, "estimatedImpact": string}], "inventoryOptimization": [{"itemOrCategory": string, "action": string, "reason": string}], "sevenDayActionPlan": string[]}. Use Arabic for all text values.',
            },
            { role: 'user', content: promptText },
          ],
        }),
      });
      if (!resp.ok) {
        throw new Error(`Upstream HTTP ${resp.status}`);
      }
      const jsonResp = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return {
        ...extractJsonObject(jsonResp.choices?.[0]?.message?.content || '{}'),
        modelUsed: modelName,
      };
    } finally {
      clearTimeout(timer);
    }
  };

  const invokeGeminiFinancialChain = async () => {
    const ai = new GoogleGenAI({
      apiKey: geminiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    const verifiedChain = await resolveVerifiedGeminiModelChain();
    let lastErr: unknown = null;
    for (const modelName of verifiedChain) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: promptText,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                executiveSummary: {
                  type: Type.STRING,
                  description:
                    'ملخص تنفيذي موجز ودقيق عن الوضع المالي والتدفق النقدي الحالي بالعربية (2-3 جمل).',
                },
                cashFlowHealthScore: {
                  type: Type.NUMBER,
                  description: 'درجة من 0 إلى 100 تعكس قوة التدفق النقدي وتوازن السيولة والمخزون.',
                },
                cashFlowAssessment: {
                  type: Type.STRING,
                  description: 'قراءة تحليلية للتدفق النقدي والمصاريف والذمم والشيكات المعلقة بالعربية.',
                },
                profitMarginInsights: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      detail: { type: Type.STRING },
                      estimatedImpact: { type: Type.STRING },
                    },
                    required: ['title', 'detail', 'estimatedImpact'],
                  },
                },
                inventoryOptimization: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      itemOrCategory: { type: Type.STRING },
                      action: { type: Type.STRING },
                      reason: { type: Type.STRING },
                    },
                    required: ['itemOrCategory', 'action', 'reason'],
                  },
                },
                sevenDayActionPlan: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: [
                'executiveSummary',
                'cashFlowHealthScore',
                'cashFlowAssessment',
                'profitMarginInsights',
                'inventoryOptimization',
                'sevenDayActionPlan',
              ],
            },
          },
        });
        const parsed = extractJsonObject(response.text || '{}');
        return {
          ...parsed,
          modelUsed: modelName,
        };
      } catch (err) {
        lastErr = err;
        if (isModelNotFoundError(err)) {
          markGeminiModelUnsupportedTemporarily(modelName);
        }
      }
    }
    throw lastErr || new Error('All configured Gemini models failed.');
  };

  const preferredProvider = (process.env.AI_CONSULTANT_PROVIDER || 'auto').trim().toLowerCase();
  const useOpenRouterFirst =
    hasOpenRouter &&
    (!geminiKey ||
      preferredProvider === 'openrouter' ||
      preferredProvider === 'openai-compatible' ||
      preferredProvider === 'openai-compatible-free');

  const providerOrder: Array<() => Promise<Record<string, unknown>>> = [];
  if (useOpenRouterFirst && openAiEndpoint && openAiKey && openAiModel) {
    providerOrder.push(() => invokeOpenAiCompat(openAiEndpoint, openAiKey, openAiModel));
  }
  if (geminiKey) {
    providerOrder.push(invokeGeminiFinancialChain);
  }
  if (!useOpenRouterFirst && hasOpenRouter && openAiEndpoint && openAiKey && openAiModel) {
    providerOrder.push(() => invokeOpenAiCompat(openAiEndpoint, openAiKey, openAiModel));
  }
  if (hasGroq) {
    providerOrder.push(() => invokeOpenAiCompat(resolveGroqEndpoint(), groqKey, resolveGroqModel()));
  }

  for (const attempt of providerOrder) {
    try {
      const resultPayload = await attempt();
      return {
        ok: true,
        statusCode: 200,
        payload: resultPayload,
      };
    } catch {
      // Try next configured provider in fallback chain
    }
  }

  return {
    ok: false,
    statusCode: 502,
    payload: {
      error: 'تعذر إتمام التحليل المالي عبر مزودي الذكاء الاصطناعي حالياً. يرجى المحاولة بعد قليل.',
    },
  };
}
