import { QuotationComparisonOffer } from '../types';
import {
  normalizeOfferBatteries,
  normalizeOfferInverters,
  normalizeOfferPanels,
} from './quotationWorkflow';

export interface GeneratedSystemNames {
  ar: string;
  en: string;
}

export function generateTechnicalSystemName(
  offer: Partial<QuotationComparisonOffer>
): GeneratedSystemNames {
  const inverters = normalizeOfferInverters(offer);
  const panels = normalizeOfferPanels(offer);
  const batMeta = normalizeOfferBatteries(offer);

  const totalInvKw =
    inverters.length > 0
      ? Number(inverters.reduce((s, inv) => s + Math.max(0, inv.quantity) * Math.max(0, inv.powerKw), 0).toFixed(2))
      : Math.max(0, Number(offer.inverterPowerKw || offer.capacityKw) || 0);

  const totalPanelCount = panels.reduce((s, p) => s + Math.max(0, p.quantity), 0);
  const totalPvKwp =
    totalPanelCount > 0
      ? Number(
          (
            panels.reduce((s, p) => s + Math.max(0, p.quantity) * Math.max(50, p.powerW), 0) /
            1000
          ).toFixed(2)
        )
      : Math.max(0, Number(offer.capacityKw) || 0);

  const topology = offer.systemType || 'Hybrid';
  const topologyAr =
    topology === 'On-Grid'
      ? 'أون-جريد'
      : topology === 'Off-Grid'
        ? 'أوف-جريد'
        : 'هجين';
  const topologyEn = topology;

  const phase = offer.phaseType || '1-Phase';
  const phaseAr = phase === '3-Phase' ? '3 فاز' : '1 فاز';
  const phaseEn = phase;

  const primaryInv = inverters[0];
  const invBrand = primaryInv?.brand || offer.inverterBrand || '';
  const invKwText = totalInvKw > 0 ? `${totalInvKw}kW` : '';
  const invHeadAr = [invBrand, invKwText].filter(Boolean).join(' ') || 'انفيرتر';
  const invHeadEn = [invBrand, invKwText].filter(Boolean).join(' ') || 'Inverter';

  const pvTextAr =
    totalPvKwp > 0
      ? `ألواح ${totalPvKwp} kWp${totalPanelCount > 0 ? ` (${totalPanelCount} لوح)` : ''}`
      : 'بدون ألواح';
  const pvTextEn =
    totalPvKwp > 0
      ? `${totalPvKwp} kWp PV${totalPanelCount > 0 ? ` (${totalPanelCount} panels)` : ''}`
      : 'No PV';

  const isNoBat = offer.batteryType === 'None' || batMeta.totalKwh <= 0;
  const batTextAr = isNoBat ? 'بدون بطاريات' : `تخزين ${batMeta.qtyCapTextAr}`;
  const batTextEn = isNoBat ? 'No Batteries' : `Storage ${batMeta.qtyCapTextEn}`;

  const ar = `نظام ${topologyAr} ${invHeadAr} (${phaseAr}) · ${pvTextAr} · ${batTextAr}`;
  const en = `${topologyEn} ${invHeadEn} (${phaseEn}) · ${pvTextEn} · ${batTextEn}`;

  return { ar, en };
}

export function syncOfferNames(
  offer: QuotationComparisonOffer,
  lang: 'ar' | 'en' = 'ar'
): QuotationComparisonOffer {
  const { ar, en } = generateTechnicalSystemName(offer);
  const technicalDefault = lang === 'en' ? en : ar;
  const commercialName = offer.isCommercialNameCustom
    ? (offer.commercialName || offer.title || technicalDefault)
    : technicalDefault;

  return {
    ...offer,
    technicalName: ar,
    technicalNameEn: en,
    commercialName,
    title: commercialName,
  };
}

export function restoreOfferTechnicalName(
  offer: QuotationComparisonOffer,
  lang: 'ar' | 'en' = 'ar'
): QuotationComparisonOffer {
  const { ar, en } = generateTechnicalSystemName(offer);
  const technicalDefault = lang === 'en' ? en : ar;
  return {
    ...offer,
    technicalName: ar,
    technicalNameEn: en,
    commercialName: technicalDefault,
    isCommercialNameCustom: false,
    title: technicalDefault,
  };
}
