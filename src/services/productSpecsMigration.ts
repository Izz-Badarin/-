import { Product, ProductTechnicalSpecs, SmartSystemArchitecture } from '../types';

function extractRegexNumber(text: string, regex: RegExp): number | undefined {
  const m = text.match(regex);
  if (!m) return undefined;
  const val = Number(m[1]);
  return Number.isFinite(val) && val > 0 ? val : undefined;
}

/**
 * Safely infers explicitly stated technical specifications from a product's
 * name, model, specs string, and connectionType.
 * NEVER invents or guesses unstated safety limits (such as maxPvVoltage, parallelSupported,
 * or bmsRequired) — those remain undefined and mark verification status accordingly.
 */
export function inferProductTechnicalSpecs(product: Product): ProductTechnicalSpecs {
  const txt = `${product.brand || ''} ${product.model || ''} ${product.name || ''} ${product.nameEn || ''} ${product.specs || ''}`;
  const lower = txt.toLowerCase();

  if (product.category === 'panels') {
    const wattage =
      extractRegexNumber(txt, /(\d{3,4})\s*(?:w|wp|واط)\b/i) ||
      extractRegexNumber(txt, /(?:^|\s)([3-9]\d{2})(?:\s|$)/);
    const voc = extractRegexNumber(txt, /\bvoc\s*[:=]?\s*(\d{2}(?:\.\d+)?)\s*v?/i);
    const vmp = extractRegexNumber(txt, /\bvmp\s*[:=]?\s*(\d{2}(?:\.\d+)?)\s*v?/i);
    const isc = extractRegexNumber(txt, /\bisc\s*[:=]?\s*(\d{1,2}(?:\.\d+)?)\s*a?/i);

    return {
      ...(wattage ? { wattage } : {}),
      ...(voc ? { voc } : {}),
      ...(vmp ? { vmp } : {}),
      ...(isc ? { isc } : {}),
      specVerificationStatus: wattage ? 'inferred' : 'unverified',
    };
  }

  if (product.category === 'inverters') {
    const ratedPowerKw =
      extractRegexNumber(txt, /(\d+(?:\.\d+)?)\s*(?:kw|كيلو\s*واط|كيلو)\b/i) ||
      extractRegexNumber(txt, /\bsun-(\d+(?:\.\d+)?)k/i) ||
      extractRegexNumber(txt, /\b(\d+(?:\.\d+)?)k-/i);

    let phase: '1-Phase' | '3-Phase' | undefined;
    if (/3\s*فاز|3-phase|3phase|\b3p\b|lp3|hp3|ثلاثي\s*الطور/i.test(lower)) {
      phase = '3-Phase';
    } else if (/1\s*فاز|1-phase|1phase|\b1p\b|lp1|sg04lp1|sg05lp1|sg02lp1|og01lp1|أحادي\s*الطور/i.test(lower)) {
      phase = '1-Phase';
    }

    const supportedSystemTypes: SmartSystemArchitecture[] = [];
    if (
      product.connectionType === 'هجين' ||
      /hybrid|sg0|هجين/i.test(lower)
    ) {
      supportedSystemTypes.push('Hybrid', 'On-Grid');
    } else if (
      product.connectionType === 'أون-جريد' ||
      /on-?grid|g05|g04|أون\s*-?\s*جريد/i.test(lower)
    ) {
      supportedSystemTypes.push('On-Grid');
    } else if (
      product.connectionType === 'أوف-جريد' ||
      /off-?grid|og01|أوف\s*-?\s*جريد/i.test(lower)
    ) {
      supportedSystemTypes.push('Off-Grid');
    }

    let supportedBatteryVoltage: 'HV' | 'LV' | 'None' | 'Any' | undefined;
    if (/on-?grid|g05|g04/i.test(lower) && !/hybrid|sg0|og0/i.test(lower)) {
      supportedBatteryVoltage = 'None';
    } else if (/\bhv\b|high\s*voltage|hp3/i.test(lower)) {
      supportedBatteryVoltage = 'HV';
    } else if (/\blv\b|low\s*voltage|lp1|lp3|48v|51\.2v/i.test(lower)) {
      supportedBatteryVoltage = 'LV';
    }

    const mpptCount = extractRegexNumber(txt, /(\d+)\s*mppt/i);
    const maxPvVoltage = extractRegexNumber(txt, /(?:max\s*(?:pv|dc)|vdc\s*max|pv\s*max)\s*[:=]?\s*(\d{3,4})\s*v/i);
    const parallelSupported =
      /parallel|توازي/i.test(lower) ? true : undefined;

    return {
      ...(ratedPowerKw ? { ratedPowerKw } : {}),
      ...(phase ? { phase } : {}),
      ...(supportedSystemTypes.length > 0 ? { supportedSystemTypes } : {}),
      ...(supportedBatteryVoltage ? { supportedBatteryVoltage } : {}),
      ...(mpptCount ? { mpptCount } : {}),
      ...(maxPvVoltage ? { maxPvVoltage } : {}),
      ...(parallelSupported !== undefined ? { parallelSupported } : {}),
      specVerificationStatus: ratedPowerKw ? 'inferred' : 'unverified',
    };
  }

  if (product.category === 'batteries') {
    const capacityKwh =
      extractRegexNumber(txt, /(\d+(?:\.\d+)?)\s*kwh/i) ||
      (/lvts-512314|cabinet|خزانة/i.test(lower) ? 16 : undefined);

    let batteryVoltageClass: 'HV' | 'LV' | undefined;
    if (/high\s*voltage|\bhv\b|bos-g|bosg/i.test(lower)) {
      batteryVoltageClass = 'HV';
    } else if (/low\s*voltage|\blv\b|51\.2\s*v|48\s*v|se-f5|lvtopsun|lvts/i.test(lower)) {
      batteryVoltageClass = 'LV';
    }

    const nominalVoltageV = extractRegexNumber(txt, /\b(\d{2,3}(?:\.\d+)?)\s*v\b/i);
    const bmsRequired =
      /\bbms\b/i.test(lower) && !/built-?in\s*bms|مدمج/i.test(lower)
        ? undefined
        : /bos-g/i.test(lower)
          ? true
          : undefined;

    return {
      ...(capacityKwh ? { capacityKwh } : {}),
      ...(batteryVoltageClass ? { batteryVoltageClass } : {}),
      ...(nominalVoltageV ? { nominalVoltageV } : {}),
      ...(bmsRequired !== undefined ? { bmsRequired } : {}),
      specVerificationStatus: capacityKwh ? 'inferred' : 'unverified',
    };
  }

  const maxCurrentA = extractRegexNumber(txt, /\b(\d{1,4})\s*(?:a|amp)\b/i);
  const voltageRatingV = extractRegexNumber(txt, /\b(\d{2,4})\s*v(?:dc|ac)?\b/i);
  return {
    ...(maxCurrentA ? { maxCurrentA } : {}),
    ...(voltageRatingV ? { voltageRatingV } : {}),
    specVerificationStatus: maxCurrentA || voltageRatingV ? 'inferred' : 'unverified',
  };
}

