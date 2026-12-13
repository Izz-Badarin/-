import React, { useEffect } from 'react';
import {
  LayoutDashboard,
  FolderKanban,
  Package,
  FileSignature,
  Landmark,
  Users,
  ShoppingCart,
  Sun,
  Wrench,
  PieChart,
  Settings,
  Truck,
  Cloud,
  Globe,
  UserCog,
  ShieldCheck,
  Menu,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { UserRole } from '../types';
import { useAppSettings } from '../contexts/SettingsContext';
import { SIDEBAR_GROUPS_EN, SIDEBAR_LABELS_EN, tr } from '../utils/i18n';

export type ActiveTab =
  | 'dashboard'
  | 'contracts'
  | 'projects'
  | 'inventory'
  | 'clients'
  | 'suppliers'
  | 'daily-sales'
  | 'expenses'
  | 'sales'
  | 'calculator'
  | 'financials'
  | 'solar-systems'
  | 'maintenance'
  | 'payroll'
  | 'reports'
  | 'quote-builder'
  | 'checks'
  | 'currencies'
  | 'partners'
  | 'public-site'
  | 'audit'
  | 'users'
  | 'settings';

interface SidebarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  lowStockCount: number;
  userRole?: UserRole;
  mobileDrawerOpen?: boolean;
  onOpenMobileDrawer?: () => void;
  onCloseMobileDrawer?: () => void;
}

