import { Buffer } from 'node:buffer';
import process from 'node:process';
import { GoogleGenAI, Type } from '@google/genai';
import { hasRoleAtLeast, verifyFirebaseRequestActor } from '../../server/firebaseAuthGuard.js';
import {
  markGeminiModelUnsupportedTemporarily,
  resolveGeminiApiKey,
  resolveVerifiedGeminiModelChain,
} from '../../server/energyConsultant.js';
import { checkDistributedFixedWindow } from '../../server/rateLimiter.js';

const DAILY_IMAGE_LIMIT = 30;
const DAY_WINDOW_MS = 24 * 60 * 60 * 1000;

function isModelNotFoundError(err: any): boolean {
  const msg = String(err?.message || err || '').toLowerCase();
  const status = Number(err?.status ?? err?.statusCode ?? err?.code ?? 0);
  return status === 404 || msg.includes('not_found') || msg.includes('not found');
}

const CATEGORY_PHOTO_HINTS: Record<string, { subject: string; arSpecs: string }> = {
  panels: {
    subject: 'monocrystalline bifacial photovoltaic solar panel with silver aluminum frame and dark blue silicon cells',
    arSpecs: 'كفاءة عالية، خلايا سيليكون أحادية البلورة، زجاج مقسى مقاوم للعوامل الجوية',
  },
  inverters: {
    subject: 'modern industrial hybrid solar inverter box with LCD display screen, cooling fins, and DC/AC terminal ports',
    arSpecs: 'عاكس هجين متعدد الأوضاع مزود بشاشة LCD وحماية مدمجة من زيادة الحمل',
  },
  batteries: {
    subject: 'LiFePO4 lithium energy storage rack battery cabinet with LED indicators and heavy copper busbar terminals',
    arSpecs: 'بطارية فوسفات حديد الليثيوم LiFePO4 بعمر افتراضي طويل ونظام إدارة BMS',
  },
  wind: {
    subject: 'horizontal-axis three-blade renewable energy wind turbine generator sleek metallic industrial unit',
    arSpecs: 'توربين رياح منخفض الضجيج عالي الكفاءة للعمل مع المنظومات الهجينة',
  },
  breakers: {
    subject: 'industrial DIN-rail DC solar miniature circuit breaker and surge protection device SPD electrical switchgear',
    arSpecs: 'قاطع حماية DC/AC مصمم لأنظمة الطاقة الشمسية وفق معايير السلامة الكهربائية',
  },
  cables: {
    subject: 'coiled red and black tinned copper PV solar power cable 6mm UV-resistant insulated wire',
    arSpecs: 'كابل نحاس مطلي بالقصدير معزول بطبقة مزدوجة مقاومة للأشعة فوق البنفسية UV',
  },
  mounting: {
    subject: 'anodized extruded aluminum solar panel mounting rail L-foot roof bracket and mid-clamp hardware',
    arSpecs: 'هيكل تثبيت ألومنيوم مؤكسد مقاوم للتآكل والرياح القوية مع براغي ستانلس ستيل',
  },
  accessories: {
    subject: 'waterproof IP68 MC4 solar connectors and photovoltaic electrical installation accessories kit',
    arSpecs: 'ملحقات توصيل وتثبيت احترافية مقاومة للماء والغبار بمعيار IP68',
  },
};

