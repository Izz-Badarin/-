import React from 'react';
import { AppSettings, ContractCurrencyCode, Product, QuotationItem, QuotationTemplateType, SavedQuotation } from '../../types';
import {
  computeGroupFinancials,
  computeItemLineFinancials,
  computeSolarArrayKwp,
  convertIlsCurrencyAmount,
  DEFAULT_KWH_TARIFF_ILS,
  DEFAULT_QUOTATION_NOTES,
  estimateMonthlyKwhFromPanels,
  getQuotationExpiryDate,
  hasLegacyServiceItems,
  normalizeOfferBatteries,
  normalizeOfferInverters,
  normalizeOfferPanels,
  recalculateSolarOption,
  resolveQuotationFinancials,
  sanitizeQuotationNotes,
  summarizeQuotationSystem,
  sumQuotationExtraCharges,
} from '../../services/quotationWorkflow';
import { CONTRACT_CURRENCY_META } from '../../mockData';
import { RawafidLogo } from '../RawafidLogo';

interface QuotationOfficialReportSheetProps {
  quotation: SavedQuotation;
  products: Product[];
  settings: AppSettings;
  formatMoney: (ils: number) => string;
  vatRate: number;
}

const MONTH_LABELS_AR = [
  'ك2',
  'شباط',
  'آذار',
  'نيسان',
  'أيار',
  'حزيران',
  'تموز',
  'آب',
  'أيلول',
  'ت1',
  'ت2',
  'ك1',
];

const MONTH_LABELS_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

// Seasonal solar irradiance curve normalized around 1.00 average (Levant climate)
const MONTHLY_IRRADIANCE_FACTORS = [
  0.64, 0.72, 0.9, 1.04, 1.18, 1.27, 1.3, 1.23, 1.08, 0.92, 0.73, 0.59,
];

function parseNotesList(rawNotes: string | undefined): string[] {
  const cleaned =
    rawNotes === undefined ? DEFAULT_QUOTATION_NOTES : sanitizeQuotationNotes(rawNotes);
  if (!cleaned) return [];
  return cleaned
    .split(/\n+|•/)
    .map((line) => line.replace(/^[-*\d.)\s]+/, '').trim())
    .filter(Boolean);
}

function getDefaultWarranty(item: QuotationItem): string {
  if (item.warranty && item.warranty.trim()) return item.warranty.trim();
  const n = `${item.name} ${item.description || ''}`.toLowerCase();
  if (/لوح|ألواح|jinko|longi|trina|panel/i.test(n)) return '12 سنة مصنعية + 25 سنة كفالة إنتاج';
  if (/انفيرتر|إنفيرتر|انفرتر|عاكس|inverter|deye/i.test(n)) return '5 سنوات على الانفيرتر';
  if (/بطاري|ليثيوم|battery|bess/i.test(n)) return '5 سنوات للبطارية';
  if (/هيكل|هياكل|حديد|mounting/i.test(n)) return '5 سنوات ضد التآكل';
  if (/قاطع|قواطع|حماية|كابل|كابلات|spd|breakers/i.test(n)) return '5 سنوات استبدال';
  if (/تركيب|مهندس|عمال|تشغيل/i.test(n)) return 'كفالة تركيب وتشغيل';
  return 'حسب مواصفات الوكيل المعتمد';
}

function getDefaultDescription(item: QuotationItem): string {
  if (item.description && item.description.trim()) return item.description.trim();
  return '';
}

function summarizeWarranties(items: QuotationItem[]): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  items.forEach((it) => {
    const w = getDefaultWarranty(it);
    if (!seen.has(w)) {
      seen.add(w);
      parts.push(w);
    }
  });
  if (parts.length === 0) return 'كفالة شاملة حسب مواصفات الوكيل المعتمد';
  return parts.slice(0, 3).join(' · ');
}

function chunkItems(items: QuotationItem[], firstChunkSize: number, nextChunkSize: number): QuotationItem[][] {
  if (items.length <= firstChunkSize) return [items];
  const pages: QuotationItem[][] = [];
  pages.push(items.slice(0, firstChunkSize));
  let idx = firstChunkSize;
  while (idx < items.length) {
    pages.push(items.slice(idx, idx + nextChunkSize));
    idx += nextChunkSize;
  }
  return pages;
}

