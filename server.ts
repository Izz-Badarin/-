import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import nodemailer from 'nodemailer';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import {
  EnergyConsultantUpstreamError,
  extractJsonObject,
  getEnergyConsultantMonitorSnapshot,
  handleEnergyConsultantRequest,
  isAiFallbackEnabled,
  isRealSecret,
  localFallback,
  recordGuardBlockedInMonitor,
  resolveGeminiApiKey,
  resolveGeminiModelChain,
  resolveGeminiPrimaryModel,
  resolveGroqApiKey,
  resolveGroqEndpoint,
  resolveGroqModel,
  resolveOpenAiChatEndpoint,
} from './server/energyConsultant.js';
import {
  evaluateEnergyConsultantGuard,
  sanitizeCalculatorContextForAi,
  sanitizeKbArticlesForAi,
} from './server/energyConsultantGuard.js';
import { buildRagConsultation } from './src/utils/solarKnowledgeEngine.js';
import { hasRoleAtLeast, verifyFirebaseRequestActor } from './server/firebaseAuthGuard.js';
import * as XLSX from 'xlsx';
import { initialSuppliers, MATAHT_ALSHAMS_PRODUCTS } from './src/mockData.js';
import {
  calculateProfitPercentageFromPrices,
  calculateSellingPriceFromPurchase,
  getDefaultProfitPercentageForCategory,
} from './src/utils/pricingPolicy.js';
import {
  buildProductsTemplateWorkbook,
  parseAndValidateExcelBuffer,
} from './src/utils/excelProductImport.js';
import {
  buildInventoryAuditLog,
  buildPriceAuditLog,
  buildProductLifecycleAuditLog,
  buildSecurityOrUserAuditLog,
  buildSupplierAuditLog,
} from './src/services/auditService.js';
import type {
  AuditLogRecord,
  ExcelImportPreviewRow,
  Product,
  Supplier,
  UserRole,
} from './src/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Lightweight per-IP daily quota safeguard for free image generation
const DAILY_IMAGE_LIMIT = 30;
const imageRateMap = new Map<string, { day: string; count: number; lastAt: number }>();

const DAILY_CONSULTANT_LIMIT = 60;
const consultantRateMap = new Map<string, { day: string; count: number; lastAt: number }>();

const DEFAULT_INQUIRY_RECIPIENTS: string[] = [
  'hraibat.malek@gmail.com',
  'eng.izzbadarin@gmail.com',
  'emoalb96@gmail.com',
];

const PUBLIC_OFFICE_DEPT_LABELS = [
  'قسم المشاريع والخدمة الهندسية',
  'قسم الهندسة والمبيعات',
];

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || 'local';
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isValidEmailAddress(val: unknown): val is string {
  return typeof val === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
}

function checkImageRateLimit(ip: string): { allowed: boolean; remaining: number; reason?: string } {
  const today = new Date().toISOString().split('T')[0];
  const now = Date.now();
  const prev = imageRateMap.get(ip);

  if (!prev || prev.day !== today) {
    imageRateMap.set(ip, { day: today, count: 1, lastAt: now });
    return { allowed: true, remaining: DAILY_IMAGE_LIMIT - 1 };
  }

  if (now - prev.lastAt < 2500) {
    return {
      allowed: false,
      remaining: Math.max(0, DAILY_IMAGE_LIMIT - prev.count),
      reason: 'يرجى الانتظار بضع ثوانٍ بين كل طلب توليد صورة وآخر.',
    };
  }

  if (prev.count >= DAILY_IMAGE_LIMIT) {
    return {
      allowed: false,
      remaining: 0,
      reason: `تم الوصول للحد اليومي المجاني (${DAILY_IMAGE_LIMIT} صورة يومياً). سيتم تجديد الحصة غداً أو يمكنك رفع صورة من جهازك.`,
    };
  }

  prev.count += 1;
  prev.lastAt = now;
  return { allowed: true, remaining: DAILY_IMAGE_LIMIT - prev.count };
}

function checkConsultantRateLimit(ip: string): { allowed: boolean; reason?: string } {
  const today = new Date().toISOString().split('T')[0];
  const now = Date.now();
  const prev = consultantRateMap.get(ip);

  if (!prev || prev.day !== today) {
    consultantRateMap.set(ip, { day: today, count: 1, lastAt: now });
    return { allowed: true };
  }

  if (now - prev.lastAt < 200) {
    return {
      allowed: false,
      reason: 'يرجى الانتظار لحظة قبل إرسال استشارة جديدة.',
    };
  }

  if (prev.count >= DAILY_CONSULTANT_LIMIT) {
    return {
      allowed: false,
      reason: 'تم بلوغ الحد اليومي المجاني للاستشارات الذكية لهذا العنوان. يمكنك التواصل عبر واتساب مباشرة.',
    };
  }

  prev.count += 1;
  prev.lastAt = now;
  return { allowed: true };
}

