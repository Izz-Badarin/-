import {
  CompanyPricingSettings,
  ComparisonBatteryEntry,
  ComparisonInverterEntry,
  ComparisonPanelEntry,
  EnergySettings,
  PresetCapacityRule,
  Product,
  QuotationComparisonOffer,
  SmartSystemArchitecture,
} from '../types';
import { DEFAULT_PRESET_RULES } from './energySettingsService';
import { getProductAvailability } from './inventoryReservation';
import { getEffectiveProductSpecs } from './productSpecsMigration';
import {
  BMS_SELL_PRICE_ILS,
  DEFAULT_KWH_TARIFF_ILS,
  parseBatteryCapacityFromProduct,
  parseBatteryVoltageTypeFromProduct,
  parseInverterKwFromProduct,
  parseInverterPhaseFromProduct,
  parsePanelWattageFromProduct,
  recalculateSolarOption,
  resolveLiveProductSellingPrice,
  resolveProductByIdOrName,
} from './quotationWorkflow';
import { syncOfferNames } from './systemNamingEngine';
import { validateSolarOfferConfiguration } from './compatibilityValidator';

export interface GenerateDynamicPresetParams {
  capacityKw: number;
  topology?: SmartSystemArchitecture;
  products: Product[];
  energySettings?: EnergySettings;
  pricingConfig?: CompanyPricingSettings;
  kwhTariffIls?: number;
  taxMode?: 'exclusive' | 'inclusive' | 'none';
  vatRatePercent?: number;
  reservedByProductId?: Record<string, number>;
  indexNum?: number;
  isRecommended?: boolean;
  ruleOverride?: Partial<PresetCapacityRule>;
  preserveLocksFrom?: QuotationComparisonOffer;
  lang?: 'ar' | 'en';
}

function getEffectivePresetRule(
  capacityKw: number,
  energySettings?: EnergySettings,
  override?: Partial<PresetCapacityRule>
): PresetCapacityRule {
  const configured =
    energySettings?.presetRules?.capacities?.find((r) => r.capacityKw === capacityKw) ||
    DEFAULT_PRESET_RULES.capacities.find((r) => r.capacityKw === capacityKw);

  const base: PresetCapacityRule = configured || {
    capacityKw,
    enabled: true,
    defaultSystemType: 'Hybrid',
    preferredPhase: capacityKw >= 12 ? '3-Phase' : '1-Phase',
    minDcAcRatio: energySettings?.presetRules?.globalMinDcAcRatio ?? 0.9,
    targetDcAcRatio: 1.15,
    maxDcAcRatio: energySettings?.presetRules?.globalMaxDcAcRatio ?? 1.35,
    defaultBatteryKwh: capacityKw >= 20 ? 25 : 10,
    allowBatteryFree: true,
    defaultIronMountingPerKwIls: 240,
    defaultBreakersProtectionIls: 1500,
    defaultCablesPerPanelIls: 45,
    defaultInstallationPerKwIls: 220,
  };

  return {
    ...base,
    ...(override || {}),
  };
}

function supportsTopology(prod: Product, topology: SmartSystemArchitecture): boolean {
  const specs = getEffectiveProductSpecs(prod);
  if (specs.supportedSystemTypes && specs.supportedSystemTypes.length > 0) {
    return specs.supportedSystemTypes.includes(topology);
  }
  const conn = prod.connectionType;
  if (topology === 'On-Grid') {
    return conn === 'أون-جريد' || conn === 'هجين' || !conn;
  }
  if (topology === 'Off-Grid') {
    return conn === 'أوف-جريد' || conn === 'هجين';
  }
  return conn === 'هجين' || !conn;
}

