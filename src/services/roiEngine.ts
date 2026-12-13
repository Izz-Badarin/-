import { CustomerRoiAssumptions } from '../types';
import { roundPricingMoney } from './pricingEngine';

export interface RoiMissingField {
  key: keyof CustomerRoiAssumptions;
  labelAr: string;
  labelEn: string;
}

export interface RoiValidationResult {
  isValid: boolean;
  missingFields: RoiMissingField[];
}

export interface RoiMonthlyPoint {
  monthIndex: number;
  monthAr: string;
  monthEn: string;
  generationKwh: number;
  consumptionKwh: number;
  estimatedSavingsIls: number;
}

export interface RoiYearlyCashflowPoint {
  year: number;
  generationKwh: number;
  grossSavingsIls: number;
  omCostIls: number;
  netSavingsIls: number;
  cumulativeSavingsIls: number;
  netPositionIls: number;
}

export interface RoiReportResult {
  isValid: boolean;
  missingFields: RoiMissingField[];
  assumptions: CustomerRoiAssumptions;
  estimatedMonthlyGenerationKwh: number;
  estimatedAnnualGenerationKwh: number;
  annualConsumptionKwh: number;
  directSelfConsumedKwh: number;
  batteryShiftedKwh: number;
  exportedSurplusKwh: number;
  gridImportKwh: number;
  estimatedMonthlySavingsIls: number;
  estimatedAnnualGrossSavingsIls: number;
  estimatedAnnualNetSavingsIls: number;
  simplePaybackYears: number;
  cumulativePaybackYears: number;
  totalNetSavingsOverHorizonIls: number;
  roiPercent: number;
  monthlySeries: RoiMonthlyPoint[];
  yearlySeries: RoiYearlyCashflowPoint[];
  disclaimerAr: string;
  disclaimerEn: string;
}

const SEASONAL_SOLAR_WEIGHTS = [
  0.72, 0.8, 0.98, 1.08, 1.18, 1.25, 1.28, 1.22, 1.09, 0.94, 0.78, 0.68,
];

const MONTHS_META = [
  { ar: 'يناير', en: 'Jan' },
  { ar: 'فبراير', en: 'Feb' },
  { ar: 'مارس', en: 'Mar' },
  { ar: 'أبريل', en: 'Apr' },
  { ar: 'مايو', en: 'May' },
  { ar: 'يونيو', en: 'Jun' },
  { ar: 'يوليو', en: 'Jul' },
  { ar: 'أغسطس', en: 'Aug' },
  { ar: 'سبتمبر', en: 'Sep' },
  { ar: 'أكتوبر', en: 'Oct' },
  { ar: 'نوفمبر', en: 'Nov' },
  { ar: 'ديسمبر', en: 'Dec' },
];

export const ROI_REGION_PRESETS: Array<{
  id: string;
  labelAr: string;
  labelEn: string;
  peakSunHours: number;
}> = [
  { id: 'hebron', labelAr: 'الخليل وجنوب الضفة', labelEn: 'Hebron & South West Bank', peakSunHours: 5.4 },
  { id: 'jerusalem', labelAr: 'القدس ورام الله والوسط', labelEn: 'Jerusalem & Central West Bank', peakSunHours: 5.3 },
  { id: 'nablus', labelAr: 'نابلس والشمال', labelEn: 'Nablus & North West Bank', peakSunHours: 5.2 },
  { id: 'jericho', labelAr: 'أريحا والأغوار', labelEn: 'Jericho & Jordan Valley', peakSunHours: 5.8 },
  { id: 'gaza', labelAr: 'قطاع غزة والساحل', labelEn: 'Gaza & Coastal Plain', peakSunHours: 5.35 },
];

