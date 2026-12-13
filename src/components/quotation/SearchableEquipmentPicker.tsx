import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Package, Search, X } from 'lucide-react';
import { Product } from '../../types';
import { getProductAvailability } from '../../services/inventoryReservation';
import {
  parseBatteryCapacityFromProduct,
  parseBatteryVoltageTypeFromProduct,
  parseInverterKwFromProduct,
  parseInverterPhaseFromProduct,
  parsePanelWattageFromProduct,
} from '../../services/quotationWorkflow';

interface SearchableEquipmentPickerProps {
  products: Product[];
  categories: Product['category'][];
  selectedProductId?: string;
  reservedByProductId?: Record<string, number>;
  placeholder?: string;
  excludeBms?: boolean;
  formatMoney: (ils: number) => string;
  onSelect: (product: Product) => void;
  compact?: boolean;
  disabled?: boolean;
}

function buildSpecBadge(p: Product): string {
  if (p.category === 'panels') {
    return `${parsePanelWattageFromProduct(p, 620)}W`;
  }
  if (p.category === 'inverters') {
    const kw = parseInverterKwFromProduct(p, 10);
    const ph = parseInverterPhaseFromProduct(p) === '3-Phase' ? '3P' : '1P';
    return `${kw}kW · ${ph}`;
  }
  if (p.category === 'batteries') {
    const kwh = parseBatteryCapacityFromProduct(p, 5);
    const vt = parseBatteryVoltageTypeFromProduct(p) === 'High Voltage' ? 'HV' : 'LV';
    return `${kwh}kWh · ${vt}`;
  }
  return p.unit || p.brand || '';
}

export const SearchableEquipmentPicker: React.FC<SearchableEquipmentPickerProps> = ({
  products,
  categories,
  selectedProductId,
  reservedByProductId = {},
  placeholder = '-- اختر صنفاً من المخزون --',
  excludeBms = true,
  formatMoney,
  onSelect,
  compact = false,
  disabled = false,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const pool = useMemo(() => {
    return products.filter((p) => {
      if (!categories.includes(p.category)) return false;
      if (excludeBms && p.category === 'batteries') {
        if (/bms/i.test(`${p.name} ${p.model || ''}`) || p.id === 'mts-bat-bms-hv') {
          return false;
        }
      }
      return true;
    });
  }, [products, categories, excludeBms]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? pool.filter((p) =>
          `${p.name} ${p.nameEn || ''} ${p.brand || ''} ${p.model || ''} ${p.sku || ''} ${p.specs || ''}`
            .toLowerCase()
            .includes(q)
        )
      : pool;
    return [...list].sort((a, b) => {
      const aAct = a.active !== false ? 0 : 1;
      const bAct = b.active !== false ? 0 : 1;
      if (aAct !== bAct) return aAct - bAct;
      const aAvail = getProductAvailability(a, reservedByProductId).availableQty > 0 ? 0 : 1;
      const bAvail = getProductAvailability(b, reservedByProductId).availableQty > 0 ? 0 : 1;
      if (aAvail !== bAvail) return aAvail - bAvail;
      return a.name.localeCompare(b.name, 'ar');
    });
  }, [pool, query, reservedByProductId]);

  const selectedProduct = useMemo(
    () => (selectedProductId ? pool.find((p) => p.id === selectedProductId) : undefined),
    [pool, selectedProductId]
  );

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={`w-full flex items-center justify-between gap-2 rounded-lg border text-right transition ${
          compact ? 'min-h-[34px] px-2 py-1 text-[11px]' : 'min-h-[38px] px-2.5 py-1.5 text-[11px]'
        } ${
          open
            ? 'bg-slate-900 border-[#2457C5] text-white'
            : 'bg-slate-950 border-slate-700 hover:border-slate-500 text-slate-100'
        } disabled:opacity-50`}
      >
        <span className="truncate flex items-center gap-1.5">
          {selectedProduct ? (
            <>
              <span className="font-bold text-white truncate">
                {selectedProduct.brand ? `${selectedProduct.brand} ` : ''}
                {selectedProduct.model || selectedProduct.name}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-[#2457C5]/20 text-sky-300 font-mono text-[10px] shrink-0">
                {buildSpecBadge(selectedProduct)}
              </span>
            </>
          ) : (
            <span className="text-slate-400">{placeholder}</span>
          )}
        </span>
        <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      </button>

      {open && (
        <div className="absolute z-40 mt-1 w-full min-w-[260px] bg-slate-950 border border-slate-700 rounded-xl shadow-2xl overflow-hidden">
          <div className="p-2 border-b border-slate-800 flex items-center gap-1.5 bg-slate-900/90">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="بحث بالاسم، الموديل، الشركة، القدرة..."
              className="w-full bg-transparent text-white text-[11px] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-800/80">
            {filtered.length === 0 ? (
              <div className="p-4 text-center text-[11px] text-slate-400">
                لا توجد أصناف مطابقة للبحث في المخزون.
              </div>
            ) : (
              filtered.map((p) => {
                const avail = getProductAvailability(p, reservedByProductId);
                const isSelected = p.id === selectedProductId;
                const isInactive = p.active === false;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelect(p);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-2.5 py-2 text-right hover:bg-slate-900 transition flex items-center justify-between gap-2 ${
                      isSelected ? 'bg-[#2457C5]/20' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {isSelected && <Check className="w-3 h-3 text-sky-400 shrink-0" />}
                        <span className="font-bold text-slate-100 text-[11px] truncate">
                          {p.brand ? `${p.brand} — ` : ''}
                          {p.model || p.name}
                        </span>
                        {isInactive && (
                          <span className="px-1 py-0.5 rounded bg-slate-800 text-slate-400 text-[9px]">
                            غير نشط
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[10px]">
                        <span className="text-sky-300 font-mono">{buildSpecBadge(p)}</span>
                        <span
                          className={`font-mono ${
                            avail.availableQty > 5
                              ? 'text-emerald-400'
                              : avail.availableQty > 0
                                ? 'text-amber-300'
                                : 'text-rose-400'
                          }`}
                        >
                          <Package className="w-2.5 h-2.5 inline ml-0.5" />
                          متاح: {avail.availableQty}
                        </span>
                      </div>
                    </div>
                    <div className="font-mono font-bold text-amber-300 text-[11px] shrink-0">
                      {formatMoney(p.sellingPrice || 0)}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
