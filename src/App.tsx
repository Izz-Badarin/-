import React, { useState, useEffect, useMemo, useRef, useCallback, Suspense, lazy } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import {
  initialProducts,
  initialSuppliers,
  initialSolarSystems,
  initialCurrencies,
  initialPartners,
  DEFAULT_CONTRACT_CATALOG,
  DEFAULT_CONTRACT_SUPPLIERS,
  initialDailyGoals,
  MATAHT_ALSHAMS_SUPPLIER,
  MATAHT_ALSHAMS_PRODUCTS,
  SHAMS_ALMADA_SUPPLIER,
  SHAMS_ALMADA_PRODUCTS,
  READY_PRICED_SOLAR_SYSTEMS,
} from './mockData';
import {
  Project,
  Product,
  Invoice,
  JournalEntry,
  ProjectStatus,
  ProjectMaterial,
  Supplier,
  SupplierOperationPayload,
  SupplierTransaction,
  ExpenseRecord,
  Client,
  DailySale,
  SolarSystemPackage,
  MaintenanceTicket,
  TechnicianPayroll,
  CheckRecord,
  Currency,
  Partner,
  PartnerMovement,
  ContractEquipmentItem,
  ContractSupplierDirectoryItem,
  PaymentTermType,
  PowerType,
  SavedContract,
  ContractAttachment,
  DailyGoal,
  ExpiringContractAlert,
  SavedQuotation,
  ContractWizardTemplate,
  ErpBackupSnapshot,
  BackupRestoreScope,
  ManagedUserRecord,
  ManagedUserRole,
  EnergySettings,
  QuotationContractDraft,
  AuditLogRecord,
} from './types';
import {
  AlertTriangle,
  ArrowRight,
  Eye,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  ShieldAlert,
  X,
} from 'lucide-react';
import { RawafidLogo } from './components/RawafidLogo';
import { Navbar } from './components/Navbar';
import { Sidebar, ActiveTab } from './components/Sidebar';
import { DashboardView } from './components/DashboardView';
import { QuickActionsMenu } from './components/QuickActionsMenu';
import { PublicShowcaseLanding } from './components/PublicShowcaseLanding';
import type { ContractsSubTab, ContractPipelinePayload } from './components/ContractsView';
import type { SalesSubTab } from './components/SalesHubView';
import type { AccountingSubTab } from './components/AccountingHubView';
import type { SolarSubTab } from './components/SolarHubView';
import type { ReportsSubTab } from './components/ReportsPartnersHubView';

const ProjectsView = lazy(() =>
  import('./components/ProjectsView').then((m) => ({ default: m.ProjectsView }))
);
const InventoryView = lazy(() =>
  import('./components/InventoryView').then((m) => ({ default: m.InventoryView }))
);
const ClientsView = lazy(() =>
  import('./components/ClientsView').then((m) => ({ default: m.ClientsView }))
);
const UnifiedSuppliersView = lazy(() =>
  import('./components/UnifiedSuppliersView').then((m) => ({ default: m.UnifiedSuppliersView }))
);
const MaintenanceView = lazy(() =>
  import('./components/MaintenanceView').then((m) => ({ default: m.MaintenanceView }))
);
const ContractsView = lazy(() =>
  import('./components/ContractsView').then((m) => ({ default: m.ContractsView }))
);
const SalesHubView = lazy(() =>
  import('./components/SalesHubView').then((m) => ({ default: m.SalesHubView }))
);
const AccountingHubView = lazy(() =>
  import('./components/AccountingHubView').then((m) => ({ default: m.AccountingHubView }))
);
const SolarHubView = lazy(() =>
  import('./components/SolarHubView').then((m) => ({ default: m.SolarHubView }))
);
const ReportsPartnersHubView = lazy(() =>
  import('./components/ReportsPartnersHubView').then((m) => ({ default: m.ReportsPartnersHubView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const UserManagementView = lazy(() =>
  import('./components/UserManagementView').then((m) => ({ default: m.UserManagementView }))
);
const PublicSiteAdminView = lazy(() =>
  import('./components/PublicSiteAdminView').then((m) => ({ default: m.PublicSiteAdminView }))
);
const AuditCenterView = lazy(() =>
  import('./components/AuditCenterView').then((m) => ({ default: m.AuditCenterView }))
);
import { SettingsProvider, useAppSettings } from './contexts/SettingsContext';
import { useAuth } from './contexts/AuthContext';
import { AuthErrorAlert } from './components/AuthErrorAlert';
import {
  BatteryWarrantyAlert,
  computeBatteryWarrantyInfo,
} from './utils/batteryWarrantyMonitor';
import {
  buildPublicShowcaseSnapshot,
  publishPublicShowcase,
} from './services/publicCatalogSync';
import {
  loadLocalEnergySettings,
  saveEnergySettings,
  seedEnergySettingsIfNeeded,
  subscribeEnergySettings,
} from './services/energySettingsService';
import { getCategoryFallbackImage, shouldUpgradeCatalogImage } from './utils/productThumbnails';
import { isSvgFallbackImage } from './utils/imageCompress';
import {
  appendErpAuditLog,
  clearErpCollection,
  ERP_COLLECTIONS,
  ErpCollectionName,
  seedInitialWorkspaceDataIfNeeded,
  seedMissingMatahtAlshamsCatalog,
  seedMissingSupplierCatalog,
  seedMissingSolarSystemsCatalog,
  subscribeErpCollection,
  syncErpCollectionDiff,
} from './services/firestoreErp';
import {
  createManagedUser,
  deleteManagedUser,
  isPrimarySuperAdminEmail,
  normalizeEmail,
  subscribeUserDirectory,
  updateManagedUser,
} from './services/userDirectory';
import {
  buildContractReservationsForState,
  computeReservedQtyByProductId,
  updateContractReservationStatus,
} from './services/inventoryReservation';
import {
  AuditActorContext,
  buildInventoryAuditLog,
  buildPriceAuditLog,
  buildProductLifecycleAuditLog,
  buildSupplierAuditLog,
} from './services/auditService';
import {
  calculateProfitPercentageFromPrices,
  getDefaultProfitPercentageForCategory,
} from './utils/pricingPolicy';
import { generateUniqueQuotationNumber } from './services/quotationWorkflow';
import { WORKSPACE_ID } from './firebase';

const TAB_TO_PATH: Record<ActiveTab, string> = {
  dashboard: '/admin',
  contracts: '/admin/contracts',
  'quote-builder': '/admin/contracts',
  projects: '/admin/projects',
  'solar-systems': '/admin/solar-systems',
  calculator: '/admin/solar-systems',
  suppliers: '/admin/suppliers',
  inventory: '/admin/inventory',
  clients: '/admin/clients',
  sales: '/admin/sales',
  'daily-sales': '/admin/sales',
  checks: '/admin/sales',
  financials: '/admin/financials',
  expenses: '/admin/financials',
  payroll: '/admin/financials',
  currencies: '/admin/financials',
  reports: '/admin/reports',
  partners: '/admin/reports',
  maintenance: '/admin/maintenance',
  'public-site': '/admin/public-site',
  audit: '/admin/audit',
  users: '/admin/users',
  settings: '/admin/settings',
};

function parseRoutePath(pathname: string): { isAdminRoute: boolean; tab: ActiveTab } {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  if (!clean.startsWith('/admin')) {
    return { isAdminRoute: false, tab: 'dashboard' };
  }
  const sub = clean.slice('/admin'.length).replace(/^\/+/, '');
  switch (sub) {
    case '':
      return { isAdminRoute: true, tab: 'dashboard' };
    case 'users':
      return { isAdminRoute: true, tab: 'users' };
    case 'settings':
      return { isAdminRoute: true, tab: 'settings' };
    case 'reports':
      return { isAdminRoute: true, tab: 'reports' };
    case 'contracts':
      return { isAdminRoute: true, tab: 'contracts' };
    case 'projects':
      return { isAdminRoute: true, tab: 'projects' };
    case 'solar-systems':
      return { isAdminRoute: true, tab: 'solar-systems' };
    case 'suppliers':
      return { isAdminRoute: true, tab: 'suppliers' };
    case 'inventory':
      return { isAdminRoute: true, tab: 'inventory' };
    case 'clients':
      return { isAdminRoute: true, tab: 'clients' };
    case 'sales':
      return { isAdminRoute: true, tab: 'sales' };
    case 'financials':
      return { isAdminRoute: true, tab: 'financials' };
    case 'maintenance':
      return { isAdminRoute: true, tab: 'maintenance' };
    case 'public-site':
      return { isAdminRoute: true, tab: 'public-site' };
    case 'audit':
      return { isAdminRoute: true, tab: 'audit' };
    default:
      return { isAdminRoute: true, tab: 'dashboard' };
  }
}

function findMatchingClient(list: Client[], clientId?: string, clientName?: string): Client | undefined {
  if (clientId) {
    const byId = list.find((c) => c.id === clientId);
    if (byId) return byId;
  }
  const normalized = (clientName || '').trim().toLowerCase();
  if (!normalized) return undefined;
  return list.find((c) => c.name.trim().toLowerCase() === normalized);
}

const AUDIT_FALLBACK_STORAGE_KEY = 'erp_audit_logs_fallback_v1';

function loadCachedAuditLogs(): AuditLogRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(AUDIT_FALLBACK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AuditLogRecord[]) : [];
  } catch {
    return [];
  }
}

function saveCachedAuditLogs(logs: AuditLogRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUDIT_FALLBACK_STORAGE_KEY, JSON.stringify(logs.slice(0, 500)));
  } catch {
    // Ignore quota/storage errors
  }
}

function mergeAuditLogLists(primary: AuditLogRecord[], secondary: AuditLogRecord[]): AuditLogRecord[] {
  const byId = new Map<string, AuditLogRecord>();
  for (const item of secondary) {
    if (item?.id) byId.set(item.id, item);
  }
  for (const item of primary) {
    if (item?.id) byId.set(item.id, item);
  }
  return Array.from(byId.values())
    .sort((a, b) => (b.timestampIso || '').localeCompare(a.timestampIso || ''))
    .slice(0, 1000);
}

const LEGACY_NON_MATAHT_SUPPLIER_IDS = new Set([
  'sup-jinko-agent',
  'sup-fast-cash',
  'sup-wind-horizons',
  'sup-deye-main',
  'sup-breakers-ind',
  'sup-panels-board',
  'sup-steel-hebron',
]);

const LEGACY_NON_MATAHT_SUPPLIER_NAMES = new Set([
  'وكيل jinko المعتمد - الخليل',
  'مستودع الطاقة السريع (نقدي)',
  'شركة الآفاق للحلول الريحية',
  'المستودع الرئيسي - deye',
  'شركة القواطع الصناعية',
  'مورد اللوحات الكهربائية',
  'مشغل الحديد والهياكل - الخليل',
]);

function isLegacyNonMatahtSupplier(id?: string, name?: string, companyName?: string): boolean {
  if (id && LEGACY_NON_MATAHT_SUPPLIER_IDS.has(id.trim())) return true;
  const n = (name || '').trim().toLowerCase();
  const cn = (companyName || '').trim().toLowerCase();
  return Boolean((n && LEGACY_NON_MATAHT_SUPPLIER_NAMES.has(n)) || (cn && LEGACY_NON_MATAHT_SUPPLIER_NAMES.has(cn)));
}

function mergeReadySolarSystems(items: SolarSystemPackage[]): SolarSystemPackage[] {
  const filtered = items.filter((s) => s.id !== 'sys-1');
  const existingIds = new Set(filtered.map((s) => s.id));
  const missing = READY_PRICED_SOLAR_SYSTEMS.filter((s) => !existingIds.has(s.id));
  return [...filtered, ...missing].sort((a, b) => (a.capacityKW || 0) - (b.capacityKW || 0));
}

function mergeMatahtContractCatalog(items: ContractEquipmentItem[]): ContractEquipmentItem[] {
  const defaultById = new Map(DEFAULT_CONTRACT_CATALOG.map((d) => [d.id, d]));
  const customOrMataht = items
    .map((item) => {
      const hasMataht = (item.suppliers || []).some(
        (sup) => !isLegacyNonMatahtSupplier(sup.supplierId, sup.name)
      );
      if (hasMataht) {
        return {
          ...item,
          suppliers: (item.suppliers || []).filter(
            (sup) => !isLegacyNonMatahtSupplier(sup.supplierId, sup.name)
          ),
        };
      }
      if (defaultById.has(item.id)) {
        return defaultById.get(item.id)!;
      }
      return null;
    })
    .filter((x): x is ContractEquipmentItem => x !== null);

  const existingIds = new Set(customOrMataht.map((x) => x.id));
  const missingDefaults = DEFAULT_CONTRACT_CATALOG.filter((d) => !existingIds.has(d.id));
  return [...customOrMataht, ...missingDefaults];
}

function findMatchingSupplier(list: Supplier[], supplierId?: string, supplierName?: string): Supplier | undefined {
  if (supplierId) {
    const byId = list.find((s) => s.id === supplierId);
    if (byId) return byId;
  }
  const normalized = (supplierName || '').trim().toLowerCase();
  if (!normalized) return undefined;
  return list.find(
    (s) =>
      s.name.trim().toLowerCase() === normalized ||
      (s.companyName || '').trim().toLowerCase() === normalized
  );
}

function upgradeSeededProductsInMemory(savedProducts: Product[]): Product[] {
  const byId = new Map(initialProducts.map((p) => [p.id, p]));
  const bySku = new Map(
    initialProducts
      .filter((p) => Boolean(p.sku))
      .map((p) => [p.sku!.trim().toLowerCase(), p])
  );
  return savedProducts.map((p) => {
    const skuKey = (p.sku || '').trim().toLowerCase();
    const seed = byId.get(p.id) || (skuKey ? bySku.get(skuKey) : undefined);
    if (seed) {
      const needsStudioPhoto =
        !p.imageUrl || isSvgFallbackImage(p.imageUrl) || shouldUpgradeCatalogImage(p.imageUrl, seed.imageUrl);
      const nextImg = needsStudioPhoto
        ? seed.imageUrl || getCategoryFallbackImage(p.category, `${p.model || ''} ${p.brand || ''} ${p.name}`)
        : p.imageUrl;
      return {
        ...p,
        name: seed.name,
        model: seed.model || p.model,
        specs: seed.specs || p.specs,
        sku: p.sku || seed.sku,
        imageUrl: nextImg,
        thumbnailUrl: needsStudioPhoto ? seed.thumbnailUrl || nextImg : p.thumbnailUrl,
      };
    }
    const needsCustomFallback = !p.imageUrl || isSvgFallbackImage(p.imageUrl);
    return {
      ...p,
      imageUrl: needsCustomFallback
        ? getCategoryFallbackImage(p.category, `${p.model || ''} ${p.brand || ''} ${p.name}`)
        : p.imageUrl,
    };
  });
}

function migrateInitialProducts(savedProducts: Product[]): Product[] {
  const updatedExisting = upgradeSeededProductsInMemory(savedProducts);
  const existingIds = new Set(updatedExisting.map((p) => p.id));
  const missingSeeds = initialProducts.filter((p) => !existingIds.has(p.id));
  return [...updatedExisting, ...missingSeeds];
}

export function checkActiveContractsBatteryWarranties(
  contracts: SavedContract[],
  catalog: ContractEquipmentItem[],
  withinDays = 30
): BatteryWarrantyAlert[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const expiringAlerts: BatteryWarrantyAlert[] = [];

  for (const sc of contracts) {
    if ((sc.state.contractStatus || 'active') !== 'active') continue;

    const info = computeBatteryWarrantyInfo(sc.state, catalog);
    if (!info) continue;

    const endMs = new Date(`${info.warrantyEndDate}T00:00:00`).getTime();
    if (Number.isNaN(endMs)) continue;

    const daysRemaining = Math.ceil((endMs - today.getTime()) / (1000 * 60 * 60 * 24));
    if (daysRemaining >= 0 && daysRemaining <= withinDays) {
      expiringAlerts.push({
        contractId: sc.id,
        contractNumber: sc.state.contractNumber,
        clientName: sc.state.clientName || 'عميل غير محدد',
        clientPhone: sc.state.clientPhone,
        batteryNames: info.batteryNames,
        batteryCount: info.batteryCount,
        batteryKwh: info.batteryKwh,
        warrantyYears: info.warrantyYears,
        warrantyLabel: info.warrantyLabel,
        warrantyStartDate: info.warrantyStartDate,
        warrantyEndDate: info.warrantyEndDate,
        daysRemaining,
        status: 'critical',
      });
    }
  }

  return expiringAlerts.sort((a, b) => a.daysRemaining - b.daysRemaining);
}

