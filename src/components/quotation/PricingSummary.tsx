import React from 'react';
import { Coins, Lock } from 'lucide-react';
import { Product, SavedQuotation } from '../../types';
import {
  computeQuotationInternalCosting,
  resolveQuotationFinancials,
} from '../../services/quotationWorkflow';
import { useAuth } from '../../contexts/AuthContext';

interface PricingSummaryProps {
  quotation: SavedQuotation;
  products: Product[];
  formatMoney: (ils: number) => string;
  vatRate?: number;
}

export const PricingSummary: React.FC<PricingSummaryProps> = ({
  quotation,
  products,
  formatMoney,
  vatRate = 16,
}) => {
  const { profile } = useAuth();
  const canViewFinancials = profile?.role !== 'viewer' && profile?.role !== 'user';
  const adminCosting = computeQuotationInternalCosting(quotation, products, vatRate);
  const resolvedFinancials = resolveQuotationFinancials(quotation, vatRate);
  const offers = quotation.comparisonOffers || [];
  const isComparison = Boolean(quotation.isComparisonOffer && offers.length > 0);
  const prices = offers.map((o) => Number(o.finalPriceIls) || 0).filter((p) => p > 0);
  const minPrice = prices.length ? Math.min(...prices) : 0;
  const maxPrice = prices.length ? Math.max(...prices) : 0;

  return (
    <div className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
          <Coins className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{isComparison ? 'الأسعار النهائية للمقارنة' : 'التسعير التفصيلي'}</span>
          {!isComparison && canViewFinancials && (
            <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700 font-semibold">
              <Lock className="w-2.5 h-2.5 text-amber-400" />
              للإدارة فقط
            </span>
          )}
        </div>
        {!isComparison && canViewFinancials && (
          <span className="text-[11px] font-mono tabular-nums text-emerald-400 font-bold">
            هامش الربح: {adminCosting.marginPercent}%
          </span>
        )}
      </div>

      {isComparison ? (
        <div className="space-y-2 text-xs">
          {offers.map((o, idx) => (
            <div
              key={o.id || idx}
              className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 ${
                o.isRecommended ? 'bg-amber-500/15 border border-amber-500/35' : 'bg-slate-900/70'
              }`}
            >
              <span className="text-slate-200 font-bold truncate">
                {o.label || `الخيار ${idx + 1}`}: {o.title}
              </span>
              <span className="font-mono font-black text-amber-400 shrink-0">
                {formatMoney(o.finalPriceIls)}
              </span>
            </div>
          ))}
          <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
            <span className="font-bold text-slate-300">نطاق الأسعار للمقارنة</span>
            <span className="font-mono font-black text-emerald-400">
              {minPrice === maxPrice
                ? formatMoney(minPrice)
                : `${formatMoney(minPrice)} — ${formatMoney(maxPrice)}`}
            </span>
          </div>
        </div>
      ) : (
        <>
          <div className="space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-300">
              <span>سعر الألواح:</span>
              <span className="font-mono tabular-nums font-semibold">{formatMoney(adminCosting.panelsPrice)}</span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>سعر الانفيرتر:</span>
              <span className="font-mono tabular-nums font-semibold">{formatMoney(adminCosting.inverterPrice)}</span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>سعر البطاريات:</span>
              <span className="font-mono tabular-nums font-semibold">{formatMoney(adminCosting.batteriesPrice)}</span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>الحديد والتثبيت:</span>
              <span className="font-mono tabular-nums font-semibold">{formatMoney(adminCosting.steelAndInstallation)}</span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>القواطع والمستلزمات:</span>
              <span className="font-mono tabular-nums font-semibold">{formatMoney(adminCosting.breakersAndAccessories)}</span>
            </div>
            {adminCosting.extraCosts > 0 && (
              <div className="flex justify-between text-slate-300">
                <span>مستلزمات وتكاليف إضافية:</span>
                <span className="font-mono tabular-nums font-semibold">{formatMoney(adminCosting.extraCosts)}</span>
              </div>
            )}
            {resolvedFinancials.groupsDiscountTotal > 0 && (
              <div className="flex justify-between text-rose-400">
                <span>خصم المجموعات:</span>
                <span className="font-mono tabular-nums">- {formatMoney(resolvedFinancials.groupsDiscountTotal)}</span>
              </div>
            )}
            {quotation.discount > 0 && (
              <div className="flex justify-between text-rose-400">
                <span>الخصم الممنوح:</span>
                <span className="font-mono tabular-nums">- {formatMoney(quotation.discount)}</span>
              </div>
            )}
            {quotation.taxMode !== 'none' && (
              <div className="flex justify-between text-slate-400 text-[11px]">
                <span>الضريبة ({vatRate}% {quotation.taxMode === 'inclusive' ? 'مشمولة' : 'مضافة'}):</span>
                <span className="font-mono tabular-nums">{formatMoney(resolvedFinancials.taxAmount)}</span>
              </div>
            )}
            {canViewFinancials && (
              <>
                <div className="flex justify-between text-slate-200 pt-1.5 border-t border-slate-800/70">
                  <span>إجمالي التكلفة التقديرية:</span>
                  <span className="font-mono tabular-nums font-bold">{formatMoney(adminCosting.totalCost)}</span>
                </div>
                <div className="flex justify-between text-emerald-400">
                  <span>الربح:</span>
                  <span className="font-mono tabular-nums font-bold">{formatMoney(adminCosting.profit)}</span>
                </div>
              </>
            )}
          </div>

          <div className="flex items-center justify-between pt-2.5 border-t border-slate-800 text-sm">
            <span className="font-bold text-white">السعر النهائي للعميل</span>
            <span className="font-mono tabular-nums font-black text-amber-400 text-base">
              {formatMoney(adminCosting.finalPrice)}
            </span>
          </div>
        </>
      )}
    </div>
  );
};
