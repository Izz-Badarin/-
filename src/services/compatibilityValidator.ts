import {
  EnergySettings,
  OfferValidationIssue,
  OfferValidationReport,
  Product,
  QuotationComparisonOffer,
  ValidationSeverity,
} from '../types';
import { getProductAvailability } from './inventoryReservation';
import { getEffectiveProductSpecs } from './productSpecsMigration';
import {
  normalizeOfferBatteries,
  normalizeOfferInverters,
  normalizeOfferPanels,
  resolveProductByIdOrName,
} from './quotationWorkflow';

export function validateSolarOfferConfiguration(
  offer: QuotationComparisonOffer,
  products: Product[] = [],
  energySettings?: EnergySettings,
  reservedByProductId: Record<string, number> = {}
): OfferValidationReport {
  const issues: OfferValidationIssue[] = [];
  const panelEntries = normalizeOfferPanels(offer);
  const inverterEntries = normalizeOfferInverters(offer);
  const batMeta = normalizeOfferBatteries(offer);

  const totalInverterKw = Number(
    inverterEntries
      .reduce((s, inv) => s + Math.max(0, inv.quantity) * Math.max(0, inv.powerKw), 0)
      .toFixed(2)
  ) || Math.max(0, Number(offer.inverterPowerKw) || 0);

  const totalPanelCount = panelEntries.reduce((s, p) => s + Math.max(0, p.quantity), 0);
  const totalPvKwp =
    totalPanelCount > 0
      ? Number(
          (
            panelEntries.reduce((s, p) => s + Math.max(0, p.quantity) * Math.max(50, p.powerW), 0) /
            1000
          ).toFixed(2)
        )
      : Math.max(0, Number(offer.capacityKw) || 0);

  const totalBatteryKwh = batMeta.totalKwh;
  const dcAcRatio =
    totalInverterKw > 0 ? Number((totalPvKwp / totalInverterKw).toFixed(2)) : 0;

  // Resolve primary inverter product & specs
  const inverterProductsResolved = inverterEntries.map((entry) => ({
    entry,
    product: entry.productId ? resolveProductByIdOrName(products, entry.productId) : undefined,
  }));

  // 1. Topology & Battery Voltage compatibility
  if (offer.systemType === 'On-Grid' && batMeta.totalUnits > 0 && offer.batteryType !== 'None') {
    issues.push({
      id: 'val-ongrid-bat',
      severity: 'invalid',
      code: 'topology_mismatch',
      component: 'batteries',
      messageAr: 'نظام On-Grid لا يستخدم بطاريات تخزين — غيّر نوع النظام إلى Hybrid أو احذف البطاريات.',
      messageEn: 'On-Grid configuration cannot include a battery bank. Switch to Hybrid or remove batteries.',
    });
  }

  const batteryProductsResolved =
    offer.batteryType === 'None'
      ? []
      : batMeta.entries.map((entry) => ({
          entry,
          product: entry.productId ? resolveProductByIdOrName(products, entry.productId) : undefined,
        }));

  let hasAnyHvBattery = false;
  let requiresExternalBms = false;

  for (const { entry, product } of batteryProductsResolved) {
    const specs = product ? getEffectiveProductSpecs(product) : undefined;
    const batClass =
      specs?.batteryVoltageClass ||
      (entry.type === 'High Voltage' ? 'HV' : 'LV');
    if (batClass === 'HV') hasAnyHvBattery = true;
    if (specs?.bmsRequired) requiresExternalBms = true;
  }

  for (const { entry, product } of inverterProductsResolved) {
    if (!product) {
      if (inverterEntries.length > 0) {
        issues.push({
          id: `val-inv-unverified-${entry.id}`,
          severity: 'unverified',
          code: 'missing_specs',
          component: 'inverter',
          messageAr: `العاكس "${[entry.brand, entry.model].filter(Boolean).join(' ')}" غير مرتبط بصنف مخزون موثق المواصفات.`,
          messageEn: `Inverter "${[entry.brand, entry.model].filter(Boolean).join(' ')}" is not linked to a verified inventory specification.`,
        });
      }
      continue;
    }

    const invSpecs = getEffectiveProductSpecs(product);

    if (
      invSpecs.supportedSystemTypes &&
      invSpecs.supportedSystemTypes.length > 0 &&
      !invSpecs.supportedSystemTypes.includes(offer.systemType)
    ) {
      issues.push({
        id: `val-topo-${entry.id}`,
        severity: 'warning',
        code: 'topology_mismatch',
        component: 'inverter',
        productId: product.id,
        messageAr: `العاكس ${product.name} مصنف لأنظمة (${invSpecs.supportedSystemTypes.join(' / ')}) وليس ${offer.systemType}.`,
        messageEn: `Inverter ${product.name} is rated for ${invSpecs.supportedSystemTypes.join('/')} rather than ${offer.systemType}.`,
      });
    }

    if (batteryProductsResolved.length > 0) {
      const supBat = invSpecs.supportedBatteryVoltage;
      if (!supBat) {
        issues.push({
          id: `val-batv-unverified-${entry.id}`,
          severity: 'unverified',
          code: 'missing_specs',
          component: 'batteries',
          productId: product.id,
          messageAr: `فولتية البطاريات المدعومة غير موثقة للعاكس ${product.name} (يرجى استكمالها من المخزون).`,
          messageEn: `Supported battery voltage is unverified for ${product.name}.`,
        });
      } else if (supBat === 'None') {
        issues.push({
          id: `val-batv-none-${entry.id}`,
          severity: 'invalid',
          code: 'battery_voltage_mismatch',
          component: 'batteries',
          productId: product.id,
          messageAr: `العاكس ${product.name} مخصص لأنظمة On-Grid ولا يدعم توصيل بطاريات.`,
          messageEn: `Inverter ${product.name} does not support battery connections.`,
        });
      } else if (supBat !== 'Any') {
        for (const { entry: batEntry, product: batProd } of batteryProductsResolved) {
          const batSpecs = batProd ? getEffectiveProductSpecs(batProd) : undefined;
          const batClass =
            batSpecs?.batteryVoltageClass ||
            (batEntry.type === 'High Voltage' ? 'HV' : 'LV');
          if (batClass !== supBat) {
            issues.push({
              id: `val-batv-mismatch-${entry.id}-${batEntry.id}`,
              severity: 'invalid',
              code: 'battery_voltage_mismatch',
              component: 'batteries',
              productId: batProd?.id || product.id,
              messageAr: `عدم توافق فولتية البطاريات: العاكس يتطلب بطاريات ${supBat} بينما البطارية المختارة ${batClass} (${batEntry.brand || ''} ${batEntry.model}).`,
              messageEn: `Battery voltage mismatch: inverter requires ${supBat} batteries, selected ${batClass}.`,
            });
          }
        }
      }
    }
  }

  // 2. BMS requirement for HV batteries
  if ((hasAnyHvBattery || requiresExternalBms) && Math.max(0, Number(offer.bmsCount) || 0) < 1) {
    issues.push({
      id: 'val-bms-missing',
      severity: 'invalid',
      code: 'bms_required_missing',
      component: 'batteries',
      messageAr: 'بطاريات High Voltage المختارة تتطلب وحدة تحكم BMS خارجية (الكمية الحالية = 0).',
      messageEn: 'Selected High Voltage batteries require an external BMS unit (current qty = 0).',
    });
  }

  // 3. Multi-inverter parallel check
  const totalInverterUnits = inverterEntries.reduce((s, inv) => s + Math.max(0, inv.quantity), 0);
  if (totalInverterUnits > 1) {
    for (const { entry, product } of inverterProductsResolved) {
      if (!product) continue;
      const invSpecs = getEffectiveProductSpecs(product);
      if (invSpecs.parallelSupported === false) {
        issues.push({
          id: `val-parallel-no-${entry.id}`,
          severity: 'invalid',
          code: 'parallel_not_supported',
          component: 'inverter',
          productId: product.id,
          messageAr: `العاكس ${product.name} لا يدعم الربط على التوازي (${totalInverterUnits} وحدات).`,
          messageEn: `Inverter ${product.name} does not support parallel operation.`,
        });
      } else if (
        typeof invSpecs.maxParallelUnits === 'number' &&
        invSpecs.maxParallelUnits > 0 &&
        totalInverterUnits > invSpecs.maxParallelUnits
      ) {
        issues.push({
          id: `val-parallel-max-${entry.id}`,
          severity: 'invalid',
          code: 'parallel_limit_exceeded',
          component: 'inverter',
          productId: product.id,
          messageAr: `تجاوز حد التوازي للعاكس ${product.name}: العدد ${totalInverterUnits} يتعدى الحد (${invSpecs.maxParallelUnits}).`,
          messageEn: `Parallel limit exceeded for ${product.name}: ${totalInverterUnits} > max ${invSpecs.maxParallelUnits}.`,
        });
      } else if (invSpecs.parallelSupported === undefined) {
        issues.push({
          id: `val-parallel-unverified-${entry.id}`,
          severity: 'unverified',
          code: 'missing_specs',
          component: 'inverter',
          productId: product.id,
          messageAr: `دعم الربط المتوازي (${totalInverterUnits} وحدات) غير موثق للعاكس ${product.name}.`,
          messageEn: `Parallel support for ${totalInverterUnits} units is unverified on ${product.name}.`,
        });
      }
    }
  }

  // 4. PV Voc vs Max PV Voltage check (explicit specs only)
  if (totalPanelCount > 0 && inverterEntries.length > 0) {
    const primaryInvProd = inverterProductsResolved[0]?.product;
    const primaryPanelProd = panelEntries[0]?.productId
      ? resolveProductByIdOrName(products, panelEntries[0].productId)
      : undefined;
    const invSpecs = primaryInvProd ? getEffectiveProductSpecs(primaryInvProd) : undefined;
    const panSpecs = primaryPanelProd ? getEffectiveProductSpecs(primaryPanelProd) : undefined;

    if (panSpecs?.voc && invSpecs?.maxPvVoltage) {
      const totalMppt = Math.max(
        1,
        inverterEntries.reduce((sum, inv, idx) => {
          const prod = inverterProductsResolved[idx]?.product;
          const sp = prod ? getEffectiveProductSpecs(prod) : undefined;
          return sum + Math.max(1, sp?.mpptCount || 2) * Math.max(1, inv.quantity);
        }, 0)
      );
      // Assume at most 2 parallel strings per MPPT for safety check of minimum panels per string
      const minPanelsPerString = Math.ceil(totalPanelCount / (totalMppt * 2));
      const estimatedMinStringVoc = Number((minPanelsPerString * panSpecs.voc).toFixed(1));
      if (estimatedMinStringVoc > invSpecs.maxPvVoltage) {
        issues.push({
          id: 'val-pv-voc-exceeded',
          severity: 'invalid',
          code: 'mppt_voltage_exceeded',
          component: 'panels',
          productId: primaryInvProd?.id,
          messageAr: `تجاوز فولتية الدخل DC: أقل سلسلة تقديرية (${minPanelsPerString} ألواح × ${panSpecs.voc}V = ${estimatedMinStringVoc}V) تتجاوز حد العاكس (${invSpecs.maxPvVoltage}V).`,
          messageEn: `Estimated string Voc (${estimatedMinStringVoc}V) exceeds inverter max PV voltage (${invSpecs.maxPvVoltage}V).`,
        });
      }
    } else {
      issues.push({
        id: 'val-pv-voc-unverified',
        severity: 'unverified',
        code: 'missing_specs',
        component: 'panels',
        messageAr: 'فولتية الألواح Voc أو حد فولتية العاكس (Max PV V) غير مكتملين في المخزون للتحقق التلقائي من السلاسل.',
        messageEn: 'Panel Voc or Inverter Max PV Voltage specs are incomplete for string verification.',
      });
    }
  }

  // 5. DC/AC Ratio check against configured preset rules
  if (totalInverterKw > 0 && totalPvKwp > 0) {
    const targetKw = offer.presetSourceCapacityKw || totalInverterKw;
    const matchedRule = energySettings?.presetRules?.capacities?.find(
      (r) => Math.abs(r.capacityKw - targetKw) < 1
    );
    const minRatio = matchedRule?.minDcAcRatio ?? 0.75;
    const maxRatio = matchedRule?.maxDcAcRatio ?? 1.45;
    if (dcAcRatio < minRatio * 0.75 || dcAcRatio > maxRatio * 1.15) {
      issues.push({
        id: 'val-dcac-invalid',
        severity: 'invalid',
        code: 'dc_ac_ratio_out_of_range',
        component: 'panels',
        messageAr: `نسبة DC/AC (${dcAcRatio}) خارج النطاق الهندسي المسموح (${minRatio} – ${maxRatio}).`,
        messageEn: `DC/AC ratio (${dcAcRatio}) is critically outside allowed range (${minRatio} – ${maxRatio}).`,
      });
    } else if (dcAcRatio < minRatio || dcAcRatio > maxRatio) {
      issues.push({
        id: 'val-dcac-warn',
        severity: 'warning',
        code: 'dc_ac_ratio_out_of_range',
        component: 'panels',
        messageAr: `تنبيه تحجيم DC/AC (${dcAcRatio}) خارج النطاق الموصى به (${minRatio} – ${maxRatio}).`,
        messageEn: `DC/AC ratio (${dcAcRatio}) is outside recommended range (${minRatio} – ${maxRatio}).`,
      });
    }
  }

  // 6. Stock availability & inactive check
  const requiredByProduct: Record<string, { qty: number; component: OfferValidationIssue['component'] }> = {};
  const addReq = (pid: string | undefined, qty: number, component: OfferValidationIssue['component']) => {
    if (!pid || qty <= 0) return;
    if (!requiredByProduct[pid]) {
      requiredByProduct[pid] = { qty: 0, component };
    }
    requiredByProduct[pid].qty += qty;
  };

  panelEntries.forEach((p) => addReq(p.productId, p.quantity, 'panels'));
  inverterEntries.forEach((inv) => addReq(inv.productId, inv.quantity, 'inverter'));
  if (offer.batteryType !== 'None') {
    batMeta.entries.forEach((b) => addReq(b.productId, b.quantity, 'batteries'));
  }
  if ((offer.bmsCount || 0) > 0) addReq('mts-bat-bms-hv', Number(offer.bmsCount) || 0, 'batteries');
  if ((offer.cabinetCount || 0) > 0) addReq('mts-bat-cab-lvtopsun', Number(offer.cabinetCount) || 0, 'batteries');
  (offer.customExtraItems || []).forEach((it) => addReq(it.productId, it.quantity, 'bos'));

  let hasStockShortage = false;
  for (const [productId, { qty, component }] of Object.entries(requiredByProduct)) {
    const prod = resolveProductByIdOrName(products, productId);
    if (!prod) continue;
    if (prod.active === false) {
      issues.push({
        id: `val-inactive-${productId}`,
        severity: 'warning',
        code: 'inactive_product',
        component,
        productId: prod.id,
        messageAr: `الصنف «${prod.name}» غير نشط حالياً في المستودع.`,
        messageEn: `Product "${prod.name}" is marked inactive in inventory.`,
      });
    }
    const avail = getProductAvailability(prod, reservedByProductId);
    if (qty > avail.availableQty) {
      hasStockShortage = true;
      issues.push({
        id: `val-stock-${productId}`,
        severity: 'warning',
        code: 'insufficient_stock',
        component,
        productId: prod.id,
        messageAr: `نقص مخزون: «${prod.name}» المطلوب ${qty} والمتاح للبيع ${avail.availableQty} (محجوز ${avail.reservedQty}).`,
        messageEn: `Insufficient stock for "${prod.name}": required ${qty}, available ${avail.availableQty}.`,
      });
    }
  }

  // 7. Minimum selling price guard
  if (
    typeof offer.minSellingPriceIls === 'number' &&
    offer.minSellingPriceIls > 0 &&
    offer.finalPriceIls > 0 &&
    offer.finalPriceIls < offer.minSellingPriceIls
  ) {
    issues.push({
      id: 'val-min-price',
      severity: 'warning',
      code: 'below_min_price',
      component: 'pricing',
      messageAr: `السعر النهائي (${offer.finalPriceIls} ₪) أقل من الحد الأدنى المعتمد (${offer.minSellingPriceIls} ₪).`,
      messageEn: `Final price (${offer.finalPriceIls} ILS) is below minimum selling floor (${offer.minSellingPriceIls} ILS).`,
    });
  }

  let status: ValidationSeverity = 'valid';
  if (issues.some((i) => i.severity === 'invalid')) {
    status = 'invalid';
  } else if (issues.some((i) => i.severity === 'warning')) {
    status = 'warning';
  } else if (issues.some((i) => i.severity === 'unverified')) {
    status = 'unverified';
  }

  return {
    status,
    issues,
    dcAcRatio,
    totalInverterKw,
    totalPvKwp,
    totalBatteryKwh,
    hasStockShortage,
    checkedAtIso: new Date().toISOString(),
  };
}