function getGeminiClient(): GoogleGenAI {
  return new GoogleGenAI({
    apiKey: resolveGeminiApiKey() || process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function sanitizeHealthMonitor(snapshot: ReturnType<typeof getEnergyConsultantMonitorSnapshot>) {
  return {
    startedAtIso: snapshot.startedAtIso,
    totalRequests: snapshot.totalRequests,
    geminiSuccessCount: snapshot.geminiSuccessCount,
    groqSuccessCount: snapshot.groqSuccessCount,
    cacheHitCount: snapshot.cacheHitCount,
    fallbackCount: snapshot.fallbackCount,
    guardBlockedCount: snapshot.guardBlockedCount,
    cacheEntries: snapshot.cacheEntries,
    fallbackEnabled: snapshot.fallbackEnabled,
    cacheEnabled: snapshot.cacheEnabled,
    keyLoaded: snapshot.keyLoaded,
    groqKeyLoaded: snapshot.groqKeyLoaded,
    configuredProvider: snapshot.configuredProvider,
    plannedModels: snapshot.plannedModels,
    errorsByCategory: snapshot.errorsByCategory,
    lastError: snapshot.lastError
      ? {
          timestampIso: snapshot.lastError.timestampIso,
          category: snapshot.lastError.category,
          httpStatus: snapshot.lastError.httpStatus,
          model: snapshot.lastError.model,
        }
      : null,
  };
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

function sanitizePromptSegment(input: string): string {
  return input
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[^\p{L}\p{N}\s.,+\-/()]/gu, '')
    .trim()
    .slice(0, 120);
}

function sanitizeImageUrlServer(raw: unknown, maxChars: number): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();
  if (
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/src/assets/') ||
    lower.startsWith('https://') ||
    lower.startsWith('http://') ||
    lower.startsWith('data:image/jpeg;') ||
    lower.startsWith('data:image/jpg;') ||
    lower.startsWith('data:image/png;') ||
    lower.startsWith('data:image/webp;') ||
    lower.startsWith('data:image/gif;') ||
    lower.startsWith('data:image/svg+xml;')
  ) {
    return trimmed.slice(0, maxChars);
  }
  return undefined;
}

const CATEGORY_SEARCH_KEYWORDS: Record<string, string[]> = {
  panels: ['photovoltaic solar panel', 'monocrystalline solar panel'],
  inverters: ['solar power inverter', 'hybrid solar inverter'],
  batteries: ['lithium battery energy storage', 'LiFePO4 battery pack'],
  wind: ['wind turbine generator', 'wind power turbine'],
  breakers: ['circuit breaker DIN rail', 'surge protection electrical'],
  cables: ['solar power cable wire', 'electrical copper cable'],
  mounting: ['solar panel mounting bracket', 'aluminum solar rail'],
  accessories: ['MC4 solar connector', 'solar electrical tool'],
};

interface ImageSearchCandidate {
  url: string;
  thumbnailUrl: string;
  title: string;
  source: 'curated' | 'openverse' | 'wikimedia';
}

const ARABIC_SOLAR_TERM_MAP: Array<[string, string]> = [
  ['ثنائي الوجه', 'bifacial'],
  ['لوح شمسي', 'solar panel photovoltaic'],
  ['ألواح شمسية', 'solar panel photovoltaic'],
  ['ألواح', 'solar panel'],
  ['لوح', 'solar panel'],
  ['انفرتر', 'solar inverter'],
  ['عاكس هجين', 'hybrid solar inverter'],
  ['عاكس مضخات', 'solar pump inverter VFD'],
  ['عاكس', 'solar inverter'],
  ['بطارية ليثيوم', 'LiFePO4 lithium battery'],
  ['بطارية جهد عالي', 'high voltage lithium battery rack'],
  ['بطارية جل', '12V VRLA deep cycle battery'],
  ['بطارية', 'solar battery storage'],
  ['توربين رياح عمودي', 'vertical axis wind turbine'],
  ['توربين رياح', 'wind turbine generator'],
  ['توربين', 'wind turbine'],
  ['منظم شحن', 'MPPT solar charge controller'],
  ['مانع صواعق', 'surge protector SPD DIN rail'],
  ['صندوق تجميع', 'solar combiner box'],
  ['مفتاح تحويل', 'automatic transfer switch ATS'],
  ['قاطع تفاضلي', 'RCCB circuit breaker'],
  ['قاطع', 'MCB circuit breaker'],
  ['لوحة توزيع', 'electrical distribution box IP65'],
  ['لوحة', 'electrical enclosure'],
  ['كيبل بطاريات', 'battery copper power cable'],
  ['كيبل شمسي', 'solar PV cable'],
  ['كابل', 'electrical copper cable'],
  ['كيبل', 'electrical cable'],
  ['مواسير', 'electrical cable conduit'],
  ['تأريض', 'electrical earthing grounding'],
  ['موصلات', 'MC4 solar connector'],
  ['اسكوار', 'aluminum mounting bracket'],
  ['مرابط', 'solar mounting clamp'],
  ['سكة ألمنيوم', 'aluminum solar mounting rail'],
  ['سكة', 'aluminum solar rail'],
  ['قواعد تثبيت', 'solar roof mounting bracket'],
  ['قواعد خرسانية', 'concrete solar ballast'],
  ['هياكل معدنية', 'galvanized steel solar mounting'],
  ['مضخة', 'solar water pump'],
  ['مراقبة', 'smart energy meter'],
  ['حقيبة عدة', 'electrician crimping tool kit'],
];

function translateArabicSolarQuery(rawText: string): string {
  const clean = rawText.trim();
  if (!clean) return '';
  const englishTokens = clean
    .replace(/[\u0600-\u06FF]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const translated: string[] = [];
  for (const [ar, en] of ARABIC_SOLAR_TERM_MAP) {
    if (clean.includes(ar)) {
      translated.push(en);
    }
  }
  return [englishTokens, ...translated.slice(0, 2)].filter(Boolean).join(' ').trim();
}

const CURATED_SOLAR_PRODUCT_PHOTOS: Array<{
  keywords: string[];
  categories?: string[];
  candidate: ImageSearchCandidate;
}> = [
  {
    keywords: ['jinko', 'tiger neo', '620w', '720w', '585w', 'جينكو'],
    categories: ['panels'],
    candidate: {
      url: 'https://jinkosolarcdn.shwebspace.com/themes/basicen/skin/images/tige2.png',
      thumbnailUrl: 'https://jinkosolarcdn.shwebspace.com/themes/basicen/skin/images/tige2.png',
      title: 'Jinko Solar Tiger Neo N-Type Bifacial Panel',
      source: 'curated',
    },
  },
  {
    keywords: ['bos-g', 'bosg', 'hv', 'برجية', 'جهد عالي'],
    categories: ['batteries'],
    candidate: {
      url: 'https://deye.com/wp-content/uploads/2023/02/%E6%AD%A3%E9%9D%A2-768x768.jpg',
      thumbnailUrl: 'https://deye.com/wp-content/uploads/2023/02/%E6%AD%A3%E9%9D%A2-768x768.jpg',
      title: 'Deye BOS-G High Voltage Lithium Battery Rack',
      source: 'curated',
    },
  },
  {
    keywords: ['deye', 'sg04', 'sg01', 'sg03', '12k', '8k', '5k', 'هجين', 'ديا'],
    categories: ['inverters'],
    candidate: {
      url: 'https://deye.com/wp-content/uploads/2024/06/sun-5-12k-sg04lp3-eu-1-scaled.png',
      thumbnailUrl: 'https://deye.com/wp-content/uploads/2024/06/sun-5-12k-sg04lp3-eu-1-scaled.png',
      title: 'Deye Hybrid Solar Inverter',
      source: 'curated',
    },
  },
  {
    keywords: ['longi', 'hi-mo', 'لوح شمسي', 'solar panel', 'mono', '200w'],
    categories: ['panels'],
    candidate: {
      url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e1/Solar_panels_on_a_roof.jpg/960px-Solar_panels_on_a_roof.jpg',
      thumbnailUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e1/Solar_panels_on_a_roof.jpg/960px-Solar_panels_on_a_roof.jpg',
      title: 'Monocrystalline Photovoltaic Solar Panel',
      source: 'curated',
    },
  },
  {
    keywords: ['gel', '200ah', 'vrla', 'جل'],
    categories: ['batteries'],
    candidate: {
      url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2c/12V_VRLA_Battery.jpg/960px-12V_VRLA_Battery.jpg',
      thumbnailUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/2c/12V_VRLA_Battery.jpg/960px-12V_VRLA_Battery.jpg',
      title: 'Deep Cycle VRLA GEL 12V 200Ah Battery',
      source: 'curated',
    },
  },
  {
    keywords: ['lifepo4', 'se-f16', 'rw-m6', 'dyness', 'pylontech', 'بطارية', 'ليثيوم'],
    categories: ['batteries'],
    candidate: {
      url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6f/Tesla_Powerwall_in_Kenya.jpg/960px-Tesla_Powerwall_in_Kenya.jpg',
      thumbnailUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/6f/Tesla_Powerwall_in_Kenya.jpg/960px-Tesla_Powerwall_in_Kenya.jpg',
      title: 'LiFePO4 Solar Energy Storage Battery',
      source: 'curated',
    },
  },
  {
    keywords: ['vawt', 'عمودي', 'توربين رياح', 'wind'],
    categories: ['wind'],
    candidate: {
      url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/24/Vertical_Axis_Wind_Turbines.jpg/960px-Vertical_Axis_Wind_Turbines.jpg',
      thumbnailUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/2/24/Vertical_Axis_Wind_Turbines.jpg/960px-Vertical_Axis_Wind_Turbines.jpg',
      title: 'Vertical Axis Wind Turbine Generator',
      source: 'curated',
    },
  },
  {
    keywords: ['spd', 'صواعق', 'surge'],
    categories: ['breakers'],
    candidate: {
      url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/SwitchboardSurgeProtector-40kA-DinRail.jpg/960px-SwitchboardSurgeProtector-40kA-DinRail.jpg',
      thumbnailUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/SwitchboardSurgeProtector-40kA-DinRail.jpg/960px-SwitchboardSurgeProtector-40kA-DinRail.jpg',
      title: 'Surge Protection Device SPD DIN Rail',
      source: 'curated',
    },
  },
  {
    keywords: ['ats', 'تحويل'],
    categories: ['breakers'],
    candidate: {
      url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e2/Intelligent_Transfer_Switch.jpg/960px-Intelligent_Transfer_Switch.jpg',
      thumbnailUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e2/Intelligent_Transfer_Switch.jpg/960px-Intelligent_Transfer_Switch.jpg',
      title: 'Automatic Transfer Switch ATS Panel',
      source: 'curated',
    },
  },
  {
    keywords: ['combiner', 'تجميع'],
    categories: ['breakers'],
    candidate: {
      url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/36/Solar_combiner_box.jpg/960px-Solar_combiner_box.jpg',
      thumbnailUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/36/Solar_combiner_box.jpg/960px-Solar_combiner_box.jpg',
      title: 'PV DC Solar Combiner Box',
      source: 'curated',
    },
  },
  {
    keywords: ['قاطع', 'mcb', 'rccb', 'breaker', 'فيوز'],
    categories: ['breakers'],
    candidate: {
      url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c9/MCB_Circuit_breakers_for_DIN_rail.jpg/960px-MCB_Circuit_breakers_for_DIN_rail.jpg',
      thumbnailUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c9/MCB_Circuit_breakers_for_DIN_rail.jpg/960px-MCB_Circuit_breakers_for_DIN_rail.jpg',
      title: 'DIN Rail MCB Circuit Breaker',
      source: 'curated',
    },
  },
  {
    keywords: ['اسكوار', 'سكة', 'مرابط', 'قواعد', 'هيكل', 'rail', 'clamp', 'bracket', 'mount'],
    categories: ['mounting', 'accessories'],
    candidate: {
      url: 'https://api.openverse.org/v1/images/8f2b7acd-39a6-4921-a55b-58cc32c91667/thumb/',
      thumbnailUrl: 'https://api.openverse.org/v1/images/8f2b7acd-39a6-4921-a55b-58cc32c91667/thumb/',
      title: 'Aluminum Solar Mounting Rail & Bracket Hardware',
      source: 'curated',
    },
  },
  {
    keywords: ['كابل', 'كيبل', 'cable', 'wire', 'نحاس'],
    categories: ['cables'],
    candidate: {
      url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/84/%27Twin_and_Earth%27_electrical_cable._BS_6004%2C_6mm%C2%B2.jpg/960px-%27Twin_and_Earth%27_electrical_cable._BS_6004%2C_6mm%C2%B2.jpg',
      thumbnailUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/8/84/%27Twin_and_Earth%27_electrical_cable._BS_6004%2C_6mm%C2%B2.jpg/960px-%27Twin_and_Earth%27_electrical_cable._BS_6004%2C_6mm%C2%B2.jpg',
      title: 'Insulated Copper Electrical Solar Cable',
      source: 'curated',
    },
  },
  {
    keywords: ['mc4', 'موصلات', 'connector'],
    categories: ['cables', 'accessories'],
    candidate: {
      url: 'https://api.openverse.org/v1/images/2ddfe387-a419-4c36-b1a5-c84caa8526e4/thumb/',
      thumbnailUrl: 'https://api.openverse.org/v1/images/2ddfe387-a419-4c36-b1a5-c84caa8526e4/thumb/',
      title: 'Waterproof IP68 MC4 Solar Connectors',
      source: 'curated',
    },
  },
  {
    keywords: ['logger', 'wifi', 'ct', 'مراقبة', 'عداد'],
    categories: ['accessories'],
    candidate: {
      url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1d/Logarex_smart_household_electricity_meter_build_year_2023.jpg/960px-Logarex_smart_household_electricity_meter_build_year_2023.jpg',
      thumbnailUrl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/1d/Logarex_smart_household_electricity_meter_build_year_2023.jpg/960px-Logarex_smart_household_electricity_meter_build_year_2023.jpg',
      title: 'Smart Energy Monitor & Metering',
      source: 'curated',
    },
  },
];

async function searchOpenverseImages(queryText: string): Promise<ImageSearchCandidate[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    const endpoint = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(queryText)}&page_size=8&mature=false`;
    const resp = await fetch(endpoint, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Rawafid-ERP/1.0 (https://rawafid-energy.local)',
      },
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      results?: Array<{
        url?: string;
        thumbnail?: string;
        title?: string;
        width?: number;
        height?: number;
      }>;
    };
    const items = Array.isArray(data.results) ? data.results : [];
    const out: ImageSearchCandidate[] = [];
    for (const item of items) {
      const mainUrl = typeof item.url === 'string' && item.url.startsWith('https://') ? item.url : '';
      const thumbUrl =
        typeof item.thumbnail === 'string' && item.thumbnail.startsWith('https://')
          ? item.thumbnail
          : mainUrl;
      if (!mainUrl) continue;
      if (/\.(svg|pdf|tif|tiff)$/i.test(mainUrl)) continue;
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
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Rawafid-ERP/1.0 (https://rawafid-energy.local)',
      },
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            imageinfo?: Array<{
              url?: string;
              thumburl?: string;
              mime?: string;
              width?: number;
              height?: number;
            }>;
          }
        >;
      };
    };
    const pages = data.query?.pages ? Object.values(data.query.pages) : [];
    const out: ImageSearchCandidate[] = [];
    for (const p of pages) {
      const info = p.imageinfo?.[0];
      if (!info) continue;
      const mime = String(info.mime || '').toLowerCase();
      if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(mime)) continue;
      const chosenUrl = info.thumburl || info.url || '';
      if (!chosenUrl.startsWith('https://')) continue;
      out.push({
        url: chosenUrl.slice(0, 500),
        thumbnailUrl: (info.thumburl || chosenUrl).slice(0, 500),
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

async function fetchPollinationsImage(promptText: string): Promise<{ dataUrl: string; provider: string }> {
  const encoded = encodeURIComponent(promptText);
  const seed = Math.floor(1000 + Math.random() * 900000);
  const urls = [
    `https://image.pollinations.ai/prompt/${encoded}?width=512&height=384&model=flux&nologo=true&seed=${seed}`,
    `https://image.pollinations.ai/prompt/${encoded}?width=512&height=384&nologo=true&seed=${seed}`,
  ];

  let lastStatus = 0;
  let lastReason = '';

  for (const url of urls) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25000);
    try {
      const resp = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          Accept: 'image/*',
          'User-Agent': 'Rawafid-ERP/1.0',
        },
      });
      clearTimeout(timer);

      if (resp.status === 429) {
        lastStatus = 429;
        lastReason = 'خدمة توليد الصور المجانية مزدحمة مؤقتاً (حد الطلبات). يرجى المحاولة بعد قليل.';
        continue;
      }

      if (!resp.ok) {
        lastStatus = resp.status;
        lastReason = `فشل جلب الصورة من المزود (HTTP ${resp.status}).`;
        continue;
      }

      const contentType = resp.headers.get('content-type') || 'image/jpeg';
      if (!contentType.startsWith('image/')) {
        lastStatus = 502;
        lastReason = 'الاستجابة من مزود الصور لم تكن بصيغة صورة صالحة.';
        continue;
      }

      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length < 512) {
        lastStatus = 502;
        lastReason = 'الصورة المولدة فارغة أو تالفة.';
        continue;
      }

      const mime = contentType.split(';')[0].trim();
      return {
        dataUrl: `data:${mime};base64,${buf.toString('base64')}`,
        provider: url.includes('model=flux') ? 'pollinations-flux' : 'pollinations-default',
      };
    } catch (err: any) {
      clearTimeout(timer);
      if (err?.name === 'AbortError') {
        lastStatus = 504;
        lastReason = 'انتهت مهلة الاتصال بخدمة توليد الصور المجانية. حاول مجدداً.';
      } else {
        lastStatus = 502;
        lastReason = err?.message || 'تعذر الاتصال بمزود الصور المجاني.';
      }
    }
  }

  const error: any = new Error(lastReason || 'تعذر توليد صورة المنتج حالياً.');
  error.statusCode = lastStatus || 502;
  throw error;
}

const CACHE_DIR = path.resolve(__dirname, '.cache');
const PUBLIC_SHOWCASE_FILE = path.join(CACHE_DIR, 'public-showcase.json');
const PUBLIC_INQUIRIES_FILE = path.join(CACHE_DIR, 'public-inquiries.json');
const INQUIRY_RECIPIENTS_FILE = path.join(CACHE_DIR, 'inquiry-recipients.json');
const AI_LOGS_FILE = path.join(CACHE_DIR, 'ai-logs.json');
const AI_USAGE_LOGS_FILE = path.join(CACHE_DIR, 'ai-usage-logs.json');
const SOLAR_KB_FILE = path.join(CACHE_DIR, 'solar-knowledge-base.json');
const INVENTORY_API_STATE_FILE = path.join(CACHE_DIR, 'inventory-api-state.json');

interface PersistedInventoryApiState {
  suppliers: Supplier[];
  products: Product[];
  auditLogs: AuditLogRecord[];
}

function readInventoryApiState(): PersistedInventoryApiState {
  try {
    if (fs.existsSync(INVENTORY_API_STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(INVENTORY_API_STATE_FILE, 'utf8'));
      if (parsed && Array.isArray(parsed.suppliers) && Array.isArray(parsed.products)) {
        return {
          suppliers: parsed.suppliers,
          products: parsed.products,
          auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        };
      }
    }
  } catch {
    // Fallback to clean seed
  }
  return {
    suppliers: [...initialSuppliers],
    products: [...MATAHT_ALSHAMS_PRODUCTS],
    auditLogs: [],
  };
}

function writeInventoryApiState(state: PersistedInventoryApiState): void {
  try {
    ensureCacheDir();
    fs.writeFileSync(
      INVENTORY_API_STATE_FILE,
      JSON.stringify({
        suppliers: state.suppliers,
        products: state.products,
        auditLogs: state.auditLogs.slice(0, 1500),
      }),
      'utf8'
    );
  } catch {
    // Ignore non-blocking disk write error
  }
}

