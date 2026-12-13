import React, { useState } from 'react';
import { CheckSquare, Layers, RotateCcw, Square, Wrench } from 'lucide-react';
import {
  CompanyPricingSettings,
  EnergySettings,
  PricingMethod,
  Product,
  QuotationComparisonOffer,
} from '../../types';
import {
  DEFAULT_KWH_TARIFF_ILS,
  normalizeOfferBatteries,
  normalizeOfferInverters,
  normalizeOfferPanels,
  parseBatteryCapacityFromProduct,
  parseBatteryVoltageTypeFromProduct,
  parseInverterKwFromProduct,
  parseInverterPhaseFromProduct,
  parsePanelWattageFromProduct,
  recalculateSolarOption,
  resolveLiveProductSellingPrice,
} from '../../services/quotationWorkflow';
import { syncOfferNames } from '../../services/systemNamingEngine';
import { validateSolarOfferConfiguration } from '../../services/compatibilityValidator';
import { useAppSettings } from '../../contexts/SettingsContext';

export interface BulkEditPatchInput {
  panelProductId?: string;
  inverterProductId?: string;
  batteryProductId?: string;
  clearBatteries?: boolean;
  pricingMethod?: PricingMethod;
  targetProfitPercent?: number;
  discountIls?: number;
}

export interface BulkEditApplyResult {
  offers: QuotationComparisonOffer[];
  updatedCount: number;
  skippedLocksNotice: string[];
}

