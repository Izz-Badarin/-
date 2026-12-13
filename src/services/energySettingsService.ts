import {
  doc,
  getDocFromServer,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  OperationType,
  WORKSPACE_ID,
} from '../firebase';
import {
  BatteryVoltageClass,
  EnergyBatteryModel,
  EnergyInverterModel,
  EnergyPanelModel,
  EnergySettings,
  PresetCapacityRule,
  PresetRulesConfig,
  PublicEnergyBatteryModel,
  PublicEnergyInverterModel,
  PublicEnergyPanelModel,
  PublicEnergySettingsSnapshot,
  SmartSiteType,
  SmartSystemArchitecture,
} from '../types';

export const ENERGY_SETTINGS_COLLECTION = 'EnergySettings';
export const ENERGY_SETTINGS_DOC_ID = WORKSPACE_ID;

export const SITE_TYPE_META: Record<
  SmartSiteType,
  { ar: string; defaultPhase: '1p' | '3p'; desc: string }
> = {
  home: { ar: 'منزل', defaultPhase: '1p', desc: 'أحمال منزلية واستهلاك مسائي متوسط' },
  farm: { ar: 'مزرعة', defaultPhase: '3p', desc: 'تشغيل مرافق زراعية وإنارة ومضخات' },
  factory: { ar: 'مصنع', defaultPhase: '3p', desc: 'أحمال تشغيلية نهارية عالية 3 فاز' },
  company: { ar: 'شركة', defaultPhase: '3p', desc: 'مكاتب وأجهزة تكييف وخوادم نهارية' },
  commercial: { ar: 'مشروع تجاري', defaultPhase: '3p', desc: 'محلات ومعارض وثلاجات تجارية' },
  water_well: { ar: 'بئر مياه', defaultPhase: '3p', desc: 'مضخات غاطسة وأحمال سحب نهاري' },
};

export const STANDARD_PRESET_CAPACITIES = [6, 8, 10, 12, 16, 20, 25, 30] as const;

export const DEFAULT_PRESET_RULES: PresetRulesConfig = {
  globalMinDcAcRatio: 0.9,
  globalMaxDcAcRatio: 1.35,
  allowInverterStackingForPresets: true,
  enforceInStockOnly: false,
  capacities: [
    {
      capacityKw: 6,
      enabled: true,
      defaultSystemType: 'Hybrid',
      preferredPhase: '1-Phase',
      targetDcAcRatio: 1.15,
      minDcAcRatio: 0.9,
      maxDcAcRatio: 1.35,
      defaultBatteryKwh: 5,
      allowBatteryFree: true,
      defaultIronMountingPerKwIls: 260,
      defaultBreakersProtectionIls: 1005,
      defaultCablesPerPanelIls: 45,
      defaultInstallationPerKwIls: 240,
    },
    {
      capacityKw: 8,
      enabled: true,
      defaultSystemType: 'Hybrid',
      preferredPhase: '1-Phase',
      targetDcAcRatio: 1.15,
      minDcAcRatio: 0.9,
      maxDcAcRatio: 1.35,
      defaultBatteryKwh: 10,
      allowBatteryFree: true,
      defaultIronMountingPerKwIls: 260,
      defaultBreakersProtectionIls: 1215,
      defaultCablesPerPanelIls: 45,
      defaultInstallationPerKwIls: 240,
    },
    {
      capacityKw: 10,
      enabled: true,
      defaultSystemType: 'Hybrid',
      preferredPhase: '1-Phase',
      targetDcAcRatio: 1.15,
      minDcAcRatio: 0.9,
      maxDcAcRatio: 1.35,
      defaultBatteryKwh: 16,
      allowBatteryFree: true,
      defaultIronMountingPerKwIls: 250,
      defaultBreakersProtectionIls: 1440,
      defaultCablesPerPanelIls: 45,
      defaultInstallationPerKwIls: 230,
    },
    {
      capacityKw: 12,
      enabled: true,
      defaultSystemType: 'Hybrid',
      preferredPhase: '3-Phase',
      targetDcAcRatio: 1.15,
      minDcAcRatio: 0.9,
      maxDcAcRatio: 1.35,
      defaultBatteryKwh: 16,
      allowBatteryFree: true,
      defaultIronMountingPerKwIls: 250,
      defaultBreakersProtectionIls: 1550,
      defaultCablesPerPanelIls: 45,
      defaultInstallationPerKwIls: 230,
    },
    {
      capacityKw: 16,
      enabled: true,
      defaultSystemType: 'Hybrid',
      preferredPhase: '1-Phase',
      targetDcAcRatio: 1.15,
      minDcAcRatio: 0.9,
      maxDcAcRatio: 1.35,
      defaultBatteryKwh: 21,
      allowBatteryFree: true,
      defaultIronMountingPerKwIls: 240,
      defaultBreakersProtectionIls: 1630,
      defaultCablesPerPanelIls: 45,
      defaultInstallationPerKwIls: 220,
    },
    {
      capacityKw: 20,
      enabled: true,
      defaultSystemType: 'Hybrid',
      preferredPhase: '3-Phase',
      targetDcAcRatio: 1.15,
      minDcAcRatio: 0.9,
      maxDcAcRatio: 1.35,
      defaultBatteryKwh: 20,
      allowBatteryFree: true,
      defaultIronMountingPerKwIls: 235,
      defaultBreakersProtectionIls: 2070,
      defaultCablesPerPanelIls: 45,
      defaultInstallationPerKwIls: 215,
    },
    {
      capacityKw: 25,
      enabled: true,
      defaultSystemType: 'Hybrid',
      preferredPhase: '3-Phase',
      targetDcAcRatio: 1.15,
      minDcAcRatio: 0.9,
      maxDcAcRatio: 1.35,
      defaultBatteryKwh: 25,
      allowBatteryFree: true,
      defaultIronMountingPerKwIls: 230,
      defaultBreakersProtectionIls: 2440,
      defaultCablesPerPanelIls: 45,
      defaultInstallationPerKwIls: 210,
    },
    {
      capacityKw: 30,
      enabled: true,
      defaultSystemType: 'Hybrid',
      preferredPhase: '3-Phase',
      targetDcAcRatio: 1.15,
      minDcAcRatio: 0.9,
      maxDcAcRatio: 1.35,
      defaultBatteryKwh: 30,
      allowBatteryFree: true,
      defaultIronMountingPerKwIls: 225,
      defaultBreakersProtectionIls: 2750,
      defaultCablesPerPanelIls: 45,
      defaultInstallationPerKwIls: 205,
    },
  ],
};

