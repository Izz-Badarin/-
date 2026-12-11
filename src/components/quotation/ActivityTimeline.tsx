import React from 'react';
import { History } from 'lucide-react';
import { QuotationActivityLog } from '../../types';

interface ActivityTimelineProps {
  logs?: QuotationActivityLog[];
}

export const ActivityTimeline: React.FC<ActivityTimelineProps> = ({ logs = [] }) => {
  return (
    <div className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-3">
      <div className="flex items-center gap-2 text-xs font-bold text-slate-200 border-b border-slate-800/80 pb-2.5">
        <History className="w-4 h-4 text-amber-400 shrink-0" />
        <span>السجل الزمني للتعديلات</span>
      </div>

      {logs.length === 0 ? (
        <p className="text-xs text-slate-400">لا توجد أحداث مسجلة بعد.</p>
      ) : (
        <div className="space-y-2.5 max-h-56 overflow-y-auto pl-1">
          {logs.map((log) => (
            <div
              key={log.id}
              className="flex items-start justify-between gap-3 text-xs border-b border-slate-800/60 last:border-b-0 pb-2 last:pb-0"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="font-bold text-slate-200">{log.action}</div>
                <div className="text-[11px] text-slate-400 leading-relaxed">{log.details}</div>
                <div className="text-[11px] text-amber-400/90 font-medium">{log.actor}</div>
              </div>
              <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                {log.timestampIso.split('T')[0]}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
