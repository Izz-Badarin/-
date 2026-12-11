import React from 'react';
import {
  Archive,
  Check,
  FileDown,
  FileSignature,
  GitCompare,
  PlusCircle,
  X,
} from 'lucide-react';
import { Product, SavedQuotation } from '../../types';
import {
  buildVersionComparisonMatrix,
  normalizeQuotationStatus,
  VersionDiffType,
} from '../../services/quotationWorkflow';

interface VersionComparisonModalProps {
  quotation: SavedQuotation | null;
  products: Product[];
  formatMoney: (ils: number) => string;
  vatRate?: number;
  onClose: () => void;
  onApproveVersion: (versionNo: number) => void;
  onCreateNewVersion: () => void;
  onExportPdf: () => void;
  onConvertToContract?: (versionNo: number) => void;
  onArchive: () => void;
}

const DIFF_CELL_CLASS: Record<VersionDiffType, string> = {
  unchanged: 'text-slate-200',
  added: 'bg-emerald-500/15 text-emerald-300 font-bold',
  removed: 'bg-rose-500/15 text-rose-300 font-bold line-through',
  modified: 'bg-amber-500/15 text-amber-300 font-bold',
};

export const VersionComparisonModal: React.FC<VersionComparisonModalProps> = ({
  quotation,
  products,
  formatMoney,
  vatRate = 16,
  onClose,
  onApproveVersion,
  onCreateNewVersion,
  onExportPdf,
  onConvertToContract,
  onArchive,
}) => {
  if (!quotation) return null;

  const versions = [...(quotation.versions || [])].sort((a, b) => a.version - b.version);
  const rows = buildVersionComparisonMatrix(versions, products, formatMoney, vatRate);
  const latestVersion = versions[versions.length - 1]?.version || quotation.currentVersion || 1;
  const normStatus = normalizeQuotationStatus(quotation.status);
  const canConvert = normStatus === 'accepted';

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-slate-900 border border-slate-800 rounded-2xl max-w-5xl w-full p-5 sm:p-6 space-y-5 shadow-2xl"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <GitCompare className="w-5 h-5 text-amber-400" />
              <h3 className="text-lg font-black text-white">
                مقارنة إصدارات عرض السعر {quotation.quotationNumber}
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              العميل: {quotation.clientName} · قارن التعديلات بين النسخ قبل اعتماد النسخة النهائية
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold flex items-center gap-1"
          >
            <X className="w-4 h-4" />
            <span>إغلاق</span>
          </button>
        </div>

        {/* Color Legend */}
        <div className="flex flex-wrap items-center gap-4 text-xs bg-slate-950/70 border border-slate-800 rounded-xl px-4 py-2.5">
          <span className="text-slate-400 font-bold">دليل التعديلات:</span>
          <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500/60" />
            قيمة تمت إضافتها
          </span>
          <span className="inline-flex items-center gap-1.5 text-rose-300 font-semibold">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-500/60" />
            قيمة تم حذفها
          </span>
          <span className="inline-flex items-center gap-1.5 text-amber-300 font-semibold">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-500/60" />
            قيمة تم تعديلها
          </span>
        </div>

        {versions.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400 bg-slate-950/60 rounded-xl border border-slate-800">
            لا توجد نسخ متعددة للمقارنة بعد. أنشئ نسخة جديدة من العرض لبدء تتبع الفروقات.
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-800 rounded-xl">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-950 text-slate-300">
                <tr>
                  <th className="p-3 font-bold min-w-[140px]">الحقل</th>
                  {versions.map((v) => (
                    <th key={v.version} className="p-3 font-mono font-black text-amber-400 min-w-[140px]">
                      <div className="flex items-center justify-between gap-2">
                        <span>V{v.version}</span>
                        {v.version === (quotation.currentVersion || 1) && (
                          <span className="text-[10px] font-sans text-emerald-400 font-bold">الحالي</span>
                        )}
                      </div>
                      <div className="text-[10px] font-sans font-normal text-slate-400 mt-0.5 truncate max-w-[160px]">
                        {v.changeReason || v.createdAt.split('T')[0]}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 bg-slate-900/60">
                {rows.map((row) => (
                  <tr key={row.key}>
                    <td className="p-3 font-bold text-slate-300 bg-slate-950/40">{row.label}</td>
                    {row.values.map((cell) => (
                      <td
                        key={`${row.key}-${cell.version}`}
                        className={`p-3 font-mono tabular-nums ${DIFF_CELL_CLASS[cell.diff]}`}
                      >
                        {cell.display}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Quick Actions Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onApproveVersion(latestVersion)}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/35 text-emerald-300 font-bold flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>اعتماد النسخة (V{latestVersion})</span>
            </button>
            <button
              type="button"
              onClick={onCreateNewVersion}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center gap-1.5"
            >
              <PlusCircle className="w-4 h-4" />
              <span>إنشاء نسخة جديدة</span>
            </button>
            <button
              type="button"
              onClick={onExportPdf}
              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold flex items-center gap-1.5"
            >
              <FileDown className="w-4 h-4" />
              <span>إرسال PDF</span>
            </button>
            {onConvertToContract && (
              <button
                type="button"
                disabled={!canConvert}
                onClick={() => {
                  if (canConvert) onConvertToContract(latestVersion);
                }}
                title={
                  canConvert
                    ? 'تحويل إلى عقد رسمي'
                    : 'يجب تغيير حالة العرض إلى «مقبول» قبل التحويل'
                }
                className={`min-h-[40px] px-3.5 py-2 rounded-xl font-black flex items-center gap-1.5 ${
                  canConvert
                    ? 'bg-sky-500 hover:bg-sky-400 text-slate-950'
                    : 'bg-slate-800 text-slate-500 cursor-not-allowed opacity-70'
                }`}
              >
                <FileSignature className="w-4 h-4" />
                <span>{normStatus === 'converted' ? 'محول لعقد مسبقاً' : 'تحويل إلى عقد'}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onArchive}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold flex items-center gap-1.5"
          >
            <Archive className="w-4 h-4" />
            <span>أرشفة</span>
          </button>
        </div>
      </div>
    </div>
  );
};