interface MenuItem {
  id: ActiveTab;
  label: string;
  icon: React.FC<{ className?: string }>;
  badge?: number;
  group: string;
  minRoles?: UserRole[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  setActiveTab,
  lowStockCount,
  userRole = 'viewer',
  mobileDrawerOpen = false,
  onOpenMobileDrawer,
  onCloseMobileDrawer,
}) => {
  const { uiLang, isEn, settings } = useAppSettings();

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobileDrawer?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileDrawerOpen, onCloseMobileDrawer]);

  const menuItems: MenuItem[] = [
    { id: 'dashboard', label: 'لوحة القيادة الرئيسية', icon: LayoutDashboard, group: 'العمليات والعقود' },
    { id: 'contracts', label: 'عقود المشاريع وعروض الأسعار', icon: FileSignature, group: 'العمليات والعقود' },
    { id: 'projects', label: 'إدارة المشاريع والمواقع', icon: FolderKanban, group: 'العمليات والعقود' },
    { id: 'solar-systems', label: 'الأنظمة الجاهزة والحاسبة', icon: Sun, group: 'العمليات والعقود' },
    { id: 'suppliers', label: 'الموردين والمشتريات', icon: Truck, group: 'التجارة والمخزون' },
    { id: 'inventory', label: 'المستودع والمخزون', icon: Package, badge: lowStockCount, group: 'التجارة والمخزون' },
    { id: 'clients', label: 'إدارة الزبائن والديون', icon: Users, group: 'التجارة والمخزون' },
    { id: 'sales', label: 'المبيعات والفواتير والشيكات', icon: ShoppingCart, group: 'التجارة والمخزون' },
    { id: 'financials', label: 'المحاسبة والمصاريف والرواتب', icon: Landmark, group: 'المالية والنظام' },
    {
      id: 'reports',
      label: 'التقارير المالية والشركاء',
      icon: PieChart,
      group: 'المالية والنظام',
      minRoles: ['super_admin', 'admin'],
    },
    { id: 'maintenance', label: 'الصيانة ودعم الأعطال', icon: Wrench, group: 'المالية والنظام' },
    { id: 'public-site', label: 'الموقع الخارجي والمحتوى', icon: Globe, group: 'المالية والنظام' },
    {
      id: 'audit',
      label: 'مركز التدقيق والرقابة',
      icon: ShieldCheck,
      group: 'المالية والنظام',
      minRoles: ['super_admin', 'admin'],
    },
    {
      id: 'users',
      label: 'إدارة المستخدمين والصلاحيات',
      icon: UserCog,
      group: 'المالية والنظام',
      minRoles: ['super_admin', 'admin'],
    },
    {
      id: 'settings',
      label: 'إعدادات النظام والشركة',
      icon: Settings,
      group: 'المالية والنظام',
      minRoles: ['super_admin'],
    },
  ];

  const visibleItems = menuItems.filter(
    (item) => !item.minRoles || item.minRoles.includes(userRole)
  );

  const groups = ['العمليات والعقود', 'التجارة والمخزون', 'المالية والنظام'];

  const getLabel = (item: MenuItem) =>
    isEn ? SIDEBAR_LABELS_EN[item.id] || item.label : item.label;

  const getGroupLabel = (groupName: string) =>
    isEn ? SIDEBAR_GROUPS_EN[groupName] || groupName : groupName;

  const handleSelectTab = (tab: ActiveTab) => {
    setActiveTab(tab);
    onCloseMobileDrawer?.();
  };

  const mobileBottomItems: Array<{
    id: ActiveTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'dashboard', label: tr(uiLang, 'الرئيسية', 'Home'), icon: LayoutDashboard },
    { id: 'contracts', label: tr(uiLang, 'العروض والعقود', 'Quotes'), icon: FileSignature },
    { id: 'inventory', label: tr(uiLang, 'المستودع', 'Stock'), icon: Package, badge: lowStockCount },
    { id: 'projects', label: tr(uiLang, 'المشاريع', 'Projects'), icon: FolderKanban },
  ];

  const isMoreTabActive =
    !mobileBottomItems.some((m) => m.id === activeTab);

  return (
    <>
      {/* Desktop Vertical Sidebar */}
      <aside className="no-print theme-sidebar hidden md:flex md:w-68 bg-slate-900 border-e border-slate-800 p-4 shrink-0 flex-col justify-between overflow-y-auto transition-colors duration-200">
        <div className="flex flex-col gap-4 w-full">
          {groups.map((groupName) => {
            const items = visibleItems.filter((m) => m.group === groupName);
            if (items.length === 0) return null;
            return (
              <div key={groupName} className="flex flex-col gap-1">
                <div className="px-3 pb-1 text-[11px] font-bold text-slate-400/90">
                  {getGroupLabel(groupName)}
                </div>
                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectTab(item.id)}
                      style={isActive ? { color: 'var(--t-on-accent)' } : undefined}
                      className={`relative flex items-center justify-between px-3.5 py-2.5 min-h-[42px] rounded-xl text-[13px] transition-colors duration-150 group ${
                        isActive
                          ? 'font-bold'
                          : 'text-slate-300 hover:bg-slate-800/75 hover:text-white font-medium'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="sidebar-active-indicator"
                          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                          className="theme-nav-active absolute inset-0 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 shadow-md shadow-amber-500/20"
                        />
                      )}
                      <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`w-[18px] h-[18px] shrink-0 transition-transform duration-150 ${
                            isActive
                              ? 'text-current'
                              : 'text-amber-400 group-hover:scale-105'
                          }`}
                        />
                        <span className="whitespace-nowrap truncate">{getLabel(item)}</span>
                      </div>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span
                          className={`relative z-10 text-[11px] px-1.5 py-0.5 rounded-md font-bold tabular-nums ms-2 ${
                            isActive ? 'bg-black/20 text-current' : 'bg-red-500/90 text-white'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* Footer quick info inside sidebar */}
        <div className="mt-5 pt-3.5 border-t border-slate-800/80 px-3 py-2.5 bg-slate-950/40 rounded-xl">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>{tr(uiLang, 'حفظ البيانات', 'Data Sync')}</span>
            <span className="flex items-center gap-1 text-emerald-400 font-semibold">
              <Cloud className="w-3.5 h-3.5" />
              {tr(uiLang, 'مزامنة سحابية لحظية', 'Live Cloud Sync')}
            </span>
          </div>
          <p className="text-[11px] text-slate-500 truncate">
            {isEn ? settings.companyNameEn : `${settings.companyNameAr} — ${settings.locationAr}`}
          </p>
        </div>
      </aside>

      {/* Mobile Slide-Over Navigation Drawer */}
      {mobileDrawerOpen && (
        <div
          className="no-print md:hidden fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex"
          onClick={() => onCloseMobileDrawer?.()}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={tr(uiLang, 'قائمة التنقل الكاملة', 'Full Navigation Menu')}
            onClick={(e) => e.stopPropagation()}
            className="theme-sidebar w-[84vw] max-w-[320px] h-full bg-slate-900 border-e border-slate-800 shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-slate-950/80">
              <div className="min-w-0">
                <div className="font-black text-sm text-white truncate">
                  {isEn ? settings.companyNameEn : settings.companyNameAr}
                </div>
                <div className="text-[11px] text-amber-400 font-semibold truncate">
                  {tr(uiLang, 'أقسام إدارة الأعمال', 'ERP Modules')}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onCloseMobileDrawer?.()}
                aria-label={tr(uiLang, 'إغلاق القائمة', 'Close menu')}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              {groups.map((groupName) => {
                const items = visibleItems.filter((m) => m.group === groupName);
                if (items.length === 0) return null;
                return (
                  <div key={groupName} className="space-y-1">
                    <div className="px-2.5 pb-1 text-[11px] font-bold text-slate-400">
                      {getGroupLabel(groupName)}
                    </div>
                    {items.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeTab === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectTab(item.id)}
                          style={isActive ? { color: 'var(--t-on-accent)' } : undefined}
                          className={`w-full flex items-center justify-between px-3.5 py-2.5 min-h-[46px] rounded-xl text-[13px] transition ${
                            isActive
                              ? 'theme-nav-active bg-gradient-to-r from-amber-500 to-amber-600 font-bold shadow-md'
                              : 'text-slate-200 hover:bg-slate-800/80 font-medium'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <Icon
                              className={`w-[18px] h-[18px] shrink-0 ${
                                isActive ? 'text-current' : 'text-amber-400'
                              }`}
                            />
                            <span className="truncate">{getLabel(item)}</span>
                          </div>
                          {item.badge !== undefined && item.badge > 0 && (
                            <span
                              className={`text-[11px] px-2 py-0.5 rounded-md font-bold tabular-nums ms-2 ${
                                isActive ? 'bg-black/20 text-current' : 'bg-red-500/90 text-white'
                              }`}
                            >
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            <div className="p-3 border-t border-slate-800 bg-slate-950/60 text-[11px] text-slate-400 flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-emerald-400 font-semibold">
                <Cloud className="w-3.5 h-3.5" />
                {tr(uiLang, 'متصل بالسحابة', 'Cloud Connected')}
              </span>
              <span>{tr(uiLang, 'الخليل', 'Hebron')}</span>
            </div>
          </aside>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (5 concise targets, <= 60px height) */}
      <nav
        aria-label={tr(uiLang, 'التنقل السريع للجوال', 'Mobile Quick Navigation')}
        className="no-print theme-sidebar md:hidden fixed bottom-0 inset-x-0 z-30 h-[58px] bg-slate-900/95 backdrop-blur-md border-t border-slate-800 px-1.5 flex items-center justify-around shadow-[0_-4px_20px_rgba(0,0,0,0.22)]"
      >
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelectTab(item.id)}
              className={`relative flex-1 min-h-[44px] py-1 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition ${
                isActive
                  ? 'font-black'
                  : 'text-slate-400 hover:text-slate-200 font-medium'
              }`}
              style={isActive ? { color: 'var(--t-accent-text)' } : undefined}
            >
              <div className="relative">
                <Icon className="w-[18px] h-[18px]" />
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute -top-1.5 -end-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums">
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </div>
              <span className="text-[10px] leading-none whitespace-nowrap truncate max-w-[66px]">
                {item.label}
              </span>
              {isActive && (
                <span className="absolute top-0 w-7 h-0.5 rounded-full" style={{ backgroundColor: 'var(--t-accent)' }} />
              )}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => onOpenMobileDrawer?.()}
          className={`relative flex-1 min-h-[44px] py-1 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 transition ${
            isMoreTabActive || mobileDrawerOpen
              ? 'font-black'
              : 'text-slate-400 hover:text-slate-200 font-medium'
          }`}
          style={isMoreTabActive || mobileDrawerOpen ? { color: 'var(--t-accent-text)' } : undefined}
        >
          <Menu className="w-[18px] h-[18px]" />
          <span className="text-[10px] leading-none whitespace-nowrap">
            {tr(uiLang, 'المزيد', 'More')}
          </span>
          {isMoreTabActive && (
            <span className="absolute top-0 w-7 h-0.5 rounded-full" style={{ backgroundColor: 'var(--t-accent)' }} />
          )}
        </button>
      </nav>
    </>
  );
};