export const DEFAULT_ENERGY_SETTINGS: EnergySettings = {
  id: ENERGY_SETTINGS_DOC_ID,
  workspaceId: WORKSPACE_ID,
  defaultKwhPrice: 0.75,
  defaultPanelWattage: 620,
  panelModels: [
    {
      id: 'panel-620-ntype',
      brand: 'Jinko Solar',
      model: 'Tiger Neo N-Type 620W Bifacial',
      wattage: 620,
      voc: 52.8,
      vmp: 44.2,
      purchasePrice: 335,
      sellingPrice: 410,
      warrantyYears: 25,
      isDefault: true,
    },
    {
      id: 'panel-720-ntype',
      brand: 'Jinko Solar',
      model: 'Tiger Neo 720W Bifacial',
      wattage: 720,
      voc: 58.6,
      vmp: 49.4,
      purchasePrice: 380,
      sellingPrice: 460,
      warrantyYears: 25,
      isDefault: false,
    },
    {
      id: 'panel-585-ntype',
      brand: 'Jinko Solar',
      model: 'JKM585N-72HL4 585W',
      wattage: 585,
      voc: 51.4,
      vmp: 43.1,
      purchasePrice: 315,
      sellingPrice: 385,
      warrantyYears: 25,
      isDefault: false,
    },
  ],
  inverterModels: [
    {
      id: 'inv-deye-6kw-hyb-lv',
      brand: 'Deye',
      model: 'Deye SUN-6K-SG04LP1 (6kW Hybrid LV)',
      powerKw: 6,
      systemSupport: 'Hybrid',
      batteryVoltageClass: 'LV',
      phase: '1p',
      mpptCount: 2,
      maxPanelsPerString: 11,
      purchasePrice: 3600,
      sellingPrice: 4450,
      warrantyYears: 5,
    },
    {
      id: 'inv-deye-8kw-hyb-lv',
      brand: 'Deye',
      model: 'Deye SUN-8K-SG04LP1 (8kW Hybrid LV)',
      powerKw: 8,
      systemSupport: 'Hybrid',
      batteryVoltageClass: 'LV',
      phase: '1p',
      mpptCount: 2,
      maxPanelsPerString: 12,
      purchasePrice: 4500,
      sellingPrice: 5450,
      warrantyYears: 5,
    },
    {
      id: 'inv-deye-12kw-hyb-lv',
      brand: 'Deye',
      model: 'Deye SUN-12K-SG04LP3 (12kW Hybrid LV 3P)',
      powerKw: 12,
      systemSupport: 'Hybrid',
      batteryVoltageClass: 'LV',
      phase: '3p',
      mpptCount: 2,
      maxPanelsPerString: 14,
      purchasePrice: 6100,
      sellingPrice: 7350,
      warrantyYears: 5,
    },
    {
      id: 'inv-deye-12kw-hyb-hv',
      brand: 'Deye',
      model: 'Deye SUN-12K-SG01HP3 (12kW Hybrid HV 3P)',
      powerKw: 12,
      systemSupport: 'Hybrid',
      batteryVoltageClass: 'HV',
      phase: '3p',
      mpptCount: 2,
      maxPanelsPerString: 16,
      purchasePrice: 7600,
      sellingPrice: 9100,
      warrantyYears: 5,
    },
    {
      id: 'inv-deye-16kw-hyb-hv',
      brand: 'Deye',
      model: 'Deye SUN-16K-SG01LP1 / HP3 (16kW Hybrid HV)',
      powerKw: 16,
      systemSupport: 'Hybrid',
      batteryVoltageClass: 'HV',
      phase: '3p',
      mpptCount: 3,
      maxPanelsPerString: 16,
      purchasePrice: 9200,
      sellingPrice: 10900,
      warrantyYears: 5,
    },
    {
      id: 'inv-deye-20kw-hyb-hv',
      brand: 'Deye',
      model: 'Deye SUN-20K-SG01HP3 (20kW Hybrid HV 3P)',
      powerKw: 20,
      systemSupport: 'Hybrid',
      batteryVoltageClass: 'HV',
      phase: '3p',
      mpptCount: 2,
      maxPanelsPerString: 17,
      purchasePrice: 10800,
      sellingPrice: 12900,
      warrantyYears: 5,
    },
    {
      id: 'inv-deye-50kw-hyb-hv',
      brand: 'Deye',
      model: 'Deye SUN-50K-SG01HP3 (50kW Industrial HV 3P)',
      powerKw: 50,
      systemSupport: 'Hybrid',
      batteryVoltageClass: 'HV',
      phase: '3p',
      mpptCount: 4,
      maxPanelsPerString: 18,
      purchasePrice: 24500,
      sellingPrice: 29200,
      warrantyYears: 5,
    },
    {
      id: 'inv-deye-5kw-ongrid-1p',
      brand: 'Deye',
      model: 'Deye SUN-5K-G05 (5kW On-Grid 1P)',
      powerKw: 5,
      systemSupport: 'On-Grid',
      batteryVoltageClass: 'None',
      phase: '1p',
      mpptCount: 2,
      maxPanelsPerString: 12,
      purchasePrice: 2150,
      sellingPrice: 2700,
      warrantyYears: 5,
    },
    {
      id: 'inv-deye-8kw-ongrid-1p',
      brand: 'Deye',
      model: 'Deye SUN-8K-G05-1P (8kW On-Grid 1P)',
      powerKw: 8,
      systemSupport: 'On-Grid',
      batteryVoltageClass: 'None',
      phase: '1p',
      mpptCount: 2,
      maxPanelsPerString: 13,
      purchasePrice: 2650,
      sellingPrice: 3300,
      warrantyYears: 5,
    },
    {
      id: 'inv-deye-8kw-ongrid',
      brand: 'Deye',
      model: 'Deye SUN-8K-G05 (8kW On-Grid 3P)',
      powerKw: 8,
      systemSupport: 'On-Grid',
      batteryVoltageClass: 'None',
      phase: '3p',
      mpptCount: 2,
      maxPanelsPerString: 16,
      purchasePrice: 2800,
      sellingPrice: 3500,
      warrantyYears: 5,
    },
    {
      id: 'inv-deye-12kw-ongrid',
      brand: 'Deye',
      model: 'Deye SUN-12K-G05 (12kW On-Grid 3P)',
      powerKw: 12,
      systemSupport: 'On-Grid',
      batteryVoltageClass: 'None',
      phase: '3p',
      mpptCount: 2,
      maxPanelsPerString: 16,
      purchasePrice: 3400,
      sellingPrice: 4200,
      warrantyYears: 5,
    },
    {
      id: 'inv-deye-20kw-ongrid',
      brand: 'Deye',
      model: 'Deye SUN-20K-G05 (20kW On-Grid 3P)',
      powerKw: 20,
      systemSupport: 'On-Grid',
      batteryVoltageClass: 'None',
      phase: '3p',
      mpptCount: 2,
      maxPanelsPerString: 18,
      purchasePrice: 4900,
      sellingPrice: 5950,
      warrantyYears: 5,
    },
    {
      id: 'inv-deye-50kw-ongrid',
      brand: 'Deye',
      model: 'Deye SUN-50K-G04 (50kW On-Grid 3P)',
      powerKw: 50,
      systemSupport: 'On-Grid',
      batteryVoltageClass: 'None',
      phase: '3p',
      mpptCount: 4,
      maxPanelsPerString: 18,
      purchasePrice: 10500,
      sellingPrice: 12600,
      warrantyYears: 5,
    },
    {
      id: 'inv-deye-8kw-offgrid',
      brand: 'Deye',
      model: 'Deye SUN-8K-SG04LP1 Off-Grid Edition',
      powerKw: 8,
      systemSupport: 'Off-Grid',
      batteryVoltageClass: 'LV',
      phase: '1p',
      mpptCount: 2,
      maxPanelsPerString: 12,
      purchasePrice: 4500,
      sellingPrice: 5450,
      warrantyYears: 5,
    },
    {
      id: 'inv-deye-12kw-offgrid',
      brand: 'Deye',
      model: 'Deye SUN-12K-SG04LP3 Off-Grid Edition',
      powerKw: 12,
      systemSupport: 'Off-Grid',
      batteryVoltageClass: 'LV',
      phase: '3p',
      mpptCount: 2,
      maxPanelsPerString: 14,
      purchasePrice: 6100,
      sellingPrice: 7350,
      warrantyYears: 5,
    },
  ],
  batteryModels: [
    {
      id: 'bat-deye-bos-g-hv',
      manufacturer: 'Deye',
      model: 'Deye BOS-G 15.36 kWh High Voltage Rack',
      voltageClass: 'HV',
      capacityKwh: 15.36,
      voltageV: 307.2,
      purchasePrice: 11200,
      sellingPrice: 13400,
      warrantyYears: 10,
    },
    {
      id: 'bat-deye-gbl-hv',
      manufacturer: 'Deye',
      model: 'Deye GB-L Series 16.38 kWh High Voltage',
      voltageClass: 'HV',
      capacityKwh: 16.38,
      voltageV: 409.6,
      purchasePrice: 12500,
      sellingPrice: 14900,
      warrantyYears: 10,
    },
    {
      id: 'bat-dyness-hv',
      manufacturer: 'Dyness',
      model: 'Dyness Tower T14 14.33 kWh HV',
      voltageClass: 'HV',
      capacityKwh: 14.33,
      voltageV: 384,
      purchasePrice: 10400,
      sellingPrice: 12600,
      warrantyYears: 10,
    },
    {
      id: 'bat-pylontech-hv',
      manufacturer: 'Pylontech',
      model: 'Pylontech Force H2 14.21 kWh HV',
      voltageClass: 'HV',
      capacityKwh: 14.21,
      voltageV: 384,
      purchasePrice: 11800,
      sellingPrice: 14100,
      warrantyYears: 10,
    },
    {
      id: 'bat-felicity-hv',
      manufacturer: 'Felicity Solar',
      model: 'Felicity LUX-X-96050HG01 15.36 kWh HV',
      voltageClass: 'HV',
      capacityKwh: 15.36,
      voltageV: 307.2,
      purchasePrice: 9600,
      sellingPrice: 11600,
      warrantyYears: 7,
    },
    {
      id: 'bat-deye-sef16-lv',
      manufacturer: 'Deye',
      model: 'Deye SE-F16 16 kWh LiFePO4 (51.2V)',
      voltageClass: 'LV',
      capacityKwh: 16,
      voltageV: 51.2,
      purchasePrice: 6000,
      sellingPrice: 7400,
      warrantyYears: 5,
    },
    {
      id: 'bat-deye-rwm6-lv',
      manufacturer: 'Deye',
      model: 'Deye RW-M6.1B 6.14 kWh LiFePO4 (51.2V)',
      voltageClass: 'LV',
      capacityKwh: 6.14,
      voltageV: 51.2,
      purchasePrice: 3600,
      sellingPrice: 4450,
      warrantyYears: 10,
    },
    {
      id: 'bat-pylontech-us5000-lv',
      manufacturer: 'Pylontech',
      model: 'Pylontech US5000 4.8 kWh LiFePO4 (48V)',
      voltageClass: 'LV',
      capacityKwh: 4.8,
      voltageV: 48,
      purchasePrice: 3200,
      sellingPrice: 3950,
      warrantyYears: 10,
    },
  ],
  production: {
    peakSunHours: 5.2,
    performanceRatio: 0.82,
    monthlyDays: 30,
    annualDays: 365,
    annualProductionPerKw: 1680,
  },
  profitRules: {
    targetMarginPercent: 18,
    accessoriesPerPanelCost: 185,
    mountingPerKwCost: 340,
    laborPerKwCost: 350,
    hvCombinerBmsCost: 1450,
    lvProtectionCost: 650,
  },
  coefficients: {
    designOversizeFactor: 1.25,
    dodPercent: 90,
    batteryEfficiency: 92,
    defaultBackupHours: 8,
    nightLoadRatioBySite: {
      home: 0.45,
      farm: 0.3,
      factory: 0.25,
      company: 0.2,
      commercial: 0.28,
      water_well: 0.15,
    },
    panelsPerStringMin: 6,
    panelsPerStringMax: 16,
    hvThresholdKw: 14,
    annualTariffEscalationPercent: 3,
  },
  presetRules: DEFAULT_PRESET_RULES,
};

