import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  Lock,
  Printer,
  RotateCcw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { AuditLogRecord, Product, Supplier } from '../types';
import {
  AUDIT_ENTITY_LABELS,
  AUDIT_OPERATION_LABELS,
  exportAuditLogsToCsv,
  exportAuditLogsToExcel,
} from '../services/auditService';
import { useAppSettings } from '../contexts/SettingsContext';

interface AuditCenterViewProps {
  logs: AuditLogRecord[];
  products: Product[];
  suppliers: Supplier[];
  canViewSecurityAuditLogs: boolean;
}

type AuditSubTab = 'all' | 'price' | 'inventory' | 'supplier' | 'product' | 'security';

export const AuditCenterView: React.FC<AuditCenterViewProps> = ({
  logs,
  products,
  suppliers,
  canViewSecurityAuditLogs,
}) => {
  const { formatMoney } = useAppSettings();
  const [activeSubTab, setActiveSubTab] = useState<AuditSubTab>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [operationFilter, setOperationFilter] = useState('all');
  const [actorFilter, setActorFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Enforce RBAC strictly on logs list: hide user & security logs unless Super Admin
  const visibleBaseLogs = useMemo(() => {
    return logs
      .filter((l) => {
        if (!canViewSecurityAuditLogs && (l.entityType === 'user' || l.entityType === 'security')) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (b.timestampIso || '').localeCompare(a.timestampIso || ''));
  }, [logs, canViewSecurityAuditLogs]);

  const supplierOptions = useMemo(() => {
    const set = new Set<string>();
    suppliers.forEach((s) => {
      const n = (s.companyName || s.name || '').trim();
      if (n) set.add(n);
    });
    products.forEach((p) => {
      if (p.supplierName?.trim()) set.add(p.supplierName.trim());
    });
    visibleBaseLogs.forEach((l) => {
      if (l.supplierName?.trim()) set.add(l.supplierName.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [suppliers, products, visibleBaseLogs]);

  const kpis = useMemo(() => {
    const todayIso = new Date().toISOString().split('T')[0];
    const priceChangesToday = visibleBaseLogs.filter(
      (l) => l.entityType === 'price' && (l.timestampIso || '').startsWith(todayIso)
    ).length;
    const inventoryChanges = visibleBaseLogs.filter((l) => l.entityType === 'inventory').length;
    const userSecurityChanges = canViewSecurityAuditLogs
      ? visibleBaseLogs.filter((l) => l.entityType === 'user').length
      : 0;
    const failedAttempts = visibleBaseLogs.filter((l) => l.status === 'failed').length;

    let maxIncrease = 0;
    let maxIncreaseProduct = '';
    visibleBaseLogs.forEach((l) => {
      if (
        l.operationType === 'price_change' &&
        typeof l.newSalePrice === 'number' &&
        typeof l.oldSalePrice === 'number'
      ) {
        const diff = l.newSalePrice - l.oldSalePrice;
        if (diff > maxIncrease) {
          maxIncrease = diff;
          maxIncreaseProduct = l.entityName;
        }
      }
    });

    return {
      priceChangesToday,
      inventoryChanges,
      userSecurityChanges,
      failedAttempts,
      maxIncrease,
      maxIncreaseProduct,
    };
  }, [visibleBaseLogs, canViewSecurityAuditLogs]);

  const filteredLogs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const actorQ = actorFilter.trim().toLowerCase();
    return visibleBaseLogs.filter((l) => {
      if (activeSubTab === 'security') {
        if (l.entityType !== 'user' && l.entityType !== 'security') return false;
      } else if (activeSubTab !== 'all' && l.entityType !== activeSubTab) {
        return false;
      }

      if (supplierFilter !== 'all' && (l.supplierName || '') !== supplierFilter) return false;
      if (operationFilter !== 'all' && l.operationType !== operationFilter) return false;

      if (actorQ) {
        const actorHay = `${l.performedBy || ''} ${l.performedByName || ''}`.toLowerCase();
        if (!actorHay.includes(actorQ)) return false;
      }

      const dayPart = (l.timestampIso || '').slice(0, 10);
      if (fromDate && dayPart < fromDate) return false;
      if (toDate && dayPart > toDate) return false;

      if (!q) return true;
      const hay = `${l.entityName} ${l.supplierName || ''} ${l.reason || ''} ${l.oldValue || ''} ${l.newValue || ''} ${l.performedBy || ''} ${l.performedByName || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [
    visibleBaseLogs,
    activeSubTab,
    supplierFilter,
    operationFilter,
    actorFilter,
    fromDate,
    toDate,
    searchTerm,
  ]);

  const tabs: Array<{ id: AuditSubTab; label: string; count: number }> = [
    { id: 'all', label: 'الكل', count: visibleBaseLogs.length },
    {
      id: 'price',
      label: 'الأسعار',
      count: visibleBaseLogs.filter((l) => l.entityType === 'price').length,
    },
    {
      id: 'inventory',
      label: 'المخزون',
      count: visibleBaseLogs.filter((l) => l.entityType === 'inventory').length,
    },
    {
      id: 'supplier',
      label: 'الموردون',
      count: visibleBaseLogs.filter((l) => l.entityType === 'supplier').length,
    },
    {
      id: 'product',
      label: 'المنتجات',
      count: visibleBaseLogs.filter((l) => l.entityType === 'product').length,
    },
    ...(canViewSecurityAuditLogs
      ? [
          {
            id: 'security' as const,
            label: 'المستخدمون والأمان',
            count: visibleBaseLogs.filter(
              (l) => l.entityType === 'user' || l.entityType === 'security'
            ).length,
          },
        ]
      : []),
  ];

  const resetFilters = () => {
    setSearchTerm('');
    setSupplierFilter('all');
    setOperationFilter('all');
    setActorFilter('');
    setFromDate('');
    setToDate('');
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="no-print bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-white flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 text-amber-400 shrink-0" />
            <span>مركز التدقيق والرقابة (Audit Center)</span>
          </h2>
          <p className="text-xs text-slate-400">
            متابعة لحظية وشاملة لتعديلات الأسعار، حركات المخزون، الموردين، وتغييرات الصلاحيات.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              exportAuditLogsToExcel(
                filteredLogs,
                `rawafid_audit_${new Date().toISOString().split('T')[0]}.xlsx`
              )
            }
            className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>تصدير Excel</span>
          </button>
          <button
            type="button"
            onClick={() =>
              exportAuditLogsToCsv(
                filteredLogs,
                `rawafid_audit_${new Date().toISOString().split('T')[0]}.csv`
              )
            }
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>تصدير CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition"
          >
            <Printer className="w-4 h-4 shrink-0" />
            <span>طباعة / PDF</span>
          </button>
        </div>
      </div>

      {/* Immutability Notice */}
      <div className="no-print bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-2.5 text-xs text-amber-200 flex items-center gap-2 font-semibold">
        <Lock className="w-4 h-4 text-amber-400 shrink-0" />
        <span>
          سجل التدقيق محمي وغير قابل للتعديل أو الحذف (Immutable Audit Log) لضمان النزاهة والامتثال المالي والإداري.
        </span>
      </div>

      {/* KPI Cards */}
      <div
        className={`grid grid-cols-2 ${
          canViewSecurityAuditLogs ? 'lg:grid-cols-5' : 'lg:grid-cols-4'
        } gap-3`}
      >
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
          <span className="text-[11px] text-slate-400 block">تعديلات الأسعار اليوم</span>
          <strong className="text-2xl font-black text-amber-400 font-mono tabular-nums">
            {kpis.priceChangesToday}
          </strong>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
          <span className="text-[11px] text-slate-400 block">تعديلات المخزون</span>
          <strong className="text-2xl font-black text-sky-400 font-mono tabular-nums">
            {kpis.inventoryChanges}
          </strong>
        </div>
        {canViewSecurityAuditLogs && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
            <span className="text-[11px] text-slate-400 block">تعديلات المستخدمين</span>
            <strong className="text-2xl font-black text-emerald-400 font-mono tabular-nums">
              {kpis.userSecurityChanges}
            </strong>
          </div>
        )}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
          <span className="text-[11px] text-slate-400 block">محاولات فاشلة / مرفوضة</span>
          <strong className="text-2xl font-black text-rose-400 font-mono tabular-nums">
            {kpis.failedAttempts}
          </strong>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
          <span className="text-[11px] text-slate-400 block">أكبر زيادة أسعار</span>
          <strong className="text-xl font-black text-white font-mono tabular-nums">
            {kpis.maxIncrease > 0 ? `+${formatMoney(kpis.maxIncrease)}` : '—'}
          </strong>
          {kpis.maxIncreaseProduct && (
            <span className="text-[10px] text-slate-400 block truncate" title={kpis.maxIncreaseProduct}>
              {kpis.maxIncreaseProduct}
            </span>
          )}
        </div>
      </div>

      {/* Sub-tabs */}
      <div className="no-print flex flex-wrap gap-1.5 bg-slate-900 border border-slate-800 p-1.5 rounded-2xl">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveSubTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap flex items-center gap-1.5 ${
              activeSubTab === t.id
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <span>{t.label}</span>
            <span className="font-mono tabular-nums text-[11px] opacity-80">({t.count})</span>
          </button>
        ))}
      </div>

      {/* Filters */}
      <div className="no-print bg-slate-900 border border-slate-800 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="بحث بالمنتج أو السبب أو القيمة..."
            className="w-full bg-slate-950 border border-slate-700 rounded-xl pr-9 pl-3 py-2 text-white focus:outline-none focus:border-amber-500"
          />
        </div>

        <select
          value={supplierFilter}
          onChange={(e) => setSupplierFilter(e.target.value)}
          className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
        >
          <option value="all">جميع الموردين</option>
          {supplierOptions.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={operationFilter}
          onChange={(e) => setOperationFilter(e.target.value)}
          className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
        >
          <option value="all">جميع العمليات</option>
          {Object.entries(AUDIT_OPERATION_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={actorFilter}
          onChange={(e) => setActorFilter(e.target.value)}
          placeholder="فلترة بالمستخدم / البريد..."
          className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
        />

        <div className="flex items-center gap-1.5">
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            title="من تاريخ"
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-2 py-2 text-white font-mono text-[11px]"
          />
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            title="إلى تاريخ"
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-2 py-2 text-white font-mono text-[11px]"
          />
          {(searchTerm || supplierFilter !== 'all' || operationFilter !== 'all' || actorFilter || fromDate || toDate) && (
            <button
              type="button"
              onClick={resetFilters}
              title="إعادة تعيين الفلاتر"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Audit Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-lg">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs text-slate-300">
            <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="p-3.5 whitespace-nowrap">التاريخ والوقت</th>
                <th className="p-3.5 whitespace-nowrap">القسم والعملية</th>
                <th className="p-3.5">السجل / المنتج</th>
                <th className="p-3.5">القيمة السابقة ← الجديدة</th>
                <th className="p-3.5">السبب</th>
                <th className="p-3.5">المستخدم</th>
                <th className="p-3.5 text-center whitespace-nowrap">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    لا توجد سجلات تدقيق مطابقة لمعايير التصفية الحالية.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-800/40 transition-colors">
                    <td className="p-3.5 font-mono tabular-nums text-[11px] text-slate-400 whitespace-nowrap" dir="ltr">
                      {(log.timestampIso || '').replace('T', ' ').slice(0, 19)}
                    </td>
                    <td className="p-3.5 whitespace-nowrap">
                      <div className="font-bold text-amber-400">
                        {AUDIT_ENTITY_LABELS[log.entityType] || log.entityType}
                      </div>
                      <div className="text-[11px] text-slate-300">
                        {AUDIT_OPERATION_LABELS[log.operationType] || log.operationType}
                      </div>
                    </td>
                    <td className="p-3.5">
                      <div className="font-bold text-white">{log.entityName}</div>
                      {log.supplierName && (
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          المورد: {log.supplierName}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5 font-mono tabular-nums text-[11px]">
                      {log.operationType === 'price_change' &&
                      typeof log.oldSalePrice === 'number' &&
                      typeof log.newSalePrice === 'number' ? (
                        <div className="space-y-0.5">
                          <div className="text-slate-400">
                            بيع: {formatMoney(log.oldSalePrice)} ←{' '}
                            <span className="text-emerald-400 font-bold">
                              {formatMoney(log.newSalePrice)}
                            </span>
                          </div>
                          {typeof log.oldPurchasePrice === 'number' &&
                            typeof log.newPurchasePrice === 'number' && (
                              <div className="text-slate-400">
                                شراء: {formatMoney(log.oldPurchasePrice)} ←{' '}
                                <span className="text-amber-300">
                                  {formatMoney(log.newPurchasePrice)}
                                </span>
                                {typeof log.newProfitPercentage === 'number' &&
                                  ` (${log.newProfitPercentage}%)`}
                              </div>
                            )}
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          {log.oldValue && (
                            <div className="text-slate-400 line-through">{log.oldValue}</div>
                          )}
                          {log.newValue && (
                            <div className="text-emerald-300 font-semibold">{log.newValue}</div>
                          )}
                          {!log.oldValue && !log.newValue && '—'}
                        </div>
                      )}
                    </td>
                    <td className="p-3.5 text-slate-200 max-w-[240px]">
                      {log.reason || '—'}
                    </td>
                    <td className="p-3.5">
                      <div className="font-bold text-white">
                        {log.performedByName || log.performedBy}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400" dir="ltr">
                        {log.performedBy}
                        {log.performedByRole ? ` · ${log.performedByRole}` : ''}
                      </div>
                    </td>
                    <td className="p-3.5 text-center whitespace-nowrap">
                      {log.status === 'failed' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/30 text-rose-300 font-bold text-[11px]">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          فاشلة
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold text-[11px]">
                          ناجحة
                        </span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
