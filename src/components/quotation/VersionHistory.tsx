import React from 'react';
import { Check, GitBranch, GitCompare, PlusCircle, RotateCcw } from 'lucide-react';
import { Product, QuotationVersionRecord, SavedQuotation } from '../../types';
import {
  normalizeQuotationStatus,
  QUOTATION_STATUS_META,
  summarizeQuotationSystem,
} from '../../services/quotationWorkflow';

interface VersionHistoryProps {
  quotation: SavedQuotation;
  products: Product[];
  selectedVersionNo: number;
  onSelectVersion: (versionNo: number) => void;
  onRestoreVersion?: (versionNo: number) => void;
  onOpenCompare?: () => void;
  onCreateNewVersion?: () => void;
  formatMoney: (ils: number) => string;
  vatRate?: number;
}

export const VersionHistory: React.FC<VersionHistoryProps> = ({
  quotation,
  products,
  selectedVersionNo,
  onSelectVersion,
  onRestoreVersion,
  onOpenCompare,
  onCreateNewVersion,
  formatMoney,
  vatRate = 16,
}) => {
  const currentVer = quotation.currentVersion || 1;
  const versions: QuotationVersionRecord[] =
    quotation.versions && quotation.versions.length > 0
      ? [...quotation.versions].sort((a, b) => a.version - b.version)
      : [];

  return (
    <div className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2.5">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
          <GitBranch className="w-4 h-4 text-amber-400 shrink-0" />
          <span>الإصدارات ({versions.length || 1})</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {versions.length >= 2 && onOpenCompare && (
            <button
              type="button"
              onClick={onOpenCompare}
              className="px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-sky-300 text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <GitCompare className="w-3.5 h-3.5" />
              <span>مقارنة الإصدارات</span>
            </button>
          )}
          {onCreateNewVersion && (
            <button
              type="button"
              onClick={onCreateNewVersion}
              className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>نسخة جديدة (V{currentVer + 1})</span>
            </button>
          )}
        </div>
      </div>

      {versions.length === 0 ? (
        <div className="text-xs text-slate-400 py-2">
          الإصدار الأول (V1) — أي تعديل محفوظ كإصدار جديد سيظهر هنا للمقارنة أو الاستعادة.
        </div>
      ) : (
        <div className="space-y-2">
          {versions.map((ver) => {
            const sum = summarizeQuotationSystem(
              {
                items: ver.items,
                systemSpec: ver.system,
                pricing: ver.pricing,
                discount: ver.discount,
                taxMode: ver.taxMode,
              },
              products,
              vatRate
            );
            const isCurrent = ver.version === currentVer;
            const isSelected = ver.version === selectedVersionNo;
            const stMeta = QUOTATION_STATUS_META[normalizeQuotationStatus(ver.status)];

            return (
              <div
                key={ver.version}
                className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition ${
                  isSelected
                    ? 'bg-slate-900 border-amber-500/60'
                    : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-black text-amber-400">V{ver.version}</span>
                    <span className="text-slate-300 font-semibold tabular-nums">
                      {sum.panelCount} لوح · {sum.inverterLabel}
                    </span>
                    <span className="font-mono font-bold text-emerald-400 tabular-nums">
                      {formatMoney(sum.finalPrice)}
                    </span>
                    <span className="text-[11px] text-slate-400">· {stMeta.shortLabel}</span>
                    {isCurrent && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                        <Check className="w-3 h-3" /> الحالي
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {ver.changeReason || 'تحديث العرض'} · {ver.createdBy} · {ver.createdAt.split('T')[0]}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectVersion(ver.version)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
                      isSelected
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                    }`}
                  >
                    {isSelected ? 'معروض الآن' : 'عرض'}
                  </button>
                  {!isCurrent && onRestoreVersion && (
                    <button
                      type="button"
                      onClick={() => onRestoreVersion(ver.version)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-[11px] font-bold flex items-center gap-1 transition whitespace-nowrap"
                      title="استعادة هذه النسخة كنسخة نشطة جديدة"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>استعادة</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
