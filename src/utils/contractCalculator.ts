import {
  BatteryVoltageClass,
  ContractAccessoryLine,
  ContractCurrencyCode,
  ContractEquipmentItem,
  ContractEquipmentSupplier,
  ContractMountingSurface,
  ContractSelectedItem,
  ContractSmartPricingResult,
  ContractType,
  ContractWarehouseProductLine,
} from '../types';
import { loadLocalEnergySettings } from '../services/energySettingsService';

export const MOUNTING_SURFACE_META: Record<
  ContractMountingSurface,
  { label: string; shortLabel: string; steelNote: string }
> = {
  concrete_roof: {
    label: 'سطح باطون مسلح (قواعد وأرجل مائلة)',
    shortLabel: 'سطح باطون مسلح',
    steelNote: 'بروفيل حديد مجلفن 6م + أرجل مائلة + أسافين وعزل مائي',
  },
  metal_roof: {
    label: 'سقف صاج / زينكو / بركس (L-Feet)',
    shortLabel: 'سقف صاج / بركس',
    steelNote: 'سكك ألمنيوم + قواعد صاج EPDM + براغي ستانلس',
  },
  tile_roof: {
    label: 'سقف قرميد (خطافات Roof Hooks)',
    shortLabel: 'سقف قرميد',
    steelNote: 'سكك ألمنيوم + خطافات قرميد ستانلس + عزل UV',
  },
  ground: {
    label: 'تركيب أرضي (أعمدة وهياكل ثقيلة)',
    shortLabel: 'تركيب أرضي',
    steelNote: 'أعمدة وتيوب مجلفن ثقيل 6م + قواعد صب خرسانية',
  },
  supply_only: {
    label: 'توريد معدات فقط (بدون تركيب)',
    shortLabel: 'توريد بدون تركيب',
    steelNote: 'عقد توريد معدات بدون هياكل أو تركيب',
  },
};

export const convertIlsToContractCurrency = (
  amountIls: number,
  currency: ContractCurrencyCode,
  ilsPerUsd = 3.65,
  ilsPerJod = 5.15
): number => {
  if (currency === 'USD') return Number((amountIls / (ilsPerUsd || 3.65)).toFixed(2));
  if (currency === 'JOD') return Number((amountIls / (ilsPerJod || 5.15)).toFixed(2));
  return Number(amountIls.toFixed(2));
};

export interface ExtractedSystemCounts {
  panelCount: number;
  solarKwp: number;
  inverterKw: number;
  windKw: number;
  batteryCount: number;
  batteryKwh: number;
}

export const extractPanelAndSystemCounts = (
  selectedItems: ContractSelectedItem[],
  catalog: ContractEquipmentItem[]
): ExtractedSystemCounts => {
  let panelCount = 0;
  let solarWatts = 0;
  let inverterKw = 0;
  let windKw = 0;
  let batteryCount = 0;
  let batteryKwh = 0;

  selectedItems.forEach((it) => {
    const eq = catalog.find((c) => c.id === it.eqId);
    if (!eq) return;
    const qty = Math.max(0, Number(it.qty) || 0);
    if (eq.powerType === 'solar_w' || eq.category.includes('ألواح')) {
      panelCount += qty;
      solarWatts += (Number(eq.power) || 720) * qty;
    }
    if (eq.powerType === 'inverter_kw') {
      inverterKw += (Number(eq.power) || 0) * qty;
    }
    if (eq.powerType === 'wind_kw') {
      windKw += (Number(eq.power) || 0) * qty;
    }
    if (eq.category.includes('بطار')) {
      batteryCount += qty;
      const kwhMatch = eq.name.match(/(\d+(?:\.\d+)?)\s*kwh/i);
      let unitKwh = kwhMatch ? parseFloat(kwhMatch[1]) : 0;
      if (!unitKwh) {
        const voltMatch = eq.name.match(/(\d+(?:\.\d+)?)\s*v/i);
        const ahMatch = eq.name.match(/(\d+(?:\.\d+)?)\s*ah/i);
        if (voltMatch && ahMatch) {
          unitKwh = (parseFloat(voltMatch[1]) * parseFloat(ahMatch[1])) / 1000;
        }
      }
      if (!unitKwh) {
        unitKwh = Number(eq.power) > 0 && Number(eq.power) <= 100 ? Number(eq.power) : 16;
      }
      batteryKwh += unitKwh * qty;
    }
  });

  return {
    panelCount,
    solarKwp: solarWatts / 1000,
    inverterKw,
    windKw,
    batteryCount,
    batteryKwh: Number(batteryKwh.toFixed(2)),
  };
};