let cachedEnergyCreatedAt: Timestamp | null = null;

function sanitizeNum(val: unknown, fallback: number, min = 0, max = 1000000): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function normalizeEnergySettings(raw?: Partial<EnergySettings> | null): EnergySettings {
  const base = DEFAULT_ENERGY_SETTINGS;
  const src = raw || {};
  const panels: EnergyPanelModel[] =
    Array.isArray(src.panelModels) && src.panelModels.length > 0
      ? src.panelModels.map((p, idx) => ({
          id: String(p?.id || `panel-${idx + 1}`),
          brand: String(p?.brand || 'Solar'),
          model: String(p?.model || `Panel ${p?.wattage || base.defaultPanelWattage}W`),
          wattage: sanitizeNum(p?.wattage, base.defaultPanelWattage, 50, 2000),
          voc: p?.voc ? sanitizeNum(p.voc, 52, 10, 120) : undefined,
          vmp: p?.vmp ? sanitizeNum(p.vmp, 44, 10, 120) : undefined,
          purchasePrice: sanitizeNum(p?.purchasePrice, 320, 0, 500000),
          sellingPrice: sanitizeNum(p?.sellingPrice, 400, 0, 500000),
          warrantyYears: sanitizeNum(p?.warrantyYears, 25, 1, 50),
          isDefault: Boolean(p?.isDefault),
        }))
      : base.panelModels;

  const inverters: EnergyInverterModel[] =
    Array.isArray(src.inverterModels) && src.inverterModels.length > 0
      ? src.inverterModels.map((inv, idx) => ({
          id: String(inv?.id || `inv-${idx + 1}`),
          brand: String(inv?.brand || 'Deye'),
          model: String(inv?.model || `Inverter ${inv?.powerKw || 12}kW`),
          powerKw: sanitizeNum(inv?.powerKw, 12, 1, 1000),
          systemSupport:
            inv?.systemSupport === 'On-Grid' ||
            inv?.systemSupport === 'Hybrid' ||
            inv?.systemSupport === 'Off-Grid' ||
            inv?.systemSupport === 'All'
              ? inv.systemSupport
              : 'Hybrid',
          batteryVoltageClass:
            inv?.batteryVoltageClass === 'HV' ||
            inv?.batteryVoltageClass === 'LV' ||
            inv?.batteryVoltageClass === 'None' ||
            inv?.batteryVoltageClass === 'Any'
              ? inv.batteryVoltageClass
              : 'LV',
          phase: inv?.phase === '1p' ? '1p' : '3p',
          mpptCount: sanitizeNum(inv?.mpptCount, 2, 1, 20),
          maxPanelsPerString: sanitizeNum(inv?.maxPanelsPerString, 16, 4, 30),
          purchasePrice: sanitizeNum(inv?.purchasePrice, 5000, 0, 1000000),
          sellingPrice: sanitizeNum(inv?.sellingPrice, 6200, 0, 1000000),
          warrantyYears: sanitizeNum(inv?.warrantyYears, 5, 1, 25),
        }))
      : base.inverterModels;

  const batteries: EnergyBatteryModel[] =
    Array.isArray(src.batteryModels) && src.batteryModels.length > 0
      ? src.batteryModels.map((bat, idx) => ({
          id: String(bat?.id || `bat-${idx + 1}`),
          manufacturer: String(bat?.manufacturer || 'Deye'),
          model: String(bat?.model || `Battery ${bat?.capacityKwh || 15}kWh`),
          voltageClass: bat?.voltageClass === 'HV' ? 'HV' : 'LV',
          capacityKwh: sanitizeNum(bat?.capacityKwh, 15, 0.5, 500),
          voltageV: sanitizeNum(bat?.voltageV, bat?.voltageClass === 'HV' ? 307.2 : 51.2, 12, 1500),
          purchasePrice: sanitizeNum(bat?.purchasePrice, 6000, 0, 1000000),
          sellingPrice: sanitizeNum(bat?.sellingPrice, 7400, 0, 1000000),
          warrantyYears: sanitizeNum(bat?.warrantyYears, 10, 1, 25),
        }))
      : base.batteryModels;

  const rawDefaultKwhPrice = sanitizeNum(src.defaultKwhPrice, base.defaultKwhPrice, 0.05, 50);
  const migratedDefaultKwhPrice =
    Math.abs(rawDefaultKwhPrice - 0.666) < 0.0001 ? base.defaultKwhPrice : rawDefaultKwhPrice;

  return {
    id: ENERGY_SETTINGS_DOC_ID,
    workspaceId: WORKSPACE_ID,
    defaultKwhPrice: migratedDefaultKwhPrice,
    defaultPanelWattage: sanitizeNum(src.defaultPanelWattage, base.defaultPanelWattage, 50, 2000),
    panelModels: panels,
    inverterModels: inverters,
    batteryModels: batteries,
    production: {
      peakSunHours: sanitizeNum(src.production?.peakSunHours, base.production.peakSunHours, 1, 12),
      performanceRatio: sanitizeNum(src.production?.performanceRatio, base.production.performanceRatio, 0.4, 1),
      monthlyDays: sanitizeNum(src.production?.monthlyDays, base.production.monthlyDays, 28, 31),
      annualDays: sanitizeNum(src.production?.annualDays, base.production.annualDays, 360, 366),
      annualProductionPerKw: sanitizeNum(
        src.production?.annualProductionPerKw,
        base.production.annualProductionPerKw,
        500,
        3000
      ),
    },
    profitRules: {
      targetMarginPercent: sanitizeNum(
        src.profitRules?.targetMarginPercent,
        base.profitRules.targetMarginPercent,
        0,
        200
      ),
      accessoriesPerPanelCost: sanitizeNum(
        src.profitRules?.accessoriesPerPanelCost,
        base.profitRules.accessoriesPerPanelCost,
        0,
        10000
      ),
      mountingPerKwCost: sanitizeNum(
        src.profitRules?.mountingPerKwCost,
        base.profitRules.mountingPerKwCost,
        0,
        20000
      ),
      laborPerKwCost: sanitizeNum(
        src.profitRules?.laborPerKwCost,
        base.profitRules.laborPerKwCost,
        0,
        20000
      ),
      hvCombinerBmsCost: sanitizeNum(
        src.profitRules?.hvCombinerBmsCost,
        base.profitRules.hvCombinerBmsCost,
        0,
        50000
      ),
      lvProtectionCost: sanitizeNum(
        src.profitRules?.lvProtectionCost,
        base.profitRules.lvProtectionCost,
        0,
        50000
      ),
    },
    coefficients: {
      designOversizeFactor: (() => {
        const rawFactor = src.coefficients?.designOversizeFactor;
        const sanitized = sanitizeNum(rawFactor, base.coefficients.designOversizeFactor, 0.8, 2.5);
        const isLegacyDefault =
          Math.abs(sanitized - 1) < 0.0001 ||
          Math.abs(sanitized - 1.04) < 0.0001 ||
          Math.abs(sanitized - 1.08) < 0.0001;
        return isLegacyDefault ? base.coefficients.designOversizeFactor : sanitized;
      })(),
      dodPercent: sanitizeNum(src.coefficients?.dodPercent, base.coefficients.dodPercent, 50, 100),
      batteryEfficiency: sanitizeNum(
        src.coefficients?.batteryEfficiency,
        base.coefficients.batteryEfficiency,
        60,
        100
      ),
      defaultBackupHours: sanitizeNum(
        src.coefficients?.defaultBackupHours,
        base.coefficients.defaultBackupHours,
        1,
        72
      ),
      nightLoadRatioBySite: {
        home: sanitizeNum(src.coefficients?.nightLoadRatioBySite?.home, base.coefficients.nightLoadRatioBySite.home, 0, 1),
        farm: sanitizeNum(src.coefficients?.nightLoadRatioBySite?.farm, base.coefficients.nightLoadRatioBySite.farm, 0, 1),
        factory: sanitizeNum(src.coefficients?.nightLoadRatioBySite?.factory, base.coefficients.nightLoadRatioBySite.factory, 0, 1),
        company: sanitizeNum(src.coefficients?.nightLoadRatioBySite?.company, base.coefficients.nightLoadRatioBySite.company, 0, 1),
        commercial: sanitizeNum(src.coefficients?.nightLoadRatioBySite?.commercial, base.coefficients.nightLoadRatioBySite.commercial, 0, 1),
        water_well: sanitizeNum(src.coefficients?.nightLoadRatioBySite?.water_well, base.coefficients.nightLoadRatioBySite.water_well, 0, 1),
      },
      panelsPerStringMin: sanitizeNum(
        src.coefficients?.panelsPerStringMin,
        base.coefficients.panelsPerStringMin,
        2,
        20
      ),
      panelsPerStringMax: sanitizeNum(
        src.coefficients?.panelsPerStringMax,
        base.coefficients.panelsPerStringMax,
        4,
        30
      ),
      hvThresholdKw: sanitizeNum(
        src.coefficients?.hvThresholdKw,
        base.coefficients.hvThresholdKw,
        5,
        100
      ),
      annualTariffEscalationPercent: sanitizeNum(
        src.coefficients?.annualTariffEscalationPercent,
        base.coefficients.annualTariffEscalationPercent,
        0,
        25
      ),
    },
    presetRules: (() => {
      const rawRules = src.presetRules;
      const defaultCaps = DEFAULT_PRESET_RULES.capacities;
      const rawCapMap = new Map<number, Partial<PresetCapacityRule>>();
      if (rawRules && Array.isArray(rawRules.capacities)) {
        rawRules.capacities.forEach((c) => {
          const kw = Number(c?.capacityKw);
          if (Number.isFinite(kw) && kw > 0) {
            rawCapMap.set(kw, c);
          }
        });
      }
      const capacities: PresetCapacityRule[] = defaultCaps.map((def) => {
        const ov = rawCapMap.get(def.capacityKw);
        if (!ov) return { ...def };
        return {
          capacityKw: def.capacityKw,
          enabled: ov.enabled !== false,
          defaultSystemType:
            ov.defaultSystemType === 'On-Grid' || ov.defaultSystemType === 'Off-Grid' || ov.defaultSystemType === 'Hybrid'
              ? ov.defaultSystemType
              : def.defaultSystemType,
          preferredPhase: ov.preferredPhase === '1-Phase' || ov.preferredPhase === '3-Phase' ? ov.preferredPhase : def.preferredPhase,
          targetDcAcRatio: sanitizeNum(ov.targetDcAcRatio, def.targetDcAcRatio, 0.7, 1.8),
          minDcAcRatio: sanitizeNum(ov.minDcAcRatio, def.minDcAcRatio, 0.5, 1.5),
          maxDcAcRatio: sanitizeNum(ov.maxDcAcRatio, def.maxDcAcRatio, 0.9, 2.0),
          defaultBatteryKwh: sanitizeNum(ov.defaultBatteryKwh, def.defaultBatteryKwh, 0, 500),
          allowBatteryFree: ov.allowBatteryFree !== false,
          ...(typeof ov.preferredInverterBrand === 'string' && ov.preferredInverterBrand.trim()
            ? { preferredInverterBrand: ov.preferredInverterBrand.trim() }
            : {}),
          ...(typeof ov.preferredInverterProductId === 'string' && ov.preferredInverterProductId.trim()
            ? { preferredInverterProductId: ov.preferredInverterProductId.trim() }
            : {}),
          ...(typeof ov.preferredPanelProductId === 'string' && ov.preferredPanelProductId.trim()
            ? { preferredPanelProductId: ov.preferredPanelProductId.trim() }
            : {}),
          ...(typeof ov.preferredBatteryProductId === 'string' && ov.preferredBatteryProductId.trim()
            ? { preferredBatteryProductId: ov.preferredBatteryProductId.trim() }
            : {}),
          defaultIronMountingPerKwIls: sanitizeNum(
            ov.defaultIronMountingPerKwIls,
            def.defaultIronMountingPerKwIls ?? 250,
            0,
            5000
          ),
          defaultBreakersProtectionIls: sanitizeNum(
            ov.defaultBreakersProtectionIls,
            def.defaultBreakersProtectionIls ?? 1200,
            0,
            50000
          ),
          defaultCablesPerPanelIls: sanitizeNum(
            ov.defaultCablesPerPanelIls,
            def.defaultCablesPerPanelIls ?? 45,
            0,
            1000
          ),
          defaultInstallationPerKwIls: sanitizeNum(
            ov.defaultInstallationPerKwIls,
            def.defaultInstallationPerKwIls ?? 220,
            0,
            5000
          ),
        };
      });
      return {
        globalMinDcAcRatio: sanitizeNum(rawRules?.globalMinDcAcRatio, DEFAULT_PRESET_RULES.globalMinDcAcRatio, 0.5, 1.5),
        globalMaxDcAcRatio: sanitizeNum(rawRules?.globalMaxDcAcRatio, DEFAULT_PRESET_RULES.globalMaxDcAcRatio, 0.9, 2.0),
        allowInverterStackingForPresets: rawRules?.allowInverterStackingForPresets !== false,
        enforceInStockOnly: Boolean(rawRules?.enforceInStockOnly),
        capacities,
      };
    })(),
    updatedAtIso: typeof src.updatedAtIso === 'string' ? src.updatedAtIso : undefined,
    updatedBy: typeof src.updatedBy === 'string' ? src.updatedBy : undefined,
  };
}

