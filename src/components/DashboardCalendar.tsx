import React, { useMemo, useState } from 'react';
import { MaintenanceTicket, SavedContract } from '../types';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  FileSignature,
  Wrench,
  AlertTriangle,
  Clock,
  ArrowLeft,
} from 'lucide-react';

export type CalendarEventCategory = 'all' | 'contracts' | 'maintenance';

export interface CalendarScheduleEvent {
  id: string;
  date: string; // YYYY-MM-DD
  kind: 'contract_expiry' | 'solar_maintenance' | 'maintenance_ticket';
  title: string;
  subtitle: string;
  meta: string;
  urgency: 'overdue' | 'soon' | 'scheduled';
  targetTab: 'contracts' | 'maintenance';
}

interface DashboardCalendarProps {
  savedContracts: SavedContract[];
  tickets: MaintenanceTicket[];
  onNavigateTab: (tab: any) => void;
}

const ARABIC_WEEKDAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

function formatLocalIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseIsoDate(iso?: string): Date | null {
  if (!iso) return null;
  const parts = iso.trim().split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function addMonthsIso(baseIso: string, monthsToAdd: number): string {
  const parts = (baseIso || '').split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    const fallback = new Date();
    fallback.setMonth(fallback.getMonth() + monthsToAdd);
    return formatLocalIso(fallback);
  }
  const [y, m, day] = parts;
  const targetMonthIndex = m - 1 + monthsToAdd;
  const lastDayOfTarget = new Date(y, targetMonthIndex + 1, 0).getDate();
  return formatLocalIso(new Date(y, targetMonthIndex, Math.min(day, lastDayOfTarget)));
}

