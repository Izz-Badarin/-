import React, { useMemo } from 'react';
import { ArrowLeftRight, CheckCircle2, Package, X } from 'lucide-react';
import { OfferValidationIssue, Product } from '../../types';
import { getProductAvailability } from '../../services/inventoryReservation';
import { getEffectiveProductSpecs } from '../../services/productSpecsMigration';
import { useAppSettings } from '../../contexts/SettingsContext';
import {
  parseBatteryCapacityFromProduct,
  parseInverterKwFromProduct,
  parsePanelWattageFromProduct,
} from '../../services/quotationWorkflow';

interface StockReplacementPopoverProps {
  issue: OfferValidationIssue;
  products: Product[];
  reservedByProductId?: Record<string, number>;
  formatMoney: (ils: number) => string;
  lang?: 'ar' | 'en';
  onReplace: (replacementProduct: Product) => void;
  onClose: () => void;
}

export function findCompatibleStockReplacements(
  sourceProductId: string | undefined,
  component: OfferValidationIssue['component'],
  products: Product[],
  reservedByProductId: Record<string, number> = {}
): Product[] {
  const sourceProd = sourceProductId ? products.find((p) => p.id === sourceProductId) : undefined;
  const targetCategory: Product['category'] =
    sourceProd?.category ||
    (component === 'panels'
      ? 'panels'
      : component === 'inverter'
        ? 'inverters'
        : component === 'batteries'
          ? 'batteries'
          : 'accessories');

  const sourceSpecs = sourceProd ? getEffectiveProductSpecs(sourceProd) : undefined;

  return products
    .filter((p) => {
      if (p.active === false) return false;
      if (p.id === sourceProductId) return false;
      if (p.category !== targetCategory) return false;
      if (targetCategory === 'batteries' && /bms/i.test(`${p.name} ${p.model || ''}`)) return false;
      const avail = getProductAvailability(p, reservedByProductId);
      if (avail.availableQty <= 0) return false;

      if (targetCategory === 'batteries' && sourceSpecs?.batteryVoltageClass) {
        const pSpecs = getEffectiveProductSpecs(p);
        if (
          pSpecs.batteryVoltageClass &&
          pSpecs.batteryVoltageClass !== sourceSpecs.batteryVoltageClass
        ) {
          return false;
        }
      }
      return true;
    })
    .sort((a, b) => {
      const availDiff =
        getProductAvailability(b, reservedByProductId).availableQty -
        getProductAvailability(a, reservedByProductId).availableQty;
      if (targetCategory === 'inverters' && sourceProd) {
        const srcKw = parseInverterKwFromProduct(sourceProd, 10);
        return (
          Math.abs(parseInverterKwFromProduct(a, 10) - srcKw) -
            Math.abs(parseInverterKwFromProduct(b, 10) - srcKw) || availDiff
        );
      }
      if (targetCategory === 'panels' && sourceProd) {
        const srcW = parsePanelWattageFromProduct(sourceProd, 620);
        return (
          Math.abs(parsePanelWattageFromProduct(a, 620) - srcW) -
            Math.abs(parsePanelWattageFromProduct(b, 620) - srcW) || availDiff
        );
      }
      if (targetCategory === 'batteries' && sourceProd) {
        const srcKwh = parseBatteryCapacityFromProduct(sourceProd, 5);
        return (
          Math.abs(parseBatteryCapacityFromProduct(a, 5) - srcKwh) -
            Math.abs(parseBatteryCapacityFromProduct(b, 5) - srcKwh) || availDiff
        );
      }
      return availDiff;
    })
    .slice(0, 6);
}

export const StockReplacementPopover: React.FC<StockReplacementPopoverProps> = ({
  issue,
  products,
  reservedByProductId = {},
  formatMoney,
  lang,
  onReplace,
  onClose,
}) => {
  const { uiLang } = useAppSettings();
  const isEn = (lang || uiLang) === 'en';

  const candidates = useMemo(
    () =>
      findCompatibleStockReplacements(
        issue.productId,
        issue.component,
        products,
        reservedByProductId
      ),
    [issue.productId, issue.component, products, reservedByProductId]
  );

  return (
    <div dir={isEn ? 'ltr' : 'rtl'} className="mt-2 bg-slate-950 border border-[#2457C5]/60 rounded-xl p-3 space-y-2 shadow-xl">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-1.5">
        <span className="text-[11px] font-bold text-sky-300 flex items-center gap-1.5">
          <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isEn
              ? 'Available Compatible Stock Alternatives (Requires Manual Confirmation)'
              : 'بدائل متوفرة ومفعّلة بالمخزون (تحتاج موافقتك اليدوية)'}
          </span>
        </span>
        <button
          type="button"
          onClick={onClose}
          className="text-slate-400 hover:text-white p-1 rounded"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {candidates.length === 0 ? (
        <div className="text-[11px] text-amber-300 py-2">
          {isEn
            ? 'No compatible in-stock alternatives currently available — adjust stock or choose another model manually.'
            : 'لا توجد بدائل متوفرة ومتوافقة بالمخزون حالياً — يمكنك التعديل من المخزون أو اختيار صنف آخر يدوياً.'}
        </div>
      ) : (
        <div className="space-y-1.5">
          {candidates.map((cand) => {
            const avail = getProductAvailability(cand, reservedByProductId);
            return (
              <div
                key={cand.id}
                className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-[11px]"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-white truncate">
                    {cand.brand ? `${cand.brand} — ` : ''}
                    {cand.model || cand.name}
                  </div>
                  <div className="text-[10px] text-emerald-300 font-mono">
                    <Package className="w-3 h-3 inline me-1" />
                    {isEn ? 'Available' : 'متاح للبيع'}: {avail.availableQty} · {isEn ? 'Price' : 'السعر'}: {formatMoney(cand.sellingPrice || 0)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onReplace(cand)}
                  className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#2457C5] hover:bg-[#1e4ab0] text-white font-bold text-[10px] flex items-center gap-1 shrink-0"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  <span>{isEn ? 'Apply Replacement' : 'اعتماد البديل'}</span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

