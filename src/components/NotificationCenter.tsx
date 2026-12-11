import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  FolderKanban,
  Package,
  Wrench,
  CheckCheck,
  X,
  ArrowLeft,
  AlertTriangle,
  Clock,
  RotateCcw,
  CreditCard,
} from 'lucide-react';
import { CheckRecord, MaintenanceTicket, Product, Project } from '../types';
import { ActiveTab } from './Sidebar';
import {
  AppNotification,
  buildSystemNotifications,
  NotificationCategory,
} from '../utils/notifications';
import { useAppSettings } from '../contexts/SettingsContext';

interface NotificationCenterProps {
  projects: Project[];
  products: Product[];
  tickets: MaintenanceTicket[];
  checks?: CheckRecord[];
  onNavigateTab: (tab: ActiveTab) => void;
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  projects,
  products,
  tickets,
  checks = [],
  onNavigateTab,
}) => {
  const { settings, updateSettings } = useAppSettings();
  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | NotificationCategory>('all');
  const readIds = useMemo(
    () => (Array.isArray(settings.readAlertIds) ? settings.readAlertIds : []),
    [settings.readAlertIds]
  );
  const dismissedIds = useMemo(
    () => (Array.isArray(settings.dismissedAlertIds) ? settings.dismissedAlertIds : []),
    [settings.dismissedAlertIds]
  );
  const [liveToast, setLiveToast] = useState<AppNotification | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const prevIdsRef = useRef<Set<string> | null>(null);
  const initialAlertShownRef = useRef(false);

  const allNotifications = useMemo(
    () => buildSystemNotifications(projects, products, tickets, settings, checks),
    [projects, products, tickets, settings, checks]
  );

  const activeNotifications = useMemo(
    () => allNotifications.filter((n) => !dismissedIds.includes(n.id)),
    [allNotifications, dismissedIds]
  );

  const unreadCount = useMemo(
    () => activeNotifications.filter((n) => !readIds.includes(n.id)).length,
    [activeNotifications, readIds]
  );

  const hasCriticalUnread = useMemo(
    () => activeNotifications.some((n) => !readIds.includes(n.id) && n.severity === 'critical'),
    [activeNotifications, readIds]
  );

  // Detect newly triggered alerts and surface a non-blocking live toast
  useEffect(() => {
    const currentIds = new Set(activeNotifications.map((n) => n.id));
    if (prevIdsRef.current === null) {
      prevIdsRef.current = currentIds;
      const firstUnread = activeNotifications.find((n) => !readIds.includes(n.id));
      if (firstUnread && !initialAlertShownRef.current) {
        initialAlertShownRef.current = true;
        setLiveToast(firstUnread);
      }
      return;
    }

    const newlyAdded = activeNotifications.find(
      (n) => !prevIdsRef.current!.has(n.id) && !readIds.includes(n.id)
    );
    prevIdsRef.current = currentIds;

    if (newlyAdded) {
      setLiveToast(newlyAdded);
    }
  }, [activeNotifications, readIds]);

  useEffect(() => {
    if (!liveToast) return;
    const timer = setTimeout(() => setLiveToast(null), 6000);
    return () => clearTimeout(timer);
  }, [liveToast]);

  // Outside click and Escape key handling
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const filteredNotifications = useMemo(() => {
    if (filter === 'all') return activeNotifications;
    return activeNotifications.filter((n) => n.category === filter);
  }, [activeNotifications, filter]);

  const categoryCounts = useMemo(
    () => ({
      all: activeNotifications.length,
      project: activeNotifications.filter((n) => n.category === 'project').length,
      inventory: activeNotifications.filter((n) => n.category === 'inventory').length,
      maintenance: activeNotifications.filter((n) => n.category === 'maintenance').length,
      check: activeNotifications.filter((n) => n.category === 'check').length,
    }),
    [activeNotifications]
  );

  const markAsRead = (id: string) => {
    if (readIds.includes(id)) return;
    updateSettings({ readAlertIds: [...readIds, id].slice(-500) });
  };

  const handleOpenNotification = (notif: AppNotification) => {
    markAsRead(notif.id);
    onNavigateTab(notif.targetTab);
    setIsOpen(false);
    setLiveToast(null);
  };

  const handleDismiss = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (dismissedIds.includes(id)) return;
    updateSettings({ dismissedAlertIds: [...dismissedIds, id].slice(-500) });
  };

  const handleMarkAllRead = () => {
    const merged = Array.from(new Set([...readIds, ...activeNotifications.map((n) => n.id)])).slice(-500);
    updateSettings({ readAlertIds: merged });
  };

  const handleResetDismissed = () => {
    updateSettings({ dismissedAlertIds: [], readAlertIds: [] });
  };

  const getCategoryIcon = (category: NotificationCategory) => {
    switch (category) {
      case 'project':
        return <FolderKanban className="w-4 h-4 text-sky-400 shrink-0" />;
      case 'inventory':
        return <Package className="w-4 h-4 text-amber-400 shrink-0" />;
      case 'maintenance':
        return <Wrench className="w-4 h-4 text-purple-400 shrink-0" />;
      case 'check':
        return <CreditCard className="w-4 h-4 text-emerald-400 shrink-0" />;
    }
  };

  const getSeverityBadge = (severity: AppNotification['severity']) => {
    if (severity === 'critical') {
      return (
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-500/20 text-red-400 border border-red-500/30 flex items-center gap-1">
          <AlertTriangle className="w-2.5 h-2.5" /> عاجل
        </span>
      );
    }
    if (severity === 'warning') {
      return (
        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center gap-1">
          <Clock className="w-2.5 h-2.5" /> تنبيه
        </span>
      );
    }
    return (
      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-400 border border-sky-500/30">
        متابعة
      </span>
    );
  };

  return (
    <>
      <div ref={containerRef} className="relative">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          aria-label="مركز التنبيهات والإشعارات"
          title="التنبيهات والإشعارات"
          className="relative p-2 rounded-xl bg-slate-800/80 text-amber-400 border border-slate-700 hover:bg-slate-700 transition"
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && (
            <span
              className={`absolute -top-1.5 -left-1.5 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-black flex items-center justify-center shadow ${
                hasCriticalUnread
                  ? 'bg-red-500 text-white animate-pulse'
                  : 'bg-amber-500 text-slate-950'
              }`}
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>

        {isOpen && (
          <div className="absolute top-full mt-2 left-0 w-[calc(100vw-2rem)] sm:w-96 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden z-50 flex flex-col max-h-[75vh]">
            {/* Header */}
            <div className="px-4 py-3 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-amber-400" />
                <span className="text-xs font-bold text-white">مركز التنبيهات</span>
                {unreadCount > 0 && (
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/30">
                    {unreadCount} غير مقروء
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="text-[11px] text-emerald-400 hover:text-emerald-300 font-semibold flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-800 transition"
                    title="تحديد الكل كمقروء"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    تحديد كمقروء
                  </button>
                )}
                {dismissedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleResetDismissed}
                    className="text-[11px] text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
                    title="إعادة إظهار التنبيهات المخفية"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Category Filter Tabs */}
            <div className="px-3 py-2 bg-slate-950/50 border-b border-slate-800 flex items-center gap-1.5 overflow-x-auto text-[11px]">
              {(
                [
                  { id: 'all', label: 'الكل', count: categoryCounts.all },
                  { id: 'project', label: 'المشاريع', count: categoryCounts.project },
                  { id: 'inventory', label: 'المخزون', count: categoryCounts.inventory },
                  { id: 'maintenance', label: 'الصيانة', count: categoryCounts.maintenance },
                  { id: 'check', label: 'الشيكات', count: categoryCounts.check },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg font-semibold whitespace-nowrap transition flex items-center gap-1 ${
                    filter === tab.id
                      ? 'bg-amber-500 text-slate-950 font-bold'
                      : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="opacity-80">({tab.count})</span>
                </button>
              ))}
            </div>

            {/* Notification List */}
            <div className="overflow-y-auto divide-y divide-slate-800/70">
              {filteredNotifications.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400 space-y-2">
                  <Bell className="w-8 h-8 text-slate-600 mx-auto" />
                  <p>لا توجد تنبيهات نشطة في هذا القسم حالياً.</p>
                </div>
              ) : (
                filteredNotifications.map((notif) => {
                  const isUnread = !readIds.includes(notif.id);
                  return (
                    <div
                      key={notif.id}
                      onClick={() => handleOpenNotification(notif)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleOpenNotification(notif);
                        }
                      }}
                      className={`p-3.5 flex items-start gap-3 cursor-pointer transition text-right ${
                        isUnread
                          ? 'bg-slate-800/40 hover:bg-slate-800/80'
                          : 'hover:bg-slate-800/40 opacity-80'
                      }`}
                    >
                      <div className="mt-0.5 p-2 rounded-xl bg-slate-950/80 border border-slate-800 shrink-0">
                        {getCategoryIcon(notif.category)}
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            {getSeverityBadge(notif.severity)}
                            {isUnread && (
                              <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={(e) => handleDismiss(e, notif.id)}
                            aria-label="إخفاء التنبيه"
                            className="text-slate-500 hover:text-white p-0.5 rounded"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <p className="text-xs font-bold text-white leading-snug">{notif.title}</p>
                        <p className="text-[11px] text-slate-300 leading-snug">{notif.message}</p>
                        <div className="flex items-center justify-between pt-0.5 text-[10px] text-amber-400 font-semibold">
                          <span>{notif.meta}</span>
                          <span className="inline-flex items-center gap-1">
                            عرض
                            <ArrowLeft className="w-3 h-3" />
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      {/* Live Alert Toast for New / Critical System Alerts */}
      {liveToast && (
        <div className="fixed top-20 left-4 sm:left-6 z-40 max-w-sm bg-slate-900 border border-amber-500/40 rounded-2xl shadow-2xl p-3.5 flex items-start gap-3 no-print">
          <div className="p-2 rounded-xl bg-slate-950/80 border border-slate-800 shrink-0">
            {getCategoryIcon(liveToast.category)}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 mb-1">
              {getSeverityBadge(liveToast.severity)}
              <span className="text-[10px] text-slate-400">تنبيه النظام</span>
            </div>
            <p className="text-xs font-bold text-white leading-snug">{liveToast.title}</p>
            <p className="text-[11px] text-slate-300 truncate mt-0.5">{liveToast.message}</p>
            <button
              type="button"
              onClick={() => handleOpenNotification(liveToast)}
              className="mt-1.5 text-[11px] font-bold text-amber-400 hover:underline inline-flex items-center gap-1"
            >
              فتح القسم المختص
              <ArrowLeft className="w-3 h-3" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => setLiveToast(null)}
            className="text-slate-400 hover:text-white p-0.5"
            aria-label="إغلاق التنبيه"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </>
  );
};