export function applyBulkEditToOffers(
  offers: QuotationComparisonOffer[],
  selectedOfferIds: string[],
  products: Product[],
  patch: BulkEditPatchInput,
  options: {
    kwhTariffIls?: number;
    taxMode?: 'exclusive' | 'inclusive' | 'none';
    vatRatePercent?: number;
    minAllowedMarginPercent?: number;
    energySettings?: EnergySettings;
    reservedByProductId?: Record<string, number>;
    lang?: 'ar' | 'en';
  } = {}
): BulkEditApplyResult {
  const targetIds = new Set(selectedOfferIds);
  if (targetIds.size === 0) {
    return { offers, updatedCount: 0, skippedLocksNotice: [] };
  }

  const panelProd = patch.panelProductId
    ? products.find((p) => p.id === patch.panelProductId)
    : undefined;
  const invProd = patch.inverterProductId
    ? products.find((p) => p.id === patch.inverterProductId)
    : undefined;
  const batProd = patch.batteryProductId
    ? products.find((p) => p.id === patch.batteryProductId)
    : undefined;

  const skippedLocksNotice: string[] = [];
  let updatedCount = 0;

  const nextOffers = offers.map((offer) => {
    if (!targetIds.has(offer.id)) return offer;
    updatedCount += 1;
    const locks = new Set(offer.lockedComponents || []);
    let nextDraft: QuotationComparisonOffer = { ...offer };

    if (panelProd) {
      if (locks.has('panels')) {
        skippedLocksNotice.push(`${offer.label}: الألواح مقفلة`);
      } else {
        const watt = parsePanelWattageFromProduct(panelProd, nextDraft.panelPowerW || 620);
        const price = resolveLiveProductSellingPrice(products, panelProd.id, panelProd.sellingPrice || 385);
        const existingPanels = normalizeOfferPanels(nextDraft);
        const totalQty = existingPanels.reduce((s, p) => s + p.quantity, 0) || nextDraft.panelCount || 10;
        nextDraft = {
          ...nextDraft,
          panelProductId: panelProd.id,
          panelBrand: panelProd.brand || panelProd.name,
          panelModel: panelProd.model || `${watt}W`,
          panelPowerW: watt,
          panelUnitPriceIls: price,
          panels: [
            {
              id: `pan-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              productId: panelProd.id,
              brand: panelProd.brand || panelProd.name,
              model: panelProd.model || `${watt}W`,
              powerW: watt,
              quantity: totalQty,
              unitPriceIls: price,
            },
          ],
        };
      }
    }

    if (invProd) {
      if (locks.has('inverter')) {
        skippedLocksNotice.push(`${offer.label}: العاكس مقفل`);
      } else {
        const kw = parseInverterKwFromProduct(invProd, nextDraft.inverterPowerKw || 10);
        const phase = parseInverterPhaseFromProduct(invProd);
        const price = resolveLiveProductSellingPrice(products, invProd.id, invProd.sellingPrice || 6500);
        const existingInvs = normalizeOfferInverters(nextDraft);
        const qty = existingInvs[0]?.quantity || nextDraft.inverterQty || 1;
        nextDraft = {
          ...nextDraft,
          inverterProductId: invProd.id,
          inverterBrand: invProd.brand || 'Deye',
          inverterModel: invProd.model || invProd.name,
          inverterPowerKw: Number((kw * qty).toFixed(2)),
          inverterQty: qty,
          inverterUnitPriceIls: price,
          phaseType: phase,
          inverters: [
            {
              id: `inv-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              productId: invProd.id,
              brand: invProd.brand || 'Deye',
              model: invProd.model || invProd.name,
              powerKw: kw,
              quantity: qty,
              unitPriceIls: price,
              phase,
            },
          ],
        };
      }
    }

    if (patch.clearBatteries) {
      if (locks.has('batteries')) {
        skippedLocksNotice.push(`${offer.label}: البطاريات مقفلة`);
      } else {
        nextDraft = {
          ...nextDraft,
          batteryType: 'None',
          batteries: [],
          batteryQuantity: 0,
          batteryKwh: 0,
          bmsCount: 0,
        };
      }
    } else if (batProd) {
      if (locks.has('batteries')) {
        skippedLocksNotice.push(`${offer.label}: البطاريات مقفلة`);
      } else {
        const capKwh = parseBatteryCapacityFromProduct(batProd, 5);
        const vType = parseBatteryVoltageTypeFromProduct(batProd);
        const price = resolveLiveProductSellingPrice(products, batProd.id, batProd.sellingPrice || 2760);
        const existingBats = normalizeOfferBatteries(nextDraft);
        const qty = existingBats.totalUnits || 2;
        nextDraft = {
          ...nextDraft,
          batteryType: vType === 'High Voltage' ? 'High Voltage' : 'Low Voltage',
          batteries: [
            {
              id: `bat-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
              productId: batProd.id,
              brand: batProd.brand || '',
              model: batProd.model || batProd.name,
              type: vType,
              quantity: qty,
              capacityPerBatteryKwh: capKwh,
              unitPriceIls: price,
            },
          ],
          bmsCount: vType === 'High Voltage' ? Math.max(1, nextDraft.bmsCount || 1) : 0,
        };
      }
    }

    let hintField: 'components' | 'pricingRule' | 'discount' = 'components';
    if (typeof patch.discountIls === 'number') {
      hintField = 'discount';
    } else if (patch.pricingMethod || typeof patch.targetProfitPercent === 'number') {
      hintField = 'pricingRule';
    }

    const recalculated = recalculateSolarOption(nextDraft, products, {
      editedField: hintField,
      pricingMethod: patch.pricingMethod ?? nextDraft.pricingMethod,
      targetProfitPercent:
        typeof patch.targetProfitPercent === 'number'
          ? patch.targetProfitPercent
          : nextDraft.targetProfitPercent,
      targetDiscountIls: typeof patch.discountIls === 'number' ? patch.discountIls : undefined,
      kwhTariffIls: options.kwhTariffIls ?? DEFAULT_KWH_TARIFF_ILS,
      taxMode: options.taxMode ?? 'none',
      vatRatePercent: options.vatRatePercent ?? 16,
      minAllowedMarginPercent: options.minAllowedMarginPercent,
    });

    const named = syncOfferNames(recalculated, options.lang || 'ar');
    named.validationReport = validateSolarOfferConfiguration(
      named,
      products,
      options.energySettings,
      options.reservedByProductId
    );
    return named;
  });

  return { offers: nextOffers, updatedCount, skippedLocksNotice };
}

interface BulkEditToolbarProps {
  offers: QuotationComparisonOffer[];
  selectedOfferIds: string[];
  products: Product[];
  canChangePricingMethod: boolean;
  canViewFinancials: boolean;
  canUndo: boolean;
  lang?: 'ar' | 'en';
  onSelectAllToggle: () => void;
  onApplyBulkPatch: (patch: BulkEditPatchInput) => void;
  onUndo: () => void;
}

export const BulkEditToolbar: React.FC<BulkEditToolbarProps> = ({
  offers,
  selectedOfferIds,
  products,
  canChangePricingMethod,
  canViewFinancials,
  canUndo,
  lang,
  onSelectAllToggle,
  onApplyBulkPatch,
  onUndo,
}) => {
  const { uiLang } = useAppSettings();
  const isEn = (lang || uiLang) === 'en';
  const [panelId, setPanelId] = useState('');
  const [inverterId, setInverterId] = useState('');
  const [batteryId, setBatteryId] = useState('');
  const [pricingMethod, setPricingMethod] = useState<'' | PricingMethod>('');
  const [profitPercent, setProfitPercent] = useState('');

  if (offers.length === 0) return null;

  const panels = products.filter((p) => p.category === 'panels' && p.active !== false);
  const inverters = products.filter((p) => p.category === 'inverters' && p.active !== false);
  const batteries = products.filter(
    (p) =>
      p.category === 'batteries' &&
      p.active !== false &&
      !/bms/i.test(`${p.name} ${p.model || ''}`)
  );

  const allSelected = offers.length > 0 && selectedOfferIds.length === offers.length;
  const hasSelection = selectedOfferIds.length > 0;

  const handleApply = () => {
    if (!hasSelection) return;
    const patch: BulkEditPatchInput = {};
    if (panelId) patch.panelProductId = panelId;
    if (inverterId) patch.inverterProductId = inverterId;
    if (batteryId === '__NONE__') patch.clearBatteries = true;
    else if (batteryId) patch.batteryProductId = batteryId;
    if (pricingMethod) patch.pricingMethod = pricingMethod;
    if (profitPercent.trim() !== '' && Number.isFinite(Number(profitPercent))) {
      patch.targetProfitPercent = Math.max(0, Number(profitPercent));
    }
    onApplyBulkPatch(patch);
    setPanelId('');
    setInverterId('');
    setBatteryId('');
    setPricingMethod('');
    setProfitPercent('');
  };

  return (
    <div dir={isEn ? 'ltr' : 'rtl'} className="bg-slate-950/95 border border-[#2457C5]/40 rounded-xl p-3 space-y-2.5 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSelectAllToggle}
            className="min-h-[36px] px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-bold flex items-center gap-1.5"
          >
            {allSelected ? (
              <CheckSquare className="w-3.5 h-3.5 text-[#2457C5]" />
            ) : (
              <Square className="w-3.5 h-3.5 text-slate-400" />
            )}
            <span>
              {allSelected
                ? isEn
                  ? 'Clear Selection'
                  : 'إلغاء تحديد الكل'
                : isEn
                  ? `Select All (${offers.length})`
                  : `تحديد الكل (${offers.length})`}
            </span>
          </button>
          <span className="font-bold text-sky-300 flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isEn
                ? `Bulk Edit (${selectedOfferIds.length} selected) — respects locked components`
                : `تعديل جماعي (${selectedOfferIds.length} خيارات محددة) — يحترم المكونات المقفلة`}
            </span>
          </span>
        </div>

        {canUndo && (
          <button
            type="button"
            onClick={onUndo}
            className="min-h-[36px] px-3 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-bold flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{isEn ? 'Undo Last Edit' : 'تراجع عن آخر تعديل'}</span>
          </button>
        )}
      </div>

      {hasSelection && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 pt-1">
          <select
            value={panelId}
            onChange={(e) => setPanelId(e.target.value)}
            className="min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
          >
            <option value="">{isEn ? 'Unify Panel Model...' : 'توحيد نوع الألواح...'}</option>
            {panels.map((p) => (
              <option key={p.id} value={p.id}>
                {p.brand} {p.model || p.name}
              </option>
            ))}
          </select>

          <select
            value={inverterId}
            onChange={(e) => setInverterId(e.target.value)}
            className="min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
          >
            <option value="">{isEn ? 'Unify Inverter Model...' : 'توحيد نوع العاكس...'}</option>
            {inverters.map((p) => (
              <option key={p.id} value={p.id}>
                {p.brand} {p.model || p.name}
              </option>
            ))}
          </select>

          <select
            value={batteryId}
            onChange={(e) => setBatteryId(e.target.value)}
            className="min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
          >
            <option value="">{isEn ? 'Unify Battery Model...' : 'توحيد البطارية...'}</option>
            <option value="__NONE__">
              {isEn ? 'Convert to Battery-Free (On-Grid)' : 'تحويل إلى بدون بطاريات (On-Grid)'}
            </option>
            {batteries.map((p) => (
              <option key={p.id} value={p.id}>
                {p.brand} {p.model || p.name}
              </option>
            ))}
          </select>

          {canViewFinancials && (
            <>
              <select
                disabled={!canChangePricingMethod}
                value={pricingMethod}
                onChange={(e) => setPricingMethod(e.target.value as '' | PricingMethod)}
                className="min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white disabled:opacity-50"
              >
                <option value="">{isEn ? 'Pricing Method...' : 'طريقة التسعير...'}</option>
                <option value="margin">{isEn ? 'Margin' : 'Margin (هامش ربح)'}</option>
                <option value="markup">{isEn ? 'Markup' : 'Markup (إضافة)'}</option>
              </select>

              <input
                type="number"
                min={0}
                max={95}
                step="0.5"
                value={profitPercent}
                onChange={(e) => setProfitPercent(e.target.value)}
                placeholder={isEn ? 'Profit %...' : 'نسبة الربح %...'}
                className="min-h-[36px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-amber-300 font-mono"
              />
            </>
          )}

          <button
            type="button"
            onClick={handleApply}
            disabled={!panelId && !inverterId && !batteryId && !pricingMethod && !profitPercent}
            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#2457C5] hover:bg-[#1e4ab0] disabled:opacity-40 text-white font-black flex items-center justify-center gap-1.5"
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>{isEn ? 'Apply to Selected' : 'تطبيق على المحدد'}</span>
          </button>
        </div>
      )}
    </div>
  );
};