export const calculateSteelAndAccessories = (params: {
  panelCount: number;
  inverterKw: number;
  windKw?: number;
  batteryCount?: number;
  voltageClass?: BatteryVoltageClass;
  mountingSurface: ContractMountingSurface;
  cableDistanceMeters?: number;
  currency?: ContractCurrencyCode;
  ilsPerUsd?: number;
  ilsPerJod?: number;
}): ContractAccessoryLine[] => {
  const {
    panelCount,
    inverterKw,
    windKw = 0,
    batteryCount = 0,
    voltageClass = 'LV',
    mountingSurface,
    cableDistanceMeters = 20,
    currency = 'ILS',
    ilsPerUsd = 3.65,
    ilsPerJod = 5.15,
  } = params;

  if (mountingSurface === 'supply_only' || (panelCount <= 0 && windKw <= 0)) {
    return [];
  }

  const price = (ils: number) =>
    Math.round(convertIlsToContractCurrency(ils, currency, ilsPerUsd, ilsPerJod) * 100) / 100;

  const panels = Math.max(0, Math.round(panelCount));
  const dist = Math.max(5, Number(cableDistanceMeters) || 20);
  const strings = Math.max(1, Math.ceil(panels / 10));
  const lines: ContractAccessoryLine[] = [];

  // 1. Steel / Mounting structure according to surface
  if (panels > 0) {
    if (mountingSurface === 'concrete_roof') {
      const bars6m = Math.max(2, Math.ceil((panels * 2.8) / 6));
      const legs = Math.ceil(panels * 1.3) + 2;
      const anchors = Math.ceil(panels * 3);
      lines.push(
        {
          id: 'acc-steel-bars',
          category: 'حديد وهيكل معدني',
          name: 'مواسير / بروفيل حديد مجلفن (40×40×2 مم) بطول 6 متر — سكك وجسور رئيسية',
          unit: 'ماسورة (6م)',
          qty: bars6m,
          unitCost: price(115),
          notes: `مقدرة لعدد ${panels} لوح (~2.8م طولي/لوح)`,
        },
        {
          id: 'acc-steel-legs',
          category: 'حديد وهيكل معدني',
          name: 'أرجل وقواعد تثبيت مجلفنة مائلة (زاوية 25–30°) مع دعامات خلفية',
          unit: 'قاعدة/رجل',
          qty: legs,
          unitCost: price(48),
          notes: 'توزيع أمامي وخلفي مقاوم للرياح',
        },
        {
          id: 'acc-concrete-anchors',
          category: 'إكسسوارات تثبيت وحماية',
          name: 'أسافين باطون فولاذية M12 + مادة عزل مائي (سيلانت مقاوم للشمس)',
          unit: 'طقم تثبيت',
          qty: anchors,
          unitCost: price(9),
          notes: 'لتثبيت القواعد ومنع تسرب المياه',
        }
      );
    } else if (mountingSurface === 'metal_roof') {
      const rails42 = Math.max(2, Math.ceil((panels * 2.6) / 4.2));
      const lFeet = Math.ceil(panels * 2.5);
      const screws = Math.ceil(panels * 6);
      lines.push(
        {
          id: 'acc-alu-rails',
          category: 'حديد وهيكل معدني',
          name: 'سكك ألمنيوم أنودايزد لتثبيت الألواح (طول 4.2 متر للسكة)',
          unit: 'سكة (4.2م)',
          qty: rails42,
          unitCost: price(95),
          notes: `موازي لسقف الصاج لعدد ${panels} لوح`,
        },
        {
          id: 'acc-lfeet',
          category: 'حديد وهيكل معدني',
          name: 'قواعد تثبيت صاج L-Feet / Mini-Rails مع ربر EPDM مانع تسرب',
          unit: 'قاعدة',
          qty: lFeet,
          unitCost: price(18),
        },
        {
          id: 'acc-metal-screws',
          category: 'إكسسوارات تثبيت وحماية',
          name: 'براغي صاج ستانلس ستيل ذاتية الثقب مع وردات عازلة',
          unit: 'برغي',
          qty: screws,
          unitCost: price(2.5),
        }
      );
    } else if (mountingSurface === 'tile_roof') {
      const rails42 = Math.max(2, Math.ceil((panels * 2.6) / 4.2));
      const hooks = Math.ceil(panels * 2.4);
      const woodBolts = Math.ceil(panels * 5);
      lines.push(
        {
          id: 'acc-alu-rails',
          category: 'حديد وهيكل معدني',
          name: 'سكك ألمنيوم أنودايزد لتثبيت الألواح (طول 4.2 متر للسكة)',
          unit: 'سكة (4.2م)',
          qty: rails42,
          unitCost: price(95),
        },
        {
          id: 'acc-tile-hooks',
          category: 'حديد وهيكل معدني',
          name: 'خطافات قرميد ستانلس ستيل 304 قابلة للتعديل (Tile Roof Hooks)',
          unit: 'خطاف',
          qty: hooks,
          unitCost: price(34),
          notes: 'تثبيت آمن أسفل القرميد دون كسر',
        },
        {
          id: 'acc-tile-bolts',
          category: 'إكسسوارات تثبيت وحماية',
          name: 'براغي خشب/باطون M8×80 ستانلس + عزل سيليكون UV',
          unit: 'طقم',
          qty: woodBolts,
          unitCost: price(4),
        }
      );
    } else if (mountingSurface === 'ground') {
      const cols6m = Math.max(2, Math.ceil(panels * 0.65));
      const beams6m = Math.max(3, Math.ceil((panels * 3.1) / 6));
      const footings = Math.max(4, Math.ceil(panels * 0.85));
      const gussets = Math.ceil(panels * 2);
      lines.push(
        {
          id: 'acc-ground-cols',
          category: 'حديد وهيكل معدني',
          name: 'أعمدة حديد مجلفن ثقيل (60×60×3 مم) بارتفاع أرضي — بطول 6 متر',
          unit: 'عمود (6م)',
          qty: cols6m,
          unitCost: price(185),
          notes: 'هيكل أرضي مقاوم للأحمال والرياح',
        },
        {
          id: 'acc-ground-beams',
          category: 'حديد وهيكل معدني',
          name: 'تيوب حديد مجلفن (50×50×2.5 مم) بطول 6 متر — حوامل وعوارض مائلة',
          unit: 'ماسورة (6م)',
          qty: beams6m,
          unitCost: price(140),
        },
        {
          id: 'acc-ground-concrete',
          category: 'حديد وهيكل معدني',
          name: 'قواعد وأوتاد تثبيت مع صب باطون خرساني B300',
          unit: 'قاعدة خرسانية',
          qty: footings,
          unitCost: price(130),
        },
        {
          id: 'acc-ground-gussets',
          category: 'إكسسوارات تثبيت وحماية',
          name: 'فلانشات ومرابط وزوايا حديد مجلفن مع براغي جلفنة ساخنة',
          unit: 'طقم',
          qty: gussets,
          unitCost: price(14),
        }
      );
    }

    // 2. Clamps & Panel Fastening Accessories
    const midClamps = Math.max(2, (panels - 2) * 2);
    const endClamps = Math.max(4, Math.ceil(panels / 4) * 4);
    const railSplices = Math.max(2, Math.ceil(panels / 3));

    lines.push(
      {
        id: 'acc-mid-clamps',
        category: 'إكسسوارات تثبيت وحماية',
        name: 'مرابط وسطية للألواح الشمسية (Mid Clamps) ألمنيوم + براغي ألين ستانلس',
        unit: 'قطعة',
        qty: midClamps,
        unitCost: price(7.5),
      },
      {
        id: 'acc-end-clamps',
        category: 'إكسسوارات تثبيت وحماية',
        name: 'مرابط طرفية للألواح الشمسية (End Clamps) ألمنيوم + براغي ستانلس',
        unit: 'قطعة',
        qty: endClamps,
        unitCost: price(8),
      },
      {
        id: 'acc-rail-splices',
        category: 'إكسسوارات تثبيت وحماية',
        name: 'وصلات إطالة وتجميع السكك المعدنية (Rail Splice Kits)',
        unit: 'وصلة',
        qty: railSplices,
        unitCost: price(12),
      }
    );
  }

  if (windKw > 0) {
    lines.push({
      id: 'acc-wind-tower',
      category: 'حديد وهيكل معدني',
      name: 'عمود/برج تثبيت توربين الرياح مجلفن + شدادات فولاذية وأوتاد ارتكاز',
      unit: 'طقم برج',
      qty: 1,
      unitCost: price(950),
      notes: 'تثبيت توربين الرياح بالارتفاع التصميمي',
    });
  }

  // 3. Cables, MC4 & Earthing
  if (panels > 0) {
    const dcCableMeters = Math.ceil(strings * (dist * 2 + panels * 1.4));
    const mc4Pairs = Math.max(4, strings * 4 + Math.ceil(panels / 6) * 2);
    const earthingWireMeters = dist + 10;
    const acCableMeters = Math.max(10, Math.ceil(dist * 0.8));
    const conduitBars = Math.max(2, Math.ceil((dist * 1.6) / 3));

    lines.push(
      {
        id: 'acc-dc-cable',
        category: 'كوابل وتمديدات',
        name: 'كابل طاقة شمسية DC 6mm² مزدوج العزل مقاوم للأشعة (أحمر + أسود)',
        unit: 'متر طولي',
        qty: dcCableMeters,
        unitCost: price(5.5),
        notes: `لعدد ${strings} مصفوفات (Strings) بمسافة ${dist}م`,
      },
      {
        id: 'acc-ac-cable',
        category: 'كوابل وتمديدات',
        name:
          inverterKw >= 15
            ? 'كابل تيار متردد AC نحاسي 4×16mm² للربط مع اللوحة الرئيسية'
            : 'كابل تيار متردد AC نحاسي 4×10mm² (أو 3×10mm²) للربط مع اللوحة الرئيسية',
        unit: 'متر',
        qty: acCableMeters,
        unitCost: price(inverterKw >= 15 ? 28 : 19),
      },
      {
        id: 'acc-mc4',
        category: 'إكسسوارات تثبيت وحماية',
        name: 'وصلات MC4 أصلية مقاومة للماء IP68 (ذكر/أنثى)',
        unit: 'زوج',
        qty: mc4Pairs,
        unitCost: price(12),
      },
      {
        id: 'acc-earthing',
        category: 'إكسسوارات تثبيت وحماية',
        name: `منظومة تأريض: قضيب نحاس إيرثنج + ${panels} ملقط تأريض للألواح + سلك تأريض 16mm² (${earthingWireMeters}م)`,
        unit: 'منظومة متكاملة',
        qty: 1,
        unitCost: price(260 + panels * 8 + earthingWireMeters * 7),
        notes: 'مطابق لاشتراطات السلامة وشركات الكهرباء',
      },
      {
        id: 'acc-conduit-uv',
        category: 'كوابل وتمديدات',
        name: 'مواسير حماية PVC/مرنة خارجية مقاومة للشمس (3م) + مرابط UV + غلاندات وعلب تجميع',
        unit: 'ماسورة/طقم',
        qty: conduitBars,
        unitCost: price(24),
      }
    );
  }

  if (batteryCount > 0) {
    if (voltageClass === 'HV') {
      lines.push(
        {
          id: 'acc-bat-hv-cables',
          category: 'كوابل وتمديدات',
          name: 'طقم كوابل جهد عالي HV 1000V + وصلات Amphenol + كابلات اتصال CAN/RS485 لربط الـ BMS والانفرتر',
          unit: 'طقم برج HV',
          qty: batteryCount,
          unitCost: price(145),
          notes: 'مخصص لأنظمة بطاريات الجهد العالي (High Voltage Series)',
        },
        {
          id: 'acc-hv-dc-isolator',
          category: 'إكسسوارات تثبيت وحماية',
          name: 'قاطع فصل جهد عالي DC HV Isolator 1000V مع خزانة/راك حماية ولوحات تحذير High Voltage',
          unit: 'طقم حماية HV',
          qty: 1,
          unitCost: price(420),
        }
      );
    } else {
      lines.push({
        id: 'acc-bat-cables',
        category: 'كوابل وتمديدات',
        name: 'كوابل بطاريات 35mm²/50mm² مرنة مع كابسات نحاسية هيدروليك (Lugs) وترامين جهد منخفض LV',
        unit: 'طقم بطارية',
        qty: batteryCount * 2,
        unitCost: price(85),
        notes: 'مخصص لأنظمة بطاريات 48V/51.2V (Low Voltage)',
      });
    }
  }

  return lines;
};

