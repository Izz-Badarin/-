export type SolarQaCategory =
  | 'billing'
  | 'panels'
  | 'inverters'
  | 'batteries'
  | 'pricing'
  | 'savings'
  | 'maintenance'
  | 'warranty'
  | 'company';

export interface SolarQaEntry {
  id: string;
  category: SolarQaCategory;
  question: string;
  alternatives: string[];
  keywords: string[];
  answer: string;
}

export interface BillingRangeGuide {
  id: string;
  min: number;
  max: number;
  estimatedKwRange: string;
  typicalPanelsRange: string;
  recommendedSystemType: string;
  message: string;
}

export interface SmartKbMatchResult {
  entry: SolarQaEntry;
  score: number;
  matchType: 'exact' | 'alternative' | 'keywords';
}

export interface BillingRangeMatchResult {
  billIls: number;
  adjustedBillIls: number;
  range: BillingRangeGuide;
}

export const DEFAULT_LOCAL_FALLBACK_AR =
  'لم أجد إجابة دقيقة لهذا السؤال حالياً، يمكنك التواصل مع فريق الروافد وسنساعدك في دراسة حالتك بالتفصيل.';

export const DEFAULT_LOCAL_FALLBACK_EN =
  'I could not find an exact answer for this question right now. Please contact the Al-Rawafid Energy team and we will gladly study your case in detail.';

export const SOLAR_BILLING_RANGES: BillingRangeGuide[] = [
  {
    id: 'bill-range-100-300',
    min: 100,
    max: 300,
    estimatedKwRange: '3 – 5 كيلوواط (أحادي الطور 1 فاز)',
    typicalPanelsRange: '5 – 8 ألواح Jinko بقدرة 585W–720W',
    recommendedSystemType: 'نظام أحادي الطور (On-Grid أو هجين LV ببطارية 5–6.14 kWh عند الحاجة للنسخ الاحتياطي)',
    message:
      'للفواتير بين 100 و300 شيكل شهرياً يكفي عادة نظام 3–5 كيلوواط (1 فاز) مع احتساب +25% معامل أمان لتغطية الاستهلاك وتقليل الفاتورة، وإذا رغبت ببطارية احتياطية يتم اختيار بطارية جهد منخفض LV مناسبة للأحمال الأساسية.',
  },
  {
    id: 'bill-range-301-700',
    min: 301,
    max: 700,
    estimatedKwRange: '5 – 8 كيلوواط (أحادي أو ثلاثي الطور حسب الاشتراك)',
    typicalPanelsRange: '9 – 14 لوح Jinko N-Type',
    recommendedSystemType: 'نظام هجين أو On-Grid (مع بطاريات LV مثل 6.14–16 kWh أو HV حسب حجم الانفرتر)',
    message:
      'للفواتير بين 301 و700 شيكل شهرياً (مثل فاتورة 500 شيكل التي تُصمَّم بزيادة +25% لتغطي ما يعادل 625 شيكل)، يُنصح غالباً بمنظومة 5–8 كيلوواط بـ 9 إلى 14 لوحاً شمسياً، مع تحديد بطارية LV للأنظمة 1 فاز الصغيرة أو HV عند الانتقال لقدرات أعلى.',
  },
  {
    id: 'bill-range-701-1500',
    min: 701,
    max: 1500,
    estimatedKwRange: '10 – 15 كيلوواط (ثلاثي الطور 3 فاز)',
    typicalPanelsRange: '16 – 24 لوح Jinko N-Type',
    recommendedSystemType: 'نظام ثلاثي الطور 3 فاز Deye 12kW–15kW (مع بطاريات High Voltage عند الرغبة بالتخزين الليلي)',
    message:
      'للفواتير بين 701 و1500 شيكل شهرياً (مثل فاتورة 1000 شيكل ← تصميم +25% على 1250 شيكل)، يُقترح غالباً نظام ثلاثي الطور بقدرة 10–15 كيلوواط وبعدد 16 إلى 24 لوحاً شمسياً مع انفرتر Deye ثلاثي الطور وبطاريات جهد عالٍ HV (وحدات 5kWh + BMS) في حال النظام الهجين.',
  },
  {
    id: 'bill-range-1501-5000',
    min: 1501,
    max: 5000,
    estimatedKwRange: '18 – 50 كيلوواط (ثلاثي الطور تجاري / منازل كبيرة)',
    typicalPanelsRange: '28 – 80 لوح Jinko N-Type',
    recommendedSystemType: 'نظام ثلاثي الطور 3 فاز عالية القدرة Deye 20kW–50kW + بطاريات HV داخل خزانات تخزين',
    message:
      'للفواتير بين 1501 و5000 شيكل شهرياً، يلزم عادة نظام ثلاثي الطور بقدرة 18 إلى 50 كيلوواط (مع +25% معامل تغطية إضافي) وانفرتر Deye ثلاثي الطور أو ربط متوازٍ، وفي الأنظمة الهجينة تُستخدم وحدات بطاريات High Voltage سعة 5kWh متصلة على التوالي مع BMS وخزانة تخزين.',
  },
];

const ARABIC_INDIC_MAP = '٠١٢٣٤٥٦٧٨٩';
const EASTERN_ARABIC_MAP = '۰۱۲۳۴۵۶۷۸۹';

const ARABIC_STOPWORDS = new Set([
  'ما',
  'هل',
  'في',
  'من',
  'على',
  'عن',
  'مع',
  'الي',
  'الى',
  'او',
  'ام',
  'كم',
  'كيف',
  'لماذا',
  'متي',
  'اين',
  'شو',
  'ايش',
  'ليش',
  'ليه',
  'هو',
  'هي',
  'هم',
  'ان',
  'هذا',
  'هذه',
  'ذلك',
  'التي',
  'الذي',
  'يتم',
  'يمكن',
  'عندي',
  'لديكم',
  'عندكم',
]);

const COLLOQUIAL_SYNONYMS: Record<string, string[]> = {
  تشتغل: ['تعمل', 'تنتج'],
  بتشتغل: ['تعمل', 'تنتج'],
  يشتغل: ['يعمل', 'انقطاع'],
  بيشتغل: ['يعمل', 'انقطاع'],
  شغال: ['يعمل'],
  بتنطفي: ['تنطفي', 'انقطاع'],
  بتفصل: ['يفصل', 'انقطاع'],
  تقطع: ['انقطاع'],
  بتقطع: ['انقطاع'],
  قطعت: ['انقطاع'],
  القطع: ['انقطاع'],
  كهربا: ['كهرباء'],
  كهربه: ['كهرباء'],
  غسيل: ['تنظيف', 'صيانه'],
  تنضيف: ['تنظيف', 'صيانه'],
  ينضف: ['تنظيف', 'صيانه'],
  صيانه: ['تنظيف', 'فحص', 'دوريه'],
  صيانتها: ['صيانه', 'تنظيف', 'فحص'],
  يكلف: ['تكلفه', 'سعر'],
  بتكلف: ['تكلفه', 'سعر'],
  تكلف: ['تكلفه', 'سعر'],
  تكلفه: ['سعر', 'يكلف'],
  سعر: ['تكلفه', 'يكلف'],
  حقها: ['سعر', 'تكلفه'],
  سعرها: ['سعر', 'تكلفه'],
  بدي: ['احتاج', 'اريد'],
  ابغي: ['احتاج', 'اريد'],
  عايز: ['احتاج', 'اريد'],
  ليش: ['لماذا'],
  ليه: ['لماذا'],
  شو: ['ما', 'فرق', 'معني'],
  يعني: ['معني', 'مفهوم', 'فرق'],
  قديش: ['كم', 'سعر'],
  بطاريه: ['بطاريات'],
  بطاريتين: ['بطاريات'],
  لوحين: ['الواح', 'لوح'],
  الالواح: ['الواح', 'لوح'],
  للالواح: ['الواح', 'لوح'],
  للبطاريات: ['بطاريات', 'بطاريه'],
  للبطاريه: ['بطاريات', 'بطاريه'],
  للنظام: ['نظام'],
  النظام: ['نظام'],
  الكهرباء: ['كهرباء'],
  الشتاء: ['شتاء'],
  بالشتاء: ['شتاء'],
  بالشتا: ['شتاء'],
  الشتا: ['شتاء'],
  بالغيم: ['غيم', 'غيوم'],
  والغيم: ['غيم', 'غيوم'],
  الغيوم: ['غيوم', 'غيم'],
  للمنزل: ['منزل'],
  المنزل: ['منزل'],
  للبيت: ['منزل', 'بيت'],
  البيت: ['منزل', 'بيت'],
  الوفور: ['توفير'],
  التوفير: ['توفير'],
  الصيانه: ['صيانه', 'تنظيف', 'فحص'],
  الكفاله: ['كفاله', 'ضمان'],
  الضمان: ['ضمان', 'كفاله'],
};

const KEYWORD_ROOT_GROUP: Record<string, string> = {
  لوح: 'panel_noun',
  الواح: 'panel_noun',
  بطاريه: 'battery_noun',
  بطاريات: 'battery_noun',
  غيم: 'cloud_noun',
  غيوم: 'cloud_noun',
  انفرتر: 'inverter_noun',
  انفرترات: 'inverter_noun',
};

const HIGH_SIGNAL_KEYWORDS = new Set([
  'صيانه',
  'تنظيف',
  'فحص',
  'وقائي',
  'دوريه',
  'كفاله',
  'ضمان',
  'سعر',
  'تكلفه',
  'يكلف',
  'شتاء',
  'انقطاع',
  'تواصل',
  'واتساب',
  'بms',
  'bms',
  'ups',
  'overload',
  'wifi',
  'واي فاي',
]);

export function normalizeArabic(text: string): string {
  if (!text) return '';
  return String(text)
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC_MAP.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(EASTERN_ARABIC_MAP.indexOf(d)))
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    // Strip Arabic punctuation inside \u0600-\u06FF (، ؛ ؟ ٪ ٫ ٬ ۔) explicitly
    .replace(/[\u060C\u061B\u061F\u066A-\u066D\u06D4]/g, ' ')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\u0621-\u064Aa-z0-9\s]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeNormalized(normText: string): string[] {
  return normText
    .split(' ')
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

function stripLightArabicPrefix(tok: string): string[] {
  const variants = [tok];
  // Strip single leading proclitics (و ف ب ل ك) only when base remains >= 3 chars
  if (tok.length >= 5 && /^[وفبلك]/.test(tok)) {
    variants.push(tok.slice(1));
  }
  const current = [...variants];
  for (const v of current) {
    if (v.length >= 5 && v.startsWith('ال')) {
      variants.push(v.slice(2));
    }
  }
  return variants;
}

function buildExpandedQueryTokens(normQ: string): {
  rawTokens: string[];
  expandedSet: Set<string>;
} {
  const rawTokens = tokenizeNormalized(normQ);
  const expandedSet = new Set<string>(rawTokens);
  for (const tok of rawTokens) {
    for (const v of stripLightArabicPrefix(tok)) {
      expandedSet.add(v);
      const syns = COLLOQUIAL_SYNONYMS[v];
      if (syns) {
        for (const s of syns) expandedSet.add(s);
      }
    }
    const directSyns = COLLOQUIAL_SYNONYMS[tok];
    if (directSyns) {
      for (const s of directSyns) expandedSet.add(s);
    }
  }
  return { rawTokens, expandedSet };
}

export function matchBillingRange(question: string): BillingRangeMatchResult | null {
  const norm = normalizeArabic(question);
  const hasBillingCue =
    /(فاتور|شهري|استهلاك|شيكل|شاقل|ils|نظام مناسب|كم لوح|كم كيلو|قديش|بدي نظام)/.test(norm);
  if (!hasBillingCue) return null;

  const explicitBillMatch =
    norm.match(/(?:فاتور[تيه]*|استهلاك[يكهم]*|بحدود|قيمتها|قيمه)\s*(?:ب|حوالي|تقريبا)?\s*(\d{3,4})/) ||
    norm.match(/(\d{3,4})\s*(?:شيكل|شاقل|nis|ils)/);

  const num = explicitBillMatch ? Number(explicitBillMatch[1]) : 0;
  if (!num || num < 100 || num > 5000) return null;

  const range =
    SOLAR_BILLING_RANGES.find((r) => num >= r.min && num <= r.max) ||
    (num > 5000 ? SOLAR_BILLING_RANGES[SOLAR_BILLING_RANGES.length - 1] : null);
  if (!range) return null;

  return {
    billIls: num,
    adjustedBillIls: Math.round(num * 1.25),
    range,
  };
}

export function findBestMatch(
  userQuestion: string,
  knowledgeBase: SolarQaEntry[] = SOLAR_KNOWLEDGE_QA_DATASET
): SmartKbMatchResult | null {
  const normQ = normalizeArabic(userQuestion);
  if (!normQ || normQ.length < 2) return null;

  const { rawTokens: qTokens, expandedSet: qTokenSet } = buildExpandedQueryTokens(normQ);
  const contentQTokenCount = qTokens.filter((t) => !ARABIC_STOPWORDS.has(t)).length;
  if (contentQTokenCount === 0 && qTokens.length <= 2) return null;

  const expandedNormQ = Array.from(qTokenSet).join(' ');

  let bestEntry: SolarQaEntry | null = null;
  let bestScore = 0;
  let bestMatchType: SmartKbMatchResult['matchType'] = 'keywords';

  for (const item of knowledgeBase) {
    let score = 0;
    let matchType: SmartKbMatchResult['matchType'] = 'keywords';
    const normMain = normalizeArabic(item.question);

    // 1. Exact or strong substring Match on main question
    if (normQ === normMain) {
      score += 100;
      matchType = 'exact';
    } else if (normQ.length >= 8 && (normMain.includes(normQ) || normQ.includes(normMain))) {
      score += 45;
      matchType = 'alternative';
    }

    // 2. Alternatives Match (+22 / +35 / +80)
    let matchedAlternative = false;
    for (const alt of item.alternatives) {
      const normAlt = normalizeArabic(alt);
      if (!normAlt) continue;
      if (normQ === normAlt) {
        score += 80;
        matchedAlternative = true;
        matchType = 'alternative';
        break;
      }
      if (normAlt.length >= 4 && (normQ.includes(normAlt) || normAlt.includes(normQ))) {
        score += 35;
        matchedAlternative = true;
        if (matchType !== 'exact') matchType = 'alternative';
        continue;
      }
      const altTokens = tokenizeNormalized(normAlt).filter((t) => !ARABIC_STOPWORDS.has(t));
      if (altTokens.length >= 2) {
        const hits = altTokens.filter((t) => qTokenSet.has(t)).length;
        const ratio = hits / altTokens.length;
        if (hits >= 2 && ratio >= 0.65) {
          score += 22;
          matchedAlternative = true;
          if (matchType !== 'exact') matchType = 'alternative';
        }
      }
    }

    // Bonus for close content-token overlap with main question
    const mainContentTokens = tokenizeNormalized(normMain).filter(
      (t) => !ARABIC_STOPWORDS.has(t)
    );
    const mainHits = mainContentTokens.filter((t) => qTokenSet.has(t)).length;
    if (!matchedAlternative && matchType === 'keywords' && mainContentTokens.length >= 2) {
      if (mainHits >= 3 && mainHits / mainContentTokens.length >= 0.55) {
        score += 25;
        matchType = 'alternative';
      } else if (mainHits >= 2 && mainHits / mainContentTokens.length >= 0.5) {
        score += 12;
      }
    }

    // 3. Keywords Match (deduplicating singular/plural noun groups so one query noun can't double-score)
    let kwHits = 0;
    const seenKws = new Set<string>();
    const normQNoAl = normQ.replace(/\bال/g, '');
    for (const rawKw of item.keywords) {
      const normKw = normalizeArabic(rawKw);
      const dedupKey = KEYWORD_ROOT_GROUP[normKw] || normKw;
      if (!normKw || seenKws.has(dedupKey)) continue;
      const normKwNoAl = normKw.replace(/\bال/g, '');
      let hit = false;
      if (normKw.includes(' ')) {
        if (
          normQ.includes(normKw) ||
          expandedNormQ.includes(normKw) ||
          (normKwNoAl.length >= 4 && normQNoAl.includes(normKwNoAl))
        ) {
          seenKws.add(dedupKey);
          score += HIGH_SIGNAL_KEYWORDS.has(normKw) ? 16 : 14;
          kwHits += 1;
          hit = true;
        }
      } else if (
        qTokenSet.has(normKw) ||
        (normKwNoAl.length >= 3 && qTokenSet.has(normKwNoAl)) ||
        (normKw.length >= 4 && normQ.includes(normKw)) ||
        (normKwNoAl.length >= 4 && normQNoAl.includes(normKwNoAl))
      ) {
        seenKws.add(dedupKey);
        if (ARABIC_STOPWORDS.has(normKw)) {
          score += 3;
        } else {
          score += HIGH_SIGNAL_KEYWORDS.has(normKw) ? 14 : 10;
          kwHits += 1;
        }
        hit = true;
      }
      void hit;
    }

    // Disambiguate ties toward entries with stronger main-question & keyword overlap
    const finalScore = score + Math.min(5, kwHits) + Math.min(4, mainHits);

    if (finalScore > bestScore) {
      bestScore = finalScore;
      bestEntry = item;
      bestMatchType = matchType;
    }
  }

  if (!bestEntry || bestScore < 20) {
    return null;
  }

  return {
    entry: bestEntry,
    score: bestScore,
    matchType: bestMatchType,
  };
}

export interface FuzzyKbSuggestion {
  entry: SolarQaEntry;
  matchedKeyword: string;
  similarity: number;
}

export interface UnclearQueryAnalysis {
  isUnclear: boolean;
  hasGibberishTokens: boolean;
  understoodKeywords: string[];
  suggestions: FuzzyKbSuggestion[];
}

const KEYBOARD_ROWS = [
  'ضصثقفغعهخحجد',
  'شسيبلاتنمكط',
  'ئءؤرلاىةوزظ',
  'qwertyuiop',
  'asdfghjkl',
  'zxcvbnm',
];

const EXTRA_KNOWN_WORDS = new Set([
  'solar', 'pv', 'kwh', 'kw', 'watt', 'watts', 'inverter', 'inverters',
  'panel', 'panels', 'battery', 'batteries', 'phase', 'hybrid', 'ongrid',
  'offgrid', 'deye', 'jinko', 'lv', 'hv', 'bill', 'cost', 'price', 'savings',
  'warranty', 'maintenance', 'roof', 'winter', 'summer', 'backup', 'night',
  'day', 'system', 'summarize', 'explain', 'why', 'how', 'what', 'much',
  'for', 'the', 'and', 'my', 'you', 'pick', 'picked', 'selected', 'hello',
  'hi', 'hey', 'thanks', 'thank', 'load', 'sizing', 'selection', 'bank',
  'lithium', 'current', 'consumption', 'calculate', 'monthly', 'daily',
  'مرحبا', 'اهلا', 'هلا', 'السلام', 'عليكم', 'صباح', 'مساء', 'الخير',
  'شكرا', 'يعطيك', 'العافيه', 'عافيه', 'كيفك', 'حالك', 'ممكن', 'اريد',
  'بدي', 'عندي', 'عايز', 'ابغي', 'منزل', 'بيت', 'شقه', 'محل', 'شركه',
  'مصنع', 'مزرعه', 'بير', 'سخان', 'مكيف', 'ثلاجه', 'عاصمه', 'فرنسا',
]);

let cachedSolarVocab: Set<string> | null = null;
let cachedFuzzyKeywords: Array<{ normKw: string; rawKw: string; entry: SolarQaEntry }> | null = null;

function ensureFuzzyIndexes(knowledgeBase: SolarQaEntry[]) {
  if (cachedSolarVocab && cachedFuzzyKeywords) {
    return { vocab: cachedSolarVocab, kwIndex: cachedFuzzyKeywords };
  }
  const vocab = new Set<string>(EXTRA_KNOWN_WORDS);
  for (const sw of ARABIC_STOPWORDS) vocab.add(sw);
  for (const k of Object.keys(COLLOQUIAL_SYNONYMS)) vocab.add(k);

  const kwIndex: Array<{ normKw: string; rawKw: string; entry: SolarQaEntry }> = [];
  for (const item of knowledgeBase) {
    for (const src of [item.question, ...item.alternatives, item.answer, ...item.keywords]) {
      for (const tok of tokenizeNormalized(normalizeArabic(src))) {
        vocab.add(tok);
        for (const v of stripLightArabicPrefix(tok)) vocab.add(v);
      }
    }
    for (const rawKw of item.keywords) {
      const normKw = normalizeArabic(rawKw);
      if (normKw.length >= 2 && !ARABIC_STOPWORDS.has(normKw)) {
        kwIndex.push({ normKw, rawKw, entry: item });
      }
    }
  }
  cachedSolarVocab = vocab;
  cachedFuzzyKeywords = kwIndex;
  return { vocab, kwIndex };
}

function diceBigramSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const bigramsA = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i++) {
    const bg = a.slice(i, i + 2);
    bigramsA.set(bg, (bigramsA.get(bg) || 0) + 1);
  }
  let intersection = 0;
  for (let i = 0; i < b.length - 1; i++) {
    const bg = b.slice(i, i + 2);
    const cnt = bigramsA.get(bg) || 0;
    if (cnt > 0) {
      intersection += 1;
      bigramsA.set(bg, cnt - 1);
    }
  }
  return (2 * intersection) / (a.length - 1 + (b.length - 1));
}

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