export function checkActiveContractsExpiringSoon(
  contracts: SavedContract[],
  withinDays = 30
): ExpiringContractAlert[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const alerts: ExpiringContractAlert[] = [];

  for (const sc of contracts) {
    if ((sc.state.contractStatus || 'active') !== 'active') continue;

    const rawEndDate = (sc.state.expiryDate || sc.state.maintEnd || '').trim();
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(rawEndDate);
    if (!match) continue;

    const endDate = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    endDate.setHours(0, 0, 0, 0);
    if (Number.isNaN(endDate.getTime())) continue;

    const daysRemaining = Math.round((endDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    if (daysRemaining >= 0 && daysRemaining <= withinDays) {
      alerts.push({
        contractId: sc.id,
        contractNumber: sc.state.contractNumber,
        contractType: sc.state.contractType,
        clientName: sc.state.clientName || 'عميل غير محدد',
        clientPhone: sc.state.clientPhone,
        expiryDate: rawEndDate,
        daysRemaining,
        contractTotal: sc.state.contractTotal || sc.state.annualMaintFee || 0,
        currency: sc.state.currency,
      });
    }
  }

  return alerts.sort((a, b) => a.daysRemaining - b.daysRemaining);
}

function normalizePartnerConsistency(list: Partner[]): Partner[] {
  const legacyAsymRoles = new Set([
    'شريك وإدارة هندسية',
    'شريك وإدارة مالية وتنفيذية',
    'شريك ومستثمر',
    'شريك',
    '',
  ]);
  const equalBase = list.length > 0 ? Math.floor((100 / list.length) * 100) / 100 : 50;
  const commonRole =
    list.find((p) => p.role && !legacyAsymRoles.has(p.role.trim()))?.role?.trim() || 'شريك وإدارة';

  return list.map((p, idx) => {
    const hasLegacyRole = !p.role || legacyAsymRoles.has(p.role.trim());
    const equalShare =
      idx === list.length - 1
        ? Number((100 - equalBase * (list.length - 1)).toFixed(2))
        : equalBase;
    return {
      ...p,
      role: hasLegacyRole ? commonRole : p.role,
      sharePercentage:
        list.length === 2 && (p.sharePercentage === 50 || hasLegacyRole)
          ? 50
          : hasLegacyRole
          ? equalShare
          : p.sharePercentage,
    };
  });
}

function AppContent() {
  const { settings, updateSettings, settingsSyncError, clearSettingsSyncError, uiLang, dir } = useAppSettings();
  const {
    profile,
    authReady,
    isAuthenticated,
    isAuthorizedTeamMember,
    isSuperAdmin,
    canManageUsers,
    canAccessSettings,
    canAccessReports,
    canAccessAuditCenter,
    canViewSecurityAuditLogs,
    canEditRecords,
    canDeleteRecords,
    canManageSuppliers,
    isSigningIn,
    authError,
    signInWithGoogle,
    logout,
    clearAuthError,
  } = useAuth();
  const [managedUsers, setManagedUsers] = useState<ManagedUserRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);

  const uidSuffix = () => `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  // Real Browser URL Routing (/ + /admin/*)
  const [currentPath, setCurrentPath] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname || '/' : '/'
  );
  const parsedRoute = useMemo(() => parseRoutePath(currentPath), [currentPath]);
  const [activeTab, setActiveTab] = useState<ActiveTab>(parsedRoute.tab);
  const [contractsSubTab, setContractsSubTab] = useState<ContractsSubTab>('saved');
  const [salesSubTab, setSalesSubTab] = useState<SalesSubTab>('daily-sales');
  const [accountingSubTab, setAccountingSubTab] = useState<AccountingSubTab>('ledger');
  const [solarSubTab, setSolarSubTab] = useState<SolarSubTab>('systems');
  const [reportsSubTab, setReportsSubTab] = useState<ReportsSubTab>('reports');
  const [focusQuotationId, setFocusQuotationId] = useState<string | null>(null);
  const [inventoryOnlyLowStock, setInventoryOnlyLowStock] = useState(false);
  const [inventorySupplierFilter, setInventorySupplierFilter] = useState<string>('all');
  const [inventoryPreselectSupplierForAdd, setInventoryPreselectSupplierForAdd] = useState<string | null>(null);
  const [navNonce, setNavNonce] = useState(0);
  const [erpSyncError, setErpSyncError] = useState<string | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (parsedRoute.isAdminRoute) {
      document.documentElement.dir = dir;
      document.documentElement.lang = uiLang;
    } else {
      document.documentElement.dir = 'rtl';
      document.documentElement.lang = 'ar';
    }
  }, [parsedRoute.isAdminRoute, dir, uiLang]);

  const pushPath = useCallback((targetPath: string) => {
    const clean = targetPath.replace(/\/+$/, '') || '/';
    setCurrentPath(clean);
    if (typeof window !== 'undefined' && window.location.pathname !== clean) {
      window.history.pushState(null, '', clean);
    }
    const parsed = parseRoutePath(clean);
    if (parsed.isAdminRoute) {
      setActiveTab(parsed.tab);
    }
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const next = window.location.pathname || '/';
      setCurrentPath(next);
      const parsed = parseRoutePath(next);
      if (parsed.isAdminRoute) {
        setActiveTab(parsed.tab);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Keep activeTab synced when URL route changes
  useEffect(() => {
    if (parsedRoute.isAdminRoute) {
      setActiveTab(parsedRoute.tab);
    }
  }, [parsedRoute.isAdminRoute, parsedRoute.tab]);

  // Auto-enter /admin when an authorized user completes Google Sign-In from the public page
  const prevAuthStateRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (!authReady) return;
    if (prevAuthStateRef.current === null) {
      prevAuthStateRef.current = isAuthorizedTeamMember;
      return;
    }
    if (!prevAuthStateRef.current && isAuthorizedTeamMember && !parsedRoute.isAdminRoute) {
      pushPath('/admin');
    } else if (prevAuthStateRef.current && !isAuthorizedTeamMember && parsedRoute.isAdminRoute) {
      pushPath('/');
    }
    prevAuthStateRef.current = isAuthorizedTeamMember;
  }, [authReady, isAuthorizedTeamMember, parsedRoute.isAdminRoute, pushPath]);

  const navigateToTab = (tab: ActiveTab | 'inventory-low-stock') => {
    setNavNonce((n) => n + 1);
    if (tab === 'inventory-low-stock') {
      setInventoryOnlyLowStock(true);
      setInventorySupplierFilter('all');
      setActiveTab('inventory');
      pushPath('/admin/inventory');
    } else if (tab === 'inventory') {
      setInventoryOnlyLowStock(false);
      setInventorySupplierFilter('all');
      setActiveTab('inventory');
      pushPath('/admin/inventory');
    } else if (tab === 'quote-builder') {
      setContractsSubTab('quotations');
      setActiveTab('contracts');
      pushPath('/admin/contracts');
    } else if (tab === 'suppliers') {
      setActiveTab('suppliers');
      pushPath('/admin/suppliers');
    } else if (tab === 'contracts') {
      setContractsSubTab('saved');
      setActiveTab('contracts');
      pushPath('/admin/contracts');
    } else if (tab === 'daily-sales') {
      setSalesSubTab('daily-sales');
      setActiveTab('sales');
      pushPath('/admin/sales');
    } else if (tab === 'checks') {
      setSalesSubTab('checks');
      setActiveTab('sales');
      pushPath('/admin/sales');
    } else if (tab === 'sales') {
      setSalesSubTab('invoices');
      setActiveTab('sales');
      pushPath('/admin/sales');
    } else if (tab === 'expenses') {
      setAccountingSubTab('expenses');
      setActiveTab('financials');
      pushPath('/admin/financials');
    } else if (tab === 'payroll') {
      setAccountingSubTab('payroll');
      setActiveTab('financials');
      pushPath('/admin/financials');
    } else if (tab === 'currencies') {
      setAccountingSubTab('currencies');
      setActiveTab('financials');
      pushPath('/admin/financials');
    } else if (tab === 'financials') {
      setAccountingSubTab('ledger');
      setActiveTab('financials');
      pushPath('/admin/financials');
    } else if (tab === 'calculator') {
      setSolarSubTab('calculator');
      setActiveTab('solar-systems');
      pushPath('/admin/solar-systems');
    } else if (tab === 'solar-systems') {
      setSolarSubTab('systems');
      setActiveTab('solar-systems');
      pushPath('/admin/solar-systems');
    } else if (tab === 'partners') {
      setReportsSubTab('partners');
      setActiveTab('reports');
      pushPath('/admin/reports');
    } else if (tab === 'reports') {
      setReportsSubTab('reports');
      setActiveTab('reports');
      pushPath('/admin/reports');
    } else {
      setActiveTab(tab);
      pushPath(TAB_TO_PATH[tab] || '/admin');
    }
  };

  const currentTheme = settings.theme || 'light';
  const handleThemeChange = (theme: string) => {
    updateSettings({ theme });
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', currentTheme);
  }, [currentTheme]);

  // ERP Collections State + Mirror Refs for clean diff synchronization with Cloud Firestore
  const [projects, setProjects] = useState<Project[]>([]);
  const [products, setProducts] = useState<Product[]>(() => initialProducts);
  const [solarSystems, setSolarSystems] = useState<SolarSystemPackage[]>(() => initialSolarSystems);
  const [currencies, setCurrencies] = useState<Currency[]>(initialCurrencies);
  const [partners, setPartners] = useState<Partner[]>(() => normalizePartnerConsistency(initialPartners));
  const [partnerMovements, setPartnerMovements] = useState<PartnerMovement[]>([]);
  const [checks, setChecks] = useState<CheckRecord[]>([]);
  const [tickets, setTickets] = useState<MaintenanceTicket[]>([]);
  const [payrolls, setPayrolls] = useState<TechnicianPayroll[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>(() => initialSuppliers);
  const [clients, setClients] = useState<Client[]>([]);
  const [dailySales, setDailySales] = useState<DailySale[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [contractCatalog, setContractCatalog] = useState<ContractEquipmentItem[]>(() => DEFAULT_CONTRACT_CATALOG);
  const [savedContracts, setSavedContracts] = useState<SavedContract[]>([]);
  const [dailyGoals, setDailyGoals] = useState<DailyGoal[]>(() => initialDailyGoals);
  const [contractAttachments, setContractAttachments] = useState<ContractAttachment[]>([]);
  const [quotations, setQuotations] = useState<SavedQuotation[]>([]);
  const [wizardTemplates, setWizardTemplates] = useState<ContractWizardTemplate[]>([]);
  const [energySettings, setEnergySettings] = useState<EnergySettings>(() => loadLocalEnergySettings());
  const [pendingQuotationDraft, setPendingQuotationDraft] = useState<QuotationContractDraft | null>(null);

  const projectsRef = useRef(projects);
  const productsRef = useRef(products);
  const solarSystemsRef = useRef(solarSystems);
  const currenciesRef = useRef(currencies);
  const partnersRef = useRef(partners);
  const partnerMovementsRef = useRef(partnerMovements);
  const checksRef = useRef(checks);
  const ticketsRef = useRef(tickets);
  const payrollsRef = useRef(payrolls);
  const suppliersRef = useRef(suppliers);
  const clientsRef = useRef(clients);
  const dailySalesRef = useRef(dailySales);
  const expensesRef = useRef(expenses);
  const invoicesRef = useRef(invoices);
  const journalEntriesRef = useRef(journalEntries);
  const contractCatalogRef = useRef(contractCatalog);
  const savedContractsRef = useRef(savedContracts);
  const dailyGoalsRef = useRef(dailyGoals);
  const contractAttachmentsRef = useRef(contractAttachments);
  const quotationsRef = useRef(quotations);
  const wizardTemplatesRef = useRef(wizardTemplates);

  projectsRef.current = projects;
  productsRef.current = products;
  solarSystemsRef.current = solarSystems;
  currenciesRef.current = currencies;
  partnersRef.current = partners;
  partnerMovementsRef.current = partnerMovements;
  checksRef.current = checks;
  ticketsRef.current = tickets;
  payrollsRef.current = payrolls;
  suppliersRef.current = suppliers;
  clientsRef.current = clients;
  dailySalesRef.current = dailySales;
  expensesRef.current = expenses;
  invoicesRef.current = invoices;
  journalEntriesRef.current = journalEntries;
  contractCatalogRef.current = contractCatalog;
  savedContractsRef.current = savedContracts;
  dailyGoalsRef.current = dailyGoals;
  contractAttachmentsRef.current = contractAttachments;
  quotationsRef.current = quotations;
  wizardTemplatesRef.current = wizardTemplates;

  // Real-time Firestore subscriptions for all 21 ERP collections (ONLY when authenticated & authorized)
  const seededWorkspaceRef = useRef(false);
  useEffect(() => {
    if (!authReady || !isAuthorizedTeamMember) return;

    const serverLoaded = new Set<string>();
    const emptyFromServer = new Set<string>();

    const checkAndSeedInitialCatalog = () => {
      if (seededWorkspaceRef.current || !canEditRecords || !profile?.email) return;
      const coreCols = [
        ERP_COLLECTIONS.products,
        ERP_COLLECTIONS.suppliers,
        ERP_COLLECTIONS.solarSystems,
        ERP_COLLECTIONS.currencies,
        ERP_COLLECTIONS.partners,
        ERP_COLLECTIONS.contractCatalog,
      ];
      if (!coreCols.every((c) => serverLoaded.has(c))) return;
      seededWorkspaceRef.current = true;
      if (coreCols.some((c) => emptyFromServer.has(c))) {
        void seedInitialWorkspaceDataIfNeeded({
          actorEmail: profile.email,
          products: initialProducts,
          suppliers: initialSuppliers,
          solarSystems: initialSolarSystems,
          currencies: initialCurrencies,
          partners: normalizePartnerConsistency(initialPartners),
          contractCatalog: DEFAULT_CONTRACT_CATALOG,
        });
      }
    };

    const bindCollection = <T,>(
      colName: ErpCollectionName,
      ref: React.MutableRefObject<T[]>,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      options?: { keepDefaultsIfEmpty?: boolean; transform?: (items: T[]) => T[] }
    ) =>
      subscribeErpCollection<T>(
        colName,
        (items, meta) => {
          if (!(items.length === 0 && options?.keepDefaultsIfEmpty)) {
            const finalList = options?.transform ? options.transform(items) : items;
            ref.current = finalList;
            setter(finalList);
          }
          if (meta.fromServer) {
            serverLoaded.add(colName);
            if (meta.empty) emptyFromServer.add(colName);
            else emptyFromServer.delete(colName);
            checkAndSeedInitialCatalog();
          }
        },
        (err) => {
          console.warn(`Firestore subscription notice (${colName}):`, err.message);
        }
      );

    const unsubs = [
      bindCollection<Project>(ERP_COLLECTIONS.projects, projectsRef, setProjects),
      bindCollection<Product>(ERP_COLLECTIONS.products, productsRef, setProducts, {
        keepDefaultsIfEmpty: true,
        transform: (items) => {
          const onlyActiveCatalogAndCustom = upgradeSeededProductsInMemory(
            items.filter((p) => !isLegacyNonMatahtSupplier(p.supplierId, p.supplierName))
          );
          const existingIds = new Set(onlyActiveCatalogAndCustom.map((p) => p.id));
          const existingSkus = new Set(
            onlyActiveCatalogAndCustom
              .map((p) => (p.sku || '').trim().toLowerCase())
              .filter(Boolean)
          );
          const seededCombined = [...MATAHT_ALSHAMS_PRODUCTS, ...SHAMS_ALMADA_PRODUCTS];
          const missing = seededCombined.filter(
            (p) =>
              !existingIds.has(p.id) &&
              !(p.sku && existingSkus.has(p.sku.trim().toLowerCase()))
          );
          if (
            canManageSuppliers &&
            !mtsLocalFallbackActiveRef.current &&
            !shamsLocalFallbackActiveRef.current &&
            missing.length === 0
          ) {
            return onlyActiveCatalogAndCustom;
          }
          return missing.length > 0
            ? [...onlyActiveCatalogAndCustom, ...missing]
            : onlyActiveCatalogAndCustom;
        },
      }),
      bindCollection<Client>(ERP_COLLECTIONS.clients, clientsRef, setClients),
      bindCollection<Supplier>(ERP_COLLECTIONS.suppliers, suppliersRef, setSuppliers, {
        keepDefaultsIfEmpty: true,
        transform: (items) => {
          const clean = items.filter(
            (s) => !isLegacyNonMatahtSupplier(s.id, s.name, s.companyName)
          );
          const hasSup = (target: Supplier) =>
            clean.some(
              (s) =>
                s.id === target.id ||
                s.name.trim() === target.name.trim() ||
                (s.companyName || '').trim() === target.name.trim()
            );
          const extra: Supplier[] = [];
          if (!hasSup(MATAHT_ALSHAMS_SUPPLIER)) extra.push(MATAHT_ALSHAMS_SUPPLIER);
          if (!hasSup(SHAMS_ALMADA_SUPPLIER)) extra.push(SHAMS_ALMADA_SUPPLIER);
          return extra.length > 0 ? [...extra, ...clean] : clean;
        },
      }),
      bindCollection<Invoice>(ERP_COLLECTIONS.invoices, invoicesRef, setInvoices),
      bindCollection<DailySale>(ERP_COLLECTIONS.dailySales, dailySalesRef, setDailySales),
      bindCollection<ExpenseRecord>(ERP_COLLECTIONS.expenses, expensesRef, setExpenses),
      bindCollection<CheckRecord>(ERP_COLLECTIONS.checks, checksRef, setChecks),
      bindCollection<TechnicianPayroll>(ERP_COLLECTIONS.payrolls, payrollsRef, setPayrolls),
      bindCollection<MaintenanceTicket>(ERP_COLLECTIONS.tickets, ticketsRef, setTickets),
      bindCollection<SolarSystemPackage>(
        ERP_COLLECTIONS.solarSystems,
        solarSystemsRef,
        setSolarSystems,
        {
          keepDefaultsIfEmpty: true,
          transform: (items) => mergeReadySolarSystems(items),
        }
      ),
      bindCollection<Currency>(ERP_COLLECTIONS.currencies, currenciesRef, setCurrencies, {
        keepDefaultsIfEmpty: true,
      }),
      bindCollection<Partner>(ERP_COLLECTIONS.partners, partnersRef, setPartners, {
        keepDefaultsIfEmpty: true,
        transform: (list) => normalizePartnerConsistency(list),
      }),
      bindCollection<PartnerMovement>(
        ERP_COLLECTIONS.partnerMovements,
        partnerMovementsRef,
        setPartnerMovements
      ),
      bindCollection<JournalEntry>(
        ERP_COLLECTIONS.journalEntries,
        journalEntriesRef,
        setJournalEntries
      ),
      bindCollection<ContractEquipmentItem>(
        ERP_COLLECTIONS.contractCatalog,
        contractCatalogRef,
        setContractCatalog,
        {
          keepDefaultsIfEmpty: true,
          transform: (items) => mergeMatahtContractCatalog(items),
        }
      ),
      bindCollection<SavedContract>(
        ERP_COLLECTIONS.savedContracts,
        savedContractsRef,
        setSavedContracts,
        {
          transform: (list) =>
            [...list].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')),
        }
      ),
      bindCollection<ContractAttachment>(
        ERP_COLLECTIONS.contractAttachments,
        contractAttachmentsRef,
        setContractAttachments
      ),
      bindCollection<DailyGoal>(ERP_COLLECTIONS.dailyGoals, dailyGoalsRef, setDailyGoals, {
        keepDefaultsIfEmpty: true,
      }),
      bindCollection<SavedQuotation>(ERP_COLLECTIONS.quotations, quotationsRef, setQuotations, {
        transform: (list) =>
          [...list].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')),
      }),
      bindCollection<ContractWizardTemplate>(
        ERP_COLLECTIONS.wizardTemplates,
        wizardTemplatesRef,
        setWizardTemplates
      ),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, isAuthorizedTeamMember, canEditRecords, canManageSuppliers, profile?.email]);

  useEffect(() => {
    if (!authReady || !canManageUsers) {
      setManagedUsers([]);
      return;
    }
    return subscribeUserDirectory(
      (list) => setManagedUsers(list),
      () => {}
    );
  }, [authReady, canManageUsers]);

  useEffect(() => {
    if (!authReady || !canAccessAuditCenter) {
      setAuditLogs([]);
      return;
    }
    const cached = loadCachedAuditLogs();
    if (cached.length > 0) {
      setAuditLogs((prev) => mergeAuditLogLists(prev, cached));
    }
    return subscribeErpCollection<AuditLogRecord>(
      ERP_COLLECTIONS.auditLogs,
      (items) =>
        setAuditLogs((prev) => {
          const merged = mergeAuditLogLists(items, mergeAuditLogLists(prev, loadCachedAuditLogs()));
          saveCachedAuditLogs(merged);
          return merged;
        }),
      () => {}
    );
  }, [authReady, canAccessAuditCenter]);

  const auditActor = useMemo<AuditActorContext>(
    () => ({
      email: profile?.email || 'system@rawafid.ps',
      displayName: profile?.displayName || profile?.email || 'مدير النظام',
      role: profile?.role || 'admin',
    }),
    [profile?.email, profile?.displayName, profile?.role]
  );

  const appendAuditLogs = useCallback(
    (entries: AuditLogRecord[]) => {
      if (!entries || entries.length === 0) return;
      setAuditLogs((prev) => {
        const merged = mergeAuditLogLists(entries, prev);
        saveCachedAuditLogs(merged);
        return merged;
      });
      for (const entry of entries) {
        void appendErpAuditLog(entry, profile?.email);
      }
    },
    [profile?.email]
  );

  const mtsLocalFallbackActiveRef = useRef(false);
  const shamsLocalFallbackActiveRef = useRef(false);

  const runMatahtAlshamsCatalogSync = useCallback(
    async (forceMissingItems = false) => {
      if (!profile?.email) {
        return { supplierAdded: false, productsAdded: 0, error: 'يرجى تسجيل الدخول أولاً' };
      }
      const res = await seedMissingMatahtAlshamsCatalog({
        actorEmail: profile.email,
        supplier: MATAHT_ALSHAMS_SUPPLIER,
        products: MATAHT_ALSHAMS_PRODUCTS,
        forceMissingItems,
      });

      if (res.error) {
        mtsLocalFallbackActiveRef.current = true;
        // Ensure supplier & catalog appear cleanly in session UI even if Firestore rules blocked remote write
        setSuppliers((prev) => {
          const hasSup = prev.some(
            (s) =>
              s.id === MATAHT_ALSHAMS_SUPPLIER.id ||
              s.name.trim() === MATAHT_ALSHAMS_SUPPLIER.name.trim()
          );
          const next = hasSup ? prev : [MATAHT_ALSHAMS_SUPPLIER, ...prev];
          suppliersRef.current = next;
          return next;
        });
        setProducts((prev) => {
          const upgraded = upgradeSeededProductsInMemory(prev);
          const existingIds = new Set(upgraded.map((p) => p.id));
          const missing = MATAHT_ALSHAMS_PRODUCTS.filter((p) => !existingIds.has(p.id));
          const next = missing.length > 0 ? [...upgraded, ...missing] : upgraded;
          productsRef.current = next;
          return next;
        });
      } else {
        mtsLocalFallbackActiveRef.current = false;
        if (res.supplierAdded || res.productsAdded > 0) {
          const logs: AuditLogRecord[] = [];
          if (res.supplierAdded) {
            logs.push(
              buildSupplierAuditLog({
                supplier: MATAHT_ALSHAMS_SUPPLIER,
                operationType: 'create',
                reason: 'مزامنة المورد الافتراضي المعتمد: ما تحت الشمس (التلاحمة)',
                actor: auditActor,
              })
            );
          }
          if (res.productsAdded > 0) {
            logs.push(
              buildProductLifecycleAuditLog({
                product: MATAHT_ALSHAMS_PRODUCTS[0],
                operationType: 'create',
                reason: `مزامنة كتالوج ما تحت الشمس في المستودع (${res.productsAdded} صنف)`,
                actor: auditActor,
              })
            );
          }
          appendAuditLogs(logs);
        }
      }
      return res;
    },
    [profile?.email, auditActor, appendAuditLogs]
  );

  const runShamsAlmadaCatalogSync = useCallback(
    async (forceMissingItems = false) => {
      if (!profile?.email) {
        return { supplierAdded: false, productsAdded: 0, error: 'يرجى تسجيل الدخول أولاً' };
      }
      const res = await seedMissingSupplierCatalog({
        actorEmail: profile.email,
        supplier: SHAMS_ALMADA_SUPPLIER,
        products: SHAMS_ALMADA_PRODUCTS,
        forceMissingItems,
      });

      if (res.error) {
        shamsLocalFallbackActiveRef.current = true;
        setSuppliers((prev) => {
          const hasSup = prev.some(
            (s) =>
              s.id === SHAMS_ALMADA_SUPPLIER.id ||
              s.name.trim() === SHAMS_ALMADA_SUPPLIER.name.trim()
          );
          const next = hasSup ? prev : [SHAMS_ALMADA_SUPPLIER, ...prev];
          suppliersRef.current = next;
          return next;
        });
        setProducts((prev) => {
          const upgraded = upgradeSeededProductsInMemory(prev);
          const existingIds = new Set(upgraded.map((p) => p.id));
          const missing = SHAMS_ALMADA_PRODUCTS.filter((p) => !existingIds.has(p.id));
          const next = missing.length > 0 ? [...upgraded, ...missing] : upgraded;
          productsRef.current = next;
          return next;
        });
      } else {
        shamsLocalFallbackActiveRef.current = false;
        if (res.supplierAdded || res.productsAdded > 0) {
          const logs: AuditLogRecord[] = [];
          if (res.supplierAdded) {
            logs.push(
              buildSupplierAuditLog({
                supplier: SHAMS_ALMADA_SUPPLIER,
                operationType: 'create',
                reason: 'مزامنة مورد شمس المدى للطاقة الشمسية (يوسف عليان)',
                actor: auditActor,
              })
            );
          }
          if (res.productsAdded > 0) {
            logs.push(
              buildProductLifecycleAuditLog({
                product: SHAMS_ALMADA_PRODUCTS[0],
                operationType: 'create',
                reason: `مزامنة كتالوج شمس المدى في المستودع (${res.productsAdded} صنف)`,
                actor: auditActor,
              })
            );
          }
          appendAuditLogs(logs);
        }
      }
      return res;
    },
    [profile?.email, auditActor, appendAuditLogs]
  );

  const runAllSupplierCatalogsSync = useCallback(
    async (forceMissingItems = false) => {
      const [mtsRes, shamsRes] = await Promise.all([
        runMatahtAlshamsCatalogSync(forceMissingItems),
        runShamsAlmadaCatalogSync(forceMissingItems),
      ]);
      return {
        supplierAdded: mtsRes.supplierAdded || shamsRes.supplierAdded,
        productsAdded: (mtsRes.productsAdded || 0) + (shamsRes.productsAdded || 0),
        error: mtsRes.error || shamsRes.error,
      };
    },
    [runMatahtAlshamsCatalogSync, runShamsAlmadaCatalogSync]
  );

  // Automatically insert Mataht Al-Shams & Shams Al-Mada suppliers + catalogs into Firestore if absent
  const mtsCatalogSyncedRef = useRef(false);
  useEffect(() => {
    if (!authReady || !isAuthorizedTeamMember || !canManageSuppliers || !profile?.email) return;
    if (mtsCatalogSyncedRef.current) return;
    mtsCatalogSyncedRef.current = true;
    void runMatahtAlshamsCatalogSync(false);
  }, [authReady, isAuthorizedTeamMember, canManageSuppliers, profile?.email, runMatahtAlshamsCatalogSync]);

  const shamsCatalogSyncedRef = useRef(false);
  useEffect(() => {
    if (!authReady || !isAuthorizedTeamMember || !canManageSuppliers || !profile?.email) return;
    if (shamsCatalogSyncedRef.current) return;
    shamsCatalogSyncedRef.current = true;
    void runShamsAlmadaCatalogSync(false);
  }, [authReady, isAuthorizedTeamMember, canManageSuppliers, profile?.email, runShamsAlmadaCatalogSync]);

  const solarSystemsSyncedRef = useRef(false);
  const runReadySolarSystemsSync = useCallback(async () => {
    if (!profile?.email) return { addedCount: 0, removedLegacyCount: 0 };
    const res = await seedMissingSolarSystemsCatalog({
      actorEmail: profile.email,
      systems: READY_PRICED_SOLAR_SYSTEMS,
      removeLegacyIds: canDeleteRecords ? ['sys-1'] : [],
    });
    if (res.error) {
      setSolarSystems((prev) => {
        const next = mergeReadySolarSystems(prev);
        solarSystemsRef.current = next;
        return next;
      });
    }
    return res;
  }, [profile?.email, canDeleteRecords]);

  useEffect(() => {
    if (!authReady || !isAuthorizedTeamMember || !canEditRecords || !profile?.email) return;
    if (solarSystemsSyncedRef.current) return;
    solarSystemsSyncedRef.current = true;
    void runReadySolarSystemsSync();
  }, [authReady, isAuthorizedTeamMember, canEditRecords, profile?.email, runReadySolarSystemsSync]);

  // Subscribe & seed EnergySettings (fallback smoothly to localStorage if rules aren't deployed yet)
  const seededEnergyRef = useRef(false);
  useEffect(() => {
    if (!authReady || !isAuthorizedTeamMember) return;
    return subscribeEnergySettings(
      (nextSettings, meta) => {
        setEnergySettings(nextSettings);
        if (!meta.exists && meta.fromServer && canEditRecords && !seededEnergyRef.current) {
          seededEnergyRef.current = true;
          void seedEnergySettingsIfNeeded(profile?.email).catch(() => {});
        }
      },
      (err) => {
        console.warn('EnergySettings subscription fallback:', err.message);
      }
    );
  }, [authReady, isAuthorizedTeamMember, canEditRecords, profile?.email]);

  // Optimistic local state + automatic Firestore diff sync helper
  const commitSynced = useCallback(
    <T extends Record<string, any>>(
      colName: ErpCollectionName,
      ref: React.MutableRefObject<T[]>,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      updater: T[] | ((prev: T[]) => T[]),
      getId?: (item: T) => string
    ) => {
      if (!canEditRecords) {
        setErpSyncError('حسابك في وضع المشاهدة فقط (Viewer) — لا تملك صلاحية تعديل أو حفظ السجلات.');
        return;
      }
      const prev = ref.current;
      const next = typeof updater === 'function' ? updater(prev) : updater;
      ref.current = next;
      setter(next);
      void syncErpCollectionDiff(colName, prev, next, {
        actorEmail: profile?.email,
        canEdit: canEditRecords,
        canDelete: canDeleteRecords,
        getId,
      }).catch((err) => {
        setErpSyncError(
          err instanceof Error ? err.message : 'تعذر مزامنة التغييرات مع قاعدة البيانات السحابية.'
        );
      });
    },
    [canEditRecords, canDeleteRecords, profile?.email]
  );

  // Scoped collection setters that persist to Firestore cleanly
  const updateProjects = (u: Project[] | ((p: Project[]) => Project[])) =>
    commitSynced(ERP_COLLECTIONS.projects, projectsRef, setProjects, u);
  const updateProducts = (u: Product[] | ((p: Product[]) => Product[])) =>
    commitSynced(ERP_COLLECTIONS.products, productsRef, setProducts, u);
  const updateClients = (u: Client[] | ((p: Client[]) => Client[])) =>
    commitSynced(ERP_COLLECTIONS.clients, clientsRef, setClients, u);
  const updateSuppliers = (u: Supplier[] | ((p: Supplier[]) => Supplier[])) =>
    commitSynced(ERP_COLLECTIONS.suppliers, suppliersRef, setSuppliers, u);
  const updateInvoices = (u: Invoice[] | ((p: Invoice[]) => Invoice[])) =>
    commitSynced(ERP_COLLECTIONS.invoices, invoicesRef, setInvoices, u);
  const updateDailySales = (u: DailySale[] | ((p: DailySale[]) => DailySale[])) =>
    commitSynced(ERP_COLLECTIONS.dailySales, dailySalesRef, setDailySales, u);
  const updateExpenses = (u: ExpenseRecord[] | ((p: ExpenseRecord[]) => ExpenseRecord[])) =>
    commitSynced(ERP_COLLECTIONS.expenses, expensesRef, setExpenses, u);
  const updateChecks = (u: CheckRecord[] | ((p: CheckRecord[]) => CheckRecord[])) =>
    commitSynced(ERP_COLLECTIONS.checks, checksRef, setChecks, u);
  const updatePayrolls = (u: TechnicianPayroll[] | ((p: TechnicianPayroll[]) => TechnicianPayroll[])) =>
    commitSynced(ERP_COLLECTIONS.payrolls, payrollsRef, setPayrolls, u);
  const updateTickets = (u: MaintenanceTicket[] | ((p: MaintenanceTicket[]) => MaintenanceTicket[])) =>
    commitSynced(ERP_COLLECTIONS.tickets, ticketsRef, setTickets, u);
  const updateSolarSystems = (u: SolarSystemPackage[] | ((p: SolarSystemPackage[]) => SolarSystemPackage[])) =>
    commitSynced(ERP_COLLECTIONS.solarSystems, solarSystemsRef, setSolarSystems, u);
  const updateCurrencies = (u: Currency[] | ((p: Currency[]) => Currency[])) =>
    commitSynced(ERP_COLLECTIONS.currencies, currenciesRef, setCurrencies, u, (c) => c.code);
  const updatePartners = (u: Partner[] | ((p: Partner[]) => Partner[])) =>
    commitSynced(ERP_COLLECTIONS.partners, partnersRef, setPartners, u);
  const updatePartnerMovements = (u: PartnerMovement[] | ((p: PartnerMovement[]) => PartnerMovement[])) =>
    commitSynced(ERP_COLLECTIONS.partnerMovements, partnerMovementsRef, setPartnerMovements, u);
  const updateJournalEntries = (u: JournalEntry[] | ((p: JournalEntry[]) => JournalEntry[])) =>
    commitSynced(ERP_COLLECTIONS.journalEntries, journalEntriesRef, setJournalEntries, u);
  const updateContractCatalog = (
    u: ContractEquipmentItem[] | ((p: ContractEquipmentItem[]) => ContractEquipmentItem[])
  ) => commitSynced(ERP_COLLECTIONS.contractCatalog, contractCatalogRef, setContractCatalog, u);
  const updateSavedContracts = (u: SavedContract[] | ((p: SavedContract[]) => SavedContract[])) =>
    commitSynced(ERP_COLLECTIONS.savedContracts, savedContractsRef, setSavedContracts, u);
  const updateDailyGoals = (u: DailyGoal[] | ((p: DailyGoal[]) => DailyGoal[])) =>
    commitSynced(ERP_COLLECTIONS.dailyGoals, dailyGoalsRef, setDailyGoals, u);
  const updateContractAttachments = (
    u: ContractAttachment[] | ((p: ContractAttachment[]) => ContractAttachment[])
  ) => commitSynced(ERP_COLLECTIONS.contractAttachments, contractAttachmentsRef, setContractAttachments, u);
  const updateQuotations = (u: SavedQuotation[] | ((p: SavedQuotation[]) => SavedQuotation[])) =>
    commitSynced(ERP_COLLECTIONS.quotations, quotationsRef, setQuotations, u);
  const updateWizardTemplates = (
    u: ContractWizardTemplate[] | ((p: ContractWizardTemplate[]) => ContractWizardTemplate[])
  ) => commitSynced(ERP_COLLECTIONS.wizardTemplates, wizardTemplatesRef, setWizardTemplates, u);

  const suppliersDirectory = useMemo<ContractSupplierDirectoryItem[]>(() => {
    const rawBase =
      Array.isArray(settings.suppliersDirectory) && settings.suppliersDirectory.length > 0
        ? settings.suppliersDirectory
        : DEFAULT_CONTRACT_SUPPLIERS;
    const base = rawBase.filter(
      (d) => !isLegacyNonMatahtSupplier(d.id, d.name, d.companyName)
    );
    const byId = new Map(base.map((d) => [d.id, d]));
    DEFAULT_CONTRACT_SUPPLIERS.forEach((defDir) => {
      if (!byId.has(defDir.id)) {
        byId.set(defDir.id, defDir);
      }
    });
    suppliers
      .filter((sup) => !isLegacyNonMatahtSupplier(sup.id, sup.name, sup.companyName))
      .forEach((sup) => {
        byId.set(sup.id, {
          id: sup.id,
          name: sup.name,
          companyName: sup.companyName || sup.name,
          contactPerson: sup.contactPerson,
          phone: sup.phone,
          term: sup.paymentTerm || 'credit',
          days: sup.paymentDays ?? 30,
        });
      });
    return Array.from(byId.values());
  }, [settings.suppliersDirectory, suppliers]);

  const setSuppliersDirectory = (
    updater:
      | ContractSupplierDirectoryItem[]
      | ((prev: ContractSupplierDirectoryItem[]) => ContractSupplierDirectoryItem[])
  ) => {
    if (!canAccessSettings) return;
    const nextDir = typeof updater === 'function' ? updater(suppliersDirectory) : updater;
    updateSettings({ suppliersDirectory: nextDir });
  };

  const handleRestoreBackupSnapshot = async (
    snapshot: Record<string, any>,
    options?: { mode?: 'merge' | 'replace'; scope?: BackupRestoreScope }
  ): Promise<void> => {
    if (!canEditRecords) return;
    const mode = options?.mode ?? 'merge';
    const scope: BackupRestoreScope = options?.scope ?? 'all';
    const includeContracts = scope === 'all' || scope === 'contracts';
    const includeInventory = scope === 'all' || scope === 'inventory';
    const includeFinancials = scope === 'all' || scope === 'financials';
    const includeSettingsSite = scope === 'all' || scope === 'settings_site';
    const includeUsers = scope === 'all' || scope === 'users';

    const parseSnapField = <T,>(directKey: string, legacyKey: string): T | null => {
      if (Array.isArray(snapshot[directKey])) return snapshot[directKey] as T;
      const legacyContainer =
        snapshot.localStorageSnapshot && typeof snapshot.localStorageSnapshot === 'object'
          ? snapshot.localStorageSnapshot
          : snapshot;
      if (legacyContainer && Array.isArray(legacyContainer[legacyKey])) {
        return legacyContainer[legacyKey] as T;
      }
      return null;
    };

    const mergeCollections = <T extends Record<string, any>>(
      currentList: T[],
      incomingList: T[] | null,
      keySelector: (item: T) => string = (item) => String(item.id || '')
    ): T[] | null => {
      if (!incomingList) return null;
      if (mode === 'replace') return incomingList;

      const byKey = new Map<string, T>();
      currentList.forEach((item) => {
        const key = keySelector(item);
        if (key) byKey.set(key, item);
      });

      const extraWithoutKey: T[] = [];
      incomingList.forEach((item) => {
        const key = keySelector(item);
        if (!key) {
          extraWithoutKey.push(item);
          return;
        }
        const existing = byKey.get(key);
        if (!existing) {
          byKey.set(key, item);
        } else {
          const existingTs = String(existing.updatedAt || existing.uploadedAt || '');
          const incomingTs = String(item.updatedAt || item.uploadedAt || '');
          if (incomingTs && (!existingTs || incomingTs > existingTs)) {
            byKey.set(key, item);
          }
        }
      });

      return [...Array.from(byKey.values()), ...extraWithoutKey];
    };

    if (includeFinancials) {
      const mProjects = mergeCollections(projects, parseSnapField<Project[]>('projects', 'rawafid_projects'));
      const mClients = mergeCollections(clients, parseSnapField<Client[]>('clients', 'rawafid_clients'));
      const mJournals = mergeCollections(journalEntries, parseSnapField<JournalEntry[]>('ledgerEntries', 'rawafid_journal'));
      const mInvoices = mergeCollections(invoices, parseSnapField<Invoice[]>('invoices', 'rawafid_invoices'));
      const mDailySales = mergeCollections(dailySales, parseSnapField<DailySale[]>('dailySales', 'rawafid_daily_sales'));
      const mExpenses = mergeCollections(expenses, parseSnapField<ExpenseRecord[]>('expenses', 'rawafid_expenses'));
      const mChecks = mergeCollections(checks, parseSnapField<CheckRecord[]>('checks', 'rawafid_checks'));
      const mPayrolls = mergeCollections(payrolls, parseSnapField<TechnicianPayroll[]>('payrolls', 'rawafid_payrolls'));
      const mTickets = mergeCollections(tickets, parseSnapField<MaintenanceTicket[]>('tickets', 'rawafid_tickets'));
      const mCurrencies = mergeCollections(
        currencies,
        parseSnapField<Currency[]>('currencies', 'rawafid_currencies'),
        (c) => String(c.code || (c as any).id || '')
      );
      const mPartners = mergeCollections(partners, parseSnapField<Partner[]>('partners', 'rawafid_partners'));
      const mMovements = mergeCollections(partnerMovements, parseSnapField<PartnerMovement[]>('partnerMovements', 'rawafid_partner_movements_v1'));
      const mGoals = mergeCollections(dailyGoals, parseSnapField<DailyGoal[]>('dailyGoals', 'rawafid_daily_goals_v1'));

      if (mProjects) updateProjects(mProjects);
      if (mClients) updateClients(mClients);
      if (mJournals) updateJournalEntries(mJournals);
      if (mInvoices) updateInvoices(mInvoices);
      if (mDailySales) updateDailySales(mDailySales);
      if (mExpenses) updateExpenses(mExpenses);
      if (mChecks) updateChecks(mChecks);
      if (mPayrolls) updatePayrolls(mPayrolls);
      if (mTickets) updateTickets(mTickets);
      if (mCurrencies) updateCurrencies(mCurrencies);
      if (mPartners) updatePartners(mPartners);
      if (mMovements) updatePartnerMovements(mMovements);
      if (mGoals) updateDailyGoals(mGoals);
    }

    if (includeInventory) {
      const mSuppliers = mergeCollections(suppliers, parseSnapField<Supplier[]>('suppliers', 'rawafid_suppliers'));
      const mProducts = mergeCollections(products, parseSnapField<Product[]>('products', 'rawafid_products'));
      const mSolar = mergeCollections(solarSystems, parseSnapField<SolarSystemPackage[]>('solarSystems', 'rawafid_solar_systems'));

      if (mSuppliers) updateSuppliers(mSuppliers);
      if (mProducts) updateProducts(mProducts);
      if (mSolar) updateSolarSystems(mSolar);
    }

    if (includeContracts) {
      const mContracts = mergeCollections(savedContracts, parseSnapField<SavedContract[]>('savedContracts', 'rawafid_saved_contracts_v1'));
      const mCatalog = mergeCollections(contractCatalog, parseSnapField<ContractEquipmentItem[]>('contractCatalog', 'rawafid_catalog_v3'));
      const mAttachments = mergeCollections(contractAttachments, parseSnapField<ContractAttachment[]>('contractAttachments', 'rawafid_contract_attachments_v1'));
      const mQuotations = mergeCollections(quotations, parseSnapField<SavedQuotation[]>('quotations', 'rawafid_quotations_v1'));
      const mTemplates = mergeCollections(wizardTemplates, parseSnapField<ContractWizardTemplate[]>('wizardTemplates', 'rawafid_wizard_templates_v1'));

      if (mContracts) updateSavedContracts(mContracts);
      if (mCatalog) updateContractCatalog(mCatalog);
      if (mAttachments) updateContractAttachments(mAttachments);
      if (mQuotations) updateQuotations(mQuotations);
      if (mTemplates) updateWizardTemplates(mTemplates);
    }

    if (includeSettingsSite && canAccessSettings) {
      const nextDir = parseSnapField<ContractSupplierDirectoryItem[]>('suppliersDirectory', 'rawafid_suppliers_v1');
      const incomingSettingsPatch: Partial<typeof settings> = {
        ...(snapshot.settings && typeof snapshot.settings === 'object' ? snapshot.settings : {}),
        ...(nextDir ? { suppliersDirectory: nextDir } : {}),
      };
      const settingsPatch: Partial<typeof settings> =
        mode === 'replace'
          ? incomingSettingsPatch
          : {
              ...incomingSettingsPatch,
              companyNameAr: settings.companyNameAr || incomingSettingsPatch.companyNameAr,
              logoDataUrl: settings.logoDataUrl || incomingSettingsPatch.logoDataUrl,
              suppliersDirectory:
                settings.suppliersDirectory && settings.suppliersDirectory.length > 0
                  ? settings.suppliersDirectory
                  : incomingSettingsPatch.suppliersDirectory,
            };
      if (Object.keys(settingsPatch).length > 0) {
        updateSettings(settingsPatch);
      }
    }

    if (includeUsers && canManageUsers && Array.isArray(snapshot.userDirectory) && profile?.email) {
      const existingByEmail = new Map(managedUsers.map((u) => [normalizeEmail(u.email), u]));
      const incomingUsers = snapshot.userDirectory as ManagedUserRecord[];
      const incomingEmailSet = new Set(incomingUsers.map((u) => normalizeEmail(u.email)).filter(Boolean));

      for (const u of incomingUsers) {
        const email = normalizeEmail(u.email);
        if (!email || !u.fullName) continue;
        const role: ManagedUserRole = (['super_admin', 'admin', 'editor', 'viewer'] as const).includes(u.role)
          ? u.role
          : 'viewer';
        if (!isSuperAdmin && (role === 'super_admin' || role === 'admin')) continue;

        const existing = existingByEmail.get(email);
        try {
          if (!existing) {
            await createManagedUser({
              email,
              fullName: u.fullName,
              role,
              actorEmail: profile.email,
            });
          } else if (
            !isPrimarySuperAdminEmail(email) ||
            isSuperAdmin
          ) {
            await updateManagedUser({
              email,
              fullName: u.fullName,
              role: isPrimarySuperAdminEmail(email) ? 'super_admin' : role,
              status: isPrimarySuperAdminEmail(email) ? 'active' : u.status === 'disabled' ? 'disabled' : 'active',
            });
          }
        } catch (err) {
          console.warn(`User directory restore skipped for ${email}:`, err);
        }
      }

      if (mode === 'replace') {
        for (const existing of managedUsers) {
          const email = normalizeEmail(existing.email);
          if (incomingEmailSet.has(email)) continue;
          if (isPrimarySuperAdminEmail(email) || email === normalizeEmail(profile.email)) continue;
          if (!isSuperAdmin && (existing.role === 'super_admin' || existing.role === 'admin')) continue;
          try {
            await deleteManagedUser(email);
          } catch (err) {
            console.warn(`User directory replace cleanup skipped for ${email}:`, err);
          }
        }
      }
    }
  };

  const handleSaveContract = (saved: SavedContract) => {
    const prevContract = savedContractsRef.current.find((c) => c.id === saved.id);

    const getActiveReservedByProduct = (sc: SavedContract | undefined): Map<string, number> => {
      const map = new Map<string, number>();
      if (!sc?.state) return map;
      if ((sc.state.contractStatus || 'active') !== 'active') return map;
      if (sc.state.executionStage === 'completed') return map;
      const explicit = sc.state.inventoryReservations;
      const records =
        Array.isArray(explicit) && explicit.length > 0
          ? explicit.filter((r) => r.status === 'reserved')
          : buildContractReservationsForState(
              sc.id,
              sc.state,
              productsRef.current,
              contractCatalogRef.current,
              'reserved'
            );
      for (const rec of records) {
        if (!rec.productId || rec.quantity <= 0) continue;
        map.set(rec.productId, (map.get(rec.productId) || 0) + rec.quantity);
      }
      return map;
    };

    const prevMap = getActiveReservedByProduct(prevContract);
    const nextMap = getActiveReservedByProduct(saved);
    const touchedIds = new Set([...prevMap.keys(), ...nextMap.keys()]);
    const resAuditLogs: AuditLogRecord[] = [];
    const contractNum = saved.state.contractNumber || saved.id;

    touchedIds.forEach((productId) => {
      const oldQty = prevMap.get(productId) || 0;
      const newQty = nextMap.get(productId) || 0;
      if (oldQty === newQty) return;
      const prod = productsRef.current.find((p) => p.id === productId);
      if (!prod) return;
      resAuditLogs.push(
        buildInventoryAuditLog({
          product: prod,
          operationType: newQty > oldQty ? 'stock_reserved' : 'reservation_released',
          oldQty,
          newQty,
          reason:
            newQty > oldQty
              ? `حجز كمية لصالح العقد رقم ${contractNum} (${saved.state.clientName || 'عميل'})`
              : `تحرير حجز كمية من العقد رقم ${contractNum} (${saved.state.clientName || 'عميل'})`,
          actor: auditActor,
        })
      );
    });

    updateSavedContracts((prev) => {
      const next = [saved, ...prev.filter((x) => x.id !== saved.id)];
      return next.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    });

    appendAuditLogs(resAuditLogs);
  };

  const handleDeleteSavedContract = (id: string) => {
    updateSavedContracts((prev) => prev.filter((x) => x.id !== id));
  };

  const handleAddContractAttachment = (att: ContractAttachment) => {
    updateContractAttachments((prev) => [att, ...prev.filter((x) => x.id !== att.id)]);
  };

  const handleDeleteContractAttachment = (id: string) => {
    updateContractAttachments((prev) => prev.filter((x) => x.id !== id));
  };

  const handleSaveQuotation = (q: SavedQuotation) => {
    updateQuotations((prev) => {
      const idx = prev.findIndex((x) => x.id === q.id);
      const next = idx >= 0 ? prev.map((x) => (x.id === q.id ? q : x)) : [q, ...prev];
      return [...next].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    });
  };

  const handleDeleteQuotation = (id: string) => {
    updateQuotations((prev) => prev.filter((x) => x.id !== id));
  };

  const handleSaveWizardTemplate = (tpl: ContractWizardTemplate) => {
    updateWizardTemplates((prev) => [tpl, ...prev.filter((x) => x.id !== tpl.id)]);
  };

  const handleDeleteWizardTemplate = (id: string) => {
    updateWizardTemplates((prev) => prev.filter((x) => x.id !== id));
  };

  const handleSaveEnergySettings = async (next: EnergySettings) => {
    setEnergySettings(next);
    let saved = next;
    try {
      saved = await saveEnergySettings(next, profile?.email);
      setEnergySettings(saved);
    } catch (err: any) {
      console.warn('EnergySettings cloud save notice:', err?.message || err);
    }
    if (canEditRecords) {
      const snapshot = buildPublicShowcaseSnapshot({
        workspaceId: WORKSPACE_ID,
        settings,
        products: productsRef.current,
        solarSystems: solarSystemsRef.current,
        projects: projectsRef.current,
        energySettings: saved,
      });
      void publishPublicShowcase(snapshot, settings.publicSiteConfig?.inquiryEmails);
    }
  };

  const handleCreateQuotationDraftFromSmartCenter = (draft: QuotationContractDraft) => {
    const todayIso = new Date().toISOString().split('T')[0];
    const nowIso = new Date().toISOString();
    const newQuote: SavedQuotation = {
      id: `qt-smart-${Date.now()}`,
      quotationNumber: generateUniqueQuotationNumber(quotationsRef.current),
      date: todayIso,
      validityDays: 14,
      clientId: draft.clientId,
      clientName: draft.clientName,
      clientPhone: draft.clientPhone || '',
      clientAddress: draft.clientAddress || 'الخليل - فلسطين',
      projectName: draft.projectName,
      taxMode: 'inclusive',
      discount: 0,
      notes: [draft.stringConfig, draft.accessoriesSummary, draft.notes].filter(Boolean).join('\n'),
      items: draft.items,
      updatedAt: nowIso,
    };
    if (canEditRecords) {
      handleSaveQuotation(newQuote);
    }
    setPendingQuotationDraft(draft);
    navigateToTab('contracts');
  };

  // Silent Zero-PII Public Website Projection Sync (only Editor/Admin/Super Admin can publish)
  useEffect(() => {
    if (!isAuthorizedTeamMember || !canEditRecords) return;
    if (products.length === 0 && solarSystems.length === 0 && projects.length === 0) return;

    const timer = window.setTimeout(() => {
      const snapshot = buildPublicShowcaseSnapshot({
        workspaceId: WORKSPACE_ID,
        settings,
        products,
        solarSystems,
        projects,
        energySettings,
      });
      void publishPublicShowcase(snapshot, settings.publicSiteConfig?.inquiryEmails);
    }, 900);

    return () => window.clearTimeout(timer);
  }, [isAuthorizedTeamMember, canEditRecords, settings, products, solarSystems, projects, energySettings]);

  // Helper: Deduct project BOM materials from warehouse stock & post COGS journal entry
  const applyProjectStockDeduction = (
    currentProducts: Product[],
    materials: ProjectMaterial[],
    projectName: string,
    date: string
  ): {
    nextProducts: Product[];
    changedProducts: Product[];
    cogsJournal: JournalEntry | null;
  } => {
    if (!materials || materials.length === 0) {
      return { nextProducts: currentProducts, changedProducts: [], cogsJournal: null };
    }
    const qtyByProductId = new Map<string, number>();
    let totalCost = 0;

    for (const mat of materials) {
      const prod = currentProducts.find((p) => p.id === mat.productId);
      const unitCost = prod?.costPrice ?? mat.unitCost ?? 0;
      totalCost += unitCost * mat.quantity;
      if (prod) {
        qtyByProductId.set(prod.id, (qtyByProductId.get(prod.id) || 0) + mat.quantity);
      }
    }

    const changedProducts: Product[] = [];
    const nextProducts = currentProducts.map((p) => {
      const deductQty = qtyByProductId.get(p.id);
      if (!deductQty) return p;
      const updated = { ...p, stockQty: Math.max(0, p.stockQty - deductQty) };
      changedProducts.push(updated);
      return updated;
    });

    const roundedCost = Number(totalCost.toFixed(2));
    const cogsJournal: JournalEntry | null =
      roundedCost > 0
        ? {
            id: `je-cogs-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            date,
            description: `صرف مواد من المستودع وتكلفة مشروع: ${projectName}`,
            debitAccount: 'تكلفة المشاريع والبضاعة المباعة (5200)',
            creditAccount: 'مخزون المستودع (1310)',
            amount: roundedCost,
          }
        : null;

    return { nextProducts, changedProducts, cogsJournal };
  };

  // Handlers
  const handleAddProject = (newProj: Project) => {
    let finalProj = newProj;
    if ((newProj.status === 'active' || newProj.status === 'installed') && !newProj.stockDeducted && newProj.materials.length > 0) {
      const { nextProducts, changedProducts, cogsJournal } = applyProjectStockDeduction(
        products,
        newProj.materials,
        newProj.projectName,
        newProj.startDate
      );
      if (changedProducts.length > 0) {
        const deductionLogs = changedProducts
          .map((updatedProd) => {
            const oldProd = products.find((p) => p.id === updatedProd.id);
            if (!oldProd || oldProd.stockQty === updatedProd.stockQty) return null;
            return buildInventoryAuditLog({
              product: updatedProd,
              operationType: 'stock_deducted',
              oldQty: oldProd.stockQty,
              newQty: updatedProd.stockQty,
              reason: `صرف مواد من المستودع لتنفيذ مشروع: ${newProj.projectName}`,
              actor: auditActor,
            });
          })
          .filter((x): x is AuditLogRecord => x !== null);
        updateProducts(nextProducts);
        appendAuditLogs(deductionLogs);
      }
      if (cogsJournal) {
        updateJournalEntries((prev) => [cogsJournal, ...prev]);
      }
      finalProj = {
        ...newProj,
        stockDeducted: true,
        ...(cogsJournal ? { cogsJournalId: cogsJournal.id } : {}),
      };
      if (finalProj.contractId) {
        updateSavedContracts((prev) =>
          updateContractReservationStatus(prev, finalProj.contractId!, 'consumed', {
            executionStage: finalProj.status === 'installed' ? 'completed' : 'installing',
          })
        );
      }
    }

    updateProjects((prev) => [finalProj, ...prev]);
  };

  const handleUpdateProjectStatus = (projId: string, status: ProjectStatus) => {
    const proj = projects.find((p) => p.id === projId);
    if (!proj) return;

    let updatedProj: Project = { ...proj, status };
    if ((status === 'active' || status === 'installed') && !proj.stockDeducted && proj.materials.length > 0) {
      const todayIso = new Date().toISOString().split('T')[0];
      const { nextProducts, changedProducts, cogsJournal } = applyProjectStockDeduction(
        products,
        proj.materials,
        proj.projectName,
        todayIso
      );
      if (changedProducts.length > 0) {
        const deductionLogs = changedProducts
          .map((updatedProd) => {
            const oldProd = products.find((p) => p.id === updatedProd.id);
            if (!oldProd || oldProd.stockQty === updatedProd.stockQty) return null;
            return buildInventoryAuditLog({
              product: updatedProd,
              operationType: 'stock_deducted',
              oldQty: oldProd.stockQty,
              newQty: updatedProd.stockQty,
              reason: `صرف مواد من المستودع عند بدء/اكتمال تنفيذ المشروع: ${proj.projectName}`,
              actor: auditActor,
            });
          })
          .filter((x): x is AuditLogRecord => x !== null);
        updateProducts(nextProducts);
        appendAuditLogs(deductionLogs);
      }
      if (cogsJournal) {
        updateJournalEntries((prev) => [cogsJournal, ...prev]);
      }
      updatedProj = {
        ...updatedProj,
        stockDeducted: true,
        ...(cogsJournal ? { cogsJournalId: cogsJournal.id } : {}),
      };
      if (updatedProj.contractId) {
        updateSavedContracts((prev) =>
          updateContractReservationStatus(prev, updatedProj.contractId!, 'consumed', {
            executionStage: status === 'installed' ? 'completed' : 'installing',
          })
        );
      }
    } else if (updatedProj.contractId && status === 'installed') {
      updateSavedContracts((prev) =>
        updateContractReservationStatus(prev, updatedProj.contractId!, 'consumed', {
          executionStage: 'completed',
        })
      );
    }

    updateProjects((prev) => prev.map((p) => (p.id === projId ? updatedProj : p)));
  };

  const handleUpdateProject = (updatedProj: Project) => {
    updateProjects((prev) => prev.map((p) => (p.id === updatedProj.id ? updatedProj : p)));
  };

  const handleDeleteProject = (projId: string) => {
    updateProjects((prev) => prev.filter((p) => p.id !== projId));
  };

  const handleDeleteProjectsBatch = (projIds: string[]) => {
    const idSet = new Set(projIds);
    updateProjects((prev) => prev.filter((p) => !idSet.has(p.id)));
  };

  const handleToggleMilestoneStatus = (projId: string, milestoneId: string) => {
    const proj = projects.find((p) => p.id === projId);
    const ms = proj?.milestones.find((m) => m.id === milestoneId);
    if (!proj || !ms) return;

    const nextStatus: 'paid' | 'pending' = ms.status === 'paid' ? 'pending' : 'paid';
    const updatedProj: Project = {
      ...proj,
      milestones: proj.milestones.map((m) => (m.id === milestoneId ? { ...m, status: nextStatus } : m)),
    };
    updateProjects((prev) => prev.map((p) => (p.id === projId ? updatedProj : p)));

    const matchedClient = findMatchingClient(clients, proj.clientId, proj.clientName);
    if (matchedClient) {
      const delta = nextStatus === 'paid' ? -ms.amount : ms.amount;
      const updatedClient = {
        ...matchedClient,
        balance: Number((matchedClient.balance + delta).toFixed(2)),
      };
      updateClients((prev) => prev.map((c) => (c.id === updatedClient.id ? updatedClient : c)));
    }

    const accountLabel =
      ms.paymentMethod === 'bank_transfer'
        ? 'الحساب البنكي (1120)'
        : ms.paymentMethod === 'check'
          ? 'أوراق القبض - شيكات واردة (1130)'
          : 'الصندوق الرئيسي (1110)';
    const todayIso = new Date().toISOString().split('T')[0];

    const je: JournalEntry = {
      id: `je-ms-${Date.now()}`,
      date: todayIso,
      description:
        nextStatus === 'paid'
          ? `تحصيل دفعة مشروع "${proj.projectName}" (${ms.title}) من ${proj.clientName}`
          : `عكس تحصيل دفعة مشروع "${proj.projectName}" (${ms.title}) للعميل ${proj.clientName}`,
      debitAccount: nextStatus === 'paid' ? accountLabel : 'حساب العملاء - ذمم مدينة (1210)',
      creditAccount: nextStatus === 'paid' ? 'حساب العملاء - ذمم مدينة (1210)' : accountLabel,
      amount: ms.amount,
    };
    updateJournalEntries((prev) => [je, ...prev]);
  };

  const handleAddProduct = (
    newProd: Product,
    meta?: { reason?: string; source?: 'manual' | 'excel_import' }
  ) => {
    const withImage: Product = {
      ...newProd,
      imageUrl: newProd.imageUrl || getCategoryFallbackImage(newProd.category, newProd.brand || newProd.name),
    };
    updateProducts((prev) => [withImage, ...prev]);
    appendAuditLogs([
      buildProductLifecycleAuditLog({
        product: withImage,
        operationType: meta?.source === 'excel_import' ? 'excel_import' : 'create',
        reason:
          meta?.reason ||
          (meta?.source === 'excel_import' ? 'استيراد منتج عبر ملف Excel' : 'إضافة منتج جديد للمستودع'),
        actor: auditActor,
      }),
    ]);
  };

  const handleUpdateProduct = (
    updatedProd: Product,
    meta?: { reason?: string; source?: 'manual' | 'excel_import' }
  ) => {
    const prev = productsRef.current.find((p) => p.id === updatedProd.id);
    updateProducts((list) => list.map((p) => (p.id === updatedProd.id ? updatedProd : p)));
    if (!prev) return;

    const logs: AuditLogRecord[] = [];
    const oldPurchase = prev.supplierPrice ?? prev.costPrice ?? 0;
    const newPurchase = updatedProd.supplierPrice ?? updatedProd.costPrice ?? 0;
    const oldSale = prev.sellingPrice ?? 0;
    const newSale = updatedProd.sellingPrice ?? 0;
    const oldProfit =
      prev.profitPercentage ??
      (oldPurchase > 0
        ? calculateProfitPercentageFromPrices(oldPurchase, oldSale)
        : getDefaultProfitPercentageForCategory(prev.category));
    const newProfit =
      updatedProd.profitPercentage ??
      (newPurchase > 0
        ? calculateProfitPercentageFromPrices(newPurchase, newSale)
        : getDefaultProfitPercentageForCategory(updatedProd.category));

    if (
      Math.abs(oldPurchase - newPurchase) > 0.009 ||
      Math.abs(oldSale - newSale) > 0.009 ||
      Math.abs(oldProfit - newProfit) > 0.009
    ) {
      logs.push(
        buildPriceAuditLog({
          product: updatedProd,
          oldPurchasePrice: oldPurchase,
          newPurchasePrice: newPurchase,
          oldSalePrice: oldSale,
          newSalePrice: newSale,
          oldProfitPercentage: oldProfit,
          newProfitPercentage: newProfit,
          reason: meta?.reason || 'تعديل سعر الشراء أو البيع أو نسبة الربح',
          actor: auditActor,
        })
      );
    }

    if (prev.stockQty !== updatedProd.stockQty) {
      logs.push(
        buildInventoryAuditLog({
          product: updatedProd,
          operationType:
            updatedProd.stockQty === 0 && prev.stockQty > 0
              ? 'stock_reset'
              : updatedProd.stockQty > prev.stockQty
                ? 'stock_added'
                : 'stock_deducted',
          oldQty: prev.stockQty,
          newQty: updatedProd.stockQty,
          reason: meta?.reason || 'تحديث كمية المخزون',
          actor: auditActor,
        })
      );
    }

    const metadataChanged =
      prev.name !== updatedProd.name ||
      prev.model !== updatedProd.model ||
      prev.brand !== updatedProd.brand ||
      prev.sku !== updatedProd.sku ||
      prev.warranty !== updatedProd.warranty ||
      (prev.active !== false) !== (updatedProd.active !== false) ||
      prev.supplierName !== updatedProd.supplierName ||
      prev.category !== updatedProd.category;

    if (logs.length === 0 || metadataChanged || meta?.source === 'excel_import') {
      logs.push(
        buildProductLifecycleAuditLog({
          product: updatedProd,
          operationType: meta?.source === 'excel_import' ? 'excel_import' : 'update',
          reason:
            meta?.reason ||
            (meta?.source === 'excel_import'
              ? 'تحديث منتج عبر استيراد Excel'
              : 'تعديل بيانات ومواصفات المنتج'),
          actor: auditActor,
        })
      );
    }

    appendAuditLogs(logs);
  };

  const handleDeleteProduct = (productId: string, reason?: string) => {
    const target = productsRef.current.find((p) => p.id === productId);
    updateProducts((prev) => prev.filter((p) => p.id !== productId));
    if (target) {
      appendAuditLogs([
        buildProductLifecycleAuditLog({
          product: target,
          operationType: 'delete',
          reason: reason?.trim() || 'حذف منتج من المستودع',
          actor: auditActor,
        }),
      ]);
    }
  };

  const handleUpdateStock = (productId: string, newQty: number, reason?: string) => {
    const target = productsRef.current.find((p) => p.id === productId);
    if (!target) return;
    const updated = { ...target, stockQty: newQty };
    updateProducts((prev) => prev.map((p) => (p.id === productId ? updated : p)));
    if (target.stockQty !== newQty) {
      appendAuditLogs([
        buildInventoryAuditLog({
          product: updated,
          operationType:
            newQty === 0 && target.stockQty > 0
              ? 'stock_reset'
              : newQty > target.stockQty
                ? 'stock_added'
                : 'stock_deducted',
          oldQty: target.stockQty,
          newQty,
          reason:
            reason?.trim() ||
            (newQty === 0 ? 'تصفير كمية المخزون من بطاقة الصنف' : 'تحديث كمية المخزون يدوياً'),
          actor: auditActor,
        }),
      ]);
    }
  };

  const handleUpdateSerials = (productId: string, serialNumbers: string[]) => {
    const target = products.find((p) => p.id === productId);
    if (!target) return;
    const updated = { ...target, serialNumbers };
    updateProducts((prev) => prev.map((p) => (p.id === productId ? updated : p)));
  };

  const handleReseedMissingProducts = (): number => {
    const defaultSuppliersToEnsure = [MATAHT_ALSHAMS_SUPPLIER, SHAMS_ALMADA_SUPPLIER];
    defaultSuppliersToEnsure.forEach((defSup) => {
      const exists = suppliersRef.current.some(
        (s) =>
          s.id === defSup.id ||
          s.name.trim() === defSup.name.trim() ||
          (s.companyName || '').trim() === defSup.name.trim()
      );
      if (!exists && canManageSuppliers) {
        handleAddSupplier(defSup);
        const dirEntry = DEFAULT_CONTRACT_SUPPLIERS.find((d) => d.id === defSup.id);
        if (dirEntry && canAccessSettings) {
          setSuppliersDirectory((prev) => [dirEntry, ...prev.filter((d) => d.id !== dirEntry.id)]);
        }
      }
    });
    const existingIds = new Set(products.map((p) => p.id));
    const missing = initialProducts.filter((p) => !existingIds.has(p.id));
    const migrated = migrateInitialProducts(products);
    updateProducts(migrated);
    if (canManageSuppliers) {
      void runAllSupplierCatalogsSync(true);
    }
    if (canEditRecords) {
      void runReadySolarSystemsSync();
    }
    return missing.length;
  };

  const handleAddSolarSystem = (sys: SolarSystemPackage) => {
    updateSolarSystems((prev) => [...prev, sys]);
  };

  const handleUpdateSolarSystem = (sys: SolarSystemPackage) => {
    updateSolarSystems((prev) => prev.map((s) => (s.id === sys.id ? sys : s)));
  };

  const handleDeleteSolarSystem = (sysId: string) => {
    updateSolarSystems((prev) => prev.filter((s) => s.id !== sysId));
  };

  const handleAddCurrency = (cur: Currency) => {
    updateCurrencies((prev) => [...prev, cur]);
  };

  const handleUpdateCurrency = (cur: Currency) => {
    updateCurrencies((prev) => prev.map((c) => (c.code === cur.code ? cur : c)));
  };

  const handleSyncCurrencyRates = (ilsPerUsd: number, ilsPerJod: number) => {
    const jodPerUsd = ilsPerJod > 0 ? Number((ilsPerUsd / ilsPerJod).toFixed(4)) : 0.71;
    const next = currencies.map((c) => {
      if (c.code === 'ILS') return { ...c, rateToUSD: ilsPerUsd };
      if (c.code === 'JOD') return { ...c, rateToUSD: jodPerUsd };
      return c;
    });
    updateCurrencies(next);
  };

  const handleAddPartner = (partner: Partner) => {
    updatePartners((prev) => [...prev, partner]);
  };

  const handleUpdatePartner = (partner: Partner) => {
    const prevMatch = partners.find((p) => p.id === partner.id);
    const partnerIndex = partners.findIndex((p) => p.id === partner.id);
    updatePartners((prev) => prev.map((p) => (p.id === partner.id ? partner : p)));

    if (canAccessSettings && prevMatch && settings.managers.length > 0) {
      const mIdx = settings.managers.findIndex(
        (m, idx) =>
          m.name === prevMatch.name ||
          (prevMatch.phone && m.phone === prevMatch.phone) ||
          idx === partnerIndex
      );
      if (mIdx >= 0) {
        const nextManagers = settings.managers.map((m, idx) =>
          idx === mIdx ? { name: partner.name, phone: partner.phone } : m
        );
        updateSettings({ managers: nextManagers });
      }
    }
  };

  const handleSyncPartnerFromManager = (
    oldManager: { name: string; phone: string },
    updatedManager: { name: string; phone: string },
    index: number
  ) => {
    const pIdx = partners.findIndex(
      (p, idx) =>
        p.name === oldManager.name ||
        (oldManager.phone && p.phone === oldManager.phone) ||
        idx === index
    );
    if (pIdx < 0) return;
    const target = partners[pIdx];
    const updatedPartner: Partner = {
      ...target,
      name: updatedManager.name,
      phone: updatedManager.phone,
    };
    updatePartners((prev) => prev.map((p, idx) => (idx === pIdx ? updatedPartner : p)));
  };

  const handleDeletePartner = (partnerId: string) => {
    updatePartners((prev) => prev.filter((p) => p.id !== partnerId));
  };

  const handleAddPartnerMovement = (mov: PartnerMovement) => {
    updatePartnerMovements((prev) => [mov, ...prev]);

    const accountLabel =
      mov.fundAccount === 'cashbox'
        ? 'الصندوق الرئيسي (1110)'
        : mov.fundAccount === 'bank'
          ? 'الحساب البنكي (1120)'
          : `جاري الشريك (${mov.partnerName})`;

    let debitAccount = `جاري الشريك / مسحوبات (${mov.partnerName})`;
    let creditAccount = accountLabel;

    if (mov.type === 'capital_deposit') {
      debitAccount = accountLabel;
      creditAccount = `رأس مال الشركاء (${mov.partnerName})`;
    } else if (mov.type === 'expense_paid_by_partner') {
      debitAccount = 'مصاريف تشغيلية (5100)';
      creditAccount = `جاري الشريك - دائن (${mov.partnerName})`;
    } else if (mov.type === 'reimbursement') {
      debitAccount = `جاري الشريك - تسوية (${mov.partnerName})`;
      creditAccount = mov.fundAccount === 'bank' ? 'الحساب البنكي (1120)' : 'الصندوق الرئيسي (1110)';
    }

    const je: JournalEntry = {
      id: `je-pm-${Date.now()}`,
      date: mov.date,
      description: `حركة شريك (${mov.partnerName}): ${mov.description}`,
      debitAccount,
      creditAccount,
      amount: mov.amount,
    };
    updateJournalEntries((prev) => [je, ...prev]);
  };

  const handleDeletePartnerMovement = (movId: string) => {
    updatePartnerMovements((prev) => prev.filter((m) => m.id !== movId));
  };

  const handleAddCheck = (chk: CheckRecord) => {
    const matchedClient =
      chk.type === 'incoming' ? findMatchingClient(clients, chk.clientId, chk.drawerName) : undefined;
    const matchedSupplier =
      chk.type === 'outgoing' ? findMatchingSupplier(suppliers, chk.supplierId, chk.drawerName) : undefined;

    const enrichedChk: CheckRecord = {
      ...chk,
      ...(matchedClient ? { clientId: matchedClient.id } : {}),
      ...(matchedSupplier ? { supplierId: matchedSupplier.id } : {}),
    };

    updateChecks((prev) => [enrichedChk, ...prev]);
  };

  const handleUpdateCheckStatus = (id: string, status: CheckRecord['status']) => {
    const chk = checks.find((c) => c.id === id);
    if (!chk || chk.status === status) return;

    const matchedClient =
      chk.type === 'incoming' ? findMatchingClient(clients, chk.clientId, chk.drawerName) : undefined;
    const matchedSupplier =
      chk.type === 'outgoing' ? findMatchingSupplier(suppliers, chk.supplierId, chk.drawerName) : undefined;
    const todayIso = new Date().toISOString().split('T')[0];

    let updatedChk: CheckRecord = { ...chk, status };

    if (status === 'cleared' && !chk.settledJournalId) {
      const jeId = `je-chk-${Date.now()}`;
      const je: JournalEntry =
        chk.type === 'incoming'
          ? {
              id: jeId,
              date: todayIso,
              description: `تحصيل شيك وارد رقم ${chk.checkNumber} (${chk.drawerName} - ${chk.bankName})`,
              debitAccount: 'الحساب البنكي - بنك فلسطين (1120)',
              creditAccount: 'أوراق القبض - شيكات واردة (1130)',
              amount: chk.amount,
            }
          : {
              id: jeId,
              date: todayIso,
              description: `صرف شيك صادر رقم ${chk.checkNumber} (${chk.drawerName} - ${chk.bankName})`,
              debitAccount: 'أوراق الدفع - الموردين (2110)',
              creditAccount: 'الحساب البنكي - بنك فلسطين (1120)',
              amount: chk.amount,
            };

      updateJournalEntries((prev) => [je, ...prev]);

      if (chk.type === 'incoming' && matchedClient) {
        const updatedClient: Client = {
          ...matchedClient,
          balance: Number((matchedClient.balance - chk.amount).toFixed(2)),
        };
        updateClients((prev) => prev.map((c) => (c.id === updatedClient.id ? updatedClient : c)));
      }

      if (chk.type === 'outgoing' && matchedSupplier) {
        const tx: SupplierTransaction = {
          id: `stx-chk-${Date.now()}`,
          supplierId: matchedSupplier.id,
          date: todayIso,
          type: 'payment',
          description: `صرف شيك بنكي رقم ${chk.checkNumber}`,
          amount: chk.amount,
          referenceNumber: chk.checkNumber,
        };
        const updatedSupplier: Supplier = {
          ...matchedSupplier,
          balance: Number((matchedSupplier.balance - chk.amount).toFixed(2)),
          transactions: [...(matchedSupplier.transactions || []), tx],
        };
        updateSuppliers((prev) => prev.map((s) => (s.id === updatedSupplier.id ? updatedSupplier : s)));
      }

      updatedChk = { ...updatedChk, settledJournalId: jeId };
    } else if (status === 'bounced') {
      if (chk.settledJournalId) {
        const revJe: JournalEntry = {
          id: `je-chk-rev-${Date.now()}`,
          date: todayIso,
          description: `ارتجاع/إلغاء شيك رقم ${chk.checkNumber} (${chk.drawerName})`,
          debitAccount:
            chk.type === 'incoming'
              ? 'أوراق القبض - شيكات واردة (1130)'
              : 'الحساب البنكي - بنك فلسطين (1120)',
          creditAccount:
            chk.type === 'incoming'
              ? 'الحساب البنكي - بنك فلسطين (1120)'
              : 'أوراق الدفع - الموردين (2110)',
          amount: chk.amount,
        };
        updateJournalEntries((prev) => [revJe, ...prev]);

        if (chk.type === 'incoming' && matchedClient) {
          const updatedClient: Client = {
            ...matchedClient,
            balance: Number((matchedClient.balance + chk.amount).toFixed(2)),
          };
          updateClients((prev) => prev.map((c) => (c.id === updatedClient.id ? updatedClient : c)));
        }

        if (chk.type === 'outgoing' && matchedSupplier) {
          const updatedSupplier: Supplier = {
            ...matchedSupplier,
            balance: Number((matchedSupplier.balance + chk.amount).toFixed(2)),
          };
          updateSuppliers((prev) => prev.map((s) => (s.id === updatedSupplier.id ? updatedSupplier : s)));
        }
      } else {
        const bounceJe: JournalEntry = {
          id: `je-chk-bnc-${Date.now()}`,
          date: todayIso,
          description: `شيك مرتجع رقم ${chk.checkNumber} (${chk.drawerName})`,
          debitAccount:
            chk.type === 'incoming'
              ? 'حساب العملاء - ذمم مدينة (1210)'
              : 'أوراق الدفع - الموردين (2110)',
          creditAccount:
            chk.type === 'incoming'
              ? 'أوراق القبض - شيكات واردة (1130)'
              : 'ذمم الموردين - شيكات مرتجعة (2120)',
          amount: chk.amount,
        };
        updateJournalEntries((prev) => [bounceJe, ...prev]);
      }

      updatedChk = { ...updatedChk, settledJournalId: undefined };
    } else if (status === 'pending' && chk.settledJournalId) {
      const revJe: JournalEntry = {
        id: `je-chk-pnd-${Date.now()}`,
        date: todayIso,
        description: `إعادة شيك رقم ${chk.checkNumber} إلى قيد التحصيل (${chk.drawerName})`,
        debitAccount:
          chk.type === 'incoming'
            ? 'أوراق القبض - شيكات واردة (1130)'
            : 'الحساب البنكي - بنك فلسطين (1120)',
        creditAccount:
          chk.type === 'incoming'
            ? 'الحساب البنكي - بنك فلسطين (1120)'
            : 'أوراق الدفع - الموردين (2110)',
        amount: chk.amount,
      };
      updateJournalEntries((prev) => [revJe, ...prev]);

      if (chk.type === 'incoming' && matchedClient) {
        const updatedClient: Client = {
          ...matchedClient,
          balance: Number((matchedClient.balance + chk.amount).toFixed(2)),
        };
        updateClients((prev) => prev.map((c) => (c.id === updatedClient.id ? updatedClient : c)));
      }
      if (chk.type === 'outgoing' && matchedSupplier) {
        const updatedSupplier: Supplier = {
          ...matchedSupplier,
          balance: Number((matchedSupplier.balance + chk.amount).toFixed(2)),
        };
        updateSuppliers((prev) => prev.map((s) => (s.id === updatedSupplier.id ? updatedSupplier : s)));
      }
      updatedChk = { ...updatedChk, settledJournalId: undefined };
    }

    updateChecks((prev) => prev.map((c) => (c.id === id ? updatedChk : c)));
  };

  const handleAddTicket = (tkt: MaintenanceTicket) => {
    updateTickets((prev) => [tkt, ...prev]);
  };

  const handleUpdateTicketStatus = (ticketId: string, status: MaintenanceTicket['status']) => {
    const target = tickets.find((t) => t.id === ticketId);
    if (!target) return;
    const updated = { ...target, status };
    updateTickets((prev) => prev.map((t) => (t.id === ticketId ? updated : t)));
  };

  const handleAddPayroll = (pay: TechnicianPayroll) => {
    updatePayrolls((prev) => [pay, ...prev]);
  };

  const handleTogglePayrollStatus = (id: string) => {
    const target = payrolls.find((p) => p.id === id);
    if (!target) return;
    const updated: TechnicianPayroll = {
      ...target,
      status: target.status === 'paid' ? 'pending' : 'paid',
    };
    updatePayrolls((prev) => prev.map((p) => (p.id === id ? updated : p)));
  };

  const handleAddSupplier = (newSup: Supplier) => {
    updateSuppliers((prev) => [...prev, newSup]);
    appendAuditLogs([
      buildSupplierAuditLog({
        supplier: newSup,
        operationType: 'create',
        reason: 'إضافة مورد جديد للنظام',
        actor: auditActor,
      }),
    ]);
  };

  const handleUpdateSupplier = (updatedSup: Supplier) => {
    const prev = suppliersRef.current.find((s) => s.id === updatedSup.id);
    updateSuppliers((list) => list.map((s) => (s.id === updatedSup.id ? updatedSup : s)));
    const prevStatus = prev?.status || 'active';
    const nextStatus = updatedSup.status || 'active';
    if (prev && prevStatus !== nextStatus) {
      appendAuditLogs([
        buildSupplierAuditLog({
          supplier: updatedSup,
          operationType: 'archive',
          fieldChanged: 'status',
          oldValue: prevStatus,
          newValue: nextStatus,
          reason: nextStatus === 'archived' ? 'أرشفة المورد' : 'استعادة المورد من الأرشيف',
          actor: auditActor,
        }),
      ]);
    } else {
      appendAuditLogs([
        buildSupplierAuditLog({
          supplier: updatedSup,
          operationType: 'update',
          reason: 'تعديل بيانات المورد',
          actor: auditActor,
        }),
      ]);
    }
  };

  const handleDeleteSupplier = (supplierId: string) => {
    const target = suppliersRef.current.find((s) => s.id === supplierId);
    updateSuppliers((prev) => prev.filter((s) => s.id !== supplierId));
    setSuppliersDirectory((prev) => prev.filter((d) => d.id !== supplierId));
    updateContractCatalog((prev) =>
      prev.map((eq) => ({
        ...eq,
        suppliers: eq.suppliers.filter((sp) => sp.supplierId !== supplierId),
      }))
    );
    if (target) {
      appendAuditLogs([
        buildSupplierAuditLog({
          supplier: target,
          operationType: 'delete',
          reason: 'حذف مورد من النظام',
          actor: auditActor,
        }),
      ]);
    }
  };

  const handleAddSupplierWithDirectory = (newSup: Supplier, dirItem: ContractSupplierDirectoryItem) => {
    handleAddSupplier(newSup);
    setSuppliersDirectory((prev) => [dirItem, ...prev.filter((d) => d.id !== dirItem.id)]);
  };

  const handleUpdateSupplierWithDirectory = (updatedSup: Supplier, dirItem: ContractSupplierDirectoryItem) => {
    handleUpdateSupplier(updatedSup);
    setSuppliersDirectory((prev) => {
      const exists = prev.some((d) => d.id === dirItem.id);
      return exists ? prev.map((d) => (d.id === dirItem.id ? dirItem : d)) : [dirItem, ...prev];
    });
  };

  const handleAddOrLinkGoodToSupplier = (params: {
    existingEqId?: string;
    category: string;
    name: string;
    warranty: string;
    powerType: PowerType;
    power: number;
    supplierId: string;
    cost: number;
    term: PaymentTermType;
    days: number;
  }) => {
    const dirSup = suppliersDirectory.find((s) => s.id === params.supplierId);
    const erpSup = suppliers.find((s) => s.id === params.supplierId);
    const supName = dirSup?.companyName || dirSup?.name || erpSup?.companyName || erpSup?.name || 'مورد';

    if (params.existingEqId) {
      updateContractCatalog((prev) =>
        prev.map((eq) => {
          if (eq.id !== params.existingEqId) return eq;
          const exists = eq.suppliers.some((sp) => sp.supplierId === params.supplierId);
          return exists
            ? {
                ...eq,
                suppliers: eq.suppliers.map((sp) =>
                  sp.supplierId === params.supplierId
                    ? { ...sp, cost: params.cost, term: params.term, days: params.days }
                    : sp
                ),
              }
            : {
                ...eq,
                suppliers: [
                  ...eq.suppliers,
                  {
                    supplierId: params.supplierId,
                    name: supName,
                    cost: params.cost,
                    term: params.term,
                    days: params.days,
                  },
                ],
              };
        })
      );
      return;
    }

    const newItem: ContractEquipmentItem = {
      id: `eq-${Date.now()}`,
      category: params.category,
      name: params.name,
      warranty: params.warranty,
      power: params.power,
      powerType: params.powerType,
      suppliers: [
        {
          supplierId: params.supplierId,
          name: supName,
          cost: params.cost,
          term: params.term,
          days: params.days,
        },
      ],
    };
    updateContractCatalog((prev) => [newItem, ...prev]);
  };

  const handleUpdateGoodSupplierTerms = (
    eqId: string,
    supplierId: string,
    cost: number,
    term: PaymentTermType,
    days: number
  ) => {
    updateContractCatalog((prev) =>
      prev.map((eq) => {
        if (eq.id !== eqId) return eq;
        return {
          ...eq,
          suppliers: eq.suppliers.map((sp) =>
            sp.supplierId === supplierId ? { ...sp, cost, term, days } : sp
          ),
        };
      })
    );
  };

  const handleRemoveGoodFromSupplier = (eqId: string, supplierId: string) => {
    updateContractCatalog((prev) =>
      prev.map((eq) => {
        if (eq.id !== eqId) return eq;
        return {
          ...eq,
          suppliers: eq.suppliers.filter((sp) => sp.supplierId !== supplierId),
        };
      })
    );
  };

  const handleAddSupplierTransaction = (supplierId: string, tx: SupplierTransaction) => {
    const sup = suppliers.find((s) => s.id === supplierId);
    if (!sup) return;
    const newBalance = tx.type === 'payment' || tx.type === 'return' ? sup.balance - tx.amount : sup.balance + tx.amount;
    const updatedSup: Supplier = {
      ...sup,
      balance: Number(newBalance.toFixed(2)),
      transactions: [...(sup.transactions || []), tx],
    };
    updateSuppliers((prev) => prev.map((s) => (s.id === supplierId ? updatedSup : s)));
  };

  const handleSupplierOperation = (op: SupplierOperationPayload) => {
    const sup = suppliers.find((s) => s.id === op.supplierId);
    if (!sup) return;

    const txId = `stx-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const supplierDisplayName = sup.companyName || sup.name;
    const tx: SupplierTransaction = {
      id: txId,
      supplierId: sup.id,
      date: op.date,
      type: op.type,
      description: op.description,
      amount: op.amountIls,
      referenceNumber: op.referenceNumber,
      paymentMethod: op.paymentMethod,
      ...(op.checkNumber ? { checkNumber: op.checkNumber } : {}),
      ...(op.dueDate ? { dueDate: op.dueDate } : {}),
      ...(op.bankName ? { bankName: op.bankName } : {}),
      ...(op.items && op.items.length > 0 ? { items: op.items } : {}),
      stockUpdated: Boolean(op.updateWarehouseStock && op.items && op.items.length > 0),
    };

    let balanceDelta = 0;
    if (op.type === 'purchase') {
      if (op.paymentMethod === 'credit' || op.paymentMethod === 'cheque') {
        balanceDelta = op.amountIls;
      }
    } else if (op.type === 'return') {
      balanceDelta = -op.amountIls;
    } else if (op.type === 'payment') {
      if (op.paymentMethod !== 'cheque') {
        balanceDelta = -op.amountIls;
      }
    }

    const updatedSup: Supplier = {
      ...sup,
      balance: Number((sup.balance + balanceDelta).toFixed(2)),
      transactions: [...(sup.transactions || []), tx],
    };
    updateSuppliers((prev) => prev.map((s) => (s.id === sup.id ? updatedSup : s)));

    if (op.updateWarehouseStock && op.items && op.items.length > 0 && (op.type === 'purchase' || op.type === 'return')) {
      const changedProducts: Product[] = [];
      const nextProducts = products.map((prod) => {
        const matchedItems = op.items!.filter(
          (it) =>
            (it.productId && it.productId === prod.id) ||
            it.name.trim().toLowerCase() === prod.name.trim().toLowerCase()
        );
        if (matchedItems.length === 0) return prod;
        const totalDeltaQty = matchedItems.reduce((sum, it) => sum + Math.max(0, it.qty), 0);
        const latestUnitCost = matchedItems[matchedItems.length - 1]?.unitCost;
        const nextStock =
          op.type === 'purchase'
            ? prod.stockQty + totalDeltaQty
            : Math.max(0, prod.stockQty - totalDeltaQty);
        const updatedProd: Product = {
          ...prod,
          stockQty: nextStock,
          ...(op.type === 'purchase' && latestUnitCost > 0 ? { supplierPrice: latestUnitCost } : {}),
        };
        changedProducts.push(updatedProd);
        return updatedProd;
      });
      if (changedProducts.length > 0) {
        const opLogs = changedProducts
          .map((updatedProd) => {
            const oldProd = products.find((p) => p.id === updatedProd.id);
            if (!oldProd || oldProd.stockQty === updatedProd.stockQty) return null;
            return buildInventoryAuditLog({
              product: updatedProd,
              operationType: op.type === 'purchase' ? 'stock_added' : 'stock_deducted',
              oldQty: oldProd.stockQty,
              newQty: updatedProd.stockQty,
              reason:
                op.type === 'purchase'
                  ? `استلام فاتورة مشتريات من ${supplierDisplayName} (${op.referenceNumber})`
                  : `مرتجع مشتريات للمورد ${supplierDisplayName} (${op.referenceNumber})`,
              actor: auditActor,
            });
          })
          .filter((x): x is AuditLogRecord => x !== null);
        updateProducts(nextProducts);
        appendAuditLogs(opLogs);
      }
    }

    if (op.paymentMethod === 'cheque' && (op.type === 'purchase' || op.type === 'payment')) {
      const chk: CheckRecord = {
        id: `chk-sup-${Date.now()}`,
        checkNumber: op.checkNumber || op.referenceNumber || `CHK-${Date.now().toString().slice(-4)}`,
        bankName: op.bankName || 'بنك فلسطين',
        amount: op.amountIls,
        dueDate: op.dueDate || op.date,
        drawerName: supplierDisplayName,
        supplierId: sup.id,
        type: 'outgoing',
        status: 'pending',
        notes: `${op.type === 'purchase' ? 'شيك مشتريات' : 'دفعة شيك'} للمورد (${op.referenceNumber})`,
      };
      updateChecks((prev) => [chk, ...prev]);
    }

    const cashOrBankCredit =
      op.paymentMethod === 'bank_transfer'
        ? 'الحساب البنكي - بنك فلسطين (1120)'
        : op.paymentMethod === 'cash'
          ? 'الصندوق الرئيسي (1110)'
          : `حساب المورد - ${supplierDisplayName} (2110)`;

    let debitAccount = 'مخزون المستودع والمشتريات (1310)';
    let creditAccount = cashOrBankCredit;
    if (op.type === 'payment') {
      debitAccount = `حساب المورد - ${supplierDisplayName} (2110)`;
      creditAccount =
        op.paymentMethod === 'cheque'
          ? 'أوراق الدفع - شيكات صادرة (2120)'
          : op.paymentMethod === 'bank_transfer'
            ? 'الحساب البنكي - بنك فلسطين (1120)'
            : 'الصندوق الرئيسي (1110)';
    } else if (op.type === 'return') {
      debitAccount = `حساب المورد - ${supplierDisplayName} (2110)`;
      creditAccount = 'مخزون المستودع والمشتريات (1310)';
    }

    const je: JournalEntry = {
      id: `je-sup-${Date.now()}`,
      date: op.date,
      description: `${
        op.type === 'purchase' ? 'فاتورة شراء من المورد' : op.type === 'return' ? 'مرتجع مشتريات للمورد' : 'سداد دفعة للمورد'
      } ${supplierDisplayName} (${op.referenceNumber}): ${op.description}`,
      debitAccount,
      creditAccount,
      amount: op.amountIls,
    };
    updateJournalEntries((prev) => [je, ...prev]);
  };

  const handleAddClient = (newCli: Client) => {
    updateClients((prev) => [...prev, newCli]);
  };

  const handleUpdateClient = (updatedCli: Client) => {
    updateClients((prev) => prev.map((c) => (c.id === updatedCli.id ? updatedCli : c)));
  };

  const handleAddDailySale = (newSale: DailySale) => {
    const matchedClient = findMatchingClient(clients, newSale.clientId, newSale.clientName);
    const enrichedSale: DailySale = {
      ...newSale,
      ...(matchedClient ? { clientId: matchedClient.id } : {}),
    };
    updateDailySales((prev) => [enrichedSale, ...prev]);

    if (
      enrichedSale.status !== 'canceled' &&
      (enrichedSale.paymentMethod === 'credit' || enrichedSale.status === 'unpaid') &&
      matchedClient
    ) {
      const updatedClient: Client = {
        ...matchedClient,
        balance: Number((matchedClient.balance + enrichedSale.amount).toFixed(2)),
      };
      updateClients((prev) => prev.map((c) => (c.id === updatedClient.id ? updatedClient : c)));
    }

    const je: JournalEntry = {
      id: `je-ds-${uidSuffix()}`,
      date: enrichedSale.date,
      description: `مبيعات يومية - فاتورة ${enrichedSale.invoiceNumber} للعميل ${enrichedSale.clientName}`,
      debitAccount:
        enrichedSale.paymentMethod === 'cash'
          ? 'الصندوق الرئيسي (1110)'
          : enrichedSale.paymentMethod === 'bank_transfer'
            ? 'الحساب البنكي - بنك فلسطين (1120)'
            : 'حساب العملاء - ذمم مدينة (1210)',
      creditAccount: 'إيرادات عقود التركيب والبيع (4110)',
      amount: enrichedSale.amount,
    };
    updateJournalEntries((prev) => [je, ...prev]);
  };

  const handleUpdateDailySale = (updatedSale: DailySale) => {
    const oldSale = dailySales.find((s) => s.id === updatedSale.id);
    if (!oldSale || oldSale.status === 'canceled') return;

    const finalSale: DailySale = {
      ...updatedSale,
      editedAt: new Date().toISOString(),
    };
    updateDailySales((prev) => prev.map((s) => (s.id === finalSale.id ? finalSale : s)));

    const oldReceivable =
      oldSale.paymentMethod === 'credit' || oldSale.status === 'unpaid'
        ? oldSale.amount
        : 0;
    const newReceivable =
      finalSale.status !== 'canceled' && (finalSale.paymentMethod === 'credit' || finalSale.status === 'unpaid')
        ? finalSale.amount
        : 0;
    const delta = Number((newReceivable - oldReceivable).toFixed(2));
    const matchedClient = findMatchingClient(clients, finalSale.clientId || oldSale.clientId, finalSale.clientName);

    if (delta !== 0 && matchedClient) {
      const updatedClient: Client = {
        ...matchedClient,
        balance: Number((matchedClient.balance + delta).toFixed(2)),
      };
      updateClients((prev) => prev.map((c) => (c.id === updatedClient.id ? updatedClient : c)));
    }

    if (oldSale.amount !== finalSale.amount) {
      const diff = Number((finalSale.amount - oldSale.amount).toFixed(2));
      const todayIso = new Date().toISOString().split('T')[0];
      const je: JournalEntry = {
        id: `je-ds-edit-${uidSuffix()}`,
        date: todayIso,
        description: `تعديل عملية بيع يومي ${finalSale.invoiceNumber || finalSale.id} (${finalSale.clientName})`,
        debitAccount: diff >= 0 ? 'حساب العملاء / التسويات (1210)' : 'مبيعات معدلة / مردودات (4120)',
        creditAccount: diff >= 0 ? 'إيرادات عقود التركيب والبيع (4110)' : 'حساب العملاء / التسويات (1210)',
        amount: Math.abs(diff),
      };
      updateJournalEntries((prev) => [je, ...prev]);
    }
  };

  const handleCancelDailySale = (saleId: string, reason: string) => {
    const oldSale = dailySales.find((s) => s.id === saleId);
    if (!oldSale || oldSale.status === 'canceled') return;

    const nowIso = new Date().toISOString();
    const todayIso = nowIso.split('T')[0];
    const canceledSale: DailySale = {
      ...oldSale,
      status: 'canceled',
      cancelReason: reason.trim() || 'تم إلغاء عملية البيع / مرتجع بيع',
      canceledAt: nowIso,
    };
    updateDailySales((prev) => prev.map((s) => (s.id === saleId ? canceledSale : s)));

    const matchedClient = findMatchingClient(clients, oldSale.clientId, oldSale.clientName);
    const wasCredit = oldSale.paymentMethod === 'credit' || oldSale.status === 'unpaid';
    if (wasCredit && matchedClient) {
      const updatedClient: Client = {
        ...matchedClient,
        balance: Number((matchedClient.balance - oldSale.amount).toFixed(2)),
      };
      updateClients((prev) => prev.map((c) => (c.id === updatedClient.id ? updatedClient : c)));
    }

    const revJe: JournalEntry = {
      id: `je-ds-cancel-${uidSuffix()}`,
      date: todayIso,
      description: `إلغاء ومرتجع بيع يومي ${oldSale.invoiceNumber || ''} (${oldSale.clientName}) — السبب: ${canceledSale.cancelReason}`,
      debitAccount: 'مبيعات ملغاة ومردودة (4120)',
      creditAccount: wasCredit
        ? 'حساب العملاء - ذمم مدينة (1210)'
        : oldSale.paymentMethod === 'bank_transfer'
          ? 'الحساب البنكي - بنك فلسطين (1120)'
          : oldSale.paymentMethod === 'check'
            ? 'أوراق القبض - شيكات واردة (1130)'
            : 'الصندوق الرئيسي (1110)',
      amount: oldSale.amount,
    };
    updateJournalEntries((prev) => [revJe, ...prev]);
  };

  const handleAddExpense = (newExp: ExpenseRecord) => {
    updateExpenses((prev) => [newExp, ...prev]);

    const paidByPartner =
      newExp.paidSource === 'partner' && newExp.paidByPartnerId
        ? partners.find((p) => p.id === newExp.paidByPartnerId)
        : undefined;
    const partnerDisplayName = newExp.paidByPartnerName || paidByPartner?.name || 'شريك';

    const creditAccount =
      newExp.paidSource === 'partner'
        ? `جاري الشريك (${partnerDisplayName})`
        : newExp.paidSource === 'bank' || newExp.paymentMethod === 'bank_transfer'
          ? 'الحساب البنكي (1120)'
          : 'الصندوق الرئيسي (1110)';

    const newJe: JournalEntry = {
      id: `je-exp-${uidSuffix()}`,
      date: newExp.date,
      description: `مصروف يومي: ${newExp.description}${newExp.paidSource === 'partner' ? ` (دفعها ${partnerDisplayName})` : ''}`,
      debitAccount: 'مصاريف تشغيلية (5100)',
      creditAccount,
      amount: newExp.amount,
    };
    updateJournalEntries((prev) => [newJe, ...prev]);

    if (newExp.paidSource === 'partner' && newExp.paidByPartnerId) {
      const mov: PartnerMovement = {
        id: `pm-exp-${uidSuffix()}`,
        date: newExp.date,
        partnerId: newExp.paidByPartnerId,
        partnerName: partnerDisplayName,
        type: 'expense_paid_by_partner',
        fundAccount: 'partner_pocket',
        amount: newExp.amount,
        description: `دفع مصروف شركة: ${newExp.description}`,
        relatedExpenseId: newExp.id,
        recordedBy: newExp.recordedBy,
      };
      updatePartnerMovements((prev) => [mov, ...prev]);
    }
  };

  const handleAddInvoice = (newInv: Invoice) => {
    const matchedClient = findMatchingClient(clients, newInv.clientId, newInv.clientName);
    const enrichedInv: Invoice = {
      ...newInv,
      ...(matchedClient ? { clientId: matchedClient.id } : {}),
    };

    const jeId = `je-inv-${uidSuffix()}`;
    const isImmediatePaid = enrichedInv.status === 'paid';
    const storedInv: Invoice = isImmediatePaid
      ? { ...enrichedInv, paidJournalId: enrichedInv.paidJournalId || jeId }
      : enrichedInv;

    updateInvoices((prev) => [storedInv, ...prev]);

    if (!isImmediatePaid && storedInv.status !== 'canceled' && matchedClient) {
      const updatedClient: Client = {
        ...matchedClient,
        balance: Number((matchedClient.balance + storedInv.totalAmount).toFixed(2)),
      };
      updateClients((prev) => prev.map((c) => (c.id === updatedClient.id ? updatedClient : c)));
    }

    const je: JournalEntry = {
      id: jeId,
      date: storedInv.issueDate,
      description: `إصدار فاتورة مبيعات ${storedInv.invoiceNumber} للعميل ${storedInv.clientName}`,
      debitAccount: isImmediatePaid ? 'الحساب البنكي (1120)' : 'حساب العملاء - ذمم مدينة (1210)',
      creditAccount: 'إيرادات عقود التركيب والبيع (4110)',
      amount: storedInv.totalAmount,
    };
    updateJournalEntries((prev) => [je, ...prev]);
  };

  const handleUpdateInvoiceStatus = (invoiceId: string, status: Invoice['status']) => {
    const inv = invoices.find((i) => i.id === invoiceId);
    if (!inv || inv.status === status || inv.status === 'canceled') return;
    if (status === 'canceled') {
      handleCancelInvoice(invoiceId, 'تم إلغاء الفاتورة / مرتجع بيع');
      return;
    }

    const matchedClient = findMatchingClient(clients, inv.clientId, inv.clientName);
    const todayIso = new Date().toISOString().split('T')[0];

    let updatedInv: Invoice = { ...inv, status };

    if (status === 'paid' && !inv.paidJournalId) {
      const payJeId = `je-inv-pay-${uidSuffix()}`;
      const je: JournalEntry = {
        id: payJeId,
        date: todayIso,
        description: `تحصيل فاتورة مبيعات ${inv.invoiceNumber} من العميل ${inv.clientName}`,
        debitAccount: 'الحساب البنكي (1120)',
        creditAccount: 'حساب العملاء - ذمم مدينة (1210)',
        amount: inv.totalAmount,
      };
      updateJournalEntries((prev) => [je, ...prev]);

      if (matchedClient) {
        const updatedClient: Client = {
          ...matchedClient,
          balance: Number((matchedClient.balance - inv.totalAmount).toFixed(2)),
        };
        updateClients((prev) => prev.map((c) => (c.id === updatedClient.id ? updatedClient : c)));
      }

      updatedInv = { ...updatedInv, paidJournalId: payJeId };
    } else if (inv.status === 'paid' && status !== 'paid' && inv.paidJournalId) {
      const revJe: JournalEntry = {
        id: `je-inv-rev-${uidSuffix()}`,
        date: todayIso,
        description: `عكس تحصيل فاتورة مبيعات ${inv.invoiceNumber} (${inv.clientName})`,
        debitAccount: 'حساب العملاء - ذمم مدينة (1210)',
        creditAccount: 'الحساب البنكي (1120)',
        amount: inv.totalAmount,
      };
      updateJournalEntries((prev) => [revJe, ...prev]);

      if (matchedClient) {
        const updatedClient: Client = {
          ...matchedClient,
          balance: Number((matchedClient.balance + inv.totalAmount).toFixed(2)),
        };
        updateClients((prev) => prev.map((c) => (c.id === updatedClient.id ? updatedClient : c)));
      }

      updatedInv = { ...updatedInv, paidJournalId: undefined };
    }

    updateInvoices((prev) => prev.map((item) => (item.id === invoiceId ? updatedInv : item)));
  };

  const handleUpdateInvoice = (updatedInv: Invoice) => {
    const oldInv = invoices.find((i) => i.id === updatedInv.id);
    if (!oldInv || oldInv.status === 'canceled') return;

    const finalInv: Invoice = {
      ...updatedInv,
      editedAt: new Date().toISOString(),
    };
    updateInvoices((prev) => prev.map((i) => (i.id === finalInv.id ? finalInv : i)));

    const oldOutstanding = oldInv.status === 'paid' ? 0 : oldInv.totalAmount;
    const newOutstanding = finalInv.status === 'paid' || finalInv.status === 'canceled' ? 0 : finalInv.totalAmount;
    const balanceDelta = Number((newOutstanding - oldOutstanding).toFixed(2));
    const matchedClient = findMatchingClient(clients, finalInv.clientId || oldInv.clientId, finalInv.clientName);

    if (balanceDelta !== 0 && matchedClient) {
      const updatedClient: Client = {
        ...matchedClient,
        balance: Number((matchedClient.balance + balanceDelta).toFixed(2)),
      };
      updateClients((prev) => prev.map((c) => (c.id === updatedClient.id ? updatedClient : c)));
    }

    if (oldInv.totalAmount !== finalInv.totalAmount) {
      const diff = Number((finalInv.totalAmount - oldInv.totalAmount).toFixed(2));
      const todayIso = new Date().toISOString().split('T')[0];
      const je: JournalEntry = {
        id: `je-inv-edit-${uidSuffix()}`,
        date: todayIso,
        description: `تعديل فاتورة مبيعات ${finalInv.invoiceNumber} (${finalInv.clientName})`,
        debitAccount: diff >= 0 ? 'حساب العملاء - ذمم مدينة (1210)' : 'مبيعات معدلة / مردودات (4120)',
        creditAccount: diff >= 0 ? 'إيرادات عقود التركيب والبيع (4110)' : 'حساب العملاء - ذمم مدينة (1210)',
        amount: Math.abs(diff),
      };
      updateJournalEntries((prev) => [je, ...prev]);
    }
  };

  const handleCancelInvoice = (invoiceId: string, reason: string) => {
    const oldInv = invoices.find((i) => i.id === invoiceId);
    if (!oldInv || oldInv.status === 'canceled') return;

    const nowIso = new Date().toISOString();
    const todayIso = nowIso.split('T')[0];
    const canceledInv: Invoice = {
      ...oldInv,
      status: 'canceled',
      cancelReason: reason.trim() || 'تم إلغاء الفاتورة / تراجع عن البيع',
      canceledAt: nowIso,
    };

    updateInvoices((prev) => prev.map((i) => (i.id === invoiceId ? canceledInv : i)));

    const matchedClient = findMatchingClient(clients, oldInv.clientId, oldInv.clientName);
    const wasPaid = oldInv.status === 'paid';

    if (!wasPaid && matchedClient) {
      const updatedClient: Client = {
        ...matchedClient,
        balance: Number((matchedClient.balance - oldInv.totalAmount).toFixed(2)),
      };
      updateClients((prev) => prev.map((c) => (c.id === updatedClient.id ? updatedClient : c)));
    }

    const revJe: JournalEntry = {
      id: `je-inv-cancel-${uidSuffix()}`,
      date: todayIso,
      description: `إلغاء فاتورة مبيعات ${oldInv.invoiceNumber} (${oldInv.clientName}) — السبب: ${canceledInv.cancelReason}`,
      debitAccount: 'مبيعات ملغاة ومردودة (4120)',
      creditAccount: wasPaid ? 'الحساب البنكي (1120)' : 'حساب العملاء - ذمم مدينة (1210)',
      amount: oldInv.totalAmount,
    };
    updateJournalEntries((prev) => [revJe, ...prev]);

    if (oldInv.contractId) {
      const pendingLinkedChecks = checks.filter(
        (c) => c.contractId === oldInv.contractId && c.type === 'incoming' && c.status === 'pending'
      );
      if (pendingLinkedChecks.length > 0) {
        const canceledSet = new Set(pendingLinkedChecks.map((c) => c.id));
        const nextChecks = checks.map((c) =>
          canceledSet.has(c.id) ? { ...c, status: 'canceled' as const } : c
        );
        updateChecks(nextChecks);
      }
    }
  };

  const handleAddJournalEntry = (entry: JournalEntry) => {
    updateJournalEntries((prev) => [entry, ...prev]);
  };

  const handleConvertContractToPipeline = (payload: ContractPipelinePayload) => {
    const existingClient = findMatchingClient(
      clients,
      payload.clientPayload.existingClientId,
      payload.clientPayload.name
    );

    const targetClient: Client = existingClient
      ? {
          ...existingClient,
          phone: payload.clientPayload.phone || existingClient.phone,
          address: payload.clientPayload.address || existingClient.address,
          balance: Number((existingClient.balance + payload.invoice.totalAmount).toFixed(2)),
        }
      : {
          id: payload.project.clientId || `cli-${Date.now()}`,
          name: payload.clientPayload.name,
          phone: payload.clientPayload.phone || '',
          email: '',
          address: payload.clientPayload.address || '',
          balance: Number(payload.invoice.totalAmount.toFixed(2)),
          clientType: 'commercial',
        };

    if (existingClient) {
      updateClients((prev) => prev.map((c) => (c.id === targetClient.id ? targetClient : c)));
    } else {
      updateClients((prev) => [...prev, targetClient]);
    }

    let finalProj: Project = {
      ...payload.project,
      clientId: targetClient.id,
      ...(payload.contractId ? { contractId: payload.contractId } : {}),
    };
    const createdJournals: JournalEntry[] = [];

    if ((finalProj.status === 'active' || finalProj.status === 'installed') && finalProj.materials.length > 0) {
      const { nextProducts, changedProducts, cogsJournal } = applyProjectStockDeduction(
        products,
        finalProj.materials,
        finalProj.projectName,
        finalProj.startDate
      );
      if (changedProducts.length > 0) {
        const deductionLogs = changedProducts
          .map((updatedProd) => {
            const oldProd = products.find((p) => p.id === updatedProd.id);
            if (!oldProd || oldProd.stockQty === updatedProd.stockQty) return null;
            return buildInventoryAuditLog({
              product: updatedProd,
              operationType: 'stock_deducted',
              oldQty: oldProd.stockQty,
              newQty: updatedProd.stockQty,
              reason: `صرف مواد تلقائي عند تحويل العقد إلى مشروع: ${finalProj.projectName}`,
              actor: auditActor,
            });
          })
          .filter((x): x is AuditLogRecord => x !== null);
        updateProducts(nextProducts);
        appendAuditLogs(deductionLogs);
      }
      if (cogsJournal) {
        createdJournals.push(cogsJournal);
        finalProj = {
          ...finalProj,
          stockDeducted: true,
          cogsJournalId: cogsJournal.id,
        };
      } else {
        finalProj = { ...finalProj, stockDeducted: true };
      }
      if (payload.contractId) {
        updateSavedContracts((prev) =>
          updateContractReservationStatus(prev, payload.contractId!, 'consumed', {
            executionStage: finalProj.status === 'installed' ? 'completed' : 'installing',
          })
        );
      }
    }

    updateProjects((prev) => [finalProj, ...prev]);

    const finalInvoice: Invoice = {
      ...payload.invoice,
      clientId: targetClient.id,
      ...(payload.contractId ? { contractId: payload.contractId } : {}),
    };
    updateInvoices((prev) => [finalInvoice, ...prev]);

    const arJe: JournalEntry = {
      id: `je-ct-ar-${uidSuffix()}`,
      date: finalInvoice.issueDate,
      description: `عقد وفاتورة ${finalInvoice.invoiceNumber} للعميل ${finalInvoice.clientName}`,
      debitAccount: 'حساب العملاء - ذمم مدينة (1210)',
      creditAccount: 'إيرادات عقود التركيب والبيع (4110)',
      amount: finalInvoice.totalAmount,
    };
    createdJournals.unshift(arJe);

    updateJournalEntries((prev) => [...createdJournals, ...prev]);

    if (payload.checks.length > 0) {
      const finalChecks = payload.checks.map((chk) => ({
        ...chk,
        clientId: targetClient.id,
        ...(payload.contractId ? { contractId: payload.contractId } : {}),
      }));
      updateChecks((prev) => [...finalChecks, ...prev]);
    }
  };

  const handleCancelContractWithReversal = (contractId: string, reason: string) => {
    const target = savedContracts.find((c) => c.id === contractId);
    if (!target) return;

    const cleanReason = reason.trim() || 'إلغاء العقد والتراجع عن البيع';
    const contractNum = target.state.contractNumber;
    const nowIso = new Date().toISOString();
    const todayIso = nowIso.split('T')[0];

    const updatedContract: SavedContract = {
      ...target,
      updatedAt: nowIso,
      state: {
        ...target.state,
        contractStatus: 'canceled',
        inventoryReservations: (target.state.inventoryReservations || []).map((r) => ({
          ...r,
          status: 'released',
          updatedAt: nowIso,
        })),
      },
    };
    updateSavedContracts((prev) => prev.map((c) => (c.id === contractId ? updatedContract : c)));

    const releasedLogs = (target.state.inventoryReservations || [])
      .filter((r) => r.status === 'reserved' && r.quantity > 0)
      .map((r) => {
        const prod = productsRef.current.find((p) => p.id === r.productId);
        if (!prod) return null;
        return buildInventoryAuditLog({
          product: prod,
          operationType: 'reservation_released',
          oldQty: r.quantity,
          newQty: 0,
          reason: `تحرير حجز المخزون بسبب إلغاء العقد ${contractNum || contractId}: ${cleanReason}`,
          actor: auditActor,
        });
      })
      .filter((x): x is AuditLogRecord => x !== null);
    appendAuditLogs(releasedLogs);

    const newJournals: JournalEntry[] = [];

    const linkedProject = projects.find(
      (p) =>
        p.status !== 'canceled' &&
        (p.contractId === contractId || (contractNum && p.projectName.includes(contractNum)))
    );
    if (linkedProject) {
      let returnedCost = 0;
      if (linkedProject.stockDeducted && linkedProject.materials.length > 0) {
        const qtyByProd = new Map<string, number>();
        for (const m of linkedProject.materials) {
          qtyByProd.set(m.productId, (qtyByProd.get(m.productId) || 0) + m.quantity);
          returnedCost += (m.unitCost || 0) * m.quantity;
        }
        const changedProducts: Product[] = [];
        const nextProducts = products.map((p) => {
          const addQty = qtyByProd.get(p.id);
          if (!addQty) return p;
          const up = { ...p, stockQty: p.stockQty + addQty };
          changedProducts.push(up);
          return up;
        });
        if (changedProducts.length > 0) {
          const returnLogs = changedProducts
            .map((updatedProd) => {
              const oldProd = products.find((p) => p.id === updatedProd.id);
              if (!oldProd || oldProd.stockQty === updatedProd.stockQty) return null;
              return buildInventoryAuditLog({
                product: updatedProd,
                operationType: 'stock_added',
                oldQty: oldProd.stockQty,
                newQty: updatedProd.stockQty,
                reason: `إرجاع مواد مشروع ملغى للعقد ${contractNum}: ${cleanReason}`,
                actor: auditActor,
              });
            })
            .filter((x): x is AuditLogRecord => x !== null);
          updateProducts(nextProducts);
          appendAuditLogs(returnLogs);
        }
        if (returnedCost > 0) {
          newJournals.push({
            id: `je-ct-retstock-${uidSuffix()}`,
            date: todayIso,
            description: `إرجاع مواد مشروع ملغى للعقد ${contractNum} (${cleanReason})`,
            debitAccount: 'مخزون المستودع (1310)',
            creditAccount: 'تكلفة المشاريع والبضاعة المباعة (5200)',
            amount: Number(returnedCost.toFixed(2)),
          });
        }
      }
      const canceledProj: Project = {
        ...linkedProject,
        status: 'canceled',
        stockDeducted: false,
        notes: `${linkedProject.notes ? `${linkedProject.notes}\n` : ''}[ملغى]: ${cleanReason}`,
      };
      updateProjects((prev) => prev.map((p) => (p.id === canceledProj.id ? canceledProj : p)));
    }

    const linkedInv = invoices.find(
      (inv) =>
        inv.status !== 'canceled' &&
        (inv.contractId === contractId || (contractNum && inv.invoiceNumber === contractNum))
    );
    if (linkedInv) {
      const canceledInv: Invoice = {
        ...linkedInv,
        status: 'canceled',
        cancelReason: cleanReason,
        canceledAt: nowIso,
      };
      updateInvoices((prev) => prev.map((i) => (i.id === canceledInv.id ? canceledInv : i)));

      const matchedClient = findMatchingClient(clients, linkedInv.clientId, linkedInv.clientName);
      const wasPaid = linkedInv.status === 'paid';
      if (!wasPaid && matchedClient) {
        const updatedClient: Client = {
          ...matchedClient,
          balance: Number((matchedClient.balance - linkedInv.totalAmount).toFixed(2)),
        };
        updateClients((prev) => prev.map((c) => (c.id === updatedClient.id ? updatedClient : c)));
      }

      newJournals.push({
        id: `je-ct-cancel-${uidSuffix()}`,
        date: todayIso,
        description: `إلغاء عقد وفاتورة ${linkedInv.invoiceNumber} (${linkedInv.clientName}) — السبب: ${cleanReason}`,
        debitAccount: 'مبيعات ملغاة ومردودة (4120)',
        creditAccount: wasPaid ? 'الحساب البنكي (1120)' : 'حساب العملاء - ذمم مدينة (1210)',
        amount: linkedInv.totalAmount,
      });
    }

    if (newJournals.length > 0) {
      updateJournalEntries((prev) => [...newJournals, ...prev]);
    }

    const linkedPendingChecks = checks.filter(
      (chk) =>
        chk.type === 'incoming' &&
        chk.status === 'pending' &&
        (chk.contractId === contractId || (contractNum && (chk.notes || '').includes(contractNum)))
    );
    if (linkedPendingChecks.length > 0) {
      const idsToCancel = new Set(linkedPendingChecks.map((c) => c.id));
      const updatedChecks = checks.map((c) =>
        idsToCancel.has(c.id) ? { ...c, status: 'canceled' as const } : c
      );
      updateChecks(updatedChecks);
    }
  };

  const handleResetOperationalData = async (): Promise<void> => {
    if (!canDeleteRecords) return;
    const zeroSuppliers = suppliers.map((s) => ({ ...s, balance: 0, transactions: [] }));
    const zeroPartners = partners.map((p) => ({ ...p, investedCapital: 0 }));

    projectsRef.current = [];
    clientsRef.current = [];
    invoicesRef.current = [];
    dailySalesRef.current = [];
    expensesRef.current = [];
    checksRef.current = [];
    payrollsRef.current = [];
    ticketsRef.current = [];
    partnerMovementsRef.current = [];
    journalEntriesRef.current = [];
    savedContractsRef.current = [];
    contractAttachmentsRef.current = [];
    dailyGoalsRef.current = [];
    quotationsRef.current = [];
    wizardTemplatesRef.current = [];

    setProjects([]);
    setClients([]);
    setInvoices([]);
    setDailySales([]);
    setExpenses([]);
    setChecks([]);
    setPayrolls([]);
    setTickets([]);
    setPartnerMovements([]);
    setJournalEntries([]);
    setSavedContracts([]);
    setContractAttachments([]);
    setDailyGoals([]);
    setQuotations([]);
    setWizardTemplates([]);

    await Promise.all([
      clearErpCollection(ERP_COLLECTIONS.projects),
      clearErpCollection(ERP_COLLECTIONS.clients),
      clearErpCollection(ERP_COLLECTIONS.invoices),
      clearErpCollection(ERP_COLLECTIONS.dailySales),
      clearErpCollection(ERP_COLLECTIONS.expenses),
      clearErpCollection(ERP_COLLECTIONS.checks),
      clearErpCollection(ERP_COLLECTIONS.payrolls),
      clearErpCollection(ERP_COLLECTIONS.tickets),
      clearErpCollection(ERP_COLLECTIONS.partnerMovements),
      clearErpCollection(ERP_COLLECTIONS.journalEntries),
      clearErpCollection(ERP_COLLECTIONS.savedContracts),
      clearErpCollection(ERP_COLLECTIONS.contractAttachments),
      clearErpCollection(ERP_COLLECTIONS.dailyGoals),
      clearErpCollection(ERP_COLLECTIONS.quotations),
      clearErpCollection(ERP_COLLECTIONS.wizardTemplates),
    ]);

    updateSuppliers(zeroSuppliers);
    updatePartners(zeroPartners);
  };

  const handleAddDailyGoal = (goal: Omit<DailyGoal, 'id'>) => {
    const created: DailyGoal = {
      ...goal,
      id: `goal-${Date.now()}`,
    };
    updateDailyGoals((prev) => [created, ...prev]);
  };

  const handleToggleDailyGoalStatus = (goalId: string) => {
    const nowIso = new Date().toISOString();
    const target = dailyGoals.find((g) => g.id === goalId);
    if (!target) return;
    const nextStatus: DailyGoal['status'] = target.status === 'achieved' ? 'pending' : 'achieved';
    const updated: DailyGoal = {
      ...target,
      status: nextStatus,
      ...(nextStatus === 'achieved' ? { achievedAt: nowIso } : {}),
    };
    if (nextStatus !== 'achieved') {
      delete updated.achievedAt;
    }
    updateDailyGoals((prev) => prev.map((g) => (g.id === goalId ? updated : g)));
  };

  const handleDeleteDailyGoal = (goalId: string) => {
    updateDailyGoals((prev) => prev.filter((g) => g.id !== goalId));
  };

  const lowStockCount = products.filter((p) => p.stockQty <= p.minLimit).length;
  const expiringBatteryWarranties = useMemo(
    () => checkActiveContractsBatteryWarranties(savedContracts, contractCatalog, 30),
    [savedContracts, contractCatalog]
  );
  const expiringContractsWithin30Days = useMemo(
    () => checkActiveContractsExpiringSoon(savedContracts, 30),
    [savedContracts]
  );
  const reservedByProductId = useMemo(
    () => computeReservedQtyByProductId(savedContracts, projects, contractCatalog, products),
    [savedContracts, projects, contractCatalog, products]
  );

  const erpBackupSnapshot: ErpBackupSnapshot = {
    version: '3.1',
    exportedAt: new Date().toISOString(),
    companyName: settings.companyNameAr,
    settings,
    ...(canManageUsers ? { userDirectory: managedUsers } : {}),
    projects,
    clients,
    suppliers,
    ledgerEntries: journalEntries,
    products,
    invoices,
    dailySales,
    expenses,
    checks,
    payrolls,
    tickets,
    solarSystems,
    currencies,
    partners,
    partnerMovements,
    savedContracts,
    contractCatalog,
    contractAttachments,
    dailyGoals,
    quotations,
    wizardTemplates,
    suppliersDirectory,
  };

  // 1. Auth settling state
  if (!authReady) {
    return (
      <div
        dir="rtl"
        className="min-h-screen bg-[#06294e] text-white flex flex-col items-center justify-center p-6 gap-4"
      >
        <RawafidLogo variant="full" width={128} height={88} customSrc={settings.logoDataUrl || undefined} />
        <Loader2 className="w-8 h-8 text-[#f37021] animate-spin" />
        <p className="text-sm font-bold text-slate-200">جاري التحقق من الجلسة وتهيئة بيئة العمل...</p>
      </div>
    );
  }

  // 2. Protected /admin/* route guard for unauthenticated or unauthorized users
  if (parsedRoute.isAdminRoute && !isAuthorizedTeamMember) {
    const isDeniedAuthenticated = isAuthenticated && profile;
    return (
      <div
        dir="rtl"
        className="min-h-screen bg-[#f8fafc] flex items-center justify-center p-4 sm:p-6"
      >
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xl space-y-5 text-center">
          <div className="flex justify-center">
            <RawafidLogo variant="full" width={120} height={78} customSrc={settings.logoDataUrl || undefined} />
          </div>

          {isDeniedAuthenticated ? (
            <>
              <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-center mx-auto">
                <ShieldAlert className="w-6 h-6 text-red-600" />
              </div>
              <div className="space-y-2">
                <h1 className="text-xl font-black text-[#06294e]">
                  غير مصرح لك بالوصول للنظام الإداري
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {profile.status === 'disabled'
                    ? `تم تعطيل صلاحية الدخول للحساب (${profile.email}). يرجى مراجعة مدير النظام الرئيسي.`
                    : `الحساب (${profile.email}) مسجل كمستخدم عام ولا يملك صلاحية الوصول إلى صفحات الإدارة.`}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => pushPath('/')}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#06294e] hover:bg-[#0a3666] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>العودة للموقع العام</span>
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    pushPath('/');
                  }}
                  className="py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <LogOut className="w-4 h-4" />
                  <span>تسجيل الخروج</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="w-12 h-12 rounded-2xl bg-[#06294e]/8 border border-[#06294e]/15 flex items-center justify-center mx-auto">
                <Lock className="w-6 h-6 text-[#06294e]" />
              </div>
              <div className="space-y-2">
                <h1 className="text-xl font-black text-[#06294e]">
                  بوابة الإدارة المحمية (Google Sign-In)
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  هذه الصفحة مخصصة للموظفين والإدارة المخوّلين فقط. يرجى تسجيل الدخول بحساب Google المعتمد للمتابعة.
                </p>
              </div>

              <AuthErrorAlert variant="light" />

              <div className="flex flex-col gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={isSigningIn}
                  onClick={() => void signInWithGoogle()}
                  className="w-full py-3 px-4 rounded-xl bg-[#f37021] hover:bg-[#d95d14] disabled:opacity-60 text-white font-black text-sm flex items-center justify-center gap-2 transition"
                >
                  {isSigningIn ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <LogIn className="w-4 h-4" />
                  )}
                  <span>تسجيل الدخول عبر Google</span>
                </button>
                <button
                  type="button"
                  onClick={() => pushPath('/')}
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>العودة إلى الموقع العام</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  // 3. Public route (/) — always renders the public showcase (with shortcut CTA to /admin if authorized)
  if (!parsedRoute.isAdminRoute) {
    return <PublicShowcaseLanding onEnterAdminPortal={() => pushPath('/admin')} />;
  }

  // 4. Route-level RBAC check for restricted admin sections
  const routeBlockedReason: string | null =
    activeTab === 'users' && !canManageUsers
      ? 'صفحة إدارة المستخدمين مخصصة فقط لمدير النظام الرئيسي (Super Admin) والمدراء (Admin).'
      : activeTab === 'settings' && !canAccessSettings
        ? 'صفحة إعدادات النظام والعملة الحرجة مخصصة فقط لمدير النظام الرئيسي (Super Admin).'
        : activeTab === 'reports' && !canAccessReports
          ? 'صفحة التقارير المالية والشركاء مخصصة فقط لمدير النظام الرئيسي والمدراء.'
          : activeTab === 'audit' && !canAccessAuditCenter
            ? 'مركز التدقيق والرقابة مخصصة فقط لمدير النظام الرئيسي (Super Admin) والمدراء.'
            : null;

  const activeSyncError = erpSyncError || settingsSyncError;

  return (
    <div
      data-theme={currentTheme}
      className={`theme-shell min-h-screen flex flex-col font-sans overflow-x-clip ${
        settings.displayDensity === 'compact' ? 'text-[13px]' : ''
      }`}
      dir={dir}
    >
      {/* Top Navbar */}
      <Navbar
        currentTheme={currentTheme}
        onThemeChange={handleThemeChange}
        products={products}
        clients={clients}
        suppliers={suppliers}
        projects={projects}
        invoices={invoices}
        tickets={tickets}
        checks={checks}
        onNavigateTab={navigateToTab}
        onExitToPublicSite={() => pushPath('/')}
        onOpenMobileMenu={() => setMobileNavOpen(true)}
        backupSnapshot={erpBackupSnapshot}
        onRestoreBackupSnapshot={handleRestoreBackupSnapshot}
      />

      {/* Main Body Layout */}
      <div className="flex-1 flex flex-col md:flex-row overflow-x-clip">
        {/* Sidebar + Mobile Drawer + Mobile Bottom Bar */}
        <Sidebar
          activeTab={activeTab}
          setActiveTab={navigateToTab}
          lowStockCount={lowStockCount}
          userRole={profile?.role}
          mobileDrawerOpen={mobileNavOpen}
          onOpenMobileDrawer={() => setMobileNavOpen(true)}
          onCloseMobileDrawer={() => setMobileNavOpen(false)}
        />

        {/* Content Area */}
        <main
          className={`theme-main flex-1 min-w-0 pb-24 md:pb-16 ${
            settings.displayDensity === 'compact' ? 'p-2.5 sm:p-4 md:p-5 pb-24 md:pb-16' : 'p-3 sm:p-5 md:p-7 pb-24 md:pb-16'
          } overflow-y-auto overflow-x-hidden print:p-0 print:bg-none print:bg-white print:overflow-visible`}
        >
          {profile?.role === 'viewer' && (
            <div className="no-print max-w-[1440px] mx-auto mb-4 p-3 rounded-xl bg-sky-500/15 border border-sky-500/35 text-sky-300 text-xs font-bold flex items-center gap-2">
              <Eye className="w-4 h-4 shrink-0" />
              <span>وضع المشاهدة فقط (Viewer) — يمكنك استعراض البيانات والتقارير دون إجراء تعديلات.</span>
            </div>
          )}

          {activeSyncError && (
            <div className="no-print max-w-[1440px] mx-auto mb-4 p-3.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-200 text-xs flex items-start justify-between gap-3">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <div>
                  <strong>تنبيه المزامنة: </strong>
                  {activeSyncError}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setErpSyncError(null);
                  clearSettingsSyncError();
                }}
                className="text-red-300 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          <MotionConfig reducedMotion="user">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="max-w-[1440px] mx-auto print:max-w-none print:m-0 print:!transform-none print:!opacity-100"
              >
                {routeBlockedReason ? (
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center max-w-lg mx-auto space-y-4">
                    <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center mx-auto">
                      <ShieldAlert className="w-6 h-6 text-red-400" />
                    </div>
                    <h2 className="text-lg font-bold text-white">صلاحية غير كافية لهذه الصفحة</h2>
                    <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                      {routeBlockedReason}
                    </p>
                    <button
                      type="button"
                      onClick={() => navigateToTab('dashboard')}
                      className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs inline-flex items-center gap-1.5"
                    >
                      <ArrowRight className="w-4 h-4" />
                      <span>العودة للوحة القيادة الرئيسية</span>
                    </button>
                  </div>
                ) : (
                  <Suspense
                    fallback={
                      <div className="flex flex-col items-center justify-center py-20 gap-3 text-slate-400">
                        <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
                        <span className="text-xs font-bold">
                          {uiLang === 'en' ? 'Loading module...' : 'جاري تحميل القسم...'}
                        </span>
                      </div>
                    }
                  >
                    {activeTab === 'dashboard' && (
                      <DashboardView
                        projects={projects}
                        products={products}
                        invoices={invoices}
                        clients={clients}
                        suppliers={suppliers}
                        checks={checks}
                        tickets={tickets}
                        payrolls={payrolls}
                        partners={partners}
                        partnerMovements={partnerMovements}
                        expenses={expenses}
                        dailySales={dailySales}
                        savedContracts={savedContracts}
                        savedQuotations={quotations}
                        catalog={contractCatalog}
                        expiringBatteryWarranties={expiringBatteryWarranties}
                        expiringContracts={expiringContractsWithin30Days}
                        dailyGoals={dailyGoals}
                        onAddDailyGoal={handleAddDailyGoal}
                        onToggleDailyGoalStatus={handleToggleDailyGoalStatus}
                        onDeleteDailyGoal={handleDeleteDailyGoal}
                        onNavigateTab={navigateToTab}
                      />
                    )}
                    {activeTab === 'contracts' && (
                      <ContractsView
                        clients={clients}
                        products={products}
                        solarSystems={solarSystems}
                        catalog={contractCatalog}
                        onCatalogChange={updateContractCatalog}
                        suppliersDirectory={suppliersDirectory}
                        initialSubTab={contractsSubTab}
                        navNonce={navNonce}
                        savedContracts={savedContracts}
                        onSaveContract={handleSaveContract}
                        onDeleteSavedContract={handleDeleteSavedContract}
                        onCancelContractWithReversal={handleCancelContractWithReversal}
                        contractAttachments={contractAttachments}
                        projects={projects}
                        invoices={invoices}
                        reservedByProductId={reservedByProductId}
                        onAddContractAttachment={handleAddContractAttachment}
                        onDeleteContractAttachment={handleDeleteContractAttachment}
                        savedQuotations={quotations}
                        onSaveQuotation={handleSaveQuotation}
                        onDeleteQuotation={handleDeleteQuotation}
                        wizardTemplates={wizardTemplates}
                        onSaveWizardTemplate={handleSaveWizardTemplate}
                        onDeleteWizardTemplate={handleDeleteWizardTemplate}
                        onRegisterProjectFromContract={(newProj) => {
                          handleAddProject(newProj);
                        }}
                        onConvertContractToPipeline={handleConvertContractToPipeline}
                        onAddSupplierWithDirectory={handleAddSupplierWithDirectory}
                        onAddClient={handleAddClient}
                        onUpdateClient={handleUpdateClient}
                        incomingQuotationDraft={pendingQuotationDraft}
                        onClearQuotationDraft={() => setPendingQuotationDraft(null)}
                        energySettings={energySettings}
                        onAppendAuditLog={(entry) => appendAuditLogs([entry])}
                        initialFocusQuoteId={focusQuotationId}
                        onClearFocusQuoteId={() => setFocusQuotationId(null)}
                      />
                    )}
                    {activeTab === 'suppliers' && (
                      <UnifiedSuppliersView
                        suppliers={suppliers}
                        products={products}
                        catalog={contractCatalog}
                        suppliersDirectory={suppliersDirectory}
                        currency={settings.officialCurrency}
                        onAddSupplier={handleAddSupplierWithDirectory}
                        onUpdateSupplier={handleUpdateSupplierWithDirectory}
                        onDeleteSupplier={handleDeleteSupplier}
                        onAddTransaction={handleAddSupplierTransaction}
                        onSupplierOperation={handleSupplierOperation}
                        onAddOrLinkGoodToSupplier={handleAddOrLinkGoodToSupplier}
                        onUpdateGoodSupplierTerms={handleUpdateGoodSupplierTerms}
                        onRemoveGoodFromSupplier={handleRemoveGoodFromSupplier}
                        onViewSupplierProducts={(sup) => {
                          navigateToTab('inventory');
                          setInventorySupplierFilter(sup.companyName || sup.name);
                        }}
                        onAddProductForSupplier={(sup) => {
                          setInventoryPreselectSupplierForAdd(sup.companyName || sup.name);
                          navigateToTab('inventory');
                        }}
                      />
                    )}
                    {activeTab === 'projects' && (
                      <ProjectsView
                        projects={projects}
                        products={products}
                        clients={clients}
                        onAddProject={handleAddProject}
                        onUpdateProjectStatus={handleUpdateProjectStatus}
                        onUpdateProject={handleUpdateProject}
                        onToggleMilestoneStatus={handleToggleMilestoneStatus}
                        onDeleteProject={handleDeleteProject}
                        onDeleteProjectsBatch={handleDeleteProjectsBatch}
                      />
                    )}
                    {activeTab === 'inventory' && (
                      <InventoryView
                        products={products}
                        suppliers={suppliers}
                        projects={projects}
                        tickets={tickets}
                        savedContracts={savedContracts}
                        reservedByProductId={reservedByProductId}
                        auditLogs={auditLogs}
                        onAddProduct={handleAddProduct}
                        onUpdateProduct={handleUpdateProduct}
                        onDeleteProduct={handleDeleteProduct}
                        onUpdateStock={handleUpdateStock}
                        onUpdateSerials={handleUpdateSerials}
                        onAddMissingSupplier={handleAddSupplierWithDirectory}
                        onSyncMatahtCatalog={
                          canManageSuppliers ? () => runAllSupplierCatalogsSync(true) : undefined
                        }
                        initialOnlyLowStock={inventoryOnlyLowStock}
                        initialSupplierFilter={inventorySupplierFilter}
                        initialAddSupplierName={inventoryPreselectSupplierForAdd}
                        onConsumeAddSupplierIntent={() => setInventoryPreselectSupplierForAdd(null)}
                        navNonce={navNonce}
                      />
                    )}
                    {activeTab === 'clients' && (
                      <ClientsView
                        clients={clients}
                        invoices={invoices}
                        dailySales={dailySales}
                        projects={projects}
                        checks={checks}
                        savedContracts={savedContracts}
                        savedQuotations={quotations}
                        onAddClient={handleAddClient}
                        onUpdateClient={handleUpdateClient}
                      />
                    )}
                    {activeTab === 'sales' && (
                      <SalesHubView
                        dailySales={dailySales}
                        invoices={invoices}
                        checks={checks}
                        clients={clients}
                        suppliers={suppliers}
                        currencies={currencies}
                        onAddDailySale={handleAddDailySale}
                        onUpdateDailySale={handleUpdateDailySale}
                        onCancelDailySale={handleCancelDailySale}
                        onAddInvoice={handleAddInvoice}
                        onUpdateInvoice={handleUpdateInvoice}
                        onCancelInvoice={handleCancelInvoice}
                        onAddCheck={handleAddCheck}
                        onUpdateCheckStatus={handleUpdateCheckStatus}
                        onUpdateInvoiceStatus={handleUpdateInvoiceStatus}
                        initialSubTab={salesSubTab}
                        navNonce={navNonce}
                      />
                    )}
                    {activeTab === 'financials' && (
                      <AccountingHubView
                        journalEntries={journalEntries}
                        expenses={expenses}
                        payrolls={payrolls}
                        currencies={currencies}
                        partners={partners}
                        clients={clients}
                        suppliers={suppliers}
                        products={products}
                        dailySales={dailySales}
                        invoices={invoices}
                        checks={checks}
                        partnerMovements={partnerMovements}
                        onAddJournalEntry={handleAddJournalEntry}
                        onAddExpense={handleAddExpense}
                        onAddPayroll={handleAddPayroll}
                        onTogglePayrollStatus={handleTogglePayrollStatus}
                        onAddCurrency={handleAddCurrency}
                        onUpdateCurrency={handleUpdateCurrency}
                        initialSubTab={accountingSubTab}
                        navNonce={navNonce}
                      />
                    )}
                    {activeTab === 'solar-systems' && (
                      <SolarHubView
                        systems={solarSystems}
                        products={products}
                        onAddSystem={handleAddSolarSystem}
                        onUpdateSystem={handleUpdateSolarSystem}
                        onDeleteSystem={handleDeleteSolarSystem}
                        onUpdateProduct={handleUpdateProduct}
                        onAddProject={handleAddProject}
                        initialSubTab={solarSubTab}
                        navNonce={navNonce}
                        energySettings={energySettings}
                        onSaveEnergySettings={canAccessSettings ? handleSaveEnergySettings : undefined}
                        canManageEnergySettings={canAccessSettings}
                        onCreateQuotationDraft={handleCreateQuotationDraftFromSmartCenter}
                      />
                    )}
                    {activeTab === 'maintenance' && (
                      <MaintenanceView
                        tickets={tickets}
                        projects={projects}
                        products={products}
                        onAddTicket={handleAddTicket}
                        onUpdateStatus={handleUpdateTicketStatus}
                      />
                    )}
                    {activeTab === 'reports' && (
                      <ReportsPartnersHubView
                        invoices={invoices}
                        expenses={expenses}
                        dailySales={dailySales}
                        payrolls={payrolls}
                        partners={partners}
                        partnerMovements={partnerMovements}
                        journalEntries={journalEntries}
                        products={products}
                        clients={clients}
                        checks={checks}
                        currencies={currencies}
                        savedContracts={savedContracts}
                        savedQuotations={quotations}
                        catalog={contractCatalog}
                        onAddPartner={handleAddPartner}
                        onUpdatePartner={handleUpdatePartner}
                        onDeletePartner={handleDeletePartner}
                        onAddPartnerMovement={handleAddPartnerMovement}
                        onDeletePartnerMovement={handleDeletePartnerMovement}
                        onOpenQuotation={(quotationId) => {
                          setFocusQuotationId(quotationId);
                          navigateToTab('quote-builder');
                        }}
                        initialSubTab={reportsSubTab}
                        navNonce={navNonce}
                      />
                    )}
                    {activeTab === 'public-site' && (
                      <PublicSiteAdminView
                        products={products}
                        solarSystems={solarSystems}
                        projects={projects}
                        onAddProduct={handleAddProduct}
                        onUpdateProduct={handleUpdateProduct}
                        onDeleteProduct={handleDeleteProduct}
                        onAddSolarSystem={handleAddSolarSystem}
                        onUpdateSolarSystem={handleUpdateSolarSystem}
                        onDeleteSolarSystem={handleDeleteSolarSystem}
                        onAddProject={handleAddProject}
                        onUpdateProject={handleUpdateProject}
                        onDeleteProject={handleDeleteProject}
                        energySettings={energySettings}
                      />
                    )}
                    {activeTab === 'audit' && (
                      <AuditCenterView
                        logs={auditLogs}
                        products={products}
                        suppliers={suppliers}
                        canViewSecurityAuditLogs={canViewSecurityAuditLogs}
                      />
                    )}
                    {activeTab === 'users' && (
                      <UserManagementView onAuditLog={(entry) => appendAuditLogs([entry])} />
                    )}
                    {activeTab === 'settings' && (
                      <SettingsView
                        currentTheme={currentTheme}
                        onThemeChange={handleThemeChange}
                        onSyncCurrencyRates={handleSyncCurrencyRates}
                        onSyncPartnerFromManager={handleSyncPartnerFromManager}
                        onReseedMissingProducts={handleReseedMissingProducts}
                        onResetOperationalData={canDeleteRecords ? handleResetOperationalData : undefined}
                        backupSnapshot={erpBackupSnapshot}
                        onRestoreBackupSnapshot={handleRestoreBackupSnapshot}
                        energySettings={energySettings}
                        onSaveEnergySettings={handleSaveEnergySettings}
                        products={products}
                      />
                    )}
                  </Suspense>
                )}
              </motion.div>
            </AnimatePresence>
          </MotionConfig>
        </main>
      </div>

      {/* Floating Quick Actions Menu */}
      {canEditRecords && (
        <QuickActionsMenu
          products={products}
          clients={clients}
          partners={partners}
          dailySales={dailySales}
          invoices={invoices}
          onAddDailySale={handleAddDailySale}
          onAddExpense={handleAddExpense}
          onAddProject={handleAddProject}
          onAddJournalEntry={handleAddJournalEntry}
          onAddPartnerMovement={handleAddPartnerMovement}
          onNavigateTab={navigateToTab}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <SettingsProvider>
      <AppContent />
    </SettingsProvider>
  );
}
