import React, { useRef, useState, useEffect, useMemo } from 'react';
import {
  Download,
  Upload,
  Palette,
  Search,
  X,
  Package,
  Users,
  FolderKanban,
  FileText,
  ArrowLeft,
  Settings,
  Cloud,
  LogIn,
  LogOut,
  Loader2,
  Truck,
  Globe,
  Sun,
  Moon,
  UserCog,
  Menu,
  Languages,
} from 'lucide-react';
import { RawafidLogo } from './RawafidLogo';
import {
  Product,
  Client,
  Project,
  Invoice,
  MaintenanceTicket,
  CheckRecord,
  Supplier,
  UserRole,
  ErpBackupSnapshot,
} from '../types';
import { ActiveTab } from './Sidebar';
import { NotificationCenter } from './NotificationCenter';
import { useAppSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { AuthErrorAlert } from './AuthErrorAlert';
import { ROLE_LABELS_EN, tr } from '../utils/i18n';

export interface ThemeOption {
  id: string;
  label: string;
  dotColor: string;
}

export const THEME_OPTIONS: ThemeOption[] = [
  { id: 'light', label: 'الأزرق الملكي النهاري (الافتراضي)', dotColor: '#2457C5' },
  { id: 'rawafid', label: 'أزرق الروافد الداكن', dotColor: '#f37021' },
  { id: 'slate', label: 'رمادي داكن وذهبي', dotColor: '#f59e0b' },
  { id: 'emerald', label: 'أخضر واحة الطاقة', dotColor: '#10b981' },
  { id: 'midnight', label: 'أزرق ملكي ليلي', dotColor: '#38bdf8' },
  { id: 'solar', label: 'برونزي شمسي دافئ', dotColor: '#eab308' },
];

interface SearchResultItem {
  id: string;
  category: 'product' | 'client' | 'project' | 'invoice' | 'supplier';
  categoryLabel: string;
  title: string;
  subtitle: string;
  badge?: string;
  tab: ActiveTab;
}

interface NavbarProps {
  currentTheme: string;
  onThemeChange: (theme: string) => void;
  products: Product[];
  clients: Client[];
  suppliers?: Supplier[];
  projects: Project[];
  invoices: Invoice[];
  tickets: MaintenanceTicket[];
  checks?: CheckRecord[];
  onNavigateTab: (tab: ActiveTab) => void;
  onExitToPublicSite?: () => void;
  onOpenMobileMenu?: () => void;
  backupSnapshot?: ErpBackupSnapshot;
  onRestoreBackupSnapshot?: (snapshot: Record<string, any>) => Promise<void>;
}

const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'مدير النظام الرئيسي',
  admin: 'مدير (Admin)',
  editor: 'محرر (Editor)',
  viewer: 'مشاهد (Viewer)',
  user: 'مستخدم عادي',
};