function isKeyboardRowMash(tok: string): boolean {
  if (tok.length < 4) return false;
  for (const row of KEYBOARD_ROWS) {
    let inRow = 0;
    for (const ch of tok) {
      if (row.includes(ch)) inRow += 1;
    }
    if (inRow / tok.length >= 0.82) {
      return true;
    }
  }
  return false;
}

function isGibberishToken(tok: string, vocab: Set<string>): boolean {
  if (!tok || /^\d+$/.test(tok)) return false;
  const variants = stripLightArabicPrefix(tok);
  for (const v of variants) {
    if (vocab.has(v)) return false;
    const syns = COLLOQUIAL_SYNONYMS[v];
    if (syns && syns.some((s) => vocab.has(s))) return false;
  }
  if (/(.)\1{2,}/.test(tok)) return true;
  if (tok.length >= 4 && /(..)\1{1,}/.test(tok)) return true;
  if (isKeyboardRowMash(tok)) return true;
  // Single long random unknown word (>= 6 chars) with very low unique-char diversity
  const uniqueChars = new Set(tok.split('')).size;
  if (tok.length >= 6 && uniqueChars <= Math.ceil(tok.length * 0.45)) return true;
  if (tok.length >= 7 && !/[اوي]/.test(tok)) return true;
  return false;
}

export function analyzeUnclearOrFuzzySolarQuery(
  userQuestion: string,
  knowledgeBase: SolarQaEntry[] = SOLAR_KNOWLEDGE_QA_DATASET
): UnclearQueryAnalysis {
  const { vocab, kwIndex } = ensureFuzzyIndexes(knowledgeBase);
  const normQ = normalizeArabic(userQuestion);
  if (!normQ) {
    return {
      isUnclear: true,
      hasGibberishTokens: true,
      understoodKeywords: [],
      suggestions: [],
    };
  }

  const { rawTokens, expandedSet } = buildExpandedQueryTokens(normQ);
  const gibberishCount = rawTokens.filter((t) => isGibberishToken(t, vocab)).length;
  const knownCount = rawTokens.filter((t) => {
    for (const v of stripLightArabicPrefix(t)) {
      if (vocab.has(v)) return true;
    }
    return false;
  }).length;

  // Match partial / typo keywords via exact, substring, Dice bigram & edit distance
  const entryBestMap = new Map<string, FuzzyKbSuggestion & { rankScore: number }>();
  const understoodKeywordsSet = new Set<string>();

  for (const tok of Array.from(expandedSet)) {
    if (tok.length < 2 || ARABIC_STOPWORDS.has(tok) || /^\d+$/.test(tok)) continue;
    const tokIsMash = isKeyboardRowMash(tok);

    for (const kwItem of kwIndex) {
      const kw = kwItem.normKw;
      if (kw.includes(' ')) continue;
      let sim = 0;

      if (tok === kw) {
        sim = 1;
      } else if (!tokIsMash && tok.length >= 3 && kw.length >= 3 && (kw.includes(tok) || tok.includes(kw))) {
        const minLen = Math.min(tok.length, kw.length);
        const maxLen = Math.max(tok.length, kw.length);
        if (minLen / maxLen >= 0.55) {
          sim = 0.84;
        }
      } else if (!tokIsMash && tok.length >= 3 && kw.length >= 3) {
        const dist = levenshteinDistance(tok, kw);
        const maxLen = Math.max(tok.length, kw.length);
        const editSim = 1 - dist / maxLen;
        const dice = diceBigramSimilarity(tok, kw);
        const combined = Math.max(editSim, dice);
        if (combined >= 0.65 && (dist <= 2 || dice >= 0.68)) {
          sim = Number(combined.toFixed(2));
        }
      }

      if (sim >= 0.65) {
        understoodKeywordsSet.add(kwItem.rawKw);
        const inMainQuestion = normalizeArabic(kwItem.entry.question).includes(kw) ? 0.08 : 0;
        const rankScore = sim + inMainQuestion;
        const prev = entryBestMap.get(kwItem.entry.id);
        if (!prev || rankScore > prev.rankScore) {
          entryBestMap.set(kwItem.entry.id, {
            entry: kwItem.entry,
            matchedKeyword: kwItem.rawKw,
            similarity: sim,
            rankScore,
          });
        }
      }
    }
  }

  const suggestions = Array.from(entryBestMap.values())
    .sort((a, b) => b.rankScore - a.rankScore)
    .slice(0, 3)
    .map(({ entry, matchedKeyword, similarity }) => ({
      entry,
      matchedKeyword,
      similarity,
    }));

  const hasGibberishTokens =
    gibberishCount > 0 ||
    (rawTokens.length === 1 && rawTokens[0].length >= 4 && knownCount === 0 && suggestions.length === 0);

  const isUnclear =
    hasGibberishTokens &&
    (knownCount === 0 || gibberishCount >= knownCount || suggestions.length === 0);

  return {
    isUnclear,
    hasGibberishTokens,
    understoodKeywords: Array.from(understoodKeywordsSet).slice(0, 5),
    suggestions,
  };
}