export function buildPublicEnergySettings(settings: EnergySettings): PublicEnergySettingsSnapshot {
  const normalized = normalizeEnergySettings(settings);
  const panelModels: PublicEnergyPanelModel[] = normalized.panelModels.map((p) => ({
    id: p.id,
    brand: p.brand,
    model: p.model,
    wattage: p.wattage,
    sellingPrice: p.sellingPrice,
    ...(p.warrantyYears ? { warrantyYears: p.warrantyYears } : {}),
    ...(p.isDefault ? { isDefault: true } : {}),
  }));
  const inverterModels: PublicEnergyInverterModel[] = normalized.inverterModels.map((inv) => ({
    id: inv.id,
    brand: inv.brand,
    model: inv.model,
    powerKw: inv.powerKw,
    systemSupport: inv.systemSupport,
    batteryVoltageClass: inv.batteryVoltageClass,
    phase: inv.phase,
    mpptCount: inv.mpptCount,
    maxPanelsPerString: inv.maxPanelsPerString,
    sellingPrice: inv.sellingPrice,
    ...(inv.warrantyYears ? { warrantyYears: inv.warrantyYears } : {}),
  }));
  const batteryModels: PublicEnergyBatteryModel[] = normalized.batteryModels.map((bat) => ({
    id: bat.id,
    manufacturer: bat.manufacturer,
    model: bat.model,
    voltageClass: bat.voltageClass,
    capacityKwh: bat.capacityKwh,
    voltageV: bat.voltageV,
    sellingPrice: bat.sellingPrice,
    ...(bat.warrantyYears ? { warrantyYears: bat.warrantyYears } : {}),
  }));
  return {
    defaultKwhPrice: normalized.defaultKwhPrice,
    defaultPanelWattage: normalized.defaultPanelWattage,
    panelModels,
    inverterModels,
    batteryModels,
    production: normalized.production,
    profitRules: normalized.profitRules,
    coefficients: normalized.coefficients,
  };
}

