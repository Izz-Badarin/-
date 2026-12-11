import {
  ContractEquipmentItem,
  ContractState,
  SavedContract,
} from '../types';
import { extractPanelAndSystemCounts } from './contractCalculator';

export type ContractPowerBadgeMode = 'battery' | 'hybrid' | 'grid' | 'maintenance';

export interface ContractPowerSourceBadgeInfo {
  mode: ContractPowerBadgeMode;
  badgeText: string;
  shortText: string;
  detailText: string;
  tone: 'emerald' | 'cyan' | 'amber' | 'slate';
  hasBattery: boolean;
  hasPowerGenerationOrGrid: boolean;
  inverterKw: number;
  solarKwp: number;
  windKw: number;
  batteryKwh: number;
  powerTypesPresent: string[];
}

export function deriveContractPowerSourceBadge(
  contractState: ContractState,
  catalog: ContractEquipmentItem[]
): ContractPowerSourceBadgeInfo {
  const counts = extractPanelAndSystemCounts(contractState.selectedItems || [], catalog);
  const selectedEquipment = (contractState.selectedItems || [])
    .map((sel) => catalog.find((c) => c.id === sel.eqId))
    .filter((eq): eq is ContractEquipmentItem => Boolean(eq));

  const powerTypesPresent = Array.from(
    new Set(selectedEquipment.map((eq) => eq.powerType).filter((pt) => pt && pt !== 'none'))
  );

  const hasBatteryEquipment =
    counts.batteryKwh > 0 ||
    counts.batteryCount > 0 ||
    selectedEquipment.some(
      (eq) =>
        eq.category.includes('بطار') ||
        /بطاري|battery|lifepo4|bess/i.test(eq.name)
    );

  const hasPowerGenerationOrGrid =
    powerTypesPresent.includes('inverter_kw') ||
    powerTypesPresent.includes('solar_w') ||
    powerTypesPresent.includes('wind_kw') ||
    counts.inverterKw > 0 ||
    counts.solarKwp > 0 ||
    counts.windKw > 0;

  const combinedNames = selectedEquipment
    .map((eq) => `${eq.name} ${eq.category}`)
    .join(' ')
    .toLowerCase();

  const explicitPowerType = contractState.powerType;

  let mode: ContractPowerBadgeMode;
  if (explicitPowerType === 'battery') {
    mode = 'battery';
  } else if (explicitPowerType === 'hybrid') {
    mode = 'hybrid';
  } else if (explicitPowerType === 'grid') {
    mode = 'grid';
  } else if (hasBatteryEquipment) {
    const isOffGridOnly =
      combinedNames.includes('off-grid') ||
      combinedNames.includes('منفصل') ||
      combinedNames.includes('أوف جريد') ||
      combinedNames.includes('مستقل');
    mode = isOffGridOnly ? 'battery' : hasPowerGenerationOrGrid ? 'hybrid' : 'battery';
  } else if (hasPowerGenerationOrGrid) {
    mode = 'grid';
  } else {
    mode = 'maintenance';
  }

  if (mode === 'battery') {
    return {
      mode,
      badgeText: 'يعتمد على البطاريات (مستقل Off-Grid)',
      shortText: 'بطاريات (Off-Grid)',
      detailText:
        counts.batteryKwh > 0
          ? `تخزين بطاريات ${counts.batteryKwh.toFixed(1)} kWh بدون الاعتماد على الشبكة`
          : 'نظام يعتمد على البطاريات والتخزين المستقل',
      tone: 'emerald',
      hasBattery: true,
      hasPowerGenerationOrGrid,
      inverterKw: counts.inverterKw,
      solarKwp: counts.solarKwp,
      windKw: counts.windKw,
      batteryKwh: counts.batteryKwh,
      powerTypesPresent,
    };
  }

  if (mode === 'hybrid') {
    return {
      mode,
      badgeText: 'يعتمد على البطاريات + الشبكة (هجين)',
      shortText: 'بطاريات + الشبكة',
      detailText: `قدرة ${counts.inverterKw > 0 ? `${counts.inverterKw.toFixed(1)} kW` : `${counts.solarKwp.toFixed(2)} kWp`} مع تخزين ${counts.batteryKwh.toFixed(1)} kWh`,
      tone: 'cyan',
      hasBattery: true,
      hasPowerGenerationOrGrid: true,
      inverterKw: counts.inverterKw,
      solarKwp: counts.solarKwp,
      windKw: counts.windKw,
      batteryKwh: counts.batteryKwh,
      powerTypesPresent,
    };
  }

  if (mode === 'grid') {
    return {
      mode,
      badgeText: 'يعتمد على الشبكة (On-Grid بدون بطاريات)',
      shortText: 'الشبكة (On-Grid)',
      detailText: `ربط مباشر بالشبكة الكهربائية بقدرة ${
        counts.inverterKw > 0
          ? `${counts.inverterKw.toFixed(1)} kW`
          : `${(counts.solarKwp + counts.windKw).toFixed(2)} kWp`
      }`,
      tone: 'amber',
      hasBattery: false,
      hasPowerGenerationOrGrid: true,
      inverterKw: counts.inverterKw,
      solarKwp: counts.solarKwp,
      windKw: counts.windKw,
      batteryKwh: 0,
      powerTypesPresent,
    };
  }

  return {
    mode: 'maintenance',
    badgeText: 'خدمة صيانة / غير مصنف طاقياً',
    shortText: 'صيانة / خدمة',
    detailText: 'عقد صيانة أو توريد ملحقات بدون وحدات توليد/بطاريات',
    tone: 'slate',
    hasBattery: false,
    hasPowerGenerationOrGrid: false,
    inverterKw: counts.inverterKw,
    solarKwp: counts.solarKwp,
    windKw: counts.windKw,
    batteryKwh: counts.batteryKwh,
    powerTypesPresent,
  };
}