export const estimateLaborCost = (params: {
  panelCount: number;
  inverterKw: number;
  batteryCount: number;
  windKw: number;
  mountingSurface: ContractMountingSurface;
  contractType: ContractType;
  currency?: ContractCurrencyCode;
  ilsPerUsd?: number;
  ilsPerJod?: number;
}): number => {
  const {
    panelCount,
    inverterKw,
    batteryCount,
    windKw,
    mountingSurface,
    contractType,
    currency = 'ILS',
    ilsPerUsd = 3.65,
    ilsPerJod = 5.15,
  } = params;

  if (contractType !== 'turnkey' || mountingSurface === 'supply_only') return 0;

  const surfaceMult =
    mountingSurface === 'ground' ? 1.3 : mountingSurface === 'tile_roof' ? 1.2 : mountingSurface === 'metal_roof' ? 0.9 : 1;

  const baseIls =
    750 +
    Math.max(0, panelCount) * 145 * surfaceMult +
    (inverterKw > 15 ? 450 : 250) +
    batteryCount * 220 +
    (windKw > 0 ? 600 : 0);

  return Math.round(convertIlsToContractCurrency(baseIls, currency, ilsPerUsd, ilsPerJod) / 50) * 50;
};

const getCheapestSupplier = (list: ContractEquipmentSupplier[]): ContractEquipmentSupplier | undefined => {
  if (list.length === 0) return undefined;
  return [...list].sort((a, b) => (Number(a.cost) || 0) - (Number(b.cost) || 0))[0];
};