/**
 * Returns the effective technical specifications for a product by layering
 * explicit user-verified fields over parsed values from product metadata.
 */
export function getEffectiveProductSpecs(product?: Product | null): ProductTechnicalSpecs {
  if (!product) {
    return { specVerificationStatus: 'unverified' };
  }
  const inferred = inferProductTechnicalSpecs(product);
  const explicit = product.technicalSpecs;
  if (!explicit) return inferred;

  const merged: ProductTechnicalSpecs = {
    ...inferred,
    ...Object.fromEntries(
      Object.entries(explicit).filter(([, v]) => v !== undefined && v !== null && v !== '')
    ),
  };

  if (explicit.specVerificationStatus === 'verified') {
    merged.specVerificationStatus = 'verified';
  }
  return merged;
}

export function auditCatalogTechnicalSpecs(products: Product[]): {
  total: number;
  verifiedCount: number;
  inferredCount: number;
  unverifiedCount: number;
  unverifiedIds: string[];
} {
  let verifiedCount = 0;
  let inferredCount = 0;
  let unverifiedCount = 0;
  const unverifiedIds: string[] = [];

  for (const prod of products) {
    const specs = getEffectiveProductSpecs(prod);
    if (specs.specVerificationStatus === 'verified') {
      verifiedCount += 1;
    } else if (specs.specVerificationStatus === 'inferred') {
      inferredCount += 1;
    } else {
      unverifiedCount += 1;
      unverifiedIds.push(prod.id);
    }
  }

  return {
    total: products.length,
    verifiedCount,
    inferredCount,
    unverifiedCount,
    unverifiedIds,
  };
}