export interface ParsedBatteryWarrantyDuration {
  years: number;
  months: number;
  label: string;
}

export function parseBatteryWarrantyPeriod(warrantyText?: string): ParsedBatteryWarrantyDuration {
  const raw = (warrantyText || '').trim();
  if (!raw) {
    return { years: 5, months: 0, label: '5 سنوات (افتراضي)' };
  }

  const yearMatch = raw.match(/(\d+)\s*(?:سنة|سنوات|أعوام|عام|years?|yrs?)/i);
  if (yearMatch) {
    const years = Math.max(1, parseInt(yearMatch[1], 10));
    return { years, months: 0, label: `${years} سنوات` };
  }

  const monthMatch = raw.match(/(\d+)\s*(?:شهر|أشهر|شهور|months?|mos?)/i);
  if (monthMatch) {
    const months = Math.max(1, parseInt(monthMatch[1], 10));
    return { years: 0, months, label: `${months} شهر` };
  }

  return { years: 5, months: 0, label: raw };
}

function addDurationToIsoDate(isoDate: string, years: number, months: number): string {
  const parsed = new Date(`${isoDate.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return '';
  const target = new Date(parsed);
  if (years > 0) target.setFullYear(target.getFullYear() + years);
  if (months > 0) target.setMonth(target.getMonth() + months);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface ComputedBatteryWarrantyInfo {
  warrantyStartDate: string;
  warrantyEndDate: string;
  warrantyYears: number;
  warrantyLabel: string;
  batteryNames: string[];
  batteryCount: number;
  batteryKwh: number;
}

export function computeBatteryWarrantyInfo(
  contractState: ContractState,
  catalog: ContractEquipmentItem[]
): ComputedBatteryWarrantyInfo | null {
  const counts = extractPanelAndSystemCounts(contractState.selectedItems || [], catalog);
  const batteryItems = (contractState.selectedItems || [])
    .map((sel) => {
      const eq = catalog.find((c) => c.id === sel.eqId);
      return eq ? { eq, qty: sel.qty } : null;
    })
    .filter((entry): entry is { eq: ContractEquipmentItem; qty: number } =>
      Boolean(
        entry &&
          (entry.eq.category.includes('بطار') ||
            /بطاري|battery|lifepo4|bess/i.test(entry.eq.name))
      )
    );

  const hasExplicitDate = Boolean(contractState.batteryWarrantyEndDate?.trim());
  if (batteryItems.length === 0 && !hasExplicitDate) {
    return null;
  }

  const startDate =
    (contractState.installationDate || contractState.contractDate || '').slice(0, 10) ||
    new Date().toISOString().slice(0, 10);

  if (hasExplicitDate) {
    return {
      warrantyStartDate: startDate,
      warrantyEndDate: contractState.batteryWarrantyEndDate!.slice(0, 10),
      warrantyYears: Math.max(
        1,
        Math.round(
          (new Date(`${contractState.batteryWarrantyEndDate!.slice(0, 10)}T00:00:00`).getTime() -
            new Date(`${startDate}T00:00:00`).getTime()) /
            (365.25 * 24 * 60 * 60 * 1000)
        )
      ),
      warrantyLabel: 'محدد في العقد',
      batteryNames: batteryItems.map((b) => b.eq.name),
      batteryCount: counts.batteryCount,
      batteryKwh: counts.batteryKwh,
    };
  }

  let earliestEndDate = '';
  let earliestYears = 5;
  let earliestLabel = '5 سنوات';

  batteryItems.forEach(({ eq }) => {
    const duration = parseBatteryWarrantyPeriod(eq.warranty);
    const computedEnd = addDurationToIsoDate(startDate, duration.years, duration.months);
    if (!computedEnd) return;
    if (!earliestEndDate || computedEnd < earliestEndDate) {
      earliestEndDate = computedEnd;
      earliestYears = duration.years > 0 ? duration.years : Number((duration.months / 12).toFixed(1));
      earliestLabel = duration.label;
    }
  });

  if (!earliestEndDate) return null;

  return {
    warrantyStartDate: startDate,
    warrantyEndDate: earliestEndDate,
    warrantyYears: earliestYears,
    warrantyLabel: earliestLabel,
    batteryNames: batteryItems.map((b) => b.eq.name),
    batteryCount: counts.batteryCount,
    batteryKwh: counts.batteryKwh,
  };
}

export interface BatteryWarrantyAlert {
  contractId: string;
  contractNumber: string;
  clientName: string;
  clientPhone?: string;
  batteryNames: string[];
  batteryCount: number;
  batteryKwh: number;
  warrantyYears: number;
  warrantyLabel: string;
  warrantyStartDate: string;
  warrantyEndDate: string;
  daysRemaining: number;
  status: 'expired' | 'critical' | 'upcoming';
}

export interface BatteryWarrantyMonitorReport {
  alerts: BatteryWarrantyAlert[];
  totalMonitored: number;
  expiredCount: number;
  criticalCount: number;
  upcomingCount: number;
}

export function monitorActiveContractsBatteryWarranty(
  savedContracts: SavedContract[],
  catalog: ContractEquipmentItem[],
  options?: {
    alertDaysBefore?: number;
    referenceDate?: Date;
  }
): BatteryWarrantyMonitorReport {
  const alertDaysBefore = options?.alertDaysBefore ?? 90;
  const now = options?.referenceDate ? new Date(options.referenceDate) : new Date();
  now.setHours(0, 0, 0, 0);

  const activeContracts = savedContracts.filter((sc) => {
    const status = sc.state.contractStatus || 'active';
    return status === 'active';
  });

  let totalMonitored = 0;
  const alerts: BatteryWarrantyAlert[] = [];

  for (const sc of activeContracts) {
    const info = computeBatteryWarrantyInfo(sc.state, catalog);
    if (!info) continue;
    totalMonitored += 1;

    const endMs = new Date(`${info.warrantyEndDate}T00:00:00`).getTime();
    if (Number.isNaN(endMs)) continue;

    const daysRemaining = Math.ceil((endMs - now.getTime()) / (1000 * 60 * 60 * 24));
    const threshold = Math.max(alertDaysBefore, sc.state.renewalAlertDays ?? 0);

    if (daysRemaining <= threshold) {
      const status: BatteryWarrantyAlert['status'] =
        daysRemaining < 0 ? 'expired' : daysRemaining <= 30 ? 'critical' : 'upcoming';

      alerts.push({
        contractId: sc.id,
        contractNumber: sc.state.contractNumber,
        clientName: sc.state.clientName || 'عميل غير محدد',
        clientPhone: sc.state.clientPhone,
        batteryNames: info.batteryNames,
        batteryCount: info.batteryCount,
        batteryKwh: info.batteryKwh,
        warrantyYears: info.warrantyYears,
        warrantyLabel: info.warrantyLabel,
        warrantyStartDate: info.warrantyStartDate,
        warrantyEndDate: info.warrantyEndDate,
        daysRemaining,
        status,
      });
    }
  }

  alerts.sort((a, b) => a.daysRemaining - b.daysRemaining);

  return {
    alerts,
    totalMonitored,
    expiredCount: alerts.filter((a) => a.status === 'expired').length,
    criticalCount: alerts.filter((a) => a.status === 'critical').length,
    upcomingCount: alerts.filter((a) => a.status === 'upcoming').length,
  };
}