function sanitizeSegment(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s.,+\-/()]/gu, '')
    .trim()
    .slice(0, 120);
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  const actor = await verifyFirebaseRequestActor(req);
  if (!actor.authenticated) {
    res.status(401).json({ error: actor.error || 'المصادقة مطلوبة لتوليد صور المنتجات.' });
    return;
  }
  if (!hasRoleAtLeast(actor.role, 'editor')) {
    res.status(403).json({ error: 'لا تملك صلاحية توليد صور المنتجات بالذكاء الاصطناعي.' });
    return;
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const rawName = typeof body.name === 'string' ? body.name : typeof body.productName === 'string' ? body.productName : '';
    const name = sanitizeSegment(rawName);
    const categoryKey =
      typeof body.category === 'string' ? body.category.trim().toLowerCase() : 'accessories';
    const brand = sanitizeSegment(body.brand);
    const model = sanitizeSegment(body.model);
    const specs = sanitizeSegment(body.specs);

    if (!name) {
      res.status(400).json({ error: 'يرجى كتابة اسم الصنف أولاً لتوليد صورة مناسبة.' });
      return;
    }

    const rateCheck = await checkDistributedFixedWindow({
      namespace: 'product-image-gen',
      key: actor.email || 'staff',
      maxHits: DAILY_IMAGE_LIMIT,
      windowMs: DAY_WINDOW_MS,
      cooldownMs: 2500,
      cooldownMessage: 'يرجى الانتظار بضع ثوانٍ بين كل طلب توليد صورة وآخر.',
      limitMessage: `تم الوصول للحد اليومي المجاني (${DAILY_IMAGE_LIMIT} صورة يومياً).`,
    });
    if (!rateCheck.allowed) {
      if (rateCheck.retryAfterSeconds) {
        res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds));
      }
      res.status(429).json({
        error: rateCheck.reason || 'تم تجاوز الحد المسموح مؤقتاً، حاول بعد قليل.',
        remaining: rateCheck.remaining,
      });
      return;
    }

    const catHint = CATEGORY_PHOTO_HINTS[categoryKey] || CATEGORY_PHOTO_HINTS.accessories;
    let studioPrompt = [
      'clean commercial studio product photography of',
      catHint.subject,
      brand ? `brand ${brand}` : '',
      model ? `model ${model}` : '',
      `(${name})`,
      specs ? `with ${specs}` : '',
      'isolated centered on dark slate industrial studio background, sharp focus, realistic metallic and glass textures, soft rim lighting, 4k industrial catalog photo, no watermark, no text overlay',
    ]
      .filter(Boolean)
      .join(', ');

    let suggestedSpecs = specs || catHint.arSpecs;
    let usedGemini = false;
    const geminiApiKey = resolveGeminiApiKey();

    if (geminiApiKey) {
      const ai = new GoogleGenAI({
        apiKey: geminiApiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
      const promptBody = [
        'Create a concise English commercial studio photography prompt (max 35 words) and a concise 1-line Arabic technical summary for a solar/electrical warehouse product:',
        `Name: ${name}`,
        `Category: ${categoryKey}`,
        brand ? `Brand: ${brand}` : '',
        model ? `Model: ${model}` : '',
        specs ? `Specs: ${specs}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      for (const modelName of await resolveVerifiedGeminiModelChain()) {
        try {
          const geminiResp = await ai.models.generateContent({
            model: modelName,
            contents: promptBody,
            config: {
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  englishPhotoPrompt: { type: Type.STRING },
                  suggestedSpecsAr: { type: Type.STRING },
                },
                required: ['englishPhotoPrompt', 'suggestedSpecsAr'],
              },
            },
          });
          const parsed = JSON.parse(geminiResp.text || '{}') as {
            englishPhotoPrompt?: string;
            suggestedSpecsAr?: string;
          };
          if (parsed.englishPhotoPrompt && parsed.englishPhotoPrompt.trim().length > 10) {
            studioPrompt = `${parsed.englishPhotoPrompt.trim()}, clean studio product photo on dark background, no text, no watermark`;
          }
          if (parsed.suggestedSpecsAr && parsed.suggestedSpecsAr.trim()) {
            suggestedSpecs = parsed.suggestedSpecsAr.trim();
          }
          usedGemini = true;
          break;
        } catch (geminiErr) {
          if (isModelNotFoundError(geminiErr)) {
            markGeminiModelUnsupportedTemporarily(modelName);
          }
          // Try next verified Gemini model or fall back to deterministic prompt
        }
      }
    }

    const encoded = encodeURIComponent(studioPrompt);
    const seed = Math.floor(Math.random() * 999999);
    const imgUrl = `https://image.pollinations.ai/prompt/${encoded}?width=512&height=384&model=flux&nologo=true&seed=${seed}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    const resp = await fetch(imgUrl, {
      signal: controller.signal,
      headers: { Accept: 'image/*', 'User-Agent': 'Rawafid-ERP/1.0' },
    });
    clearTimeout(timer);

    const contentType = resp.headers.get('content-type') || 'image/jpeg';
    if (!resp.ok || !contentType.startsWith('image/')) {
      res.status(resp.status || 502).json({
        error: 'تعذر توليد صورة المنتج من مزود الصور حالياً. يمكنك رفع صورة أو استخدام البحث التلقائي.',
      });
      return;
    }

    const buf = Buffer.from(await resp.arrayBuffer());
    const mime = contentType.split(';')[0].trim();
    const dataUrl = `data:${mime};base64,${buf.toString('base64')}`;

    res.status(200).json({
      imageUrl: dataUrl,
      suggestedSpecs,
      provider: usedGemini ? 'gemini+pollinations-flux' : 'pollinations-flux',
      remainingDaily: rateCheck.remaining,
    });
  } catch {
    res.status(500).json({ error: 'حدث خطأ أثناء توليد صورة المنتج بالذكاء الاصطناعي.' });
  }
}