export const QuotationOfficialReportSheet: React.FC<QuotationOfficialReportSheetProps> = ({
  quotation,
  products,
  settings,
  formatMoney,
  vatRate,
}) => {
  const isEn = quotation.documentLang === 'en';
  const docDir: 'rtl' | 'ltr' = isEn ? 'ltr' : 'rtl';
  const alignStart = isEn ? 'left' : 'right';
  const alignEnd = isEn ? 'right' : 'left';
  const template: QuotationTemplateType = quotation.templateType || 'professional';
  const financials = resolveQuotationFinancials(quotation, vatRate);
  const beforeDiscountTotals = resolveQuotationFinancials(
    { ...quotation, discount: 0 },
    vatRate
  );
  const beforeDiscountPrice = beforeDiscountTotals.finalTotal;
  const effectiveDiscount = Math.max(0, Math.round(beforeDiscountPrice - financials.finalTotal));
  const sys = summarizeQuotationSystem(quotation, products, vatRate);
  const notesList = parseNotesList(quotation.notes);

  const companyName = isEn
    ? settings.companyNameEn || 'Rawafid Renewable Energy Solutions'
    : settings.companyNameAr || 'شركة الروافد للطاقة المتجددة';
  const companyPhone =
    quotation.companyPhone?.trim() ||
    settings.managers
      .map((m) => m.phone)
      .filter(Boolean)
      .slice(0, 2)
      .join(' / ') ||
    '0599-000000';
  const companyEmail =
    quotation.companyEmail?.trim() ||
    settings.publicSiteConfig?.contactEmail?.trim() ||
    'info@rawafid-energy.com';
  const companyWebsite =
    quotation.companyWebsite?.trim() || 'https://rawafid-nu.vercel.app';
  const companyLocation = isEn
    ? settings.locationEn || 'Palestine - Hebron'
    : settings.locationAr || 'فلسطين - الخليل';

  const preparedBy =
    quotation.preparedBy?.trim() ||
    quotation.assignedEngineer?.trim() ||
    settings.managers[0]?.name ||
    'مالك حريبات';
  const reviewedBy =
    quotation.reviewedBy?.trim() ||
    settings.managers[1]?.name ||
    'عزالدين بدارين';

  const validityDays = Math.max(1, Number(quotation.validityDays) || 15);
  const expiryDate = getQuotationExpiryDate(quotation.date, validityDays);
  const selectedCurrency: ContractCurrencyCode = quotation.currency || 'ILS';
  const extraChargesTotal = sumQuotationExtraCharges(quotation.extraCharges);
  const formatForeignCurrency = (amountIls: number): string => {
    const rate = Number(quotation.exchangeRate);
    const converted = convertIlsCurrencyAmount(
      amountIls,
      selectedCurrency,
      selectedCurrency === 'USD' && Number.isFinite(rate) && rate > 0 ? rate : 3.65,
      selectedCurrency === 'JOD' && Number.isFinite(rate) && rate > 0 ? rate : 5.15
    );
    const symbol = CONTRACT_CURRENCY_META[selectedCurrency]?.symbol || selectedCurrency;
    return `${converted.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} ${symbol}`;
  };
  const rawItems = quotation.items || [];
  const showItemPrices = Boolean(quotation.showItemPrices);
  const effectiveTariffIls =
    typeof quotation.kwhTariffIls === 'number' && quotation.kwhTariffIls > 0
      ? quotation.kwhTariffIls
      : DEFAULT_KWH_TARIFF_ILS;

  const normalizedComparisonOffers = React.useMemo(
    () =>
      (quotation.comparisonOffers || []).map((offer) =>
        recalculateSolarOption(offer, products, { kwhTariffIls: effectiveTariffIls })
      ),
    [quotation.comparisonOffers, products, effectiveTariffIls]
  );

  const items: QuotationItem[] = React.useMemo(() => {
    const list = [...rawItems];
    if (list.length === 0 && quotation.isComparisonOffer && normalizedComparisonOffers.length === 1) {
      const onlyOffer = normalizedComparisonOffers[0];
      const batMeta = normalizeOfferBatteries(onlyOffer);
      const panelLines = normalizeOfferPanels(onlyOffer);
      const inverterLines = normalizeOfferInverters(onlyOffer);
      panelLines.forEach((pan, pIdx) => {
        if (pan.quantity <= 0) return;
        const entryKwp = Number(((pan.quantity * pan.powerW) / 1000).toFixed(2));
        list.push({
          productId: pan.productId || `cmp-panel-${pIdx}`,
          name: `${pan.brand} ${pan.model || ''} ${pan.powerW}W`.trim(),
          description: isEn
            ? `Solar PV Array — ${pan.quantity} panels × ${pan.powerW}W (${entryKwp} kWp)`
            : `ألواح طاقة شمسية — ${pan.quantity} لوح × ${pan.powerW}W (${entryKwp} kWp)`,
          warranty: isEn ? '12 yrs product + 25 yrs performance' : '12 سنة مصنعية + 25 سنة إنتاج',
          qty: pan.quantity,
          price: pan.unitPriceIls || 0,
        });
      });
      inverterLines.forEach((inv, iIdx) => {
        if (inv.quantity <= 0) return;
        list.push({
          productId: inv.productId || `cmp-inverter-${iIdx}`,
          name: `${inv.brand} ${inv.model} (${inv.powerKw} kW)`.trim(),
          description: `${onlyOffer.systemType} · ${inv.phase || onlyOffer.phaseType}`,
          warranty: isEn ? '5 yrs manufacturer warranty' : '5 سنوات كفالة مصنعية',
          qty: inv.quantity,
          price: inv.unitPriceIls || 0,
        });
      });
      batMeta.entries.forEach((b, idx) => {
        list.push({
          productId: b.productId || `cmp-bat-${idx}`,
          name: `${b.brand} ${b.model}`.trim(),
          description: isEn
            ? `${b.quantity} Batteries × ${b.capacityPerBatteryKwh} kWh/unit = ${Number((b.quantity * b.capacityPerBatteryKwh).toFixed(2))} kWh total`
            : `${b.quantity} بطارية × ${b.capacityPerBatteryKwh} kWh للبطارية = ${Number((b.quantity * b.capacityPerBatteryKwh).toFixed(2))} kWh إجمالي`,
          warranty: isEn ? '5 yrs battery warranty' : '5 سنوات كفالة البطارية',
          qty: b.quantity,
          price: b.unitPriceIls || 0,
        });
      });
      if ((onlyOffer.bmsCount || 0) > 0) {
        list.push({
          productId: 'cmp-bms',
          name: isEn ? 'High-Voltage Battery Management Unit (BMS)' : 'وحدة إدارة البطاريات BMS (High Voltage)',
          warranty: isEn ? '5 yrs' : '5 سنوات',
          qty: onlyOffer.bmsCount || 1,
          price: onlyOffer.bmsUnitPriceIls || 0,
        });
      }
      if ((onlyOffer.cabinetCount || 0) > 0 && !batMeta.entries.some((e) => e.type === 'Storage Cabinet')) {
        list.push({
          productId: 'cmp-cabinet',
          name: isEn ? 'Battery Storage Cabinet' : 'خزانة تجميع البطاريات',
          warranty: isEn ? '5 yrs' : '5 سنوات',
          qty: onlyOffer.cabinetCount || 1,
          price: onlyOffer.cabinetUnitPriceIls || 0,
        });
      }
      (onlyOffer.customExtraItems || []).forEach((extra, eIdx) => {
        if (extra.quantity <= 0) return;
        list.push({
          productId: extra.productId || `cmp-extra-${eIdx}`,
          name: extra.name,
          description: extra.bosCategory
            ? isEn ? `BOS (${extra.bosCategory})` : `مستلزمات (${extra.bosCategory})`
            : undefined,
          warranty: isEn ? 'Standard warranty' : 'حسب مواصفات الوكيل',
          qty: extra.quantity,
          price: extra.unitPriceIls || 0,
        });
      });
      list.push({
        productId: 'cmp-turnkey-install',
        name: isEn
          ? 'Mounting Structure, Breakers, Cables & Turnkey Installation'
          : 'الهياكل المعدنية والقواطع والكوابل وأجور التركيب والتشغيل',
        description: isEn
          ? 'Galvanized mounting structure, DC/AC protection breakers, solar cables, engineering supervision & commissioning'
          : 'هياكل تركيب مجلفنة مقاومة للصدأ وقواطع حماية DC/AC وكوابل الطاقة المعتمدة والتركيب والتشغيل',
        warranty: isEn ? '5 yrs structure & workmanship' : '5 سنوات هيكل وتشغيل',
        qty: 1,
        price: 0,
      });
      return list;
    }

    const pr = quotation.pricing;
    if (!hasLegacyServiceItems(list) && pr) {
      if (pr.steelAndInstallation > 0) {
        list.push({
          productId: 'srv-steel-install',
          name: 'الهياكل والحديد والتركيب الهندسي',
          description: 'هياكل تركيب معدنية مجلفنة مقاومة للصدأ وأجور التركيب والفحص والتشغيل',
          warranty: '5 سنوات ضد التآكل + كفالة تشغيل',
          qty: 1,
          price: pr.steelAndInstallation,
        });
      }
      if (pr.breakersAndAccessories > 0) {
        list.push({
          productId: 'srv-breakers',
          name: 'القواطع والحماية والكوابل والمستلزمات',
          description: 'قواطع حماية DC/AC وموصلات MC4 وحماية صواعق SPD وكوابل الطاقة المعتمدة',
          warranty: '5 سنوات استبدال',
          qty: 1,
          price: pr.breakersAndAccessories,
        });
      }
      if (pr.extraCosts > 0) {
        list.push({
          productId: 'srv-extra',
          name: 'مستلزمات إضافية وتشغيل تجريبي',
          description: 'أعمال فحص ومعايرة وتشغيل النظام في الموقع',
          warranty: 'كفالة تركيب وتشغيل',
          qty: 1,
          price: pr.extraCosts,
        });
      }
      if (pr.pricingMode === 'cost_plus' && showItemPrices && pr.profit > 0) {
        list.push({
          productId: 'srv-engineering-margin',
          name: 'أجور الهندسة والتركيب والإشراف الفني',
          description: 'إدارة المشروع والفحص والمعايرة والتسليم النهائي',
          warranty: 'كفالة تشغيل معتمدة',
          qty: 1,
          price: pr.profit,
        });
      }
    }
    return list;
  }, [rawItems, quotation.pricing, quotation.isComparisonOffer, normalizedComparisonOffers, showItemPrices, isEn]);

  const renderLetterhead = (compactMode = false, continuationLabel?: string) => (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: '14px',
        paddingBottom: compactMode ? '10px' : '14px',
        borderBottom: '2px solid #06294e',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            padding: '4px',
            border: '1px solid #e2e8f0',
            flexShrink: 0,
          }}
        >
          <RawafidLogo
            variant="full"
            width={compactMode ? 76 : 94}
            height={compactMode ? 52 : 64}
            customSrc={settings.logoDataUrl || undefined}
          />
        </div>
        <div style={{ lineHeight: 1.55 }}>
          <div style={{ fontSize: compactMode ? '16px' : '19px', fontWeight: 900, color: '#06294e' }}>
            {companyName}
          </div>
          <div style={{ fontSize: '10.5px', color: '#475569', display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <span>{companyLocation}</span>
            <span>·</span>
            <span dir="ltr">{companyPhone}</span>
          </div>
          <div style={{ fontSize: '10px', color: '#64748b', display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <span dir="ltr">{companyEmail}</span>
            <span>·</span>
            <span dir="ltr">{companyWebsite}</span>
          </div>
        </div>
      </div>

      <div
        style={{
          textAlign: alignEnd,
          backgroundColor: '#f8fafc',
          border: '1px solid #cbd5e1',
          borderRadius: '10px',
          padding: compactMode ? '6px 10px' : '8px 13px',
          minWidth: '175px',
          fontSize: '10.5px',
          lineHeight: 1.7,
        }}
      >
        <div style={{ fontSize: '12px', fontWeight: 900, color: '#06294e', marginBottom: '2px' }}>
          {continuationLabel ||
            (template === 'executive'
              ? isEn
                ? 'Executive Technical & Financial Proposal'
                : 'عرض فني ومالي تنفيذي'
              : isEn
                ? 'Official Quotation'
                : 'عرض سعر رسمي')}
        </div>
        <div>
          <span style={{ color: '#64748b' }}>{isEn ? 'Quote No: ' : 'رقم العرض: '}</span>
          <strong style={{ fontFamily: 'monospace', color: '#0f172a' }}>
            {quotation.quotationNumber} (V{quotation.currentVersion || 1})
          </strong>
        </div>
        <div>
          <span style={{ color: '#64748b' }}>{isEn ? 'Date: ' : 'تاريخ العرض: '}</span>
          <strong style={{ fontFamily: 'monospace', color: '#0f172a' }}>{quotation.date}</strong>
        </div>
        <div>
          <span style={{ color: '#64748b' }}>{isEn ? 'Valid Until: ' : 'تاريخ الانتهاء: '}</span>
          <strong style={{ fontFamily: 'monospace', color: '#b45309' }}>
            {expiryDate} ({validityDays} {isEn ? 'days' : 'يوم'})
          </strong>
        </div>
        {selectedCurrency !== 'ILS' && (
          <div>
            <span style={{ color: '#64748b' }}>{isEn ? 'Currency: ' : 'عملة العرض: '}</span>
            <strong style={{ color: '#06294e' }}>
              {CONTRACT_CURRENCY_META[selectedCurrency]?.name || selectedCurrency}
            </strong>
          </div>
        )}
      </div>
    </div>
  );

  const renderClientBar = (compactMode = false) => (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: '16px',
        padding: compactMode ? '8px 0' : '12px 0',
        borderBottom: '1px solid #e2e8f0',
      }}
    >
      <div>
        <div style={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>
          {isEn ? 'Prepared For / Client:' : 'إلى السادة / الزبون:'}
        </div>
        <div style={{ fontSize: compactMode ? '14px' : '16px', fontWeight: 900, color: '#0f172a', marginTop: '2px' }}>
          {quotation.clientName || '—'}
        </div>
        {quotation.projectName && (
          <div style={{ fontSize: '10.5px', color: '#475569', marginTop: '2px' }}>
            {isEn ? 'Project:' : 'المشروع:'} <strong style={{ color: '#0f172a' }}>{quotation.projectName}</strong>
          </div>
        )}
      </div>

      <div style={{ textAlign: alignEnd }}>
        <div style={{ fontSize: '11px', fontWeight: 700, color: '#475569' }}>
          {isEn ? 'Phone / Address:' : 'رقم الهاتف / العنوان:'}
        </div>
        <div
          style={{
            fontSize: compactMode ? '12.5px' : '14px',
            fontWeight: 700,
            color: '#0f172a',
            marginTop: '2px',
            fontFamily: 'monospace',
          }}
        >
          {[quotation.clientPhone, quotation.clientAddress].filter(Boolean).join(' — ') || '—'}
        </div>
        {quotation.clientEmail && (
          <div style={{ fontSize: '10px', color: '#64748b', marginTop: '2px' }} dir="ltr">
            {quotation.clientEmail}
          </div>
        )}
      </div>
    </div>
  );

  const orderedGroups = React.useMemo(
    () => [...(quotation.groups || [])].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [quotation.groups]
  );
  const groupFinSummary = React.useMemo(
    () => computeGroupFinancials(items, orderedGroups),
    [items, orderedGroups]
  );

  const renderItemRow = (item: QuotationItem, rowNum: number, compactMode: boolean) => {
    const desc = getDefaultDescription(item);
    const warrantyText = getDefaultWarranty(item);
    const lineFin = computeItemLineFinancials(item);
    const lineTotal = lineFin.netTotal;
    return (
      <tr
        key={`${item.productId}-${rowNum}`}
        style={{
          borderBottom: '1px solid #e2e8f0',
          breakInside: 'avoid',
          pageBreakInside: 'avoid',
        }}
      >
        <td style={{ padding: compactMode ? '6px 4px' : '10px 6px', verticalAlign: 'top', wordBreak: 'break-word' }}>
          <div style={{ fontWeight: 800, color: '#0f172a', fontSize: compactMode ? '11px' : '12px' }}>
            {rowNum}. {item.name}
            {item.variantLabel && (
              <span style={{ marginRight: isEn ? 0 : '6px', marginLeft: isEn ? '6px' : 0, fontSize: '9.5px', color: '#0369a1' }}>
                [{item.variantLabel}]
              </span>
            )}
            {item.sku && (
              <span
                style={{
                  marginRight: isEn ? 0 : '6px',
                  marginLeft: isEn ? '6px' : 0,
                  fontSize: '9px',
                  fontFamily: 'monospace',
                  color: '#475569',
                  backgroundColor: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  borderRadius: '4px',
                  padding: '1px 4px',
                }}
              >
                {item.sku}
              </span>
            )}
          </div>
          {desc && (
            <div
              style={{
                fontSize: compactMode ? '9.5px' : '10.5px',
                color: '#64748b',
                marginTop: '2px',
                lineHeight: 1.45,
              }}
            >
              {desc}
            </div>
          )}
          {showItemPrices && (
            <div style={{ fontSize: '9.5px', color: '#64748b', marginTop: '2px', fontFamily: 'monospace' }}>
              {isEn ? 'Unit Price:' : 'سعر الوحدة:'} {formatMoney(lineFin.unitPrice)}
              {lineFin.discountAmount > 0 && (
                <span style={{ color: '#e11d48', marginRight: isEn ? 0 : '8px', marginLeft: isEn ? '8px' : 0 }}>
                  ({isEn ? 'Disc:' : 'خصم:'} -{formatMoney(lineFin.discountAmount)})
                </span>
              )}
            </div>
          )}
        </td>
        <td
          style={{
            padding: compactMode ? '6px 4px' : '10px 6px',
            textAlign: 'center',
            verticalAlign: 'middle',
            fontFamily: 'monospace',
            fontWeight: 700,
            color: '#0f172a',
          }}
        >
          <div>{item.qty}</div>
          {item.unit && (
            <div style={{ fontSize: '9px', color: '#64748b', fontFamily: 'Cairo, sans-serif' }}>{item.unit}</div>
          )}
        </td>
        <td
          style={{
            padding: compactMode ? '6px 4px' : '10px 6px',
            textAlign: 'center',
            verticalAlign: 'middle',
            color: '#047857',
            fontWeight: 700,
            fontSize: compactMode ? '10px' : '11px',
          }}
        >
          {warrantyText}
        </td>
        {showItemPrices && (
          <td
            style={{
              padding: compactMode ? '6px 4px' : '10px 6px',
              textAlign: alignEnd,
              verticalAlign: 'middle',
              fontFamily: 'monospace',
              fontWeight: 800,
              color: '#0f172a',
              whiteSpace: 'nowrap',
            }}
          >
            {lineFin.discountAmount > 0 && (
              <div style={{ fontSize: '9.5px', color: '#94a3b8', textDecoration: 'line-through' }}>
                {formatMoney(lineFin.grossTotal)}
              </div>
            )}
            <div>{formatMoney(lineTotal)}</div>
          </td>
        )}
      </tr>
    );
  };

  const renderComponentsTable = (
    pageItems: QuotationItem[],
    startIndex: number,
    compactMode = false
  ) => {
    const hasDefinedGroups = orderedGroups.length > 0;
    const validGroupIds = new Set(orderedGroups.map((g) => g.id));
    let runningRowNum = startIndex;

    const renderBodyRows = () => {
      if (pageItems.length === 0) {
        return (
          <tr>
            <td colSpan={showItemPrices ? 4 : 3} style={{ padding: '18px', textAlign: 'center', color: '#64748b' }}>
              {isEn ? 'No items recorded in this quotation yet.' : 'لا توجد مكونات مسجلة في عرض السعر بعد.'}
            </td>
          </tr>
        );
      }

      if (!hasDefinedGroups) {
        return pageItems.map((item, idx) => renderItemRow(item, startIndex + idx + 1, compactMode));
      }

      const rows: React.ReactNode[] = [];
      orderedGroups.forEach((grp, gIdx) => {
        const grpItems = pageItems.filter((it) => it.groupId === grp.id);
        if (grpItems.length === 0) return;
        const grpFin = groupFinSummary.byGroupId[grp.id];
        rows.push(
          <tr
            key={`grp-hdr-${grp.id}`}
            style={{
              backgroundColor: '#f1f5f9',
              borderBottom: '1px solid #cbd5e1',
              borderTop: gIdx > 0 ? '1px solid #cbd5e1' : undefined,
              breakInside: 'avoid',
              pageBreakInside: 'avoid',
            }}
          >
            <td colSpan={showItemPrices ? 3 : 3} style={{ padding: compactMode ? '5px 6px' : '7px 8px' }}>
              <div style={{ fontWeight: 900, color: '#06294e', fontSize: compactMode ? '10.5px' : '11.5px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span>{grp.title}</span>
                {grp.discountPercent && grp.discountPercent > 0 ? (
                  <span style={{ fontSize: '9px', backgroundColor: '#ffe4e6', color: '#be123c', border: '1px solid #fda4af', borderRadius: '4px', padding: '1px 5px', fontWeight: 800 }}>
                    {isEn ? `Group Disc ${grp.discountPercent}%` : `خصم المجموعة ${grp.discountPercent}%`}
                  </span>
                ) : null}
              </div>
              {grp.description && (
                <div style={{ fontSize: '9.5px', color: '#475569', marginTop: '2px' }}>{grp.description}</div>
              )}
            </td>
            {showItemPrices && (
              <td
                style={{
                  padding: compactMode ? '5px 6px' : '7px 8px',
                  textAlign: alignEnd,
                  fontFamily: 'monospace',
                  fontWeight: 900,
                  color: '#06294e',
                  fontSize: compactMode ? '10px' : '11px',
                  whiteSpace: 'nowrap',
                }}
              >
                {grpFin ? formatMoney(grpFin.netTotal) : ''}
              </td>
            )}
          </tr>
        );
        grpItems.forEach((item) => {
          runningRowNum += 1;
          rows.push(renderItemRow(item, runningRowNum, compactMode));
        });
      });

      const ungroupedItems = pageItems.filter((it) => !it.groupId || !validGroupIds.has(it.groupId));
      if (ungroupedItems.length > 0) {
        if (rows.length > 0) {
          rows.push(
            <tr
              key="grp-hdr-ungrouped"
              style={{
                backgroundColor: '#f8fafc',
                borderBottom: '1px solid #cbd5e1',
                breakInside: 'avoid',
                pageBreakInside: 'avoid',
              }}
            >
              <td colSpan={showItemPrices ? 4 : 3} style={{ padding: compactMode ? '5px 6px' : '7px 8px', fontWeight: 900, color: '#334155', fontSize: compactMode ? '10px' : '11px' }}>
                {isEn ? 'Additional Items & Services' : 'بنود وخدمات إضافية'}
              </td>
            </tr>
          );
        }
        ungroupedItems.forEach((item) => {
          runningRowNum += 1;
          rows.push(renderItemRow(item, runningRowNum, compactMode));
        });
      }

      return rows;
    };

    return (
      <table
        style={{
          width: '100%',
          tableLayout: 'fixed',
          borderCollapse: 'collapse',
          marginTop: compactMode ? '8px' : '14px',
          fontSize: compactMode ? '10.5px' : '11.5px',
        }}
      >
        <thead>
          <tr
            style={{
              borderBottom: '2px solid #0f172a',
              color: '#475569',
              fontWeight: 800,
            }}
          >
            <th
              style={{
                padding: compactMode ? '6px 4px' : '9px 6px',
                textAlign: alignStart,
                width: showItemPrices ? '45%' : '58%',
              }}
            >
              {isEn ? 'Item & Description' : 'البند'}
            </th>
            <th
              style={{
                padding: compactMode ? '6px 4px' : '9px 6px',
                textAlign: 'center',
                width: showItemPrices ? '13%' : '14%',
              }}
            >
              {isEn ? 'Qty' : 'الكمية'}
            </th>
            <th
              style={{
                padding: compactMode ? '6px 4px' : '9px 6px',
                textAlign: 'center',
                width: showItemPrices ? '24%' : '28%',
              }}
            >
              {isEn ? 'Warranty' : 'الكفالة'}
            </th>
            {showItemPrices && (
              <th style={{ padding: compactMode ? '6px 4px' : '9px 6px', textAlign: alignEnd, width: '18%' }}>
                {isEn ? 'Line Total' : 'السعر الإجمالي'}
              </th>
            )}
          </tr>
        </thead>
        <tbody>{renderBodyRows()}</tbody>
      </table>
    );
  };

  const renderFinancialSummary = (compactMode = false) => (
    <div
      style={{
        marginTop: compactMode ? '8px' : '12px',
        borderTop: '2px solid #0f172a',
        paddingTop: compactMode ? '8px' : '12px',
        breakInside: 'avoid',
        pageBreakInside: 'avoid',
      }}
    >
      {showItemPrices ? (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', color: '#0f172a', fontWeight: 800, padding: '2px 0' }}>
            <span>{isEn ? 'Subtotal:' : 'المجموع الفرعي:'}</span>
            <span style={{ fontFamily: 'monospace' }}>{formatMoney(financials.rawSubTotal)}</span>
          </div>

          {financials.groupsDiscountTotal > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11.5px', color: '#e11d48', fontWeight: 800, padding: '2px 0' }}>
              <span>{isEn ? 'Group Discounts:' : 'خصم المجموعات:'}</span>
              <span style={{ fontFamily: 'monospace' }}>-{formatMoney(financials.groupsDiscountTotal)}</span>
            </div>
          )}

          {extraChargesTotal > 0 && quotation.extraCharges && (
            <div style={{ fontSize: '10.5px', color: '#475569', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '4px 8px', margin: '3px 0' }}>
              <span style={{ fontWeight: 800, color: '#06294e' }}>
                {isEn ? `Additional Charges (${formatMoney(extraChargesTotal)}): ` : `تشمل تكاليف إضافية (${formatMoney(extraChargesTotal)}): `}
              </span>
              {[
                (quotation.extraCharges.installation || 0) > 0 ? `${isEn ? 'Installation' : 'التركيب'}: ${formatMoney(quotation.extraCharges.installation || 0)}` : '',
                (quotation.extraCharges.transport || 0) > 0 ? `${isEn ? 'Transport' : 'النقل'}: ${formatMoney(quotation.extraCharges.transport || 0)}` : '',
                (quotation.extraCharges.labor || 0) > 0 ? `${isEn ? 'Labor' : 'العمالة'}: ${formatMoney(quotation.extraCharges.labor || 0)}` : '',
                (quotation.extraCharges.other || 0) > 0 ? `${isEn ? 'Other' : 'أخرى'}: ${formatMoney(quotation.extraCharges.other || 0)}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}

          {financials.discount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', color: '#e11d48', fontWeight: 800, padding: '2px 0' }}>
              <span>{isEn ? 'Special Discount:' : 'الخصم الخاص:'}</span>
              <span style={{ fontFamily: 'monospace' }}>-{formatMoney(financials.discount)}</span>
            </div>
          )}

          {quotation.taxMode === 'exclusive' && financials.taxAmount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11.5px', color: '#334155', fontWeight: 700, padding: '2px 0' }}>
              <span>{isEn ? `VAT (${vatRate}% Added):` : `ضريبة القيمة المضافة (${vatRate}% مضافة):`}</span>
              <span style={{ fontFamily: 'monospace' }}>{formatMoney(financials.taxAmount)}</span>
            </div>
          )}

          {quotation.taxMode === 'inclusive' && financials.taxAmount > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '10.5px', color: '#64748b', padding: '2px 0' }}>
              <span>{isEn ? `Includes VAT (${vatRate}%):` : `مشمول ضريبة القيمة المضافة (${vatRate}%):`}</span>
              <span style={{ fontFamily: 'monospace' }}>{formatMoney(financials.taxAmount)}</span>
            </div>
          )}
        </>
      ) : effectiveDiscount > 0 ? (
        <div style={{ marginBottom: compactMode ? '6px' : '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: compactMode ? '12px' : '13px', color: '#334155', fontWeight: 800, padding: '2px 0' }}>
            <span>{isEn ? 'Price Before Discount' : 'السعر قبل الخصم'}</span>
            <span style={{ fontFamily: 'monospace' }}>{formatMoney(beforeDiscountPrice)}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: compactMode ? '12px' : '13px', color: '#e11d48', fontWeight: 800, padding: '2px 0' }}>
            <span>{isEn ? 'Discount' : 'الخصم'}</span>
            <span style={{ fontFamily: 'monospace' }}>-{formatMoney(effectiveDiscount)}</span>
          </div>
        </div>
      ) : null}

      <div
        style={{
          borderTop: showItemPrices || effectiveDiscount > 0 ? '1px solid #cbd5e1' : 'none',
          marginTop: showItemPrices || effectiveDiscount > 0 ? (compactMode ? '5px' : '8px') : '0',
          paddingTop: showItemPrices || effectiveDiscount > 0 ? (compactMode ? '6px' : '9px') : '4px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          backgroundColor: !showItemPrices ? '#fffbeb' : 'transparent',
          border: !showItemPrices ? '1px solid #fde68a' : undefined,
          borderRadius: !showItemPrices ? '10px' : undefined,
          padding: !showItemPrices ? (compactMode ? '8px 12px' : '11px 14px') : undefined,
        }}
      >
        <div>
          <span style={{ fontSize: compactMode ? '15px' : '18px', fontWeight: 900, color: '#b45309' }}>
            {!showItemPrices && effectiveDiscount > 0
              ? isEn
                ? 'Final Price'
                : 'السعر النهائي'
              : isEn
                ? 'Total Amount Due'
                : 'المجموع النهائي المطلوب'}
          </span>
          {!showItemPrices && quotation.taxMode === 'inclusive' && (
            <div style={{ fontSize: '10px', color: '#64748b', fontWeight: 700, marginTop: '2px' }}>
              {isEn
                ? `Includes supply, installation & VAT (${vatRate}%)`
                : `شامل التوريد والتركيب وضريبة القيمة المضافة (${vatRate}%)`}
            </div>
          )}
          {!showItemPrices && quotation.taxMode === 'exclusive' && (
            <div style={{ fontSize: '10px', color: '#64748b', fontWeight: 700, marginTop: '2px' }}>
              {isEn
                ? `Includes supply & installation; VAT (${vatRate}%) applied separately`
                : `يشمل التوريد والتركيب مضافاً إليه ضريبة القيمة المضافة (${vatRate}%)`}
            </div>
          )}
        </div>
        <div style={{ textAlign: alignEnd }}>
          <span
            style={{
              fontSize: compactMode ? '19px' : '24px',
              fontWeight: 900,
              color: '#b45309',
              fontFamily: 'monospace',
              display: 'block',
            }}
          >
            {formatMoney(financials.finalTotal)}
          </span>
          {selectedCurrency !== 'ILS' && (
            <span style={{ fontSize: '10.5px', fontWeight: 800, color: '#06294e', fontFamily: 'monospace' }}>
              ≈ {formatForeignCurrency(financials.finalTotal)}
            </span>
          )}
        </div>
      </div>
    </div>
  );

  const renderSystemAndTechSummary = (compactMode = false) => (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '1.35fr 1fr',
        gap: compactMode ? '8px' : '12px',
        marginTop: compactMode ? '8px' : '14px',
        breakInside: 'avoid',
        pageBreakInside: 'avoid',
      }}
    >
      {/* ملخص النظام */}
      <div
        style={{
          backgroundColor: '#f8fafc',
          border: '1px solid #cbd5e1',
          borderRadius: '10px',
          padding: compactMode ? '7px 10px' : '10px 12px',
        }}
      >
        <div style={{ fontSize: '11px', fontWeight: 900, color: '#06294e', marginBottom: '6px', borderBottom: '1px solid #e2e8f0', paddingBottom: '4px' }}>
          {isEn ? 'Proposed System Summary' : 'ملخص النظام المقترح'}
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: '5px 10px',
            fontSize: compactMode ? '9.5px' : '10.5px',
          }}
        >
          <div>
            <span style={{ color: '#64748b' }}>☀️ {isEn ? 'Panels: ' : 'الألواح: '}</span>
            <strong style={{ color: '#0f172a' }}>
              {sys.panelCount > 0
                ? isEn
                  ? `${sys.panelCount}x ${sys.panelLabel}`
                  : `${sys.panelCount} لوح ${sys.panelLabel}`
                : isEn
                  ? 'N/A'
                  : 'غير محدد'}
            </strong>
          </div>
          <div>
            <span style={{ color: '#64748b' }}>⚡ {isEn ? 'Inverter: ' : 'الانفيرتر: '}</span>
            <strong style={{ color: '#0f172a' }}>{sys.inverterLabel}</strong>
          </div>
          <div>
            <span style={{ color: '#64748b' }}>🔋 {isEn ? 'Battery Model: ' : 'طراز البطارية: '}</span>
            <strong style={{ color: '#0f172a' }}>
              {sys.batteryCount > 0 || sys.totalBatteryKwh > 0
                ? sys.batteryLabel || (isEn ? 'Lithium Battery' : 'بطارية تخزين ليثيوم')
                : isEn
                  ? 'No Batteries'
                  : 'بدون بطاريات'}
            </strong>
          </div>
          <div>
            <span style={{ color: '#64748b' }}>⚡ {isEn ? 'Battery Config & Total: ' : 'العدد × السعة = الإجمالي: '}</span>
            <strong style={{ color: '#047857', fontFamily: 'monospace' }}>
              {sys.totalBatteryKwh > 0
                ? sys.batteryQtyCapText || `${sys.batteryCount} × ${sys.batteryUnitKwh} kWh = ${sys.totalBatteryKwh} kWh`
                : isEn
                  ? '0 kWh'
                  : 'بدون تخزين'}
            </strong>
            {sys.batteryLines && sys.batteryLines.length > 1 && (
              <div style={{ fontSize: '9px', color: '#475569', marginTop: '2px' }}>
                {sys.batteryLines.map((line, i) => (
                  <div key={`${line.brand}-${line.model}-${i}`}>
                    • {line.brand} {line.model}: {line.quantity} × {line.capacityPerBatteryKwh} kWh = {Number((line.quantity * line.capacityPerBatteryKwh).toFixed(2))} kWh
                  </div>
                ))}
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: '12px', gridColumn: '1 / -1' }}>
            <span>
              <span style={{ color: '#64748b' }}>🔋 BMS: </span>
              <strong style={{ fontFamily: 'monospace', color: '#0f172a' }}>{sys.bmsCount}</strong>
            </span>
            <span>
              <span style={{ color: '#64748b' }}>🗄️ {isEn ? 'Cabinet: ' : 'خزانة بطاريات: '}</span>
              <strong style={{ fontFamily: 'monospace', color: '#0f172a' }}>{sys.cabinetCount}</strong>
            </span>
          </div>
          <div style={{ gridColumn: '1 / -1', borderTop: '1px dashed #e2e8f0', paddingTop: '4px', marginTop: '2px' }}>
            <span style={{ color: '#64748b' }}>🛡️ {isEn ? 'Warranties: ' : 'الكفالات: '}</span>
            <strong style={{ color: '#047857' }}>{summarizeWarranties(items)}</strong>
          </div>
        </div>
      </div>

      {/* المؤشرات الفنية والتوفير */}
      <div
        style={{
          backgroundColor: '#f8fafc',
          border: '1px solid #cbd5e1',
          borderRadius: '10px',
          padding: compactMode ? '7px 10px' : '10px 12px',
        }}
      >
        <div style={{ fontSize: '11px', fontWeight: 900, color: '#06294e', marginBottom: '6px', borderBottom: '1px solid #e2e8f0', paddingBottom: '4px' }}>
          {isEn ? 'Technical KPIs & Expected Savings' : 'المؤشرات الفنية والتوفير المتوقع'}
        </div>
        <div style={{ fontSize: compactMode ? '9.5px' : '10.5px', lineHeight: 1.7 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: '#64748b' }}>{isEn ? 'PV Array (DC):' : 'قدرة الألواح (DC):'}</span>
            <strong style={{ fontFamily: 'monospace', color: '#0f172a' }}>{sys.totalKwp} kWp</strong>
          </div>
          {sys.inverterPowerKw > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: '#64748b' }}>{isEn ? 'Inverter Power (AC):' : 'قدرة الانفيرتر (AC):'}</span>
              <strong style={{ fontFamily: 'monospace', color: '#06294e' }}>{sys.inverterPowerKw} kW</strong>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: '#64748b' }}>📈 {isEn ? 'Est. Production:' : 'الإنتاج المتوقع:'}</span>
            <strong style={{ fontFamily: 'monospace', color: '#047857' }}>
              ≈ {sys.expectedMonthlyKwh.toLocaleString('en-US')} kWh / {isEn ? 'mo' : 'شهر'}
            </strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: '#64748b' }}>💰 {isEn ? 'Est. Savings:' : 'التوفير المتوقع:'}</span>
            <strong style={{ fontFamily: 'monospace', color: '#0369a1' }}>
              ≈ {formatMoney(sys.expectedMonthlySavingsIls)} / {isEn ? 'mo' : 'شهر'}
            </strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span style={{ color: '#64748b' }}>{isEn ? 'Phase Type:' : 'نوع التوصيل:'}</span>
            <strong style={{ color: '#0f172a' }}>
              {isEn ? sys.phaseType : sys.phaseType === '3-Phase' ? '3 فاز' : '1 فاز'}
            </strong>
          </div>
        </div>
      </div>
    </div>
  );

  const renderNotesAndApprovals = (compactMode = false, pageNum?: number, totalPages?: number) => {
    const hasCommercialTerms = Boolean(
      quotation.paymentTerms?.trim() || quotation.deliveryTerms?.trim() || quotation.warrantyTerms?.trim()
    );
    return (
      <div
        style={{
          marginTop: compactMode ? '8px' : '14px',
          breakInside: 'avoid',
          pageBreakInside: 'avoid',
        }}
      >
        {hasCommercialTerms && (
          <div
            style={{
              backgroundColor: '#f8fafc',
              border: '1px solid #cbd5e1',
              borderRadius: '10px',
              padding: compactMode ? '6px 10px' : '8px 12px',
              marginBottom: compactMode ? '6px' : '8px',
              fontSize: compactMode ? '9.5px' : '10.5px',
              color: '#1e293b',
              lineHeight: 1.5,
            }}
          >
            <div style={{ fontSize: '11px', fontWeight: 900, color: '#06294e', marginBottom: '3px' }}>
              {isEn ? 'Commercial, Delivery & Warranty Terms:' : 'الشروط التجارية والتوريد والكفالة:'}
            </div>
            {quotation.paymentTerms?.trim() && (
              <div>
                <strong style={{ color: '#06294e' }}>{isEn ? 'Payment Terms:' : 'شروط الدفع:'}</strong> {quotation.paymentTerms.trim()}
              </div>
            )}
            {quotation.deliveryTerms?.trim() && (
              <div>
                <strong style={{ color: '#06294e' }}>{isEn ? 'Delivery & Installation:' : 'شروط التسليم والتركيب:'}</strong> {quotation.deliveryTerms.trim()}
              </div>
            )}
            {quotation.warrantyTerms?.trim() && (
              <div>
                <strong style={{ color: '#06294e' }}>{isEn ? 'Warranty Terms:' : 'الكفالة والضمان:'}</strong> {quotation.warrantyTerms.trim()}
              </div>
            )}
          </div>
        )}

        {notesList.length > 0 && (
          <div
            style={{
              backgroundColor: '#fffbeb',
              border: '1px solid #fde68a',
              borderRadius: '10px',
              padding: compactMode ? '7px 10px' : '10px 12px',
            }}
          >
            <div style={{ fontSize: '11px', fontWeight: 900, color: '#92400e', marginBottom: '4px' }}>
              {isEn ? 'Notes & Terms:' : 'الملاحظات والشروط:'}
            </div>
            <ul
              style={{
                margin: 0,
                paddingRight: isEn ? 0 : '16px',
                paddingLeft: isEn ? '16px' : 0,
                fontSize: compactMode ? '9.5px' : '10.5px',
                color: '#334155',
                lineHeight: compactMode ? 1.45 : 1.65,
                listStyleType: 'disc',
              }}
            >
              {notesList.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>
        )}

        {/* الاعتماد والتواقيع */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '20px',
            marginTop: compactMode ? '10px' : '16px',
            paddingTop: compactMode ? '8px' : '12px',
            borderTop: '1px solid #cbd5e1',
            fontSize: '11px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <span style={{ color: '#64748b' }}>{isEn ? 'Prepared By: ' : 'إعداد: '}</span>
              <strong style={{ color: '#06294e', fontSize: '12px' }}>{preparedBy}</strong>
            </div>
            <span style={{ fontSize: '9.5px', color: '#94a3b8' }}>
              {isEn ? 'Signature: ...................' : 'التوقيع: ...................'}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <span style={{ color: '#64748b' }}>{isEn ? 'Approved By: ' : 'مراجعة واعتماد: '}</span>
              <strong style={{ color: '#06294e', fontSize: '12px' }}>{reviewedBy}</strong>
            </div>
            <span style={{ fontSize: '9.5px', color: '#94a3b8' }}>
              {isEn ? 'Stamp / Signature: ...................' : 'الختم / التوقيع: ...................'}
            </span>
          </div>
        </div>

        <div
          style={{
            marginTop: '6px',
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: '9px',
            color: '#94a3b8',
            borderTop: '1px dashed #e2e8f0',
            paddingTop: '4px',
          }}
        >
          <span>{companyName} — {companyLocation}</span>
          <span>
            {pageNum && totalPages ? (isEn ? `Page ${pageNum} of ${totalPages} · ` : `صفحة ${pageNum} من ${totalPages} · `) : ''}
            {quotation.quotationNumber} · V{quotation.currentVersion || 1}
          </span>
        </div>
      </div>
    );
  };

  // Executive SVG Charts (Pure inline SVG so html2canvas-pro renders them 100% faithfully)
  const renderExecutiveCharts = () => {
    const monthlyKwhValues = MONTHLY_IRRADIANCE_FACTORS.map((f) =>
      Math.max(10, Math.round(sys.expectedMonthlyKwh * f))
    );
    const maxKwh = Math.max(100, ...monthlyKwhValues);

    const years = [1, 2, 3, 4, 5];
    const yearlyCumulativeSavings = years.map((yr) => Math.round(sys.expectedAnnualSavingsIls * yr));
    const maxChartVal = Math.max(
      financials.finalTotal * 1.15,
      yearlyCumulativeSavings[yearlyCumulativeSavings.length - 1] || 1000,
      1000
    );

    const investmentY = 128 - (financials.finalTotal / maxChartVal) * 106;
    const monthLabels = isEn ? MONTH_LABELS_EN : MONTH_LABELS_AR;

    return (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          gap: '12px',
          marginTop: '14px',
          breakInside: 'avoid',
          pageBreakInside: 'avoid',
        }}
      >
        {/* Chart 1: Monthly kWh Production */}
        <div style={{ border: '1px solid #cbd5e1', borderRadius: '10px', padding: '10px 12px', backgroundColor: '#ffffff' }}>
          <div style={{ fontSize: '11px', fontWeight: 900, color: '#06294e', marginBottom: '6px' }}>
            {isEn ? 'Estimated Monthly Solar Production (kWh / mo)' : 'تقدير الإنتاج الشهري للطاقة (kWh / شهر)'}
          </div>
          <svg viewBox="0 0 320 148" width="100%" height="140" role="img" aria-label={isEn ? 'Expected Monthly Production' : 'الإنتاج الشهري المتوقع'}>
            <line x1="20" y1="122" x2="310" y2="122" stroke="#cbd5e1" strokeWidth="1" />
            {monthlyKwhValues.map((val, idx) => {
              const barH = Math.max(6, (val / maxKwh) * 96);
              const x = 24 + idx * 23.5;
              const y = 122 - barH;
              return (
                <g key={idx}>
                  <rect x={x} y={y} width="15" height={barH} rx="2" fill="#f37021" />
                  <text x={x + 7.5} y="135" fontSize="7.5" fill="#475569" textAnchor="middle">
                    {monthLabels[idx]}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Chart 2: 5-Year Cumulative ROI vs System Cost */}
        <div style={{ border: '1px solid #cbd5e1', borderRadius: '10px', padding: '10px 12px', backgroundColor: '#ffffff' }}>
          <div style={{ fontSize: '11px', fontWeight: 900, color: '#06294e', marginBottom: '6px' }}>
            {isEn ? '5-Year Cumulative ROI vs. System Investment' : 'العائد التراكمي لـ 5 سنوات مقابل تكلفة الاستثمار'}
          </div>
          <svg viewBox="0 0 320 148" width="100%" height="140" role="img" aria-label={isEn ? 'Cumulative System ROI' : 'العائد التراكمي للنظام'}>
            <line x1="22" y1="128" x2="306" y2="128" stroke="#cbd5e1" strokeWidth="1" />
            <line
              x1="22"
              y1={Math.max(16, Math.min(124, investmentY))}
              x2="306"
              y2={Math.max(16, Math.min(124, investmentY))}
              stroke="#06294e"
              strokeWidth="1.5"
              strokeDasharray="4 3"
            />
            <text
              x="298"
              y={Math.max(12, Math.min(118, investmentY - 4))}
              fontSize="8"
              fill="#06294e"
              fontWeight="bold"
              textAnchor="end"
            >
              {isEn ? 'Investment:' : 'قيمة الاستثمار:'} {formatMoney(financials.finalTotal)}
            </text>
            {yearlyCumulativeSavings.map((cumVal, idx) => {
              const barH = Math.max(8, (cumVal / maxChartVal) * 106);
              const x = 36 + idx * 54;
              const y = 128 - barH;
              const isPaidBack = cumVal >= financials.finalTotal;
              return (
                <g key={idx}>
                  <rect
                    x={x}
                    y={y}
                    width="32"
                    height={barH}
                    rx="3"
                    fill={isPaidBack ? '#059669' : '#0284c7'}
                  />
                  <text x={x + 16} y={Math.max(12, y - 3)} fontSize="7.5" fill="#0f172a" fontWeight="bold" textAnchor="middle">
                    {Math.round(cumVal / 1000)}k
                  </text>
                  <text x={x + 16} y="140" fontSize="8" fill="#475569" textAnchor="middle">
                    {isEn ? `Year ${idx + 1}` : `السنة ${idx + 1}`}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    );
  };

  // 0. MULTI-SYSTEM EXECUTIVE COMPARISON REPORT (Only when > 1 system options exist):
  // Part A: Executive Comparison Table page(s)
  // Part B: Separate Dedicated Executive Proposal A4 page per system option
  if (quotation.isComparisonOffer && normalizedComparisonOffers.length > 1) {
    const offerChunks: typeof normalizedComparisonOffers[] = [];
    for (let i = 0; i < normalizedComparisonOffers.length; i += 4) {
      offerChunks.push(normalizedComparisonOffers.slice(i, i + 4));
    }
    const totalReportPages = offerChunks.length + normalizedComparisonOffers.length;
    const taxNoteAr =
      quotation.taxMode === 'none'
        ? 'الأسعار نهائية شاملة التوريد والتركيب والفحص والتشغيل (بدون ضريبة مضافة).'
        : quotation.taxMode === 'exclusive'
          ? `تضاف ضريبة القيمة المضافة (${vatRate}%) على الأسعار النهائية الموضحة حسب الأصول.`
          : `الأسعار النهائية شاملة التوريد والتركيب والفحص والتشغيل وضريبة القيمة المضافة (${vatRate}%).`;
    const taxNoteEn =
      quotation.taxMode === 'none'
        ? 'Final prices include supply, installation & commissioning (VAT exempt).'
        : quotation.taxMode === 'exclusive'
          ? `VAT (${vatRate}%) will be added to the listed final prices.`
          : `Final prices include supply, installation, commissioning & VAT (${vatRate}%).`;
    const recommendedOffer =
      normalizedComparisonOffers.find((o) => o.isRecommended) || normalizedComparisonOffers[0];
    const monthLabels = isEn ? MONTH_LABELS_EN : MONTH_LABELS_AR;

    return (
      <div
        data-quotation-report="comparison"
        style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
      >
        {/* ================= PART A: EXECUTIVE COMPARISON TABLE ================= */}
        {offerChunks.map((chunk, chunkIdx) => {
          const hasAnyDiscount = chunk.some(
            (o) => (o.beforeDiscountPriceIls || 0) > o.finalPriceIls
          );
          const criteriaColWidth = chunk.length <= 2 ? '26%' : chunk.length === 3 ? '22%' : '20%';
          const offerColWidth =
            chunk.length === 1
              ? '74%'
              : chunk.length === 2
                ? '37%'
                : chunk.length === 3
                  ? '26%'
                  : '20%';
          const currentPageNum = chunkIdx + 1;

          return (
            <div key={`part-a-${chunkIdx}`} className="official-a4-page" dir={docDir}>
              <div>
                {renderLetterhead(
                  chunkIdx > 0,
                  offerChunks.length > 1
                    ? isEn
                      ? `Part A · Executive Comparison (${chunkIdx + 1} / ${offerChunks.length})`
                      : `القسم أ · جدول المقارنة التنفيذية (${chunkIdx + 1} / ${offerChunks.length})`
                    : isEn
                      ? 'Part A · Executive System Comparison'
                      : 'القسم أ · التقرير التنفيذي لمقارنة الأنظمة'
                )}
                {chunkIdx === 0 && renderClientBar(true)}

                <div
                  style={{
                    marginTop: '9px',
                    backgroundColor: '#f8fafc',
                    borderRight: isEn ? '1px solid #e2e8f0' : '4px solid #06294e',
                    borderTop: '1px solid #e2e8f0',
                    borderLeft: isEn ? '4px solid #06294e' : '1px solid #e2e8f0',
                    borderBottom: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '7px 10px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '10px',
                  }}
                >
                  <div style={{ fontSize: '10px', color: '#334155', lineHeight: 1.5 }}>
                    <strong style={{ color: '#06294e' }}>
                      {isEn
                        ? `Part A — Side-by-Side Comparison (${normalizedComparisonOffers.length} System Options):`
                        : `القسم (أ) — المقارنة الفنية والمالية الشاملة (${normalizedComparisonOffers.length} خيارات):`}
                    </strong>{' '}
                    {isEn
                      ? `Compare capacities, panels, battery counts & unit capacities below. Dedicated proposal pages for each option follow in Part B (Pages ${offerChunks.length + 1}–${totalReportPages}).`
                      : `مقارنة مباشرة لقدرة الألواح وعدد البطاريات وسعة كل بطارية والسعر النهائي، وتليها صفحات عرض تفصيلية مستقلة لكل خيار في القسم (ب) (الصفحات ${offerChunks.length + 1}–${totalReportPages}).`}
                  </div>
                  {recommendedOffer && (
                    <div
                      style={{
                        backgroundColor: '#fef3c7',
                        border: '1px solid #f59e0b',
                        color: '#92400e',
                        borderRadius: '8px',
                        padding: '3px 8px',
                        fontSize: '9.5px',
                        fontWeight: 900,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      ★ {isEn ? 'Recommended:' : 'الموصى به:'} {recommendedOffer.label}
                    </div>
                  )}
                </div>

                <table
                  style={{
                    width: '100%',
                    borderCollapse: 'collapse',
                    marginTop: '9px',
                    fontSize: chunk.length >= 4 ? '9.5px' : '10.2px',
                    border: '1px solid #cbd5e1',
                  }}
                >
                  <thead>
                    <tr>
                      <th
                        style={{
                          width: criteriaColWidth,
                          backgroundColor: '#06294e',
                          color: '#ffffff',
                          padding: '7px 7px',
                          textAlign: alignStart,
                          border: '1px solid #06294e',
                          fontWeight: 900,
                        }}
                      >
                        {isEn ? 'Comparison Criteria' : 'معيار المقارنة'}
                      </th>
                      {chunk.map((offer, i) => {
                        const displayName = offer.commercialName || offer.title;
                        const techName = isEn
                          ? offer.technicalNameEn || offer.technicalName || ''
                          : offer.technicalName || '';
                        return (
                          <th
                            key={offer.id || i}
                            style={{
                              width: offerColWidth,
                              backgroundColor: offer.isRecommended ? '#b45309' : '#0f172a',
                              color: '#ffffff',
                              padding: '7px 5px',
                              textAlign: 'center',
                              border: offer.isRecommended ? '2px solid #d97706' : '1px solid #1e293b',
                              verticalAlign: 'top',
                            }}
                          >
                            <div style={{ fontSize: '9.5px', opacity: 0.92, fontWeight: 700 }}>
                              {offer.label || (isEn ? `Option ${i + 1}` : `الخيار ${i + 1}`)}
                              {offer.isRecommended ? (isEn ? ' ★ Recommended' : ' ★ موصى به') : ''}
                            </div>
                            <div style={{ fontSize: chunk.length >= 4 ? '10.5px' : '11.5px', fontWeight: 900, marginTop: '2px' }}>
                              {displayName}
                            </div>
                            {techName && techName !== displayName && (
                              <div style={{ fontSize: '8px', opacity: 0.85, fontWeight: 500, marginTop: '2px', lineHeight: 1.25 }}>
                                {techName}
                              </div>
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      {
                        label: isEn ? 'System & Phase' : 'نوع النظام والتوصيل',
                        render: (o: (typeof chunk)[number]) => (
                          <span>
                            {o.systemType === 'On-Grid'
                              ? isEn ? 'On-Grid' : 'أون-جريد'
                              : o.systemType === 'Off-Grid'
                                ? isEn ? 'Off-Grid' : 'أوف-جريد'
                                : isEn ? 'Hybrid' : 'هجين'}{' '}
                            · {isEn ? o.phaseType : o.phaseType === '3-Phase' ? '3 فاز' : '1 فاز'}
                          </span>
                        ),
                      },
                      {
                        label: isEn ? 'Inverter(s) & AC Power' : 'الانفيرتر وقدرة AC',
                        render: (o: (typeof chunk)[number]) => {
                          const invList = normalizeOfferInverters(o);
                          const totalInvKw = Number(
                            invList.reduce((s, inv) => s + Math.max(0, inv.quantity) * Math.max(0, inv.powerKw), 0).toFixed(2)
                          ) || o.inverterPowerKw || 0;
                          return (
                            <div>
                              <strong style={{ fontFamily: 'monospace', color: '#06294e' }}>
                                {totalInvKw > 0 ? `${totalInvKw} kW AC` : '—'}
                              </strong>
                              <div style={{ fontSize: '8.8px', color: '#0f172a', fontWeight: 700 }}>
                                {invList.length > 0
                                  ? invList.map((inv, idx) => (
                                      <div key={inv.id || idx}>
                                        {inv.quantity > 1 ? `${inv.quantity}× ` : ''}{[inv.brand, inv.model].filter(Boolean).join(' ')} ({inv.powerKw}kW)
                                      </div>
                                    ))
                                  : o.inverterLabel || '—'}
                              </div>
                            </div>
                          );
                        },
                      },
                      {
                        label: isEn ? 'Solar Panels & Array (kWp)' : 'الألواح وقدرة DC (kWp)',
                        render: (o: (typeof chunk)[number]) => {
                          const panelList = normalizeOfferPanels(o);
                          const invList = normalizeOfferInverters(o);
                          const kwp = computeSolarArrayKwp(o.panelCount, o.panelPowerW, o.capacityKw);
                          const totalInvKw = Number(
                            invList.reduce((s, inv) => s + Math.max(0, inv.quantity) * Math.max(0, inv.powerKw), 0).toFixed(2)
                          ) || o.inverterPowerKw || 0;
                          const dcAc = totalInvKw > 0 && kwp > 0 ? (kwp / totalInvKw).toFixed(2) : null;
                          return (
                            <div>
                              <strong style={{ fontFamily: 'monospace', fontSize: '11px', color: '#06294e' }}>
                                {kwp} kWp DC
                              </strong>
                              {dcAc && (
                                <span style={{ fontSize: '8.2px', color: '#0369a1', fontFamily: 'monospace', display: 'block' }}>
                                  DC/AC: {dcAc}
                                </span>
                              )}
                              <div style={{ color: '#475569', fontSize: '8.8px' }}>
                                {panelList.length > 0
                                  ? panelList.map((p, idx) => (
                                      <div key={p.id || idx}>
                                        {p.quantity} × {p.powerW}W ({p.brand})
                                      </div>
                                    ))
                                  : `${o.panelCount} × ${o.panelPowerW}W (${o.panelBrand})`}
                              </div>
                            </div>
                          );
                        },
                      },
                      {
                        label: isEn ? 'Battery Manufacturer & Model' : 'نوع وموديل البطارية',
                        render: (o: (typeof chunk)[number]) => {
                          const bm = normalizeOfferBatteries(o);
                          if (bm.totalKwh <= 0 && bm.totalUnits <= 0) {
                            return <span style={{ color: '#64748b' }}>{isEn ? 'No Batteries' : 'بدون بطاريات'}</span>;
                          }
                          return (
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>
                              {bm.entries.map((b, idx) => (
                                <div key={idx}>
                                  {b.brand} {b.model}
                                </div>
                              ))}
                            </div>
                          );
                        },
                      },
                      {
                        label: isEn ? 'Number of Batteries' : 'عدد البطاريات',
                        render: (o: (typeof chunk)[number]) => {
                          const bm = normalizeOfferBatteries(o);
                          return (
                            <strong style={{ fontFamily: 'monospace', fontSize: '11.5px', color: '#b45309' }}>
                              {bm.totalUnits > 0
                                ? bm.entries.length > 1
                                  ? `${bm.totalUnits} (${bm.entries.map((e) => e.quantity).join('+')})`
                                  : isEn
                                    ? `${bm.totalUnits} pcs`
                                    : `${bm.totalUnits} بطاريات`
                                : '0'}
                            </strong>
                          );
                        },
                      },
                      {
                        label: isEn ? 'Capacity per Battery (kWh)' : 'سعة البطارية الواحدة (kWh)',
                        render: (o: (typeof chunk)[number]) => {
                          const bm = normalizeOfferBatteries(o);
                          if (bm.totalUnits <= 0 && bm.totalKwh <= 0) return <span>—</span>;
                          return (
                            <strong style={{ fontFamily: 'monospace', color: '#0369a1' }}>
                              {bm.entries.length > 1
                                ? bm.entries.map((e) => `${e.capacityPerBatteryKwh} kWh`).join(' / ')
                                : `${bm.primaryUnitKwh} kWh`}
                            </strong>
                          );
                        },
                      },
                      {
                        label: isEn ? 'Total Battery Storage (kWh)' : 'إجمالي سعة التخزين (kWh)',
                        render: (o: (typeof chunk)[number]) => {
                          const bm = normalizeOfferBatteries(o);
                          if (bm.totalKwh <= 0) {
                            return <span style={{ color: '#64748b' }}>0 kWh</span>;
                          }
                          return (
                            <div>
                              <strong style={{ color: '#047857', fontFamily: 'monospace', fontSize: '11.5px' }}>
                                {bm.totalKwh} kWh
                              </strong>
                              <div style={{ fontSize: '8.5px', color: '#475569', fontFamily: 'monospace' }}>
                                {bm.entries
                                  .map((e) => `${e.quantity}×${e.capacityPerBatteryKwh}`)
                                  .join(' + ')}
                              </div>
                            </div>
                          );
                        },
                      },
                      {
                        label: isEn ? 'BOS, Protection & Scope' : 'مستلزمات التركيب والحماية (BOS)',
                        render: (o: (typeof chunk)[number]) => {
                          const extras = (o.customExtraItems || []).filter((x) => x.quantity > 0);
                          return (
                            <div style={{ fontSize: '8.8px', color: '#334155' }}>
                              <div>
                                {o.keySpecsSummary ||
                                  `${o.systemType} · ${o.phaseType} · ${o.bmsCount ? `BMS (${o.bmsCount}) · ` : ''}${isEn ? 'Mounting, DC/AC Breakers, Cables & Install' : 'هياكل، قواطع DC/AC، كوابل وتركيب'}`}
                              </div>
                              {extras.length > 0 && (
                                <div style={{ color: '#0369a1', fontWeight: 700, marginTop: '2px' }}>
                                  + {extras.slice(0, 3).map((x) => `${x.quantity}× ${x.name}`).join(' · ')}
                                  {extras.length > 3 ? ` (+${extras.length - 3})` : ''}
                                </div>
                              )}
                            </div>
                          );
                        },
                      },
                      {
                        label: isEn ? 'Est. Monthly Output & Savings' : 'الإنتاج والتوفير الشهري المتوقع',
                        render: (o: (typeof chunk)[number]) => {
                          const monthlyKwh = estimateMonthlyKwhFromPanels(
                            o.panelCount,
                            o.panelPowerW,
                            o.capacityKw
                          );
                          return (
                            <div>
                              <strong style={{ fontFamily: 'monospace', color: '#047857' }}>
                                ≈ {monthlyKwh.toLocaleString('en-US')} kWh
                              </strong>
                              <div style={{ fontFamily: 'monospace', color: '#0369a1', fontWeight: 700, fontSize: '9.5px' }}>
                                ≈ {formatMoney(Math.round(monthlyKwh * effectiveTariffIls))} / {isEn ? 'mo' : 'شهر'}
                              </div>
                            </div>
                          );
                        },
                      },
                      {
                        label: isEn ? 'Selling Price per kW (kWp)' : 'سعر البيع لكل كيلوواط (kWp)',
                        render: (o: (typeof chunk)[number]) => {
                          const perKw =
                            o.sellingPricePerKwIls ||
                            (o.capacityKw > 0 ? Math.round(o.finalPriceIls / o.capacityKw) : 0);
                          return (
                            <strong style={{ fontFamily: 'monospace', color: '#172B4D' }}>
                              {perKw > 0 ? `${formatMoney(perKw)} / kWp` : '—'}
                            </strong>
                          );
                        },
                      },
                      {
                        label: isEn ? 'Battery Price per kWh' : 'سعر التخزين لكل kWh',
                        render: (o: (typeof chunk)[number]) => {
                          const bm = normalizeOfferBatteries(o);
                          if (bm.totalKwh <= 0) return <span style={{ color: '#64748b' }}>—</span>;
                          const perBatKwh =
                            o.batterySellingPricePerKwhIls ||
                            o.pricePerKwhIls ||
                            Math.round(o.finalPriceIls / bm.totalKwh);
                          return (
                            <strong style={{ fontFamily: 'monospace', color: '#0369a1' }}>
                              {formatMoney(perBatKwh)} / kWh
                            </strong>
                          );
                        },
                      },
                      {
                        label: isEn ? 'Warranty Coverage' : 'الكفالة المعتمدة',
                        render: (o: (typeof chunk)[number]) => (
                          <span style={{ color: '#047857', fontWeight: 700, fontSize: '9px' }}>
                            {o.warrantySummary ||
                              (isEn
                                ? '12/25 yrs panels · 5 yrs inverter & batteries'
                                : '12/25 سنة للألواح · 5 سنوات للانفيرتر والبطاريات')}
                          </span>
                        ),
                      },
                      ...(hasAnyDiscount
                        ? [
                            {
                              label: isEn ? 'Price Before Discount' : 'السعر قبل الخصم',
                              render: (o: (typeof chunk)[number]) =>
                                o.beforeDiscountPriceIls && o.beforeDiscountPriceIls > o.finalPriceIls ? (
                                  <span style={{ textDecoration: 'line-through', color: '#64748b', fontFamily: 'monospace' }}>
                                    {formatMoney(o.beforeDiscountPriceIls)}
                                  </span>
                                ) : (
                                  <span>—</span>
                                ),
                            },
                          ]
                        : []),
                    ].map((row, rIdx) => (
                      <tr
                        key={row.label}
                        style={{
                          backgroundColor: rIdx % 2 === 0 ? '#ffffff' : '#f8fafc',
                          breakInside: 'avoid',
                          pageBreakInside: 'avoid',
                        }}
                      >
                        <td
                          style={{
                            padding: '5px 7px',
                            border: '1px solid #cbd5e1',
                            fontWeight: 800,
                            color: '#1e293b',
                            backgroundColor: '#f1f5f9',
                          }}
                        >
                          {row.label}
                        </td>
                        {chunk.map((o, cIdx) => (
                          <td
                            key={o.id || cIdx}
                            style={{
                              padding: '5px 5px',
                              border: o.isRecommended ? '1px solid #f59e0b' : '1px solid #cbd5e1',
                              backgroundColor: o.isRecommended ? '#fffbeb' : undefined,
                              textAlign: 'center',
                              color: '#0f172a',
                              lineHeight: 1.38,
                            }}
                          >
                            {row.render(o)}
                          </td>
                        ))}
                      </tr>
                    ))}

                    {/* Final Customer Price Row */}
                    <tr style={{ breakInside: 'avoid', pageBreakInside: 'avoid' }}>
                      <td
                        style={{
                          padding: '8px 7px',
                          border: '2px solid #06294e',
                          backgroundColor: '#06294e',
                          color: '#ffffff',
                          fontWeight: 900,
                          fontSize: '11px',
                        }}
                      >
                        {isEn ? 'Final Customer Price' : 'السعر النهائي للعميل'}
                      </td>
                      {chunk.map((o, cIdx) => {
                        const bm = normalizeOfferBatteries(o);
                        const perKwh =
                          bm.totalKwh > 0
                            ? o.pricePerKwhIls || Math.round(o.finalPriceIls / bm.totalKwh)
                            : 0;
                        return (
                          <td
                            key={o.id || cIdx}
                            style={{
                              padding: '8px 5px',
                              border: o.isRecommended ? '2px solid #d97706' : '2px solid #06294e',
                              backgroundColor: o.isRecommended ? '#fef3c7' : '#f8fafc',
                              textAlign: 'center',
                            }}
                          >
                            <div
                              style={{
                                fontFamily: 'monospace',
                                fontWeight: 900,
                                fontSize: chunk.length >= 4 ? '13px' : '15.5px',
                                color: '#b45309',
                              }}
                            >
                              {formatMoney(o.finalPriceIls)}
                            </div>
                            {perKwh > 0 && (
                              <div style={{ fontSize: '8.5px', color: '#0369a1', fontFamily: 'monospace', fontWeight: 700, marginTop: '1px' }}>
                                {formatMoney(perKwh)} / kWh
                              </div>
                            )}
                            {selectedCurrency !== 'ILS' && (
                              <div style={{ fontSize: '8.5px', color: '#06294e', fontFamily: 'monospace' }}>
                                ≈ {formatForeignCurrency(o.finalPriceIls)}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  </tbody>
                </table>

                <div
                  style={{
                    marginTop: '8px',
                    fontSize: '9.5px',
                    color: '#334155',
                    fontWeight: 700,
                    backgroundColor: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    padding: '6px 9px',
                  }}
                >
                  {isEn ? 'Pricing & Scope Note:' : 'ملاحظة التسعير ونطاق العمل:'}{' '}
                  {isEn ? taxNoteEn : taxNoteAr}
                </div>
              </div>

              <div
                style={{
                  marginTop: '8px',
                  fontSize: '9px',
                  color: '#64748b',
                  display: 'flex',
                  justifyContent: 'space-between',
                  borderTop: '1px solid #e2e8f0',
                  paddingTop: '5px',
                }}
              >
                <span>
                  {companyName} — {isEn ? `Page ${currentPageNum} of ${totalReportPages}` : `صفحة ${currentPageNum} من ${totalReportPages}`}
                </span>
                <span>
                  {isEn
                    ? `Part B individual executive proposals follow (${offerChunks.length + 1}–${totalReportPages}) · ${quotation.quotationNumber}`
                    : `يتبع في القسم (ب) العروض التفصيلية المستقلة لكل خيار (${offerChunks.length + 1}–${totalReportPages}) · ${quotation.quotationNumber}`}
                </span>
              </div>
            </div>
          );
        })}

        {/* ================= PART B: DEDICATED EXECUTIVE PROPOSAL PAGE PER OPTION ================= */}
        {normalizedComparisonOffers.map((offer, offerIdx) => {
          const bm = normalizeOfferBatteries(offer);
          const arrayKwp = computeSolarArrayKwp(offer.panelCount, offer.panelPowerW, offer.capacityKw);
          const monthlyKwh = estimateMonthlyKwhFromPanels(
            offer.panelCount,
            offer.panelPowerW,
            offer.capacityKw
          );
          const annualKwh = Math.round(monthlyKwh * 12);
          const monthlySavingsIls = Math.round(monthlyKwh * effectiveTariffIls);
          const annualSavingsIls = Math.round(annualKwh * effectiveTariffIls);
          const paybackYrs =
            annualSavingsIls > 0 ? Number((offer.finalPriceIls / annualSavingsIls).toFixed(1)) : 0;
          const perKwhIls =
            bm.totalKwh > 0 ? offer.pricePerKwhIls || Math.round(offer.finalPriceIls / bm.totalKwh) : 0;
          const discountVal =
            offer.beforeDiscountPriceIls && offer.beforeDiscountPriceIls > offer.finalPriceIls
              ? Math.round(offer.beforeDiscountPriceIls - offer.finalPriceIls)
              : Math.max(0, Number(offer.discountIls) || 0);
          const priceBeforeDisc =
            offer.beforeDiscountPriceIls && offer.beforeDiscountPriceIls > offer.finalPriceIls
              ? offer.beforeDiscountPriceIls
              : discountVal > 0
                ? offer.finalPriceIls + discountVal
                : offer.finalPriceIls;

          const monthlyBars = MONTHLY_IRRADIANCE_FACTORS.map((f) =>
            Math.max(10, Math.round(monthlyKwh * f))
          );
          const maxBarKwh = Math.max(100, ...monthlyBars);

          const optionBenefits =
            offer.systemBenefits && offer.systemBenefits.length > 0
              ? offer.systemBenefits
              : isEn
                ? [
                    `Engineered ${arrayKwp} kWp solar array using ${offer.panelCount} × ${offer.panelPowerW}W ${offer.panelBrand} modules.`,
                    bm.totalKwh > 0
                      ? `Reliable energy storage: ${bm.qtyCapTextEn}.`
                      : 'High-efficiency grid-interactive inverter architecture.',
                    'Includes galvanized mounting structure, DC/AC protection breakers, cabling, installation & commissioning.',
                  ]
                : [
                    `مصفوفة شمسية بقدرة ${arrayKwp} kWp مكونة من ${offer.panelCount} لوح ${offer.panelBrand} بقدرة ${offer.panelPowerW}W للوح.`,
                    bm.totalKwh > 0
                      ? `منظومة تخزين طاقة: ${bm.qtyCapTextAr}.`
                      : 'نظام عاكس عالي الكفاءة مرتبط بالشبكة مع حماية كاملة.',
                    'شامل الهياكل المجلفنة وقواطع الحماية DC/AC والكوابل وأعمال التركيب والفحص والتشغيل.',
                  ];

          const pageNumber = offerChunks.length + offerIdx + 1;
          const isFinalPage = pageNumber === totalReportPages;
          const panelLines = normalizeOfferPanels(offer);
          const inverterLines = normalizeOfferInverters(offer);
          const totalInvAcKw =
            Number(
              inverterLines.reduce((s, inv) => s + Math.max(0, inv.quantity) * Math.max(0, inv.powerKw), 0).toFixed(2)
            ) ||
            offer.inverterPowerKw ||
            0;
          const totalInvUnits =
            inverterLines.reduce((s, inv) => s + Math.max(0, inv.quantity), 0) ||
            Math.max(1, offer.inverterQty || 1);
          const displayTitle = offer.commercialName || offer.title;
          const techTitle = isEn
            ? offer.technicalNameEn || offer.technicalName || ''
            : offer.technicalName || '';
          const extrasList = (offer.customExtraItems || []).filter((x) => x.quantity > 0);
          const optionNarrative = isEn
            ? `${offer.label || `Option ${offerIdx + 1}`} (${displayTitle}) delivers a balanced ${offer.systemType} ${offer.phaseType} solar solution with ${arrayKwp} kWp PV array and ${totalInvAcKw > 0 ? `${totalInvAcKw} kW AC` : ''} inverter${
                bm.totalKwh > 0
                  ? ` plus ${bm.totalUnits} lithium batteries × ${bm.entries.length > 1 ? bm.entries.map((e) => `${e.capacityPerBatteryKwh} kWh`).join(' + ') : `${bm.primaryUnitKwh} kWh`} (${bm.totalKwh} kWh total storage)`
                  : ''
              }, generating an estimated ${monthlyKwh.toLocaleString('en-US')} kWh per month.`
            : `يقدم ${offer.label || `الخيار ${offerIdx + 1}`} (${displayTitle}) حلاً هندسياً متكاملاً بنظام ${offer.systemType === 'On-Grid' ? 'أون-جريد' : offer.systemType === 'Off-Grid' ? 'أوف-جريد' : 'هجين'} (${offer.phaseType === '3-Phase' ? '3 فاز' : '1 فاز'}) بقدرة ألواح ${arrayKwp} kWp وقدرة انفيرتر ${totalInvAcKw > 0 ? `${totalInvAcKw} kW AC` : offer.inverterLabel || 'عالي الكفاءة'}${
                bm.totalKwh > 0
                  ? ` وعدد ${bm.totalUnits} بطارية تخزين (${bm.qtyCapTextAr})`
                  : ''
              } لإنتاج شهري متوقع يقارب ${monthlyKwh.toLocaleString('en-US')} kWh.`;

          return (
            <div key={`part-b-${offer.id || offerIdx}`} className="official-a4-page" dir={docDir}>
              <div>
                {renderLetterhead(
                  true,
                  isEn
                    ? `Part B · ${offer.label || `Option ${offerIdx + 1}`} Executive Proposal (${offerIdx + 1}/${normalizedComparisonOffers.length})`
                    : `القسم ب · العرض التنفيذي للخيار ${offerIdx + 1} من ${normalizedComparisonOffers.length}`
                )}

                {/* Compact Client + Option Header Strip */}
                <div
                  style={{
                    marginTop: '8px',
                    borderRadius: '10px',
                    padding: '9px 12px',
                    backgroundColor: offer.isRecommended ? '#78350f' : '#06294e',
                    color: '#ffffff',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: '12px',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span
                        style={{
                          backgroundColor: offer.isRecommended ? '#fbbf24' : '#0284c7',
                          color: offer.isRecommended ? '#78350f' : '#ffffff',
                          fontSize: '9.5px',
                          fontWeight: 900,
                          padding: '2px 8px',
                          borderRadius: '6px',
                        }}
                      >
                        {offer.label || (isEn ? `Option ${offerIdx + 1}` : `الخيار ${offerIdx + 1}`)}
                      </span>
                      {offer.isRecommended && (
                        <span
                          style={{
                            backgroundColor: '#fef3c7',
                            color: '#92400e',
                            fontSize: '9px',
                            fontWeight: 900,
                            padding: '2px 7px',
                            borderRadius: '6px',
                          }}
                        >
                          ★ {isEn ? 'RECOMMENDED OPTION' : 'الخيار الموصى به'}
                        </span>
                      )}
                      <span style={{ fontSize: '9.5px', color: '#e2e8f0' }}>
                        {isEn ? 'Client:' : 'للعميل:'} <strong>{quotation.clientName || '—'}</strong>
                      </span>
                    </div>
                    <div style={{ fontSize: '15px', fontWeight: 900, marginTop: '3px' }}>
                      {displayTitle}
                    </div>
                    {techTitle && techTitle !== displayTitle && (
                      <div style={{ fontSize: '9px', color: '#fde68a', marginTop: '1px' }}>
                        {techTitle}
                      </div>
                    )}
                    <div style={{ fontSize: '9.5px', color: '#cbd5e1', marginTop: '2px', fontFamily: 'monospace' }}>
                      {offer.systemType} · {isEn ? offer.phaseType : offer.phaseType === '3-Phase' ? '3 فاز' : '1 فاز'} · PV: {arrayKwp} kWp · AC: {totalInvAcKw} kW ·{' '}
                      {bm.totalKwh > 0 ? bm.qtyCapTextAr : isEn ? 'No Batteries' : 'بدون بطاريات'}
                    </div>
                  </div>

                  <div style={{ textAlign: alignEnd, flexShrink: 0 }}>
                    <div style={{ fontSize: '9px', color: '#fde68a', fontWeight: 700 }}>
                      {isEn ? 'Final Customer Price' : 'السعر النهائي للعميل'}
                    </div>
                    {discountVal > 0 && (
                      <div style={{ fontSize: '9.5px', color: '#fca5a5', textDecoration: 'line-through', fontFamily: 'monospace' }}>
                        {formatMoney(priceBeforeDisc)}
                      </div>
                    )}
                    <div style={{ fontSize: '19px', fontWeight: 900, color: '#fbbf24', fontFamily: 'monospace', lineHeight: 1.15 }}>
                      {formatMoney(offer.finalPriceIls)}
                    </div>
                    {perKwhIls > 0 && (
                      <div style={{ fontSize: '9px', color: '#e0f2fe', fontFamily: 'monospace', marginTop: '2px' }}>
                        {formatMoney(perKwhIls)} / kWh
                      </div>
                    )}
                  </div>
                </div>

                {/* Executive Overview Narrative */}
                <div
                  style={{
                    marginTop: '8px',
                    backgroundColor: '#f8fafc',
                    borderRight: isEn ? '1px solid #e2e8f0' : '3px solid #f37021',
                    borderLeft: isEn ? '3px solid #f37021' : '1px solid #e2e8f0',
                    borderTop: '1px solid #e2e8f0',
                    borderBottom: '1px solid #e2e8f0',
                    borderRadius: '8px',
                    padding: '7px 10px',
                    fontSize: '10px',
                    color: '#334155',
                    lineHeight: 1.5,
                  }}
                >
                  <strong style={{ color: '#06294e' }}>
                    {isEn ? 'Executive Summary: ' : 'الملخص التنفيذي للخيار: '}
                  </strong>
                  {optionNarrative}
                </div>

                {/* 3-Card Core Hardware Breakdown (Panels · Inverter · Explicit Battery Breakdown) */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr 1.35fr',
                    gap: '8px',
                    marginTop: '8px',
                  }}
                >
                  {/* Panels Card */}
                  <div style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '7px 9px', backgroundColor: '#ffffff' }}>
                    <div style={{ fontSize: '9.5px', fontWeight: 900, color: '#06294e', borderBottom: '1px solid #e2e8f0', paddingBottom: '3px', marginBottom: '4px', display: 'flex', justifyContent: 'space-between' }}>
                      <span>☀️ {isEn ? 'Solar PV Array' : 'مصفوفة الألواح'}</span>
                      <span style={{ fontFamily: 'monospace', color: '#0369a1' }}>{arrayKwp} kWp</span>
                    </div>
                    <div style={{ fontSize: '9.2px', color: '#0f172a', lineHeight: 1.4 }}>
                      {panelLines.length > 0 ? (
                        panelLines.map((pan, pIdx) => (
                          <div key={pan.id || pIdx} style={{ marginBottom: pIdx < panelLines.length - 1 ? '3px' : 0 }}>
                            <div style={{ fontWeight: 800 }}>{pan.brand} {pan.model || ''}</div>
                            <div style={{ fontFamily: 'monospace', color: '#475569' }}>
                              {pan.quantity} × {pan.powerW}W ({Number(((pan.quantity * pan.powerW) / 1000).toFixed(2))} kWp)
                            </div>
                          </div>
                        ))
                      ) : (
                        <>
                          <div style={{ fontWeight: 800 }}>{offer.panelBrand}</div>
                          <div style={{ fontFamily: 'monospace', color: '#475569' }}>
                            {offer.panelCount} × {offer.panelPowerW}W
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Inverter Card */}
                  <div style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '7px 9px', backgroundColor: '#ffffff' }}>
                    <div style={{ fontSize: '9.5px', fontWeight: 900, color: '#06294e', borderBottom: '1px solid #e2e8f0', paddingBottom: '3px', marginBottom: '4px', display: 'flex', justifyContent: 'space-between' }}>
                      <span>⚡ {isEn ? 'Inverter (AC)' : 'الانفيرتر (AC)'}</span>
                      <span style={{ fontFamily: 'monospace', color: '#06294e' }}>{totalInvAcKw} kW</span>
                    </div>
                    <div style={{ fontSize: '9.2px', color: '#0f172a', lineHeight: 1.4 }}>
                      {inverterLines.length > 0 ? (
                        inverterLines.map((inv, iIdx) => (
                          <div key={inv.id || iIdx} style={{ marginBottom: iIdx < inverterLines.length - 1 ? '3px' : 0 }}>
                            <div style={{ fontWeight: 800 }}>{[inv.brand, inv.model].filter(Boolean).join(' ')}</div>
                            <div style={{ fontFamily: 'monospace', color: '#475569' }}>
                              {inv.quantity} × {inv.powerKw} kW · {inv.phase || offer.phaseType}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div style={{ fontWeight: 800 }}>{offer.inverterLabel || '—'}</div>
                      )}
                    </div>
                    <div style={{ fontSize: '8.8px', color: '#06294e', fontWeight: 700, marginTop: '3px' }}>
                      {totalInvUnits} {isEn ? 'Unit(s)' : 'وحدة'} · {offer.systemType} · {isEn ? offer.phaseType : offer.phaseType === '3-Phase' ? '3 فاز' : '1 فاز'}
                    </div>
                  </div>

                  {/* Battery Storage Card (Explicit Qty × Unit kWh = Total kWh) */}
                  <div style={{ border: '1.5px solid #059669', borderRadius: '8px', padding: '7px 9px', backgroundColor: '#f0fdf4' }}>
                    <div style={{ fontSize: '9.5px', fontWeight: 900, color: '#065f46', borderBottom: '1px solid #bbf7d0', paddingBottom: '3px', marginBottom: '4px', display: 'flex', justifyContent: 'space-between' }}>
                      <span>🔋 {isEn ? 'Battery Storage Breakdown' : 'تفاصيل بطاريات التخزين'}</span>
                      <span style={{ fontFamily: 'monospace' }}>{bm.totalKwh} kWh</span>
                    </div>
                    {bm.entries.length > 0 ? (
                      <div style={{ fontSize: '9.3px', color: '#0f172a', lineHeight: 1.45 }}>
                        {bm.entries.map((b, idx) => (
                          <div key={idx} style={{ marginBottom: idx < bm.entries.length - 1 ? '3px' : 0 }}>
                            <div style={{ fontWeight: 800 }}>{b.brand} {b.model}</div>
                            <div style={{ fontFamily: 'monospace', color: '#047857', fontWeight: 700 }}>
                              {isEn
                                ? `Qty: ${b.quantity} × ${b.capacityPerBatteryKwh} kWh = ${Number((b.quantity * b.capacityPerBatteryKwh).toFixed(2))} kWh`
                                : `العدد: ${b.quantity} × ${b.capacityPerBatteryKwh} kWh/بطارية = ${Number((b.quantity * b.capacityPerBatteryKwh).toFixed(2))} kWh`}
                            </div>
                          </div>
                        ))}
                        <div style={{ borderTop: '1px dashed #86efac', marginTop: '3px', paddingTop: '2px', fontSize: '9px', color: '#065f46', fontWeight: 800 }}>
                          {isEn
                            ? `Total: ${bm.totalUnits} batteries · ${bm.totalKwh} kWh`
                            : `الإجمالي: ${bm.totalUnits} بطارية · ${bm.totalKwh} kWh`}
                          {(offer.bmsCount || 0) > 0 ? ` · BMS (${offer.bmsCount})` : ''}
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: '9.5px', color: '#64748b' }}>
                        {isEn ? 'No Storage Batteries (0 × 0 kWh = 0 kWh)' : 'بدون بطاريات تخزين (0 kWh)'}
                      </div>
                    )}
                  </div>
                </div>

                {/* Middle Row: Key Benefits & KPIs + Compact Production Chart */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1.15fr 1fr',
                    gap: '10px',
                    marginTop: '8px',
                  }}
                >
                  {/* Key Specs, Benefits & ROI KPIs */}
                  <div style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '8px 10px', backgroundColor: '#ffffff', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ fontSize: '10px', fontWeight: 900, color: '#06294e', borderBottom: '1px solid #e2e8f0', paddingBottom: '3px', marginBottom: '5px' }}>
                        {isEn ? 'Key System Benefits & Technical Highlights' : 'المزايا والمواصفات الهندسية الرئيسية'}
                      </div>
                      <ul style={{ margin: 0, paddingRight: isEn ? 0 : '14px', paddingLeft: isEn ? '14px' : 0, fontSize: '9.3px', color: '#334155', lineHeight: 1.48, listStyleType: 'disc' }}>
                        {optionBenefits.slice(0, 3).map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                        gap: '6px',
                        marginTop: '7px',
                        paddingTop: '6px',
                        borderTop: '1px dashed #cbd5e1',
                      }}
                    >
                      <div style={{ backgroundColor: '#f8fafc', borderRadius: '6px', padding: '4px 6px', textAlign: 'center' }}>
                        <div style={{ fontSize: '8px', color: '#64748b' }}>{isEn ? 'Monthly Output' : 'الإنتاج الشهري'}</div>
                        <div style={{ fontSize: '10px', fontWeight: 900, color: '#047857', fontFamily: 'monospace' }}>
                          ≈ {monthlyKwh.toLocaleString('en-US')} kWh
                        </div>
                      </div>
                      <div style={{ backgroundColor: '#f8fafc', borderRadius: '6px', padding: '4px 6px', textAlign: 'center' }}>
                        <div style={{ fontSize: '8px', color: '#64748b' }}>{isEn ? 'Monthly Savings' : 'التوفير الشهري'}</div>
                        <div style={{ fontSize: '10px', fontWeight: 900, color: '#0369a1', fontFamily: 'monospace' }}>
                          ≈ {formatMoney(monthlySavingsIls)}
                        </div>
                      </div>
                      <div style={{ backgroundColor: '#f8fafc', borderRadius: '6px', padding: '4px 6px', textAlign: 'center' }}>
                        <div style={{ fontSize: '8px', color: '#64748b' }}>{isEn ? 'Est. Payback' : 'فترة الاسترداد'}</div>
                        <div style={{ fontSize: '10px', fontWeight: 900, color: '#06294e', fontFamily: 'monospace' }}>
                          {paybackYrs > 0 ? `≈ ${paybackYrs} ${isEn ? 'yrs' : 'سنة'}` : '—'}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Compact Monthly Solar Production Chart */}
                  <div style={{ border: '1px solid #cbd5e1', borderRadius: '8px', padding: '8px 10px', backgroundColor: '#ffffff' }}>
                    <div style={{ fontSize: '10px', fontWeight: 900, color: '#06294e', marginBottom: '2px' }}>
                      {isEn ? 'Estimated Monthly Solar Output (kWh)' : 'تقدير الإنتاج الشهري للطاقة (kWh)'}
                    </div>
                    <div style={{ fontSize: '8.5px', color: '#64748b', marginBottom: '4px' }}>
                      {isEn
                        ? `Est. Annual Yield: ${annualKwh.toLocaleString('en-US')} kWh · Savings ≈ ${formatMoney(annualSavingsIls)}/yr`
                        : `الإنتاج السنوي التقديري: ${annualKwh.toLocaleString('en-US')} kWh · التوفير ≈ ${formatMoney(annualSavingsIls)}/سنة`}
                    </div>
                    <svg viewBox="0 0 320 112" width="100%" height="96" role="img" aria-label={isEn ? 'Monthly Solar Output' : 'الإنتاج الشهري'}>
                      <line x1="18" y1="92" x2="308" y2="92" stroke="#cbd5e1" strokeWidth="1" />
                      {monthlyBars.map((val, idx) => {
                        const barH = Math.max(5, (val / maxBarKwh) * 74);
                        const x = 22 + idx * 23.5;
                        const y = 92 - barH;
                        return (
                          <g key={idx}>
                            <rect x={x} y={y} width="15" height={barH} rx="2" fill={offer.isRecommended ? '#d97706' : '#0284c7'} />
                            <text x={x + 7.5} y="105" fontSize="7.5" fill="#475569" textAnchor="middle">
                              {monthLabels[idx]}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  </div>
                </div>

                {/* Customer-Facing Financial & Scope Summary (No internal cost/profit leaked) */}
                <div
                  style={{
                    marginTop: '8px',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    padding: '8px 10px',
                    backgroundColor: '#fffbeb',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div>
                      <div style={{ fontSize: '10px', fontWeight: 900, color: '#92400e' }}>
                        {isEn ? 'Turnkey Package Scope & Customer Investment' : 'نطاق التوريد والتركيب والاستثمار النهائي للعميل'}
                      </div>
                      <div style={{ fontSize: '9px', color: '#475569', marginTop: '2px' }}>
                        {isEn
                          ? `Includes solar modules, inverter, ${bm.totalKwh > 0 ? 'storage batteries, ' : ''}galvanized mounting structure, DC/AC protection breakers, solar cables, installation & testing.`
                          : `يشمل الألواح الشمسية والانفيرتر${bm.totalKwh > 0 ? ' والبطاريات' : ''} والهياكل المعدنية المجلفنة وقواطع الحماية DC/AC والكوابل وأعمال التركيب والفحص والتشغيل.`}
                      </div>
                      {extrasList.length > 0 && (
                        <div style={{ fontSize: '8.5px', color: '#0369a1', fontWeight: 700, marginTop: '2px' }}>
                          {isEn ? 'Additional BOS / Accessories: ' : 'مكونات وإضافات مخصصة: '}
                          {extrasList.slice(0, 6).map((x) => `${x.quantity}× ${x.name}`).join(' · ')}
                          {extrasList.length > 6 ? ` (+${extrasList.length - 6})` : ''}
                        </div>
                      )}
                      <div style={{ fontSize: '8.8px', color: '#047857', fontWeight: 700, marginTop: '2px' }}>
                        🛡️ {isEn ? 'Warranty:' : 'الكفالة:'}{' '}
                        {offer.warrantySummary ||
                          (isEn
                            ? '12/25 yrs panels · 5 yrs inverter & batteries'
                            : '12/25 سنة للألواح · 5 سنوات للانفيرتر والبطاريات')}
                      </div>
                    </div>

                    <div style={{ textAlign: alignEnd, minWidth: '175px' }}>
                      {discountVal > 0 && (
                        <div style={{ fontSize: '9.5px', color: '#475569' }}>
                          <span>{isEn ? 'Before Discount: ' : 'قبل الخصم: '}</span>
                          <span style={{ fontFamily: 'monospace', textDecoration: 'line-through' }}>
                            {formatMoney(priceBeforeDisc)}
                          </span>
                          <span style={{ color: '#be123c', fontWeight: 800, marginRight: isEn ? 0 : '6px', marginLeft: isEn ? '6px' : 0 }}>
                            (-{formatMoney(discountVal)})
                          </span>
                        </div>
                      )}
                      <div style={{ fontSize: '15px', fontWeight: 900, color: '#b45309', fontFamily: 'monospace' }}>
                        {isEn ? 'Final Price: ' : 'السعر النهائي: '}
                        {formatMoney(offer.finalPriceIls)}
                      </div>
                      <div style={{ fontSize: '8.5px', color: '#64748b' }}>
                        {isEn ? taxNoteEn : taxNoteAr}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {isFinalPage ? (
                renderNotesAndApprovals(true, pageNumber, totalReportPages)
              ) : (
                <div
                  style={{
                    marginTop: '6px',
                    fontSize: '9px',
                    color: '#64748b',
                    display: 'flex',
                    justifyContent: 'space-between',
                    borderTop: '1px solid #e2e8f0',
                    paddingTop: '4px',
                  }}
                >
                  <span>{companyName} — {companyLocation}</span>
                  <span>
                    {isEn ? `Page ${pageNumber} of ${totalReportPages}` : `صفحة ${pageNumber} من ${totalReportPages}`} · {quotation.quotationNumber}
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  // 1. COMPACT TEMPLATE: Strictly 1 A4 Page
  if (template === 'compact') {
    const compactItems = items.slice(0, 12);
    return (
      <div data-quotation-report="compact">
        <div
          className="official-a4-page official-a4-page--compact"
          dir={docDir}
          style={{
            padding: '10mm 13mm',
            height: '296mm',
            minHeight: '296mm',
            maxHeight: '296mm',
          }}
        >
          <div>
            {renderLetterhead(true, isEn ? 'Compact Quotation' : 'عرض سعر مختصر')}
            {renderClientBar(true)}
            {renderComponentsTable(compactItems, 0, true)}
            {items.length > 12 && (
              <div style={{ fontSize: '9.5px', color: '#64748b', marginTop: '4px' }}>
                {isEn
                  ? `+ (${items.length - 12}) additional items included in final total.`
                  : `+ (${items.length - 12}) بنود إضافية مشمولة ضمن الإجمالي النهائي للعرض.`}
              </div>
            )}
            {renderFinancialSummary(true)}
            {renderSystemAndTechSummary(true)}
          </div>
          {renderNotesAndApprovals(true, 1, 1)}
        </div>
      </div>
    );
  }

  // 2. EXECUTIVE TEMPLATE: Cover / Executive Analysis Page + Itemized Financial Pages
  if (template === 'executive') {
    const itemChunks = chunkItems(items, 10, 14);
    const executiveNarrative =
      quotation.systemDescription?.trim() ||
      (isEn
        ? `This solar power system is engineered at ${sys.totalKwp} kWp total capacity to ensure reliable energy independence and reduce monthly electricity bills using ${sys.panelLabel} panels and ${sys.inverterLabel} inverter${
            sys.totalBatteryKwh > 0 ? ` paired with ${sys.batteryLabel ? `${sys.batteryLabel}: ` : ''}${sys.batteryQtyCapText || `${sys.batteryCount} × ${sys.batteryUnitKwh} kWh = ${sys.totalBatteryKwh} kWh`}` : ''
          } in accordance with highest engineering safety standards.`
        : `تم تصميم هذه المنظومة الشمسية بقدرة إجمالية ${sys.totalKwp} kWp لتوفير استقرار عالٍ للطاقة وتقليل فاتورة الكهرباء الشهرية بنسبة مثالية، باستخدام ألواح ${sys.panelLabel} وانفيرتر ${sys.inverterLabel}${
            sys.totalBatteryKwh > 0 ? ` مع ${sys.batteryLabel ? `${sys.batteryLabel}: ` : ''}${sys.batteryQtyCapText || `${sys.batteryCount} × ${sys.batteryUnitKwh} kWh = ${sys.totalBatteryKwh} kWh`}` : ''
          } وفق أعلى معايير السلامة والحماية الهندسية.`);

    return (
      <div data-quotation-report="executive" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Page 1: Executive Overview, ROI & Production Charts */}
        <div className="official-a4-page" dir={docDir}>
          <div>
            {renderLetterhead(false, isEn ? 'Executive Summary & ROI' : 'الملخص التنفيذي والجدوى')}
            {renderClientBar(false)}

            <div
              style={{
                marginTop: '14px',
                backgroundColor: '#f8fafc',
                borderRight: isEn ? '1px solid #e2e8f0' : '4px solid #f37021',
                borderTop: '1px solid #e2e8f0',
                borderLeft: isEn ? '4px solid #f37021' : '1px solid #e2e8f0',
                borderBottom: '1px solid #e2e8f0',
                borderRadius: '8px',
                padding: '12px 14px',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 900, color: '#06294e', marginBottom: '4px' }}>
                {isEn ? 'Proposed System Overview' : 'نظرة عامة على النظام المقترح'}
              </div>
              <p style={{ margin: 0, fontSize: '11.5px', color: '#334155', lineHeight: 1.75 }}>
                {executiveNarrative}
              </p>
            </div>

            {/* Executive KPI Grid */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                gap: '10px',
                marginTop: '14px',
              }}
            >
              <div style={{ border: '1px solid #cbd5e1', borderRadius: '10px', padding: '10px', backgroundColor: '#ffffff' }}>
                <div style={{ fontSize: '10px', color: '#64748b' }}>{isEn ? 'Final Investment' : 'قيمة الاستثمار النهائية'}</div>
                <div style={{ fontSize: '15px', fontWeight: 900, color: '#d97706', fontFamily: 'monospace', marginTop: '3px' }}>
                  {formatMoney(financials.finalTotal)}
                </div>
              </div>
              <div style={{ border: '1px solid #cbd5e1', borderRadius: '10px', padding: '10px', backgroundColor: '#ffffff' }}>
                <div style={{ fontSize: '10px', color: '#64748b' }}>{isEn ? 'Est. Monthly Savings' : 'التوفير الشهري المتوقع'}</div>
                <div style={{ fontSize: '15px', fontWeight: 900, color: '#047857', fontFamily: 'monospace', marginTop: '3px' }}>
                  {formatMoney(sys.expectedMonthlySavingsIls)}
                </div>
              </div>
              <div style={{ border: '1px solid #cbd5e1', borderRadius: '10px', padding: '10px', backgroundColor: '#ffffff' }}>
                <div style={{ fontSize: '10px', color: '#64748b' }}>{isEn ? 'Est. Annual Savings' : 'التوفير السنوي المتوقع'}</div>
                <div style={{ fontSize: '15px', fontWeight: 900, color: '#0369a1', fontFamily: 'monospace', marginTop: '3px' }}>
                  {formatMoney(sys.expectedAnnualSavingsIls)}
                </div>
              </div>
              <div style={{ border: '1px solid #cbd5e1', borderRadius: '10px', padding: '10px', backgroundColor: '#ffffff' }}>
                <div style={{ fontSize: '10px', color: '#64748b' }}>{isEn ? 'Payback Period' : 'فترة استرداد رأس المال'}</div>
                <div style={{ fontSize: '15px', fontWeight: 900, color: '#06294e', fontFamily: 'monospace', marginTop: '3px' }}>
                  {sys.paybackYears > 0 ? `${sys.paybackYears} ${isEn ? 'yrs' : 'سنة'}` : '—'}
                </div>
              </div>
            </div>

            {renderSystemAndTechSummary(false)}
            {renderExecutiveCharts()}
          </div>

          <div
            style={{
              marginTop: '10px',
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '9.5px',
              color: '#64748b',
              borderTop: '1px solid #e2e8f0',
              paddingTop: '6px',
            }}
          >
            <span>{companyName} — {isEn ? `Page 1 of ${1 + itemChunks.length}` : `صفحة 1 من ${1 + itemChunks.length}`}</span>
            <span>
              {showItemPrices
                ? isEn ? 'Itemized prices and components on next page' : 'تفاصيل المكونات والأسعار في الصفحة التالية'
                : isEn ? 'Component schedule and final total on next page' : 'جدول المكونات والسعر النهائي في الصفحة التالية'}
            </span>
          </div>
        </div>

        {/* Page 2+: Detailed Components Table, Financials, Notes & Approvals */}
        {itemChunks.map((chunk, chunkIdx) => {
          const isLast = chunkIdx === itemChunks.length - 1;
          const startIdx =
            chunkIdx === 0 ? 0 : 10 + (chunkIdx - 1) * 14;
          return (
            <div key={chunkIdx} className="official-a4-page" dir={docDir}>
              <div>
                {renderLetterhead(
                  true,
                  `${showItemPrices ? (isEn ? 'Bill of Materials & Pricing' : 'جدول المكونات والتكاليف') : isEn ? 'Components & Final Total' : 'جدول المكونات والسعر النهائي'} (${chunkIdx + 2} / ${1 + itemChunks.length})`
                )}
                {chunkIdx === 0 && renderClientBar(true)}
                {renderComponentsTable(chunk, startIdx, false)}
                {isLast && renderFinancialSummary(false)}
              </div>
              {isLast ? (
                renderNotesAndApprovals(false, chunkIdx + 2, 1 + itemChunks.length)
              ) : (
                <div
                  style={{
                    fontSize: '9.5px',
                    color: '#64748b',
                    display: 'flex',
                    justifyContent: 'space-between',
                    borderTop: '1px solid #e2e8f0',
                    paddingTop: '6px',
                  }}
                >
                  <span>{isEn ? `Page ${chunkIdx + 2} of ${1 + itemChunks.length}` : `صفحة ${chunkIdx + 2} من ${1 + itemChunks.length}`}</span>
                  <span>{isEn ? `Continued on next page — ${quotation.quotationNumber}` : `يتبع في الصفحة التالية — ${quotation.quotationNumber}`}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    );
  }

  // 3. PROFESSIONAL TEMPLATE (Default — clean white A4 report)
  const profChunks = chunkItems(items, 8, 13);
  return (
    <div data-quotation-report="professional" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {profChunks.map((chunk, chunkIdx) => {
        const isLast = chunkIdx === profChunks.length - 1;
        const startIdx = chunkIdx === 0 ? 0 : 8 + (chunkIdx - 1) * 13;
        return (
          <div key={chunkIdx} className="official-a4-page" dir={docDir}>
            <div>
              {renderLetterhead(
                chunkIdx > 0,
                chunkIdx > 0
                  ? isEn
                    ? `Quotation Continued (${chunkIdx + 1} / ${profChunks.length})`
                    : `تابع عرض السعر (${chunkIdx + 1} / ${profChunks.length})`
                  : undefined
              )}
              {chunkIdx === 0 && renderClientBar(false)}
              {renderComponentsTable(chunk, startIdx, false)}
              {isLast && renderFinancialSummary(false)}
              {isLast && renderSystemAndTechSummary(false)}
            </div>
            {isLast ? (
              renderNotesAndApprovals(false, chunkIdx + 1, profChunks.length)
            ) : (
              <div
                style={{
                  fontSize: '9.5px',
                  color: '#64748b',
                  display: 'flex',
                  justifyContent: 'space-between',
                  borderTop: '1px solid #e2e8f0',
                  paddingTop: '6px',
                }}
              >
                <span>{isEn ? `Page ${chunkIdx + 1} of ${profChunks.length}` : `صفحة ${chunkIdx + 1} من ${profChunks.length}`}</span>
                <span>{isEn ? `Continued on next page — ${quotation.quotationNumber}` : `يتبع في الصفحة التالية — ${quotation.quotationNumber}`}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