export const matchSuppliersByPayment = (params: {
  selectedItems: ContractSelectedItem[];
  catalog: ContractEquipmentItem[];
  clientCashPercent: number;
  estimatedRevenue?: number;
}): {
  matchedItems: ContractSelectedItem[];
  cashSupplierCost: number;
  chequeSupplierCost: number;
  cashMatchedCount: number;
  chequeMatchedCount: number;
} => {
  const { selectedItems, catalog, clientCashPercent, estimatedRevenue = 0 } = params;
  const cashPct = Math.min(100, Math.max(0, Number(clientCashPercent) || 0));

  // First pass: assign preference based on pure cash (>=90), pure checks (<=15), or balanced
  const mode: 'cash' | 'cheque' | 'balanced' =
    cashPct >= 90 ? 'cash' : cashPct <= 15 ? 'cheque' : 'balanced';

  const result: ContractSelectedItem[] = selectedItems.map((it) => {
    const eq = catalog.find((c) => c.id === it.eqId);
    if (!eq || eq.suppliers.length === 0) return it;
    const cashSups = eq.suppliers.filter((s) => s.term === 'cash');
    const creditSups = eq.suppliers.filter((s) => s.term !== 'cash');

    if (mode === 'cash') {
      const picked = getCheapestSupplier(cashSups) || getCheapestSupplier(eq.suppliers);
      return { ...it, supplierId: picked?.supplierId || it.supplierId };
    }
    if (mode === 'cheque') {
      const picked = getCheapestSupplier(creditSups) || getCheapestSupplier(eq.suppliers);
      return { ...it, supplierId: picked?.supplierId || it.supplierId };
    }
    // Balanced default: start with credit suppliers where available so cash is preserved
    const picked = getCheapestSupplier(creditSups) || getCheapestSupplier(eq.suppliers);
    return { ...it, supplierId: picked?.supplierId || it.supplierId };
  });

  if (mode === 'balanced') {
    // Calculate target cash supplier budget from client cash portion
    const baselineTotalCost = result.reduce((sum, it) => {
      const eq = catalog.find((c) => c.id === it.eqId);
      const sup = eq?.suppliers.find((s) => s.supplierId === it.supplierId) || eq?.suppliers[0];
      return sum + (Number(sup?.cost) || 0) * (Number(it.qty) || 0);
    }, 0);

    const effectiveRevenue = estimatedRevenue > 0 ? estimatedRevenue : baselineTotalCost * 1.22;
    let remainingCashBudget = effectiveRevenue * (cashPct / 100);

    // Subtract forced cash-only items first
    result.forEach((it) => {
      const eq = catalog.find((c) => c.id === it.eqId);
      const sup = eq?.suppliers.find((s) => s.supplierId === it.supplierId);
      if (sup?.term === 'cash') {
        remainingCashBudget -= (Number(sup.cost) || 0) * (Number(it.qty) || 0);
      }
    });

    // Rank switchable items (that have both credit & cash suppliers) by cash savings per line
    const switchCandidates = result
      .map((it, idx) => {
        const eq = catalog.find((c) => c.id === it.eqId);
        if (!eq) return null;
        const cashSup = getCheapestSupplier(eq.suppliers.filter((s) => s.term === 'cash'));
        const curSup = eq.suppliers.find((s) => s.supplierId === it.supplierId);
        if (!cashSup || !curSup || curSup.term === 'cash') return null;
        const qty = Math.max(1, Number(it.qty) || 1);
        const lineCashCost = (Number(cashSup.cost) || 0) * qty;
        const savings = ((Number(curSup.cost) || 0) - (Number(cashSup.cost) || 0)) * qty;
        return { idx, cashSupId: cashSup.supplierId, lineCashCost, savings };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.savings - a.savings);

    switchCandidates.forEach((cand) => {
      if (remainingCashBudget >= cand.lineCashCost) {
        result[cand.idx] = { ...result[cand.idx], supplierId: cand.cashSupId };
        remainingCashBudget -= cand.lineCashCost;
      }
    });
  }

  let cashSupplierCost = 0;
  let chequeSupplierCost = 0;
  let cashMatchedCount = 0;
  let chequeMatchedCount = 0;

  result.forEach((it) => {
    const eq = catalog.find((c) => c.id === it.eqId);
    const sup = eq?.suppliers.find((s) => s.supplierId === it.supplierId) || eq?.suppliers[0];
    if (!sup) return;
    const line = (Number(sup.cost) || 0) * (Number(it.qty) || 0);
    if (sup.term === 'cash') {
      cashSupplierCost += line;
      cashMatchedCount += 1;
    } else {
      chequeSupplierCost += line;
      chequeMatchedCount += 1;
    }
  });

  return {
    matchedItems: result,
    cashSupplierCost,
    chequeSupplierCost,
    cashMatchedCount,
    chequeMatchedCount,
  };
};

export interface ContractPricingSummary {
  equipmentCashCost: number;
  equipmentChequeCost: number;
  equipmentTotalCost: number;
  accessoriesTotalCost: number;
  laborCost: number;
  totalProjectCost: number;
  suggestedContractTotal: number;
  expectedMarginAmount: number;
  clientCashAmount: number;
  clientChecksAmount: number;
  perCheckAmount: number;
  totalCashOutlayNeeded: number;
  liquidityGap: number;
}

export const calculateContractPricingSummary = (params: {
  selectedItems: ContractSelectedItem[];
  catalog: ContractEquipmentItem[];
  appendix2Items?: ContractAccessoryLine[];
  includeAppendix2Cost?: boolean;
  laborCost?: number;
  targetMarginPercent?: number;
  taxMode?: 'inclusive' | 'exclusive';
  vatRatePercent?: number;
  clientCashPercent?: number;
  installmentsCount?: number;
  currentContractTotal?: number;
}): ContractPricingSummary => {
  const {
    selectedItems,
    catalog,
    appendix2Items = [],
    includeAppendix2Cost = true,
    laborCost = 0,
    targetMarginPercent = 18,
    taxMode = 'inclusive',
    vatRatePercent = 16,
    clientCashPercent = 50,
    installmentsCount = 0,
    currentContractTotal,
  } = params;

  let equipmentCashCost = 0;
  let equipmentChequeCost = 0;

  selectedItems.forEach((it) => {
    const eq = catalog.find((c) => c.id === it.eqId);
    if (!eq) return;
    const sup = eq.suppliers.find((s) => s.supplierId === it.supplierId) || eq.suppliers[0];
    if (!sup) return;
    const line = (Number(sup.cost) || 0) * (Number(it.qty) || 0);
    if (sup.term === 'cash') equipmentCashCost += line;
    else equipmentChequeCost += line;
  });

  const equipmentTotalCost = equipmentCashCost + equipmentChequeCost;
  const accessoriesTotalCost = includeAppendix2Cost
    ? appendix2Items.reduce((sum, l) => sum + (Number(l.qty) || 0) * (Number(l.unitCost) || 0), 0)
    : 0;
  const safeLabor = Math.max(0, Number(laborCost) || 0);
  const totalProjectCost = equipmentTotalCost + accessoriesTotalCost + safeLabor;

  const marginRatio = Math.max(0, Number(targetMarginPercent) || 0) / 100;
  const baseSelling = totalProjectCost * (1 + marginRatio);
  const suggestedWithTax =
    taxMode === 'inclusive' ? baseSelling : baseSelling; // Base price before VAT when exclusive; if user wants margin+VAT included on retail price, margin applies on cost
  const suggestedContractTotal =
    suggestedWithTax > 0 ? Math.round(suggestedWithTax / 50) * 50 : 0;

  const activeTotal =
    currentContractTotal !== undefined && currentContractTotal > 0
      ? currentContractTotal
      : suggestedContractTotal;

  const expectedMarginAmount = activeTotal - totalProjectCost;
  const cashPct = Math.min(100, Math.max(0, Number(clientCashPercent) || 0));
  const clientCashAmount = Math.round((activeTotal * cashPct) / 100);
  const clientChecksAmount = Math.max(0, activeTotal - clientCashAmount);
  const checks = Math.max(0, Number(installmentsCount) || 0);
  const perCheckAmount = checks > 0 ? Number((clientChecksAmount / checks).toFixed(2)) : 0;

  // Steel + labor usually paid cash locally, plus cash-only equipment suppliers
  const totalCashOutlayNeeded = equipmentCashCost + accessoriesTotalCost + safeLabor;
  const liquidityGap = clientCashAmount - totalCashOutlayNeeded;

  void vatRatePercent;

  return {
    equipmentCashCost,
    equipmentChequeCost,
    equipmentTotalCost,
    accessoriesTotalCost,
    laborCost: safeLabor,
    totalProjectCost,
    suggestedContractTotal,
    expectedMarginAmount,
    clientCashAmount,
    clientChecksAmount,
    perCheckAmount,
    totalCashOutlayNeeded,
    liquidityGap,
  };
};

export const buildPaymentNotesFromSplit = (params: {
  cashPercent: number;
  cashAmount: number;
  checksAmount: number;
  installmentsCount: number;
  currencySymbol: string;
}): string => {
  const { cashPercent, cashAmount, checksAmount, installmentsCount, currencySymbol } = params;
  const pct = Math.min(100, Math.max(0, Math.round(cashPercent)));
  if (pct === 100 || checksAmount <= 0) {
    return `دفع نقدي (كاش) بنسبة 100% بإجمالي (${cashAmount.toLocaleString('en-US')} ${currencySymbol}) عند التوقيع والتسليم`;
  }
  const checks = Math.max(1, installmentsCount || 1);
  const perCheck = Math.round((checksAmount / checks) * 100) / 100;
  if (pct === 0) {
    return `دفع بالكامل بموجب (${checks}) شيكات بنكية شهرية بقيمة (${perCheck.toLocaleString('en-US')} ${currencySymbol}) لكل شيك`;
  }
  return `دفعة كاش ${pct}% (${cashAmount.toLocaleString('en-US')} ${currencySymbol}) عند التوقيع، والباقي ${100 - pct}% (${checksAmount.toLocaleString('en-US')} ${currencySymbol}) على ${checks} شيكات شهرية بقيمة ${perCheck.toLocaleString('en-US')} ${currencySymbol}/شيك`;
};

export const estimateSolarProduction = (
  solarKwp: number,
  currency: ContractCurrencyCode = 'ILS',
  ilsPerUsd = 3.65,
  ilsPerJod = 5.15,
  kwhTariffIls?: number
) => {
  // Average Peak Sun Hours in Palestine (Hebron / West Bank): ~5.1 kWh/kWp/day
  const kwp = Math.max(0, Number(solarKwp) || 0);
  const configuredTariff = loadLocalEnergySettings().defaultKwhPrice || 0.75;
  const tariff = Number(kwhTariffIls) > 0 ? Number(kwhTariffIls) : configuredTariff;
  const dailyKwh = Number((kwp * 5.1).toFixed(1));
  const monthlyKwh = Math.round(dailyKwh * 30);
  const annualKwh = Math.round(dailyKwh * 365);
  const monthlySavingsIls = monthlyKwh * tariff;
  const monthlySavings = Math.round(
    convertIlsToContractCurrency(monthlySavingsIls, currency, ilsPerUsd, ilsPerJod)
  );
  return { dailyKwh, monthlyKwh, annualKwh, monthlySavings };
};

export const DEFAULT_STEEL_COST_PER_PANEL_ILS = 120;

export const computeSmartContractPricing = (params: {
  panelCount: number;
  selectedWarehouseProducts?: ContractWarehouseProductLine[];
  steelMountingCost?: number;
  breakersAccessoriesCost?: number;
  additionalCosts?: number;
  paymentMethod?: 'cash' | 'cheques';
  priceMode?: 'auto' | 'manual';
  manualFinalPrice?: number;
  defaultProfitOverride?: number;
  currency?: ContractCurrencyCode;
  ilsPerUsd?: number;
  ilsPerJod?: number;
}): ContractSmartPricingResult => {
  const {
    panelCount,
    selectedWarehouseProducts = [],
    steelMountingCost,
    breakersAccessoriesCost = 0,
    additionalCosts = 0,
    paymentMethod = 'cash',
    priceMode = 'auto',
    manualFinalPrice = 0,
    defaultProfitOverride,
    currency = 'ILS',
    ilsPerUsd = 3.65,
    ilsPerJod = 5.15,
  } = params;

  const safePanels = Math.max(0, Math.round(Number(panelCount) || 0));
  const materialsCost = selectedWarehouseProducts.reduce(
    (sum, item) => sum + Math.max(0, Number(item.qty) || 0) * Math.max(0, Number(item.unitSellingPrice) || 0),
    0
  );
  const materialsPurchaseCost = selectedWarehouseProducts.reduce(
    (sum, item) => sum + Math.max(0, Number(item.qty) || 0) * Math.max(0, Number(item.unitCostPrice) || 0),
    0
  );
  const defaultSteelPerPanel = convertIlsToContractCurrency(
    DEFAULT_STEEL_COST_PER_PANEL_ILS,
    currency,
    ilsPerUsd,
    ilsPerJod
  );
  const defaultSteelTotal = Number((safePanels * defaultSteelPerPanel).toFixed(2));
  const safeSteel =
    steelMountingCost !== undefined && Number.isFinite(Number(steelMountingCost))
      ? Math.max(0, Number(steelMountingCost))
      : defaultSteelTotal;
  const safeBreakers = Math.max(0, Number(breakersAccessoriesCost) || 0);
  const safeAdditional = Math.max(0, Number(additionalCosts) || 0);

  const totalCost = Number((materialsCost + safeSteel + safeBreakers + safeAdditional).toFixed(2));

  const baseIlsProfit = paymentMethod === 'cheques' ? 15000 : 10000;
  const convertedDefaultProfit = Math.round(
    convertIlsToContractCurrency(baseIlsProfit, currency, ilsPerUsd, ilsPerJod)
  );
  const configuredProfit =
    defaultProfitOverride !== undefined && defaultProfitOverride >= 0
      ? Number(defaultProfitOverride)
      : convertedDefaultProfit;

  const autoCalculatedPrice = Number((totalCost + configuredProfit).toFixed(2));
  const finalPrice =
    priceMode === 'manual'
      ? Math.max(0, Number(manualFinalPrice) || 0)
      : autoCalculatedPrice;

  const netProfit = Number((finalPrice - totalCost).toFixed(2));
  const profitMarginPercent =
    finalPrice > 0 ? Number(((netProfit / finalPrice) * 100).toFixed(1)) : 0;

  return {
    panelCount: safePanels,
    materialsCost: Number(materialsCost.toFixed(2)),
    materialsPurchaseCost: Number(materialsPurchaseCost.toFixed(2)),
    steelMountingCost: safeSteel,
    breakersAccessoriesCost: safeBreakers,
    additionalCosts: safeAdditional,
    totalCost,
    profitValue: netProfit,
    paymentMethod,
    priceMode,
    autoCalculatedPrice,
    finalPrice,
    profitMarginPercent,
    netProfit,
  };
};

export const generateUniqueContractNumber = (
  existingContracts: Array<{ state?: { contractNumber?: string } }>,
  year = new Date().getFullYear()
): string => {
  const existingNumbers = new Set(
    existingContracts
      .map((c) => String(c.state?.contractNumber || '').trim().toUpperCase())
      .filter(Boolean)
  );
  let maxSeq = 100;
  existingNumbers.forEach((num) => {
    const match = /(\d{3,6})$/.exec(num);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > maxSeq) maxSeq = parsed;
    }
  });
  let seq = maxSeq + 1;
  let candidate = `RW-${year}-${seq}`;
  while (existingNumbers.has(candidate.toUpperCase())) {
    seq += 1;
    candidate = `RW-${year}-${seq}`;
  }
  return candidate;
};