export function validateRoiInputs(
  assumptions: Partial<CustomerRoiAssumptions>
): RoiValidationResult {
  const missingFields: RoiMissingField[] = [];
  if (!(Number(assumptions.monthlyConsumptionKwh) > 0)) {
    missingFields.push({
      key: 'monthlyConsumptionKwh',
      labelAr: 'الاستهلاك الشهري (kWh)',
      labelEn: 'Monthly Consumption (kWh)',
    });
  }
  if (!(Number(assumptions.electricityTariffIls) > 0)) {
    missingFields.push({
      key: 'electricityTariffIls',
      labelAr: 'تعرفة الكهرباء (₪/kWh)',
      labelEn: 'Electricity Tariff (per kWh)',
    });
  }
  if (!(Number(assumptions.systemKwp) > 0)) {
    missingFields.push({
      key: 'systemKwp',
      labelAr: 'قدرة المنظومة (kWp)',
      labelEn: 'System Capacity (kWp)',
    });
  }
  if (!(Number(assumptions.systemPriceIls) > 0)) {
    missingFields.push({
      key: 'systemPriceIls',
      labelAr: 'سعر المنظومة للعميل',
      labelEn: 'System Customer Price',
    });
  }
  if (!(Number(assumptions.regionPeakSunHours) > 0)) {
    missingFields.push({
      key: 'regionPeakSunHours',
      labelAr: 'ساعات الذروة الشمسية للمنطقة',
      labelEn: 'Region Peak Sun Hours',
    });
  }
  if (!(Number(assumptions.analysisYears) >= 1)) {
    missingFields.push({
      key: 'analysisYears',
      labelAr: 'فترة تحليل العائد (سنوات)',
      labelEn: 'Analysis Period (Years)',
    });
  }

  return {
    isValid: missingFields.length === 0,
    missingFields,
  };
}

/**
 * Computes transparent customer-facing ROI & Payback report.
 * - Blocks calculation when required customer inputs are missing.
 * - Strictly avoids double-counting direct self-consumption and battery-shifted energy.
 * - Never leaks company costs, margins, or markups.
 */