export const Navbar: React.FC<NavbarProps> = ({
  currentTheme,
  onThemeChange,
  products,
  clients,
  suppliers = [],
  projects,
  invoices,
  tickets,
  checks = [],
  onNavigateTab,
  onExitToPublicSite,
  onOpenMobileMenu,
  backupSnapshot,
  onRestoreBackupSnapshot,
}) => {
  const { settings, uiLang, setUiLang, isEn, currencySymbol, formatMoney } = useAppSettings();
  const {
    profile,
    isAuthenticated,
    canManageUsers,
    canAccessSettings,
    canEditRecords,
    isSigningIn,
    authError,
    signInWithGoogle,
    logout,
    clearAuthError,
  } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  // Keyboard shortcut Ctrl+K / Cmd+K to focus global search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMobileSearchOpen(true);
        setTimeout(() => {
          searchInputRef.current?.focus();
          setIsOpen(true);
        }, 10);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const searchResults = useMemo<SearchResultItem[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];

    const results: SearchResultItem[] = [];

    // 1. Products
    products.forEach((p) => {
      const match =
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.model.toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        p.supplierName.toLowerCase().includes(q) ||
        p.serialNumbers.some((sn) => sn.toLowerCase().includes(q));
      if (match) {
        results.push({
          id: `prod-${p.id}`,
          category: 'product',
          categoryLabel: 'المنتجات والمخزون',
          title: p.name,
          subtitle: `${p.brand} (${p.model}) • المخزون: ${p.stockQty} ${p.unit} • البيع: ${formatMoney(p.sellingPrice)}`,
          badge: p.stockQty <= p.minLimit ? 'نقص مخزون' : `${p.stockQty} ${p.unit}`,
          tab: 'inventory',
        });
      }
    });

    // 2. Clients
    clients.forEach((c) => {
      const match =
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q);
      if (match) {
        results.push({
          id: `cli-${c.id}`,
          category: 'client',
          categoryLabel: 'الزبائن والعملاء',
          title: c.name,
          subtitle: `${c.phone} • ${c.address}`,
          badge: c.balance > 0 ? `ذمة: ${formatMoney(c.balance)}` : 'خالص',
          tab: 'clients',
        });
      }
    });

    // 3. Projects
    const statusLabels: Record<Project['status'], string> = {
      survey: 'معاينة',
      quotation: 'عرض سعر',
      active: 'قيد التنفيذ',
      installed: 'تم التركيب',
      warranty: 'الضمان',
      canceled: 'ملغي',
    };
    projects.forEach((proj) => {
      const match =
        proj.projectName.toLowerCase().includes(q) ||
        proj.clientName.toLowerCase().includes(q) ||
        proj.clientAddress.toLowerCase().includes(q) ||
        proj.assignedEngineer.toLowerCase().includes(q) ||
        proj.notes.toLowerCase().includes(q);
      if (match) {
        results.push({
          id: `proj-${proj.id}`,
          category: 'project',
          categoryLabel: 'المشاريع والمواقع',
          title: proj.projectName,
          subtitle: `العميل: ${proj.clientName} • المهندس: ${proj.assignedEngineer} • القيمة: ${formatMoney(proj.totalContractValue)}`,
          badge: statusLabels[proj.status],
          tab: 'projects',
        });
      }
    });

    // 4. Invoices
    const invStatusLabels: Record<Invoice['status'], string> = {
      paid: 'مدفوعة',
      partial: 'مدفوعة جزئياً',
      unpaid: 'غير مدفوعة',
      canceled: 'ملغاة',
    };
    invoices.forEach((inv) => {
      const match =
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.clientName.toLowerCase().includes(q) ||
        inv.issueDate.toLowerCase().includes(q) ||
        inv.items.some((it) => it.description.toLowerCase().includes(q));
      if (match) {
        results.push({
          id: `inv-${inv.id}`,
          category: 'invoice',
          categoryLabel: 'الفواتير والمبيعات',
          title: `${inv.invoiceNumber} — ${inv.clientName}`,
          subtitle: `التاريخ: ${inv.issueDate} • الإجمالي: ${formatMoney(inv.totalAmount)}`,
          badge: invStatusLabels[inv.status],
          tab: 'sales',
        });
      }
    });

    // 5. Suppliers
    suppliers.forEach((sup) => {
      const match =
        (sup.companyName || '').toLowerCase().includes(q) ||
        sup.name.toLowerCase().includes(q) ||
        sup.contactPerson.toLowerCase().includes(q) ||
        sup.phone.toLowerCase().includes(q);
      if (match) {
        results.push({
          id: `sup-${sup.id}`,
          category: 'supplier',
          categoryLabel: 'الموردين والمشتريات',
          title: sup.companyName || sup.name,
          subtitle: `المسؤول: ${sup.contactPerson} • ${sup.phone || sup.country}`,
          badge: sup.balance > 0 ? `مستحق: ${formatMoney(sup.balance)}` : 'خالص',
          tab: 'suppliers',
        });
      }
    });

    return results.slice(0, 16);
  }, [query, products, clients, suppliers, projects, invoices, formatMoney]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleSelectResult = (item: SearchResultItem) => {
    onNavigateTab(item.tab);
    setIsOpen(false);
    setMobileSearchOpen(false);
    setQuery('');
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setIsOpen(false);
      setMobileSearchOpen(false);
      searchInputRef.current?.blur();
      return;
    }
    if (!searchResults.length) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIsOpen(true);
      setActiveIndex((prev) => (prev + 1) % searchResults.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIsOpen(true);
      setActiveIndex((prev) => (prev - 1 + searchResults.length) % searchResults.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = searchResults[activeIndex] || searchResults[0];
      if (target) handleSelectResult(target);
    }
  };

  const getCategoryIcon = (category: SearchResultItem['category']) => {
    switch (category) {
      case 'product':
        return <Package className="w-4 h-4 text-amber-400 shrink-0" />;
      case 'client':
        return <Users className="w-4 h-4 text-emerald-400 shrink-0" />;
      case 'project':
        return <FolderKanban className="w-4 h-4 text-sky-400 shrink-0" />;
      case 'invoice':
        return <FileText className="w-4 h-4 text-purple-400 shrink-0" />;
      case 'supplier':
        return <Truck className="w-4 h-4 text-teal-400 shrink-0" />;
    }
  };

  const handleBackup = () => {
    const payload: ErpBackupSnapshot = backupSnapshot ?? {
      version: '3.0',
      exportedAt: new Date().toISOString(),
      companyName: settings.companyNameAr,
      settings,
      projects,
      clients,
      suppliers,
      ledgerEntries: [],
      products,
      invoices,
      dailySales: [],
      expenses: [],
      checks,
      payrolls: [],
      tickets,
      solarSystems: [],
      currencies: [],
      partners: [],
      partnerMovements: [],
      savedContracts: [],
      contractCatalog: [],
      contractAttachments: [],
      dailyGoals: [],
      quotations: [],
      wizardTemplates: [],
      suppliersDirectory: settings.suppliersDirectory || [],
    };
    const jsonText = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const downloadAnchor = document.createElement('a');
    downloadAnchor.href = objectUrl;
    downloadAnchor.download = `rawafid_backup_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  };

  const handleRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const fileReader = new FileReader();
    fileReader.onload = async (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (parsed && typeof parsed === 'object') {
          await onRestoreBackupSnapshot?.(parsed);
        }
      } catch {
        // ignore malformed file
      }
    };
    fileReader.readAsText(file, 'UTF-8');
  };

  return (
    <header className="no-print theme-navbar bg-slate-900/95 backdrop-blur-md text-white shadow-lg border-b border-amber-500/25 sticky top-0 z-40 transition-colors duration-200">
      <div className="max-w-[1440px] mx-auto px-2.5 sm:px-6 lg:px-8 py-1.5 sm:py-2 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        {/* Company Branding + Mobile Menu Trigger */}
        <div className="flex items-center gap-2 sm:gap-3.5 min-w-0">
          {onOpenMobileMenu && (
            <button
              type="button"
              onClick={onOpenMobileMenu}
              aria-label={tr(uiLang, 'فتح قائمة الأقسام', 'Open navigation menu')}
              className="md:hidden min-h-[42px] min-w-[42px] rounded-xl bg-slate-800/90 border border-slate-700 text-amber-400 hover:bg-slate-700 flex items-center justify-center shrink-0 transition"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}
          <RawafidLogo
            variant="header"
            customSrc={settings.logoDataUrl || undefined}
            className="w-[56px] h-9 sm:w-[88px] sm:h-[52px] transition-transform duration-200 hover:scale-[1.03] shrink-0"
          />
          <div className="min-w-0">
            <h1 className="font-extrabold text-xs sm:text-base lg:text-lg tracking-tight text-white truncate max-w-[125px] xs:max-w-[165px] sm:max-w-none">
              {isEn ? settings.companyNameEn : settings.companyNameAr}
            </h1>
            <p className="hidden sm:flex items-center gap-1.5 text-[11px] text-slate-400 truncate mt-0.5">
              <span>{isEn ? settings.locationEn : settings.locationAr}</span>
              <span aria-hidden="true">·</span>
              <span className="text-amber-400 font-semibold tabular-nums">
                {settings.officialCurrency} ({currencySymbol})
              </span>
            </p>
          </div>
        </div>

        {/* Global Search Bar (Desktop inline + Mobile expandable) */}
        <div
          ref={searchContainerRef}
          className={`relative order-3 md:order-2 w-full md:w-auto md:flex-1 md:max-w-md ${
            mobileSearchOpen ? 'block' : 'hidden md:block'
          }`}
        >
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-amber-400 absolute start-3 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onFocus={() => setIsOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setIsOpen(true);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder={tr(
                uiLang,
                'بحث شامل: منتج، زبون، مشروع، فاتورة... (Ctrl+K)',
                'Global search: product, client, project, invoice... (Ctrl+K)'
              )}
              aria-label={tr(uiLang, 'بحث شامل في النظام', 'Global search')}
              className="w-full min-h-[40px] bg-slate-950/80 text-white placeholder-slate-400 text-xs rounded-xl ps-9 pe-8 py-2 border border-slate-700 focus:outline-none focus:border-amber-500 transition"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  searchInputRef.current?.focus();
                }}
                aria-label={tr(uiLang, 'مسح البحث', 'Clear search')}
                className="absolute end-2.5 text-slate-400 hover:text-white p-1"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Search Results Dropdown */}
          {isOpen && query.trim().length > 0 && (
            <div className="absolute top-full mt-2 inset-x-0 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden z-50 max-h-[70vh] flex flex-col">
              <div className="px-3.5 py-2 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between text-[11px] text-slate-400">
                <span>
                  {tr(uiLang, 'نتائج البحث الشامل', 'Search Results')} ({searchResults.length})
                </span>
                <span className="hidden sm:inline">
                  {tr(uiLang, '↑↓ للتنقل • Enter للانتقال', '↑↓ navigate • Enter to open')}
                </span>
              </div>

              {searchResults.length > 0 ? (
                <div className="overflow-y-auto divide-y divide-slate-800/70">
                  {searchResults.map((item, idx) => {
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => handleSelectResult(item)}
                        className={`w-full text-start px-3.5 py-2.5 flex items-center justify-between gap-3 transition ${
                          isActive ? 'bg-slate-800/80' : 'hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="mt-0.5 p-1.5 rounded-lg bg-slate-950/80 border border-slate-800">
                            {getCategoryIcon(item.category)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[10px] font-bold text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded">
                                {item.categoryLabel}
                              </span>
                              <span className="text-xs font-bold text-white truncate">{item.title}</span>
                            </div>
                            <p className="text-[11px] text-slate-400 truncate mt-0.5">{item.subtitle}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {item.badge && (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                              {item.badge}
                            </span>
                          )}
                          <ArrowLeft className={`w-3.5 h-3.5 text-amber-400 ${isEn ? 'rotate-180' : ''}`} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="p-6 text-center text-xs text-slate-400">
                  {tr(
                    uiLang,
                    `لا توجد نتائج مطابقة لـ «${query}» في المنتجات أو الزبائن أو المشاريع أو الفواتير.`,
                    `No matching records for "${query}".`
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Utility Actions (Compact at 320px+, expanded on desktop) */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0 order-2 md:order-3">
          {/* Global Notification Center */}
          <NotificationCenter
            projects={projects}
            products={products}
            tickets={tickets}
            checks={checks}
            onNavigateTab={onNavigateTab}
          />

          {/* AR / EN UI Language Switcher */}
          <button
            type="button"
            onClick={() => setUiLang(isEn ? 'ar' : 'en')}
            title={tr(uiLang, 'التبديل إلى الإنجليزية (EN)', 'Switch to Arabic (AR)')}
            aria-label={tr(uiLang, 'تغيير لغة الواجهة', 'Switch UI language')}
            className="min-h-[38px] sm:min-h-[36px] px-2 sm:px-2.5 py-1 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-amber-300 border border-slate-700 text-[11px] font-black flex items-center gap-1 transition shrink-0"
          >
            <Languages className="w-3.5 h-3.5 shrink-0" />
            <span className="font-mono">{isEn ? 'AR' : 'EN'}</span>
          </button>

          {/* Mobile Search Button */}
          <button
            type="button"
            onClick={() => {
              setMobileSearchOpen((prev) => !prev);
              setTimeout(() => searchInputRef.current?.focus(), 20);
            }}
            aria-label={tr(uiLang, 'فتح البحث الشامل', 'Toggle search')}
            className="md:hidden min-h-[38px] min-w-[38px] p-2 rounded-xl bg-slate-800/80 text-amber-400 border border-slate-700 hover:bg-slate-700 transition flex items-center justify-center"
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Session Status & Portal Switch */}
          {isAuthenticated && profile ? (
            <div className="flex items-center gap-1.5 sm:gap-2 bg-slate-800/90 border border-slate-700 rounded-xl px-1.5 sm:px-2.5 py-1 text-xs">
              {profile.photoURL ? (
                <img
                  src={profile.photoURL}
                  alt={profile.displayName}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full object-cover border border-amber-500/40 shrink-0"
                />
              ) : (
                <Cloud className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              <div className="hidden lg:flex flex-col leading-tight max-w-[130px] truncate">
                <span className="text-[11px] font-bold text-white truncate">{profile.displayName}</span>
                <span className="text-[10px] font-semibold truncate text-emerald-400">
                  {isEn
                    ? ROLE_LABELS_EN[profile.role] || profile.role
                    : ROLE_LABELS[profile.role] || profile.role}
                </span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  onExitToPublicSite?.();
                }}
                title={tr(uiLang, 'تسجيل الخروج والعودة للموقع العام', 'Sign out to public site')}
                aria-label={tr(uiLang, 'تسجيل الخروج', 'Sign out')}
                className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-slate-700/70 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isSigningIn}
              onClick={() => void signInWithGoogle()}
              title={tr(uiLang, 'تسجيل الدخول عبر Google', 'Sign in with Google')}
              className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1.5 min-h-[38px] sm:min-h-[36px] rounded-xl bg-emerald-600/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-600/30 disabled:opacity-60 text-xs font-bold transition whitespace-nowrap"
            >
              {isSigningIn ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LogIn className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">{tr(uiLang, 'دخول Google', 'Sign in')}</span>
            </button>
          )}

          {/* Public Website CMS Shortcut */}
          <button
            type="button"
            onClick={() => (onExitToPublicSite ? onExitToPublicSite() : onNavigateTab('public-site'))}
            aria-label={tr(uiLang, 'عرض الموقع العام', 'View public website')}
            title={tr(uiLang, 'الانتقال لمعاينة الموقع الخارجي', 'Open Public Showcase')}
            className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/35 hover:bg-amber-500/25 text-xs font-bold transition whitespace-nowrap"
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">{tr(uiLang, 'الموقع الخارجي', 'Public Site')}</span>
          </button>

          {/* User Management Shortcut (Super Admin & Admin) */}
          {canManageUsers && (
            <button
              type="button"
              onClick={() => onNavigateTab('users')}
              aria-label={tr(uiLang, 'إدارة المستخدمين', 'Users management')}
              title={tr(uiLang, 'إدارة المستخدمين والصلاحيات', 'Manage users & permissions')}
              className="hidden sm:flex p-2 rounded-xl bg-slate-800/80 text-sky-400 border border-slate-700 hover:bg-slate-700 transition"
            >
              <UserCog className="w-4 h-4" />
            </button>
          )}

          {/* Quick Settings Shortcut (Super Admin only) */}
          {canAccessSettings && (
            <button
              type="button"
              onClick={() => onNavigateTab('settings')}
              aria-label={tr(uiLang, 'إعدادات النظام والعملة', 'System settings')}
              title={tr(uiLang, 'إعدادات الشركة والعملة الرسمية', 'Company & currency settings')}
              className="hidden sm:flex p-2 rounded-xl bg-slate-800/80 text-amber-400 border border-slate-700 hover:bg-slate-700 transition"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}

          {/* Quick Light / Dark Toggle + Theme Palette Switcher */}
          <div className="flex items-center gap-1 bg-slate-800/80 px-1.5 sm:px-2 py-1 rounded-xl border border-slate-700">
            <button
              type="button"
              onClick={() => onThemeChange(currentTheme === 'light' ? 'rawafid' : 'light')}
              title={
                currentTheme === 'light'
                  ? tr(uiLang, 'التبديل إلى الوضع الليلي', 'Switch to Dark Mode')
                  : tr(uiLang, 'التبديل إلى الوضع النهاري الفاتح', 'Switch to Light Mode')
              }
              aria-label={
                currentTheme === 'light'
                  ? tr(uiLang, 'التبديل إلى الوضع الليلي', 'Dark mode')
                  : tr(uiLang, 'التبديل إلى الوضع النهاري الفاتح', 'Light mode')
              }
              className="flex items-center gap-1 px-1.5 sm:px-2 py-1 min-h-[30px] rounded-lg bg-slate-900/70 hover:bg-slate-700 text-amber-400 text-[11px] font-bold border border-slate-700/80 transition shrink-0"
            >
              {currentTheme === 'light' ? (
                <>
                  <Moon className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{tr(uiLang, 'ليلي', 'Dark')}</span>
                </>
              ) : (
                <>
                  <Sun className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{tr(uiLang, 'نهاري', 'Light')}</span>
                </>
              )}
            </button>
            <Palette className="w-4 h-4 text-amber-400 shrink-0 hidden sm:block" />
            <div className="hidden xl:flex items-center gap-1.5">
              {THEME_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onThemeChange(t.id)}
                  title={t.label}
                  className={`w-5 h-5 rounded-full border-2 transition-transform ${
                    currentTheme === t.id
                      ? 'scale-115 border-white ring-2 ring-amber-400/60'
                      : 'border-slate-500/70 opacity-80 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: t.dotColor }}
                />
              ))}
            </div>
            <select
              value={currentTheme}
              onChange={(e) => onThemeChange(e.target.value)}
              aria-label={tr(uiLang, 'تغيير لون وثيم النظام', 'Select theme')}
              className="hidden sm:block xl:hidden bg-slate-900 text-amber-300 text-xs font-semibold rounded-lg px-2 py-1 border border-slate-700 focus:outline-none cursor-pointer"
            >
              {THEME_OPTIONS.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>

          {/* Backup Button */}
          <button
            onClick={handleBackup}
            className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-amber-400 hover:bg-slate-700 text-xs font-medium transition border border-slate-700"
            title={tr(uiLang, 'تحميل نسخة احتياطية JSON', 'Download JSON backup')}
          >
            <Download className="w-4 h-4" />
            <span>{tr(uiLang, 'نسخة احتياطية', 'Backup')}</span>
          </button>

          {/* Restore Button (Editor/Admin/Super Admin) */}
          {canEditRecords && (
            <>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="hidden lg:flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-emerald-400 hover:bg-slate-700 text-xs font-medium transition border border-slate-700"
                title={tr(uiLang, 'استعادة البيانات من ملف', 'Restore backup')}
              >
                <Upload className="w-4 h-4" />
                <span>{tr(uiLang, 'استعادة', 'Restore')}</span>
              </button>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleRestore}
                accept=".json"
                className="hidden"
              />
            </>
          )}
        </div>
      </div>

      {authError && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-2">
          <AuthErrorAlert variant="dark" compact />
        </div>
      )}
    </header>
  );
};
