import { Product } from '../types';

export type ProfitCategoryKey = Product['category'];

export const DEFAULT_PROFIT_PERCENT_BY_CATEGORY: Record<ProfitCategoryKey, number> = {
  panels: 10,
  inverters: 15,
  batteries: 20,
  wind: 15,
  breakers: 15,
  cables: 15,
  mounting: 15,
  accessories: 15,
};

export function getDefaultProfitPercentageForCategory(category: ProfitCategoryKey): number {
  return DEFAULT_PROFIT_PERCENT_BY_CATEGORY[category] ?? 15;
}

export function roundPriceValue(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.round(val * 100) / 100;
}

export function calculateSellingPriceFromPurchase(
  purchasePrice: number,
  profitPercentage: number
): number {
  const safeCost = Number.isFinite(purchasePrice) ? Math.max(0, purchasePrice) : 0;
  const safeProfit = Number.isFinite(profitPercentage) ? profitPercentage : 0;
  return roundPriceValue(safeCost * (1 + safeProfit / 100));
}

export function calculateProfitPercentageFromPrices(
  purchasePrice: number,
  sellingPrice: number
): number {
  if (!Number.isFinite(purchasePrice) || purchasePrice <= 0) return 0;
  if (!Number.isFinite(sellingPrice)) return 0;
  return roundPriceValue(((sellingPrice - purchasePrice) / purchasePrice) * 100);
}

export interface NormalizedExcelCategory {
  category: Product['category'];
  subTypeLabel: string;
}

const CATEGORY_MATCHERS: Array<{ patterns: string[]; category: Product['category']; subTypeLabel: string }> = [
  {
    patterns: ['solar_panel', 'solar panel', 'solar panels', 'panel', 'panels', 'لوح', 'ألواح', 'ألواح شمسية', 'الواح'],
    category: 'panels',
    subTypeLabel: 'ألواح شمسية',
  },
  {
    patterns: ['inverter', 'inverters', 'hybrid inverter', 'hybrid low voltage', 'hybrid high voltage', 'انفيرتر', 'عاكس', 'عواكس'],
    category: 'inverters',
    subTypeLabel: 'انفيرتر',
  },
  {
    patterns: ['bms', 'high voltage control box', 'control box'],
    category: 'batteries',
    subTypeLabel: 'BMS',
  },
  {
    patterns: ['storage cabinet', 'cabinet', 'خزانة تخزين'],
    category: 'batteries',
    subTypeLabel: 'Storage Cabinet',
  },
  {
    patterns: ['battery', 'batteries', 'battery lv', 'battery hv', 'battery pack', 'lv', 'hv', 'بطارية', 'بطاريات'],
    category: 'batteries',
    subTypeLabel: 'بطارية',
  },
  {
    patterns: ['wind', 'طاقة الرياح', 'رياح', 'توربين'],
    category: 'wind',
    subTypeLabel: 'طاقة الرياح',
  },
  {
    patterns: ['breaker', 'breakers', 'protection', 'قاطع', 'قواطع', 'حماية', 'قواطع وحماية'],
    category: 'breakers',
    subTypeLabel: 'قواطع وحماية',
  },
  {
    patterns: ['cable', 'cables', 'كوابل', 'كابلات', 'أسلاك'],
    category: 'cables',
    subTypeLabel: 'كابلات',
  },
  {
    patterns: ['mounting', 'structure', 'هياكل', 'حديد', 'هياكل تثبيت'],
    category: 'mounting',
    subTypeLabel: 'هياكل تثبيت',
  },
  {
    patterns: ['accessory', 'accessories', 'ملحقات', 'اكسسوارات'],
    category: 'accessories',
    subTypeLabel: 'ملحقات',
  },
];

export function normalizeCategoryInput(raw: unknown): NormalizedExcelCategory | null {
  const cleaned = String(raw ?? '').trim().toLowerCase();
  if (!cleaned) return null;
  for (const matcher of CATEGORY_MATCHERS) {
    if (matcher.patterns.some((p) => cleaned === p || cleaned.includes(p))) {
      return { category: matcher.category, subTypeLabel: matcher.subTypeLabel };
    }
  }
  return null;
}
