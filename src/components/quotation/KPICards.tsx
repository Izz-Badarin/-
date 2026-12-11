import React from 'react';
import { Clock, Coins, GitBranch, Percent, TrendingUp } from 'lucide-react';
import { Product, SavedQuotation } from '../../types';
import { summarizeQuotationSystem } from '../../services/quotationWorkflow';
import { useAuth } from '../../contexts/AuthContext';

interface KPICardsProps {
  quotation: SavedQuotation;
  products: Product[];
  formatMoney: (ils: number) => string;
  vatRate?: number;
}

function formatLastNegotiationLabel(iso?: string): string {
  if (!iso) return 'اليوم';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'حديث';
  const diffDays = Math.max(0, Math.floor((Date.now() - ts) / (1000 * 60 * 60 * 24)));
  if (diffDays === 0) return 'اليوم';
  if (diffDays === 1) return 'منذ يوم واحد';
  if (diffDays === 2) return 'منذ يومين';
  return `منذ ${diffDays} أيام`;
}

export const KPICards: React.FC<KPICardsProps> = ({
  quotation,
  products,
  formatMoney,
  vatRate = 16,
}) => {
  const { profile } = useAuth();
  const canViewFinancials = profile?.role !== 'viewer' && profile?.role !== 'user';
  const sys = summarizeQuotationSystem(quotation, products, vatRate);
  const versionsCount = quotation.versions?.length || quotation.currentVersion || 1;
  const lastAgo = formatLastNegotiationLabel(quotation.updatedAt || quotation.date);

  return (
    <div
      className={`flex md:grid gap-2.5 overflow-x-auto pb-1 ${
        canViewFinancials ? 'md:grid-cols-4' : 'md:grid-cols-3'
      }`}
    >
      {canViewFinancials ? (
        <>
          <div className="min-w-[140px] flex-1 bg-slate-950/75 border border-slate-800 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>الربح</span>
            </div>
            <div className="text-sm font-black font-mono tabular-nums text-emerald-400 mt-1">
              {formatMoney(sys.profit)}
            </div>
          </div>

          <div className="min-w-[130px] flex-1 bg-slate-950/75 border border-slate-800 rounded-xl p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Percent className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>هامش الربح</span>
            </div>
            <div className="text-sm font-black font-mono tabular-nums text-white mt-1">
              {sys.marginPercent}%
            </div>
          </div>
        </>
      ) : (
        <div className="min-w-[140px] flex-1 bg-slate-950/75 border border-slate-800 rounded-xl p-3">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Coins className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>السعر النهائي</span>
          </div>
          <div className="text-sm font-black font-mono tabular-nums text-amber-400 mt-1">
            {formatMoney(sys.finalPrice)}
          </div>
        </div>
      )}

      <div className="min-w-[130px] flex-1 bg-slate-950/75 border border-slate-800 rounded-xl p-3">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <GitBranch className="w-3.5 h-3.5 text-sky-400 shrink-0" />
          <span>عدد الإصدارات</span>
        </div>
        <div className="text-sm font-black font-mono tabular-nums text-white mt-1">
          {versionsCount}
        </div>
      </div>

      <div className="min-w-[140px] flex-1 bg-slate-950/75 border border-slate-800 rounded-xl p-3">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <Clock className="w-3.5 h-3.5 text-violet-400 shrink-0" />
          <span>آخر تفاوض</span>
        </div>
        <div className="text-sm font-bold text-slate-200 mt-1">{lastAgo}</div>
      </div>
    </div>
  );
};
