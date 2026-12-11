import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Minus, Package, Plus, X } from 'lucide-react';
import { Product } from '../../types';
import { getCategoryFallbackImage } from '../../utils/productThumbnails';
import { getProductAvailability } from '../../services/inventoryReservation';

interface QuantityDialogProps {
  open: boolean;
  product: Product | null;
  reservedByProductId?: Record<string, number>;
  existingSelectedQty?: number;
  initialQty?: number;
  formatMoney: (ils: number) => string;
  enforceStockLimit?: boolean;
  onClose: () => void;
  onConfirm: (product: Product, qty: number) => void;
}

export const QuantityDialog: React.FC<QuantityDialogProps> = ({
  open,
  product,
  reservedByProductId = {},
  existingSelectedQty = 0,
  initialQty = 1,
  formatMoney,
  enforceStockLimit = true,
  onClose,
  onConfirm,
}) => {
  const [qty, setQty] = useState<number>(Math.max(1, initialQty));

  useEffect(() => {
    if (open && product) {
      setQty(Math.max(1, initialQty));
    }
  }, [open, product?.id, initialQty]);

  if (!open || !product) return null;

  const avail = getProductAvailability(product, reservedByProductId);
  const remainingAddable = Math.max(0, avail.availableQty - Math.max(0, existingSelectedQty));
  const exceedsStock = enforceStockLimit && qty > remainingAddable;
  const fallbackThumb = getCategoryFallbackImage(product.category, product.brand || product.name);
  const imgSrc = product.thumbnailUrl || product.imageUrl || fallbackThumb;
  const lineTotal = Math.max(0, qty) * (Number(product.sellingPrice) || 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (qty <= 0 || exceedsStock) return;
    onConfirm(product, qty);
    onClose();
  };

  return (
    <div
      className="no-print fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`تحديد كمية ${product.name}`}
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-amber-500/35 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={imgSrc}
              alt={product.name}
              referrerPolicy="no-referrer"
              onError={(e) => {
                if (e.currentTarget.src !== fallbackThumb) e.currentTarget.src = fallbackThumb;
              }}
              className="w-12 h-12 rounded-xl object-cover border border-slate-700 bg-slate-950 shrink-0"
            />
            <div className="min-w-0">
              <h3 className="text-sm font-black text-white truncate">{product.name}</h3>
              <p className="text-[11px] text-slate-400 truncate">
                {product.brand} {product.model ? `• ${product.model}` : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Stock summary */}
          <div className="grid grid-cols-3 gap-2 bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 text-center">
            <div>
              <span className="text-[10px] text-slate-400 block">بالمستودع</span>
              <strong className="font-mono text-white tabular-nums">{avail.stockQty}</strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block">محجوز للعقود</span>
              <strong className="font-mono text-amber-300 tabular-nums">{avail.reservedQty}</strong>
            </div>
            <div>
              <span className="text-[10px] text-slate-400 block">المتاح للإضافة</span>
              <strong
                className={`font-mono tabular-nums ${
                  remainingAddable === 0 ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {remainingAddable}
              </strong>
            </div>
          </div>

          {existingSelectedQty > 0 && (
            <div className="text-[11px] text-sky-300 bg-sky-500/10 border border-sky-500/25 rounded-lg px-3 py-1.5 flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5 shrink-0" />
              <span>مضاف حالياً في العرض: {existingSelectedQty} {product.unit || 'قطعة'}</span>
            </div>
          )}

          {/* Stepper */}
          <div className="space-y-1.5">
            <label className="block text-slate-200 font-bold">
              الكمية المطلوبة ({product.unit || 'قطعة'})
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center justify-center border border-slate-700"
                aria-label="إنقاص الكمية"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                type="number"
                min={1}
                value={qty}
                onChange={(e) => setQty(Math.max(1, Math.floor(Number(e.target.value) || 1)))}
                className="flex-1 h-10 bg-slate-950 border border-slate-700 focus:border-amber-500 rounded-xl text-center text-white font-mono text-base font-black tabular-nums focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setQty((q) => q + 1)}
                className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold flex items-center justify-center border border-slate-700"
                aria-label="زيادة الكمية"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Preset Quick Quantities for Panels/Batteries */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[1, 2, 4, 8, 12, 16, 20].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setQty(preset)}
                disabled={enforceStockLimit && preset > remainingAddable}
                className={`px-2.5 py-1 rounded-lg font-mono text-[11px] font-bold border transition disabled:opacity-35 ${
                  qty === preset
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-600'
                }`}
              >
                {preset}
              </button>
            ))}
          </div>

          {exceedsStock && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[11px] font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>الكمية المطلوبة أكبر من الكمية المتوفرة بالمستودع ({remainingAddable}).</span>
            </div>
          )}

          {/* Price summary */}
          <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-3 flex items-center justify-between">
            <div>
              <span className="text-[10px] text-slate-400 block">سعر البيع للوحدة</span>
              <span className="font-mono font-bold text-slate-200 tabular-nums">
                {formatMoney(product.sellingPrice)}
              </span>
            </div>
            <div className="text-left">
              <span className="text-[10px] text-slate-400 block">إجمالي البند</span>
              <span className="font-mono font-black text-amber-400 text-sm tabular-nums">
                {formatMoney(lineTotal)}
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={exceedsStock || remainingAddable === 0}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 font-black flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>تأكيد الإضافة</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