export type ContractPaymentPreset = '100_upfront' | '50_50' | '40_40_20' | '30_40_30' | 'custom';

function addDaysToIso(baseIso: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(baseIso || '').trim());
  const d = match
    ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
    : new Date();
  if (Number.isNaN(d.getTime())) return new Date().toISOString().split('T')[0];
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split('T')[0];
}

export const buildContractPaymentSchedule = (params: {
  contractTotal: number;
  baseDateIso: string;
  preset: ContractPaymentPreset;
  customTemplates?: Array<{ title: string; percentage: number; dueDate?: string; offsetDays?: number }>;
  existingMilestones?: import('../types').ContractPaymentMilestone[];
}): import('../types').ContractPaymentMilestone[] => {
  const total = Math.max(0, Math.round((Number(params.contractTotal) || 0) * 100) / 100);
  const baseDate = params.baseDateIso || new Date().toISOString().split('T')[0];

  let templates: Array<{ title: string; percentage: number; dueDate: string }>;
  if (params.preset === '100_upfront') {
    templates = [{ title: 'دفعة كاملة عند التوقيع', percentage: 100, dueDate: baseDate }];
  } else if (params.preset === '50_50') {
    templates = [
      { title: 'الدفعة الأولى (عند التوقيع)', percentage: 50, dueDate: baseDate },
      { title: 'الدفعة النهائية (عند التسليم والتشغيل)', percentage: 50, dueDate: addDaysToIso(baseDate, 14) },
    ];
  } else if (params.preset === '40_40_20') {
    templates = [
      { title: 'دفعة أولى (توقيع العقد)', percentage: 40, dueDate: baseDate },
      { title: 'دفعة ثانية (توريد المعدات للموقع)', percentage: 40, dueDate: addDaysToIso(baseDate, 7) },
      { title: 'دفعة نهائية (التشغيل والاستلام)', percentage: 20, dueDate: addDaysToIso(baseDate, 15) },
    ];
  } else if (params.preset === '30_40_30') {
    templates = [
      { title: 'دفعة أولى (توقيع العقد)', percentage: 30, dueDate: baseDate },
      { title: 'دفعة ثانية (توريد المعدات)', percentage: 40, dueDate: addDaysToIso(baseDate, 7) },
      { title: 'دفعة نهائية (اكتمال التركيب والتشغيل)', percentage: 30, dueDate: addDaysToIso(baseDate, 15) },
    ];
  } else {
    const src: Array<{ title: string; percentage: number; dueDate?: string; offsetDays?: number }> =
      params.customTemplates && params.customTemplates.length > 0
        ? params.customTemplates
        : (params.existingMilestones || []).map((m, idx) => ({
            title: m.title || `دفعة ${idx + 1}`,
            percentage: Number(m.percentage) || 0,
            dueDate: m.dueDate || addDaysToIso(baseDate, idx * 14),
          }));
    templates =
      src.length > 0
        ? src.map((s, idx) => ({
            title: s.title || `دفعة ${idx + 1}`,
            percentage: Math.max(0, Number(s.percentage) || 0),
            dueDate: s.dueDate || addDaysToIso(baseDate, Number(s.offsetDays) || idx * 14),
          }))
        : [{ title: 'دفعة العقد', percentage: 100, dueDate: baseDate }];
  }

  let allocated = 0;
  return templates.map((tpl, idx) => {
    const isLast = idx === templates.length - 1;
    const rawAmount = Math.round(((total * tpl.percentage) / 100) * 100) / 100;
    const amount = isLast ? Math.max(0, Math.round((total - allocated) * 100) / 100) : rawAmount;
    allocated = Math.round((allocated + amount) * 100) / 100;
    const prevPaid = Math.min(amount, Math.max(0, Number(params.existingMilestones?.[idx]?.paidAmount) || 0));
    const status: import('../types').ContractMilestoneStatus =
      amount <= 0 || prevPaid >= amount - 0.01 ? 'paid' : prevPaid > 0 ? 'partial' : 'unpaid';
    return {
      id: params.existingMilestones?.[idx]?.id || `ms-${idx + 1}-${tpl.percentage}`,
      title: tpl.title,
      percentage: Number(tpl.percentage.toFixed(2)),
      amount,
      paidAmount: prevPaid,
      dueDate: tpl.dueDate,
      status,
    };
  });
};

