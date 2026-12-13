import { AppSettings, Currency, OfficialCurrencyCode } from '../types';
import { COMPANY_INFO } from '../mockData';
import { DEFAULT_COMPANY_PRICING_SETTINGS } from '../services/pricingEngine';

export const APP_SETTINGS_STORAGE_KEY = 'rawafid_app_settings_v1';

export const CURRENCY_META: Record<
  OfficialCurrencyCode,
  { code: OfficialCurrencyCode; symbol: string; nameAr: string; label: string }
> = {
  ILS: { code: 'ILS', symbol: '₪', nameAr: 'شيكل إسرائيلي جديد', label: 'شيكل (₪ ILS)' },
  USD: { code: 'USD', symbol: '$', nameAr: 'دولار أمريكي', label: 'دولار ($ USD)' },
  JOD: { code: 'JOD', symbol: 'د.أ', nameAr: 'دينار أردني', label: 'دينار أردني (د.أ JOD)' },
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  companyNameAr: COMPANY_INFO.nameAr,
  companyNameEn: COMPANY_INFO.nameEn,
  taglineAr: COMPANY_INFO.taglineAr,
  taglineEn: COMPANY_INFO.taglineEn,
  locationAr: COMPANY_INFO.locationAr,
  locationEn: COMPANY_INFO.locationEn,
  agentsAr: COMPANY_INFO.agentsAr,
  agentsEn: COMPANY_INFO.agentsEn,
  managers: COMPANY_INFO.managers,
  logoDataUrl: '/assets/aistudio/Gemini_Generated_Image_7v850s7v850s7v85_5d6d6eab.jpg',
  officialCurrency: 'ILS',
  ilsPerUsd: 3.65,
  ilsPerJod: 5.15,
  vatRate: 16,
  displayDensity: 'comfortable',
  allowUncappedInputs: true,
  showPriceWarnings: true,
  showEngineeringWarnings: true,
  convertDisplayByRate: true,
  theme: 'light',
  expiryAlertWindowDays: 30,
  pricingConfig: DEFAULT_COMPANY_PRICING_SETTINGS,
};

export function loadAppSettings(): AppSettings {
  return DEFAULT_APP_SETTINGS;
}

export function getCurrencySymbol(settings?: AppSettings): string {
  const code = settings?.officialCurrency || 'ILS';
  return CURRENCY_META[code]?.symbol || '₪';
}

export function getStoredExchangeRates(
  baseSettings: AppSettings,
  currencies?: Currency[]
): { ilsPerUsd: number; ilsPerJod: number } {
  const ilsFromStore = currencies?.find((c) => c.code === 'ILS')?.rateToUSD;
  const jodFromStore = currencies?.find((c) => c.code === 'JOD')?.rateToUSD;
  const ilsPerUsd =
    ilsFromStore && ilsFromStore > 0 ? ilsFromStore : baseSettings.ilsPerUsd > 0 ? baseSettings.ilsPerUsd : 3.65;
  const ilsPerJod =
    baseSettings.ilsPerJod > 0
      ? baseSettings.ilsPerJod
      : jodFromStore && jodFromStore > 0
      ? Number((ilsPerUsd / jodFromStore).toFixed(2))
      : 5.15;
  return { ilsPerUsd, ilsPerJod };
}

export function resolveCurrencySettings(
  baseSettings: AppSettings,
  targetCurrency: OfficialCurrencyCode,
  currencies?: Currency[]
): AppSettings {
  const { ilsPerUsd, ilsPerJod } = getStoredExchangeRates(baseSettings, currencies);
  return {
    ...baseSettings,
    officialCurrency: targetCurrency,
    ilsPerUsd,
    ilsPerJod,
    convertDisplayByRate: true,
  };
}

export function convertIlsToDisplay(amountInIls: number, settings?: AppSettings): number {
  if (!Number.isFinite(amountInIls)) return 0;
  if (!settings || !settings.convertDisplayByRate || settings.officialCurrency === 'ILS') {
    return amountInIls;
  }
  if (settings.officialCurrency === 'USD') {
    const rate = settings.ilsPerUsd > 0 ? settings.ilsPerUsd : 3.65;
    return Number((amountInIls / rate).toFixed(2));
  }
  if (settings.officialCurrency === 'JOD') {
    const rate = settings.ilsPerJod > 0 ? settings.ilsPerJod : 5.15;
    return Number((amountInIls / rate).toFixed(2));
  }
  return amountInIls;
}

export function convertDisplayToIls(amountInDisplay: number, settings?: AppSettings): number {
  if (!Number.isFinite(amountInDisplay)) return 0;
  if (!settings || !settings.convertDisplayByRate || settings.officialCurrency === 'ILS') {
    return amountInDisplay;
  }
  if (settings.officialCurrency === 'USD') {
    const rate = settings.ilsPerUsd > 0 ? settings.ilsPerUsd : 3.65;
    return Number((amountInDisplay * rate).toFixed(2));
  }
  if (settings.officialCurrency === 'JOD') {
    const rate = settings.ilsPerJod > 0 ? settings.ilsPerJod : 5.15;
    return Number((amountInDisplay * rate).toFixed(2));
  }
  return amountInDisplay;
}

export function formatMoney(amountInIls: number, settings?: AppSettings): string {
  const val = convertIlsToDisplay(amountInIls, settings);
  const sym = getCurrencySymbol(settings);
  const formatted = val.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return settings?.officialCurrency === 'USD' ? `$${formatted}` : `${formatted} ${sym}`;
}