const ENERGY_SETTINGS_LOCAL_KEY = 'rawafid_energy_settings_v1';

export function loadLocalEnergySettings(): EnergySettings {
  try {
    const raw = window.localStorage.getItem(ENERGY_SETTINGS_LOCAL_KEY);
    if (!raw) return DEFAULT_ENERGY_SETTINGS;
    return normalizeEnergySettings(JSON.parse(raw) as Partial<EnergySettings>);
  } catch {
    return DEFAULT_ENERGY_SETTINGS;
  }
}

export function persistLocalEnergySettings(settings: EnergySettings): void {
  try {
    window.localStorage.setItem(ENERGY_SETTINGS_LOCAL_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function subscribeEnergySettings(
  onUpdate: (settings: EnergySettings, meta: { exists: boolean; fromServer: boolean }) => void,
  onError?: (error: Error) => void
): () => void {
  const ref = doc(db, ENERGY_SETTINGS_COLLECTION, ENERGY_SETTINGS_DOC_ID);
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        const raw = snap.data() as Record<string, unknown>;
        if (raw.createdAt instanceof Timestamp) {
          cachedEnergyCreatedAt = raw.createdAt;
        }
        const normalized = normalizeEnergySettings(raw as Partial<EnergySettings>);
        persistLocalEnergySettings(normalized);
        onUpdate(normalized, {
          exists: true,
          fromServer: !snap.metadata.fromCache,
        });
      } else {
        const localFallback = loadLocalEnergySettings();
        onUpdate(localFallback, {
          exists: false,
          fromServer: !snap.metadata.fromCache,
        });
      }
    },
    (err) => {
      onError?.(err);
    }
  );
}