export interface ContractPaymentSummary {
  contractTotal: number;
  totalScheduled: number;
  totalPercentage: number;
  paidAmount: number;
  remainingBalance: number;
  overdueAmount: number;
  overdueCount: number;
  milestones: import('../types').ContractPaymentMilestone[];
}

export const recalculateContractMilestonesAndSummary = (
  params: {
    contractTotal: number;
    paymentMilestones?: import('../types').ContractPaymentMilestone[];
    paymentHistory?: import('../types').ContractPaymentRecord[];
    downPayment?: number;
  },
  todayIso = new Date().toISOString().split('T')[0]
): ContractPaymentSummary => {
  const contractTotal = Math.max(0, Math.round((Number(params.contractTotal) || 0) * 100) / 100);
  const rawMilestones = params.paymentMilestones || [];
  const history = params.paymentHistory || [];

  const totalPaidFromHistory =
    history.length > 0
      ? Math.round(history.reduce((sum, p) => sum + Math.max(0, Number(p.amount) || 0), 0) * 100) / 100
      : Math.round(
          rawMilestones.reduce((sum, m) => sum + Math.max(0, Number(m.paidAmount) || 0), 0) * 100
        ) / 100;

  let unallocatedPool = 0;
  const allocatedByMilestoneId = new Map<string, number>();

  if (history.length > 0) {
    history.forEach((p) => {
      const amt = Math.max(0, Number(p.amount) || 0);
      if (p.milestoneId && rawMilestones.some((m) => m.id === p.milestoneId)) {
        allocatedByMilestoneId.set(
          p.milestoneId,
          (allocatedByMilestoneId.get(p.milestoneId) || 0) + amt
        );
      } else {
        unallocatedPool = Math.round((unallocatedPool + amt) * 100) / 100;
      }
    });
  } else {
    rawMilestones.forEach((m) => {
      allocatedByMilestoneId.set(m.id, Math.max(0, Number(m.paidAmount) || 0));
    });
  }

  let overdueAmount = 0;
  let overdueCount = 0;

  const milestones: import('../types').ContractPaymentMilestone[] = rawMilestones.map((m) => {
    const dueAmt = Math.max(0, Math.round((Number(m.amount) || 0) * 100) / 100);
    let paidAmt = Math.min(dueAmt, Math.round((allocatedByMilestoneId.get(m.id) || 0) * 100) / 100);
    if (unallocatedPool > 0 && paidAmt < dueAmt) {
      const apply = Math.min(dueAmt - paidAmt, unallocatedPool);
      paidAmt = Math.round((paidAmt + apply) * 100) / 100;
      unallocatedPool = Math.round((unallocatedPool - apply) * 100) / 100;
    }
    const remainingForMilestone = Math.max(0, Math.round((dueAmt - paidAmt) * 100) / 100);
    const isOverdue = remainingForMilestone > 0.01 && Boolean(m.dueDate) && m.dueDate < todayIso;
    if (isOverdue) {
      overdueAmount = Math.round((overdueAmount + remainingForMilestone) * 100) / 100;
      overdueCount += 1;
    }
    const status: import('../types').ContractMilestoneStatus =
      dueAmt <= 0 || remainingForMilestone <= 0.01
        ? 'paid'
        : isOverdue
          ? 'overdue'
          : paidAmt > 0
            ? 'partial'
            : 'unpaid';
    return {
      ...m,
      amount: dueAmt,
      paidAmount: paidAmt,
      status,
    };
  });

  const paidAmount = Math.min(
    contractTotal,
    totalPaidFromHistory > 0
      ? totalPaidFromHistory
      : milestones.length === 0
        ? Math.max(0, Number(params.downPayment) || 0)
        : 0
  );
  const remainingBalance = Math.max(0, Math.round((contractTotal - paidAmount) * 100) / 100);
  const totalScheduled = Math.round(milestones.reduce((s, m) => s + m.amount, 0) * 100) / 100;
  const totalPercentage = Math.round(milestones.reduce((s, m) => s + (Number(m.percentage) || 0), 0) * 100) / 100;

  return {
    contractTotal,
    totalScheduled,
    totalPercentage,
    paidAmount,
    remainingBalance,
    overdueAmount,
    overdueCount,
    milestones,
  };
};