export const SOLAR_KNOWLEDGE_QA_DATASET: SolarQaEntry[] = [
  // ===================================================================
  // 1. الفواتير والاستهلاك (Billing & Consumption) — 20 سؤالاً
  // ===================================================================
  {
    id: 'bill-01',
    category: 'billing',
    question: 'لماذا تضيفون 25% على قيمة الفاتورة في الحساب؟',
    alternatives: [
      'ليش بتزيدو 25 بالمية على الفاتورة',
      'معامل 25% في الحاسبة',
      'دخلت فاتورة 500 طلع 625',
      'لماذا الفاتورة المستهدفة أعلى بربع',
    ],
    keywords: ['25', 'زيادة', 'فاتورة', 'معامل', 'تغطية', '625', '500'],
    answer:
      'نضيف نسبة +25% على قيمة الفاتورة الشهرية (مثلاً فاتورة 500 شيكل تُحسب على أساس تغطية تعادل 625 شيكل) لتعويض الفواقد الواقعية الناتجة عن حرارة الصيف، الغبار، كفاءة التحويل، وتغيّر الإنتاج في الشتاء، إضافة إلى توفير هامش أمان لنمو استهلاكك المستقبلي.',
  },
  {
    id: 'bill-02',
    category: 'billing',
    question: 'فاتورتي 300 شيكل ما النظام المناسب لي؟',
    alternatives: [
      'عندي فاتورة 300 شيكل',
      'استهلاكي 300 شيكل شهريا شو بركب',
      'كم كيلو لفاتورة 300',
    ],
    keywords: ['300', 'شيكل', 'فاتورة', 'نظام', 'منزل'],
    answer:
      'لفاتورة شهرية بحدود 300 شيكل (وبعد إضافة +25% يصبح الهدف التصميمي نحو 375 شيكل)، يناسبها غالباً نظام أحادي الطور بقدرة 3 إلى 4 كيلوواط (نحو 5 إلى 7 ألواح Jinko). وفي حال اختيار نظام هجين، تكفي بطارية جهد منخفض LV واحدة لتغطية الأحمال الليلية الأساسية.',
  },
  {
    id: 'bill-03',
    category: 'billing',
    question: 'فاتورتي 500 شيكل ما النظام المناسب لي؟',
    alternatives: [
      'فاتورتي 500 شيكل',
      'كم لوح لفاتورة 500 شيكل',
      'بدي نظام لفاتورة 500',
      'تغطية 625 شيكل لفاتورة 500',
    ],
    keywords: ['500', '625', 'شيكل', 'فاتورة', 'نظام', 'ألواح'],
    answer:
      'لفاتورة 500 شيكل شهرياً يُعتمد التصميم بزيادة +25% لتغطية إنتاجية تعادل 625 شيكل شهرياً (نحو 1040–1080 كيلوواط ساعة/شهر حسب التعرفة)، ما يتطلب عادة منظومة بقدرة تقارب 6 إلى 8 كيلوواط مع 9 إلى 12 لوح Jinko وانفرتر Deye مناسب.',
  },
  {
    id: 'bill-04',
    category: 'billing',
    question: 'فاتورتي 700 شيكل ما النظام المقترح؟',
    alternatives: [
      'عندي فاتورة 700 شيكل',
      'استهلاكي 700 شيكل بالشهر',
      'شو النظام المناسب لفاتورة 700',
    ],
    keywords: ['700', 'شيكل', 'فاتورة', 'نظام', 'تغطية'],
    answer:
      'لفاتورة بحدود 700 شيكل شهرياً (تصميم +25% يعادل نحو 875 شيكل)، يُنصح غالباً بمنظومة بقدرة 8 إلى 10 كيلوواط مع نحو 12 إلى 16 لوحاً شمسياً، مع تقييم اشتراك الكهرباء هل هو 1 فاز أم 3 فاز قبل اعتماد الانفرتر النهائي.',
  },
  {
    id: 'bill-05',
    category: 'billing',
    question: 'فاتورتي 1000 شيكل ما النظام المناسب؟',
    alternatives: [
      'فاتورتي 1000 شيكل شو النظام المناسب',
      'كم كيلو لفاتورة 1000 شيكل',
      'عندي فاتورة ألف شيكل',
    ],
    keywords: ['1000', 'ألف', 'شيكل', 'فاتورة', 'نظام'],
    answer:
      'لفاتورة تقارب 1000 شيكل شهرياً (تصميم +25% يرفع هدف التغطية إلى ما يعادل 1250 شيكل)، يتم عادة اقتراح منظومة ثلاثية الطور (3 فاز) بقدرة تقارب 10 إلى 14 كيلوواط، مع انفرتر Deye ثلاثي الطور، وإذا كان النظام هجيناً تُربط بطاريات الجهد العالي HV وفق استهلاك الليل.',
  },
  {
    id: 'bill-06',
    category: 'billing',
    question: 'فاتورتي 1500 شيكل ما النظام المطلوب؟',
    alternatives: [
      'عندي فاتورة 1500 شيكل',
      'شو يلزمني لفاتورة 1500',
      'كم كيلو لفاتورة 1500 شيكل',
    ],
    keywords: ['1500', 'شيكل', 'فاتورة', 'ثلاثي', 'فاز'],
    answer:
      'لفاتورة 1500 شيكل شهرياً (هدف تغطية +25% يعادل ~1875 شيكل)، يُوصى بمنظومة ثلاثية الطور بقدرة تتراوح بين 15 و18 كيلوواط (22 إلى 28 لوح Jinko)، مع انفرتر Deye 15kW أو 20kW 3 فاز وبطاريات HV عند طلب التخزين الليلي.',
  },
  {
    id: 'bill-07',
    category: 'billing',
    question: 'فاتورتي بين 2000 و3000 شيكل ما النظام المناسب؟',
    alternatives: [
      'فاتورتي 2000 شيكل',
      'فاتورتي 2500 شيكل',
      'فاتورتي 3000 شيكل',
      'استهلاك فيلا أو محل تجاري كبير',
    ],
    keywords: ['2000', '2500', '3000', 'فيلا', 'تجاري', 'فاتورة'],
    answer:
      'الفواتير بين 2000 و3000 شيكل شهرياً تناسبها غالباً أنظمة ثلاثية الطور بقدرات 20 إلى 35 كيلوواط شاملة هامش الـ +25%، مع 32 إلى 55 لوحاً شمسياً وانفرتر Deye 20kW–30kW، وبنك بطاريات High Voltage داخل خزانة تخزين في الأنظمة الهجينة.',
  },
  {
    id: 'bill-08',
    category: 'billing',
    question: 'كيف أحسب استهلاكي بالكيلوواط ساعة من قيمة الفاتورة؟',
    alternatives: [
      'كيف أعرف كم كيلوواط أستهلك',
      'تحويل الفاتورة من شيكل إلى كيلوواط',
      'كم سعر الكيلوواط في فلسطين',
    ],
    keywords: ['حساب', 'كيلوواط', 'kwh', 'فاتورة', 'تحويل', 'تعرفة', 'سعر'],
    answer:
      'لمعرفة الاستهلاك الشهري بالكيلوواط ساعة (kWh)، نقسم قيمة الفاتورة الشهرية على سعر الكيلوواط ساعة المحلي (متوسط 0.58–0.65 شيكل حسب الشريحة)، ثم نضيف معامل الـ +25% في الحاسبة لنصل إلى القدرة الشمسية الدقيقة.',
  },
  {
    id: 'bill-09',
    category: 'billing',
    question: 'هل يختلف الحساب في ساعة الكهرباء الدفع المسبق (الكرْت)؟',
    alternatives: [
      'عندي ساعة كرت دفع مسبق',
      'كيف أركب طاقة شمسية على عداد كرت',
      'هل يعمل النظام مع ساعة الدفع المسبق',
    ],
    keywords: ['كرت', 'دفع مسبق', 'ساعة', 'عداد', 'كهرباء'],
    answer:
      'نعم يعمل النظام بكفاءة مع ساعات الدفع المسبق؛ حيث نعتمد على معدل شحنك الشهري (مثلاً شحن 600 أو 1000 شيكل شهرياً) لحساب الاستهلاك، مع مراعاة استخدام الهجين أو ضبط عدم التصدير (Zero Export) وفق تعليمات شركة التوزيع إذا لزم الأمر.',
  },
  {
    id: 'bill-10',
    category: 'billing',
    question: 'ماذا يحدث لفائض الكهرباء الذي تنتجه الألواح نهاراً؟',
    alternatives: [
      'وين بروح الفائض بالنهار',
      'تصدير الفائض لشركة الكهرباء',
      'تدوير الفائض على العداد',
    ],
    keywords: ['فائض', 'تصدير', 'تدوير', 'نهار', 'شبكة', 'عداد'],
    answer:
      'في النظام الهجين يذهب الفائض النهاري أولاً لشحن البطاريات لاستخدامها ليلاً، وبعد امتلاء البطاريات يمكن تصديره للشبكة (بوجود اتفاقية صافي قياس) أو تفعيل خاصية عدم التصدير Zero Export لتغذية أحمالك فقط.',
  },
  {
    id: 'bill-11',
    category: 'billing',
    question: 'لماذا قد تبقى فاتورة كهرباء صغيرة رغم تركيب الطاقة الشمسية؟',
    alternatives: [
      'ليش ضل علي فاتورة بسيطة',
      'رسوم العداد الثابتة',
      'هل الفاتورة تصبح صفر تماماً',
    ],
    keywords: ['رسوم', 'ثابتة', 'فاتورة', 'صفر', 'متبقي'],
    answer:
      'حتى عند تغطية 100% من استهلاكك بالطاقة الشمسية، تفرض شركات التوزيع رسوم اشتراك ثابتة أو بدلات خدمة شهرية لا تُلغى، كما أن زيادة الأحمال الليلية في الشتاء قد تستهلك جزءاً من الشبكة عند عدم كفاية البطاريات.',
  },
  {
    id: 'bill-12',
    category: 'billing',
    question: 'كيف يؤثر الاستهلاك الليلي مقارنة بالنهاري على حجم النظام؟',
    alternatives: [
      'فرق الاستهلاك النهاري عن الليلي',
      'معظم استهلاكي بالليل شو أعمل',
      'تقسيم الحمل نهار وليل',
    ],
    keywords: ['ليلي', 'نهاري', 'توزيع', 'استهلاك', 'أحمال'],
    answer:
      'الاستهلاك النهاري يُغطى مباشرة من الألواح بأقل كلفة، بينما الاستهلاك الليلي المرتفع يتطلب بطاريات تخزين أكبر في الأنظمة الهجينة أو اتفاقية مقاصة شبكية (Net Metering) في الأنظمة المتصلة بالشبكة، ولذلك نطلب توزيع الاستهلاك النهاري/الليلي في الحاسبة.',
  },
  {
    id: 'bill-13',
    category: 'billing',
    question: 'أيهما أدق: إدخال الفاتورة بالشيكل أم قراءة الكيلوواط ساعة kWh؟',
    alternatives: [
      'أدخل شيكل ولا كيلوواط في الحاسبة',
      'عندنا أكثر من شريحة كهرباء',
    ],
    keywords: ['دقيق', 'شيكل', 'kwh', 'حاسبة', 'قراءة'],
    answer:
      'إدخال استهلاك الكيلوواط ساعة الشهري مباشرة (kWh) هو الأدق هندسياً لأنه يتجاهل اختلاف الشرائح والرسوم الثابتة، لكن إدخال الفاتورة بالشيكل يعطي نتيجة دقيقة جداً أيضاً عند ضبط سعر الكيلوواط الصحيح لمنطقتك.',
  },
  {
    id: 'bill-14',
    category: 'billing',
    question: 'لماذا ترتفع فاتورة الصيف والشتاء وكيف توازنها الطاقة الشمسية؟',
    alternatives: [
      'فاتورتي بالصيف أعلى عشان المكيفات',
      'فاتورة الشتاء أعلى عشان التدفئة',
    ],
    keywords: ['صيف', 'شتاء', 'مكيف', 'تدفئة', 'توازن', 'موسمي'],
    answer:
      'في الصيف يزداد استهلاك المكيفات لكن إنتاج الشمس يكون في ذروته، مما يعوّض الزيادة ممتازاً. أما في الشتاء فيقل الإشعاع الشمسي وتزيد التدفئة، لذلك نضيف معامل الأمان +25% ونصمم الألواح والبطاريات بناءً على متوسط الاستهلاك السنوي الأعلى.',
  },
  {
    id: 'bill-15',
    category: 'billing',
    question: 'هل يمكنني تغطية شحن سيارة كهربائية من النظام الشمسي؟',
    alternatives: [
      'عندي سيارة كهرباء بدي أشحنها على الشمس',
      'إضافة شاحن EV للمنظومة',
    ],
    keywords: ['سيارة', 'كهربائية', 'شاحن', 'ev', 'شحن'],
    answer:
      'نعم بكل تأكيد. شحن سيارة كهربائية يضيف عادة 250 إلى 500 kWh شهرياً حسب المسافة، لذلك نوصي بزيادة قدرة الألواح بنحو 2 إلى 4 كيلوواط إضافية وتوجيه الشحن قدر الإمكان لساعات الذروة النهارية أو تخصيص بطارية HV كافية.',
  },
  {
    id: 'bill-16',
    category: 'billing',
    question: 'ماذا يعني معامل الأداء PR في حساب الإنتاج الشمسي؟',
    alternatives: [
      'شو يعني PR 0.82',
      'فواقد النظام الشمسي بالحسابات',
    ],
    keywords: ['pr', 'كفاءة', 'فواقد', 'معامل', 'أداء'],
    answer:
      'معامل الأداء (Performance Ratio ≈ 0.80–0.85) يعبر عن صافي الطاقة التي تصل للعميل بعد خصم الفواقد الطبيعية من حرارة الألواح، الكوابل، والانفرتر، وهو ما نطبقه في حساباتنا لضمان إنتاج واقعي لا مبالغ فيه.',
  },
  {
    id: 'bill-17',
    category: 'billing',
    question: 'كم عدد ساعات الذروة الشمسية المعتمدة في الخليل وفلسطين؟',
    alternatives: [
      'ساعات الشمس الفعالة بفلسطين',
      'كم ساعة شمس باليوم في الخليل',
    ],
    keywords: ['ذروة', 'شمسية', 'ساعات', 'خليل', 'فلسطين', 'psh'],
    answer:
      'المتوسط الهندسي المعتمد لساعات الذروة الشمسية الفعالة (PSH) في مناطق الضفة والخليل هو نحو 5.0 إلى 5.4 ساعات ذروة يومياً على مدار العام (تزيد صيفاً وتنخفض شتاءً)، وتُبنى عليها معادلات الإنتاج اليومي.',
  },
  {
    id: 'bill-18',
    category: 'billing',
    question: 'هل أستطيع قياس استهلاك أجهزتي قبل تركيب النظام؟',
    alternatives: [
      'عندي مكيف وسخان وثلاجة كم بيسحبوا',
      'أحمال البيت الثقيلة',
    ],
    keywords: ['أحمال', 'أجهزة', 'مكيف', 'سخان', 'ثلاجة', 'قياس'],
    answer:
      'نعم، يمكنك مراجعة فواتير آخر 6–12 شهراً لإيجاد المتوسط الواقعي، كما يقوم مهندسو الروافد خلال المعاينة بقياس التيار الفعلي لكل فاز (1 فاز أو 3 فاز) لضبط توزيع الأحمال الحرجة بدقة.',
  },
  {
    id: 'bill-19',
    category: 'billing',
    question: 'عندي خطين كهرباء أو بيتين في نفس العمارة، هل يكفي نظام واحد؟',
    alternatives: [
      'شقتين على نفس السطح',
      'تغذية طابقين من نظام شمسي واحد',
    ],
    keywords: ['شقتين', 'طابقين', 'عمارة', 'خطين', 'عدادين'],
    answer:
      'نعم يمكن تصميم نظام مشترك أو نظام بقدرة أعلى إذا كان التمديد الداخلي يسمح بذلك، أو تخصيص انفرتر لكل عداد مع تقاسم مساحة السطح على النحو الأمثل بما يتوافق مع تعليمات شركة الكهرباء.',
  },
  {
    id: 'bill-20',
    category: 'billing',
    question: 'هل تؤثر فواتير التجاري أو الزراعي المرتفعة على نوع النظام المقترح؟',
    alternatives: [
      'مصنع أو سوبرماركت فاتورته عالية',
      'محل تجاري يشتغل بالنهار فقط',
    ],
    keywords: ['تجاري', 'مصنع', 'محل', 'سوبرماركت', 'زراعي'],
    answer:
      'في المنشآت التجارية التي يتركز عملها نهاراً، يحقق نظام On-Grid أو الهجين الخفيف أعلى عائد لأن الطاقة تُستهلك لحظياً دون الحاجة لبطاريات ضخمة، أما المزارع أو الثلاجات الليلية فتحتاج تخزين HV أو أنظمة ضخ متخصصة.',
  },

  // ===================================================================
  // 2. الألواح الشمسية (Solar Panels) — 25 سؤالاً
  // ===================================================================
  {
    id: 'panel-01',
    category: 'panels',
    question: 'كم لوح أحتاج لمنزلي؟',
    alternatives: [
      'كم بدي لوح',
      'كم لوح بلزمني',
      'شو عدد الألواح المطلوب للبيت',
      'كم لوح شمسي أحتاج',
    ],
    keywords: ['كم', 'بدي', 'بلزمني', 'لوح', 'ألواح', 'عدد', 'منزل'],
    answer:
      'يعتمد عدد الألواح على قيمة فاتورتك الشهرية (+25% هامش تغطية) وقدرة اللوح المستخدم (585W أو 620W أو 720W). كمثال تقريبي: لمنزل فاتورته 500 شيكل يلزم نحو 9–12 لوحاً، ولفاتورة 1000 شيكل يلزم نحو 16–20 لوحاً، وتحدد الحاسبة الذكية العدد الدقيق فور إدخال استهلاكك.',
  },
  {
    id: 'panel-02',
    category: 'panels',
    question: 'كم لوح أحتاج لمنزل فاتورته 1000 شيكل؟',
    alternatives: [
      'عدد الألواح لفاتورة 1000 شيكل',
      'فاتورتي ألف شيكل كم لوح بدي',
    ],
    keywords: ['لوح', 'ألواح', '1000', 'شيكل', 'فاتورة'],
    answer:
      'يعتمد العدد على قيمة الاستهلاك وسعر الكيلوواط وقدرة اللوح المختار. في أغلب الحالات التي تكون فاتورتها بحدود 1000 شيكل شهرياً (وبعد احتساب زيادة +25% لتغطية ما يعادل 1250 شيكل)، يتم اقتراح نظام يقارب 10–13 كيلوواط أي بحدود 16 إلى 22 لوح Jinko.',
  },
  {
    id: 'panel-03',
    category: 'panels',
    question: 'ما أفضل ألواح طاقة شمسية؟',
    alternatives: [
      'شو أحسن نوع ألواح شمسية',
      'أفضل شركة ألواح في السوق',
      'شو الألواح اللي بتستخدموها',
    ],
    keywords: ['أفضل', 'أحسن', 'ألواح', 'نوع', 'شركة', 'جودة', 'jinko'],
    answer:
      'تعتمد جودة الألواح على الشركة المصنعة (Tier-1)، نوع الخلية (N-Type TOPCon)، ومعامل الفقد الحراري والضمان الفعلي. في شركة الروافد نعتمد ألواح Jinko Solar N-Type ثنائية الوجه عالية الكفاءة لما توفره من أداء ثابت في الحر والغيوم وضمان إنتاج خطي يصل إلى 25–30 سنة.',
  },
  {
    id: 'panel-04',
    category: 'panels',
    question: 'هل الألواح الشمسية تعمل في الشتاء والأيام الغائمة؟',
    alternatives: [
      'هل الألواح تعمل بالشتاء',
      'شغل الطاقة الشمسية بالشتا والغيم',
      'هل بتنتج كهرباء لما يكون غيم ومطر',
    ],
    keywords: ['شتاء', 'غيم', 'غيوم', 'مطر', 'برد', 'تعمل', 'تنتج'],
    answer:
      'نعم، الألواح الشمسية تولّد الكهرباء طوال أيام السنة بما فيها الشتاء؛ إذ تعتمد على الضوء وليس الحرارة. في الأيام الغائمة تنخفض كمية الإنتاج نسبياً مقارنة بالصيف، لكن تقنية Jinko N-Type تعطي استجابة ممتازة للإشعاع المنتشر وتُكمل البطاريات أو الشبكة أي فرق تلقائياً.',
  },
  {
    id: 'panel-05',
    category: 'panels',
    question: 'ما ميزة ألواح Jinko N-Type عن الألواح العادية P-Type؟',
    alternatives: [
      'الفرق بين n-type و p-type',
      'شو ميزة جينكو تايجر نيو',
      'ليش N-Type أفضل',
    ],
    keywords: ['jinko', 'جينكو', 'n-type', 'topcon', 'p-type', 'فرق', 'ميزة'],
    answer:
      'تتميز خلايا N-Type TOPCon بفقد حراري أقل في أيام الصيف الحارة، وتدهور سنوي بطيء جداً (أقل من 0.4% سنوياً)، وإنتاجية أفضل صباحاً ومساءً وفي الغيوم، مع كفالة أداء أطول مقارنة بتقنية PERC التقليدية.',
  },
  {
    id: 'panel-06',
    category: 'panels',
    question: 'ما المقصود بالألواح ثنائية الوجه (Bifacial)؟',
    alternatives: [
      'ألواح بوجهين',
      'شو فايدة البايفيشال bifacial',
      'هل اللوح ثنائي الوجه ينتج أكثر',
    ],
    keywords: ['ثنائي', 'وجهين', 'bifacial', 'خلفي', 'انعكاس'],
    answer:
      'الألواح ثنائية الوجه (Bifacial) تستقبل أشعة الشمس من الوجه الأمامي وتستفيد من الضوء المنعكس عن أرضية السطح أو البلاط من الوجه الخلفي، ما يضيف زيادة إنتاجية تتراوح غالباً بين 5% و15% خاصة فوق الأسطح الفاتحة.',
  },
  {
    id: 'panel-07',
    category: 'panels',
    question: 'كم المساحة التي يحتاجها اللوح الشمسي على السطح؟',
    alternatives: [
      'كم مساحة الألواح على السطح',
      'اللوح الواحد كم متر بياخد',
      'عندي سطح صغير هل بكفي',
    ],
    keywords: ['مساحة', 'سطح', 'متر', 'أبعاد', 'حجم', 'لوح'],
    answer:
      'مساحة اللوح الواحد (585W–720W) تقارب 2.6 إلى 3.1 متر مربع، ومع ترك مسافات التهوية والصيانة يحتاج كل 1 كيلوواط تقريباً إلى 5–6 أمتار مربعة على السطح (أي منظومة 10 كيلوواط تحتاج قرابة 55–65 متراً مربعاً).',
  },
  {
    id: 'panel-08',
    category: 'panels',
    question: 'ما الفرق بين ألواح 585 واط و620 واط و720 واط؟',
    alternatives: [
      'أركب لوح 585 ولا 620 ولا 720',
      'أي قدرة لوح أفضل لبيتي',
    ],
    keywords: ['585', '620', '720', 'واط', 'قدرة', 'فرق'],
    answer:
      'جميعها عالية الكفاءة؛ الألواح ذات القدرة الأكبر (620W و720W) تقلل عدد الألواح والهياكل وتناسب الأسطح المحدودة والمشاريع التجارية، بينما ألواح 585W تتميز بوزن وأبعاد أسهل للتعامل على بعض الأسطح السكنية، والمهم هو مجموع القدرة بالواط وتطابق جهد السلسلة (String) مع الانفرتر.',
  },
  {
    id: 'panel-09',
    category: 'panels',
    question: 'كم ينتج اللوح الشمسي الواحد في اليوم؟',
    alternatives: [
      'اللوح الواحد كم كيلوواط بينتج باليوم',
      'إنتاج لوح 600 واط يوميا',
    ],
    keywords: ['ينتج', 'إنتاج', 'يومي', 'لوح', 'واط', 'كيلوواط'],
    answer:
      'بحسب ساعات الذروة الشمسية في فلسطين (~5.2 ساعة فعالة) ومعامل الأداء (~0.82)، ينتج اللوح بقدرة 585W نحو 2.4–2.6 kWh يومياً في المتوسط، واللوح 720W نحو 2.9–3.2 kWh يومياً.',
  },
  {
    id: 'panel-10',
    category: 'panels',
    question: 'كم لوح أحتاج لمشروع بقدرة 5 كيلوواط؟',
    alternatives: ['عدد ألواح نظام 5 كيلو', 'نظام 5kw كم لوح'],
    keywords: ['5', 'كيلوواط', 'لوح', 'ألواح', 'نظام'],
    answer:
      'لمنظومة 5 كيلوواط يلزم غالباً 9 ألواح بقدرة 585W (إجمالي ~5.26 kWp) أو 8 ألواح بقدرة 620W–720W لضمان استغلال كامل طاقة الانفرتر وتعويض فواقد الحرارة.',
  },
  {
    id: 'panel-11',
    category: 'panels',
    question: 'كم لوح أحتاج لمشروع بقدرة 10 كيلوواط؟',
    alternatives: ['عدد ألواح نظام 10 كيلو', 'نظام 10kw كم لوح'],
    keywords: ['10', 'كيلوواط', 'لوح', 'ألواح', 'نظام'],
    answer:
      'لمنظومة 10 كيلوواط يلزم نحو 17–18 لوح Jinko 585W أو 15–16 لوحاً بقدرة 720W، لتحقيق نسبة تحميل DC/AC مثالية تقارب 1.05 إلى 1.1.',
  },
  {
    id: 'panel-12',
    category: 'panels',
    question: 'كم لوح أحتاج لمشروع بقدرة 15 أو 20 كيلوواط؟',
    alternatives: ['عدد ألواح 15 كيلو', 'عدد ألواح 20 كيلو'],
    keywords: ['15', '20', 'كيلوواط', 'لوح', 'ألواح'],
    answer:
      'لمشروع 15 كيلوواط يلزم قرابة 26–28 لوح 585W (أو 22–23 لوح 720W)، ولمشروع 20 كيلوواط يلزم نحو 34–36 لوح 585W (أو 28–30 لوح 720W) موزعة هندسياً على مداخل MPPT في الانفرتر.',
  },
  {
    id: 'panel-13',
    category: 'panels',
    question: 'هل تؤثر الحرارة العالية في الصيف على إنتاج الألواح؟',
    alternatives: ['الحرارة بالصيف بتقلل الكهرباء', 'أداء الألواح بالحر الشديد'],
    keywords: ['حرارة', 'صيف', 'حر', 'فقد', 'معامل'],
    answer:
      'ترتفع درجة حرارة الخلية صيفاً فتسبب فقداً طفيفاً في الجهد، لكن ألواح Jinko N-Type تتميز بأقل معامل فقد حراري في السوق (-0.29%/°C)، كما نراعي رفع الهياكل عن البلاط لتأمين التهوية وتقليل هذا الأثر.',
  },
  {
    id: 'panel-14',
    category: 'panels',
    question: 'ما هي زاوية الميلان والاتجاه الأفضل لتركيب الألواح في فلسطين؟',
    alternatives: ['اتجاه الألواح للجنوب ولا شرق غرب', 'زاوية ميلان الألواح'],
    keywords: ['اتجاه', 'جنوب', 'شرق', 'غرب', 'زاوية', 'ميلان'],
    answer:
      'الاتجاه الأمثل هو نحو الجنوب الجغرافي بزاوية ميلان تتراوح بين 25° و30° لتحقيق أعلى حصاد سنوي. وفي الأسطح المزدحمة أو التجارية قد نستخدم توزيع شرق–غرب لتمديد ساعات الإنتاج الصباحية والمسائية.',
  },
  {
    id: 'panel-15',
    category: 'panels',
    question: 'هل تتحمل الألواح الشمسية البَرَد والرياح القوية والثلوج؟',
    alternatives: [
      'الألواح بتتكسر من البرد',
      'تحمل الهواء القوي والشتاء العاصف',
    ],
    keywords: ['برد', 'رياح', 'ثلج', 'هواء', 'زجاج', 'هيكل', 'تحمل'],
    answer:
      'نعم، ألواح Jinko مزودة بزجاج مقوّى يتحمل الصدمات وحبات البَرَد القياسية (معيار IEC 61215) وأحمال الرياح حتى 2400 باسكال، ونثبتها بهياكل ألومنيوم وحديد مجلفن مرساة بدقة هندسية.',
  },
  {
    id: 'panel-16',
    category: 'panels',
    question: 'كيف يؤثر التظليل (شجرة أو عمود أو خزان ماء) على الألواح؟',
    alternatives: ['عندي ظل خزان مياه على السطح', 'تأثير الظل على اللوح'],
    keywords: ['ظل', 'تظليل', 'خزان', 'شجرة', 'عمود', 'mppt'],
    answer:
      'الظل الجزئي يقلل إنتاج السلسلة المتأثرة، لذا نعتمد تخطيط السطح لتفادي ظلال الخزانات والأسوار، ونوزع الألواح على أكثر من مدخل MPPT في انفرتر Deye مع الاستفادة من خلايا Half-Cut لتقليل أثر التظليل.',
  },
  {
    id: 'panel-17',
    category: 'panels',
    question: 'هل يمكن تركيب الألواح على سطح قرميد أو زينكو أو برجولا؟',
    alternatives: ['التركيب على قرميد', 'تركيب على هنجر زينكو', 'تركيب على عريشة'],
    keywords: ['قرميد', 'زينكو', 'هنجر', 'برجولا', 'عريشة', 'تركيب'],
    answer:
      'نعم، نوفر هياكل تثبيت ألومنيوم مؤكسد مخصصة لكل نوع سطح: أسطح الباطون والأسفلت، القرميد، صفائح الزينكو للهناجر دون تسريب مياه، أو البرجولات المرتفعة التي توفر ظلاً مفيداً للسطح.',
  },
  {
    id: 'panel-18',
    category: 'panels',
    question: 'كم العمر الافتراضي للألواح الشمسية؟',
    alternatives: ['كم سنة تعيش الألواح', 'متى بحتاج أغير الألواح'],
    keywords: ['عمر', 'افتراضي', 'سنة', 'تعيش', 'أداء'],
    answer:
      'العمر التشغيلي لألواح Jinko N-Type يتجاوز 25 إلى 30 سنة، حيث تضمن الشركة احتفاظ اللوح بأكثر من 87% من قدرته الإنتاجية حتى نهاية السنة الثلاثين.',
  },
  {
    id: 'panel-19',
    category: 'panels',
    question: 'هل يقلل الغبار من إنتاج الألواح الشمسية؟',
    alternatives: ['تأثير الغبار على الألواح', 'كل قديش أنظف الألواح'],
    keywords: ['غبار', 'تراب', 'تنظيف', 'غسيل', 'طين'],
    answer:
      'نعم، تراكم الغبار أو مخلفات الطيور قد يخفض الإنتاج بنسبة 8% إلى 20%؛ لذا يُوصى بتنظيف الألواح بماء نظيف ومساحة ناعمة في الصباح الباكر أو المساء كل شهر إلى شهرين صيفاً وبعد العواصف الترابية.',
  },
  {
    id: 'panel-20',
    category: 'panels',
    question: 'هل يمكن إضافة ألواح إضافية مستقبلاً إذا زاد استهلاكي؟',
    alternatives: ['أزيد ألواح بعد سنة', 'توسيع عدد الألواح مستقبلا'],
    keywords: ['إضافة', 'توسيع', 'مستقبلا', 'زيادة', 'ألواح'],
    answer:
      'نعم بشرط توفر سعة احتياطية في مدخل الـ PV والـ MPPT بالانفرتر ومساحة على السطح، كما أن كثيراً من انفرترات Deye تسمح بتحميل PV حتى 130% من قدرة الانفرتر الاسمية.',
  },
  {
    id: 'panel-21',
    category: 'panels',
    question: 'هل تسبب الألواح أي إشعاع ضار أو حرارة للمنزل؟',
    alternatives: ['هل الألواح تضر الصحة', 'تأثير الألواح على حرارة السطح'],
    keywords: ['إشعاع', 'صحة', 'ضار', 'أمان', 'تبريد'],
    answer:
      'الألواح الشمسية آمنة تماماً ولا تصدر أي إشعاعات ضارة، بل على العكس تعمل كمظلة فوق السطح تقلل امتصاص السقف لأشعة الشمس المباشرة صيفاً وتخفض حرارة الطابق الأخير.',
  },
  {
    id: 'panel-22',
    category: 'panels',
    question: 'ما فائدة تقنية Half-Cell في ألواح Jinko؟',
    alternatives: ['خلايا مقسومة نصفين', 'شو يعني half cut'],
    keywords: ['half-cell', 'half-cut', 'خلايا', 'سخونة', 'تظليل'],
    answer:
      'تقنية Half-Cell تقسم الخلية لنصفين فتخفض المقاومة الداخلية والحرارة (Hot Spots)، وتجعل النصف العلوي والسفلي للّوح يعملان باستقلالية نسبية عند سقوط ظل جزئي.',
  },
  {
    id: 'panel-23',
    category: 'panels',
    question: 'لماذا نستخدم نسبة DC/AC أكبر من 1.0 عند اختيار عدد الألواح؟',
    alternatives: ['ليش قدرة الألواح أعلى من الانفرتر شوي', 'نسبة التحميل dc ac'],
    keywords: ['dc', 'ac', 'نسبة', 'تحميل', 'أكثر', 'انفرتر'],
    answer:
      'بسبب الفواقد الحرارية والغبار وانخفاض الإشعاع خارج وقت الظهيرة، نادراً ما تصل الألواح إلى 100% من قدرتها المخبرية STC؛ لذا فإن تصميم الألواح بنسبة 1.05 إلى 1.25 ضعف قدرة الانفرتر يمنحك إنتاجاً فعلياً ممتازاً طوال اليوم.',
  },
  {
    id: 'panel-24',
    category: 'panels',
    question: 'هل تتلف الألواح عند عزل السطح أو عمل صيانة للخزانات؟',
    alternatives: ['رفع الألواح عشان زفتة السطح', 'فك وإعادة تركيب الألواح'],
    keywords: ['عزل', 'زفتة', 'فك', 'إعادة', 'سقف'],
    answer:
      'يُنصح دائماً بإتمام عزل السطح قبل التركيب؛ وفي حال الحاجة لصيانة السقف لاحقاً نرفع الهيكل على قواعد مرتفعة مسبقاً أو يقوم فريقنا بفصل السلاسل وإعادة تثبيتها بأمان كامل.',
  },
  {
    id: 'panel-25',
    category: 'panels',
    question: 'هل لون اللوح الأسود الكامل (Full Black) يختلف في الإنتاج عن اللوح الفضي؟',
    alternatives: ['ألواح سوداء ولا عادية', 'أيهما أفضل اللوح الأسود أم العادي'],
    keywords: ['أسود', 'لون', 'جمالية', 'إطار', 'كفاءة'],
    answer:
      'الفرق الرئيسي جمالي للأسطح والقرميد؛ اللوح الأسود بالكامل يمتص حرارة أعلى قليلاً بالصيف، بينما الألواح القياسية ذات الإطار الفضي والخلفية الشفافة ثنائية الوجه تحقق عادة تشتتاً حرارياً أفضل وعائداً كهربائياً أعلى.',
  },

  // ===================================================================
  // 3. الانفيرترات و Deye (Deye & Inverters) — 20 سؤالاً
  // ===================================================================
  {
    id: 'inv-01',
    category: 'inverters',
    question: 'ما الفرق بين الانفيرتر الهجين والعادي؟',
    alternatives: [
      'الفرق بين الهجين والأون جريد',
      'انفرتر هجين ولا عادي on grid',
      'شو بفرق الهايبرد عن العادي',
    ],
    keywords: ['فرق', 'هجين', 'عادي', 'hybrid', 'on-grid', 'انفيرتر', 'انفرتر'],
    answer:
      'الانفيرتر العادي (On-Grid) يعمل مع الألواح والشبكة فقط ويتوقف عن التشغيل عند انقطاع كهرباء البلدية لأغراض الأمان. أما الانفيرتر الهجين (Hybrid) فيدعم البطاريات أيضاً ويمكنه تشغيل الأحمال أثناء انقطاع الكهرباء تلقائياً مع إدارة الأولوية بين الشمس والبطارية والشبكة.',
  },
  {
    id: 'inv-02',
    category: 'inverters',
    question: 'هل 3 فاز أفضل من فاز واحد؟',
    alternatives: [
      'فاز واحد ولا ثلاث فاز',
      'متى أختار 3 فاز',
      'الفرق بين 1 فاز و 3 فاز',
    ],
    keywords: ['3', 'فاز', 'ثلاثي', 'أحادي', 'طور', 'phase'],
    answer:
      'اختيار 1 فاز أو 3 فاز يعتمد على نوع عداد الكهرباء في المبنى وتوزيع الأحمال وقدرة النظام؛ للقدرات المنزلية الصغيرة والمتوسطة حتى 8 كيلوواط يكون الفاز الواحد عملياً، بينما للقدرات من 10 كيلوواط فأعلى أو الأحمال الثلاثية الثقيلة يكون نظام 3 فاز أكثر توازناً وكفاءة.',
  },
  {
    id: 'inv-03',
    category: 'inverters',
    question: 'لماذا تعتمد شركة الروافد إنفرترات Deye؟',
    alternatives: [
      'هل انفرتر Deye كويس',
      'مميزات انفرتر داي Deye',
      'شو مواصفات انفرتر Deye',
    ],
    keywords: ['deye', 'ديي', 'داي', 'مميزات', 'انفرتر', 'مواصفات'],
    answer:
      'إنفرترات Deye تُعد من الأكثر اعتمادية عالمياً بفضل حمايتها العالية ضد الغبار والمطر بمعيار IP65، تحولها الفوري UPS أقل من 4–10 أجزاء من الثانية عند الانقطاع، تعدد مداخل MPPT، دعم البطاريات والمولد، وشاشة لمس ملونة مع تطبيق مراقبة عبر Wi-Fi.',
  },
  {
    id: 'inv-04',
    category: 'inverters',
    question: 'هل يعمل الانفرتر الهجين بدون بطاريات في البداية؟',
    alternatives: [
      'تشغيل انفرتر هايبرد بدون بطارية',
      'أركب انفرتر هجين وأضيف بطاريات بعدين',
    ],
    keywords: ['بدون', 'بطاريات', 'هجين', 'مستقبلا', 'تشغيل'],
    answer:
      'نعم! تدعم انفرترات Deye الهجينة العمل كنظام متصل بالشبكة بدون بطاريات في المرحلة الأولى لخفض الفاتورة نهاراً، ويمكنك في أي وقت لاحق شراء وإضافة البطاريات بسهولة دون تغيير الانفرتر.',
  },
  {
    id: 'inv-05',
    category: 'inverters',
    question: 'هل يشعر المنزل بالانقطاع عند تحول انفرتر Deye إلى البطاريات؟',
    alternatives: [
      'هل تنطفي الأجهزة لما تقطع الكهرباء',
      'سرعة تحويل UPS في انفرتر Deye',
    ],
    keywords: ['انقطاع', 'تحويل', 'ups', 'سرعة', 'أجهزة', 'راوتر'],
    answer:
      'زمن التحويل في انفرترات Deye الهجينة سريع جداً (أقل من 4 إلى 10 مللي ثانية)، بحيث تبقى أجهزة الكمبيوتر والراوتر والثلاجات والإضاءة تعمل دون انقطاع ملحوظ.',
  },
  {
    id: 'inv-06',
    category: 'inverters',
    question: 'ما هو النظام المستقل عن الشبكة Off-Grid ومتى نستخدمه؟',
    alternatives: [
      'نظام بدون شركة كهرباء',
      'شو يعني أوف جريد off-grid',
      'طاقة شمسية لمزرعة ما فيها كهرباء',
    ],
    keywords: ['أوف جريد', 'off-grid', 'مستقل', 'معزول', 'مزرعة', 'شاليه'],
    answer:
      'النظام المستقل Off-Grid يُستخدم في المواقع التي لا تصلها شبكة الكهرباء مثل المزارع والشاليهات البعيدة، ويعتمد كلياً على الألواح والبطاريات لتخزين الطاقة نهاراً وتشغيل الأحمال ليلاً مع إمكانية دعمه بمولد احتياطي.',
  },
  {
    id: 'inv-07',
    category: 'inverters',
    question: 'ما ميزة مدخل المولد (Generator Port) أو Smart Load في Deye؟',
    alternatives: [
      'ربط الماتور مع انفرتر Deye',
      'شو يعني Smart Load بالانفرتر',
    ],
    keywords: ['مولد', 'ماتور', 'smart load', 'ذكي', 'سخان'],
    answer:
      'يدعم منفذ GEN/Smart Load في انفرترات Deye ثلاث وظائف: ربط مولد كهرباء أوتوماتيكياً لشحن البطاريات عند الطوارئ، أو فصل أحمال ثقيلة مثل سخان الماء بحيث تعمل فقط عند فائض الشمس، أو دمج انفرتر On-Grid قديم معه (AC Coupling).',
  },
  {
    id: 'inv-08',
    category: 'inverters',
    question: 'هل يدعم انفرتر Deye العمل في نظام عدم التصدير Zero Export؟',
    alternatives: [
      'منع إرجاع الكهرباء للعداد',
      'ميزة Zero Export في Deye',
    ],
    keywords: ['تصدير', 'zero export', 'ct', 'عداد', 'منع'],
    answer:
      'نعم، عبر حساسات التيار (CT Clamps) أو العداد الذكي Smart Meter يقرأ الانفرتر سحب المنزل لحظياً ويضبط إنتاجه لتغطية الأحمال الداخلية والبطاريات دون إرسال كهرباء للشبكة إذا لم تتوفر رخصة تصدير.',
  },
  {
    id: 'inv-09',
    category: 'inverters',
    question: 'ما معنى IP65 في مواصفات انفرتر Deye وأين يُركّب؟',
    alternatives: [
      'هل يركب الانفرتر خارج البيت',
      'مقاومة المطر والغبار للانفرتر',
    ],
    keywords: ['ip65', 'مطر', 'غبار', 'خارج', 'تركيب', 'حماية'],
    answer:
      'معيار IP65 يعني أن الانفرتر محكم تماماً ضد الغبار ورذاذ المطر، ومع ذلك ننصح دائماً بتركيبه في مكان مظلل وجيد التهوية بعيداً عن أشعة الشمس المباشرة لإطالة عمره والحفاظ على أعلى كفاءة.',
  },
  {
    id: 'inv-10',
    category: 'inverters',
    question: 'هل يمكن ربط أكثر من انفرتر Deye معاً على التوازي؟',
    alternatives: [
      'ربط انفرترين Deye مع بعض',
      'توسيع القدرة مستقبلاً بالتوازي',
    ],
    keywords: ['توازي', 'parallel', 'ربط', 'انفرترين', 'توسيع'],
    answer:
      'نعم، تدعم انفرترات Deye الهجينة الربط على التوازي حتى 10 أو 16 وحدة في الموديلات الحديثة لتكوين قدرة أكبر أو تحويل ثلاث أجهزة أحادية الطور إلى شبكة 3 فاز أو مضاعفة قدرة المشاريع التجارية.',
  },
  {
    id: 'inv-11',
    category: 'inverters',
    question: 'كيف أتابع إنتاج الكهرباء وشحن البطاريات من الهاتف؟',
    alternatives: [
      'تطبيق مراقبة الطاقة الشمسية على الجوال',
      'برنامج Deye على الموبايل',
    ],
    keywords: ['تطبيق', 'هاتف', 'جوال', 'موبايل', 'واي فاي', 'مراقبة'],
    answer:
      'كل انفرتر Deye مزود بوحدة Wi-Fi تربطه بتطبيق رسمي (Deye Cloud / Solarman) لعرض الإنتاج اللحظي من الألواح، نسبة شحن البطاريات، الاستهلاك المنزلي، والتوفير التراكمي من أي مكان.',
  },
  {
    id: 'inv-12',
    category: 'inverters',
    question: 'ما هو انفرتر الضخ الشمسي (Solar Pumping VFD)؟',
    alternatives: [
      'انفرتر لبئر ماء زراعي',
      'تشغيل مضخة غاطسة على الطاقة الشمسية',
    ],
    keywords: ['ضخ', 'مضخة', 'بئر', 'vfd', 'زراعي', 'غاطسة', 'مياه'],
    answer:
      'انفرتر VFD مخصص لتشغيل مضخات المياه والآبار الغاطسة بالطاقة الشمسية مباشرة نهاراً بدون بطاريات، مع التحكم بسرعة المحرك وحماية الجفاف والتيار الزائد.',
  },
  {
    id: 'inv-13',
    category: 'inverters',
    question: 'ما هي مداخل MPPT في الانفرتر ولماذا تهمني؟',
    alternatives: [
      'شو يعني 2 MPPT أو 3 MPPT',
      'تقسيم اتجاهات الألواح على الانفرتر',
    ],
    keywords: ['mppt', 'مداخل', 'سلاسل', 'اتجاهين', 'كفاءة'],
    answer:
      'مداخل MPPT هي متتبعات نقطة القدرة القصوى؛ وجود مدخلين أو أكثر يتيح تركيب الألواح في اتجاهين مختلفين (مثلاً جزء جنوباً وجزء غرباً أو عبر مستويين مختلفين بالسطح) دون أن يؤثر أحد الاتجاهين على أداء الآخر.',
  },
  {
    id: 'inv-14',
    category: 'inverters',
    question: 'هل انفرتر 3 فاز Deye يدعم عدم توازن الأحمال بين الفازات؟',
    alternatives: [
      'توزيع غير متساوي على 3 فاز',
      'unbalanced output في Deye',
    ],
    keywords: ['توازن', 'فازات', 'unbalanced', 'ثلاثي', 'حمل'],
    answer:
      'نعم، تتميز انفرترات Deye ثلاثية الطور بدعم إخراج غير متوازن 100% (100% Unbalanced Output) بحيث يستطيع كل فاز تغذية حتى 50% من القدرة الاسمية للانفرتر، ما يحل مشكلة تفاوت استهلاك الأجهزة بين الفازات الثلاثة.',
  },
  {
    id: 'inv-15',
    category: 'inverters',
    question: 'ما قدرات انفرترات Deye المتوفرة لديكم؟',
    alternatives: [
      'أحجام انفرتر Deye الموجودة',
      'هل عندكم Deye 5kW و12kW و50kW',
    ],
    keywords: ['قدرات', 'أحجام', '5kw', '8kw', '12kw', '15kw', '20kw', '50kw'],
    answer:
      'نوفر تشكيلة واسعة من انفرترات Deye: أحادي الطور 5kW و8kW (ببطاريات LV)، وثلاثي الطور 12kW و15kW و20kW و30kW و50kW و100kW (بدعم HV وLV وفق الموديل) سواء هجين أو متصل بالشبكة.',
  },
  {
    id: 'inv-16',
    category: 'inverters',
    question: 'هل يصدر الانفرتر صوتاً أو إزعاجاً داخل المنزل؟',
    alternatives: ['صوت مراوح الانفرتر', 'ضجيج انفرتر Deye'],
    keywords: ['صوت', 'ضجيج', 'مراوح', 'هادئ', 'غرفة'],
    answer:
      'أغلب الموديلات المنزلية مثل 5kW و8kW تعمل بتبريد صامت جداً (أقل من 30dB)، والموديلات ثلاثية الطور الكبرى مزودة بمراوح ذكية لا تعمل إلا عند الأحمال العالية، ويُفضل تركيبها في الممر أو غرفة الخدمات أو بالخارج تحت مظلة.',
  },
  {
    id: 'inv-17',
    category: 'inverters',
    question: 'هل يتحمل الانفرتر ارتفاع وهبوط جهد شركة الكهرباء؟',
    alternatives: ['تذبذب كهرباء البلدية', 'حماية الانفرتر من الجهد العالي'],
    keywords: ['جهد', 'فولت', 'تذبذب', 'حماية', 'فصل'],
    answer:
      'نعم، مزود بنطاق جهد تشغيل واسع وحماية مدمجة ضد ارتفاع أو انخفاض الفولتية والتردد، ومع إضافة قواطع الحماية ومانعات الصواعق SPD تبقى الأجهزة والانفرتر في أمان.',
  },
  {
    id: 'inv-18',
    category: 'inverters',
    question: 'ما الفارق بين انفرتر الجهد المنخفض LV وانفرتر الجهد العالي HV في Deye؟',
    alternatives: [
      'انفرتر بطارية 48 فولت ولا هاي فولتج',
      'هل كل انفرتر Deye بركب عليه أي بطارية',
    ],
    keywords: ['lv', 'hv', 'انفرتر', 'توافق', 'بطارية', '48v'],
    answer:
      'كل سلسلة انفرترات مصممة لنطاق جهد بطارية محدد: الموديلات LV (غالباً 5kW–12kW) تعمل مع بطاريات 48V/51.2V، بينما موديلات HV (غالباً 12kW–50kW ثلاثية الطور) تعمل مع بطاريات الجهد العالي 160V–700V لتحمل التيارات والأحمال الثقيلة بكفاءة أعلى.',
  },
  {
    id: 'inv-19',
    category: 'inverters',
    question: 'هل يمكنني تحديد وقت شحن أو تفريغ البطاريات من الانفرتر؟',
    alternatives: [
      'برمجة وقت تشغيل البطاريات',
      'نظام Time of Use في Deye',
    ],
    keywords: ['برمجة', 'وقت', 'توقيت', 'شحن', 'تفريغ', 'time of use'],
    answer:
      'نعم، تتيح ميزة Time of Use في انفرتر Deye جدولة ساعات الشحن والتفريغ ونسبة الاحتفاظ الاحتياطي للبطارية (مثلاً إبقاء 20% للطوارئ دائماً) عبر شاشة الانفرتر أو التطبيق.',
  },
  {
    id: 'inv-20',
    category: 'inverters',
    question: 'هل يحتاج الانفرتر إلى خط أرضي (Earthing) ومانع صواعق؟',
    alternatives: ['أهمية التأريض والـ SPD', 'الحماية من الصواعق'],
    keywords: ['أرضي', 'تأريض', 'صواعق', 'spd', 'سلامة'],
    answer:
      'نعم، التأريض الهندسي المعتمد مع مانعات الصواعق DC وAC (SPD) وقواطع العزل متطلب أساسي للسلامة الكهربائية وحماية الانفرتر والأجهزة، وننفذه قياسياً في كافة مشاريع الروافد.',
  },

  // ===================================================================
  // 4. البطاريات — High Voltage + LV + BMS + خزانة التخزين — 20 سؤالاً
  // ===================================================================
  {
    id: 'bat-01',
    category: 'batteries',
    question: 'ما فائدة البطاريات في النظام الشمسي؟',
    alternatives: [
      'شو فايدة البطارية',
      'هل أحتاج بطاريات أم لا',
      'ليش بركب بطارية مع الطاقة الشمسية',
    ],
    keywords: ['بطارية', 'بطاريات', 'فائدة', 'فايدة', 'أحتاج', 'تخزين'],
    answer:
      'تخزن البطاريات فائض الكهرباء المولّد نهاراً لتشغيل المنزل ليلاً وتأمين الكهرباء عند انقطاع شبكة البلدية دون توقف. لا تحتاجها إذا كان هدفك التوفير النهاري فقط مع توفر شبكة مستقرة واتفاقية تصدير، لكنها أساسية للاستقلالية والحماية من الانقطاعات.',
  },
  {
    id: 'bat-02',
    category: 'batteries',
    question: 'ما هي بطاريات الجهد العالي High Voltage؟',
    alternatives: [
      'ما هي بطاريات الجهد العالي',
      'شو يعني بطارية هاي فولتج HV',
      'اشرحلي بطاريات الجهد العالي',
      'كيف بتشتغل بطاريات HV',
    ],
    keywords: ['جهد عالي', 'الجهد العالي', 'high voltage', 'hv', 'بطارية', 'بطاريات', '5kwh'],
    answer:
      'بطاريات الجهد العالي (HV) هي أنظمة تخزين ليثيوم LiFePO4 تتكون من عدة وحدات بطارية (كل وحدة غالباً 5kWh) تُربط على التوالي لرفع الجهد الإجمالي إلى نطاق 150V–500V فأعلى، وتُدار بوحدة تحكم BMS داخل خزانة تخزين، ما يرفع كفاءة نقل الطاقة ويقلل التيار والأسلاك عند الأحمال الكبيرة.',
  },
  {
    id: 'bat-03',
    category: 'batteries',
    question: 'ما الفرق بين بطاريات الجهد المنخفض LV والجهد العالي HV؟',
    alternatives: [
      'الفرق بين بطارية LV و HV',
      'أيهما أفضل بطارية 48 فولت ولا هاي فولتج',
      'متى نختار LV ومتى HV',
    ],
    keywords: ['lv', 'hv', 'جهد منخفض', 'جهد عالي', 'فرق', '48v', '51.2v'],
    answer:
      'تعتمد بطاريات الجهد المنخفض LV (بجهد 48V/51.2V مثل Deye RW-M6.1B سعة 6.14kWh أو Deye SE-F16 سعة 16kWh أو Pylontech US5000 سعة 4.8kWh) على الربط المتوازي وتناسب الأنظمة السكنية 1 فاز والقدرات الصغيرة/المتوسطة بتكلفة بداية أقل. أما بطاريات الجهد العالي HV فتُربط على التوالي مع BMS وخزانة تخزين وتناسب الأنظمة الأكبر والثلاثية الطور 3 فاز لكفاءتها العالية في الأحمال الثقيلة.',
  },
  {
    id: 'bat-04',
    category: 'batteries',
    question: 'كم بطارية أحتاج لمنزلي؟',
    alternatives: [
      'كم عدد البطاريات المطلوب',
      'كم كيلو بطارية بلزمني',
      'حساب سعة البطارية لليل',
    ],
    keywords: ['كم', 'عدد', 'بطاريات', 'سعة', 'ليل', 'kwh'],
    answer:
      'يُحسب عدد البطاريات بناءً على استهلاكك الليلي بالكيلوواط ساعة وعدد ساعات الاحتياط المطلوبة مع مراعاة عمق التفريغ المسموح (~85%–90%). في الأنظمة 1 فاز الصغيرة تكفي غالباً بطارية LV بسعة 5–16 kWh، أما في أنظمة 3 فاز والأحمال الثقيلة فيُحسب عدد وحدات HV سعة 5kWh لتغطية الليل براحة تامة.',
  },
  {
    id: 'bat-05',
    category: 'batteries',
    question: 'ما هو دور وحدة BMS في نظام البطاريات؟',
    alternatives: [
      'شو وظيفة الـ BMS بالبطارية',
      'أهمية نظام إدارة البطارية',
    ],
    keywords: ['bms', 'وحدة تحكم', 'إدارة', 'موازنة', 'خلايا', 'حماية'],
    answer:
      'نظام إدارة البطارية BMS هو العقل الذكي الذي يراقب جهد وحرارة كل خلية، يوازن الشحن بين الوحدات، يحمي من الشحن الزائد أو التفريغ العميق، ويتواصل مباشرة مع انفرتر Deye لضبط تيار الشحن الأمثل. في أنظمة HV تتولى وحدة Master BMS إدارة عمود الوحدات بالكامل.',
  },
  {
    id: 'bat-06',
    category: 'batteries',
    question: 'لماذا تُركب بطاريات HV داخل خزانة تخزين (Storage Cabinet)؟',
    alternatives: [
      'شو فايدة خزانة البطاريات 19 انش',
      'ليه بنحط بطاريات HV بكابينة',
    ],
    keywords: ['خزانة', 'كابينة', 'راك', 'cabinet', '19', 'تخزين', 'hv'],
    answer:
      'خزانة التخزين القياسية (19 إنش) تنظم وحدات الـ 5kWh وقطعة الـ BMS بشكل عمودي أنيق وآمن، تحمي التوصيلات عالية الجهد من العبث والغبار، وتوفر تهوية منظمة وتسهّل إضافة وحدة 5kWh جديدة مستقبلاً بسهولة تامة.',
  },
  {
    id: 'bat-07',
    category: 'batteries',
    question: 'هل يمكنني إضافة بطاريات HV إضافية لاحقاً لتكبير السعة؟',
    alternatives: [
      'أركب بطاريتين HV هسا وأضيف وحدة ثالثة بعدين',
      'توسعة بطاريات الهاي فولتج',
    ],
    keywords: ['إضافة', 'توسيع', 'وحدة', '5kwh', 'مستقبلاً', 'hv'],
    answer:
      'نعم، أنظمة البطاريات المعيارية (Modular) مصممة للتوسع التدريجي بإضافة وحدات إضافية من نفس الموديل والسلسلة وفق سعة الخزانة ونطاق جهد الـ BMS والانفرتر.',
  },
  {
    id: 'bat-08',
    category: 'batteries',
    question: 'ما هو الحد الأدنى لوحدات بطاريات High Voltage؟',
    alternatives: [
      'بقدر أركب وحدة HV واحدة 5 كيلو لحالها؟',
      'أقل عدد وحدات HV للتشغيل',
    ],
    keywords: ['حد أدنى', 'أقل', 'وحدات', 'hv', '5kwh', 'تشغيل'],
    answer:
      'لأن انفرتر الجهد العالي يتطلب جهد تشغيل يبدأ عادة فوق 160–200 فولت (حسب الموديل)، تتطلب معظم أعمدة HV تركيب 3 إلى 4 وحدات (15–20 kWh) أو استخدام بطارية LV سعة 5–16 kWh مع انفرتر LV إذا كان الاحتياج الليلي صغيراً.',
  },
  {
    id: 'bat-09',
    category: 'batteries',
    question: 'ما عمر بطاريات الليثيوم LiFePO4 وكم دورة شحن تتحمل؟',
    alternatives: [
      'كم سنة بتعيش بطارية الليثيوم',
      'عدد دورات الشحن لبطاريات Deye',
    ],
    keywords: ['عمر', 'دورات', 'شحن', '6000', 'lifepo4', 'ليثيوم'],
    answer:
      'تتحمل بطاريات LiFePO4 الحديثة أكثر من 6000 دورة شحن/تفريغ عند عمق تفريغ 80%–90%، ما يعادل تشغيلاً فعلياً يمتد غالباً بين 10 و15 سنة أو أكثر عند الحفاظ على درجة حرارة مناسبة.',
  },
  {
    id: 'bat-10',
    category: 'batteries',
    question: 'لماذا بطاريات الليثيوم LiFePO4 أفضل من بطاريات الجل والأسيد التقليدية؟',
    alternatives: [
      'ليش الليثيوم أحسن من الجل والأنبوبية',
      'فرق الليثيوم عن البطاريات السائلة',
    ],
    keywords: ['ليثيوم', 'جل', 'أسيد', 'سائلة', 'فرق', 'lifepo4'],
    answer:
      'بطاريات LiFePO4 تتحمل تفريغاً أعمق (85%–90% مقابل 50% للجل)، تعيش 4 إلى 6 أضعاف عدد الدورات، تشحن بسرعة مضاعفة دون فقد طاقة كبير، لا تصدر غازات، ولا تحتاج صيانة أو تعبئة ماء.',
  },
  {
    id: 'bat-11',
    category: 'batteries',
    question: 'هل تستطيع البطاريات تشغيل المكيف والثلاجة والغسالة ليلاً؟',
    alternatives: [
      'البطارية بتشغل مكيف بالليل',
      'تشغيل الأجهزة الثقيلة على البطارية',
    ],
    keywords: ['مكيف', 'ثلاجة', 'غسالة', 'سخان', 'ليل', 'تشغيل', 'بطارية'],
    answer:
      'نعم، بشرط تناسب قدرة الانفرتر وسعة بنك البطاريات مع سحب الأجهزة؛ فالثلاجة والإنارة والإنترنت تستهلك قدراً بسيطاً، بينما تشغيل مكيف أو اثنين ليلاً يتطلب عادة سعة بطاريات 15–20 kWh فأكثر (يفضّل هنا بطاريات HV أو Deye 16kWh).',
  },
  {
    id: 'bat-12',
    category: 'batteries',
    question: 'هل بطاريات الجهد العالي HV آمنة وهل تسخن أو تنفجر لا قدر الله؟',
    alternatives: [
      'أمان بطاريات الليثيوم HV في البيت',
      'هل بطاريات HV تسبب حريق',
    ],
    keywords: ['أمان', 'حريق', 'انفجار', 'سخونة', 'حرارة', 'hv'],
    answer:
      'كيمياء فوسفات حديد الليثيوم (LiFePO4) هي الأكثر استقراراً وأماناً حرارياً مقارنة ببطاريات الهواتف والسيارات القديمة، فهي لا تشتعل ذاتياً، ومزودة بحساسات حرارة وفصل إلكتروني عبر الـ BMS، كما يُركب معها قاطع DC مخصص.',
  },
  {
    id: 'bat-13',
    category: 'batteries',
    question: 'ما أفضل درجة حرارة ومكان لتركيب خزانة البطاريات؟',
    alternatives: [
      'وين أركب البطاريات بالبيت',
      'تأثير البرد أو الحر على البطارية',
    ],
    keywords: ['مكان', 'حرارة', 'غرفة', 'مخزن', 'تهوية', 'برد'],
    answer:
      'أفضل بيئة لعمل البطاريات هي مكان داخلي مظلل وجاف وجيد التهوية بدرجة حرارة بين 15° و30° مئوية (مثل غرفة خدمات أو ممر مغلق)، وبعيداً عن الشمس المباشرة والمطر للحفاظ على أطول عمر تشغيلي.',
  },
  {
    id: 'bat-14',
    category: 'batteries',
    question: 'كم ساعة تستغرق البطارية لتشحن بالكامل من الألواح الشمسية؟',
    alternatives: ['سرعة شحن بطارية HV و LV', 'كم ساعة بتشحن البطارية'],
    keywords: ['شحن', 'ساعة', 'سرعة', 'تعبئة', 'امتلاء'],
    answer:
      'في الأيام المشمسة وتحت التصميم المتوازن للألواح، تشحن بطاريات LiFePO4 (LV أو HV) عادة خلال 2 إلى 4 ساعات خلال فترة الذروة الصباحية بعد تغطية أحمال المنزل النهارية.',
  },
  {
    id: 'bat-15',
    category: 'batteries',
    question: 'هل يمكن شحن البطاريات من شبكة الكهرباء إذا استمر الغيم لعدة أيام؟',
    alternatives: [
      'شحن البطارية من البلدية بالشتاء',
      'لو خلص شحن البطارية وما في شمس',
    ],
    keywords: ['شحن', 'شبكة', 'بلدية', 'غيم', 'شتاء', 'طوارئ'],
    answer:
      'نعم، يدعم الانفرتر الهجين الشحن الذكي من شبكة الكهرباء أو المولد تلقائياً عند انخفاض البطارية عن الحد المبرمج (مثلاً 15%–20%) لضمان عدم انقطاع منزلك عن الخدمة في الأيام العاصفة.',
  },
  {
    id: 'bat-16',
    category: 'batteries',
    question: 'ما هو عمق التفريغ (DoD) في بطاريات الليثيوم وكيف يؤثر في الحساب؟',
    alternatives: ['شو يعني DoD 90%', 'نسبة الاستخدام المسموحة من البطارية'],
    keywords: ['dod', 'تفريغ', 'عمق', 'نسبة', 'صافية', 'usable'],
    answer:
      'عمق التفريغ (Depth of Discharge) هو النسبة المسموح سحبها من البطارية بأمان دون إجهادها؛ وفي بطاريات LiFePO4 يبلغ 85%–90%، ما يعني أن بطارية 16kWh تعطيك قرابة 14.4kWh طاقة فعلية صافية للاستخدام.',
  },
  {
    id: 'bat-17',
    category: 'batteries',
    question: 'ما هي بطاريات الجهد المنخفض LV المتوفرة لديكم ومزاياها؟',
    alternatives: [
      'بطارية Deye 16 كيلو LV',
      'بطارية Deye 6.14 كيلو و Pylontech 4.8',
    ],
    keywords: ['lv', 'se-f16', 'rw-m6.1b', 'us5000', '16kwh', '6.14', '4.8'],
    answer:
      'نوفر في فئة الجهد المنخفض (48V/51.2V) خيارات متعددة مثل بطاريات Deye بسعة 6.14kWh و16kWh (SE-F16) وبطاريات Pylontech US5000 بسعة 4.8kWh مع BMS مدمج، وتُعد مثالية للمنازل ذات الـ 1 فاز أو التوسعة الاقتصادية.',
  },
  {
    id: 'bat-18',
    category: 'batteries',
    question: 'كم كفاءة التحويل في بطاريات الجهد العالي HV مقارنة بالمنخفض LV؟',
    alternatives: [
      'فقد الطاقة في البطارية',
      'كفاءة بطاريات HV 92%',
    ],
    keywords: ['كفاءة', 'فقد', 'تحويل', 'hv', 'تيار', 'كوابل'],
    answer:
      'ترتفع كفاءة الدورة الكاملة في بطاريات HV مع انفرترات HV فوق 92%–95% لأن العمل بجهد عالٍ يخفض شدة التيار المار بالأسلاك ويقلل التسخين وفواقد التحويل في القدرات الكبيرة.',
  },
  {
    id: 'bat-19',
    category: 'batteries',
    question: 'ماذا يحصل للبطارية إذا بقيت فارغة لفترة طويلة؟',
    alternatives: ['ترك البطارية بدون شحن بالسفر', 'تخزين البطارية لفترة'],
    keywords: ['فارغة', 'سفر', 'تخزين', 'حماية', 'bms'],
    answer:
      'يحتفظ نظام BMS بنسبة أمان احتياطية ويغلق التفريغ لحماية الخلايا، ومع ذلك يُنصح عند إغلاق المنزل لسفر طويل إبقاء البطاريات مشحونة بنسبة 40%–60% وعدم تركها فارغة كلياً.',
  },
  {
    id: 'bat-20',
    category: 'batteries',
    question: 'هل تتلف البطاريات إذا شُغّلت على النظام الهجين يومياً؟',
    alternatives: [
      'استخدام البطارية كل ليلة يقلل عمرها',
      'هل البطارية للطوارئ فقط أم للاستخدام اليومي',
    ],
    keywords: ['يومي', 'ليلي', 'استخدام', 'دورات', 'طوارئ'],
    answer:
      'بطاريات LiFePO4 (سواء LV أو HV) مصممة أساساً للدوران اليومي (Daily Cycling) لشحنها نهاراً وتفريغها ليلاً لأكثر من 6000 دورة، وليس للطوارئ فقط، لذا استخدامها اليومي لتخفيض الفاتورة طبيعي وآمن تماماً.',
  },

  // ===================================================================
  // 5. الأسعار والعقود والعروض (Pricing & Contracts) — 15 سؤالاً
  // ===================================================================
  {
    id: 'price-01',
    category: 'pricing',
    question: 'كيف يتم تحديد السعر النهائي للمنظومة الشمسية؟',
    alternatives: [
      'كم يكلف نظام الطاقة الشمسية',
      'كم سعر المنظومة',
      'أعطيني سعر تقريبي',
    ],
    keywords: ['سعر', 'تكلفة', 'يكلف', 'عرض', 'تحديد'],
    answer:
      'لا نضع سعراً موحداً عشوائياً قبل الدراسة لأن التكلفة تعتمد على حجم المنظومة بالكيلوواط، نوعها (On-Grid أو هجين ببطاريات LV أو HV)، مواصفات السطح وطول الكوابل، وقدرة الألواح المختارة. يمكنك استخدام الحاسبة لتحديد المواصفات ثم طلب عرض سعر رسمي مجاني من فريق الروافد.',
  },
  {
    id: 'price-02',
    category: 'pricing',
    question: 'ماذا يشمل عرض السعر المتكامل من شركة الروافد؟',
    alternatives: [
      'شو بشمل التركيب الكامل',
      'هل السعر شامل الهياكل والتركيب والحماية',
    ],
    keywords: ['يشمل', 'شامل', 'هياكل', 'كوابل', 'حماية', 'تركيب'],
    answer:
      'يشمل التنفيذ المتكامل من الروافد: الألواح الشمسية، الانفرتر، البطاريات وخزانتها (للنظام الهجين)، هياكل التثبيت الهندسية، الكوابل الشمسية النحاسية 6mm، لوحة الحماية وقواطع DC/AC ومانعات الصواعق SPD، التأريض، والتركيب والتشغيل وبرمجة التطبيق.',
  },
  {
    id: 'price-03',
    category: 'pricing',
    question: 'لماذا تختلف التكلفة بين منزل وآخر بنفس قيمة الفاتورة؟',
    alternatives: [
      'جاري ركب نظام بسعر مختلف ليش',
      'أسباب اختلاف أسعار الطاقة الشمسية',
    ],
    keywords: ['يختلف', 'اختلاف', 'مقارنة', 'تكلفة', 'سعر'],
    answer:
      'يعود الاختلاف لاختيار النظام (أون جريد بدون بطاريات أو هجين LV/HV)، ونوع البطاريات وسعتها لتغطية الليل، وطبيعة السطح (باطون أو قرميد أو هيكل مرتفع)، وبعد لوحة الكهرباء الرئيسية عن السطح، وجودة قواطع الحماية والبراندات المعتمدة.',
  },
  {
    id: 'price-04',
    category: 'pricing',
    question: 'ما هي طرق الدفع المتاحة عند التعاقد مع الروافد؟',
    alternatives: [
      'هل يوجد تقسيط أو شيكات',
      'كيف نظام الدفعات بالعقد',
    ],
    keywords: ['دفع', 'دفعات', 'تقسيط', 'شيكات', 'كاش', 'تعاقد'],
    answer:
      'نوفر مرونة في ترتيبات الدفع ضمن العقود الرسمية سواء دفعة نقدية (كاش) أو دفعات مجدولة وشيكات بنكية معتمدة بالاتفاق مع الإدارة المالية بناءً على قيمة المشروع وفترة التنفيذ.',
  },
  {
    id: 'price-05',
    category: 'pricing',
    question: 'كم تستغرق مدة التوريد والتركيب بعد توقيع العقد؟',
    alternatives: [
      'كم يوم بياخد تركيب الطاقة الشمسية',
      'متى يبدأ التنفيذ بعد العقد',
    ],
    keywords: ['مدة', 'أيام', 'تركيب', 'تنفيذ', 'تسليم'],
    answer:
      'للأنظمة السكنية القياسية يستغرق التركيب الفعلي والتشغيل غالباً من يوم إلى 3 أيام عمل بعد المعاينة وتجهيز المواد، بينما قد تستغرق المشاريع التجارية الكبيرة والأنظمة المعقدة من 5 إلى 10 أيام عمل.',
  },
  {
    id: 'price-06',
    category: 'pricing',
    question: 'هل المعاينة الميدانية ودراسة الموقع مجانية؟',
    alternatives: [
      'كم تكلفة الكشف الهندسي',
      'هل تطلعو تعاينو السطح مجانا',
    ],
    keywords: ['معاينة', 'كشف', 'ميدانية', 'مجانية', 'زيارة'],
    answer:
      'نعم، المعاينة الميدانية الأولية وأخذ قياسات السطح والظلال وفحص لوحة الكهرباء لإعداد عرض السعر الهندسي مجانية لعملائنا، ويمكنك حجزها مباشرة عبر زر طلب المعاينة أو واتساب.',
  },
  {
    id: 'price-07',
    category: 'pricing',
    question: 'هل تحررون عقوداً رسمية موثقة بالكفالات والمواصفات؟',
    alternatives: [
      'هل يوجد عقد رسمي للضمان',
      'توثيق الموديلات في العقد',
    ],
    keywords: ['عقد', 'رسمي', 'وثيقة', 'مواصفات', 'التزام'],
    answer:
      'نعم، جميع المشاريع تُنفذ بموجب عقد رسمي معتمد من شركة الروافد يوثق الموديلات الدقيقة للألواح والانفرتر والبطاريات، مواعيد التسليم، جدول الدفعات، ومدد الكفالة والصيانة الدورية.',
  },
  {
    id: 'price-08',
    category: 'pricing',
    question: 'هل يمكنني الحصول على عرض سعر لنظام قابل للتوسعة لاحقاً بميزانية مبدئية؟',
    alternatives: [
      'التركيب على مراحل حسب الميزانية',
      'تركيب الألواح والانفرتر الآن والبطاريات لاحقاً',
    ],
    keywords: ['مراحل', 'ميزانية', 'توسعة', 'تقليل', 'مبدئية'],
    answer:
      'بالتأكيد، هذا أسلوب شائع وذكي: نركب انفرتر Deye هجين بقدرة مناسبة الآن مع عدد الألواح الكافي، وتبدأ بتقليل فاتورتك فوراً، ثم تضيف البطاريات أو المزيد من الألواح في مرحلة ثانية دون استبدال المعدات الأساسية.',
  },
  {
    id: 'price-09',
    category: 'pricing',
    question: 'ما هي المستندات اللازمة لتقديم عرض سعر رسمي سريع؟',
    alternatives: [
      'شو أرسل لكم عشان تسووا لي عرض سعر',
      'بيانات طلب العرض',
    ],
    keywords: ['مستندات', 'بيانات', 'طلب', 'عرض', 'ملخص'],
    answer:
      'يكفي تزويدنا بمعدل فاتورة الكهرباء الشهرية أو قراءة الاستهلاك (kWh)، ونوع الاشتراك (1 فاز أو 3 فاز)، والمدينة أو الموقع، وصورة سريعة للسطح إذا توفرت — أو إرسال ملخص الحاسبة الذكية بضغطة زر واحدة.',
  },
  {
    id: 'price-10',
    category: 'pricing',
    question: 'هل أسعار الكشف والحاسبة هنا نهائية أم إرشادية؟',
    alternatives: [
      'هل نتائج الحاسبة نهائية 100%',
      'الفرق بين الحاسبة والدراسة الميدانية',
    ],
    keywords: ['إرشادية', 'نهائية', 'حاسبة', 'دقة', 'فني'],
    answer:
      'نتائج الحاسبة والمستشار الذكي هي توصية هندسية أولية دقيقة جداً مبنية على معايير شركة الروافد، ويُعتمد التصميم النهائي وعرض السعر المالي بعد الكشف الفني على الموقع وفحص السطح ولوحة القواطع.',
  },
  {
    id: 'price-11',
    category: 'pricing',
    question: 'هل تتوفر عقود صيانة سنوية منفصلة لأنظمة الطاقة الشمسية؟',
    alternatives: [
      'عقد صيانة لنظام شمسية قديم',
      'هل عندكم صيانة بعقد سنوي',
    ],
    keywords: ['صيانة', 'عقد', 'سنوي', 'زيارات', 'فحص'],
    answer:
      'نعم، نوفر عقود صيانة سنوية تشمل زيارات دورية مجدولة للتنظيف، فحص شد البراغي والكوابل، قياس التأريض، ومراجعة تقارير الإنتاج والأخطاء، سواء لأنظمتنا أو أنظمة مركبة مسبقاً.',
  },
  {
    id: 'price-12',
    category: 'pricing',
    question: 'هل يشمل التنفيذ معاملات أو موافقات شركة الكهرباء؟',
    alternatives: [
      'ترخيص الطاقة الشمسية من البلدية وشركة الكهرباء',
      'فحص السلامة للربط الشبكي',
    ],
    keywords: ['موافقات', 'ترخيص', 'بلدية', 'ربط', 'فحص'],
    answer:
      'نزوّد العميل بكافة المخططات الكهربائية، شهادات المنشأ والمطابقة للمعدات (Deye و Jinko)، وننفذ اللوحات وفق شروط السلامة القياسية المطلوبة لدى شركات التوزيع والبلديات.',
  },
  {
    id: 'price-13',
    category: 'pricing',
    question: 'هل الأسعار مرتبطة بالدولار أم بالشيكل؟',
    alternatives: ['عملة العقود والفواتير', 'الدفع بالشيكل أو الدولار أو الدينار'],
    keywords: ['عملة', 'دولار', 'شيكل', 'دينار', 'صرف'],
    answer:
      'تُعد العروض الرسمية بالعملة المعتمدة حسب الاتفاق (غالباً بالشيكل أو ما يعادله بالدولار/الدينار وفق سعر الصرف الموثق في العقد الرسمي) وبوضوح كامل في البنود المالية.',
  },
  {
    id: 'price-14',
    category: 'pricing',
    question: 'هل يتوفر بيع قطع منفردة مثل الألواح أو الانفرترات أو البطاريات للتجار؟',
    alternatives: ['بيع جملة أو مفرق معدات شمسية', 'شراء انفرتر Deye لحاله'],
    keywords: ['قطع', 'منفردة', 'مفرق', 'جملة', 'مستودع', 'مبيعات'],
    answer:
      'نعم، شركة الروافد توفر التوريد والتركيب المتكامل كما توفر بيع المعدات المعتمدة من مستودعاتها (ألواح Jinko، انفرترات Deye، بطاريات LV/HV، قواطع، كوابل وهياكل) للمقاولين والأفراد.',
  },
  {
    id: 'price-15',
    category: 'pricing',
    question: 'هل تقدمون حلولاً للأنظمة القديمة التي تعاني من نقص بطاريات أو ألواح؟',
    alternatives: ['ترقية نظام قديم ببطارية ليثيوم', 'تبديل انفرتر عطلان'],
    keywords: ['قديم', 'ترقية', 'تبديل', 'تحديث', 'استبدال'],
    answer:
      'نعم، نقوم بتقييم الأنظمة القائمة وفحص سلامة الألواح والأسلاك ثم نقدم عرض تطوير مناسب سواء بتبديل الانفرتر القديم إلى Deye هجين أو استبدال بطاريات الجل التالفة ببطاريات LiFePO4 حديثة.',
  },

  // ===================================================================
  // 6. التوفير والعائد الاستثماري (Savings & ROI) — 10 أسئلة
  // ===================================================================
  {
    id: 'sav-01',
    category: 'savings',
    question: 'كم سأوفر شهرياً بعد تركيب المنظومة الشمسية؟',
    alternatives: [
      'كم نسبة التوفير في الفاتورة',
      'هل بنخفض استهلاكي لـ 90%',
    ],
    keywords: ['توفير', 'شهري', 'نسبة', 'انخفاض', 'عائد'],
    answer:
      'تغطي المنظومة المصممة مع هامش +25% ما بين 85% إلى 100% من استهلاك الطاقة الصافي للنظام عند استغلال ساعات الذروة النهارية أو وجود بطاريات كافية لليل، ما يخفض الفاتورة الشهرية للحدود الدنيا الثابتة فقط.',
  },
  {
    id: 'sav-02',
    category: 'savings',
    question: 'متى أسترجع رأس المال (فترة الاسترداد Payback)؟',
    alternatives: [
      'كم سنة بسترجع حق المنظومة',
      'متى برجع تكلفة الطاقة الشمسية',
    ],
    keywords: ['استرداد', 'رأس المال', 'payback', 'سنة', 'عائد', 'جدوى'],
    answer:
      'في أنظمة الـ On-Grid يكون استرداد رأس المال غالباً بين 2.5 و4 سنوات، وفي الأنظمة الهجينة المزودة ببطاريات يتراوح غالباً بين 3.5 و5.5 سنوات، وبعدها تصبح الكهرباء المنتجة ربحاً صافياً لعشرين سنة قادمة.',
  },
  {
    id: 'sav-03',
    category: 'savings',
    question: 'أيهما أسرع في استرداد التكلفة: النظام الهجين أم On-Grid؟',
    alternatives: [
      'عائد الاستثمار في الهجين vs الأون جريد',
      'أيهما أوفر مادياً',
    ],
    keywords: ['أسرع', 'استثمار', 'هجين', 'on-grid', 'ماديا'],
    answer:
      'المتصل بالشبكة On-Grid أسرع في استرداد التكلفة لعدم وجود كلفة البطاريات، بينما الهجين يمنحك استمرارية التشغيل أثناء انقطاع الكهرباء وأماناً لليلاً مما يجعله الأعلى قيمة عملية للمنازل والمنشآت الحساسة.',
  },
  {
    id: 'sav-04',
    category: 'savings',
    question: 'كيف أحقق أقصى توفير ممكن من المنظومة الشمسية؟',
    alternatives: [
      'نصائح لتقليل استهلاك البطارية وزيادة التوفير',
      'أفضل وقت لتشغيل الغسالة والسخان',
    ],
    keywords: ['أقصى', 'نصائح', 'توفير', 'جدولة', 'أحمال', 'ذروة'],
    answer:
      'بجدولة الأحمال الثقيلة (سخانات المياه الكهربائية، الغسالات، الجلايات، ومضخات المياه) بين الساعة 9:30 صباحاً و3:30 عصراً لتعمل مباشرة من الشمس دون إهدار دورات البطاريات أو السحب من الشبكة ليلاً.',
  },
  {
    id: 'sav-05',
    category: 'savings',
    question: 'هل تزيد جدوى الطاقة الشمسية مع ارتفاع أسعار الكهرباء؟',
    alternatives: [
      'لو ارتفع سعر الكهرباء شو بستفيد',
      'التضخم في تعرفة الكهرباء',
    ],
    keywords: ['ارتفاع', 'تعرفة', 'تضخم', 'فائدة', 'مستقبل'],
    answer:
      'نعم! كلما ارتفعت تعرفة الكهرباء (بنسبة تقارب 3% سنوياً تاريخياً)، تسارعت فترة استرداد رأس المال وزاد الوفر المالي السنوي المحقق من منظومتك الشمسية.',
  },
  {
    id: 'sav-06',
    category: 'savings',
    question: 'ما هو العائد المالي التراكمي خلال 5 أو 10 سنوات؟',
    alternatives: ['كم بوفر خلال 5 سنين', 'العائد على مدى 10 سنوات'],
    keywords: ['5', '10', 'سنوات', 'تراكمي', 'ربح', 'توفير'],
    answer:
      'يعادل التوفير التراكمي خلال 10 سنوات غالباً 2 إلى 3 أضعاف قيمة الاستثمار الأولي (خصوصاً عند مقارنة فواتير الكهرباء المرتفعة مع عمر ألواح يتجاوز 25 عاماً)، وتعرض لك الحاسبة رسماً بيانياً للعائد المتوقع لمدة 10 سنوات.',
  },
  {
    id: 'sav-07',
    category: 'savings',
    question: 'هل التوفير في المشاريع التجارية والصناعية أعلى من المنازل؟',
    alternatives: [
      'جدوى الطاقة الشمسية للمصانع والمحلات',
      'توفير الكهرباء التجارية',
    ],
    keywords: ['تجاري', 'صناعي', 'مصنع', 'توفير', 'مضاعف'],
    answer:
      'غالباً نعم، لأن أغلب استهلاك المصانع والمحلات يكون نهاراً أثناء عمل الألواح مباشرة، كما أن حجم القدرات الأكبر يخفض كلفة الكيلوواط المركب ويجعل الاسترداد أسرع.',
  },
  {
    id: 'sav-08',
    category: 'savings',
    question: 'هل يفقد النظام كفاءته وتوفيره بشكل كبير بعد 10 سنوات؟',
    alternatives: [
      'هل إنتاج الطاقة يقل مع الوقت',
      'تدهور الألواح بعد سنوات',
    ],
    keywords: ['تدهور', 'كفاءة', 'سنوات', 'انخفاض', 'أداء'],
    answer:
      'انخفاض الإنتاج الطفيف في ألواح Jinko N-Type لا يتعدى ~0.4% سنوياً بعد السنة الأولى؛ أي أن اللوح يحتفظ بنحو 95% من قدرته بعد 10 سنوات وبأكثر من 87% حتى 30 سنة.',
  },
  {
    id: 'sav-09',
    category: 'savings',
    question: 'هل تستهلك الطاقة الشمسية تكاليف صيانة تقلل من التوفير؟',
    alternatives: [
      'مصاريف تشغيل الطاقة الشمسية السنوية',
      'تكاليف صيانة المنظومة',
    ],
    keywords: ['مصاريف', 'صيانة', 'تشغيل', 'تكلفة', 'منخفضة'],
    answer:
      'لا، تكاليف التشغيل شبه معدومة وتقتصر على تنظيف الألواح بالماء وفحص وقائي سنوي بسيط، ما يجعل صافي التوفير الشهري مرتفعاً ومستقراً.',
  },
  {
    id: 'sav-10',
    category: 'savings',
    question: 'هل ترفع منظومة الطاقة الشمسية من قيمة العقار أو المنزل؟',
    alternatives: [
      'تأثير الطاقة الشمسية على سعر البيت',
      'استثمار في العقار',
    ],
    keywords: ['عقار', 'منزل', 'قيمة', 'استثمار'],
    answer:
      'نعم، وجود منظومة شمسية معتمدة بانفرتر Deye وألواح Jinko وكفالات موثقة يضيف ميزة تنافسية وقيمة عقارية حقيقية للمبنى نظراً لانخفاض تكاليفه التشغيلية.',
  },

  // ===================================================================
  // 7. الصيانة والأعطال (Maintenance & Troubleshooting) — 10 أسئلة
  // ===================================================================
  {
    id: 'maint-01',
    category: 'maintenance',
    question: 'النظام لا ينتج كما في السابق ما السبب؟',
    alternatives: [
      'النظام بطل ينتج زي قبل',
      'ضعف إنتاج الطاقة الشمسية فجأة',
      'انخفاض كهرباء الألواح',
    ],
    keywords: ['ينتج', 'بطل', 'زي قبل', 'ضعف', 'انخفاض', 'سبب', 'إنتاج'],
    answer:
      'أبرز أسباب انخفاض الإنتاج هي: تراكم الغبار أو الطين على الألواح، سقوط ظل جديد (شجرة أو خزان)، فصل أحد قواطع الـ DC أو الـ String، أو ارتفاع درجة الحرارة/امتلاء البطاريات مع تفعيل Zero Export وعدم وجود حمل يستهلك الإنتاج. ننصح بتنظيف الألواح وفحص قراءة التطبيق، وإذا استمر الضعف تواصل مع فريق صيانة الروافد لفحص السلاسل والمقارنة.',
  },
  {
    id: 'maint-02',
    category: 'maintenance',
    question: 'كيف أنظف الألواح الشمسية بطريقة صحيحة وآمنة؟',
    alternatives: [
      'طريقة غسيل الألواح الشمسية',
      'هل أستخدم صابون على الألواح',
    ],
    keywords: ['تنظيف', 'غسيل', 'ماء', 'صابون', 'آمن'],
    answer:
      'نظف الألواح في الصباح الباكر أو بعد الغروب عندما تكون باردة حتى لا يتشقق الزجاج من الصدمة الحرارية، واستخدم ماءً فاتراً وفرشاة ناعمة أو ممسحة مطاطية دون منظفات كاشطة أو ضخ ماء عالي الضغط مباشرة على الحواف والوصلات.',
  },
  {
    id: 'maint-03',
    category: 'maintenance',
    question: 'الانفرتر يفصل أو يعطي إنذار Overload ما معناه؟',
    alternatives: [
      'انذار حمل زائد بالانفرتر',
      'الكهرباء بتفصل وترجع من الانفرتر',
    ],
    keywords: ['يفصل', 'إنذار', 'overload', 'حمل زائد', 'خطأ'],
    answer:
      'يعني تنبيه Overload أن الأجهزة المشغّلة لحظياً (خاصة عند انقطاع الشبكة على خط الـ Backup) تجاوزت قدرة الانفرتر أو تيار البطارية المسموح. خفف الأحمال الثقيلة المتزامنة مثل السخان والمكواة والمكيف في وقت واحد، وافحص اللوحة مع الفني إذا تكرر الأمر.',
  },
  {
    id: 'maint-04',
    category: 'maintenance',
    question: 'ما الفحص السنوي الوقائي الذي يحتاجه النظام الشمسي؟',
    alternatives: [
      'جدول الصيانة الدورية للنظام',
      'كم مرة أفحص الطاقة الشمسية',
    ],
    keywords: ['فحص', 'سنوي', 'وقائي', 'صيانة', 'دورية'],
    answer:
      'يشمل الفحص السنوي التأكد من سلامة وعزم ربط القواطع DC/AC، فحص مانعات الصواعق SPD، مراجعة حالة كوابل MC4 تحت الألواح، قياس مقاومة التأريض، وفحص توازن جهد خلايا البطاريات والتهوية.',
  },
  {
    id: 'maint-05',
    category: 'maintenance',
    question: 'انفرتر النظام لا يقرأ البطارية أو يظهر خطأ اتصال BMS، ماذا أفعل؟',
    alternatives: [
      'انقطاع الاتصال بين الانفرتر والبطارية',
      'خطأ BMS communication',
    ],
    keywords: ['اتصال', 'bms', 'خطأ', 'كيبل', 'بطارية', 'انفرتر'],
    answer:
      'يحدث ذلك غالباً بسبب ارتخاء كابل الاتصال CAN/RS485 بين البطارية والانفرتر أو الحاجة لإعادة تشغيل متزامنة (Power Cycle) أو ضبط بروتوكول الليثيوم؛ لا تقم بفتح الأسلاك أثناء الحمل وتواصل مع الدعم الفني لإرشادك أو إرسال فني مختص.',
  },
  {
    id: 'maint-06',
    category: 'maintenance',
    question: 'الانفرتر يعمل لكن شاشة الواي فاي لا ترسل بيانات للتطبيق؟',
    alternatives: [
      'توقف تطبيق المراقبة عن التحديث',
      'انقطاع الواي فاي عن الانفرتر',
    ],
    keywords: ['تطبيق', 'واي فاي', 'offline', 'داتالوجر', 'مراقبة'],
    answer:
      'تأكد من عدم تغير كلمة مرور الراوتر المنزلي أو ضعف إشارة Wi-Fi عند موقع الانفرتر؛ إعادة ربط قطعة الـ Wi-Fi بالشبكة المنزلية يعيد البث دون أي تأثير على إنتاج الكهرباء.',
  },
  {
    id: 'maint-07',
    category: 'maintenance',
    question: 'ماذا أفعل عند وجود عاصفة رعدية قوية أو صيانة في كهرباء المنطقة؟',
    alternatives: [
      'الإجراء الآمن وقت الصواعق',
      'فصل النظام وقت صيانة السطح',
    ],
    keywords: ['عاصفة', 'صواعق', 'فصل', 'أمان', 'قاطع'],
    answer:
      'النظام مجهز بمانعات صواعق SPD وتأريض، ولكن عند أعمال صيانة كهربائية مباشرة على السطح أو اللوحة الرئيسية يجب اتباع تسلسل الفصل الآمن (فصل قاطع AC أولاً ثم DC) وعند الإعادة يبدأ الفني بـ DC ثم AC.',
  },
  {
    id: 'maint-08',
    category: 'maintenance',
    question: 'ألاحظ سخونة في لوحة القواطع أو رائحة غير طبيعية، ما التصرف السريع؟',
    alternatives: [
      'سخونة قاطع الطاقة الشمسية',
      'طوارئ كهربائية بالنظام',
    ],
    keywords: ['سخونة', 'قاطع', 'حرارة', 'طوارئ', 'تلامس'],
    answer:
      'توقف فوراً عن تحميل الأجهزة، افصل قاطع الـ AC ثم قاطع الـ DC، وتواصل فوراً مع فريق الطوارئ والصيانة في شركة الروافد لفحص التلامس وعزم شد البراغي وتبديل أي قاطع متضرر قبل إعادة التشغيل.',
  },
  {
    id: 'maint-09',
    category: 'maintenance',
    question: 'هل إذا تعطل لوح واحد يتوقف النظام الشمسي بالكامل؟',
    alternatives: [
      'عطل في لوح واحد هل يوقف الكل',
      'استبدال لوح تالف',
    ],
    keywords: ['لوح', 'تعطل', 'تالف', 'استبدال', 'توقف'],
    answer:
      'بفضل تقسيم الألواح إلى سلاسل (Strings) ومداخل MPPT مستقلة وبوجود ديودات الحماية Bypass في ألواح Jinko، لا يتعطل النظام بأكمله ويمكن فحص وعزل السلسلة المتأثرة أو استبدال اللوح المتضرر بسهولة.',
  },
  {
    id: 'maint-10',
    category: 'maintenance',
    question: 'لماذا يتوقف الانفرتر العادي (On-Grid) عند انقطاع كهرباء البلدية؟',
    alternatives: [
      'عندي أون جريد وانطفا لما قطعت الكهرباء',
      'ميزة Anti-Islanding',
    ],
    keywords: ['on-grid', 'انقطاع', 'توقف', 'أمان', 'بلدية'],
    answer:
      'هذا سلوك أمان عالمي إلزامي (Anti-Islanding) يمنع الانفرتر العادي من ضخ كهرباء إلى خطوط شركة الكهرباء المقطوعة لحماية عمال الصيانة. وللاستمرار في التشغيل أثناء الانقطاع يلزم نظام هجين مع بطاريات.',
  },

  // ===================================================================
  // 8. الضمان والكفالات (Warranty) — 5 أسئلة
  // ===================================================================
  {
    id: 'war-01',
    category: 'warranty',
    question: 'ما هي مدة كفالة الألواح الشمسية Jinko؟',
    alternatives: [
      'ضمان ألواح جينكو كم سنة',
      'كفالة المصنع والأداء للألواح',
    ],
    keywords: ['كفالة', 'ضمان', 'ألواح', 'jinko', '25', '30'],
    answer:
      'تتمتع ألواح Jinko Solar N-Type بضمان مصنعي على العيوب الإنتاجية يمتد عادة 12 إلى 15 سنة، وضمان أداء خطي رسمي يمتد 25 إلى 30 سنة يضمن بقاء كفاءة الإنتاج فوق 87%.',
  },
  {
    id: 'war-02',
    category: 'warranty',
    question: 'ما هي مدة كفالة إنفرترات Deye؟',
    alternatives: [
      'ضمان انفرتر Deye كم سنة',
      'كفالة أجهزة داي',
    ],
    keywords: ['كفالة', 'ضمان', 'انفرتر', 'deye', '5 سنوات'],
    answer:
      'تأتي إنفرترات Deye المعتمدة لدى شركة الروافد بكفالة مصنعية رسمية تصل إلى 5 سنوات (مع توفر خيارات تمديد أو كفالات خاصة لبعض الفئات وفق العقد)، وتشمل متابعة الوكيل المعتمد وقطع الغيار.',
  },
  {
    id: 'war-03',
    category: 'warranty',
    question: 'ما هي مدة كفالة بطاريات الليثيوم (HV و LV)؟',
    alternatives: [
      'ضمان بطاريات الليثيوم كم سنة',
      'كفالة بطاريات Deye و Pylontech',
    ],
    keywords: ['كفالة', 'ضمان', 'بطاريات', 'ليثيوم', '10', '5'],
    answer:
      'تتمتع بطاريات الليثيوم LiFePO4 المعتمدة (سواء LV مثل Deye وPylontech أو HV وحدات 5kWh) بكفالة مصنعية تتراوح بين 5 و10 سنوات أو 6000 دورة شحن حسب الموديل وشروط التشغيل الموثقة بالعقد.',
  },
  {
    id: 'war-04',
    category: 'warranty',
    question: 'هل تشمل الكفالة أعمال التركيب والهياكل والصيانة الأولية؟',
    alternatives: [
      'ضمان التركيب من شركة الروافد',
      'فترة الصيانة المجانية بعد التركيب',
    ],
    keywords: ['تركيب', 'هياكل', 'صيانة', 'مجانية', 'ضمان'],
    answer:
      'نعم، تمنح شركة الروافد كفالة تنفيذية على جودة التركيب، العزل، الهياكل، واللوحات الكهربائية، إضافة إلى فترة متابعة وصيانة دورية مجانية منصوص عليها بوضوح في عقد الاتفاق.',
  },
  {
    id: 'war-05',
    category: 'warranty',
    question: 'ما الأمور التي قد تُخرج المعدات من الكفالة ويجب تجنبها؟',
    alternatives: [
      'شروط الحفاظ على الكفالة',
      'أشياء تلغي ضمان الانفرتر أو البطارية',
    ],
    keywords: ['شروط', 'تلغي', 'خروج', 'كفالة', 'العبث'],
    answer:
      'للحفاظ على سريان الكفالة يجب عدم فتح الأغطية الداخلية للانفرتر أو البطاريات من غير المختصين، وعدم تعديل إعدادات الحماية الجوهرية، والالتزام بالتأريض ومانعات الصواعق وبيئة التهوية السليمة.',
  },

  // ===================================================================
  // 9. شركة الروافد وخدماتها (Company & Services) — 10 أسئلة
  // ===================================================================
  {
    id: 'comp-01',
    category: 'company',
    question: 'من هي شركة الروافد لحلول الطاقة البديلة؟',
    alternatives: [
      'معلومات عن شركة الروافد',
      'عرفني على شركة الروافد للطاقة',
    ],
    keywords: ['الروافد', 'شركة', 'من هي', 'نبذة', 'تعريف'],
    answer:
      'شركة الروافد لحلول الطاقة البديلة هي شركة هندسية وتجارية متخصصة في تصميم وتوريد وتنفيذ أنظمة الطاقة الشمسية وتخزين الطاقة (المنازل، المشاريع التجارية والصناعية، والآبار الزراعية) في الخليل وفلسطين باستخدام علامات عالمية معتمدة مثل Deye وJinko.',
  },
  {
    id: 'comp-02',
    category: 'company',
    question: 'أين يقع مقر شركة الروافد وما هي المناطق التي تغطيها؟',
    alternatives: [
      'موقع شركة الروافد في الخليل',
      'هل تركبون خارج الخليل في الضفة',
    ],
    keywords: ['موقع', 'عنوان', 'الخليل', 'مدن', 'مناطق', 'فلسطين'],
    answer:
      'يقع المقر الرئيسي لشركة الروافد في الخليل – فلسطين، وتغطي فرقنا الهندسية والتنفيذية مشاريع الخليل وقراها وكافة محافظات الضفة الغربية حسب حجم المشروع.',
  },
  {
    id: 'comp-03',
    category: 'company',
    question: 'كيف يمكنني التواصل المباشر مع فريق الروافد؟',
    alternatives: [
      'رقم هاتف أو واتساب شركة الروافد',
      'بدي أحكي مع مهندس في الروافد',
    ],
    keywords: ['تواصل', 'رقم', 'واتساب', 'هاتف', 'مهندس'],
    answer:
      'يمكنك التواصل مباشرة عبر زر الواتساب أو نموذج طلب المعاينة المجانية هنا في الموقع (0599973304)، كما يمكنك إرسال نتائج الحاسبة الذكية مباشرة إلى فريق الهندسة لدراسة موقعك.',
  },
  {
    id: 'comp-04',
    category: 'company',
    question: 'ما الخدمات التي تقدمها شركة الروافد غير الأنظمة المنزلية؟',
    alternatives: [
      'خدمات الروافد للآبار والمصانع والشركات',
      'هل تركبون للمزارع والمحطات التجارية',
    ],
    keywords: ['خدمات', 'تجارية', 'زراعية', 'آبار', 'مضخات', 'شركات'],
    answer:
      'تشمل خدمات الروافد: محطات On-Grid التجارية والمصانع حتى مئات الكيلوواط، الأنظمة الهجينة بتخزين HV للمنازل والمنشآت، أنظمة ضخ المياه والآبار الزراعية VFD، الأنظمة المستقلة Off-Grid، وعقود الصيانة وتطوير الأنظمة القائمة.',
  },
  {
    id: 'comp-05',
    category: 'company',
    question: 'لماذا أختار شركة الروافد لتنفيذ مشروعي الشمسي؟',
    alternatives: [
      'شو بميز شركة الروافد عن غيرها',
      'نقاط قوة شركة الروافد',
    ],
    keywords: ['أختار', 'يميز', 'جودة', 'خبرة', 'معايير', 'ثقة'],
    answer:
      'نتميز في الروافد بالتصميم الهندسي الدقيق (مع احتساب معامل التغطية +25% واختيار بطاريات LV/HV المناسبة فعلياً لا عشوائياً)، اعتماد تجهيزات أصلية من Deye وJinko، لوحات حماية وتأريض احترافية، عقود واضحة، ودعم فني مستمر بعد البيع.',
  },
  {
    id: 'comp-06',
    category: 'company',
    question: 'هل لديكم مشاريع سابقة منفذة يمكنني الاطلاع عليها؟',
    alternatives: [
      'وين بشوف مشاريع شركة الروافد',
      'نماذج أعمالكم في الطاقة الشمسية',
    ],
    keywords: ['مشاريع', 'أعمال', 'سابقة', 'صور', 'نماذج'],
    answer:
      'نعم، يمكنك استعراض قسم المشاريع المنفذة هنا في الموقع للاطلاع على مشاريع سكنية وتجارية وزراعية مزودة بمعدات Deye وJinko، كما يسعد مهندسونا بمشاركة دراسات حالة مشابهة لحالتك عند التواصل.',
  },
  {
    id: 'comp-07',
    category: 'company',
    question: 'هل توفر الروافد حلاً لهبوط الجهد أو انقطاع الكهرباء المتكرر في منطقتي؟',
    alternatives: [
      'الكهرباء عندنا بتقطع كثير شو الحل',
      'نظام طوارئ ضد الانقطاع المتكرر',
    ],
    keywords: ['انقطاع', 'متكرر', 'طوارئ', 'حل', 'ثابت'],
    answer:
      'بالتأكيد، نُصمم لك نظام Deye هجين بقدرة تخزين LiFePO4 (LV أو HV حسب أحمالك) مع فصل الأحمال غير الضرورية عن خط الطوارئ إذا لزم، لضمان بقاء الإنارة والإنترنت والأجهزة الأساسية تعمل باستقرار طوال وقت الانقطاع.',
  },
  {
    id: 'comp-08',
    category: 'company',
    question: 'هل توفر شركة الروافد خدمات الصيانة لأنظمة لم تقم بتركيبها؟',
    alternatives: [
      'عندي نظام مركب من شركة ثانية وبدي صيانة',
      'إصلاح نظام شمسية قديم',
    ],
    keywords: ['صيانة', 'إصلاح', 'شركة ثانية', 'فحص', 'أعطال'],
    answer:
      'نعم، يقدم قسم الصيانة والخدمة الهندسية في الروافد خدمات الفحص، حل الأعطال، إعادة ترتيب لوحات الحماية، وتحديث الأنظمة القائمة أياً كان منفذها الأصلي.',
  },
  {
    id: 'comp-09',
    category: 'company',
    question: 'كيف تضمنون أن الألواح والانفرترات أصلية وليست مقلدة؟',
    alternatives: [
      'التأكد من أصلية ألواح Jinko وانفرتر Deye',
      'الباركود والسيريال للمعدات',
    ],
    keywords: ['أصلي', 'مقلد', 'سيريال', 'باركود', 'ضمان', 'شهادة'],
    answer:
      'نعمل عبر التوريد المعتمد وتُسجل الأرقام التسلسلية (Serial Numbers) للألواح والانفرتر والبطاريات في العقد الرسمي ويمكن مطابقتها عبر مواقع وتطبيقات المصنعين الرسميين Deye وJinko.',
  },
  {
    id: 'comp-10',
    category: 'company',
    question: 'ماذا بعد استخدام الحاسبة الذكية في الموقع؟ ما الخطوة التالية؟',
    alternatives: [
      'خلصت حساب المنظومة شو أسوي هسا',
      'الخطوة الجاي بعد الحاسبة',
    ],
    keywords: ['خطوة', 'التالية', 'حاسبة', 'تأكيد', 'معاينة'],
    answer:
      'بعد حصولك على التوصية الهندسية الأولية، اضغط على زر "تحويل التوصية إلى طلب معاينة" أو أرسل الملخص عبر واتساب ليتواصل معك مهندس الروافد لتحديد موعد الكشف المجاني وإصدار عرض السعر الرسمي النهائي.',
  },
];

// Sanity verification helper used by tests
export const SOLAR_KNOWLEDGE_CATEGORY_COUNTS: Record<SolarQaCategory, number> =
  SOLAR_KNOWLEDGE_QA_DATASET.reduce(
    (acc, item) => {
      acc[item.category] = (acc[item.category] || 0) + 1;
      return acc;
    },
    {
      billing: 0,
      panels: 0,
      inverters: 0,
      batteries: 0,
      pricing: 0,
      savings: 0,
      maintenance: 0,
      warranty: 0,
      company: 0,
    } as Record<SolarQaCategory, number>
  );
