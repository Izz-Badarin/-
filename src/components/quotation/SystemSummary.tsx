import React from 'react';
import { BatteryCharging, Cpu, Shield, Sun } from 'lucide-react';
import { Product, SavedQuotation } from '../../types';
import { computeSolarArrayKwp, summarizeQuotationSystem } from '../../services/quotationWorkflow';

interface SystemSummaryProps {
  quotation: SavedQuotation;
  products: Product[];
  vatRate?: number;
}

export const SystemSummary: React.FC<SystemSummaryProps> = ({
  quotation,
  products,
  vatRate = 16,
}) => {
  const sys = summarizeQuotationSystem(quotation, products, vatRate);
  const spec = quotation.systemSpec;
  const offers = quotation.comparisonOffers || [];
  const isComparison = Boolean(quotation.isComparisonOffer && offers.length > 0);

  return (
    <div className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
          <Sun className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{isComparison ? `مقارنة الأنظمة المقترحة (${offers.length} خيارات)` : 'النظام المقترح'}</span>
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          {isComparison ? (
            <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 font-bold">
              عرض مقارنة للعميل
            </span>
          ) : (
            <>
              <span>{sys.systemType}</span>
              <span aria-hidden="true">·</span>
              <span>{sys.phaseType}</span>
              {spec?.readySystemName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-300 font-semibold">{spec.readySystemName}</span>
                </>
              )}
            </>
          )}
        </div>
      </div>

      {isComparison ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {offers.map((offer, idx) => (
            <div
              key={offer.id || idx}
              className={`rounded-xl p-3.5 border space-y-2 ${
                offer.isRecommended
                  ? 'bg-amber-500/10 border-amber-500/50'
                  : 'bg-slate-900/90 border-slate-800'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-black px-2 py-0.5 rounded bg-slate-950 text-amber-300 border border-slate-700">
                      {offer.label || `الخيار ${idx + 1}`}
                    </span>
                    {offer.isRecommended && (
                      <span className="text-[10px] font-black px-2 py-0.5 rounded bg-amber-500 text-slate-950">
                        موصى به
                      </span>
                    )}
                  </div>
                  <div className="font-black text-white text-sm mt-1">{offer.title}</div>
                </div>
                <div className="text-left shrink-0">
                  {offer.beforeDiscountPriceIls && offer.beforeDiscountPriceIls > offer.finalPriceIls && (
                    <div className="text-[10px] text-slate-400 line-through font-mono">
                      {offer.beforeDiscountPriceIls.toLocaleString('en-US')} ₪
                    </div>
                  )}
                  <div className="font-mono font-black text-amber-400 text-sm">
                    {offer.finalPriceIls.toLocaleString('en-US')} ₪
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-300 pt-1.5 border-t border-slate-800/80">
                <div>
                  <span className="text-slate-400">قدرة الألواح: </span>
                  <strong className="font-mono text-white">
                    {computeSolarArrayKwp(offer.panelCount, offer.panelPowerW, offer.capacityKw)} kWp
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400">الألواح: </span>
                  <strong>{offer.panelCount} لوح ({offer.panelPowerW}W)</strong>
                </div>
                <div className="col-span-2 truncate">
                  <span className="text-slate-400">الانفيرتر: </span>
                  <strong>{offer.inverterLabel}</strong>
                </div>
                <div className="col-span-2">
                  <span className="text-slate-400">التخزين: </span>
                  <strong>
                    {offer.batteryKwh > 0 ? `${offer.batteryKwh} kWh (${offer.batterySummary})` : 'بدون بطاريات'}
                  </strong>
                </div>
                <div className="col-span-2 text-emerald-300">
                  <span className="text-slate-400">الكفالة: </span>
                  <span>{offer.warrantySummary}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] text-amber-400 font-bold">
              <Sun className="w-3.5 h-3.5 shrink-0" />
              <span>الألواح الشمسية</span>
            </div>
            <div className="font-black text-white text-sm tabular-nums">
              {sys.panelCount} لوح
            </div>
            <div className="text-[11px] text-slate-300 truncate">{sys.panelLabel}</div>
            <div className="text-[11px] text-slate-400 font-mono tabular-nums">
              القدرة الإجمالية: {sys.totalKwp} kWp
            </div>
          </div>

          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] text-sky-400 font-bold">
              <Cpu className="w-3.5 h-3.5 shrink-0" />
              <span>الانفيرتر</span>
            </div>
            <div className="font-black text-white text-sm truncate" title={sys.inverterLabel}>
              {sys.inverterLabel}
            </div>
            <div className="text-[11px] text-slate-300">
              الشبكة: {sys.phaseType === '3-Phase' ? '3 فاز (3-Phase)' : 'فاز واحد (1-Phase)'}
            </div>
            {sys.inverterPowerKw > 0 && (
              <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                القدرة: {sys.inverterPowerKw} kW
              </div>
            )}
          </div>

          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 font-bold">
              <BatteryCharging className="w-3.5 h-3.5 shrink-0" />
              <span>البطاريات والتخزين</span>
            </div>
            <div className="font-black text-white text-sm tabular-nums">
              {sys.batteryCount > 0 ? `${sys.batteryCount} بطارية` : 'بدون بطاريات'}
            </div>
            <div className="text-[11px] text-slate-300">
              {sys.batteryCount > 0
                ? `${sys.batteryType} · ${sys.totalBatteryKwh} kWh`
                : 'نظام مرتبط بالشبكة'}
            </div>
            {(sys.bmsCount > 0 || sys.cabinetCount > 0) && (
              <div className="text-[11px] text-slate-400 flex items-center gap-2 font-mono tabular-nums">
                <Shield className="w-3 h-3 text-teal-400 shrink-0" />
                <span>
                  {sys.bmsCount} BMS · {sys.cabinetCount} Cabinet
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {quotation.items.length > 0 && (
        <div className="overflow-x-auto border border-slate-800 rounded-xl">
          <table className="w-full text-right text-[11px]">
            <thead className="bg-slate-900 text-slate-400">
              <tr>
                <th className="p-2 font-bold">البند / المكون</th>
                <th className="p-2 text-center font-bold">الكمية</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-slate-200">
              {quotation.items.map((item, i) => (
                <tr key={`${item.productId}-${i}`}>
                  <td className="p-2 font-medium">{item.name}</td>
                  <td className="p-2 text-center font-mono tabular-nums">{item.qty}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