export function generateDynamicSolarPreset(
  params: GenerateDynamicPresetParams
): QuotationComparisonOffer {
  const {
    capacityKw,
    products,
    energySettings,
    pricingConfig,
    kwhTariffIls = DEFAULT_KWH_TARIFF_ILS,
    taxMode = 'none',
    vatRatePercent = 16,
    reservedByProductId = {},
    indexNum = 1,
    isRecommended,
    ruleOverride,
    preserveLocksFrom,
    lang = 'ar',
  } = params;

  const rule = getEffectivePresetRule(capacityKw, energySettings, ruleOverride);
  const topology: SmartSystemArchitecture = params.topology || rule.defaultSystemType;
  const activeProducts = products.filter((p) => p.active !== false);
  const notices: string[] = [];

  const locks = new Set(preserveLocksFrom?.lockedComponents || []);

  // 1. Select inverter from real inventory
  let inverterEntries: ComparisonInverterEntry[] = [];
  let selectedInvProduct: Product | undefined;
  let phaseType: '1-Phase' | '3-Phase' = rule.preferredPhase;

  if (locks.has('inverter') && preserveLocksFrom?.inverters?.length) {
    inverterEntries = preserveLocksFrom.inverters.map((inv) => ({ ...inv }));
    selectedInvProduct = inverterEntries[0]?.productId
      ? resolveProductByIdOrName(products, inverterEntries[0].productId)
      : undefined;
    phaseType = preserveLocksFrom.phaseType || rule.preferredPhase;
  } else {
    const enforceInStockOnly = Boolean(energySettings?.presetRules?.enforceInStockOnly);
    const invCandidates = activeProducts.filter(
      (p) =>
        p.category === 'inverters' &&
        (!enforceInStockOnly || getProductAvailability(p, reservedByProductId).availableQty > 0)
    );
    const preferredInv = rule.preferredInverterProductId
      ? invCandidates.find(
          (p) => p.id === rule.preferredInverterProductId && supportsTopology(p, topology)
        )
      : undefined;

    const availOf = (p: Product) => getProductAvailability(p, reservedByProductId).availableQty;

    // Score candidates matching topology
    const compatibleInvs = invCandidates.filter((p) => supportsTopology(p, topology));
    const pool = compatibleInvs.length > 0 ? compatibleInvs : invCandidates;

    if (preferredInv && availOf(preferredInv) > 0) {
      selectedInvProduct = preferredInv;
    } else if (pool.length > 0) {
      const scored = [...pool].sort((a, b) => {
        const aKw = parseInverterKwFromProduct(a, 10);
        const bKw = parseInverterKwFromProduct(b, 10);
        const aDiff = Math.abs(aKw - capacityKw);
        const bDiff = Math.abs(bKw - capacityKw);
        const aStock = availOf(a) > 0 ? 0 : 1;
        const bStock = availOf(b) > 0 ? 0 : 1;
        if (aStock !== bStock) return aStock - bStock;
        const aPhase = parseInverterPhaseFromProduct(a) === rule.preferredPhase ? 0 : 1;
        const bPhase = parseInverterPhaseFromProduct(b) === rule.preferredPhase ? 0 : 1;
        if (Math.abs(aDiff - bDiff) <= 0.5 && aPhase !== bPhase) return aPhase - bPhase;
        return aDiff - bDiff;
      });
      selectedInvProduct = scored[0];
    }

    if (selectedInvProduct) {
      const unitKw = parseInverterKwFromProduct(selectedInvProduct, capacityKw);
      const specs = getEffectiveProductSpecs(selectedInvProduct);
      let invQty = 1;
      const allowStacking = energySettings?.presetRules?.allowInverterStackingForPresets !== false;
      // If exact single capacity is unavailable and unitKw <= capacityKw * 0.6 and parallel is explicitly supported
      if (
        allowStacking &&
        Math.abs(unitKw - capacityKw) >= 2 &&
        unitKw > 0 &&
        specs.parallelSupported === true &&
        capacityKw / unitKw >= 1.7
      ) {
        const parallelQty = Math.round(capacityKw / unitKw);
        if (
          parallelQty >= 2 &&
          (!specs.maxParallelUnits || parallelQty <= specs.maxParallelUnits) &&
          availOf(selectedInvProduct) >= parallelQty
        ) {
          invQty = parallelQty;
        }
      }
      const totalMatchedKw = Number((unitKw * invQty).toFixed(2));
      phaseType = specs.phase || parseInverterPhaseFromProduct(selectedInvProduct);
      const invPrice = resolveLiveProductSellingPrice(
        products,
        selectedInvProduct.id,
        Number(selectedInvProduct.sellingPrice) || 0
      );
      inverterEntries = [
        {
          id: `inv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          productId: selectedInvProduct.id,
          brand: selectedInvProduct.brand || '',
          model: selectedInvProduct.model || selectedInvProduct.name,
          powerKw: unitKw,
          quantity: invQty,
          unitPriceIls: invPrice,
          phase: phaseType,
        },
      ];
      if (!supportsTopology(selectedInvProduct, topology)) {
        notices.push(
          `تنبيه: لم يتوفر عاكس مخصص لنظام ${topology}، تم اقتراح ${selectedInvProduct.name} (${totalMatchedKw} kW).`
        );
      } else if (Math.abs(totalMatchedKw - capacityKw) > 0.5) {
        notices.push(
          `تم اختيار أقرب سعة عاكس متوفرة بالمخزون: ${invQty > 1 ? `${invQty}× ` : ''}${unitKw} kW (${totalMatchedKw} kW) بدلاً من ${capacityKw} kW.`
        );
      }
      if (availOf(selectedInvProduct) < invQty) {
        notices.push(
          `العاكس ${selectedInvProduct.name} متاح بكمية ${availOf(selectedInvProduct)} فقط بالمخزون حالياً.`
        );
      }
    } else {
      notices.push(
        `لا يوجد عاكس متاح في المخزون حالياً لسعة ${capacityKw} kW — يرجى اختيار العاكس يدوياً.`
      );
    }
  }

  const actualInvKw =
    inverterEntries.reduce((s, inv) => s + inv.quantity * inv.powerKw, 0) || capacityKw;

  // 2. Select solar panels from real inventory
  let panelEntries: ComparisonPanelEntry[] = [];
  if (locks.has('panels') && preserveLocksFrom?.panels?.length) {
    panelEntries = preserveLocksFrom.panels.map((p) => ({ ...p }));
  } else {
    const panelCandidates = activeProducts.filter((p) => p.category === 'panels');
    const preferredPanel = rule.preferredPanelProductId
      ? panelCandidates.find((p) => p.id === rule.preferredPanelProductId)
      : undefined;
    const sortedPanels = [...panelCandidates].sort(
      (a, b) =>
        getProductAvailability(b, reservedByProductId).availableQty -
        getProductAvailability(a, reservedByProductId).availableQty
    );
    const chosenPanel = preferredPanel || sortedPanels[0];
    if (chosenPanel) {
      const watt = parsePanelWattageFromProduct(chosenPanel, energySettings?.defaultPanelWattage || 620);
      const targetPvKw = Number((capacityKw * (rule.targetDcAcRatio || 1)).toFixed(2));
      const panelQty = Math.max(2, Math.round((targetPvKw * 1000) / watt));
      const panelPrice = resolveLiveProductSellingPrice(
        products,
        chosenPanel.id,
        Number(chosenPanel.sellingPrice) || 0
      );
      panelEntries = [
        {
          id: `pan-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          productId: chosenPanel.id,
          brand: chosenPanel.brand || '',
          model: chosenPanel.model || chosenPanel.name,
          powerW: watt,
          quantity: panelQty,
          unitPriceIls: panelPrice,
        },
      ];
    } else {
      notices.push('لا توجد ألواح شمسية نشطة في المخزون الحالي — يرجى إضافتها يدوياً.');
    }
  }

  const totalPanelsCount = panelEntries.reduce((s, p) => s + p.quantity, 0);

  // 3. Select batteries (supports battery-free On-Grid)
  let batteryEntries: ComparisonBatteryEntry[] = [];
  let batteryType: 'High Voltage' | 'Low Voltage' | 'None' = 'None';
  let bmsCount = 0;

  if (locks.has('batteries')) {
    batteryEntries = (preserveLocksFrom?.batteries || []).map((b) => ({ ...b }));
    batteryType = preserveLocksFrom?.batteryType || 'None';
    bmsCount = preserveLocksFrom?.bmsCount || 0;
  } else if (topology !== 'On-Grid' && rule.defaultBatteryKwh > 0) {
    const invSpecs = selectedInvProduct ? getEffectiveProductSpecs(selectedInvProduct) : undefined;
    const reqBatVoltage = invSpecs?.supportedBatteryVoltage;
    if (reqBatVoltage !== 'None') {
      const batCandidates = activeProducts.filter(
        (p) =>
          p.category === 'batteries' &&
          !/bms/i.test(`${p.name} ${p.model || ''}`) &&
          p.id !== 'mts-bat-bms-hv'
      );
      const preferredBat = rule.preferredBatteryProductId
        ? batCandidates.find((p) => p.id === rule.preferredBatteryProductId)
        : undefined;

      const matchesInvVoltage = (b: Product) => {
        if (!reqBatVoltage || reqBatVoltage === 'Any') return true;
        const bSpecs = getEffectiveProductSpecs(b);
        const cls = bSpecs.batteryVoltageClass || (parseBatteryVoltageTypeFromProduct(b) === 'High Voltage' ? 'HV' : 'LV');
        return cls === reqBatVoltage;
      };

      const compatibleBats = batCandidates.filter(matchesInvVoltage);
      const batPool =
        preferredBat && matchesInvVoltage(preferredBat)
          ? [preferredBat]
          : compatibleBats.length > 0
            ? compatibleBats
            : [];

      const chosenBat = [...batPool].sort(
        (a, b) =>
          getProductAvailability(b, reservedByProductId).availableQty -
          getProductAvailability(a, reservedByProductId).availableQty
      )[0];

      if (chosenBat) {
        const capKwh = parseBatteryCapacityFromProduct(chosenBat, 5);
        const vType = parseBatteryVoltageTypeFromProduct(chosenBat);
        const qty = Math.max(1, Math.round(rule.defaultBatteryKwh / Math.max(1, capKwh)));
        const batPrice = resolveLiveProductSellingPrice(
          products,
          chosenBat.id,
          Number(chosenBat.sellingPrice) || 0
        );
        batteryType = vType === 'High Voltage' ? 'High Voltage' : 'Low Voltage';
        batteryEntries = [
          {
            id: `bat-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            productId: chosenBat.id,
            brand: chosenBat.brand || '',
            model: chosenBat.model || chosenBat.name,
            type: vType,
            quantity: qty,
            capacityPerBatteryKwh: capKwh,
            unitPriceIls: batPrice,
          },
        ];
        const bSpecs = getEffectiveProductSpecs(chosenBat);
        if (batteryType === 'High Voltage' || bSpecs.bmsRequired) {
          bmsCount = 1;
        }
      } else {
        notices.push(
          `لم تتوفر بطاريات متوافقة (${reqBatVoltage || 'HV/LV'}) بالمخزون لنظام ${capacityKw} kW — تم إنشاؤه بدون بطاريات.`
        );
      }
    }
  }

  // 4. BOS & overhead costs
  const pvKwpRaw = panelEntries.reduce((s, p) => s + p.quantity * p.powerW, 0) / 1000 || actualInvKw;
  const bosIron = locks.has('bos')
    ? preserveLocksFrom?.ironAndMountingCostIls || 0
    : Math.round(pvKwpRaw * (rule.defaultIronMountingPerKwIls ?? 240));
  const bosBreakers = locks.has('bos')
    ? preserveLocksFrom?.breakersAndAccessoriesCostIls || 0
    : Math.round(rule.defaultBreakersProtectionIls ?? actualInvKw * 130);
  const bosCables = locks.has('bos')
    ? preserveLocksFrom?.cablesCostIls || 0
    : Math.round(totalPanelsCount * (rule.defaultCablesPerPanelIls ?? 45));
  const bosInstall = locks.has('bos')
    ? preserveLocksFrom?.installationAndLaborCostIls || 0
    : Math.round(actualInvKw * (rule.defaultInstallationPerKwIls ?? 220));
  const bosExtra = locks.has('bos') ? preserveLocksFrom?.additionalCostsIls || 0 : 0;

  const bmsProd = resolveProductByIdOrName(products, 'mts-bat-bms-hv');
  const bmsPrice = bmsCount > 0 ? resolveLiveProductSellingPrice(products, 'mts-bat-bms-hv', bmsProd?.sellingPrice || BMS_SELL_PRICE_ILS) : 0;

  const method = pricingConfig?.defaultMethod || 'margin';
  const targetPct =
    method === 'markup'
      ? pricingConfig?.defaultMarkupPercent ?? 25
      : pricingConfig?.defaultMarginPercent ?? 20;

  const rawOffer: QuotationComparisonOffer = {
    id: preserveLocksFrom?.id || `cmp-${Date.now()}-${capacityKw}-${indexNum}-${Math.floor(Math.random() * 1000)}`,
    label: preserveLocksFrom?.label || `الخيار ${indexNum}`,
    title: '',
    systemType: topology,
    phaseType,
    capacityKw: Number(
      (
        panelEntries.reduce((s, p) => s + p.quantity * p.powerW, 0) / 1000
      ).toFixed(2)
    ),
    panelProductId: panelEntries[0]?.productId,
    panelCount: totalPanelsCount,
    panelPowerW: panelEntries[0]?.powerW || 620,
    panelBrand: panelEntries[0]?.brand || '',
    panelModel: panelEntries[0]?.model || '',
    panelUnitPriceIls: panelEntries[0]?.unitPriceIls || 0,
    panels: panelEntries,
    inverterProductId: inverterEntries[0]?.productId,
    inverterBrand: inverterEntries[0]?.brand || '',
    inverterModel: inverterEntries[0]?.model || '',
    inverterPowerKw: actualInvKw,
    inverterQty: inverterEntries.reduce((s, inv) => s + inv.quantity, 0),
    inverterUnitPriceIls: inverterEntries[0]?.unitPriceIls || 0,
    inverterLabel: '',
    inverters: inverterEntries,
    batteryType,
    batteries: batteryEntries,
    batterySummary: '',
    batteryKwh: 0,
    bmsCount,
    bmsUnitPriceIls: bmsPrice,
    cabinetCount: 0,
    cabinetUnitPriceIls: 0,
    customExtraItems: locks.has('bos') ? preserveLocksFrom?.customExtraItems || [] : [],
    ironAndMountingCostIls: bosIron,
    breakersAndAccessoriesCostIls: bosBreakers,
    cablesCostIls: bosCables,
    installationAndLaborCostIls: bosInstall,
    additionalCostsIls: bosExtra,
    pricingMethod: method,
    targetProfitPercent: targetPct,
    appliedPricingRuleSource: 'company_default',
    warrantySummary: '12/25 سنة للألواح · 5 سنوات للانفيرتر والبطاريات',
    systemBenefits: [
      'مكونات حقيقية مسحوبة من المستودع مع فحص التوافق الهندسي',
      'حماية AC/DC وتأريض هندسي متكامل للنظام',
      topology === 'On-Grid'
        ? 'ربط شبكي مباشر بدون بطاريات لتخفيض الفاتورة بأقل تكلفة استثمارية'
        : 'تخزين ليلي موثوق واستمرارية طاقة عالية',
    ],
    expectedMonthlyKwh: 0,
    expectedMonthlySavingsIls: 0,
    finalPriceIls: 0,
    isRecommended:
      typeof isRecommended === 'boolean'
        ? isRecommended
        : preserveLocksFrom?.isRecommended ?? indexNum === 1,
    lockedComponents: preserveLocksFrom?.lockedComponents,
    presetSourceCapacityKw: capacityKw,
    presetAdjustmentNotice: notices.length > 0 ? notices.join(' · ') : undefined,
  };

  const recalculated = recalculateSolarOption(rawOffer, products, {
    editedField: 'pricingRule',
    pricingMethod: method,
    targetProfitPercent: targetPct,
    appliedPricingRuleSource: 'company_default',
    minAllowedMarginPercent: pricingConfig?.minAllowedMarginPercent,
    kwhTariffIls,
    taxMode,
    vatRatePercent,
  });

  const named = syncOfferNames(recalculated, lang);
  named.keySpecsSummary = named.technicalName;
  named.validationReport = validateSolarOfferConfiguration(
    named,
    products,
    energySettings,
    reservedByProductId
  );
  return named;
}