async function resolveApiActor(req: Request): Promise<{
  authenticated: boolean;
  email: string;
  displayName: string;
  role: UserRole;
  error?: string;
}> {
  const actor = await verifyFirebaseRequestActor(req);
  return {
    authenticated: actor.authenticated,
    email: actor.email,
    displayName: actor.displayName,
    role: actor.role,
    error: actor.error,
  };
}

let memoryPublicShowcase: Record<string, unknown> | null = null;
const inquiryRateMap = new Map<string, number>();

function ensureCacheDir(): void {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
}

interface ServerAiLogEntry {
  id: string;
  workspaceId: string;
  timestampIso: string;
  provider: 'gemini' | 'groq' | 'local' | 'cache' | 'guard';
  status: 'success' | 'fallback' | 'cache_hit' | 'rate_limited' | 'error';
  error: string;
  responseTime: number;
  userId: string;
}

function readPersistedAiLogs(): ServerAiLogEntry[] {
  try {
    if (fs.existsSync(AI_LOGS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(AI_LOGS_FILE, 'utf8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore malformed log cache
  }
  return [];
}

function appendPersistedAiLog(entry: Omit<ServerAiLogEntry, 'id' | 'workspaceId' | 'timestampIso'>): ServerAiLogEntry {
  const full: ServerAiLogEntry = {
    id: `ailog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    workspaceId: 'rawafid-main',
    timestampIso: new Date().toISOString(),
    provider: entry.provider,
    status: entry.status,
    error: String(entry.error || '').slice(0, 400),
    responseTime: Math.max(0, Math.round(Number(entry.responseTime) || 0)),
    userId: String(entry.userId || 'guest').slice(0, 120),
  };
  try {
    ensureCacheDir();
    const existing = readPersistedAiLogs();
    const next = [full, ...existing].slice(0, 200);
    fs.writeFileSync(AI_LOGS_FILE, JSON.stringify(next), 'utf8');
  } catch {
    // Non-blocking disk write
  }
  return full;
}

interface ServerAiUsageLogEntry {
  id: string;
  workspaceId: string;
  timestampIso: string;
  userLabel: string;
  requestCount: number;
  charCount: number;
  status: string;
  provider: string;
  mode: 'explain' | 'chat';
  systemType?: string;
  errorReason?: string;
}

function readPersistedAiUsageLogs(): ServerAiUsageLogEntry[] {
  try {
    if (fs.existsSync(AI_USAGE_LOGS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(AI_USAGE_LOGS_FILE, 'utf8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore malformed usage log cache
  }
  return [];
}

function appendPersistedAiUsageLog(
  entry: Omit<ServerAiUsageLogEntry, 'id' | 'workspaceId' | 'timestampIso'>
): ServerAiUsageLogEntry {
  const full: ServerAiUsageLogEntry = {
    id: `ailog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    workspaceId: 'rawafid-main',
    timestampIso: new Date().toISOString(),
    userLabel: String(entry.userLabel || 'guest').slice(0, 120),
    requestCount: Math.max(1, Math.min(5000, Math.round(Number(entry.requestCount) || 1))),
    charCount: Math.max(0, Math.min(5000, Math.round(Number(entry.charCount) || 0))),
    status: String(entry.status || 'fallback').slice(0, 40),
    provider: String(entry.provider || 'local-knowledge-engine').slice(0, 60),
    mode: entry.mode === 'explain' ? 'explain' : 'chat',
    ...(entry.systemType ? { systemType: String(entry.systemType).slice(0, 40) } : {}),
    ...(entry.errorReason ? { errorReason: String(entry.errorReason).slice(0, 240) } : {}),
  };
  try {
    ensureCacheDir();
    const existing = readPersistedAiUsageLogs();
    const next = [full, ...existing].slice(0, 200);
    fs.writeFileSync(AI_USAGE_LOGS_FILE, JSON.stringify(next), 'utf8');
  } catch {
    // Non-blocking disk write
  }
  return full;
}

interface ServerSolarKbArticle {
  id: string;
  workspaceId: string;
  category: 'solar_article' | 'deye' | 'jinko' | 'hv_battery' | 'faq';
  title: string;
  content: string;
  keywords: string[];
  isPublished: boolean;
  sortOrder: number;
}

function readPersistedSolarKb(): ServerSolarKbArticle[] {
  try {
    if (fs.existsSync(SOLAR_KB_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SOLAR_KB_FILE, 'utf8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore malformed KB cache
  }
  return [];
}

function writePersistedSolarKb(items: ServerSolarKbArticle[]): void {
  try {
    ensureCacheDir();
    fs.writeFileSync(SOLAR_KB_FILE, JSON.stringify(items.slice(0, 100)), 'utf8');
  } catch {
    // Non-blocking disk write
  }
}

function readPersistedPublicShowcase(): Record<string, unknown> | null {
  if (memoryPublicShowcase) return memoryPublicShowcase;
  try {
    if (fs.existsSync(PUBLIC_SHOWCASE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PUBLIC_SHOWCASE_FILE, 'utf8')) as Record<string, unknown>;
      const sanitized = sanitizePublicPayloadServer(parsed);
      if (sanitized) {
        memoryPublicShowcase = sanitized;
        return sanitized;
      }
    }
  } catch {
    // Ignore malformed cache
  }
  return null;
}

function readPersistedInquiries(): any[] {
  try {
    if (fs.existsSync(PUBLIC_INQUIRIES_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(PUBLIC_INQUIRIES_FILE, 'utf8'));
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch {
    // Ignore malformed cache
  }
  return [];
}

function saveInquiryRecipients(rawList: unknown): string[] {
  if (!Array.isArray(rawList)) return resolveInquiryRecipients();
  const clean = rawList
    .filter(isValidEmailAddress)
    .map((e) => e.trim().toLowerCase())
    .slice(0, 6);
  if (clean.length === 0) return resolveInquiryRecipients();
  ensureCacheDir();
  fs.writeFileSync(INQUIRY_RECIPIENTS_FILE, JSON.stringify(clean), 'utf8');
  return clean;
}

function resolveInquiryRecipients(): string[] {
  try {
    if (fs.existsSync(INQUIRY_RECIPIENTS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(INQUIRY_RECIPIENTS_FILE, 'utf8'));
      if (Array.isArray(parsed)) {
        const clean = parsed.filter(isValidEmailAddress).map((e) => e.trim().toLowerCase());
        if (clean.length > 0) return clean;
      }
    }
  } catch {
    // Fallback to environment defaults
  }

  const fromEnv = (process.env.INQUIRY_RECIPIENT_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(isValidEmailAddress);
  if (fromEnv.length > 0) return fromEnv;

  return DEFAULT_INQUIRY_RECIPIENTS;
}

function getEmailDeliveryStatus(): { emailConfigured: boolean; provider: 'smtp' | 'resend' | 'none' } {
  if (process.env.SMTP_USER?.trim() && isRealSecret(process.env.SMTP_PASS)) {
    return { emailConfigured: true, provider: 'smtp' };
  }
  if (isRealSecret(process.env.RESEND_API_KEY)) {
    return { emailConfigured: true, provider: 'resend' };
  }
  return { emailConfigured: false, provider: 'none' };
}

async function sendInquiryEmailNotification(
  record: {
    id: string;
    name: string;
    phone: string;
    company?: string;
    city?: string;
    notes?: string;
    itemsSummary: string[];
    createdAt: string;
  },
  recipients: string[]
): Promise<{ delivered: boolean; provider: string; error?: string }> {
  const targetList = recipients.filter(isValidEmailAddress);
  if (targetList.length === 0) {
    return { delivered: false, provider: 'none', error: 'لا توجد عناوين بريد مستلمة صالحة.' };
  }

  const subject = `طلب معاينة / عرض سعر جديد من الموقع — ${record.name} (${record.phone})`;
  const textLines = [
    'وصل طلب جديد عبر الواجهة الخارجية لشركة الروافد لحلول الطاقة البديلة:',
    `الرقم المرجعي: ${record.id}`,
    `الاسم: ${record.name}`,
    `رقم الهاتف: ${record.phone}`,
    record.company ? `الموقع / المنشأة: ${record.company}` : '',
    record.city ? `المدينة / المنطقة: ${record.city}` : '',
    '--- البنود / التفاصيل المطلوبة ---',
    ...(record.itemsSummary.length > 0
      ? record.itemsSummary.map((item, i) => `${i + 1}. ${item}`)
      : ['طلب معاينة ميدانية أو استشارة عامة']),
    record.notes ? `ملاحظات العميل: ${record.notes}` : '',
    `وقت الإرسال: ${record.createdAt}`,
  ]
    .filter(Boolean)
    .join('\n');

  const htmlItems =
    record.itemsSummary.length > 0
      ? record.itemsSummary.map((item) => `<li>${escapeHtml(item)}</li>`).join('')
      : '<li>طلب معاينة ميدانية أو استشارة عامة</li>';

  const html = `
    <div dir="rtl" style="font-family: Arial, Tahoma, sans-serif; background:#f8fafc; padding:24px; color:#0f172a;">
      <div style="max-width:600px; margin:0 auto; background:#ffffff; border:1px solid #cbd5e1; border-radius:14px; overflow:hidden;">
        <div style="background:#0f172a; color:#f59e0b; padding:18px 24px;">
          <h2 style="margin:0; font-size:18px;">طلب معاينة / استفسار جديد — الروافد لحلول الطاقة البديلة</h2>
        </div>
        <div style="padding:20px 24px; font-size:14px; line-height:1.8;">
          <p style="margin:0 0 12px;"><strong>الاسم:</strong> ${escapeHtml(record.name)}</p>
          <p style="margin:0 0 12px;"><strong>رقم الهاتف:</strong> <span dir="ltr">${escapeHtml(record.phone)}</span></p>
          ${record.company ? `<p style="margin:0 0 12px;"><strong>الموقع / المنشأة:</strong> ${escapeHtml(record.company)}</p>` : ''}
          ${record.city ? `<p style="margin:0 0 12px;"><strong>المدينة / المنطقة:</strong> ${escapeHtml(record.city)}</p>` : ''}
          <p style="margin:14px 0 6px;"><strong>البنود المطلوبة:</strong></p>
          <ul style="margin:0 0 14px; padding-right:20px;">${htmlItems}</ul>
          ${record.notes ? `<p style="margin:0 0 12px;"><strong>ملاحظات العميل:</strong><br/>${escapeHtml(record.notes)}</p>` : ''}
          <hr style="border:none; border-top:1px solid #e2e8f0; margin:16px 0;" />
          <p style="margin:0; font-size:12px; color:#64748b;">رقم الطلب: ${escapeHtml(record.id)} · ${escapeHtml(record.createdAt)}</p>
        </div>
      </div>
    </div>
  `;

  // Option 1: SMTP via Nodemailer (supports Gmail SMTP automatically when SMTP_USER ends with @gmail.com)
  if (process.env.SMTP_USER?.trim() && isRealSecret(process.env.SMTP_PASS)) {
    try {
      const smtpUser = process.env.SMTP_USER.trim();
      const smtpHost =
        process.env.SMTP_HOST?.trim() ||
        (smtpUser.toLowerCase().endsWith('@gmail.com') ? 'smtp.gmail.com' : '');
      const smtpPort = Number(process.env.SMTP_PORT) || (smtpHost === 'smtp.gmail.com' ? 465 : 587);

      if (!smtpHost) {
        return {
          delivered: false,
          provider: 'smtp',
          error: 'يرجى تحديد SMTP_HOST في إعدادات الخادم.',
        };
      }

      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: process.env.SMTP_PASS.trim(),
        },
      });

      await transporter.sendMail({
        from: `"الروافد لحلول الطاقة" <${smtpUser}>`,
        to: targetList.join(', '),
        subject,
        text: textLines,
        html,
      });

      return { delivered: true, provider: 'smtp' };
    } catch (err: any) {
      console.error('SMTP inquiry delivery failed:', err?.message || err);
      return {
        delivered: false,
        provider: 'smtp',
        error: 'تعذر الإرسال عبر خادم SMTP — تم حفظ الطلب في لوحة الإدارة.',
      };
    }
  }

  // Option 2: Resend HTTP API
  if (isRealSecret(process.env.RESEND_API_KEY)) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${process.env.RESEND_API_KEY.trim()}`,
        },
        body: JSON.stringify({
          from: 'Al-Rawafid Energy <onboarding@resend.dev>',
          to: targetList,
          subject,
          text: textLines,
          html,
        }),
      });
      if (!resp.ok) {
        return {
          delivered: false,
          provider: 'resend',
          error: 'تعذر الإرسال عبر Resend — تم حفظ الطلب في لوحة الإدارة.',
        };
      }
      return { delivered: true, provider: 'resend' };
    } catch {
      return {
        delivered: false,
        provider: 'resend',
        error: 'تعذر الاتصال بخدمة Resend — تم حفظ الطلب في لوحة الإدارة.',
      };
    }
  }

  return {
    delivered: false,
    provider: 'none',
    error: 'لم يتم ضبط بيانات البريد (SMTP_USER / SMTP_PASS أو RESEND_API_KEY) في الخادم بعد.',
  };
}

function sanitizePublicPayloadServer(raw: any): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || !raw.company || !Array.isArray(raw.products)) {
    return null;
  }
  const products = (raw.products as any[]).slice(0, 150).map((p) => {
    const safeMain = sanitizeImageUrlServer(p?.imageUrl, 65000);
    const safeThumb = sanitizeImageUrlServer(p?.thumbnailUrl, 24000);
    const safeGallery = Array.isArray(p?.galleryImages)
      ? p.galleryImages
          .map((g: unknown) => sanitizeImageUrlServer(g, 65000))
          .filter((g: string | undefined): g is string => Boolean(g))
          .slice(0, 6)
      : undefined;
    const validConn = ['أون-جريد', 'أوف-جريد', 'هجين'].includes(p?.connectionType)
      ? p.connectionType
      : undefined;
    const validAvail = ['متوفر', 'غير متوفر', 'طلب مسبق'].includes(p?.stockAvailability)
      ? p.stockAvailability
      : undefined;
    return {
      id: String(p?.id || '').slice(0, 80),
      name: String(p?.name || '').slice(0, 180),
      category: String(p?.category || 'accessories').slice(0, 40),
      brand: String(p?.brand || '').slice(0, 80),
      model: String(p?.model || '').slice(0, 100),
      ...(validConn ? { connectionType: validConn } : {}),
      ...(validAvail ? { stockAvailability: validAvail } : {}),
      specs: typeof p?.specs === 'string' ? p.specs.slice(0, 320) : undefined,
      unit: String(p?.unit || 'قطعة').slice(0, 30),
      stockStatus: ['available', 'low', 'on_order', 'out_of_stock'].includes(p?.stockStatus) ? p.stockStatus : 'available',
      imageUrl: safeMain,
      ...(safeThumb ? { thumbnailUrl: safeThumb } : {}),
      ...(safeGallery && safeGallery.length > 0 ? { galleryImages: safeGallery } : {}),
      sku: typeof p?.sku === 'string' ? p.sku.slice(0, 60) : undefined,
    };
  });
  const deletedSystemIdsServer = Array.isArray(raw?.siteConfig?.deletedSystemIds)
    ? new Set(raw.siteConfig.deletedSystemIds.map((id: unknown) => String(id || '')))
    : new Set<string>();
  const solarSystems = Array.isArray(raw.solarSystems)
    ? raw.solarSystems
        .filter((s: any) => !deletedSystemIdsServer.has(String(s?.id || '')))
        .slice(0, 45)
        .map((s: any) => {
          const safeSysImg = sanitizeImageUrlServer(s?.imageUrl, 75000);
          return {
            id: String(s?.id || '').slice(0, 80),
            name: String(s?.name || '').slice(0, 180),
            capacityKW: Math.max(0, Number(s?.capacityKW) || 0),
            description: String(s?.description || '').slice(0, 450),
            components: Array.isArray(s?.components)
              ? s.components.slice(0, 15).map((c: any) => String(c || '').slice(0, 140))
              : [],
            warrantyYears: Math.max(1, Number(s?.warrantyYears) || 10),
            targetAudience: ['سكني', 'تجاري', 'زراعي'].includes(s?.targetAudience) ? s.targetAudience : 'سكني',
            ...(safeSysImg ? { imageUrl: safeSysImg } : {}),
          };
        })
    : [];
  const projects = Array.isArray(raw.projects)
    ? raw.projects.slice(0, 24).map((pr: any) => ({
        id: String(pr?.id || '').slice(0, 80),
        projectName: String(pr?.projectName || '').slice(0, 180),
        status: ['survey', 'quotation', 'active', 'installed', 'warranty'].includes(pr?.status)
          ? pr.status
          : 'installed',
        startDate: typeof pr?.startDate === 'string' ? pr.startDate.slice(0, 32) : undefined,
        sitePhotos: Array.isArray(pr?.sitePhotos)
          ? pr.sitePhotos
              .slice(0, 3)
              .map((img: any) => sanitizeImageUrlServer(img, 80000))
              .filter((img: string | undefined): img is string => Boolean(img))
          : [],
        equipmentHighlights: Array.isArray(pr?.equipmentHighlights)
          ? pr.equipmentHighlights.slice(0, 6).map((m: any) => String(m || '').slice(0, 100))
          : [],
        summary: typeof pr?.summary === 'string' ? pr.summary.slice(0, 260) : undefined,
      }))
    : [];
  const c = raw.company || {};
  const company = {
    companyNameAr: String(c.companyNameAr || 'الروافد لحلول الطاقة البديلة').slice(0, 140),
    companyNameEn: String(c.companyNameEn || 'RAWAFED ENERGY SOLUTIONS').slice(0, 140),
    taglineAr: String(c.taglineAr || '').slice(0, 220),
    taglineEn: String(c.taglineEn || '').slice(0, 220),
    locationAr: String(c.locationAr || 'الخليل - فلسطين').replace(/\(مكتب.*?\)/g, '').trim().slice(0, 160) || 'الخليل - فلسطين',
    locationEn: String(c.locationEn || 'Hebron - Palestine').replace(/\(Al-Samou.*?\)/gi, '').trim().slice(0, 160) || 'Hebron - Palestine',
    agentsAr: String(c.agentsAr || '').slice(0, 180),
    agentsEn: String(c.agentsEn || '').slice(0, 180),
    managers: Array.isArray(c.managers)
      ? [...c.managers]
          .sort((a: any, b: any) => {
            const aPrimary = String(a?.phone || '').includes('0599973304') ? 0 : 1;
            const bPrimary = String(b?.phone || '').includes('0599973304') ? 0 : 1;
            return aPrimary - bPrimary;
          })
          .slice(0, 6)
          .map((m: any, idx: number) => {
            const phone = String(m?.phone || '').slice(0, 30);
            const label = PUBLIC_OFFICE_DEPT_LABELS[idx] || `قسم الاستشارات والمشاريع ${idx + 1}`;
            return {
              name: label,
              phone,
            };
          })
      : [],
    logoDataUrl: sanitizeImageUrlServer(c.logoDataUrl, 150000),
    officialCurrency: ['ILS', 'USD', 'JOD'].includes(c.officialCurrency) ? c.officialCurrency : 'ILS',
    ilsPerUsd: Number(c.ilsPerUsd) > 0 ? Number(c.ilsPerUsd) : 3.65,
    ilsPerJod: Number(c.ilsPerJod) > 0 ? Number(c.ilsPerJod) : 5.15,
    theme: typeof c.theme === 'string' ? c.theme.slice(0, 40) : 'light',
  };

  let siteConfig: Record<string, unknown> | undefined;
  if (raw.siteConfig && typeof raw.siteConfig === 'object') {
    const { inquiryEmails: _stripPrivateEmails, ...restSite } = raw.siteConfig as Record<string, any>;
    siteConfig = {
      ...restSite,
      heroImageUrl: sanitizeImageUrlServer(restSite.heroImageUrl, 140000) || '',
      heroSlides: Array.isArray(restSite.heroSlides)
        ? restSite.heroSlides.slice(0, 6).map((sl: any, idx: number) => ({
            id: String(sl?.id || `slide-${idx + 1}`).slice(0, 40),
            badge: typeof sl?.badge === 'string' ? sl.badge.slice(0, 80) : '',
            title: typeof sl?.title === 'string' ? sl.title.slice(0, 200) : '',
            subtitle: typeof sl?.subtitle === 'string' ? sl.subtitle.slice(0, 450) : '',
            caption: typeof sl?.caption === 'string' ? sl.caption.slice(0, 140) : '',
            imageUrl: sanitizeImageUrlServer(sl?.imageUrl, 90000) || '',
            ctaLabel: typeof sl?.ctaLabel === 'string' ? sl.ctaLabel.slice(0, 60) : '',
            targetSection: typeof sl?.targetSection === 'string' ? sl.targetSection.slice(0, 32) : 'contact',
          }))
        : [],
      customSections: Array.isArray(restSite.customSections)
        ? restSite.customSections.slice(0, 8).map((sec: any, idx: number) => ({
            id: String(sec?.id || `csec-${idx + 1}`).slice(0, 40),
            tag: typeof sec?.tag === 'string' ? sec.tag.slice(0, 80) : '',
            title: typeof sec?.title === 'string' ? sec.title.slice(0, 200) : '',
            body: typeof sec?.body === 'string' ? sec.body.slice(0, 1200) : '',
            imageUrl: sanitizeImageUrlServer(sec?.imageUrl, 90000) || '',
            ctaLabel: typeof sec?.ctaLabel === 'string' ? sec.ctaLabel.slice(0, 60) : '',
            targetSection: typeof sec?.targetSection === 'string' ? sec.targetSection.slice(0, 32) : 'contact',
            placement:
              sec?.placement === 'after_services' || sec?.placement === 'before_contact'
                ? sec.placement
                : 'home',
          }))
        : [],
      hiddenSectionIds: Array.isArray(restSite.hiddenSectionIds)
        ? restSite.hiddenSectionIds.slice(0, 30).map((id: unknown) => String(id || '').slice(0, 40))
        : [],
      whatsappNumber:
        typeof restSite.whatsappNumber === 'string'
          ? restSite.whatsappNumber.trim().slice(0, 32)
          : undefined,
      contactEmail:
        typeof restSite.contactEmail === 'string'
          ? restSite.contactEmail.trim().slice(0, 160)
          : undefined,
      deletedSystemIds: Array.isArray(restSite.deletedSystemIds)
        ? restSite.deletedSystemIds.slice(0, 120).map((id: unknown) => String(id || '').slice(0, 80))
        : [],
      outOfStockProductIds: Array.isArray(restSite.outOfStockProductIds)
        ? restSite.outOfStockProductIds.slice(0, 120).map((id: unknown) => String(id || '').slice(0, 80))
        : [],
      heroMetric4Value:
        typeof restSite.heroMetric4Value === 'string'
          ? restSite.heroMetric4Value.slice(0, 40)
          : undefined,
      heroMetric4Label:
        typeof restSite.heroMetric4Label === 'string'
          ? restSite.heroMetric4Label.slice(0, 100)
          : undefined,
      aiKnowledgeNotes:
        typeof restSite.aiKnowledgeNotes === 'string'
          ? restSite.aiKnowledgeNotes.slice(0, 1500)
          : undefined,
      aiConsultantTitle:
        typeof restSite.aiConsultantTitle === 'string'
          ? restSite.aiConsultantTitle.slice(0, 140)
          : undefined,
      aiConsultantSubtitle:
        typeof restSite.aiConsultantSubtitle === 'string'
          ? restSite.aiConsultantSubtitle.slice(0, 400)
          : undefined,
    };
  }

  return {
    workspaceId: String(raw.workspaceId || 'default').slice(0, 80),
    company,
    ...(siteConfig ? { siteConfig } : {}),
    products,
    solarSystems,
    projects,
    publishedAt: typeof raw.publishedAt === 'string' ? raw.publishedAt.slice(0, 64) : new Date().toISOString(),
  };
}

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const mail = getEmailDeliveryStatus();
    const aiMonitor = sanitizeHealthMonitor(getEnergyConsultantMonitorSnapshot());
    res.json({
      ok: true,
      service: 'rawafid-erp',
      vercelEnv: process.env.VERCEL_ENV || 'local',
      freeImageGeneration: true,
      ragConsultantReady: true,
      aiConfigured: Boolean(
        resolveGeminiApiKey() ||
          resolveGroqApiKey() ||
          (resolveOpenAiChatEndpoint(process.env.AI_CONSULTANT_API_URL) &&
            isRealSecret(process.env.AI_CONSULTANT_API_KEY) &&
            process.env.AI_CONSULTANT_MODEL?.trim())
      ),
      emailConfigured: mail.emailConfigured,
      emailProvider: mail.provider,
      aiMonitor,
    });
  });

  app.get('/api/ai/logs', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'المصادقة مطلوبة لعرض سجلات الذكاء الاصطناعي.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'admin')) {
      res.status(403).json({ ok: false, error: 'عرض سجلات الذكاء الاصطناعي مقتصر على المدراء.' });
      return;
    }
    res.json({ ok: true, logs: readPersistedAiLogs() });
  });

  app.post('/api/ai/logs', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'المصادقة مطلوبة لتسجيل أحداث الذكاء الاصطناعي.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'viewer')) {
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية تسجيل أحداث الذكاء الاصطناعي.' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, any>) : {};
    const provider = ['gemini', 'groq', 'local', 'cache', 'guard'].includes(body.provider)
      ? body.provider
      : 'local';
    const status = ['success', 'fallback', 'cache_hit', 'rate_limited', 'error'].includes(body.status)
      ? body.status
      : 'fallback';
    const created = appendPersistedAiLog({
      provider,
      status,
      error: String(body.error || '').slice(0, 400),
      responseTime: Number(body.responseTime) || 0,
      userId: actor.email || 'staff',
    });
    res.json({ ok: true, log: created });
  });

  app.get('/api/ai/usage-logs', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'المصادقة مطلوبة لعرض سجلات الاستخدام.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'admin')) {
      res.status(403).json({ ok: false, error: 'عرض سجلات استخدام الذكاء الاصطناعي مقتصر على المدراء.' });
      return;
    }
    res.json({ ok: true, logs: readPersistedAiUsageLogs() });
  });

  app.post('/api/ai/usage-logs', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'المصادقة مطلوبة لتسجيل استخدام الذكاء الاصطناعي.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'viewer')) {
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية تسجيل استخدام الذكاء الاصطناعي.' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, any>) : {};
    const created = appendPersistedAiUsageLog({
      userLabel: actor.email || 'staff',
      requestCount: Number(body.requestCount) || 1,
      charCount: Number(body.charCount) || 0,
      status: String(body.status || 'fallback'),
      provider: String(body.provider || 'local-knowledge-engine'),
      mode: body.mode === 'explain' ? 'explain' : 'chat',
      ...(typeof body.systemType === 'string' && body.systemType ? { systemType: body.systemType } : {}),
      ...(typeof body.errorReason === 'string' && body.errorReason ? { errorReason: body.errorReason } : {}),
    });
    res.json({ ok: true, log: created });
  });

  app.get('/api/ai/knowledge-base', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const allArticles = readPersistedSolarKb();
    const hasAuth = Boolean(req.headers?.authorization);
    if (hasAuth) {
      const actor = await resolveApiActor(req);
      if (actor.authenticated && hasRoleAtLeast(actor.role, 'editor')) {
        res.json({ ok: true, articles: allArticles });
        return;
      }
    }
    res.json({ ok: true, articles: allArticles.filter((a) => a.isPublished !== false) });
  });

  app.post('/api/ai/knowledge-base', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'المصادقة مطلوبة.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'editor')) {
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية تعديل قاعدة المعرفة.' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, any>) : {};
    const incomingList = Array.isArray(body.articles)
      ? body.articles
      : body.article && typeof body.article === 'object'
        ? [body.article]
        : [];
    if (incomingList.length === 0) {
      res.status(400).json({ ok: false, error: 'Invalid knowledge base payload' });
      return;
    }

    const sanitizedItems: ServerSolarKbArticle[] = incomingList
      .slice(0, 50)
      .filter((a: any) => a && typeof a.title === 'string' && typeof a.content === 'string')
      .map((a: any, idx: number) => ({
        id: String(a.id || `kb-${Date.now()}-${idx}`).slice(0, 80),
        workspaceId: 'rawafid-main',
        category: ['solar_article', 'deye', 'jinko', 'hv_battery', 'faq'].includes(a.category)
          ? a.category
          : 'solar_article',
        title: String(a.title).trim().slice(0, 200),
        content: String(a.content).trim().slice(0, 6000),
        keywords: Array.isArray(a.keywords)
          ? a.keywords.slice(0, 20).map((k: unknown) => String(k).trim().slice(0, 40))
          : [],
        isPublished: a.isPublished !== false,
        sortOrder: Number(a.sortOrder) || idx * 10,
      }));

    if (body.replaceAll === true) {
      writePersistedSolarKb(sanitizedItems);
      res.json({ ok: true, articles: sanitizedItems });
      return;
    }

    const existing = readPersistedSolarKb();
    const byId = new Map(existing.map((item) => [item.id, item]));
    for (const item of sanitizedItems) {
      byId.set(item.id, item);
    }
    const merged = Array.from(byId.values()).sort((a, b) => a.sortOrder - b.sortOrder);
    writePersistedSolarKb(merged);
    res.json({ ok: true, articles: merged });
  });

  app.delete('/api/ai/knowledge-base/:id', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'المصادقة مطلوبة.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'admin')) {
      res.status(403).json({ ok: false, error: 'حذف المقالات مقتصر على المدراء.' });
      return;
    }
    const targetId = String(req.params.id || '').trim();
    const filtered = readPersistedSolarKb().filter((a) => a.id !== targetId);
    writePersistedSolarKb(filtered);
    res.json({ ok: true, articles: filtered });
  });

  app.get('/api/email-status', (_req: Request, res: Response) => {
    res.json(getEmailDeliveryStatus());
  });

  app.get('/api/public-showcase', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const snapshot = readPersistedPublicShowcase();
    res.json({ snapshot });
  });

  app.post('/api/public-showcase', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ error: actor.error || 'المصادقة مطلوبة لنشر الكتالوج العام.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'editor')) {
      res.status(403).json({ error: 'لا تملك صلاحية تحديث الكتالوج العام.' });
      return;
    }
    try {
      const sanitized = sanitizePublicPayloadServer(req.body);
      if (!sanitized) {
        res.status(400).json({ error: 'صيغة بيانات الكتالوج العام غير صالحة.' });
        return;
      }

      if (Array.isArray(req.body?.privateInquiryEmails)) {
        saveInquiryRecipients(req.body.privateInquiryEmails);
      }

      memoryPublicShowcase = sanitized;
      ensureCacheDir();
      fs.writeFileSync(PUBLIC_SHOWCASE_FILE, JSON.stringify(sanitized), 'utf8');
      res.json({ ok: true, publishedAt: sanitized.publishedAt });
    } catch (err: any) {
      console.error('Failed to persist public showcase cache:', err);
      res.status(500).json({ error: 'تعذر حفظ نسخة الكتالوج العام على الخادم.' });
    }
  });

  app.get('/api/public-inquiries', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ error: actor.error || 'المصادقة مطلوبة لعرض الطلبات.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'editor')) {
      res.status(403).json({ error: 'لا تملك صلاحية الاطلاع على طلبات العملاء.' });
      return;
    }
    const inquiries = readPersistedInquiries();
    const mail = getEmailDeliveryStatus();
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      inquiries,
      emailConfigured: mail.emailConfigured,
      provider: mail.provider,
      inquiryRecipients: resolveInquiryRecipients(),
    });
  });

  app.post('/api/public-inquiries', async (req: Request, res: Response) => {
    try {
      const ip = getClientIp(req);
      const now = Date.now();
      const prevAt = inquiryRateMap.get(ip) || 0;
      if (now - prevAt < 5000) {
        res.status(429).json({ error: 'يرجى الانتظار بضع ثوانٍ قبل إرسال طلب آخر.' });
        return;
      }

      const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 120) : '';
      const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim().slice(0, 32) : '';
      const company = typeof req.body?.company === 'string' ? req.body.company.trim().slice(0, 120) : '';
      const city = typeof req.body?.city === 'string' ? req.body.city.trim().slice(0, 80) : '';
      const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 800) : '';
      const itemsSummary = Array.isArray(req.body?.itemsSummary)
        ? req.body.itemsSummary.slice(0, 25).map((x: any) => String(x || '').slice(0, 180))
        : [];

      if (name.length < 2 || phone.length < 7) {
        res.status(400).json({ error: 'يرجى إدخال الاسم ورقم الهاتف الصحيحين.' });
        return;
      }

      inquiryRateMap.set(ip, now);
      const id = `inq-${now}`;
      const baseRecord = {
        id,
        name,
        phone,
        company,
        city,
        notes,
        itemsSummary,
        createdAt: new Date().toISOString(),
      };

      const recipients = resolveInquiryRecipients();
      const emailResult = await sendInquiryEmailNotification(baseRecord, recipients);

      const record = {
        ...baseRecord,
        status: 'new',
        emailDelivered: emailResult.delivered,
        emailProvider: emailResult.provider,
        ...(emailResult.error ? { emailError: emailResult.error } : {}),
      };

      ensureCacheDir();
      const list = readPersistedInquiries();
      list.unshift(record);
      fs.writeFileSync(PUBLIC_INQUIRIES_FILE, JSON.stringify(list.slice(0, 200)), 'utf8');
      res.json({
        ok: true,
        id,
        emailDelivered: emailResult.delivered,
        emailProvider: emailResult.provider,
      });
    } catch (err) {
      console.error('Public inquiry save failed:', err);
      res.status(500).json({ error: 'تعذر حفظ الطلب على الخادم.' });
    }
  });

  app.patch('/api/public-inquiries/:id', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ error: actor.error || 'المصادقة مطلوبة.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'editor')) {
      res.status(403).json({ error: 'لا تملك صلاحية تحديث حالة الطلبات.' });
      return;
    }
    const targetId = String(req.params.id || '').slice(0, 80);
    const status = String(req.body?.status || '').trim();
    if (!['new', 'contacted', 'quoted', 'closed'].includes(status)) {
      res.status(400).json({ error: 'حالة الطلب غير صالحة.' });
      return;
    }
    const list = readPersistedInquiries();
    const updated = list.map((item) => (item.id === targetId ? { ...item, status } : item));
    ensureCacheDir();
    fs.writeFileSync(PUBLIC_INQUIRIES_FILE, JSON.stringify(updated), 'utf8');
    res.json({ ok: true });
  });

  app.delete('/api/public-inquiries/:id', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ error: actor.error || 'المصادقة مطلوبة.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'admin')) {
      res.status(403).json({ error: 'حذف الطلبات مقتصر على المدراء.' });
      return;
    }
    const targetId = String(req.params.id || '').slice(0, 80);
    const list = readPersistedInquiries();
    const filtered = list.filter((item) => item.id !== targetId);
    ensureCacheDir();
    fs.writeFileSync(PUBLIC_INQUIRIES_FILE, JSON.stringify(filtered), 'utf8');
    res.json({ ok: true });
  });

  app.post('/api/products/search-image', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'المصادقة مطلوبة للبحث عن صور المنتجات.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'editor')) {
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية البحث عن صور المنتجات.' });
      return;
    }

    try {
      const name = typeof req.body?.name === 'string' ? sanitizePromptSegment(req.body.name) : '';
      const brand = typeof req.body?.brand === 'string' ? sanitizePromptSegment(req.body.brand) : '';
      const model = typeof req.body?.model === 'string' ? sanitizePromptSegment(req.body.model) : '';
      const categoryKey =
        typeof req.body?.category === 'string' ? req.body.category.trim().toLowerCase() : 'accessories';

      const combinedText = `${name} ${brand} ${model}`.toLowerCase();
      const matchedCurated: ImageSearchCandidate[] = [];
      for (const entry of CURATED_SOLAR_PRODUCT_PHOTOS) {
        const kwMatch = entry.keywords.some((kw) => combinedText.includes(kw.toLowerCase()));
        const catMatch = !entry.categories || entry.categories.includes(categoryKey);
        if (kwMatch && catMatch) {
          matchedCurated.push(entry.candidate);
        }
      }

      const fallbackTerms = CATEGORY_SEARCH_KEYWORDS[categoryKey] || CATEGORY_SEARCH_KEYWORDS.accessories;
      const translatedFromName = translateArabicSolarQuery(`${name} ${brand} ${model}`);
      const primaryQuery = translatedFromName || fallbackTerms[0];
      const secondaryQuery = fallbackTerms[1] || fallbackTerms[0];

      const [wikiMain, openverseMain] = await Promise.all([
        searchWikimediaImages(primaryQuery),
        searchOpenverseImages(primaryQuery),
      ]);

      let combined: ImageSearchCandidate[] = [...matchedCurated, ...wikiMain, ...openverseMain];
      if (combined.length < 4 && secondaryQuery !== primaryQuery) {
        const [wikiFallback, openverseFallback] = await Promise.all([
          searchWikimediaImages(secondaryQuery),
          searchOpenverseImages(secondaryQuery),
        ]);
        combined = [...combined, ...wikiFallback, ...openverseFallback];
      }

      const seen = new Set<string>();
      const deduped: ImageSearchCandidate[] = [];
      for (const item of combined) {
        if (!item.url || seen.has(item.url)) continue;
        seen.add(item.url);
        deduped.push(item);
        if (deduped.length >= 8) break;
      }

      res.json({
        ok: true,
        query: name ? `${name} (${primaryQuery})` : primaryQuery,
        candidates: deduped,
      });
    } catch (err) {
      console.error('Product internet image search failed:', err);
      res.status(500).json({ error: 'تعذر البحث عن صور المنتج عبر الإنترنت.' });
    }
  });

  app.post('/api/ai/generate-product-image', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'المصادقة مطلوبة لتوليد صور المنتجات.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'editor')) {
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية توليد صور المنتجات بالذكاء الاصطناعي.' });
      return;
    }

    try {
      const rawName =
        typeof req.body?.name === 'string'
          ? req.body.name
          : typeof req.body?.productName === 'string'
            ? req.body.productName
            : '';
      const name = sanitizePromptSegment(rawName);
      const categoryKey =
        typeof req.body?.category === 'string' ? req.body.category.trim().toLowerCase() : 'accessories';
      const brand = typeof req.body?.brand === 'string' ? sanitizePromptSegment(req.body.brand) : '';
      const model = typeof req.body?.model === 'string' ? sanitizePromptSegment(req.body.model) : '';
      const specs = typeof req.body?.specs === 'string' ? sanitizePromptSegment(req.body.specs) : '';

      if (!name) {
        res.status(400).json({ error: 'يرجى كتابة اسم الصنف أولاً لتوليد صورة مناسبة.' });
        return;
      }

      const clientIp = getClientIp(req);
      const rateCheck = checkImageRateLimit(actor.email || clientIp);
      if (!rateCheck.allowed) {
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

      if (resolveGeminiApiKey()) {
        const ai = getGeminiClient();
        const promptContents = [
          'Create a concise English commercial studio photography prompt (max 35 words) and a concise 1-line Arabic technical summary for a solar/electrical warehouse product:',
          `Name: ${name}`,
          `Category: ${categoryKey}`,
          brand ? `Brand: ${brand}` : '',
          model ? `Model: ${model}` : '',
          specs ? `Specs: ${specs}` : '',
        ]
          .filter(Boolean)
          .join('\n');

        for (const modelName of resolveGeminiModelChain()) {
          try {
            const geminiResp = await ai.models.generateContent({
              model: modelName,
              contents: promptContents,
              config: {
                responseMimeType: 'application/json',
                responseSchema: {
                  type: Type.OBJECT,
                  properties: {
                    englishPhotoPrompt: {
                      type: Type.STRING,
                      description: 'Concise studio product photography prompt in English, no text overlays.',
                    },
                    suggestedSpecsAr: {
                      type: Type.STRING,
                      description: 'Short 1-line Arabic warehouse technical specification.',
                    },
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
            console.warn(`Gemini model (${modelName}) prompt enrichment skipped:`, geminiErr);
          }
        }
      }

      const generated = await fetchPollinationsImage(studioPrompt);

      res.json({
        imageUrl: generated.dataUrl,
        suggestedSpecs,
        provider: usedGemini ? `gemini+${generated.provider}` : generated.provider,
        remainingDaily: rateCheck.remaining,
      });
    } catch (err: any) {
      console.error('AI product image generation failed:', err);
      const status = typeof err?.statusCode === 'number' && err.statusCode >= 400 ? err.statusCode : 500;
      res.status(status).json({
        error: err?.message || 'حدث خطأ أثناء توليد صورة المنتج بالذكاء الاصطناعي.',
      });
    }
  });

  app.post('/api/ai/energy-consultant', async (req: Request, res: Response) => {
    const startedAt = Date.now();
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, any>) : {};
    const guard = evaluateEnergyConsultantGuard(req, body);

    const calculatorContext = sanitizeCalculatorContextForAi(
      body.calculatorContext && typeof body.calculatorContext === 'object'
        ? body.calculatorContext
        : null
    );
    const kbArticles = sanitizeKbArticlesForAi(body.kbArticles);

    if (guard.ok === false) {
      recordGuardBlockedInMonitor();
      appendPersistedAiUsageLog({
        userLabel: guard.usageMeta.userKey,
        requestCount: guard.usageMeta.requestCountInHour || 1,
        charCount: guard.usageMeta.charCount,
        status: guard.status,
        provider: 'guard',
        mode: guard.usageMeta.mode,
        errorReason: guard.status,
      });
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

    try {
      const persisted = readPersistedPublicShowcase();
      const clientSnap =
        body.catalogSnapshot && typeof body.catalogSnapshot === 'object'
          ? body.catalogSnapshot
          : null;

      const requestPayload = {
        question: guard.question,
        language: (body.language === 'ar' || body.language === 'en'
          ? body.language
          : 'auto') as 'auto' | 'ar' | 'en',
        systemPreference: (['hybrid', 'ongrid', 'offgrid', 'auto'].includes(body.systemPreference)
          ? body.systemPreference
          : 'auto') as 'hybrid' | 'ongrid' | 'offgrid' | 'auto',
        catalogSnapshot: clientSnap,
        electricityBillKwh:
          typeof body.electricityBillKwh === 'number' && Number.isFinite(body.electricityBillKwh)
            ? Math.max(0, Math.min(1500000, body.electricityBillKwh))
            : undefined,
        calculatorContext,
        kbArticles,
        clientSessionId: guard.userKey,
        mode: guard.mode,
      };

      const response = await handleEnergyConsultantRequest(
        requestPayload,
        persisted && Array.isArray((persisted as any).products) && (persisted as any).products.length > 0
          ? persisted
          : clientSnap
      );

      const elapsed = response.responseTimeMs ?? Date.now() - startedAt;
      appendPersistedAiLog({
        provider: response.cacheHit
          ? 'cache'
          : response.providerId === 'gemini-free-tier'
            ? 'gemini'
            : response.providerId === 'groq'
              ? 'groq'
              : 'local',
        status: response.cacheHit
          ? 'cache_hit'
          : response.fallbackUsed || response.providerId === 'local-knowledge-engine'
            ? 'fallback'
            : 'success',
        error: response.fallbackErrorCode || '',
        responseTime: elapsed,
        userId: guard.userKey,
      });
      appendPersistedAiUsageLog({
        userLabel: guard.userKey,
        requestCount: guard.hourCount,
        charCount: guard.charCount,
        status: response.providerId === 'local-knowledge-engine' ? 'fallback' : 'success',
        provider: response.cacheHit ? 'cache' : response.providerId,
        mode: guard.mode,
        systemType: calculatorContext?.systemType,
        ...(response.fallbackErrorCode ? { errorReason: response.fallbackErrorCode } : {}),
      });

      res.json({
        ...response,
        responseTimeMs: elapsed,
        usageMeta: {
          charCount: guard.charCount,
          requestCountInHour: guard.hourCount,
          dailyRequestCount: guard.dailyCount,
          status: response.providerId === 'local-knowledge-engine' ? 'fallback' : 'success',
          userKey: guard.userKey,
          modelUsed:
            response.modelUsed ||
            (response.providerId === 'gemini-free-tier'
              ? resolveGeminiPrimaryModel()
              : response.providerId),
          mode: guard.mode,
          cacheHit: Boolean(response.cacheHit),
        },
      });
    } catch (err: any) {
      console.error('AI energy consultant server error:', err?.message || err);
      const elapsed = Date.now() - startedAt;
      appendPersistedAiLog({
        provider: 'local',
        status: 'fallback',
        error: err instanceof EnergyConsultantUpstreamError ? err.errorCategory : 'SERVER_FALLBACK',
        responseTime: elapsed,
        userId: guard.userKey,
      });
      appendPersistedAiUsageLog({
        userLabel: guard.userKey,
        requestCount: guard.hourCount,
        charCount: guard.charCount,
        status: 'fallback',
        provider: 'local-knowledge-engine',
        mode: guard.mode,
        systemType: calculatorContext?.systemType,
        errorReason: err instanceof EnergyConsultantUpstreamError ? err.errorCategory : 'SERVER_FALLBACK',
      });
      const fallback = localFallback(
        {
          question: guard.question,
          language: body.language === 'en' ? 'en' : 'ar',
          calculatorContext,
          kbArticles,
          mode: guard.mode,
        },
        undefined,
        err instanceof EnergyConsultantUpstreamError ? err.errorCategory : 'SERVER_FALLBACK'
      );

      if (isAiFallbackEnabled()) {
        res.status(200).json({
          ...fallback,
          responseTimeMs: Date.now() - startedAt,
          usageMeta: {
            charCount: guard.charCount,
            requestCountInHour: guard.hourCount,
            dailyRequestCount: guard.dailyCount,
            status: 'fallback',
            userKey: guard.userKey,
            modelUsed: 'internal-solar-kb',
            mode: guard.mode,
            cacheHit: false,
          },
        });
        return;
      }

      const statusCode = err instanceof EnergyConsultantUpstreamError ? err.statusCode : 502;
      res.status(statusCode).json({
        ok: false,
        error: 'تعذر إتمام الاتصال بالخدمة حالياً، تم تجهيز التوصية الهندسية المحلية.',
        status: 'error',
        fallbackResponse: fallback,
        responseTimeMs: Date.now() - startedAt,
        usageMeta: {
          charCount: guard.charCount,
          requestCountInHour: guard.hourCount,
          dailyRequestCount: guard.dailyCount,
          status: 'error',
          userKey: guard.userKey,
          modelUsed: 'internal-solar-kb',
          mode: guard.mode,
        },
      });
    }
  });

  app.post('/api/ai/financial-consultant', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'المصادقة مطلوبة للوصول إلى المستشار المالي الذكي.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'admin')) {
      const state = readInventoryApiState();
      state.auditLogs.unshift(
        buildSecurityOrUserAuditLog({
          entityType: 'security',
          entityId: 'api-ai-financial-consultant',
          entityName: 'المستشار المالي الذكي (API)',
          operationType: 'permission_denied',
          reason: `محاولة وصول غير مصرح بها من الدور (${actor.role})`,
          actor,
        })
      );
      writeInventoryApiState(state);
      res.status(403).json({ ok: false, error: 'تحليل البيانات المالية مقتصر على المدراء فقط.' });
      return;
    }

    try {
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
        res.status(503).json({
          error:
            'خدمة الذكاء الاصطناعي غير مفعّلة حالياً على الخادم. يرجى ضبط مفاتيح الخدمة في إعدادات البيئة لإتمام التحليل المالي.',
        });
        return;
      }

      const ip = getClientIp(req);
      const rate = checkConsultantRateLimit(actor.email || ip);
      if (!rate.allowed) {
        res.status(429).json({ error: rate.reason || 'يرجى الانتظار لحظة ثم المحاولة مجدداً.' });
        return;
      }

      const focusArea = ['all', 'margins_cashflow', 'inventory'].includes(req.body?.focusArea)
        ? String(req.body.focusArea)
        : 'all';
      const currency = typeof req.body?.currency === 'string' ? req.body.currency : 'ILS';
      const metrics = req.body?.metrics && typeof req.body.metrics === 'object' ? req.body.metrics : {};
      const expenseByCategory =
        req.body?.expenseByCategory && typeof req.body.expenseByCategory === 'object'
          ? req.body.expenseByCategory
          : {};
      const lowStockItems = Array.isArray(req.body?.lowStockItems)
        ? req.body.lowStockItems.slice(0, 15)
        : [];
      const highValueStock = Array.isArray(req.body?.highValueStock)
        ? req.body.highValueStock.slice(0, 12)
        : [];
      const recentJournal = Array.isArray(req.body?.recentJournal)
        ? req.body.recentJournal.slice(0, 35)
        : [];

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
        const ai = getGeminiClient();
        let lastErr: unknown = null;
        for (const modelName of resolveGeminiModelChain()) {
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
                      description: 'ملخص تنفيذي موجز ودقيق عن الوضع المالي والتدفق النقدي الحالي بالعربية (2-3 جمل).',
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
            console.warn(`Gemini financial consultant model (${modelName}) failed, checking fallback...`);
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
          res.json(resultPayload);
          return;
        } catch {
          // Try next configured provider in fallback chain
        }
      }

      res.status(502).json({
        error: 'تعذر إتمام التحليل المالي عبر مزودي الذكاء الاصطناعي حالياً. يرجى المحاولة بعد قليل.',
      });
    } catch (err: any) {
      console.error('AI financial consultant error:', err?.message || err);
      res.status(500).json({
        error: 'حدث خطأ أثناء تحليل البيانات المالية عبر الذكاء الاصطناعي.',
      });
    }
  });

  // ------------------------------------------------------------------
  // Inventory, Suppliers, Pricing Policy, Excel Import & Audit APIs
  // ------------------------------------------------------------------
  app.get('/api/openapi.yaml', (_req: Request, res: Response) => {
    const specPath = path.resolve(__dirname, 'docs/openapi.yaml');
    if (fs.existsSync(specPath)) {
      res.setHeader('Content-Type', 'application/yaml; charset=utf-8');
      res.sendFile(specPath);
      return;
    }
    res.status(404).json({ ok: false, error: 'OpenAPI specification not found' });
  });

  app.get('/api/templates/products_import_template.xlsx', (_req: Request, res: Response) => {
    const tplPath = path.resolve(__dirname, 'public/templates/products_import_template.xlsx');
    if (fs.existsSync(tplPath)) {
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="products_import_template.xlsx"'
      );
      res.sendFile(tplPath);
      return;
    }
    const wb = buildProductsTemplateWorkbook();
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="products_import_template.xlsx"'
    );
    res.send(buf);
  });

  app.get('/api/suppliers', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'يرجى تمرير رمز مصادقة Firebase صالح أولاً.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'viewer')) {
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية عرض بيانات الموردين.' });
      return;
    }
    const state = readInventoryApiState();
    const suppliersWithSummary = state.suppliers.map((sup) => {
      const linked = state.products.filter(
        (p) =>
          p.supplierId === sup.id ||
          p.supplierName.trim().toLowerCase() === sup.name.trim().toLowerCase()
      );
      const inventoryPurchaseValue = linked.reduce(
        (sum, p) => sum + Number(p.costPrice || p.supplierPrice || 0) * Number(p.stockQty || 0),
        0
      );
      return {
        ...sup,
        status: sup.status || 'active',
        productCount: linked.length,
        inventoryPurchaseValue: Number(inventoryPurchaseValue.toFixed(2)),
      };
    });
    res.json({ ok: true, suppliers: suppliersWithSummary });
  });

  app.post('/api/suppliers', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'يرجى تمرير رمز مصادقة Firebase صالح أولاً.' });
      return;
    }
    const state = readInventoryApiState();
    if (actor.role !== 'super_admin' && actor.role !== 'admin') {
      state.auditLogs.unshift(
        buildSecurityOrUserAuditLog({
          entityType: 'security',
          entityId: 'api-suppliers-create',
          entityName: 'إنشاء مورد جديد (API)',
          operationType: 'permission_denied',
          reason: `محاولة غير مصرح بها من الدور (${actor.role})`,
          actor,
        })
      );
      writeInventoryApiState(state);
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية إضافة موردين.' });
      return;
    }
    const body = (req.body || {}) as Record<string, any>;
    const name = String(body.name || '').trim();
    if (!name) {
      res.status(400).json({ ok: false, error: 'اسم المورد مطلوب.' });
      return;
    }
    const created: Supplier = {
      id: String(body.id || `sup-${Date.now()}`),
      name,
      companyName: String(body.companyName || name),
      contactPerson: String(body.contactPerson || 'مسؤول المبيعات'),
      phone: String(body.phone || ''),
      email: String(body.email || ''),
      address: String(body.address || ''),
      notes: String(body.notes || ''),
      status: body.status === 'archived' ? 'archived' : 'active',
      balance: Number(body.balance) || 0,
      country: String(body.country || body.address || 'فلسطين'),
      paymentTerm: body.paymentTerm || 'credit',
      paymentDays: Number(body.paymentDays) || 30,
      transactions: [],
    };
    state.suppliers.unshift(created);
    state.auditLogs.unshift(
      buildSupplierAuditLog({
        supplier: created,
        operationType: 'create',
        reason: 'إضافة مورد جديد عبر API',
        actor,
      })
    );
    writeInventoryApiState(state);
    res.status(201).json({ ok: true, supplier: created });
  });

  app.patch('/api/suppliers/:id', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'يرجى تمرير رمز مصادقة Firebase صالح أولاً.' });
      return;
    }
    const state = readInventoryApiState();
    if (actor.role !== 'super_admin' && actor.role !== 'admin') {
      state.auditLogs.unshift(
        buildSecurityOrUserAuditLog({
          entityType: 'security',
          entityId: req.params.id,
          entityName: 'تعديل مورد (API)',
          operationType: 'permission_denied',
          reason: `محاولة تعديل مورد من الدور (${actor.role})`,
          actor,
        })
      );
      writeInventoryApiState(state);
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية تعديل الموردين.' });
      return;
    }
    const idx = state.suppliers.findIndex((s) => s.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ ok: false, error: 'المورد غير موجود.' });
      return;
    }
    const prev = state.suppliers[idx];
    const body = (req.body || {}) as Record<string, any>;
    const updated: Supplier = {
      ...prev,
      ...body,
      id: prev.id,
    };
    state.suppliers[idx] = updated;
    const isStatusFlip = body.status && body.status !== (prev.status || 'active');
    state.auditLogs.unshift(
      buildSupplierAuditLog({
        supplier: updated,
        operationType: isStatusFlip ? 'archive' : 'update',
        fieldChanged: isStatusFlip ? 'status' : 'details',
        oldValue: isStatusFlip ? prev.status || 'active' : prev.name,
        newValue: isStatusFlip ? updated.status : updated.name,
        reason: String(body.reason || (isStatusFlip ? 'تغيير حالة المورد' : 'تحديث بيانات المورد')),
        actor,
      })
    );
    writeInventoryApiState(state);
    res.json({ ok: true, supplier: updated });
  });

  app.delete('/api/suppliers/:id', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'يرجى تمرير رمز مصادقة Firebase صالح أولاً.' });
      return;
    }
    const state = readInventoryApiState();
    if (actor.role !== 'super_admin') {
      state.auditLogs.unshift(
        buildSecurityOrUserAuditLog({
          entityType: 'security',
          entityId: req.params.id,
          entityName: 'حذف مورد (API)',
          operationType: 'permission_denied',
          reason: `حذف المورد مقتصر على مدير النظام الرئيسي فقط (${actor.role})`,
          actor,
        })
      );
      writeInventoryApiState(state);
      res.status(403).json({ ok: false, error: 'حذف المورد مسموح فقط لمدير النظام الرئيسي (Super Admin).' });
      return;
    }
    const target = state.suppliers.find((s) => s.id === req.params.id);
    if (!target) {
      res.status(404).json({ ok: false, error: 'المورد غير موجود.' });
      return;
    }
    state.suppliers = state.suppliers.filter((s) => s.id !== target.id);
    state.auditLogs.unshift(
      buildSupplierAuditLog({
        supplier: target,
        operationType: 'delete',
        reason: String(req.body?.reason || 'حذف المورد نهائياً'),
        actor,
      })
    );
    writeInventoryApiState(state);
    res.json({ ok: true, deletedId: target.id });
  });

  app.get('/api/products', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'يرجى تمرير رمز مصادقة Firebase صالح أولاً.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'viewer')) {
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية عرض كتالوج المنتجات الداخلي.' });
      return;
    }
    const state = readInventoryApiState();
    const supplierId = String(req.query.supplierId || '').trim();
    const category = String(req.query.category || '').trim();
    const search = String(req.query.search || '').trim().toLowerCase();
    const activeOnly = req.query.activeOnly === 'true';

    const filtered = state.products.filter((p) => {
      if (supplierId && p.supplierId !== supplierId) return false;
      if (category && p.category !== category) return false;
      if (activeOnly && p.active === false) return false;
      if (search) {
        const hay = `${p.name} ${p.brand} ${p.model} ${p.sku || ''} ${p.supplierName}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    });

    const totalPurchaseValue = filtered.reduce(
      (sum, p) => sum + Number(p.costPrice || p.supplierPrice || 0) * Number(p.stockQty || 0),
      0
    );
    const totalSellingValue = filtered.reduce(
      (sum, p) => sum + Number(p.sellingPrice || 0) * Number(p.stockQty || 0),
      0
    );
    res.json({
      ok: true,
      products: filtered,
      kpis: {
        totalProducts: filtered.length,
        totalSuppliers: state.suppliers.length,
        totalPurchaseValue: Number(totalPurchaseValue.toFixed(2)),
        totalSellingValue: Number(totalSellingValue.toFixed(2)),
        expectedProfit: Number((totalSellingValue - totalPurchaseValue).toFixed(2)),
      },
    });
  });

  app.post('/api/products', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'يرجى تمرير رمز مصادقة Firebase صالح أولاً.' });
      return;
    }
    const state = readInventoryApiState();
    if (actor.role !== 'super_admin' && actor.role !== 'admin') {
      state.auditLogs.unshift(
        buildSecurityOrUserAuditLog({
          entityType: 'security',
          entityId: 'api-products-create',
          entityName: 'إضافة منتج (API)',
          operationType: 'permission_denied',
          reason: `محاولة غير مصرح بها من الدور (${actor.role})`,
          actor,
        })
      );
      writeInventoryApiState(state);
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية إضافة منتجات.' });
      return;
    }
    const body = (req.body || {}) as Record<string, any>;
    const category = (body.category || 'accessories') as Product['category'];
    const costPrice = Math.max(0, Number(body.costPrice ?? body.purchasePrice) || 0);
    const defaultPct = getDefaultProfitPercentageForCategory(category);
    let profitPercentage =
      body.profitPercentage !== undefined ? Number(body.profitPercentage) : defaultPct;
    let sellingPrice =
      body.sellingPrice !== undefined && Number(body.sellingPrice) > 0
        ? Number(body.sellingPrice)
        : calculateSellingPriceFromPurchase(costPrice, profitPercentage);
    if (body.sellingPrice !== undefined && body.profitPercentage === undefined && costPrice > 0) {
      profitPercentage = calculateProfitPercentageFromPrices(costPrice, sellingPrice);
    }

    const prod: Product = {
      id: String(body.id || `prd-${Date.now()}`),
      sku: String(body.sku || `SKU-${Date.now().toString().slice(-5)}`),
      name: String(body.name || '').trim(),
      category,
      brand: String(body.brand || ''),
      model: String(body.model || ''),
      specs: body.specs ? String(body.specs) : undefined,
      costPrice,
      supplierPrice: costPrice,
      profitPercentage,
      sellingPrice,
      stockQty: Math.max(0, Number(body.stockQty) || 0),
      minLimit: Math.max(0, Number(body.minLimit) || 5),
      unit: String(body.unit || 'قطعة'),
      warranty: String(body.warranty || '5 سنوات'),
      active: body.active !== false,
      serialNumbers: Array.isArray(body.serialNumbers) ? body.serialNumbers : [],
      supplierId: body.supplierId ? String(body.supplierId) : undefined,
      supplierName: String(body.supplierName || 'ما تحت الشمس (التلاحمة)'),
      connectionType: body.connectionType || 'هجين',
      stockAvailability: Number(body.stockQty) > 0 ? 'متوفر' : 'غير متوفر',
    };
    if (!prod.name) {
      res.status(400).json({ ok: false, error: 'اسم المنتج مطلوب.' });
      return;
    }
    state.products.unshift(prod);
    const auditLog = buildProductLifecycleAuditLog({
      product: prod,
      operationType: 'create',
      reason: String(body.reason || 'إضافة منتج جديد'),
      actor,
    });
    state.auditLogs.unshift(auditLog);
    writeInventoryApiState(state);
    res.status(201).json({ ok: true, product: prod, auditLog });
  });

  app.patch('/api/products/:id', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'يرجى تمرير رمز مصادقة Firebase صالح أولاً.' });
      return;
    }
    const state = readInventoryApiState();
    if (actor.role !== 'super_admin' && actor.role !== 'admin') {
      state.auditLogs.unshift(
        buildSecurityOrUserAuditLog({
          entityType: 'security',
          entityId: req.params.id,
          entityName: 'تعديل منتج (API)',
          operationType: 'permission_denied',
          reason: `محاولة تعديل منتج/أسعار من الدور (${actor.role})`,
          actor,
        })
      );
      writeInventoryApiState(state);
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية تعديل المنتجات أو الأسعار.' });
      return;
    }
    const idx = state.products.findIndex((p) => p.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ ok: false, error: 'المنتج غير موجود.' });
      return;
    }
    const prev = state.products[idx];
    const body = (req.body || {}) as Record<string, any>;
    const oldCost = Number(prev.costPrice ?? prev.supplierPrice ?? 0);
    const oldSale = Number(prev.sellingPrice ?? 0);
    const oldPct =
      prev.profitPercentage ?? calculateProfitPercentageFromPrices(oldCost, oldSale);

    const nextCost =
      body.costPrice !== undefined || body.purchasePrice !== undefined
        ? Math.max(0, Number(body.costPrice ?? body.purchasePrice))
        : oldCost;
    let nextPct =
      body.profitPercentage !== undefined ? Number(body.profitPercentage) : oldPct;
    let nextSale =
      body.sellingPrice !== undefined
        ? Math.max(0, Number(body.sellingPrice))
        : body.profitPercentage !== undefined || body.costPrice !== undefined || body.purchasePrice !== undefined
          ? calculateSellingPriceFromPurchase(nextCost, nextPct)
          : oldSale;
    if (body.sellingPrice !== undefined && body.profitPercentage === undefined && nextCost > 0) {
      nextPct = calculateProfitPercentageFromPrices(nextCost, nextSale);
    }

    const priceChanged =
      nextCost !== oldCost || nextSale !== oldSale || nextPct !== oldPct;
    const reason = String(body.reason || '').trim();
    if (priceChanged && !reason) {
      state.auditLogs.unshift(
        buildSecurityOrUserAuditLog({
          entityType: 'security',
          entityId: prev.id,
          entityName: prev.name,
          operationType: 'validation_failed',
          fieldChanged: 'reason',
          reason: 'محاولة تعديل السعر بدون إدخال سبب التعديل الإلزامي',
          actor,
        })
      );
      writeInventoryApiState(state);
      res.status(400).json({ ok: false, error: 'سبب تعديل السعر إلزامي عند تغيير الأسعار أو هامش الربح.' });
      return;
    }

    const updated: Product = {
      ...prev,
      ...body,
      id: prev.id,
      costPrice: nextCost,
      supplierPrice: nextCost,
      profitPercentage: nextPct,
      sellingPrice: nextSale,
    };
    state.products[idx] = updated;

    if (priceChanged) {
      state.auditLogs.unshift(
        buildPriceAuditLog({
          product: updated,
          oldPurchasePrice: oldCost,
          newPurchasePrice: nextCost,
          oldSalePrice: oldSale,
          newSalePrice: nextSale,
          oldProfitPercentage: oldPct,
          newProfitPercentage: nextPct,
          reason,
          actor,
        })
      );
    } else {
      state.auditLogs.unshift(
        buildProductLifecycleAuditLog({
          product: updated,
          operationType: 'update',
          reason: reason || 'تحديث بيانات المنتج',
          actor,
        })
      );
    }
    writeInventoryApiState(state);
    res.json({ ok: true, product: updated });
  });

  app.delete('/api/products/:id', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'يرجى تمرير رمز مصادقة Firebase صالح أولاً.' });
      return;
    }
    const state = readInventoryApiState();
    if (actor.role !== 'super_admin' && actor.role !== 'admin') {
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية حذف المنتجات.' });
      return;
    }
    const target = state.products.find((p) => p.id === req.params.id);
    if (!target) {
      res.status(404).json({ ok: false, error: 'المنتج غير موجود.' });
      return;
    }
    state.products = state.products.filter((p) => p.id !== target.id);
    state.auditLogs.unshift(
      buildProductLifecycleAuditLog({
        product: target,
        operationType: 'delete',
        reason: String(req.body?.reason || 'حذف المنتج من المستودع'),
        actor,
      })
    );
    writeInventoryApiState(state);
    res.json({ ok: true, deletedId: target.id });
  });

  app.get('/api/products/:id/price-history', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'يرجى تمرير رمز مصادقة Firebase صالح أولاً.' });
      return;
    }
    if (!hasRoleAtLeast(actor.role, 'viewer')) {
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية عرض سجل أسعار المنتج.' });
      return;
    }
    const state = readInventoryApiState();
    const history = state.auditLogs.filter(
      (l) => l.entityId === req.params.id && l.operationType === 'price_change'
    );
    res.json({ ok: true, productId: req.params.id, history });
  });

  app.patch('/api/products/:id/stock', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'يرجى تمرير رمز مصادقة Firebase صالح أولاً.' });
      return;
    }
    const state = readInventoryApiState();
    if (actor.role !== 'super_admin' && actor.role !== 'admin') {
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية تعديل المخزون.' });
      return;
    }
    const idx = state.products.findIndex((p) => p.id === req.params.id);
    if (idx < 0) {
      res.status(404).json({ ok: false, error: 'المنتج غير موجود.' });
      return;
    }
    const nextQty = Number(req.body?.stockQty);
    if (!Number.isFinite(nextQty) || nextQty < 0) {
      res.status(400).json({ ok: false, error: 'الكمية غير صالحة.' });
      return;
    }
    const prev = state.products[idx];
    const updated: Product = {
      ...prev,
      stockQty: nextQty,
      stockAvailability: nextQty > 0 ? 'متوفر' : 'غير متوفر',
    };
    state.products[idx] = updated;
    state.auditLogs.unshift(
      buildInventoryAuditLog({
        product: updated,
        operationType: nextQty === 0 ? 'stock_reset' : nextQty >= prev.stockQty ? 'stock_added' : 'stock_deducted',
        oldQty: prev.stockQty,
        newQty: nextQty,
        reason: String(req.body?.reason || 'تحديث المخزون عبر API'),
        actor,
      })
    );
    writeInventoryApiState(state);
    res.json({ ok: true, product: updated });
  });

  app.post('/api/products/import/preview', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'يرجى تمرير رمز مصادقة Firebase صالح أولاً.' });
      return;
    }
    if (actor.role !== 'super_admin' && actor.role !== 'admin') {
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية استيراد ملفات Excel.' });
      return;
    }
    const fileName = String(req.body?.fileName || 'import.xlsx');
    const base64 = String(req.body?.base64 || '');
    if (!base64) {
      res.status(400).json({ ok: false, error: 'محتوى ملف Excel مفقود.' });
      return;
    }
    const nodeBuf = Buffer.from(base64, 'base64');
    const arrayBuf = nodeBuf.buffer.slice(nodeBuf.byteOffset, nodeBuf.byteOffset + nodeBuf.byteLength);
    const state = readInventoryApiState();
    const preview = parseAndValidateExcelBuffer(
      arrayBuf,
      fileName,
      state.products,
      state.suppliers
    );
    res.json({ ok: true, preview });
  });

  app.post('/api/products/import/execute', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'يرجى تمرير رمز مصادقة Firebase صالح أولاً.' });
      return;
    }
    const state = readInventoryApiState();
    if (actor.role !== 'super_admin' && actor.role !== 'admin') {
      res.status(403).json({ ok: false, error: 'لا تملك صلاحية تنفيذ استيراد Excel.' });
      return;
    }
    const rows = Array.isArray(req.body?.rows) ? (req.body.rows as ExcelImportPreviewRow[]) : [];
    const createMissingSuppliers = req.body?.createMissingSuppliers !== false;
    const duplicateStrategy = req.body?.duplicateStrategy === 'skip' ? 'skip' : 'update';
    if (rows.length === 0 || rows.some((r) => r.status === 'error')) {
      res.status(400).json({ ok: false, error: 'لا يمكن تنفيذ الاستيراد لوجود أخطاء أو صفوف فارغة.' });
      return;
    }

    let createdCount = 0;
    let updatedCount = 0;
    const supByName = new Map(state.suppliers.map((s) => [s.name.trim().toLowerCase(), s]));

    for (const row of rows) {
      let sup = supByName.get(row.supplierName.trim().toLowerCase());
      if (!sup && createMissingSuppliers && row.supplierName.trim()) {
        sup = {
          id: `sup-imp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          name: row.supplierName.trim(),
          companyName: row.supplierName.trim(),
          contactPerson: 'مسؤول المبيعات',
          phone: '',
          email: '',
          status: 'active',
          balance: 0,
          country: 'فلسطين',
          paymentTerm: 'credit',
          paymentDays: 30,
        };
        state.suppliers.unshift(sup);
        supByName.set(sup.name.toLowerCase(), sup);
        state.auditLogs.unshift(
          buildSupplierAuditLog({
            supplier: sup,
            operationType: 'create',
            reason: 'إنشاء مورد تلقائي أثناء استيراد Excel',
            actor,
          })
        );
      }

      if (row.existingProductId) {
        if (duplicateStrategy === 'skip') continue;
        const pIdx = state.products.findIndex((p) => p.id === row.existingProductId);
        if (pIdx >= 0) {
          const prev = state.products[pIdx];
          const updated: Product = {
            ...prev,
            supplierId: sup?.id || prev.supplierId,
            supplierName: sup?.name || row.supplierName,
            costPrice: row.purchasePrice,
            supplierPrice: row.purchasePrice,
            profitPercentage: row.profitPercentage,
            sellingPrice: row.sellingPrice,
            stockQty: prev.stockQty + row.quantity,
            warranty: row.warranty || prev.warranty,
          };
          state.products[pIdx] = updated;
          updatedCount += 1;
          state.auditLogs.unshift(
            buildProductLifecycleAuditLog({
              product: updated,
              operationType: 'excel_import',
              reason: 'تحديث منتج مكرر عبر استيراد Excel',
              actor,
            })
          );
          continue;
        }
      }

      const created: Product = {
        id: `prd-imp-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
        sku: `IMP-${row.rowNumber}-${Date.now().toString().slice(-4)}`,
        name: row.productName,
        category: row.category,
        brand: row.brand,
        model: row.model,
        costPrice: row.purchasePrice,
        supplierPrice: row.purchasePrice,
        profitPercentage: row.profitPercentage,
        sellingPrice: row.sellingPrice,
        stockQty: row.quantity,
        minLimit: 5,
        unit: row.category === 'panels' ? 'لوح' : row.category === 'batteries' ? 'بطارية' : 'جهاز',
        warranty: row.warranty || '5 سنوات',
        active: true,
        serialNumbers: [],
        supplierId: sup?.id,
        supplierName: sup?.name || row.supplierName,
        connectionType: 'هجين',
        stockAvailability: row.quantity > 0 ? 'متوفر' : 'غير متوفر',
      };
      state.products.unshift(created);
      createdCount += 1;
      state.auditLogs.unshift(
        buildProductLifecycleAuditLog({
          product: created,
          operationType: 'excel_import',
          reason: 'استيراد منتج جديد من ملف Excel',
          actor,
        })
      );
    }

    writeInventoryApiState(state);
    res.json({ ok: true, createdCount, updatedCount });
  });

  app.get('/api/audit-logs', async (req: Request, res: Response) => {
    const actor = await resolveApiActor(req);
    if (!actor.authenticated) {
      res.status(401).json({ ok: false, error: actor.error || 'يرجى تمرير رمز مصادقة Firebase صالح أولاً.' });
      return;
    }
    if (actor.role !== 'super_admin' && actor.role !== 'admin') {
      res.status(403).json({ ok: false, error: 'مركز التدقيق مخصص للمدراء فقط.' });
      return;
    }
    const state = readInventoryApiState();
    const entityType = String(req.query.entityType || '').trim();
    const operationType = String(req.query.operationType || '').trim();
    const entityId = String(req.query.entityId || '').trim();

    const logs = state.auditLogs.filter((l) => {
      if (actor.role !== 'super_admin' && (l.entityType === 'user' || l.entityType === 'security')) {
        return false;
      }
      if (entityType && l.entityType !== entityType) return false;
      if (operationType && l.operationType !== operationType) return false;
      if (entityId && l.entityId !== entityId) return false;
      return true;
    });
    res.json({ ok: true, logs });
  });

  return app;
}

export async function startServer() {
  const app = createApiApp();

  if (!isProduction) {
    app.use((req: Request, res: Response, next) => {
      if (req.path === '/' || req.path.endsWith('.html')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      }
      next();
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Rawafid ERP Server listening on http://0.0.0.0:${PORT}`);
  });
}

const isDirectEntry =
  typeof process.argv[1] === 'string' && path.resolve(process.argv[1]) === __filename;

if (isDirectEntry && process.env.RAWAFID_DISABLE_AUTO_LISTEN !== 'true') {
  startServer().catch((err) => {
    console.error('Failed to start Rawafid ERP server:', err);
    process.exit(1);
  });
}