export async function seedEnergySettingsIfNeeded(actorEmail?: string): Promise<void> {
  const ref = doc(db, ENERGY_SETTINGS_COLLECTION, ENERGY_SETTINGS_DOC_ID);
  try {
    const serverSnap = await getDocFromServer(ref);
    if (serverSnap.exists()) {
      const data = serverSnap.data();
      if (data?.createdAt instanceof Timestamp) {
        cachedEnergyCreatedAt = data.createdAt;
      }
      return;
    }
    const seedPayload = {
      ...DEFAULT_ENERGY_SETTINGS,
      updatedAtIso: new Date().toISOString(),
      ...(actorEmail ? { updatedBy: actorEmail.slice(0, 160) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, seedPayload);
    persistLocalEnergySettings(DEFAULT_ENERGY_SETTINGS);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${ENERGY_SETTINGS_COLLECTION}/${ENERGY_SETTINGS_DOC_ID}`);
  }
}

export async function saveEnergySettings(
  settings: EnergySettings,
  actorEmail?: string
): Promise<EnergySettings> {
  const ref = doc(db, ENERGY_SETTINGS_COLLECTION, ENERGY_SETTINGS_DOC_ID);
  const normalized = normalizeEnergySettings(settings);
  const nowIso = new Date().toISOString();
  const savedRecord: EnergySettings = {
    ...normalized,
    updatedAtIso: nowIso,
    updatedBy: actorEmail,
  };
  persistLocalEnergySettings(savedRecord);

  if (!cachedEnergyCreatedAt) {
    try {
      const existingSnap = await getDocFromServer(ref);
      if (existingSnap.exists()) {
        const created = existingSnap.data()?.createdAt;
        if (created instanceof Timestamp) {
          cachedEnergyCreatedAt = created;
        }
      }
    } catch {
      // Proceed cleanly
    }
  }

  const payload = {
    ...normalized,
    id: ENERGY_SETTINGS_DOC_ID,
    workspaceId: WORKSPACE_ID,
    updatedAtIso: nowIso,
    ...(actorEmail ? { updatedBy: actorEmail.slice(0, 160) } : {}),
    createdAt: cachedEnergyCreatedAt || serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${ENERGY_SETTINGS_COLLECTION}/${ENERGY_SETTINGS_DOC_ID}`);
  }

  return savedRecord;
}

export interface AdvisoryEnergyInput {
  monthlyBillIls: number;
  kwhPrice?: number;
  siteType: SmartSiteType;
  systemType: SmartSystemArchitecture;
  phasePreference?: '1p' | '3p';
  nightMonthlyKwh?: number;
  voltagePreference?: 'auto' | BatteryVoltageClass;
  backupHours?: number;
  panelModelId?: string;
}

export interface AdvisoryEnergyRecommendation {
  monthlyBillIls: number;
  adjustedMonthlyBillIls: number;
  consumptionBufferPercent: number;
  kwhPrice: number;
  baseMonthlyConsumptionKwh: number;
  monthlyConsumptionKwh: number;
  dailyConsumptionKwh: number;
  nightMonthlyKwh: number;
  expandedNightMonthlyKwh: number;
  expandedNightDailyKwh: number;
  daySharePercent: number;
  nightSharePercent: number;
  phaseResolved: '1p' | '3p';
  requiredKw: number;
  actualKwp: number;
  panelsCount: number;
  selectedPanel: PublicEnergyPanelModel;
  stringsCount: number;
  panelsPerStringSummary: string;
  selectedInverter: PublicEnergyInverterModel;
  inverterCount: number;
  nearbyInverters: PublicEnergyInverterModel[];
  voltageClass: BatteryVoltageClass | 'None';
  selectedBattery: PublicEnergyBatteryModel | null;
  batteryUnitKwh: number;
  batteryUnitsCount: number;
  totalBatteryKwh: number;
  hvModuleKwh: number;
  hvModulesCount: number;
  bmsCount: number;
  storageCabinetsCount: number;
  hvTotalKwh: number;
  batteryRuntimeHours: number;
  nearbyBatteries: PublicEnergyBatteryModel[];
  expectedDailyProductionKwh: number;
  expectedMonthlyProductionKwh: number;
  expectedAnnualProductionKwh: number;
  expectedMonthlyProductionValueIls: number;
  energyCoveragePercent: number;
  estimatedBillAfterSystemIls: number;
  expectedMonthlySavingsIls: number;
  expectedAnnualSavingsIls: number;
  fiveYearSavingsTimeline: Array<{ year: number; cumulativeIls: number }>;
  annualSavingsIls: number;
  estimatedEquipmentPriceIls: number;
  estimatedAccessoriesPriceIls: number;
  estimatedMountingAndLaborIls: number;
  estimatedTotalSellingPriceIls: number;
  paybackYears: number;
  accessoriesList: Array<{ name: string; qty: number; unit: string; unitPriceIls: number }>;
}

function getEffectiveSellingPrice(sellingPrice: number, purchasePrice: number | undefined, marginPercent: number): number {
  if (sellingPrice > 0) return sellingPrice;
  if ((purchasePrice || 0) > 0) {
    return Math.round((purchasePrice || 0) * (1 + marginPercent / 100));
  }
  return 0;
}

export function computeAdvisoryEnergyRecommendation(
  input: AdvisoryEnergyInput,
  settingsInput: EnergySettings | PublicEnergySettingsSnapshot
): AdvisoryEnergyRecommendation {
  const settings = settingsInput;
  const kwhPrice = Math.max(0.05, Number(input.kwhPrice ?? settings.defaultKwhPrice) || settings.defaultKwhPrice);
  const monthlyBillIls = Math.max(0, Number(input.monthlyBillIls) || 0);
  const reserveFactor = Math.max(0.8, settings.coefficients.designOversizeFactor || 1.25);
  const adjustedMonthlyBillIls = Number((monthlyBillIls * reserveFactor).toFixed(2));
  const consumptionBufferPercent = Math.round((reserveFactor - 1) * 100);
  const baseMonthlyConsumptionKwh = Number((monthlyBillIls / kwhPrice).toFixed(1));
  const monthlyConsumptionKwh = Number((adjustedMonthlyBillIls / kwhPrice).toFixed(1));
  const dailyConsumptionKwh = Number(
    (monthlyConsumptionKwh / Math.max(1, settings.production.monthlyDays)).toFixed(2)
  );

  const prodFactor =
    Math.max(0.5, settings.production.peakSunHours) *
    Math.max(0.3, settings.production.performanceRatio);
  const rawRequiredKw = dailyConsumptionKwh / prodFactor;
  const requiredKw = Number(Math.max(1, rawRequiredKw).toFixed(2));

  // Panel selection: matches admin defaultPanelWattage or explicit panel override
  const panelsPool = settings.panelModels;
  const matchedById = input.panelModelId
    ? panelsPool.find((p) => p.id === input.panelModelId)
    : undefined;
  const matchedByWatt = panelsPool.find((p) => p.wattage === settings.defaultPanelWattage);
  const matchedDefault = panelsPool.find((p) => p.isDefault);
  const selectedPanel: PublicEnergyPanelModel = matchedById ||
    matchedByWatt ||
    matchedDefault || {
      id: 'panel-active',
      brand: 'Solar',
      model: `لوح شمسي ${settings.defaultPanelWattage}W`,
      wattage: settings.defaultPanelWattage,
      sellingPrice: Math.round(settings.defaultPanelWattage * 0.66),
      warrantyYears: 25,
      isDefault: true,
    };

  const panelWatt =
    matchedById?.wattage || settings.defaultPanelWattage || selectedPanel.wattage;
  const effectivePanel: PublicEnergyPanelModel = {
    ...selectedPanel,
    wattage: panelWatt,
  };

  const panelsCount = Math.max(2, Math.ceil((requiredKw * 1000) / Math.max(50, panelWatt)));
  const actualKwp = Number(((panelsCount * panelWatt) / 1000).toFixed(2));

  const siteDefaultPhase = SITE_TYPE_META[input.siteType]?.defaultPhase || '3p';
  const neededPhase: '1p' | '3p' = input.phasePreference || (actualKwp > 10 ? '3p' : siteDefaultPhase);

  // Voltage Class resolution: On-Grid = None; explicit LV/HV respected; 'auto' resolves via hvThresholdKw & phase
  const hvThresholdKw = Math.max(5, settings.coefficients.hvThresholdKw || 14);
  const hasExplicitVoltagePref =
    input.systemType !== 'On-Grid' &&
    Boolean(input.voltagePreference && input.voltagePreference !== 'auto');
  const preferredVoltage: BatteryVoltageClass | 'None' =
    input.systemType === 'On-Grid'
      ? 'None'
      : hasExplicitVoltagePref
        ? (input.voltagePreference as BatteryVoltageClass)
        : neededPhase === '1p' || actualKwp < hvThresholdKw
          ? 'LV'
          : 'HV';

  // Inverter lookup from EnergySettings database (phase-aware, system-aware, battery-voltage-aware)
  const systemMatchingInverters = settings.inverterModels.filter(
    (inv) => inv.systemSupport === input.systemType || inv.systemSupport === 'All'
  );
  const poolInverters =
    systemMatchingInverters.length > 0 ? systemMatchingInverters : settings.inverterModels;

  const sortedByPower = [...poolInverters].sort((a, b) => a.powerKw - b.powerKw);
  const voltageMatchWeight = hasExplicitVoltagePref ? 130 : 85;
  const scoreInverter = (inv: PublicEnergyInverterModel): number => {
    let score = 0;
    if (inv.phase === neededPhase) score += 140;
    if (inv.powerKw >= actualKwp * 0.85) score += 100;
    if (input.systemType !== 'On-Grid') {
      if (inv.batteryVoltageClass === preferredVoltage || inv.batteryVoltageClass === 'Any') {
        score += voltageMatchWeight;
      }
    } else if (inv.batteryVoltageClass === 'None') {
      score += 85;
    }
    const diff = Math.abs(inv.powerKw - actualKwp);
    return score - diff;
  };

  const rankedInverters = [...sortedByPower].sort((a, b) => scoreInverter(b) - scoreInverter(a));
  const selectedInverter = rankedInverters[0] || {
    id: 'inv-fallback',
    brand: 'Deye',
    model: `Deye ${Math.ceil(actualKwp)}kW`,
    powerKw: Math.max(6, Math.ceil(actualKwp)),
    systemSupport: input.systemType,
    batteryVoltageClass: preferredVoltage,
    phase: neededPhase,
    mpptCount: 2,
    maxPanelsPerString: settings.coefficients.panelsPerStringMax,
    sellingPrice: Math.ceil(actualKwp) * 650,
    warrantyYears: 5,
  };

  const inverterCount = Math.max(1, Math.ceil((actualKwp * 0.85) / Math.max(1, selectedInverter.powerKw)));
  const nearbyInverters = sortedByPower
    .filter(
      (inv) =>
        inv.phase === selectedInverter.phase &&
        Math.abs(inv.powerKw - selectedInverter.powerKw) <= Math.max(8, selectedInverter.powerKw * 0.6)
    )
    .slice(0, 4);

  // String calculation based on EnergySettings string bounds & inverter maxPanelsPerString
  const maxPerStr = Math.min(
    settings.coefficients.panelsPerStringMax,
    selectedInverter.maxPanelsPerString || settings.coefficients.panelsPerStringMax
  );
  const minPerStr = Math.min(settings.coefficients.panelsPerStringMin, maxPerStr);
  let stringsCount = Math.max(1, Math.ceil(panelsCount / Math.max(1, maxPerStr)));
  if (panelsCount / stringsCount < minPerStr && stringsCount > 1) {
    stringsCount = Math.max(1, Math.floor(panelsCount / minPerStr));
  }
  const basePanelsInStr = Math.floor(panelsCount / stringsCount);
  const extraPanels = panelsCount % stringsCount;
  const distributionParts: string[] = [];
  for (let i = 0; i < stringsCount; i++) {
    distributionParts.push(`${basePanelsInStr + (i < extraPanels ? 1 : 0)} لوح`);
  }
  const panelsPerStringSummary =
    stringsCount === 1
      ? `سلسلة واحدة (${panelsCount} لوح)`
      : extraPanels === 0
        ? `${stringsCount} سلاسل × ${basePanelsInStr} ألواح`
        : `${stringsCount} سلاسل (${distributionParts.join(' + ')})`;

  // Battery selection (Hybrid / Off-Grid) based on resolved voltage class (LV vs HV) & expanded night consumption
  const resolvedVoltageClass: BatteryVoltageClass | 'None' =
    input.systemType === 'On-Grid'
      ? 'None'
      : selectedInverter.batteryVoltageClass === 'HV' || selectedInverter.batteryVoltageClass === 'LV'
        ? selectedInverter.batteryVoltageClass
        : preferredVoltage === 'LV' || preferredVoltage === 'HV'
          ? preferredVoltage
          : 'LV';

  const nightRatio = settings.coefficients.nightLoadRatioBySite[input.siteType] ?? 0.35;
  const monthlyDays = Math.max(1, settings.production.monthlyDays);
  const rawNightMonthlyKwh =
    typeof input.nightMonthlyKwh === 'number' && input.nightMonthlyKwh > 0
      ? Math.min(input.nightMonthlyKwh, Math.max(10, baseMonthlyConsumptionKwh * 0.95))
      : baseMonthlyConsumptionKwh * nightRatio;
  const nightMonthlyKwh = Number(rawNightMonthlyKwh.toFixed(1));
  const nightSharePercent = Math.min(
    90,
    Math.max(10, Math.round((nightMonthlyKwh / Math.max(1, baseMonthlyConsumptionKwh)) * 100))
  );
  const daySharePercent = 100 - nightSharePercent;
  const expandedNightMonthlyKwh = Number((nightMonthlyKwh * reserveFactor).toFixed(1));
  const expandedNightDailyKwh = Number((expandedNightMonthlyKwh / monthlyDays).toFixed(2));

  const dod = Math.max(0.5, settings.coefficients.dodPercent / 100);
  const batEff = Math.max(0.6, settings.coefficients.batteryEfficiency / 100);
  const targetBatteryKwh =
    input.systemType === 'On-Grid'
      ? 0
      : Math.max(
          resolvedVoltageClass === 'LV' ? 4.8 : 5,
          (expandedNightDailyKwh * (input.systemType === 'Off-Grid' ? 1.15 : 1)) /
            (dod * batEff)
        );

  const matchingBatteries = settings.batteryModels.filter(
    (b) => b.voltageClass === (resolvedVoltageClass === 'None' ? 'HV' : resolvedVoltageClass)
  );
  const batteryPool =
    matchingBatteries.length > 0 ? matchingBatteries : settings.batteryModels;

  const isHvStorage = input.systemType !== 'On-Grid' && resolvedVoltageClass === 'HV';
  const isLvStorage = input.systemType !== 'On-Grid' && resolvedVoltageClass === 'LV';

  const hvModuleKwh = isHvStorage ? 5 : 0;
  const cabinetMaxModules = 13;
  const hvModulesCount = isHvStorage ? Math.max(1, Math.ceil(targetBatteryKwh / 5)) : 0;
  const hvTotalKwh = hvModulesCount * hvModuleKwh;
  const storageCabinetsCount =
    hvModulesCount > 0 ? Math.ceil(hvModulesCount / cabinetMaxModules) : 0;
  const bmsCount = storageCabinetsCount;

  let selectedBattery: PublicEnergyBatteryModel | null = null;
  let batteryUnitsCount = 0;
  let batteryUnitKwh = 0;
  let totalBatteryKwh = 0;
  let batteryRuntimeHours = 0;

  if (isHvStorage && batteryPool.length > 0) {
    selectedBattery =
      [...batteryPool].sort(
        (a, b) =>
          Math.abs(a.capacityKwh - Math.max(hvTotalKwh, 15)) -
          Math.abs(b.capacityKwh - Math.max(hvTotalKwh, 15))
      )[0] || batteryPool[0];
    batteryUnitsCount = hvModulesCount;
    batteryUnitKwh = hvModuleKwh;
    totalBatteryKwh = hvTotalKwh;
  } else if (isLvStorage && batteryPool.length > 0) {
    // Score each LV battery model by clean capacity fit & minimal parallel unit count
    const rankedLv = [...batteryPool]
      .map((bat) => {
        const cap = Math.max(0.5, bat.capacityKwh);
        const units = Math.max(1, Math.ceil(targetBatteryKwh / cap));
        const delivered = units * cap;
        const oversize = Math.max(0, delivered - targetBatteryKwh);
        const penalty = oversize * 8 + (units - 1) * 12;
        return { bat, units, cap, delivered, penalty };
      })
      .sort((a, b) => a.penalty - b.penalty || a.units - b.units);

    const bestLv = rankedLv[0];
    selectedBattery = bestLv.bat;
    batteryUnitsCount = bestLv.units;
    batteryUnitKwh = Number(bestLv.cap.toFixed(2));
    totalBatteryKwh = Number(bestLv.delivered.toFixed(2));
  }

  if (totalBatteryKwh > 0) {
    batteryRuntimeHours = Number(
      (((totalBatteryKwh * dod * batEff) / Math.max(0.5, expandedNightDailyKwh)) * 12).toFixed(1)
    );
  }

  const nearbyBatteries =
    input.systemType === 'On-Grid' ? [] : batteryPool.slice(0, 4);

  // Production, Coverage & Customer Bill Savings
  const expectedDailyProductionKwh = Number((actualKwp * prodFactor).toFixed(1));
  const expectedMonthlyProductionKwh = Math.round(
    expectedDailyProductionKwh * settings.production.monthlyDays
  );
  const expectedAnnualProductionKwh = Math.round(
    actualKwp * settings.production.annualProductionPerKw
  );
  const expectedMonthlyProductionValueIls = Math.round(
    expectedMonthlyProductionKwh * kwhPrice
  );

  const coverageRatioExpanded = expectedMonthlyProductionKwh / Math.max(1, monthlyConsumptionKwh);
  const energyCoveragePercent = Math.min(100, Math.max(35, Math.round(coverageRatioExpanded * 100)));

  const estimatedBillAfterSystemIls =
    input.systemType === 'Off-Grid'
      ? 0
      : Math.max(0, Math.round(monthlyBillIls - expectedMonthlyProductionValueIls));
  const expectedMonthlySavingsIls = Math.max(
    0,
    Math.round(monthlyBillIls - estimatedBillAfterSystemIls)
  );
  const expectedAnnualSavingsIls = expectedMonthlySavingsIls * 12;
  const annualDesignCoverageIls = Math.max(
    expectedAnnualSavingsIls,
    expectedMonthlyProductionValueIls * 12
  );
  const fiveYearSavingsTimeline = [1, 2, 3, 4, 5].map((year) => ({
    year,
    cumulativeIls: annualDesignCoverageIls * year,
  }));

  const annualSavingsIls =
    annualDesignCoverageIls || Math.round(expectedAnnualProductionKwh * kwhPrice);

  // Internal ERP Quotation Draft Pricing (not shown in public consultant)
  const margin = settings.profitRules.targetMarginPercent;
  const panelUnitPrice = getEffectiveSellingPrice(
    effectivePanel.sellingPrice,
    (effectivePanel as EnergyPanelModel).purchasePrice,
    margin
  );
  const inverterUnitPrice = getEffectiveSellingPrice(
    selectedInverter.sellingPrice,
    (selectedInverter as EnergyInverterModel).purchasePrice,
    margin
  );

  let batteryUnitSellingPrice = 0;
  if (isHvStorage) {
    batteryUnitSellingPrice = selectedBattery
      ? Math.round(
          (getEffectiveSellingPrice(
            selectedBattery.sellingPrice,
            (selectedBattery as EnergyBatteryModel).purchasePrice,
            margin
          ) /
            Math.max(1, selectedBattery.capacityKwh)) *
            hvModuleKwh
        )
      : hvModuleKwh * 720;
  } else if (isLvStorage && selectedBattery) {
    batteryUnitSellingPrice = Math.round(
      getEffectiveSellingPrice(
        selectedBattery.sellingPrice,
        (selectedBattery as EnergyBatteryModel).purchasePrice,
        margin
      )
    );
  }

  const panelsTotalIls = Math.round(panelsCount * panelUnitPrice);
  const invertersTotalIls = Math.round(inverterCount * inverterUnitPrice);
  const batteriesTotalIls = Math.round(batteryUnitsCount * batteryUnitSellingPrice);
  const estimatedEquipmentPriceIls = panelsTotalIls + invertersTotalIls + batteriesTotalIls;

  const protectionCost = isHvStorage
    ? settings.profitRules.hvCombinerBmsCost * Math.max(1, bmsCount)
    : settings.profitRules.lvProtectionCost;
  const estimatedAccessoriesPriceIls = Math.round(
    panelsCount * settings.profitRules.accessoriesPerPanelCost + protectionCost
  );
  const estimatedMountingAndLaborIls = Math.round(
    actualKwp * (settings.profitRules.mountingPerKwCost + settings.profitRules.laborPerKwCost)
  );
  const estimatedTotalSellingPriceIls = Math.round(
    estimatedEquipmentPriceIls + estimatedAccessoriesPriceIls + estimatedMountingAndLaborIls
  );
  const paybackYears = Number(
    Math.max(1.2, estimatedTotalSellingPriceIls / Math.max(1, annualSavingsIls)).toFixed(1)
  );

  const accessoriesList: Array<{ name: string; qty: number; unit: string; unitPriceIls: number }> = [
    ...(isHvStorage
      ? [
          {
            name: 'نظام إدارة البطاريات الذكي (BMS High Voltage)',
            qty: bmsCount,
            unit: 'وحدة',
            unitPriceIls: Math.round(settings.profitRules.hvCombinerBmsCost * 0.6),
          },
          {
            name: 'خزانة تخزين البطاريات القياسية (Storage Cabinet · 13 بطارية / 65 kWh)',
            qty: storageCabinetsCount,
            unit: 'وحدة',
            unitPriceIls: Math.round(settings.profitRules.hvCombinerBmsCost * 0.4),
          },
        ]
      : isLvStorage
        ? [
            {
              name: 'قواطع حماية البطاريات LV DC + كوابل ربط نحاسية مرنة + مانع صواعق SPD وتأريض',
              qty: 1,
              unit: 'طقم',
              unitPriceIls: settings.profitRules.lvProtectionCost,
            },
          ]
        : [
            {
              name: 'قواطع حماية DC/AC + مانع صواعق SPD + نظام تأريض متكامل',
              qty: 1,
              unit: 'طقم',
              unitPriceIls: settings.profitRules.lvProtectionCost,
            },
          ]),
    {
      name: `كوابل شمسية DC 6mm² + وصلات MC4 + مستلزمات التمديد`,
      qty: panelsCount,
      unit: 'لوح/مسار',
      unitPriceIls: settings.profitRules.accessoriesPerPanelCost,
    },
    {
      name: 'هياكل تثبيت مجلفنة/ألمنيوم + تركيب وتشغيل وبرمجة النظام',
      qty: Math.max(1, Math.round(actualKwp)),
      unit: 'kWp',
      unitPriceIls: settings.profitRules.mountingPerKwCost + settings.profitRules.laborPerKwCost,
    },
  ];

  return {
    monthlyBillIls,
    adjustedMonthlyBillIls,
    consumptionBufferPercent,
    kwhPrice,
    baseMonthlyConsumptionKwh,
    monthlyConsumptionKwh,
    dailyConsumptionKwh,
    nightMonthlyKwh,
    expandedNightMonthlyKwh,
    expandedNightDailyKwh,
    daySharePercent,
    nightSharePercent,
    phaseResolved: neededPhase,
    requiredKw,
    actualKwp,
    panelsCount,
    selectedPanel: effectivePanel,
    stringsCount,
    panelsPerStringSummary,
    selectedInverter,
    inverterCount,
    nearbyInverters,
    voltageClass: resolvedVoltageClass,
    selectedBattery,
    batteryUnitKwh,
    batteryUnitsCount,
    totalBatteryKwh,
    hvModuleKwh,
    hvModulesCount,
    bmsCount,
    storageCabinetsCount,
    hvTotalKwh,
    batteryRuntimeHours,
    nearbyBatteries,
    expectedDailyProductionKwh,
    expectedMonthlyProductionKwh,
    expectedAnnualProductionKwh,
    expectedMonthlyProductionValueIls,
    energyCoveragePercent,
    estimatedBillAfterSystemIls,
    expectedMonthlySavingsIls,
    expectedAnnualSavingsIls,
    fiveYearSavingsTimeline,
    annualSavingsIls,
    estimatedEquipmentPriceIls,
    estimatedAccessoriesPriceIls,
    estimatedMountingAndLaborIls,
    estimatedTotalSellingPriceIls,
    paybackYears,
    accessoriesList,
  };
}