function getDaysUntil(iso: string): number | null {
  const target = parseIsoDate(iso);
  if (!target) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatRemainingText(daysLeft: number | null): string {
  if (daysLeft === null) return '';
  if (daysLeft < 0) return `متأخر منذ ${Math.abs(daysLeft)} يوم`;
  if (daysLeft === 0) return 'اليوم';
  if (daysLeft === 1) return 'غداً';
  if (daysLeft === 2) return 'بعد يومين';
  return `بعد ${daysLeft} يوم`;
}

export const DashboardCalendar: React.FC<DashboardCalendarProps> = ({
  savedContracts,
  tickets,
  onNavigateTab,
}) => {
  const today = useMemo(() => new Date(), []);
  const todayIso = useMemo(() => formatLocalIso(today), [today]);

  const [viewYear, setViewYear] = useState<number>(() => today.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => today.getMonth()); // 0..11
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [categoryFilter, setCategoryFilter] = useState<CalendarEventCategory>('all');

  const allEvents = useMemo<CalendarScheduleEvent[]>(() => {
    const events: CalendarScheduleEvent[] = [];

    // 1. Active contracts: expiry dates & scheduled periodic solar maintenance visits
    savedContracts.forEach((sc) => {
      const st = sc.state;
      if (!st || (st.contractStatus && st.contractStatus !== 'active')) return;

      const expiryIso =
        (st.expiryDate || '').trim() ||
        (st.contractType === 'maintenance' ? (st.maintEnd || '').trim() : '');

      if (expiryIso && parseIsoDate(expiryIso)) {
        const daysLeft = getDaysUntil(expiryIso);
        const alertDays = Math.max(1, Number(st.renewalAlertDays) || 30);
        const urgency: CalendarScheduleEvent['urgency'] =
          daysLeft !== null && daysLeft < 0
            ? 'overdue'
            : daysLeft !== null && daysLeft <= alertDays
            ? 'soon'
            : 'scheduled';

        const typeLabel =
          st.contractType === 'turnkey'
            ? 'عقد توريد وتركيب'
            : st.contractType === 'supply'
            ? 'عقد شراء وتوريد'
            : 'عقد صيانة سنوي';

        events.push({
          id: `cal-exp-${sc.id}-${expiryIso}`,
          date: expiryIso,
          kind: 'contract_expiry',
          title: `انتهاء عقد ${st.contractNumber}`,
          subtitle: `${st.clientName} · ${typeLabel}`,
          meta: formatRemainingText(daysLeft) || expiryIso,
          urgency,
          targetTab: 'contracts',
        });
      }

      // Periodic maintenance visits for active maintenance & turnkey solar systems
      if (st.contractType === 'maintenance' && st.maintStart && parseIsoDate(st.maintStart)) {
        const visitsCount = Math.max(1, Math.min(12, Number(st.visitsPerYear) || 4));
        const stepMonths = Math.max(1, Math.round(12 / visitsCount));
        for (let i = 0; i < visitsCount; i++) {
          const visitIso = addMonthsIso(st.maintStart, i * stepMonths);
          if (st.maintEnd && visitIso > st.maintEnd) break;
          const daysLeft = getDaysUntil(visitIso);
          events.push({
            id: `cal-mnt-${sc.id}-${i}-${visitIso}`,
            date: visitIso,
            kind: 'solar_maintenance',
            title: `صيانة دورية مجدولة (${i + 1}/${visitsCount})`,
            subtitle: `${st.clientName} · عقد ${st.contractNumber}`,
            meta: formatRemainingText(daysLeft) || visitIso,
            urgency:
              daysLeft !== null && daysLeft < 0
                ? 'overdue'
                : daysLeft !== null && daysLeft <= 14
                ? 'soon'
                : 'scheduled',
            targetTab: 'contracts',
          });
        }
      } else if (st.contractType === 'turnkey' && (st.installationDate || st.contractDate)) {
        const instIso = (st.installationDate || st.contractDate).trim();
        const freeMonths = Math.max(0, Number(st.freeMaintMonths) || 0);
        if (instIso && parseIsoDate(instIso) && freeMonths > 0) {
          const checkIso = addMonthsIso(instIso, Math.max(1, Math.floor(freeMonths / 2)));
          const daysLeft = getDaysUntil(checkIso);
          events.push({
            id: `cal-tk-check-${sc.id}-${checkIso}`,
            date: checkIso,
            kind: 'solar_maintenance',
            title: 'فحص صيانة مجانية للنظام الشمسي',
            subtitle: `${st.clientName} · عقد ${st.contractNumber}`,
            meta: formatRemainingText(daysLeft) || checkIso,
            urgency:
              daysLeft !== null && daysLeft < 0
                ? 'overdue'
                : daysLeft !== null && daysLeft <= 14
                ? 'soon'
                : 'scheduled',
            targetTab: 'contracts',
          });
        }
      }
    });

    // 2. Active Maintenance Tickets (open / in_progress)
    tickets.forEach((tkt) => {
      if (tkt.status === 'resolved') return;
      if (!tkt.date || !parseIsoDate(tkt.date)) return;
      const daysLeft = getDaysUntil(tkt.date);
      const isUrgent = tkt.priority === 'urgent';
      events.push({
        id: `cal-tkt-${tkt.id}`,
        date: tkt.date,
        kind: 'maintenance_ticket',
        title: isUrgent ? `صيانة عاجلة: ${tkt.clientName}` : `زيارة صيانة: ${tkt.clientName}`,
        subtitle: `${tkt.systemInfo} · الفني: ${tkt.technician}`,
        meta:
          tkt.status === 'in_progress'
            ? 'قيد التنفيذ'
            : formatRemainingText(daysLeft) || tkt.date,
        urgency: isUrgent || (daysLeft !== null && daysLeft <= 0) ? 'overdue' : 'soon',
        targetTab: 'maintenance',
      });
    });

    return events.sort((a, b) => a.date.localeCompare(b.date));
  }, [savedContracts, tickets]);

  const filteredEvents = useMemo(() => {
    if (categoryFilter === 'all') return allEvents;
    if (categoryFilter === 'contracts') {
      return allEvents.filter((e) => e.kind === 'contract_expiry');
    }
    return allEvents.filter((e) => e.kind === 'solar_maintenance' || e.kind === 'maintenance_ticket');
  }, [allEvents, categoryFilter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarScheduleEvent[]>();
    filteredEvents.forEach((ev) => {
      const list = map.get(ev.date) || [];
      list.push(ev);
      map.set(ev.date, list);
    });
    return map;
  }, [filteredEvents]);

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
  const monthEvents = useMemo(
    () => filteredEvents.filter((e) => e.date.startsWith(monthPrefix)),
    [filteredEvents, monthPrefix]
  );

  const upcomingWindowEvents = useMemo(() => {
    return filteredEvents.filter((e) => {
      const days = getDaysUntil(e.date);
      return days !== null && days <= 30;
    });
  }, [filteredEvents]);

  const expiringSoonCount = useMemo(
    () =>
      allEvents.filter((e) => {
        if (e.kind !== 'contract_expiry') return false;
        const days = getDaysUntil(e.date);
        return days !== null && days <= 30;
      }).length,
    [allEvents]
  );

  const scheduledMaintCount = useMemo(
    () =>
      allEvents.filter((e) => {
        if (e.kind !== 'solar_maintenance' && e.kind !== 'maintenance_ticket') return false;
        const days = getDaysUntil(e.date);
        return days !== null && days >= -7 && days <= 60;
      }).length,
    [allEvents]
  );

  // Build 42-cell (or 35-cell) calendar grid for (viewYear, viewMonth)
  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
    const startWeekday = firstDayOfMonth.getDay(); // 0 = Sunday
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const totalCells = startWeekday + daysInMonth > 35 ? 42 : 35;

    const cells: { iso: string; dayNum: number; inMonth: boolean }[] = [];
    for (let i = 0; i < totalCells; i++) {
      const dayOffset = i - startWeekday + 1;
      const cellDate = new Date(viewYear, viewMonth, dayOffset);
      cells.push({
        iso: formatLocalIso(cellDate),
        dayNum: cellDate.getDate(),
        inMonth: cellDate.getMonth() === viewMonth,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpToDate = (iso: string) => {
    const d = parseIsoDate(iso);
    if (!d) return;
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setSelectedDate(iso);
  };

  const selectedDayEvents = eventsByDate.get(selectedDate) || [];

  return (
    <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
      {/* Header + Filter Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div className="space-y-1">
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <CalendarIcon className="w-5 h-5 text-amber-400" />
            التقويم التفاعلي للعقود وصيانة الأنظمة الشمسية
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 tabular-nums">
            <span>{monthEvents.length} موعد في {ARABIC_MONTHS[viewMonth]}</span>
            <span aria-hidden="true">·</span>
            <span className={expiringSoonCount > 0 ? 'text-amber-300 font-semibold' : ''}>
              {expiringSoonCount} عقد ينتهي خلال 30 يوماً
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-sky-300 font-semibold">
              {scheduledMaintCount} موعد صيانة مجدول
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Category Segmented Filter */}
          <div className="flex items-center gap-1 bg-slate-950 border border-slate-700 rounded-xl p-1 text-xs">
            {[
              { id: 'all' as const, label: 'الكل' },
              { id: 'contracts' as const, label: 'انتهاء العقود' },
              { id: 'maintenance' as const, label: 'صيانة الأنظمة' },
            ].map((tab) => {
              const active = categoryFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-lg font-bold transition whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-amber-500 text-current shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Month Navigation */}
          <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-700 rounded-xl p-1 text-xs">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="الشهر السابق"
              className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="px-2.5 font-bold text-white min-w-[115px] text-center tabular-nums whitespace-nowrap">
              {ARABIC_MONTHS[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="الشهر التالي"
              className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800 hover:text-white transition"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => handleJumpToDate(todayIso)}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold transition whitespace-nowrap"
            >
              اليوم
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Calendar Grid + Day Agenda & Upcoming List */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.65fr_1fr] gap-5 items-stretch">
        {/* Calendar Grid */}
        <div className="flex flex-col">
          <div className="grid grid-cols-7 gap-1.5 mb-2 text-center text-[11px] font-bold text-slate-400">
            {ARABIC_WEEKDAYS.map((dayName) => (
              <div key={dayName} className="py-1.5">
                {dayName}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5 flex-1">
            {calendarCells.map((cell) => {
              const dayEvents = eventsByDate.get(cell.iso) || [];
              const isToday = cell.iso === todayIso;
              const isSelected = cell.iso === selectedDate;
              const contractCount = dayEvents.filter((e) => e.kind === 'contract_expiry').length;
              const maintCount = dayEvents.length - contractCount;
              const hasOverdue = dayEvents.some((e) => e.urgency === 'overdue');

              return (
                <button
                  key={cell.iso}
                  type="button"
                  onClick={() => {
                    setSelectedDate(cell.iso);
                    if (!cell.inMonth) {
                      const d = parseIsoDate(cell.iso);
                      if (d) {
                        setViewYear(d.getFullYear());
                        setViewMonth(d.getMonth());
                      }
                    }
                  }}
                  className={`min-h-[68px] sm:min-h-[78px] rounded-xl border p-1.5 sm:p-2 text-right flex flex-col justify-between transition-all ${
                    isSelected
                      ? 'bg-slate-800/95 border-amber-400 ring-1 ring-amber-400/60'
                      : isToday
                      ? 'bg-amber-500/10 border-amber-500/50 hover:bg-slate-800/70'
                      : cell.inMonth
                      ? 'bg-slate-950/65 border-slate-800 hover:border-slate-600 hover:bg-slate-800/40'
                      : 'bg-slate-950/25 border-slate-800/50 opacity-45 hover:opacity-75'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span
                      className={`text-xs font-mono font-bold tabular-nums ${
                        isToday ? 'text-amber-400' : cell.inMonth ? 'text-white' : 'text-slate-500'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {dayEvents.length > 0 && (
                      <span
                        className={`text-[10px] font-mono font-bold tabular-nums ${
                          hasOverdue ? 'text-rose-300' : 'text-amber-300'
                        }`}
                      >
                        {dayEvents.length}
                      </span>
                    )}
                  </div>

                  {dayEvents.length > 0 && (
                    <div className="space-y-0.5 w-full mt-1">
                      {contractCount > 0 && (
                        <div
                          className={`text-[10px] font-bold truncate flex items-center gap-1 ${
                            hasOverdue ? 'text-rose-300' : 'text-amber-300'
                          }`}
                        >
                          <FileSignature className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">
                            {contractCount === 1
                              ? dayEvents.find((e) => e.kind === 'contract_expiry')?.title.replace('انتهاء عقد ', '')
                              : `${contractCount} عقود`}
                          </span>
                        </div>
                      )}
                      {maintCount > 0 && (
                        <div className="text-[10px] font-bold text-sky-300 truncate flex items-center gap-1">
                          <Wrench className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">
                            {maintCount === 1
                              ? dayEvents
                                  .find((e) => e.kind !== 'contract_expiry')
                                  ?.title.replace('صيانة دورية مجدولة', 'صيانة')
                              : `${maintCount} صيانة`}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day Agenda & Next 30 Days Queue */}
        <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 flex flex-col justify-between space-y-4">
          {/* Selected Date Events */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="text-xs font-bold text-white flex items-center gap-1.5 tabular-nums">
                <Clock className="w-4 h-4 text-amber-400" />
                <span>مواعيد يوم {selectedDate}</span>
                {selectedDate === todayIso && (
                  <span className="text-[11px] text-amber-400 font-semibold">· اليوم</span>
                )}
              </div>
              <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                {selectedDayEvents.length} عنصر
              </span>
            </div>

            {selectedDayEvents.length === 0 ? (
              <div className="py-5 text-center text-xs text-slate-400 space-y-2">
                <p>لا توجد مواعيد انتهاء عقود أو صيانة مجدولة في هذا اليوم.</p>
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('contracts')}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-[11px] font-bold transition"
                  >
                    إدارة العقود
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('maintenance')}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 text-[11px] font-bold transition"
                  >
                    جدولة صيانة
                  </button>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-slate-800/80 max-h-[190px] overflow-y-auto">
                {selectedDayEvents.map((ev) => {
                  const isContract = ev.kind === 'contract_expiry';
                  const isOverdue = ev.urgency === 'overdue';
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => onNavigateTab(ev.targetTab)}
                      className="w-full text-right py-2.5 px-2 rounded-lg hover:bg-slate-800/60 transition flex items-start justify-between gap-2.5 group"
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        {isContract ? (
                          <FileSignature
                            className={`w-4 h-4 mt-0.5 shrink-0 ${
                              isOverdue ? 'text-rose-400' : 'text-amber-400'
                            }`}
                          />
                        ) : (
                          <Wrench
                            className={`w-4 h-4 mt-0.5 shrink-0 ${
                              isOverdue ? 'text-rose-400' : 'text-sky-400'
                            }`}
                          />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white group-hover:text-amber-300 truncate">
                            {ev.title}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">{ev.subtitle}</div>
                        </div>
                      </div>
                      <span
                        className={`text-[10px] font-bold shrink-0 tabular-nums ${
                          isOverdue ? 'text-rose-300' : isContract ? 'text-amber-300' : 'text-sky-300'
                        }`}
                      >
                        {ev.meta}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Upcoming 30-Day & Overdue Priority Queue */}
          <div className="space-y-2.5 pt-3 border-t border-slate-800">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                الأقرب خلال 30 يوماً / المتأخرة
              </h4>
              <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                {upcomingWindowEvents.length}
              </span>
            </div>

            {upcomingWindowEvents.length === 0 ? (
              <p className="text-[11px] text-slate-400 py-2">
                لا توجد عقود منتهية أو مواعيد صيانة عاجلة خلال 30 يوماً.
              </p>
            ) : (
              <div className="divide-y divide-slate-800/70 max-h-[210px] overflow-y-auto">
                {upcomingWindowEvents.slice(0, 8).map((ev) => {
                  const isContract = ev.kind === 'contract_expiry';
                  const isOverdue = ev.urgency === 'overdue';
                  return (
                    <div
                      key={`up-${ev.id}`}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => handleJumpToDate(ev.date)}
                        className="text-right min-w-0 flex-1 hover:text-amber-300 transition"
                        title="الانتقال لهذا التاريخ في التقويم"
                      >
                        <div className="font-bold text-slate-100 truncate flex items-center gap-1.5">
                          {isContract ? (
                            <FileSignature
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isOverdue ? 'text-rose-400' : 'text-amber-400'
                              }`}
                            />
                          ) : (
                            <Wrench
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isOverdue ? 'text-rose-400' : 'text-sky-400'
                              }`}
                            />
                          )}
                          <span className="truncate">{ev.title}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 truncate mt-0.5 tabular-nums">
                          <span>{ev.date}</span>
                          <span aria-hidden="true"> · </span>
                          <span className={isOverdue ? 'text-rose-300 font-semibold' : 'text-amber-300'}>
                            {ev.meta}
                          </span>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => onNavigateTab(ev.targetTab)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-amber-300 hover:bg-slate-800 transition shrink-0"
                        title={isContract ? 'فتح العقود' : 'فتح الصيانة'}
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