export function computeCustomerRoiReport(
  raw: CustomerRoiAssumptions
): RoiReportResult {
  const assumptions: CustomerRoiAssumptions = {
    monthlyConsumptionKwh: Math.max(0, Number(raw.monthlyConsumptionKwh) || 0),
    electricityTariffIls: Math.max(0, Number(raw.electricityTariffIls) || 0),
    monthlyBillIls: Math.max(0, Number(raw.monthlyBillIls) || 0),
    systemKwp: Math.max(0, Number(raw.systemKwp) || 0),
    regionPeakSunHours: Math.max(0, Number(raw.regionPeakSunHours) || 0),
    systemLossPercent: Math.min(50, Math.max(0, Number(raw.systemLossPercent) || 14)),
    selfConsumptionPercent: Math.min(100, Math.max(0, Number(raw.selfConsumptionPercent) || 55)),
    exportTariffIls: Math.max(0, Number(raw.exportTariffIls) || 0),
    systemPriceIls: Math.max(0, Number(raw.systemPriceIls) || 0),
    annualOmCostIls: Math.max(0, Number(raw.annualOmCostIls) || 0),
    annualDegradationPercent: Math.min(5, Math.max(0, Number(raw.annualDegradationPercent) || 0.5)),
    batteryTotalKwh: Math.max(0, Number(raw.batteryTotalKwh) || 0),
    batteryUsableFraction: Math.min(0.95, Math.max(0.5, Number(raw.batteryUsableFraction) || 0.85)),
    analysisYears: Math.min(30, Math.max(0, Math.round(Number(raw.analysisYears) || 0))),
    regionLabel: raw.regionLabel,
  };

  const validation = validateRoiInputs(assumptions);
  const disclaimerAr =
    'هذه الأرقام تقديرية بالاستناد إلى بيانات الاستهلاك والتعرفة والإشعاع الشمسي المدخلة، ولا تُعد ضماناً تعاقدياً ملزماً ضد تقلبات الطقس أو تغيير تعرفات الكهرباء.';
  const disclaimerEn =
    'Figures are engineering estimates based on supplied consumption, tariff, and irradiance assumptions, and do not constitute a utility or weather guarantee.';

  if (!validation.isValid) {
    return {
      isValid: false,
      missingFields: validation.missingFields,
      assumptions,
      estimatedMonthlyGenerationKwh: 0,
      estimatedAnnualGenerationKwh: 0,
      annualConsumptionKwh: 0,
      directSelfConsumedKwh: 0,
      batteryShiftedKwh: 0,
      exportedSurplusKwh: 0,
      gridImportKwh: 0,
      estimatedMonthlySavingsIls: 0,
      estimatedAnnualGrossSavingsIls: 0,
      estimatedAnnualNetSavingsIls: 0,
      simplePaybackYears: 0,
      cumulativePaybackYears: 0,
      totalNetSavingsOverHorizonIls: 0,
      roiPercent: 0,
      monthlySeries: [],
      yearlySeries: [],
      disclaimerAr,
      disclaimerEn,
    };
  }

  const perfFactor = Math.max(0.4, 1 - assumptions.systemLossPercent / 100);
  const year1AnnualGenerationKwh = roundPricingMoney(
    assumptions.systemKwp * assumptions.regionPeakSunHours * 365 * perfFactor
  );
  const estimatedMonthlyGenerationKwh = roundPricingMoney(year1AnnualGenerationKwh / 12);
  const annualConsumptionKwh = roundPricingMoney(assumptions.monthlyConsumptionKwh * 12);

  // Allocation WITHOUT double counting:
  // 1) Direct solar daytime consumption capped by consumption and daytime self-consumption share
  const directSelfConsumedKwh = roundPricingMoney(
    Math.min(
      annualConsumptionKwh,
      year1AnnualGenerationKwh * (assumptions.selfConsumptionPercent / 100)
    )
  );
  // 2) Remaining solar surplus available for battery charging or grid export
  const remainingSolarSurplusKwh = Math.max(0, year1AnnualGenerationKwh - directSelfConsumedKwh);
  // 3) Remaining unmet night/evening load
  const remainingUnmetLoadKwh = Math.max(0, annualConsumptionKwh - directSelfConsumedKwh);
  // 4) Annual battery shifting capability (usable DoD * round-trip efficiency 88%)
  const batteryAnnualPotentialKwh =
    assumptions.batteryTotalKwh > 0
      ? assumptions.batteryTotalKwh * (assumptions.batteryUsableFraction || 0.85) * 365 * 0.88
      : 0;
  // 5) Actual battery-shifted solar energy (cannot exceed remaining surplus OR remaining unmet load)
  const batteryShiftedKwh = roundPricingMoney(
    Math.min(remainingSolarSurplusKwh, remainingUnmetLoadKwh, batteryAnnualPotentialKwh)
  );
  // 6) Remaining exported surplus after direct + battery shifting
  const exportedSurplusKwh = roundPricingMoney(
    Math.max(0, remainingSolarSurplusKwh - batteryShiftedKwh)
  );
  // 7) Any grid import still needed
  const gridImportKwh = roundPricingMoney(
    Math.max(0, annualConsumptionKwh - directSelfConsumedKwh - batteryShiftedKwh)
  );

  const allocateEnergySavings = (genKwh: number): number => {
    const direct = Math.min(
      annualConsumptionKwh,
      genKwh * (assumptions.selfConsumptionPercent / 100)
    );
    const surplus = Math.max(0, genKwh - direct);
    const unmet = Math.max(0, annualConsumptionKwh - direct);
    const batShifted = Math.min(surplus, unmet, batteryAnnualPotentialKwh);
    const exported = Math.max(0, surplus - batShifted);
    return roundPricingMoney(
      (direct + batShifted) * assumptions.electricityTariffIls +
        exported * assumptions.exportTariffIls
    );
  };

  const estimatedAnnualGrossSavingsIls = allocateEnergySavings(year1AnnualGenerationKwh);
  const estimatedAnnualNetSavingsIls = roundPricingMoney(
    estimatedAnnualGrossSavingsIls - assumptions.annualOmCostIls
  );
  const estimatedMonthlySavingsIls = roundPricingMoney(estimatedAnnualNetSavingsIls / 12);

  const simplePaybackYears =
    estimatedAnnualNetSavingsIls > 0
      ? Number((assumptions.systemPriceIls / estimatedAnnualNetSavingsIls).toFixed(1))
      : 0;

  const monthlySeries: RoiMonthlyPoint[] = MONTHS_META.map((m, idx) => {
    const gen = roundPricingMoney(estimatedMonthlyGenerationKwh * SEASONAL_SOLAR_WEIGHTS[idx]);
    const cons = roundPricingMoney(assumptions.monthlyConsumptionKwh);
    const directM = Math.min(cons, gen * (assumptions.selfConsumptionPercent / 100));
    const surplusM = Math.max(0, gen - directM);
    const unmetM = Math.max(0, cons - directM);
    const batCapM = batteryAnnualPotentialKwh / 12;
    const batM = Math.min(surplusM, unmetM, batCapM);
    const expM = Math.max(0, surplusM - batM);
    const grossM = (directM + batM) * assumptions.electricityTariffIls + expM * assumptions.exportTariffIls;
    const netM = roundPricingMoney(grossM - assumptions.annualOmCostIls / 12);
    return {
      monthIndex: idx + 1,
      monthAr: m.ar,
      monthEn: m.en,
      generationKwh: gen,
      consumptionKwh: cons,
      estimatedSavingsIls: netM,
    };
  });

  const yearlySeries: RoiYearlyCashflowPoint[] = [];
  let cumulativeSavings = 0;
  let cumulativePaybackYears = 0;
  let prevCum = 0;

  for (let yr = 1; yr <= assumptions.analysisYears; yr += 1) {
    const degFactor = Math.pow(1 - assumptions.annualDegradationPercent / 100, yr - 1);
    const yrGen = roundPricingMoney(year1AnnualGenerationKwh * degFactor);
    const gross = allocateEnergySavings(yrGen);
    const net = roundPricingMoney(gross - assumptions.annualOmCostIls);
    prevCum = cumulativeSavings;
    cumulativeSavings = roundPricingMoney(cumulativeSavings + net);

    if (
      cumulativePaybackYears === 0 &&
      cumulativeSavings >= assumptions.systemPriceIls &&
      net > 0
    ) {
      const remainingAtStart = assumptions.systemPriceIls - prevCum;
      cumulativePaybackYears = Number((yr - 1 + remainingAtStart / net).toFixed(1));
    }

    yearlySeries.push({
      year: yr,
      generationKwh: yrGen,
      grossSavingsIls: gross,
      omCostIls: assumptions.annualOmCostIls,
      netSavingsIls: net,
      cumulativeSavingsIls: cumulativeSavings,
      netPositionIls: roundPricingMoney(cumulativeSavings - assumptions.systemPriceIls),
    });
  }

  const totalNetSavingsOverHorizonIls = roundPricingMoney(
    cumulativeSavings - assumptions.systemPriceIls
  );
  const roiPercent =
    assumptions.systemPriceIls > 0
      ? Number(((totalNetSavingsOverHorizonIls / assumptions.systemPriceIls) * 100).toFixed(1))
      : 0;

  return {
    isValid: true,
    missingFields: [],
    assumptions,
    estimatedMonthlyGenerationKwh,
    estimatedAnnualGenerationKwh: year1AnnualGenerationKwh,
    annualConsumptionKwh,
    directSelfConsumedKwh,
    batteryShiftedKwh,
    exportedSurplusKwh,
    gridImportKwh,
    estimatedMonthlySavingsIls,
    estimatedAnnualGrossSavingsIls,
    estimatedAnnualNetSavingsIls,
    simplePaybackYears,
    cumulativePaybackYears,
    totalNetSavingsOverHorizonIls,
    roiPercent,
    monthlySeries,
    yearlySeries,
    disclaimerAr,
    disclaimerEn,
  };
}
