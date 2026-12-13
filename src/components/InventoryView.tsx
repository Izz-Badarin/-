import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AuditLogRecord,
  ContractCurrencyCode,
  ContractSupplierDirectoryItem,
  ExcelImportPreviewResult,
  MaintenanceTicket,
  PricingMethod,
  Product,
  ProductConnectionType,
  ProductStockAvailability,
  ProductTechnicalSpecs,
  ProductVariant,
  Project,
  SavedContract,
  SmartSystemArchitecture,
  Supplier,
} from '../types';
import {
  Package,
  Plus,
  AlertTriangle,
  Search,
  Barcode,
  X,
  ShieldCheck,
  Truck,
  Trash2,
  Edit3,
  Globe,
  LayoutGrid,
  List,
  Loader2,
  CheckCircle2,
  SlidersHorizontal,
  Star,
  Eye,
  FileSpreadsheet,
  Upload,
  Download,
  History,
  RotateCcw,
  Copy,
  Ship,
} from 'lucide-react';
import { useAppSettings } from '../contexts/SettingsContext';
import { useAuth } from '../contexts/AuthContext';
import { getCategoryFallbackImage } from '../utils/productThumbnails';
import { isSvgFallbackImage } from '../utils/imageCompress';
import { autoFetchBestProductImage, ProductImageManager } from './ProductImageManager';
import { LandedCostCalculatorModal } from './inventory/LandedCostCalculatorModal';
import {
  computeReservedQtyByProductId,
  getProductAvailability,
} from '../services/inventoryReservation';
import { getEffectiveProductSpecs } from '../services/productSpecsMigration';
import {
  downloadProductsExcelTemplate,
  exportProductsCatalogToXlsx,
  parseAndValidateExcelBuffer,
} from '../utils/excelProductImport';
import {
  calculateProfitPercentageFromPrices,
  calculateSellingPriceFromPurchase,
  getDefaultProfitPercentageForCategory,
} from '../utils/pricingPolicy';
import {
  computeMarginPercent,
  computeMarkupPercent,
  computeSellingPriceFromCost,
  getCurrencyExchangeRateToIls,
  getEffectiveCompanyPricingSettings,
  getRolePricingPermissions,
  roundPricingMoney,
} from '../services/pricingEngine';
import { AUDIT_OPERATION_LABELS } from '../services/auditService';
import {
  MATAHT_ALSHAMS_PRODUCTS,
  MATAHT_ALSHAMS_SUPPLIER,
  SHAMS_ALMADA_PRODUCTS,
  SHAMS_ALMADA_SUPPLIER,
} from '../mockData';

interface InventoryViewProps {
  products: Product[];
  suppliers?: Supplier[];
  projects?: Project[];
  tickets?: MaintenanceTicket[];
  savedContracts?: SavedContract[];
  reservedByProductId?: Record<string, number>;
  auditLogs?: AuditLogRecord[];
  onAddProduct: (product: Product, meta?: { reason?: string; source?: 'manual' | 'excel_import' }) => void;
  onUpdateProduct?: (product: Product, meta?: { reason?: string; source?: 'manual' | 'excel_import' }) => void;
  onDeleteProduct?: (productId: string, reason?: string) => void;
  onUpdateStock: (productId: string, newQty: number, reason?: string) => void;
  onUpdateSerials?: (productId: string, serialNumbers: string[]) => void;
  onAddMissingSupplier?: (supplier: Supplier, dirItem: ContractSupplierDirectoryItem) => void;
  onSyncMatahtCatalog?: () => Promise<{ supplierAdded: boolean; productsAdded: number; error?: string }>;
  initialOnlyLowStock?: boolean;
  initialSupplierFilter?: string;
  initialAddSupplierName?: string | null;
  onConsumeAddSupplierIntent?: () => void;
  navNonce?: number;
}

const CATEGORY_LABELS: Record<Product['category'], string> = {
  panels: 'ألواح شمسية',
  inverters: 'عواكس (Inverters)',
  batteries: 'بطاريات تخزين',
  wind: 'طاقة الرياح',
  breakers: 'قواطع وحماية',
  cables: 'كابلات وموصلات',
  mounting: 'هياكل تثبيت',
  accessories: 'ملحقات وأدوات فحص',
};

const CONNECTION_TYPE_OPTIONS: Array<{ id: 'all' | ProductConnectionType; label: string }> = [
  { id: 'all', label: 'جميع الأنظمة' },
  { id: 'أون-جريد', label: 'أون-جريد (On-Grid)' },
  { id: 'أوف-جريد', label: 'أوف-جريد (Off-Grid)' },
  { id: 'هجين', label: 'هجين (Hybrid)' },
];

const STOCK_AVAILABILITY_OPTIONS: ProductStockAvailability[] = [
  'متوفر',
  'غير متوفر',
  'طلب مسبق',
];

function resolveConnectionType(prod: Pick<Product, 'connectionType'>): ProductConnectionType {
  return prod.connectionType || 'هجين';
}

function resolveStockAvailability(
  prod: Pick<Product, 'stockAvailability' | 'stockQty'>
): ProductStockAvailability {
  if (prod.stockAvailability) return prod.stockAvailability;
  return prod.stockQty > 0 ? 'متوفر' : 'غير متوفر';
}

function getStockAvailabilityBadgeClass(status: ProductStockAvailability): string {
  if (status === 'متوفر') {
    return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
  }
  if (status === 'طلب مسبق') {
    return 'bg-amber-500/15 text-amber-300 border-amber-500/35';
  }
  return 'bg-rose-500/15 text-rose-300 border-rose-500/35';
}

function getConnectionTypeBadgeClass(type: ProductConnectionType): string {
  if (type === 'أون-جريد') {
    return 'bg-sky-500/15 text-sky-300 border-sky-500/35';
  }
  if (type === 'أوف-جريد') {
    return 'bg-orange-500/15 text-orange-300 border-orange-500/35';
  }
  return 'bg-amber-500/15 text-amber-300 border-amber-500/35';
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  products,
  suppliers = [],
  projects = [],
  tickets = [],
  savedContracts = [],
  reservedByProductId,
  auditLogs = [],
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  onUpdateStock,
  onUpdateSerials,
  onAddMissingSupplier,
  onSyncMatahtCatalog,
  initialOnlyLowStock = false,
  initialSupplierFilter = 'all',
  initialAddSupplierName = null,
  onConsumeAddSupplierIntent,
  navNonce,
}) => {
  const { settings, currencySymbol, formatMoney, convertFromIls, convertToIls } = useAppSettings();
  const {
    profile,
    canEditProducts,
    canEditProductPrices,
    canEditBaseProfitRules,
    canDeleteProducts,
    canImportExcel,
    canResetStock,
  } = useAuth();
  const rolePricingPerms = getRolePricingPermissions(profile?.role, settings);
  const canViewFinancials = rolePricingPerms.canViewCostsAndProfit;
  const companyPricing = getEffectiveCompanyPricingSettings(settings);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedSupplierFilter, setSelectedSupplierFilter] = useState<string>(initialSupplierFilter || 'all');
  const [selectedConnectionType, setSelectedConnectionType] = useState<'all' | ProductConnectionType>('all');
  const [onlyLowStock, setOnlyLowStock] = useState<boolean>(Boolean(initialOnlyLowStock));
  const [filtersOpen, setFiltersOpen] = useState<boolean>(false);
  const [selectedBrand, setSelectedBrand] = useState<string>('all');
  const [activeStatusFilter, setActiveStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [stockTierFilter, setStockTierFilter] = useState<'all' | 'high' | 'low' | 'limited' | 'zero'>('all');
  const [priceMin, setPriceMin] = useState<string>('');
  const [priceMax, setPriceMax] = useState<string>('');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  useEffect(() => {
    setOnlyLowStock(Boolean(initialOnlyLowStock));
    if (initialOnlyLowStock) {
      setSelectedCategory('all');
    }
  }, [initialOnlyLowStock, navNonce]);

  useEffect(() => {
    if (initialSupplierFilter && initialSupplierFilter !== 'all') {
      setSelectedSupplierFilter(initialSupplierFilter);
      setFiltersOpen(true);
    } else if (initialSupplierFilter === 'all') {
      setSelectedSupplierFilter('all');
    }
  }, [initialSupplierFilter, navNonce]);

  const [isFormModalOpen, setIsFormModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [resetStockConfirmId, setResetStockConfirmId] = useState<string | null>(null);
  const [detailsModalProduct, setDetailsModalProduct] = useState<Product | null>(null);

  const [serialModalProduct, setSerialModalProduct] = useState<Product | null>(null);
  const [newSerialInput, setNewSerialInput] = useState('');
  const [serialError, setSerialError] = useState<string | null>(null);

  // Excel Import Modal State
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const [isExcelModalOpen, setIsExcelModalOpen] = useState(false);
  const [excelPreview, setExcelPreview] = useState<ExcelImportPreviewResult | null>(null);
  const [updateDuplicatesOnImport, setUpdateDuplicatesOnImport] = useState(true);
  const [autoCreateSuppliersOnImport, setAutoCreateSuppliersOnImport] = useState(true);
  const [excelImporting, setExcelImporting] = useState(false);
  const [excelFeedback, setExcelFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [editReason, setEditReason] = useState('');
  const [formValidationError, setFormValidationError] = useState<string | null>(null);

  const [isLandedCostModalOpen, setIsLandedCostModalOpen] = useState(false);

  const [bulkFetchStatus, setBulkFetchStatus] = useState<{
    running: boolean;
    done: number;
    total: number;
    message?: string;
  }>({ running: false, done: 0, total: 0 });
  const [mtsSyncing, setMtsSyncing] = useState(false);

  const hasMatahtSupplier = useMemo(() => {
    const hasSup = (target: typeof MATAHT_ALSHAMS_SUPPLIER) =>
      suppliers.some(
        (s) =>
          s.id === target.id ||
          s.name.trim() === target.name.trim() ||
          (s.companyName || '').trim() === target.name.trim()
      );
    return hasSup(MATAHT_ALSHAMS_SUPPLIER) && hasSup(SHAMS_ALMADA_SUPPLIER);
  }, [suppliers]);

  const missingMatahtCount = useMemo(() => {
    const existingIds = new Set(products.map((p) => p.id));
    const existingSkus = new Set(products.map((p) => (p.sku || '').trim().toLowerCase()).filter(Boolean));
    return [...MATAHT_ALSHAMS_PRODUCTS, ...SHAMS_ALMADA_PRODUCTS].filter(
      (p) => !existingIds.has(p.id) && !(p.sku && existingSkus.has(p.sku.trim().toLowerCase()))
    ).length;
  }, [products]);

  const defaultSupplierName =
    suppliers.find((s) => s.status !== 'archived')?.companyName ||
    suppliers.find((s) => s.status !== 'archived')?.name ||
    suppliers[0]?.name ||
    'ما تحت الشمس (التلاحمة)';

  const [formState, setFormState] = useState({
    name: '',
    nameEn: '',
    sku: '',
    barcode: '',
    category: 'panels' as Product['category'],
    subcategory: '',
    brand: '',
    model: '',
    specs: '',
    costPriceDisplay: 350,
    profitPercentage: 10,
    sellingPriceDisplay: 385,
    wholesalePriceDisplay: 0,
    minSellingPriceDisplay: 0,
    defaultDiscountPercent: 0,
    stockQty: 20,
    minLimit: 5,
    unit: 'قطعة',
    warranty: '12 سنة مصنعية + 25 سنة إنتاج',
    active: true,
    supplierName: defaultSupplierName,
    supplierPriceDisplay: 350,
    costCurrency: 'ILS' as ContractCurrencyCode,
    exchangeRateAtPurchase: 1,
    supplierPurchasePrice: 350,
    pricingRuleMethod: companyPricing.defaultMethod as PricingMethod,
    pricingRulePercent:
      companyPricing.defaultMethod === 'markup'
        ? companyPricing.defaultMarkupPercent
        : companyPricing.defaultMarginPercent,
    connectionType: 'هجين' as ProductConnectionType,
    stockAvailability: 'متوفر' as ProductStockAvailability,
    isPopular: false,
    imageUrl: '',
    thumbnailUrl: '' as string | undefined,
    galleryImages: [] as string[],
    variants: [] as ProductVariant[],
    technicalSpecs: {} as ProductTechnicalSpecs,
  });

  const effectiveReserved = useMemo(() => {
    if (reservedByProductId) return reservedByProductId;
    return computeReservedQtyByProductId(savedContracts, projects, [], products);
  }, [reservedByProductId, savedContracts, projects, products]);

  const supplierFilterOptions = useMemo(() => {
    const names = new Set<string>();
    suppliers.forEach((s) => {
      const n = (s.companyName || s.name || '').trim();
      if (n) names.add(n);
    });
    products.forEach((p) => {
      if (p.supplierName?.trim()) names.add(p.supplierName.trim());
    });
    return Array.from(names);
  }, [suppliers, products]);

  const brandChips = useMemo(() => {
    const preferred = ['Deye', 'Jinko', 'JA Solar', 'LVTOPSUN', 'Dyness', 'Pylontech'];
    const found = new Set<string>();
    products.forEach((p) => {
      if (p.brand?.trim()) found.add(p.brand.trim());
    });
    const sorted = Array.from(found).sort((a, b) => {
      const ia = preferred.findIndex((x) => x.toLowerCase() === a.toLowerCase());
      const ib = preferred.findIndex((x) => x.toLowerCase() === b.toLowerCase());
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });
    return sorted.slice(0, 12);
  }, [products]);

  const popularProducts = useMemo(() => {
    const starred = products.filter((p) => p.isPopular);
    if (starred.length > 0) return starred;
    return products.slice(0, 4);
  }, [products]);

  const categories = [
    { id: 'all', label: 'الكل' },
    { id: 'panels', label: '☀️ الألواح' },
    { id: 'inverters', label: '⚡ الانفيرترات' },
    { id: 'batteries', label: '🔋 البطاريات' },
    { id: 'breakers', label: '🛡️ الحمايات' },
    { id: 'mounting', label: '🔩 الهياكل' },
    { id: 'cables', label: '🔌 الكوابل' },
    { id: 'other', label: '📦 أخرى' },
  ];

  const filteredProducts = products.filter((p) => {
    if (activeStatusFilter === 'active' && p.active === false) return false;
    if (activeStatusFilter === 'inactive' && p.active !== false) return false;
    const tokens = searchTerm.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const haystack = `${p.name} ${p.nameEn || ''} ${p.brand} ${p.model} ${p.sku || ''} ${p.barcode || ''} ${p.subcategory || ''} ${p.specs || ''} ${p.supplierName}`.toLowerCase();
    const matchesSearch = tokens.length === 0 || tokens.every((tk) => haystack.includes(tk));
    const matchesCat =
      selectedCategory === 'all' ||
      (selectedCategory === 'other'
        ? p.category === 'wind' || p.category === 'accessories'
        : p.category === selectedCategory);
    const matchesSupplier =
      selectedSupplierFilter === 'all' ||
      p.supplierName.trim().toLowerCase().includes(selectedSupplierFilter.trim().toLowerCase()) ||
      selectedSupplierFilter.trim().toLowerCase().includes(p.supplierName.trim().toLowerCase());
    const matchesConnection =
      selectedConnectionType === 'all' || resolveConnectionType(p) === selectedConnectionType;
    const matchesBrand =
      selectedBrand === 'all' || p.brand.trim().toLowerCase() === selectedBrand.trim().toLowerCase();
    const avail = getProductAvailability(p, effectiveReserved);
    const matchesLow = !onlyLowStock || avail.availableQty <= p.minLimit;
    const matchesTier =
      stockTierFilter === 'all' ||
      (stockTierFilter === 'high' && avail.availableQty > 20) ||
      (stockTierFilter === 'low' && avail.availableQty >= 5 && avail.availableQty <= 20) ||
      (stockTierFilter === 'limited' && avail.availableQty >= 1 && avail.availableQty <= 4) ||
      (stockTierFilter === 'zero' && avail.availableQty === 0);
    const displaySell = convertFromIls(p.sellingPrice);
    const minP = priceMin.trim() !== '' ? Number(priceMin) : null;
    const maxP = priceMax.trim() !== '' ? Number(priceMax) : null;
    const matchesPrice =
      (minP === null || Number.isNaN(minP) || displaySell >= minP) &&
      (maxP === null || Number.isNaN(maxP) || displaySell <= maxP);

    return (
      matchesSearch &&
      matchesCat &&
      matchesSupplier &&
      matchesConnection &&
      matchesBrand &&
      matchesLow &&
      matchesTier &&
      matchesPrice
    );
  });

  const inventoryDashboardMetrics = useMemo(() => {
    let costValue = 0;
    let saleValue = 0;
    let availableCount = 0;
    let lowCount = 0;
    let limitedCount = 0;
    let zeroCount = 0;
    let reservedUnits = 0;

    for (const p of products) {
      const qty = Math.max(0, Number(p.stockQty) || 0);
      const buy = Number(p.supplierPrice || p.costPrice || 0);
      const sell = Number(p.sellingPrice || 0);
      costValue += buy * qty;
      saleValue += sell * qty;
      const av = getProductAvailability(p, effectiveReserved);
      reservedUnits += av.reservedQty;
      if (av.tier === 'available') availableCount += 1;
      else if (av.tier === 'low_stock') lowCount += 1;
      else if (av.tier === 'critical') limitedCount += 1;
      else zeroCount += 1;
    }

    return {
      costValue,
      saleValue,
      expectedProfit: Math.max(0, saleValue - costValue),
      availableCount,
      lowCount,
      limitedCount,
      zeroCount,
      reservedUnits,
    };
  }, [products, effectiveReserved]);

  const totalInventoryCostValue = inventoryDashboardMetrics.costValue;
  const lowStockCount = products.filter((p) => p.stockQty <= p.minLimit).length;

  const missingImagesList = products.filter(
    (p) => !p.imageUrl || isSvgFallbackImage(p.imageUrl)
  );

  const openAddModal = (forcedSupplierName?: string) => {
    setEditingProduct(null);
    setEditReason('');
    setFormValidationError(null);
    const initCat: Product['category'] = 'panels';
    const catRule = companyPricing.categoryRules[initCat];
    const initMethod: PricingMethod = catRule?.method || companyPricing.defaultMethod;
    const initProfit =
      typeof catRule?.percent === 'number'
        ? catRule.percent
        : getDefaultProfitPercentageForCategory(initCat);
    const initBuyIls = 350;
    const initBuyDisplay = convertFromIls(initBuyIls);
    const initSellDisplay = convertFromIls(
      computeSellingPriceFromCost(initBuyIls, initMethod, initProfit)
    );
    setFormState({
      name: '',
      nameEn: '',
      sku: '',
      barcode: '',
      category: initCat,
      subcategory: '',
      brand: '',
      model: '',
      specs: '',
      costPriceDisplay: initBuyDisplay,
      profitPercentage: initProfit,
      sellingPriceDisplay: initSellDisplay,
      wholesalePriceDisplay: 0,
      minSellingPriceDisplay: 0,
      defaultDiscountPercent: 0,
      stockQty: 20,
      minLimit: 5,
      unit: 'قطعة',
      warranty: '12 سنة مصنعية + 25 سنة إنتاج',
      active: true,
      supplierName: forcedSupplierName || defaultSupplierName,
      supplierPriceDisplay: initBuyDisplay,
      costCurrency: 'ILS',
      exchangeRateAtPurchase: 1,
      supplierPurchasePrice: initBuyIls,
      pricingRuleMethod: initMethod,
      pricingRulePercent: initProfit,
      connectionType: 'هجين',
      stockAvailability: 'متوفر',
      isPopular: false,
      imageUrl: '',
      thumbnailUrl: undefined,
      galleryImages: [],
      variants: [],
      technicalSpecs: { specVerificationStatus: 'unverified' },
    });
    setIsFormModalOpen(true);
  };

  useEffect(() => {
    if (initialAddSupplierName && canEditProducts) {
      openAddModal(initialAddSupplierName);
      onConsumeAddSupplierIntent?.();
    }
  }, [initialAddSupplierName, canEditProducts]);

  const openEditModal = (prod: Product) => {
    setEditingProduct(prod);
    setEditReason('');
    setFormValidationError(null);
    const buyIls = prod.supplierPrice || prod.costPrice;
    const buyDisplay = convertFromIls(buyIls);
    const sellDisplay = convertFromIls(prod.sellingPrice);
    const ruleMethod: PricingMethod = prod.pricingRuleMethod || companyPricing.defaultMethod;
    const resolvedProfit =
      typeof prod.pricingRulePercent === 'number'
        ? prod.pricingRulePercent
        : typeof prod.profitPercentage === 'number'
          ? prod.profitPercentage
          : ruleMethod === 'margin'
            ? computeMarginPercent(prod.sellingPrice, buyIls)
            : computeMarkupPercent(prod.sellingPrice, buyIls);
    const costCur: ContractCurrencyCode = prod.costCurrency || 'ILS';
    const fxPurchase =
      prod.exchangeRateAtPurchase && prod.exchangeRateAtPurchase > 0
        ? prod.exchangeRateAtPurchase
        : getCurrencyExchangeRateToIls(costCur, settings);
    setFormState({
      name: prod.name,
      nameEn: prod.nameEn || '',
      sku: prod.sku || '',
      barcode: prod.barcode || '',
      category: prod.category,
      subcategory: prod.subcategory || '',
      brand: prod.brand,
      model: prod.model,
      specs: prod.specs || '',
      costPriceDisplay: convertFromIls(prod.costPrice),
      profitPercentage: resolvedProfit,
      sellingPriceDisplay: sellDisplay,
      wholesalePriceDisplay: prod.wholesalePrice ? convertFromIls(prod.wholesalePrice) : 0,
      minSellingPriceDisplay: prod.minSellingPrice ? convertFromIls(prod.minSellingPrice) : 0,
      defaultDiscountPercent: prod.defaultDiscountPercent || 0,
      stockQty: prod.stockQty,
      minLimit: prod.minLimit,
      unit: prod.unit,
      warranty: prod.warranty || '5 سنوات',
      active: prod.active !== false,
      supplierName: prod.supplierName,
      supplierPriceDisplay: buyDisplay,
      costCurrency: costCur,
      exchangeRateAtPurchase: fxPurchase,
      supplierPurchasePrice:
        typeof prod.supplierPurchasePrice === 'number'
          ? prod.supplierPurchasePrice
          : roundPricingMoney(buyIls / Math.max(0.01, fxPurchase)),
      pricingRuleMethod: ruleMethod,
      pricingRulePercent: resolvedProfit,
      connectionType: resolveConnectionType(prod),
      stockAvailability: resolveStockAvailability(prod),
      isPopular: Boolean(prod.isPopular),
      imageUrl: prod.imageUrl || '',
      thumbnailUrl: prod.thumbnailUrl,
      galleryImages: Array.isArray(prod.galleryImages) ? prod.galleryImages : [],
      variants: Array.isArray(prod.variants) ? prod.variants : [],
      technicalSpecs: getEffectiveProductSpecs(prod),
    });
    setIsFormModalOpen(true);
  };

  const openDuplicateModal = (prod: Product) => {
    setEditingProduct(null);
    setEditReason('');
    setFormValidationError(null);
    const buyIls = prod.supplierPrice || prod.costPrice;
    const buyDisplay = convertFromIls(buyIls);
    const sellDisplay = convertFromIls(prod.sellingPrice);
    const ruleMethod: PricingMethod = prod.pricingRuleMethod || companyPricing.defaultMethod;
    const resolvedProfit =
      typeof prod.pricingRulePercent === 'number'
        ? prod.pricingRulePercent
        : typeof prod.profitPercentage === 'number'
          ? prod.profitPercentage
          : calculateProfitPercentageFromPrices(buyIls, prod.sellingPrice);
    const baseSku = (prod.sku || '').trim();
    const copySku = baseSku ? `${baseSku}-COPY-${String(products.length + 1).padStart(2, '0')}` : '';
    const costCur: ContractCurrencyCode = prod.costCurrency || 'ILS';
    const fxPurchase =
      prod.exchangeRateAtPurchase && prod.exchangeRateAtPurchase > 0
        ? prod.exchangeRateAtPurchase
        : getCurrencyExchangeRateToIls(costCur, settings);
    setFormState({
      name: `${prod.name} (نسخة)`,
      nameEn: prod.nameEn ? `${prod.nameEn} (Copy)` : '',
      sku: copySku,
      barcode: '',
      category: prod.category,
      subcategory: prod.subcategory || '',
      brand: prod.brand,
      model: prod.model,
      specs: prod.specs || '',
      costPriceDisplay: convertFromIls(prod.costPrice),
      profitPercentage: resolvedProfit,
      sellingPriceDisplay: sellDisplay,
      wholesalePriceDisplay: prod.wholesalePrice ? convertFromIls(prod.wholesalePrice) : 0,
      minSellingPriceDisplay: prod.minSellingPrice ? convertFromIls(prod.minSellingPrice) : 0,
      defaultDiscountPercent: prod.defaultDiscountPercent || 0,
      stockQty: prod.stockQty,
      minLimit: prod.minLimit,
      unit: prod.unit,
      warranty: prod.warranty || '5 سنوات',
      active: true,
      supplierName: prod.supplierName,
      supplierPriceDisplay: buyDisplay,
      costCurrency: costCur,
      exchangeRateAtPurchase: fxPurchase,
      supplierPurchasePrice:
        typeof prod.supplierPurchasePrice === 'number'
          ? prod.supplierPurchasePrice
          : roundPricingMoney(buyIls / Math.max(0.01, fxPurchase)),
      pricingRuleMethod: ruleMethod,
      pricingRulePercent: resolvedProfit,
      connectionType: resolveConnectionType(prod),
      stockAvailability: resolveStockAvailability(prod),
      isPopular: false,
      imageUrl: prod.imageUrl || '',
      thumbnailUrl: prod.thumbnailUrl,
      galleryImages: Array.isArray(prod.galleryImages) ? prod.galleryImages : [],
      variants: Array.isArray(prod.variants) ? prod.variants : [],
      technicalSpecs: getEffectiveProductSpecs(prod),
    });
    setIsFormModalOpen(true);
  };

  const handleBulkAutoFetchImages = async () => {
    if (!onUpdateProduct || bulkFetchStatus.running) return;
    const targets = missingImagesList.slice(0, 20);
    if (targets.length === 0) {
      setBulkFetchStatus({
        running: false,
        done: 0,
        total: 0,
        message: 'جميع المنتجات تمتلك صوراً مخصصة بالفعل.',
      });
      return;
    }

    setBulkFetchStatus({ running: true, done: 0, total: targets.length });
    let matchedCount = 0;

    for (let i = 0; i < targets.length; i += 1) {
      const prod = targets[i];
      const fetched = await autoFetchBestProductImage({
        name: prod.name,
        brand: prod.brand,
        model: prod.model,
        category: prod.category,
      });
      if (fetched.matchedOnline) {
        matchedCount += 1;
        const existingGallery = Array.isArray(prod.galleryImages)
          ? prod.galleryImages.filter((g) => !isSvgFallbackImage(g))
          : [];
        onUpdateProduct(
          {
            ...prod,
            imageUrl: fetched.imageUrl,
            thumbnailUrl: fetched.thumbnailUrl,
            galleryImages: Array.from(new Set([fetched.imageUrl, ...existingGallery])).slice(0, 6),
          },
          { reason: 'تحديث صورة المنتج تلقائياً' }
        );
      }
      setBulkFetchStatus({ running: true, done: i + 1, total: targets.length });
    }

    setBulkFetchStatus({
      running: false,
      done: targets.length,
      total: targets.length,
      message:
        matchedCount > 0
          ? `تم جلب وتحديث صور حقيقية لـ ${matchedCount} منتج تلقائياً من الإنترنت.`
          : 'لم تُعثر نتائج إنترنت جديدة؛ تبقى الصور الافتراضية الاحترافية للفئة فعّالة ويمكنك التوليد بالذكاء.',
    });
  };

  const didEditPriceOrStock = useMemo(() => {
    if (!editingProduct) return false;
    const nextBuyIls = convertToIls(Number(formState.supplierPriceDisplay));
    const nextSellIls = convertToIls(Number(formState.sellingPriceDisplay));
    const prevBuyIls = Number(editingProduct.supplierPrice || editingProduct.costPrice || 0);
    const prevSellIls = Number(editingProduct.sellingPrice || 0);
    const prevProfit =
      typeof editingProduct.profitPercentage === 'number'
        ? editingProduct.profitPercentage
        : calculateProfitPercentageFromPrices(prevBuyIls, prevSellIls);
    return (
      Math.abs(nextBuyIls - prevBuyIls) > 0.01 ||
      Math.abs(nextSellIls - prevSellIls) > 0.01 ||
      Math.abs(Number(formState.profitPercentage) - prevProfit) > 0.05 ||
      Number(formState.stockQty) !== Number(editingProduct.stockQty)
    );
  }, [editingProduct, formState.supplierPriceDisplay, formState.sellingPriceDisplay, formState.profitPercentage, formState.stockQty, convertToIls]);

  const handleSaveProduct = (e: React.FormEvent) => {
    e.preventDefault();
    setFormValidationError(null);

    if (!formState.name.trim() || !formState.brand.trim() || !formState.model.trim()) {
      setFormValidationError('يرجى تعبئة اسم الصنف والماركة والموديل كحقول إلزامية.');
      return;
    }

    const cleanSku = formState.sku.trim();
    if (cleanSku) {
      const duplicateSku = products.find(
        (p) =>
          p.id !== editingProduct?.id &&
          (p.sku || '').trim().toLowerCase() === cleanSku.toLowerCase()
      );
      if (duplicateSku) {
        setFormValidationError(`رمز الصنف (SKU: ${cleanSku}) مستخدم مسبقاً للمنتج «${duplicateSku.name}». يرجى إدخال رمز فريد.`);
        return;
      }
    }

    if (
      Number(formState.supplierPriceDisplay) < 0 ||
      Number(formState.sellingPriceDisplay) < 0 ||
      Number(formState.wholesalePriceDisplay) < 0 ||
      Number(formState.minSellingPriceDisplay) < 0 ||
      Number(formState.stockQty) < 0 ||
      Number(formState.minLimit) < 0
    ) {
      setFormValidationError('لا يُسمح بقيم سالبة في الأسعار أو الكميات أو حدود التنبيه.');
      return;
    }

    if (
      Number(formState.minSellingPriceDisplay) > 0 &&
      Number(formState.sellingPriceDisplay) < Number(formState.minSellingPriceDisplay)
    ) {
      setFormValidationError('سعر البيع الافتراضي أقل من الحد الأدنى المسموح للبيع.');
      return;
    }

    if (editingProduct && didEditPriceOrStock && !editReason.trim()) {
      setFormValidationError('يرجى إدخال سبب تعديل السعر أو الكمية في الحقل المخصص قبل الحفظ (إلزامي للتدقيق).');
      return;
    }

    const supplierPriceIls = convertToIls(Number(formState.supplierPriceDisplay));
    const costPriceIls = convertToIls(Number(formState.costPriceDisplay)) || supplierPriceIls;
    const sellingPriceIls = convertToIls(Number(formState.sellingPriceDisplay));
    const wholesalePriceIls =
      Number(formState.wholesalePriceDisplay) > 0
        ? convertToIls(Number(formState.wholesalePriceDisplay))
        : undefined;
    const minSellingPriceIls =
      Number(formState.minSellingPriceDisplay) > 0
        ? convertToIls(Number(formState.minSellingPriceDisplay))
        : undefined;
    const defaultDiscountPct = Math.max(0, Math.min(100, Number(formState.defaultDiscountPercent) || 0));
    const cleanVariants = Array.isArray(formState.variants)
      ? formState.variants.filter((v) => v.label.trim())
      : [];

    const matchedSup = suppliers.find(
      (s) =>
        s.name.trim().toLowerCase() === formState.supplierName.trim().toLowerCase() ||
        (s.companyName && s.companyName.trim().toLowerCase() === formState.supplierName.trim().toLowerCase())
    );
    const hasCustomPhoto = Boolean(formState.imageUrl.trim() && !isSvgFallbackImage(formState.imageUrl.trim()));
    const resolvedImg =
      formState.imageUrl.trim() ||
      getCategoryFallbackImage(formState.category, formState.brand || formState.name);
    const cleanGallery = Array.isArray(formState.galleryImages)
      ? formState.galleryImages.filter((g) => Boolean(g) && !isSvgFallbackImage(g)).slice(0, 6)
      : [];

    const recSellIls = computeSellingPriceFromCost(
      costPriceIls,
      formState.pricingRuleMethod,
      Number(formState.pricingRulePercent) || 0
    );

    let savedProduct: Product;
    if (editingProduct && onUpdateProduct) {
      savedProduct = {
        ...editingProduct,
        name: formState.name.trim(),
        nameEn: formState.nameEn.trim() || undefined,
        sku: cleanSku || undefined,
        barcode: formState.barcode.trim() || undefined,
        category: formState.category,
        subcategory: formState.subcategory.trim() || undefined,
        brand: formState.brand.trim(),
        model: formState.model.trim(),
        specs: formState.specs.trim() || undefined,
        costPrice: costPriceIls,
        supplierPrice: supplierPriceIls,
        supplierPurchasePrice: Number(formState.supplierPurchasePrice) || undefined,
        costCurrency: formState.costCurrency,
        exchangeRateAtPurchase: Number(formState.exchangeRateAtPurchase) || 1,
        pricingRuleMethod: formState.pricingRuleMethod,
        pricingRulePercent: Number(formState.pricingRulePercent) || 0,
        recommendedSellingPrice: recSellIls,
        standardSellingPrice: sellingPriceIls,
        profitPercentage: Number(formState.profitPercentage),
        sellingPrice: sellingPriceIls,
        wholesalePrice: wholesalePriceIls,
        minSellingPrice: minSellingPriceIls,
        defaultDiscountPercent: defaultDiscountPct > 0 ? defaultDiscountPct : undefined,
        stockQty: Number(formState.stockQty),
        minLimit: Number(formState.minLimit),
        unit: formState.unit.trim() || 'قطعة',
        warranty: formState.warranty.trim() || undefined,
        active: formState.active,
        supplierId: matchedSup?.id || editingProduct.supplierId,
        supplierName: formState.supplierName,
        connectionType: formState.connectionType,
        stockAvailability: Number(formState.stockQty) <= 0 ? 'غير متوفر' : formState.stockAvailability,
        isPopular: formState.isPopular,
        imageUrl: resolvedImg,
        thumbnailUrl: formState.thumbnailUrl || undefined,
        galleryImages: cleanGallery,
        variants: cleanVariants.length > 0 ? cleanVariants : undefined,
        technicalSpecs:
          formState.technicalSpecs && Object.keys(formState.technicalSpecs).length > 0
            ? { ...formState.technicalSpecs, specVerificationStatus: formState.technicalSpecs.specVerificationStatus || 'verified' }
            : undefined,
      };
      onUpdateProduct(savedProduct, { reason: editReason.trim() || 'تحديث بيانات المنتج' });
    } else {
      savedProduct = {
        id: `prod-${Date.now()}`,
        sku: cleanSku || undefined,
        name: formState.name.trim(),
        nameEn: formState.nameEn.trim() || undefined,
        barcode: formState.barcode.trim() || undefined,
        category: formState.category,
        subcategory: formState.subcategory.trim() || undefined,
        brand: formState.brand.trim(),
        model: formState.model.trim(),
        specs: formState.specs.trim() || undefined,
        costPrice: costPriceIls,
        supplierPrice: supplierPriceIls,
        supplierPurchasePrice: Number(formState.supplierPurchasePrice) || undefined,
        costCurrency: formState.costCurrency,
        exchangeRateAtPurchase: Number(formState.exchangeRateAtPurchase) || 1,
        pricingRuleMethod: formState.pricingRuleMethod,
        pricingRulePercent: Number(formState.pricingRulePercent) || 0,
        recommendedSellingPrice: recSellIls,
        standardSellingPrice: sellingPriceIls,
        profitPercentage: Number(formState.profitPercentage),
        sellingPrice: sellingPriceIls,
        wholesalePrice: wholesalePriceIls,
        minSellingPrice: minSellingPriceIls,
        defaultDiscountPercent: defaultDiscountPct > 0 ? defaultDiscountPct : undefined,
        stockQty: Number(formState.stockQty),
        minLimit: Number(formState.minLimit),
        unit: formState.unit.trim() || 'قطعة',
        warranty: formState.warranty.trim() || '5 سنوات',
        active: formState.active,
        serialNumbers: [`SN-${Math.floor(Math.random() * 89999 + 10000)}`],
        supplierId: matchedSup?.id,
        supplierName: formState.supplierName,
        connectionType: formState.connectionType,
        stockAvailability: Number(formState.stockQty) <= 0 ? 'غير متوفر' : formState.stockAvailability,
        isPopular: formState.isPopular,
        imageUrl: resolvedImg,
        thumbnailUrl: formState.thumbnailUrl || undefined,
        galleryImages: cleanGallery,
        variants: cleanVariants.length > 0 ? cleanVariants : undefined,
        technicalSpecs:
          formState.technicalSpecs && Object.keys(formState.technicalSpecs).length > 0
            ? { ...formState.technicalSpecs, specVerificationStatus: formState.technicalSpecs.specVerificationStatus || 'verified' }
            : undefined,
      };
      onAddProduct(savedProduct, { reason: 'إضافة صنف جديد للمستودع' });
    }
    setIsFormModalOpen(false);

    if (!hasCustomPhoto && onUpdateProduct) {
      void autoFetchBestProductImage({
        name: savedProduct.name,
        brand: savedProduct.brand,
        model: savedProduct.model,
        category: savedProduct.category,
      }).then((fetched) => {
        if (!fetched.matchedOnline) return;
        const nextGallery = Array.from(new Set([fetched.imageUrl, ...cleanGallery])).slice(0, 6);
        onUpdateProduct(
          {
            ...savedProduct,
            imageUrl: fetched.imageUrl,
            thumbnailUrl: fetched.thumbnailUrl,
            galleryImages: nextGallery,
          },
          { reason: 'تحديث صورة المنتج تلقائياً' }
        );
      });
    }
  };

  const handleExcelFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setExcelFeedback(null);
    const buffer = await file.arrayBuffer();
    const preview = parseAndValidateExcelBuffer(buffer, file.name, products, suppliers);
    setExcelPreview(preview);
  };

  const handleExecuteExcelImport = () => {
    if (!excelPreview || !excelPreview.canExecute || excelImporting) return;
    setExcelImporting(true);
    setExcelFeedback(null);

    try {
      const supplierIdMap = new Map<string, string>();
      suppliers.forEach((s) => {
        if (s.name?.trim()) supplierIdMap.set(s.name.trim().toLowerCase(), s.id);
        if (s.companyName?.trim()) supplierIdMap.set(s.companyName.trim().toLowerCase(), s.id);
      });

      if (autoCreateSuppliersOnImport && excelPreview.missingSupplierNames.length > 0 && onAddMissingSupplier) {
        excelPreview.missingSupplierNames.forEach((supName, idx) => {
          const clean = supName.trim();
          if (!clean || supplierIdMap.has(clean.toLowerCase())) return;
          const supId = `sup-xl-${Date.now()}-${idx}`;
          const newSup: Supplier = {
            id: supId,
            name: clean,
            companyName: clean,
            contactPerson: 'الإدارة',
            phone: '',
            email: '',
            country: 'فلسطين',
            address: 'فلسطين',
            status: 'active',
            paymentTerm: 'credit',
            paymentDays: 30,
            balance: 0,
            transactions: [],
          };
          const dirItem: ContractSupplierDirectoryItem = {
            id: supId,
            name: clean,
            companyName: clean,
            contactPerson: 'الإدارة',
            phone: '',
            term: 'credit',
            days: 30,
          };
          onAddMissingSupplier(newSup, dirItem);
          supplierIdMap.set(clean.toLowerCase(), supId);
        });
      }

      let createdCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;

      excelPreview.rows.forEach((row, idx) => {
        if (row.errors.length > 0) {
          skippedCount += 1;
          return;
        }
        const resolvedSupId =
          row.supplierId || supplierIdMap.get(row.supplierName.trim().toLowerCase());

        if (row.isDuplicate && row.existingProductId) {
          if (!updateDuplicatesOnImport || !onUpdateProduct) {
            skippedCount += 1;
            return;
          }
          const existing = products.find((p) => p.id === row.existingProductId);
          if (!existing) {
            skippedCount += 1;
            return;
          }
          onUpdateProduct(
            {
              ...existing,
              name: row.productName,
              nameEn: row.productNameEn || existing.nameEn,
              sku: row.sku || existing.sku,
              barcode: row.barcode || existing.barcode,
              category: row.category,
              subcategory: row.subcategory || existing.subcategory,
              brand: row.brand,
              model: row.model,
              unit: row.unit || existing.unit,
              supplierId: resolvedSupId || existing.supplierId,
              supplierName: row.supplierName,
              costPrice: row.purchasePrice,
              supplierPrice: row.purchasePrice,
              profitPercentage: row.profitPercentage,
              sellingPrice: row.sellingPrice,
              wholesalePrice: row.wholesalePrice ?? existing.wholesalePrice,
              minSellingPrice: row.minSellingPrice ?? existing.minSellingPrice,
              stockQty: row.quantity > 0 ? row.quantity : existing.stockQty,
              warranty: row.warranty || existing.warranty,
              active: true,
            },
            {
              reason: `تحديث عبر استيراد Excel (${excelPreview.fileName})`,
              source: 'excel_import',
            }
          );
          updatedCount += 1;
          return;
        }

        const newProd: Product = {
          id: `prod-xl-${Date.now()}-${idx}`,
          sku: row.sku || undefined,
          barcode: row.barcode || undefined,
          name: row.productName,
          nameEn: row.productNameEn || undefined,
          category: row.category,
          subcategory: row.subcategory || undefined,
          brand: row.brand,
          model: row.model,
          supplierId: resolvedSupId,
          supplierName: row.supplierName,
          costPrice: row.purchasePrice,
          supplierPrice: row.purchasePrice,
          profitPercentage: row.profitPercentage,
          sellingPrice: row.sellingPrice,
          wholesalePrice: row.wholesalePrice,
          minSellingPrice: row.minSellingPrice,
          stockQty: row.quantity > 0 ? row.quantity : 20,
          minLimit: 5,
          unit: row.unit || 'قطعة',
          warranty: row.warranty || '5 سنوات',
          active: true,
          serialNumbers: [],
          connectionType: row.category === 'panels' || row.category === 'inverters' || row.category === 'batteries' ? 'هجين' : undefined,
          stockAvailability: (row.quantity > 0 ? row.quantity : 20) > 0 ? 'متوفر' : 'غير متوفر',
          imageUrl: getCategoryFallbackImage(row.category, row.brand || row.productName),
        };
        onAddProduct(newProd, {
          reason: `استيراد Excel (${excelPreview.fileName})`,
          source: 'excel_import',
        });
        createdCount += 1;
      });

      setExcelFeedback({
        type: 'ok',
        text: `تمت معالجة ملف Excel بنجاح: إضافة ${createdCount} صنف، تحديث ${updatedCount} صنف، وتجاهل ${skippedCount}.`,
      });
    } finally {
      setExcelImporting(false);
    }
  };

  const handleAddSerial = (e: React.FormEvent) => {
    e.preventDefault();
    if (!serialModalProduct || !newSerialInput.trim()) return;
    const trimmed = newSerialInput.trim();
    if (serialModalProduct.serialNumbers.includes(trimmed)) {
      setSerialError('هذا الرقم التسلسلي مسجل مسبقاً لهذا الصنف.');
      return;
    }
    setSerialError(null);
    const updatedSerials = [...serialModalProduct.serialNumbers, trimmed];
    onUpdateSerials?.(serialModalProduct.id, updatedSerials);
    setSerialModalProduct({ ...serialModalProduct, serialNumbers: updatedSerials });
    setNewSerialInput('');
  };

  const handleRemoveSerial = (serialToRemove: string) => {
    if (!serialModalProduct) return;
    const updatedSerials = serialModalProduct.serialNumbers.filter((s) => s !== serialToRemove);
    onUpdateSerials?.(serialModalProduct.id, updatedSerials);
    setSerialModalProduct({ ...serialModalProduct, serialNumbers: updatedSerials });
  };

  // Price warnings in form
  const formSupplierVal = Number(formState.supplierPriceDisplay);
  const formSellingVal = Number(formState.sellingPriceDisplay);
  const formPriceWarnings: string[] = [];
  if (settings.showPriceWarnings) {
    if (formSellingVal <= 0 || formSupplierVal < 0) {
      formPriceWarnings.push('تنبيه سعري: سعر البيع صفر أو سالب — تأكد من صحة التسعير قبل الاعتماد.');
    } else if (formSellingVal < formSupplierVal) {
      formPriceWarnings.push('تنبيه سعري: سعر البيع أقل من سعر الشراء/التوريد (بيع بخسارة).');
    } else if (formSupplierVal > 0 && formSellingVal > formSupplierVal * 3) {
      formPriceWarnings.push('تنبيه سعري: هامش الربح يتجاوز 200% عن سعر التوريد — يرجى المراجعة.');
    }
    if (Number(formState.stockQty) < 0) {
      formPriceWarnings.push('تنبيه كمية: الكمية المدخلة سالبة.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-slate-900 p-5 rounded-2xl border border-slate-800 shadow-lg">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Package className="w-6 h-6 text-amber-400" />
            إدارة المستودع والمخزون والكتالوج المصوّر ({products.length} صنف)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            شامل لألواح الطاقة، العواكس، البطاريات، الرياح، القواطع، الكابلات، الهياكل، وأدوات الفحص — مع صور ذكية وتتبع السيريال نمبر.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canViewFinancials && (
            <div className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs">
              <span className="text-slate-400">قيمة المخزون (التكلفة): </span>
              <span className="font-mono font-bold text-emerald-400 tabular-nums">{formatMoney(totalInventoryCostValue)}</span>
            </div>
          )}
          {canViewFinancials && canEditProductPrices && onUpdateProduct && products.length > 0 && (
            <button
              type="button"
              onClick={() => setIsLandedCostModalOpen(true)}
              className="px-3.5 py-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 font-bold text-xs transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <Ship className="w-4 h-4" />
              <span>حاسبة الاستيراد (Landed Cost)</span>
            </button>
          )}
          {onSyncMatahtCatalog && (!hasMatahtSupplier || missingMatahtCount > 0) && (
            <button
              type="button"
              disabled={mtsSyncing}
              onClick={async () => {
                setMtsSyncing(true);
                try {
                  await onSyncMatahtCatalog();
                } finally {
                  setMtsSyncing(false);
                }
              }}
              className="px-3.5 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 font-bold text-xs transition flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
            >
              {mtsSyncing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RotateCcw className="w-4 h-4" />
              )}
              <span>
                {mtsSyncing
                  ? 'جاري المزامنة...'
                  : `مزامنة كتالوجات الموردين (${missingMatahtCount > 0 ? missingMatahtCount : 1})`}
              </span>
            </button>
          )}
          {canEditProducts && onUpdateProduct && missingImagesList.length > 0 && (
            <button
              type="button"
              disabled={bulkFetchStatus.running}
              onClick={handleBulkAutoFetchImages}
              className="px-3.5 py-2.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 font-bold text-xs transition flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
            >
              {bulkFetchStatus.running ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Globe className="w-4 h-4" />
              )}
              {bulkFetchStatus.running
                ? `جاري جلب الصور (${bulkFetchStatus.done}/${bulkFetchStatus.total})...`
                : `جلب صور تلقائية (${missingImagesList.length})`}
            </button>
          )}
          {products.length > 0 && (
            <button
              type="button"
              onClick={() => exportProductsCatalogToXlsx(filteredProducts.length > 0 ? filteredProducts : products)}
              className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-xs transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>تصدير Excel ({filteredProducts.length})</span>
            </button>
          )}
          {canImportExcel && (
            <button
              type="button"
              onClick={() => {
                setExcelFeedback(null);
                setIsExcelModalOpen(true);
              }}
              className="px-3.5 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 font-bold text-xs transition flex items-center gap-1.5 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>استيراد Excel</span>
            </button>
          )}
          {canEditProducts && (
            <button
              type="button"
              onClick={() => openAddModal()}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-bold text-sm shadow-lg shadow-amber-500/20 hover:from-amber-400 hover:to-amber-500 transition flex items-center gap-2 whitespace-nowrap"
            >
              <Plus className="w-5 h-5" />
              إضافة صنف جديد
            </button>
          )}
        </div>
      </div>

      {/* Inventory Analytics Dashboard Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3">
          <span className="text-[11px] text-slate-400 block">إجمالي الأصناف</span>
          <strong className="text-lg font-black text-white font-mono tabular-nums">{products.length}</strong>
        </div>
        <div className="bg-slate-900/90 border border-emerald-500/25 rounded-2xl p-3">
          <span className="text-[11px] text-emerald-300 block">متوفر (+20)</span>
          <strong className="text-lg font-black text-emerald-400 font-mono tabular-nums">
            {inventoryDashboardMetrics.availableCount}
          </strong>
        </div>
        <div className="bg-slate-900/90 border border-amber-500/25 rounded-2xl p-3">
          <span className="text-[11px] text-amber-300 block">منخفض / محدود</span>
          <strong className="text-lg font-black text-amber-400 font-mono tabular-nums">
            {inventoryDashboardMetrics.lowCount + inventoryDashboardMetrics.limitedCount}
          </strong>
        </div>
        <div className="bg-slate-900/90 border border-rose-500/25 rounded-2xl p-3">
          <span className="text-[11px] text-rose-300 block">غير متوفر (0)</span>
          <strong className="text-lg font-black text-rose-400 font-mono tabular-nums">
            {inventoryDashboardMetrics.zeroCount}
          </strong>
        </div>
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3">
          <span className="text-[11px] text-slate-400 block">محجوز للعقود</span>
          <strong className="text-lg font-black text-sky-400 font-mono tabular-nums">
            {inventoryDashboardMetrics.reservedUnits} قطعة
          </strong>
        </div>
        <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-3">
          <span className="text-[11px] text-slate-400 block">قيمة البيع المتوقعة</span>
          <strong className="text-base font-black text-emerald-400 font-mono tabular-nums">
            {formatMoney(inventoryDashboardMetrics.saleValue)}
          </strong>
        </div>
        {canViewFinancials && (
          <div className="bg-slate-900/90 border border-amber-500/25 rounded-2xl p-3">
            <span className="text-[11px] text-amber-300 block">الربح المتوقع</span>
            <strong className="text-base font-black text-amber-400 font-mono tabular-nums">
              {formatMoney(inventoryDashboardMetrics.expectedProfit)}
            </strong>
          </div>
        )}
      </div>

      {bulkFetchStatus.message && (
        <div className="bg-sky-500/10 border border-sky-500/35 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-sky-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" />
            <span>{bulkFetchStatus.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBulkFetchStatus((s) => ({ ...s, message: undefined }))}
            className="text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filters, Search, Category Tabs, Expandable Filter Drawer & Popular Strip */}
      <div className="flex flex-col gap-3 bg-slate-900/80 p-4 rounded-2xl border border-slate-800">
        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
          <div className="relative flex-1 max-w-xl">
            <Search className="absolute right-3.5 top-2.5 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="🔍 ابحث بالاسم أو الموديل أو القدرة..."
              className="w-full bg-slate-950 text-white text-xs rounded-xl pr-10 pl-4 py-2 border border-slate-700 focus:outline-none focus:ring-1 focus:ring-amber-400"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setFiltersOpen((prev) => !prev)}
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 ${
                filtersOpen || selectedBrand !== 'all' || selectedSupplierFilter !== 'all' || stockTierFilter !== 'all' || priceMin || priceMax || selectedConnectionType !== 'all'
                  ? 'bg-sky-500/20 border-sky-500/45 text-sky-300'
                  : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-500'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>فلاتر متقدمة</span>
            </button>

            <button
              type="button"
              onClick={() => setOnlyLowStock((prev) => !prev)}
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 ${
                onlyLowStock
                  ? 'bg-red-500/20 border-red-500/50 text-red-300'
                  : 'bg-slate-950 border-slate-700 text-slate-300 hover:border-slate-500'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
              نواقص المخزون ({lowStockCount})
            </button>

            <select
              value={activeStatusFilter}
              onChange={(e) => setActiveStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
              className="bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-slate-200 font-bold focus:outline-none"
            >
              <option value="all">الحالة: الكل</option>
              <option value="active">النشطة فقط</option>
              <option value="inactive">الموقوفة فقط</option>
            </select>

            <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition ${
                  viewMode === 'grid' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
                title="عرض البطاقات بالصور"
              >
                <LayoutGrid className="w-3.5 h-3.5" /> بطاقات
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition ${
                  viewMode === 'table' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
                title="عرض الجدول"
              >
                <List className="w-3.5 h-3.5" /> جدول
              </button>
            </div>
          </div>
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-800/80">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium transition ${
                selectedCategory === cat.id
                  ? 'bg-amber-500 text-slate-950 font-bold shadow-md shadow-amber-500/20'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        {/* Expandable Filter Panel */}
        {filtersOpen && (
          <div className="pt-3 border-t border-slate-800 space-y-3 text-xs bg-slate-950/50 rounded-xl p-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-center">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold text-slate-400">الماركة (Brand):</span>
                <button
                  type="button"
                  onClick={() => setSelectedBrand('all')}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${
                    selectedBrand === 'all'
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                  }`}
                >
                  الكل
                </button>
                {brandChips.map((br) => (
                  <button
                    key={br}
                    type="button"
                    onClick={() => setSelectedBrand(br)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${
                      selectedBrand.toLowerCase() === br.toLowerCase()
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-900 border-slate-700 text-slate-300 hover:text-white'
                    }`}
                  >
                    {br}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-400 shrink-0">المورد:</span>
                <select
                  value={selectedSupplierFilter}
                  onChange={(e) => setSelectedSupplierFilter(e.target.value)}
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white text-xs"
                >
                  <option value="all">جميع الموردين</option>
                  {supplierFilterOptions.map((sn) => (
                    <option key={sn} value={sn}>
                      {sn}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">حالة المخزون المتاح للبيع:</label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'all' as const, label: 'الكل' },
                    { id: 'high' as const, label: 'متوفر (>20)' },
                    { id: 'low' as const, label: 'منخفض (5-20)' },
                    { id: 'limited' as const, label: 'محدود (1-4)' },
                    { id: 'zero' as const, label: 'نفذ (0)' },
                  ].map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setStockTierFilter(st.id)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                        stockTierFilter === st.id
                          ? 'bg-emerald-500/20 border-emerald-500 text-emerald-300'
                          : 'bg-slate-900 border-slate-800 text-slate-300'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">نوع النظام:</label>
                <div className="flex flex-wrap gap-1.5">
                  {CONNECTION_TYPE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectedConnectionType(opt.id)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition ${
                        selectedConnectionType === opt.id
                          ? 'bg-sky-500 text-slate-950 border-sky-400'
                          : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  نطاق سعر البيع ({currencySymbol}):
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    placeholder="من"
                    value={priceMin}
                    onChange={(e) => setPriceMin(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono"
                  />
                  <span className="text-slate-500">—</span>
                  <input
                    type="number"
                    min={0}
                    placeholder="إلى"
                    value={priceMax}
                    onChange={(e) => setPriceMax(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-white font-mono"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Popular Products Strip */}
      {popularProducts.length > 0 && (
        <div className="bg-amber-500/5 border border-amber-500/25 rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-black text-amber-300 flex items-center gap-1.5">
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              ⭐ الأكثر استخداماً
            </span>
            <span className="text-[11px] text-slate-400">اضغط على أي صنف لاستعراض تفاصيله وحجوزاته</span>
          </div>
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {popularProducts.map((pop) => {
              const av = getProductAvailability(pop, effectiveReserved);
              return (
                <button
                  key={`inv-pop-${pop.id}`}
                  type="button"
                  onClick={() => setDetailsModalProduct(pop)}
                  className="shrink-0 min-w-[200px] max-w-[230px] text-right p-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/45 transition space-y-1"
                >
                  <div className="font-bold text-white text-xs truncate">{pop.name}</div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono font-bold text-emerald-400 tabular-nums">
                      {formatMoney(pop.sellingPrice)}
                    </span>
                    <span className={`font-mono tabular-nums ${av.availableQty === 0 ? 'text-rose-400' : 'text-slate-300'}`}>
                      متاح: {av.availableQty}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {onlyLowStock && (
        <div className="bg-red-500/10 border border-red-500/35 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-red-300">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>
              يتم الآن عرض أصناف المخزون الحرجة فقط (المتاح أقل من أو يساوي حد التنبيه: {filteredProducts.length} صنف)
            </span>
          </div>
          <button
            type="button"
            onClick={() => setOnlyLowStock(false)}
            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-red-500/40 text-red-200 text-xs font-bold transition"
          >
            عرض جميع أصناف المستودع ({products.length})
          </button>
        </div>
      )}

      {/* Product Grid or Table */}
      {viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredProducts.map((prod) => {
            const avail = getProductAvailability(prod, effectiveReserved);
            const isLow = avail.availableQty <= prod.minLimit;
            const fallbackThumb = getCategoryFallbackImage(prod.category, prod.brand || prod.name);
            const imgSrc = prod.thumbnailUrl || prod.imageUrl || fallbackThumb;
            const galleryCount = Array.isArray(prod.galleryImages) ? prod.galleryImages.length : 0;
            const isBelowCost = settings.showPriceWarnings && prod.sellingPrice < (prod.supplierPrice || prod.costPrice);

            return (
              <div
                key={prod.id}
                className="bg-slate-900/90 rounded-2xl border border-slate-800 hover:border-amber-500/40 shadow-lg overflow-hidden flex flex-col justify-between transition"
              >
                <div>
                  <div className="relative h-36 bg-slate-950 border-b border-slate-800 overflow-hidden flex items-center justify-center">
                    <img
                      src={imgSrc}
                      alt={prod.name}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        if (e.currentTarget.src !== fallbackThumb) e.currentTarget.src = fallbackThumb;
                      }}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute top-2 right-2 text-[10px] font-bold px-2 py-0.5 rounded bg-slate-950/85 text-amber-400 border border-amber-500/30">
                      {CATEGORY_LABELS[prod.category] || prod.category}
                    </span>
                    {onUpdateProduct && (
                      <button
                        type="button"
                        onClick={() => onUpdateProduct({ ...prod, isPopular: !prod.isPopular })}
                        title={prod.isPopular ? 'إزالة من الأكثر استخداماً' : 'تثبيت في الأكثر استخداماً'}
                        className={`absolute top-2 left-2 p-1.5 rounded-lg bg-slate-950/85 border transition ${
                          prod.isPopular
                            ? 'border-amber-400 text-amber-400'
                            : 'border-slate-700 text-slate-400 hover:text-amber-300'
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${prod.isPopular ? 'fill-amber-400' : ''}`} />
                      </button>
                    )}
                    {galleryCount > 1 && (
                      <span className="absolute bottom-2 right-2 text-[10px] font-bold px-2 py-0.5 rounded bg-slate-950/85 text-sky-300 border border-sky-500/35">
                        +{galleryCount} صور
                      </span>
                    )}
                    {prod.sku && (
                      <span className="absolute bottom-2 left-2 text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-950/85 text-slate-300 border border-slate-700">
                        {prod.sku}
                      </span>
                    )}
                  </div>

                  <div className="p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${getConnectionTypeBadgeClass(
                          resolveConnectionType(prod)
                        )}`}
                      >
                        {resolveConnectionType(prod)}
                      </span>
                      <div className="flex items-center gap-1">
                        {prod.active === false && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md border bg-slate-800 border-slate-600 text-slate-400">
                            غير نشط
                          </span>
                        )}
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${avail.badgeClass}`}>
                          {avail.badgeText}
                        </span>
                      </div>
                    </div>
                    <h3 className="font-bold text-white text-sm leading-snug line-clamp-2">{prod.name}</h3>
                    <div className="text-[11px] text-slate-400 flex items-center justify-between gap-2">
                      <span>
                        {prod.brand} • {prod.model}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 flex items-center justify-between gap-2">
                      <span className="truncate flex items-center gap-1" title={prod.supplierName}>
                        <Truck className="w-3 h-3 text-amber-400 shrink-0" />
                        {prod.supplierName}
                      </span>
                      {prod.warranty && (
                        <span className="text-[10px] text-emerald-400 shrink-0">{prod.warranty}</span>
                      )}
                    </div>
                    {prod.specs && <p className="text-[11px] text-slate-400 line-clamp-2">{prod.specs}</p>}

                    {/* Warehouse Stock / Reserved / Available Breakdown */}
                    <div className="grid grid-cols-3 gap-1.5 text-center text-[10px] bg-slate-950/80 rounded-xl p-2 border border-slate-800">
                      <div>
                        <span className="text-slate-400 block">بالمستودع</span>
                        <strong className="font-mono text-white text-xs tabular-nums">{avail.stockQty}</strong>
                      </div>
                      <div>
                        <span className="text-amber-300 block">محجوز للعقود</span>
                        <strong className="font-mono text-amber-400 text-xs tabular-nums">{avail.reservedQty}</strong>
                      </div>
                      <div>
                        <span className="text-emerald-300 block">المتاح للبيع</span>
                        <strong
                          className={`font-mono text-xs tabular-nums ${
                            isLow ? 'text-rose-400' : 'text-emerald-400'
                          }`}
                        >
                          {avail.availableQty}
                        </strong>
                      </div>
                    </div>

                    <div className="bg-slate-950/70 rounded-xl p-2.5 border border-slate-800 space-y-1 text-xs">
                      {canViewFinancials && (
                        <div className="flex justify-between">
                          <span className="text-slate-400">شراء / التوريد:</span>
                          <span className="font-mono font-bold text-amber-400 tabular-nums">
                            {formatMoney(prod.supplierPrice || prod.costPrice)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <span className="text-slate-400">سعر البيع:</span>
                        <span className="font-mono font-bold text-emerald-400 tabular-nums">
                          {formatMoney(prod.sellingPrice)}
                        </span>
                      </div>
                      {canViewFinancials && (
                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-400">هامش الربح:</span>
                          <span className="font-mono font-bold text-sky-400 tabular-nums">
                            {typeof prod.profitPercentage === 'number'
                              ? prod.profitPercentage
                              : calculateProfitPercentageFromPrices(
                                  prod.supplierPrice || prod.costPrice,
                                  prod.sellingPrice
                                )}
                            %
                          </span>
                        </div>
                      )}
                      {canViewFinancials && isBelowCost && (
                        <div className="text-[10px] text-amber-400 flex items-center gap-1 pt-0.5">
                          <AlertTriangle className="w-3 h-3" /> البيع أقل من التوريد
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="px-4 pb-4 space-y-2">
                  <div className="flex items-center justify-between bg-slate-950/60 px-2.5 py-1.5 rounded-xl border border-slate-800">
                    <span className="text-[11px] text-slate-400">رصيد المستودع ({prod.unit}):</span>
                    <div className="flex items-center gap-1.5">
                      {canEditProducts && (
                        <button
                          type="button"
                          onClick={() => onUpdateStock(prod.id, Math.max(0, prod.stockQty - 1), 'خصم يدوي سريع من المخزون')}
                          className="min-w-[40px] min-h-[40px] md:min-w-[30px] md:min-h-[30px] rounded-lg bg-slate-800 text-slate-300 hover:bg-red-500 hover:text-white font-bold text-sm md:text-xs flex items-center justify-center"
                          aria-label="إنقاص المخزون"
                        >
                          -
                        </button>
                      )}
                      <span className={`text-xs font-mono font-bold tabular-nums px-1 ${isLow ? 'text-red-400' : 'text-white'}`}>
                        {prod.stockQty}
                      </span>
                      {canEditProducts && (
                        <button
                          type="button"
                          onClick={() => onUpdateStock(prod.id, prod.stockQty + 1, 'إضافة يدوية سريعة للمخزون')}
                          className="min-w-[40px] min-h-[40px] md:min-w-[30px] md:min-h-[30px] rounded-lg bg-slate-800 text-slate-300 hover:bg-emerald-500 hover:text-white font-bold text-sm md:text-xs flex items-center justify-center"
                          aria-label="زيادة المخزون"
                        >
                          +
                        </button>
                      )}
                      {canResetStock && prod.stockQty > 0 && (
                        resetStockConfirmId === prod.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateStock(prod.id, 0, 'تصفير رصيد الصنف بالمستودع');
                              setResetStockConfirmId(null);
                            }}
                            className="min-h-[36px] px-2 py-1 rounded bg-rose-600 text-white text-[10px] font-bold"
                          >
                            تصفير؟
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setResetStockConfirmId(prod.id)}
                            title="تصفير المخزون (Super Admin فقط)"
                            className="min-w-[36px] min-h-[36px] md:min-w-[30px] md:min-h-[30px] rounded-lg bg-slate-800 text-rose-400 hover:bg-rose-500/20 flex items-center justify-center"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDetailsModalProduct(prod)}
                      className="min-h-[40px] md:min-h-[34px] px-2.5 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300 hover:bg-sky-500/25 text-[11px] font-bold flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      تفاصيل
                    </button>
                    <button
                      type="button"
                      onClick={() => setSerialModalProduct(prod)}
                      className="flex-1 min-h-[40px] md:min-h-[34px] px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 hover:bg-amber-500/20 text-[11px] font-medium flex items-center justify-center gap-1"
                    >
                      <Barcode className="w-3.5 h-3.5" />
                      السيريال ({prod.serialNumbers?.length || 0})
                    </button>
                    {canEditProducts && onUpdateProduct && (
                      <button
                        type="button"
                        onClick={() => openEditModal(prod)}
                        className="min-w-[40px] min-h-[40px] md:min-w-[34px] md:min-h-[34px] rounded-lg bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 flex items-center justify-center"
                        title="تعديل الصنف والصورة والسعر"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                      </button>
                    )}
                    {canEditProducts && (
                      <button
                        type="button"
                        onClick={() => openDuplicateModal(prod)}
                        className="min-w-[40px] min-h-[40px] md:min-w-[34px] md:min-h-[34px] rounded-lg bg-slate-800 text-slate-300 hover:text-white hover:bg-slate-700 flex items-center justify-center"
                        title="نسخ الصنف كصنف جديد"
                      >
                        <Copy className="w-3.5 h-3.5 text-sky-400" />
                      </button>
                    )}
                    {canDeleteProducts && onDeleteProduct &&
                      (deleteConfirmId === prod.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            onDeleteProduct(prod.id, 'حذف الصنف من المستودع');
                            setDeleteConfirmId(null);
                          }}
                          className="min-h-[40px] md:min-h-[34px] px-2.5 py-1 rounded-lg bg-red-600 text-white text-[10px] font-bold"
                        >
                          تأكيد الحذف
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmId(prod.id)}
                          className="min-w-[40px] min-h-[40px] md:min-w-[34px] md:min-h-[34px] rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20 flex items-center justify-center"
                          title="حذف الصنف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-slate-900/90 rounded-2xl border border-slate-800 shadow-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm text-slate-300">
              <thead className="text-xs text-slate-400 bg-slate-950/50 uppercase border-b border-slate-800">
                <tr>
                  <th className="px-4 py-3.5">الصورة والصنف</th>
                  <th className="px-4 py-3.5">نوع النظام والتوفر</th>
                  <th className="px-4 py-3.5">المورد وسعره</th>
                  <th className="px-4 py-3.5">سعر البيع</th>
                  <th className="px-4 py-3.5">الكمية</th>
                  <th className="px-4 py-3.5">سجل السيريال</th>
                  <th className="px-4 py-3.5 text-center">إدارة وتعديل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredProducts.map((prod) => {
                  const isLow = prod.stockQty <= prod.minLimit;
                  const fallbackThumb = getCategoryFallbackImage(prod.category, prod.brand || prod.name);
                  const imgSrc = prod.thumbnailUrl || prod.imageUrl || fallbackThumb;
                  const connType = resolveConnectionType(prod);
                  const availability = resolveStockAvailability(prod);
                  return (
                    <tr key={prod.id} className="hover:bg-slate-800/40 transition">
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <img
                            src={imgSrc}
                            alt={prod.name}
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              if (e.currentTarget.src !== fallbackThumb) e.currentTarget.src = fallbackThumb;
                            }}
                            className="w-14 h-11 rounded-lg object-cover border border-slate-700 bg-slate-950 shrink-0"
                          />
                          <div>
                            <div className="font-bold text-white text-sm">{prod.name}</div>
                            <div className="text-xs text-slate-400 flex items-center gap-2 mt-0.5 flex-wrap">
                              <span>
                                {prod.brand} ({prod.model})
                              </span>
                              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[11px]">
                                {CATEGORY_LABELS[prod.category] || prod.category}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-xs">
                        <div className="flex flex-col items-start gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-md border font-bold text-[11px] whitespace-nowrap ${getConnectionTypeBadgeClass(
                              connType
                            )}`}
                          >
                            {connType}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md border font-bold text-[11px] whitespace-nowrap ${getStockAvailabilityBadgeClass(
                              availability
                            )}`}
                          >
                            {availability}
                          </span>
                        </div>
                      </td>

                      <td className="px-4 py-3.5 text-xs">
                        <div className="font-medium text-white flex items-center gap-1.5">
                          <Truck className="w-3.5 h-3.5 text-amber-400" />
                          {prod.supplierName || 'المورد العام'}
                        </div>
                        {canViewFinancials && (
                          <div className="text-amber-400 font-bold font-mono mt-0.5">
                            التوريد: {formatMoney(prod.supplierPrice || prod.costPrice)}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-xs font-mono font-bold text-emerald-400">
                        {formatMoney(prod.sellingPrice)}
                      </td>

                      <td className="px-4 py-3.5 text-xs">
                        <span
                          className={`font-bold px-2.5 py-1 rounded-lg ${
                            isLow ? 'bg-red-500/20 text-red-400 border border-red-500/30' : 'text-white'
                          }`}
                        >
                          {prod.stockQty} {prod.unit}
                        </span>
                        {isLow && <span className="block text-[10px] text-red-400 mt-0.5">منخفض (حد: {prod.minLimit})</span>}
                      </td>

                      <td className="px-4 py-3.5 text-xs">
                        <button
                          onClick={() => setSerialModalProduct(prod)}
                          className="px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 hover:bg-amber-500/20 font-medium flex items-center gap-1.5 transition"
                        >
                          <Barcode className="w-4 h-4" />
                          السيريال ({prod.serialNumbers?.length || 0})
                        </button>
                      </td>

                      <td className="px-4 py-3.5 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {canEditProducts && (
                            <>
                              <button
                                onClick={() => onUpdateStock(prod.id, Math.max(0, prod.stockQty - 1), 'خصم يدوي سريع من المخزون')}
                                className="w-7 h-7 rounded-lg bg-slate-800 text-slate-300 hover:bg-red-500 hover:text-white font-bold transition flex items-center justify-center"
                              >
                                -
                              </button>
                              <button
                                onClick={() => onUpdateStock(prod.id, prod.stockQty + 1, 'إضافة يدوية سريعة للمخزون')}
                                className="w-7 h-7 rounded-lg bg-slate-800 text-slate-300 hover:bg-emerald-500 hover:text-white font-bold transition flex items-center justify-center"
                              >
                                +
                              </button>
                            </>
                          )}
                          {canEditProducts && onUpdateProduct && (
                            <button
                              onClick={() => openEditModal(prod)}
                              className="p-1.5 rounded-lg bg-slate-800 text-amber-400 hover:bg-slate-700"
                              title="تعديل الصنف"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canEditProducts && (
                            <button
                              type="button"
                              onClick={() => openDuplicateModal(prod)}
                              className="p-1.5 rounded-lg bg-slate-800 text-sky-400 hover:bg-slate-700"
                              title="نسخ الصنف"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canDeleteProducts && onDeleteProduct &&
                            (deleteConfirmId === prod.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    onDeleteProduct(prod.id, 'حذف الصنف من المستودع');
                                    setDeleteConfirmId(null);
                                  }}
                                  className="px-2 py-1 rounded bg-red-600 text-white text-[10px] font-bold"
                                >
                                  تأكيد
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeleteConfirmId(null)}
                                  className="px-2 py-1 rounded bg-slate-800 text-slate-300 text-[10px]"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setDeleteConfirmId(prod.id)}
                                className="p-1.5 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500/20"
                                title="حذف الصنف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detailed Serial Numbers Table Modal */}
      {serialModalProduct && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="inventory-serial-management-section bg-slate-900 border border-amber-500/30 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <span className="text-xs text-amber-400 font-semibold uppercase tracking-wider">
                  سجل الأرقام التسلسلية الفردية (Serial Numbers Registry)
                </span>
                <h3 className="text-xl font-bold text-white">{serialModalProduct.name}</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {serialModalProduct.brand} • المورد: {serialModalProduct.supplierName}
                </p>
              </div>
              <button
                onClick={() => setSerialModalProduct(null)}
                className="p-2 rounded-xl bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddSerial} className="space-y-2 bg-slate-950/60 p-4 rounded-xl border border-slate-800">
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={newSerialInput}
                  onChange={(e) => {
                    setNewSerialInput(e.target.value);
                    setSerialError(null);
                  }}
                  placeholder="أدخل رقم السيريال الجديد للقطعة..."
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-400"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 transition flex items-center gap-1.5 shrink-0"
                >
                  <Plus className="w-4 h-4" /> إضافة سيريال
                </button>
              </div>
              {serialError && <p className="text-xs text-red-400 font-semibold">{serialError}</p>}
            </form>

            <div className="space-y-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Barcode className="w-4 h-4 text-amber-400" /> القطع المسجلة بالضمان (
                {serialModalProduct.serialNumbers?.length || 0} قطعة)
              </h4>

              <div className="bg-slate-950/80 rounded-xl border border-slate-800 overflow-x-auto">
                <table className="w-full text-right text-xs text-slate-300">
                  <thead className="bg-slate-900 text-slate-400 uppercase">
                    <tr>
                      <th className="p-3">#</th>
                      <th className="p-3">الرقم التسلسلي</th>
                      <th className="p-3">حالة الضمان</th>
                      <th className="p-3 text-center">إجراء</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {serialModalProduct.serialNumbers && serialModalProduct.serialNumbers.length > 0 ? (
                      serialModalProduct.serialNumbers.map((sn, idx) => {
                        const matchedTicket = tickets.find(
                          (t) => t.serialNumber === sn || (t.productId === serialModalProduct.id && t.serialNumber === sn)
                        );
                        return (
                          <tr key={idx} className="hover:bg-slate-800/40">
                            <td className="p-3 text-slate-400 font-mono">{idx + 1}</td>
                            <td className="p-3 font-mono font-bold text-amber-400">
                              <div className="flex items-center gap-2">
                                <ShieldCheck className="w-4 h-4 text-emerald-400" /> {sn}
                              </div>
                              {matchedTicket && (
                                <div className="text-[10px] text-sky-300 font-sans mt-0.5">
                                  تذكرة صيانة: {matchedTicket.clientName} ({matchedTicket.date})
                                </div>
                              )}
                            </td>
                            <td className="p-3">
                              {matchedTicket?.warrantyEndDate ? (
                                <span className="px-2.5 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-500/30 text-[11px] font-medium">
                                  ضمان حتى {matchedTicket.warrantyEndDate}
                                </span>
                              ) : (
                                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[11px] font-medium">
                                  نشط تحت الضمان
                                </span>
                              )}
                            </td>
                            <td className="p-3 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveSerial(sn)}
                                className="px-2.5 py-1 rounded bg-red-500/10 text-red-400 hover:bg-red-500/20 border border-red-500/30 transition text-[11px] font-medium inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3 h-3" /> حذف
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={4} className="text-center py-8 text-slate-400">
                          لا توجد أرقام تسلسلية مسجلة لهذا الصنف حتى الآن.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {projects.filter((p) => p.materials.some((m) => m.productId === serialModalProduct.id)).length > 0 && (
                <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800 space-y-1.5">
                  <div className="text-xs font-bold text-amber-400">المشاريع التي استخدمت هذا الصنف:</div>
                  {projects
                    .filter((p) => p.materials.some((m) => m.productId === serialModalProduct.id))
                    .map((p) => (
                      <div key={p.id} className="flex items-center justify-between text-[11px] text-slate-300">
                        <span>
                          {p.projectName} — <strong className="text-white">{p.clientName}</strong>
                        </span>
                        <span className="font-mono text-slate-400">{p.startDate}</span>
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setSerialModalProduct(null)}
                className="px-5 py-2 rounded-xl bg-slate-800 text-white text-xs font-medium"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Product Modal with Image Upload + Free AI Image Generation */}
      {isFormModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">
                {editingProduct ? 'تعديل بيانات الصنف والصورة والسعر' : 'إضافة صنف جديد للمستودع'}
              </h3>
              <button onClick={() => setIsFormModalOpen(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-4 text-xs">
              {/* Multi-Source Image & Gallery Manager */}
              <ProductImageManager
                name={formState.name}
                category={formState.category}
                brand={formState.brand}
                model={formState.model}
                specs={formState.specs}
                imageUrl={formState.imageUrl}
                thumbnailUrl={formState.thumbnailUrl}
                galleryImages={formState.galleryImages}
                onChange={({ imageUrl, thumbnailUrl, galleryImages }) =>
                  setFormState((prev) => ({
                    ...prev,
                    imageUrl,
                    thumbnailUrl,
                    galleryImages,
                  }))
                }
                onSuggestedSpecs={(suggested) =>
                  setFormState((prev) => ({
                    ...prev,
                    specs: prev.specs.trim() ? prev.specs : suggested,
                  }))
                }
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">اسم الصنف بالعربية *</label>
                  <input
                    type="text"
                    required
                    value={formState.name}
                    onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                    placeholder="مثلاً: كابل شمسي DC أحمر 6 ملم"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الاسم بالإنجليزية (English Name)</label>
                  <input
                    type="text"
                    value={formState.nameEn}
                    onChange={(e) => setFormState({ ...formState, nameEn: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                    placeholder="e.g. Solar DC Cable 6mm Red"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">رمز الصنف الفريد (SKU)</label>
                  <input
                    type="text"
                    value={formState.sku}
                    onChange={(e) => setFormState({ ...formState, sku: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none"
                    placeholder="CBL-6MM-RD"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الباركود (Barcode)</label>
                  <input
                    type="text"
                    value={formState.barcode}
                    onChange={(e) => setFormState({ ...formState, barcode: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none"
                    placeholder="6291041500012"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">التصنيف الفرعي (Subcategory)</label>
                  <input
                    type="text"
                    value={formState.subcategory}
                    onChange={(e) => setFormState({ ...formState, subcategory: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                    placeholder="مثلاً: N-Type / Hybrid / LiFePO4"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الفئة</label>
                  <select
                    value={formState.category}
                    onChange={(e) => {
                      const nextCat = e.target.value as Product['category'];
                      if (!editingProduct) {
                        const nextProfit = getDefaultProfitPercentageForCategory(nextCat);
                        const nextSell = calculateSellingPriceFromPurchase(
                          Number(formState.supplierPriceDisplay),
                          nextProfit
                        );
                        setFormState({
                          ...formState,
                          category: nextCat,
                          profitPercentage: nextProfit,
                          sellingPriceDisplay: nextSell,
                        });
                      } else {
                        setFormState({ ...formState, category: nextCat });
                      }
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                  >
                    <option value="panels">ألواح شمسية (10%)</option>
                    <option value="inverters">عواكس / انفيرترات (15%)</option>
                    <option value="batteries">بطاريات وتخزين (20%)</option>
                    <option value="wind">طاقة الرياح</option>
                    <option value="breakers">قواطع وحماية</option>
                    <option value="cables">كابلات وموصلات</option>
                    <option value="mounting">هياكل تثبيت</option>
                    <option value="accessories">ملحقات وأدوات فحص</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">وحدة القياس</label>
                  <input
                    type="text"
                    required
                    value={formState.unit}
                    onChange={(e) => setFormState({ ...formState, unit: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                    placeholder="قطعة / متر / لفة"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الماركة</label>
                  <input
                    type="text"
                    required
                    value={formState.brand}
                    onChange={(e) => setFormState({ ...formState, brand: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الموديل</label>
                  <input
                    type="text"
                    required
                    value={formState.model}
                    onChange={(e) => setFormState({ ...formState, model: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">تصنيف نوع النظام (Connection Type)</label>
                  <select
                    value={formState.connectionType}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        connectionType: e.target.value as ProductConnectionType,
                      })
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="أون-جريد">أون-جريد (On-Grid)</option>
                    <option value="أوف-جريد">أوف-جريد (Off-Grid)</option>
                    <option value="هجين">هجين (Hybrid)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الضمان (Warranty)</label>
                  <input
                    type="text"
                    value={formState.warranty}
                    onChange={(e) => setFormState({ ...formState, warranty: e.target.value })}
                    placeholder="مثال: 5 سنوات أو 12/25 سنة"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">حالة التوفر في المخزون</label>
                  <select
                    value={formState.stockAvailability}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        stockAvailability: e.target.value as ProductStockAvailability,
                      })
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-500"
                  >
                    {STOCK_AVAILABILITY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">المواصفات الفنية المختصرة</label>
                <input
                  type="text"
                  value={formState.specs}
                  onChange={(e) => setFormState({ ...formState, specs: e.target.value })}
                  placeholder="مثال: نحاس نقي 100% مقصدر يتحمل حتى 1500V DC"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                />
              </div>

              {/* Technical Compatibility Specs Editor */}
              {(['panels', 'inverters', 'batteries', 'breakers', 'cables'].includes(formState.category)) && (
                <details className="bg-slate-950/70 border border-sky-500/25 rounded-xl p-3 space-y-2.5">
                  <summary className="cursor-pointer font-bold text-sky-300 text-xs flex items-center justify-between">
                    <span>المواصفات الهندسية للتوافق (Technical Compatibility Specs)</span>
                    <span className="text-[10px] text-slate-400">
                      {formState.technicalSpecs?.specVerificationStatus === 'verified'
                        ? 'مؤكدة'
                        : formState.technicalSpecs?.specVerificationStatus === 'inferred'
                          ? 'مستنتجة تلقائياً'
                          : 'غير موثقة بالكامل'}
                    </span>
                  </summary>
                  <div className="pt-2 grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                    {formState.category === 'panels' && (
                      <>
                        <div>
                          <label className="block text-slate-400 mb-1">القدرة (Watt)</label>
                          <input
                            type="number"
                            value={formState.technicalSpecs?.wattage ?? ''}
                            onChange={(e) =>
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  wattage: e.target.value ? Number(e.target.value) : undefined,
                                  specVerificationStatus: 'verified',
                                },
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Voc (V)</label>
                          <input
                            type="number"
                            step="0.1"
                            value={formState.technicalSpecs?.voc ?? ''}
                            onChange={(e) =>
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  voc: e.target.value ? Number(e.target.value) : undefined,
                                  specVerificationStatus: 'verified',
                                },
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Vmp (V)</label>
                          <input
                            type="number"
                            step="0.1"
                            value={formState.technicalSpecs?.vmp ?? ''}
                            onChange={(e) =>
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  vmp: e.target.value ? Number(e.target.value) : undefined,
                                  specVerificationStatus: 'verified',
                                },
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Isc (A)</label>
                          <input
                            type="number"
                            step="0.1"
                            value={formState.technicalSpecs?.isc ?? ''}
                            onChange={(e) =>
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  isc: e.target.value ? Number(e.target.value) : undefined,
                                  specVerificationStatus: 'verified',
                                },
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                          />
                        </div>
                      </>
                    )}

                    {formState.category === 'inverters' && (
                      <>
                        <div>
                          <label className="block text-slate-400 mb-1">القدرة (kW)</label>
                          <input
                            type="number"
                            step="0.1"
                            value={formState.technicalSpecs?.ratedPowerKw ?? ''}
                            onChange={(e) =>
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  ratedPowerKw: e.target.value ? Number(e.target.value) : undefined,
                                  specVerificationStatus: 'verified',
                                },
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">الفاز (Phase)</label>
                          <select
                            value={formState.technicalSpecs?.phase || ''}
                            onChange={(e) =>
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  phase: (e.target.value as '1-Phase' | '3-Phase') || undefined,
                                  specVerificationStatus: 'verified',
                                },
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
                          >
                            <option value="">غير محدد</option>
                            <option value="1-Phase">1-Phase</option>
                            <option value="3-Phase">3-Phase</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">توافق البطاريات</label>
                          <select
                            value={formState.technicalSpecs?.supportedBatteryVoltage || ''}
                            onChange={(e) =>
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  supportedBatteryVoltage: (e.target.value as 'HV' | 'LV' | 'None' | 'Any') || undefined,
                                  specVerificationStatus: 'verified',
                                },
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
                          >
                            <option value="">غير محدد</option>
                            <option value="LV">Low Voltage (LV)</option>
                            <option value="HV">High Voltage (HV)</option>
                            <option value="Any">HV & LV</option>
                            <option value="None">بدون بطاريات (On-Grid)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">أقصى فولتية PV (V)</label>
                          <input
                            type="number"
                            value={formState.technicalSpecs?.maxPvVoltage ?? ''}
                            onChange={(e) =>
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  maxPvVoltage: e.target.value ? Number(e.target.value) : undefined,
                                  specVerificationStatus: 'verified',
                                },
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">عدد MPPT</label>
                          <input
                            type="number"
                            value={formState.technicalSpecs?.mpptCount ?? ''}
                            onChange={(e) =>
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  mpptCount: e.target.value ? Number(e.target.value) : undefined,
                                  specVerificationStatus: 'verified',
                                },
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">الربط المتوازي (Parallel)</label>
                          <select
                            value={
                              formState.technicalSpecs?.parallelSupported === true
                                ? 'yes'
                                : formState.technicalSpecs?.parallelSupported === false
                                  ? 'no'
                                  : ''
                            }
                            onChange={(e) =>
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  parallelSupported: e.target.value === 'yes' ? true : e.target.value === 'no' ? false : undefined,
                                  specVerificationStatus: 'verified',
                                },
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
                          >
                            <option value="">غير محدد</option>
                            <option value="yes">مدعوم</option>
                            <option value="no">غير مدعوم</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">حد وحدات التوازي</label>
                          <input
                            type="number"
                            value={formState.technicalSpecs?.maxParallelUnits ?? ''}
                            onChange={(e) =>
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  maxParallelUnits: e.target.value ? Number(e.target.value) : undefined,
                                  specVerificationStatus: 'verified',
                                },
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">الأنظمة المدعومة</label>
                          <select
                            value={(formState.technicalSpecs?.supportedSystemTypes || [])[0] || ''}
                            onChange={(e) => {
                              const v = e.target.value as SmartSystemArchitecture | '';
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  supportedSystemTypes: v
                                    ? v === 'Hybrid'
                                      ? ['Hybrid', 'On-Grid']
                                      : [v]
                                    : undefined,
                                  specVerificationStatus: 'verified',
                                },
                              });
                            }}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
                          >
                            <option value="">حسب نوع الربط</option>
                            <option value="Hybrid">Hybrid + On-Grid</option>
                            <option value="On-Grid">On-Grid فقط</option>
                            <option value="Off-Grid">Off-Grid</option>
                          </select>
                        </div>
                      </>
                    )}

                    {formState.category === 'batteries' && (
                      <>
                        <div>
                          <label className="block text-slate-400 mb-1">السعة (kWh)</label>
                          <input
                            type="number"
                            step="0.1"
                            value={formState.technicalSpecs?.capacityKwh ?? ''}
                            onChange={(e) =>
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  capacityKwh: e.target.value ? Number(e.target.value) : undefined,
                                  specVerificationStatus: 'verified',
                                },
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">فئة الفولتية</label>
                          <select
                            value={formState.technicalSpecs?.batteryVoltageClass || ''}
                            onChange={(e) =>
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  batteryVoltageClass: (e.target.value as 'HV' | 'LV') || undefined,
                                  specVerificationStatus: 'verified',
                                },
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white"
                          >
                            <option value="">غير محدد</option>
                            <option value="LV">Low Voltage (48/51.2V)</option>
                            <option value="HV">High Voltage (HV)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">الفولتية الاسمية (V)</label>
                          <input
                            type="number"
                            step="0.1"
                            value={formState.technicalSpecs?.nominalVoltageV ?? ''}
                            onChange={(e) =>
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  nominalVoltageV: e.target.value ? Number(e.target.value) : undefined,
                                  specVerificationStatus: 'verified',
                                },
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                          />
                        </div>
                        <div className="flex items-end pb-1">
                          <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-200">
                            <input
                              type="checkbox"
                              checked={Boolean(formState.technicalSpecs?.bmsRequired)}
                              onChange={(e) =>
                                setFormState({
                                  ...formState,
                                  technicalSpecs: {
                                    ...formState.technicalSpecs,
                                    bmsRequired: e.target.checked,
                                    specVerificationStatus: 'verified',
                                  },
                                })
                              }
                            />
                            <span>يتطلب BMS خارجي</span>
                          </label>
                        </div>
                      </>
                    )}

                    {(formState.category === 'breakers' || formState.category === 'cables') && (
                      <>
                        <div>
                          <label className="block text-slate-400 mb-1">أقصى تيار (Amp)</label>
                          <input
                            type="number"
                            value={formState.technicalSpecs?.maxCurrentA ?? ''}
                            onChange={(e) =>
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  maxCurrentA: e.target.value ? Number(e.target.value) : undefined,
                                  specVerificationStatus: 'verified',
                                },
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">تحمل الفولتية (V)</label>
                          <input
                            type="number"
                            value={formState.technicalSpecs?.voltageRatingV ?? ''}
                            onChange={(e) =>
                              setFormState({
                                ...formState,
                                technicalSpecs: {
                                  ...formState.technicalSpecs,
                                  voltageRatingV: e.target.value ? Number(e.target.value) : undefined,
                                  specVerificationStatus: 'verified',
                                },
                              })
                            }
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-white font-mono"
                          />
                        </div>
                      </>
                    )}
                  </div>
                </details>
              )}

              {/* Supplier & Centralized Pricing Engine */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">المورد الرئيسي</label>
                  <input
                    type="text"
                    list="inventory-suppliers-list"
                    required
                    value={formState.supplierName}
                    onChange={(e) => setFormState({ ...formState, supplierName: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                  />
                  <datalist id="inventory-suppliers-list">
                    {supplierFilterOptions.map((sn) => (
                      <option key={sn} value={sn} />
                    ))}
                  </datalist>
                </div>
                {canViewFinancials && (
                  <>
                    <div>
                      <label className="block text-slate-300 font-medium mb-1">
                        التكلفة الفعلية بالشيكل / {currencySymbol}
                      </label>
                      <input
                        type="number"
                        step="any"
                        required
                        disabled={Boolean(editingProduct && !canEditProductPrices)}
                        value={formState.supplierPriceDisplay}
                        onChange={(e) => {
                          const nextBuy = Number(e.target.value);
                          const buyIls = convertToIls(nextBuy);
                          const autoSellIls = computeSellingPriceFromCost(
                            buyIls,
                            formState.pricingRuleMethod,
                            Number(formState.pricingRulePercent) || 0
                          );
                          setFormState({
                            ...formState,
                            supplierPriceDisplay: nextBuy,
                            costPriceDisplay: nextBuy,
                            sellingPriceDisplay: convertFromIls(autoSellIls),
                          });
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none disabled:opacity-60"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 font-medium mb-1">
                        قاعدة الربح وطريقة الاحتساب
                      </label>
                      <div className="flex gap-1.5">
                        <select
                          disabled={!canEditBaseProfitRules || !rolePricingPerms.canChangePricingMethod}
                          value={formState.pricingRuleMethod}
                          onChange={(e) => {
                            const nextMethod = e.target.value as PricingMethod;
                            const buyIls = convertToIls(Number(formState.supplierPriceDisplay));
                            const autoSellIls = computeSellingPriceFromCost(
                              buyIls,
                              nextMethod,
                              Number(formState.pricingRulePercent) || 0
                            );
                            setFormState({
                              ...formState,
                              pricingRuleMethod: nextMethod,
                              sellingPriceDisplay: convertFromIls(autoSellIls),
                            });
                          }}
                          className="bg-slate-900 border border-slate-700 rounded-xl px-2 py-2 text-[11px] text-white disabled:opacity-60"
                        >
                          <option value="margin">Margin</option>
                          <option value="markup">Markup</option>
                        </select>
                        <input
                          type="number"
                          step="any"
                          disabled={!canEditBaseProfitRules}
                          value={formState.pricingRulePercent}
                          onChange={(e) => {
                            const nextProfit = Number(e.target.value);
                            const buyIls = convertToIls(Number(formState.supplierPriceDisplay));
                            const autoSellIls = computeSellingPriceFromCost(
                              buyIls,
                              formState.pricingRuleMethod,
                              nextProfit
                            );
                            setFormState({
                              ...formState,
                              profitPercentage: nextProfit,
                              pricingRulePercent: nextProfit,
                              sellingPriceDisplay: convertFromIls(autoSellIls),
                            });
                          }}
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-sky-300 font-mono focus:outline-none disabled:opacity-60"
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>

              {canViewFinancials && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/40 p-3 rounded-xl border border-slate-800">
                  <div>
                    <label className="block text-slate-400 font-medium mb-1">عملة الشراء من المورد</label>
                    <select
                      value={formState.costCurrency}
                      onChange={(e) => {
                        const nextCur = e.target.value as ContractCurrencyCode;
                        const nextFx = getCurrencyExchangeRateToIls(nextCur, settings);
                        const buyIls = roundPricingMoney(
                          (Number(formState.supplierPurchasePrice) || 0) * nextFx
                        );
                        const autoSellIls = computeSellingPriceFromCost(
                          buyIls,
                          formState.pricingRuleMethod,
                          Number(formState.pricingRulePercent) || 0
                        );
                        setFormState({
                          ...formState,
                          costCurrency: nextCur,
                          exchangeRateAtPurchase: nextFx,
                          supplierPriceDisplay: convertFromIls(buyIls),
                          costPriceDisplay: convertFromIls(buyIls),
                          sellingPriceDisplay: convertFromIls(autoSellIls),
                        });
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-white"
                    >
                      <option value="ILS">شيكل (ILS ₪)</option>
                      <option value="USD">دولار (USD $)</option>
                      <option value="JOD">دينار (JOD د.أ)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-400 font-medium mb-1">
                      سعر المورد ({formState.costCurrency})
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={formState.supplierPurchasePrice}
                      onChange={(e) => {
                        const nextPurchase = Math.max(0, Number(e.target.value) || 0);
                        const fx = formState.costCurrency === 'ILS' ? 1 : formState.exchangeRateAtPurchase || 1;
                        const buyIls = roundPricingMoney(nextPurchase * fx);
                        const autoSellIls = computeSellingPriceFromCost(
                          buyIls,
                          formState.pricingRuleMethod,
                          Number(formState.pricingRulePercent) || 0
                        );
                        setFormState({
                          ...formState,
                          supplierPurchasePrice: nextPurchase,
                          supplierPriceDisplay: convertFromIls(buyIls),
                          costPriceDisplay: convertFromIls(buyIls),
                          sellingPriceDisplay: convertFromIls(autoSellIls),
                        });
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-amber-300 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 font-medium mb-1">سعر الصرف وقت الشراء</label>
                    <input
                      type="number"
                      min={0.01}
                      step="0.01"
                      disabled={formState.costCurrency === 'ILS'}
                      value={formState.costCurrency === 'ILS' ? 1 : formState.exchangeRateAtPurchase}
                      onChange={(e) => {
                        const nextFx = Math.max(0.01, Number(e.target.value) || 1);
                        const buyIls = roundPricingMoney(
                          (Number(formState.supplierPurchasePrice) || 0) * nextFx
                        );
                        const autoSellIls = computeSellingPriceFromCost(
                          buyIls,
                          formState.pricingRuleMethod,
                          Number(formState.pricingRulePercent) || 0
                        );
                        setFormState({
                          ...formState,
                          exchangeRateAtPurchase: nextFx,
                          supplierPriceDisplay: convertFromIls(buyIls),
                          costPriceDisplay: convertFromIls(buyIls),
                          sellingPriceDisplay: convertFromIls(autoSellIls),
                        });
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-white font-mono disabled:opacity-50"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">
                    سعر البيع ({currencySymbol})
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    required
                    disabled={Boolean(editingProduct && !canEditProductPrices)}
                    value={formState.sellingPriceDisplay}
                    onChange={(e) => {
                      const nextSell = Number(e.target.value);
                      const sellIls = convertToIls(nextSell);
                      const costIls = convertToIls(Number(formState.supplierPriceDisplay));
                      const nextPct =
                        formState.pricingRuleMethod === 'margin'
                          ? computeMarginPercent(sellIls, costIls)
                          : computeMarkupPercent(sellIls, costIls);
                      setFormState({
                        ...formState,
                        sellingPriceDisplay: nextSell,
                        profitPercentage: nextPct,
                        pricingRulePercent: nextPct,
                      });
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-emerald-300 font-mono focus:outline-none disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">الكمية بالمستودع</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    required
                    value={formState.stockQty}
                    onChange={(e) => setFormState({ ...formState, stockQty: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">حد التنبيه للنقص</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    required
                    value={formState.minLimit}
                    onChange={(e) => setFormState({ ...formState, minLimit: Number(e.target.value) })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/60 p-3 rounded-xl border border-slate-800">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">سعر الجملة ({currencySymbol})</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    disabled={Boolean(editingProduct && !canEditProductPrices)}
                    value={formState.wholesalePriceDisplay}
                    onChange={(e) => setFormState({ ...formState, wholesalePriceDisplay: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 font-mono focus:outline-none disabled:opacity-60"
                    placeholder="اختياري"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">أدنى سعر بيع مسموح ({currencySymbol})</label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    disabled={Boolean(editingProduct && !canEditProductPrices)}
                    value={formState.minSellingPriceDisplay}
                    onChange={(e) => setFormState({ ...formState, minSellingPriceDisplay: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-amber-300 font-mono focus:outline-none disabled:opacity-60"
                    placeholder="اختياري"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">نسبة الخصم الافتراضية (%)</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="any"
                    value={formState.defaultDiscountPercent}
                    onChange={(e) => setFormState({ ...formState, defaultDiscountPercent: Number(e.target.value) })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sky-300 font-mono focus:outline-none"
                    placeholder="0"
                  />
                </div>
              </div>

              {/* Variants quick manager */}
              <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-slate-300 font-medium">متغيرات الصنف / السعات (Variants)</span>
                  <button
                    type="button"
                    onClick={() =>
                      setFormState((prev) => ({
                        ...prev,
                        variants: [
                          ...prev.variants,
                          {
                            id: `var-${Date.now()}`,
                            label: '',
                            sku: prev.sku ? `${prev.sku}-V${prev.variants.length + 1}` : undefined,
                            sellingPrice: Number(prev.sellingPriceDisplay) || 0,
                          },
                        ],
                      }))
                    }
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold text-[11px]"
                  >
                    + إضافة متغير
                  </button>
                </div>
                {formState.variants.length > 0 && (
                  <div className="space-y-2">
                    {formState.variants.map((v, vIdx) => (
                      <div key={v.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-slate-900/50 sm:bg-transparent p-2 sm:p-0 rounded-xl border border-slate-800 sm:border-0">
                        <input
                          type="text"
                          value={v.label}
                          onChange={(e) =>
                            setFormState((prev) => ({
                              ...prev,
                              variants: prev.variants.map((item, i) =>
                                i === vIdx ? { ...item, label: e.target.value } : item
                              ),
                            }))
                          }
                          placeholder="الوصف (مثال: 620W)"
                          className="sm:col-span-5 min-h-[38px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white text-[11px]"
                        />
                        <input
                          type="text"
                          value={v.sku || ''}
                          onChange={(e) =>
                            setFormState((prev) => ({
                              ...prev,
                              variants: prev.variants.map((item, i) =>
                                i === vIdx ? { ...item, sku: e.target.value } : item
                              ),
                            }))
                          }
                          placeholder="SKU المتغير"
                          className="sm:col-span-3 min-h-[38px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono text-[11px]"
                        />
                        <div className="sm:col-span-4 flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            value={v.sellingPrice ?? ''}
                            onChange={(e) =>
                              setFormState((prev) => ({
                                ...prev,
                                variants: prev.variants.map((item, i) =>
                                  i === vIdx ? { ...item, sellingPrice: Number(e.target.value) } : item
                                ),
                              }))
                            }
                            placeholder={`السعر (${currencySymbol})`}
                            className="flex-1 min-h-[38px] bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-emerald-300 font-mono text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setFormState((prev) => ({
                                ...prev,
                                variants: prev.variants.filter((_, i) => i !== vIdx),
                              }))
                            }
                            className="min-w-[38px] min-h-[38px] p-1.5 rounded-lg bg-rose-500/15 text-rose-400 hover:bg-rose-500/25 flex items-center justify-center shrink-0"
                            aria-label="حذف المتغير"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex items-center gap-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl px-3.5 py-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formState.isPopular}
                    onChange={(e) => setFormState({ ...formState, isPopular: e.target.checked })}
                    className="accent-amber-500 w-4 h-4"
                  />
                  <span className="text-xs font-bold text-amber-200">
                    تمييز ضمن «الأكثر استخداماً» بالعروض
                  </span>
                </label>

                <label className="flex items-center gap-2.5 bg-slate-950/70 border border-slate-700 rounded-xl px-3.5 py-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formState.active}
                    onChange={(e) => setFormState({ ...formState, active: e.target.checked })}
                    className="accent-emerald-500 w-4 h-4"
                  />
                  <span className="text-xs font-bold text-slate-200">
                    {formState.active ? 'حالة المنتج: نشط في النظام' : 'حالة المنتج: غير نشط (موقوف)'}
                  </span>
                </label>
              </div>

              {editingProduct && didEditPriceOrStock && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/40 space-y-1.5">
                  <label className="block text-xs font-black text-amber-300">
                    سبب تعديل السعر أو الكمية * (إلزامي للتدقيق ومنع التلاعب)
                  </label>
                  <input
                    type="text"
                    required
                    value={editReason}
                    onChange={(e) => {
                      setEditReason(e.target.value);
                      setFormValidationError(null);
                    }}
                    placeholder="مثال: تحديث قائمة أسعار المورد / جرد واستلام دفعة جديدة"
                    className="w-full bg-slate-950 border border-amber-500/50 rounded-xl px-3 py-2 text-white text-xs focus:outline-none"
                  />
                </div>
              )}

              {formValidationError && (
                <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{formValidationError}</span>
                </div>
              )}

              {formPriceWarnings.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 space-y-1">
                  {formPriceWarnings.map((w, i) => (
                    <div key={i} className="flex items-center gap-1.5 text-[11px] font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsFormModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold hover:bg-amber-400"
                >
                  {editingProduct ? 'حفظ التعديلات' : 'حفظ الصنف بالمستودع'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Product Details & Price/Stock History Modal */}
      {detailsModalProduct && (() => {
        const dAvail = getProductAvailability(detailsModalProduct, effectiveReserved);
        const fallbackThumb = getCategoryFallbackImage(
          detailsModalProduct.category,
          detailsModalProduct.brand || detailsModalProduct.name
        );
        const imgSrc = detailsModalProduct.thumbnailUrl || detailsModalProduct.imageUrl || fallbackThumb;
        const productHistory = auditLogs
          .filter((l) => l.entityId === detailsModalProduct.id)
          .sort((a, b) => (b.timestampIso || '').localeCompare(a.timestampIso || ''))
          .slice(0, 15);
        const profitPct =
          typeof detailsModalProduct.profitPercentage === 'number'
            ? detailsModalProduct.profitPercentage
            : calculateProfitPercentageFromPrices(
                detailsModalProduct.supplierPrice || detailsModalProduct.costPrice,
                detailsModalProduct.sellingPrice
              );

        return (
          <div
            className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
            onClick={() => setDetailsModalProduct(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-slate-900 border border-amber-500/35 rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl"
            >
              <div className="relative h-48 bg-slate-950 border-b border-slate-800 flex items-center justify-center">
                <img
                  src={imgSrc}
                  alt={detailsModalProduct.name}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    if (e.currentTarget.src !== fallbackThumb) e.currentTarget.src = fallbackThumb;
                  }}
                  className="w-full h-full object-contain p-2"
                />
                <button
                  type="button"
                  onClick={() => setDetailsModalProduct(null)}
                  className="absolute top-3 left-3 p-2 rounded-xl bg-slate-900/90 border border-slate-700 text-slate-300 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-black text-white">{detailsModalProduct.name}</h3>
                    <p className="text-slate-400 mt-0.5">
                      {detailsModalProduct.brand} {detailsModalProduct.model ? `• ${detailsModalProduct.model}` : ''}
                      {detailsModalProduct.sku ? ` • SKU: ${detailsModalProduct.sku}` : ''}
                    </p>
                    <p className="text-[11px] text-amber-300 mt-1">
                      المورد: {detailsModalProduct.supplierName}
                      {detailsModalProduct.warranty ? ` • الضمان: ${detailsModalProduct.warranty}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {detailsModalProduct.active === false && (
                      <span className="px-2 py-1 rounded-md border bg-slate-800 border-slate-600 text-slate-300 font-bold text-[11px]">
                        غير نشط
                      </span>
                    )}
                    <span className={`px-2.5 py-1 rounded-md border font-bold text-[11px] ${dAvail.badgeClass}`}>
                      {dAvail.badgeText}
                    </span>
                  </div>
                </div>

                {detailsModalProduct.specs && (
                  <p className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 text-slate-300 leading-relaxed">
                    {detailsModalProduct.specs}
                  </p>
                )}

                {(() => {
                  const eff = getEffectiveProductSpecs(detailsModalProduct);
                  const chips: string[] = [];
                  if (eff.wattage) chips.push(`${eff.wattage} W`);
                  if (eff.voc) chips.push(`Voc ${eff.voc}V`);
                  if (eff.ratedPowerKw) chips.push(`${eff.ratedPowerKw} kW`);
                  if (eff.phase) chips.push(eff.phase);
                  if (eff.supportedBatteryVoltage) chips.push(`بطارية: ${eff.supportedBatteryVoltage}`);
                  if (eff.maxPvVoltage) chips.push(`PV Max ${eff.maxPvVoltage}V`);
                  if (eff.capacityKwh) chips.push(`${eff.capacityKwh} kWh`);
                  if (eff.batteryVoltageClass) chips.push(`فئة ${eff.batteryVoltageClass}`);
                  if (eff.bmsRequired) chips.push('يتطلب BMS');
                  if (eff.maxCurrentA) chips.push(`${eff.maxCurrentA}A`);
                  if (chips.length === 0) return null;
                  return (
                    <div className="flex flex-wrap gap-1.5 bg-slate-950/70 border border-sky-500/20 rounded-xl p-2.5">
                      {chips.map((c) => (
                        <span
                          key={c}
                          className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 font-mono text-[10px]"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  );
                })()}

                <div className="grid grid-cols-3 gap-2 text-center bg-slate-950/80 border border-slate-800 rounded-xl p-3">
                  <div>
                    <span className="text-slate-400 block">الكمية بالمستودع</span>
                    <strong className="font-mono text-white text-base tabular-nums">{dAvail.stockQty}</strong>
                  </div>
                  <div>
                    <span className="text-amber-300 block">محجوز للعقود</span>
                    <strong className="font-mono text-amber-400 text-base tabular-nums">{dAvail.reservedQty}</strong>
                  </div>
                  <div>
                    <span className="text-emerald-300 block">المتاح للبيع</span>
                    <strong className="font-mono text-emerald-400 text-base tabular-nums">{dAvail.availableQty}</strong>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                  {canViewFinancials && (
                    <div>
                      <span className="text-slate-400 block">سعر الشراء</span>
                      <strong className="font-mono text-amber-400 text-sm tabular-nums">
                        {formatMoney(detailsModalProduct.supplierPrice || detailsModalProduct.costPrice)}
                      </strong>
                    </div>
                  )}
                  <div>
                    <span className="text-slate-400 block">سعر البيع المعتمد</span>
                    <strong className="font-mono text-emerald-400 text-sm tabular-nums">
                      {formatMoney(detailsModalProduct.sellingPrice)}
                    </strong>
                  </div>
                  {canViewFinancials && (
                    <div>
                      <span className="text-slate-400 block">هامش الربح</span>
                      <strong className="font-mono text-sky-400 text-sm tabular-nums">{profitPct}%</strong>
                    </div>
                  )}
                </div>

                {/* Product Price & Stock History */}
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-white flex items-center gap-1.5">
                      <History className="w-4 h-4 text-amber-400" />
                      سجل تغييرات الأسعار والمخزون ({productHistory.length})
                    </span>
                  </div>
                  {productHistory.length === 0 ? (
                    <p className="text-[11px] text-slate-400 py-2">
                      لا توجد تعديلات مسجلة على أسعار أو مخزون هذا الصنف حتى الآن.
                    </p>
                  ) : (
                    <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                      {productHistory.map((h) => (
                        <div
                          key={h.id}
                          className="bg-slate-900 border border-slate-800 rounded-xl p-2.5 flex flex-col gap-1 text-[11px]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-amber-300">
                              {AUDIT_OPERATION_LABELS[h.operationType] || h.operationType}
                            </span>
                            <span className="font-mono text-[10px] text-slate-400 tabular-nums">
                              {h.timestampIso.replace('T', ' ').slice(0, 16)}
                            </span>
                          </div>
                          {(h.oldValue || h.newValue) && (
                            <div className="text-slate-200 font-mono text-[10px]">
                              {h.oldValue || '—'} ← {h.newValue || '—'}
                            </div>
                          )}
                          <div className="flex items-center justify-between text-[10px] text-slate-400">
                            <span>السبب: {h.reason || '—'}</span>
                            <span>بواسطة: {h.performedByName || h.performedBy}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailsModalProduct;
                      setDetailsModalProduct(null);
                      setSerialModalProduct(target);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-300 font-bold flex items-center gap-1.5"
                  >
                    <Barcode className="w-4 h-4" />
                    <span>سجل السيريال ({detailsModalProduct.serialNumbers?.length || 0})</span>
                  </button>
                  {canEditProducts && onUpdateProduct && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = detailsModalProduct;
                        setDetailsModalProduct(null);
                        openEditModal(target);
                      }}
                      className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center gap-1.5"
                    >
                      <Edit3 className="w-4 h-4" />
                      <span>تعديل الصنف</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Excel Import & Preview Modal */}
      {isExcelModalOpen && canImportExcel && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => !excelImporting && setIsExcelModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-slate-900 border border-emerald-500/35 rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-black text-white flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
                  <span>استيراد المنتجات والتسعير التلقائي من ملف Excel</span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  يدعم ملفات .xlsx و .xls مع معاينة وفحص الأعمدة والأسعار وتطبيق نسب الربح تلقائياً (10% ألواح · 15% انفيرترات · 20% بطاريات).
                </p>
              </div>
              <button
                type="button"
                disabled={excelImporting}
                onClick={() => setIsExcelModalOpen(false)}
                className="p-2 rounded-xl bg-slate-800 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950/70 border border-slate-800 rounded-xl p-4">
              <div className="space-y-1">
                <div className="font-bold text-white">1. تحميل قالب Excel المعتمد</div>
                <div className="text-[11px] text-slate-400">
                  الأعمدة المطلوبة: supplier_name, category, brand, product_name, model, purchase_price, quantity, warranty
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadProductsExcelTemplate()}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-bold flex items-center gap-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>تحميل نموذج Excel (.xlsx)</span>
                </button>
                <input
                  ref={excelInputRef}
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleExcelFileSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => excelInputRef.current?.click()}
                  className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black flex items-center gap-1.5"
                >
                  <Upload className="w-4 h-4" />
                  <span>اختيار ملف Excel للمعاينة</span>
                </button>
              </div>
            </div>

            {excelFeedback && (
              <div
                className={`p-3 rounded-xl border font-bold flex items-center gap-2 ${
                  excelFeedback.type === 'ok'
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                }`}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{excelFeedback.text}</span>
              </div>
            )}

            {excelPreview && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                    <span className="text-[11px] text-slate-400 block">الملف / الصفوف</span>
                    <strong className="text-white font-mono tabular-nums">{excelPreview.totalRows} صف</strong>
                  </div>
                  <div className="bg-slate-950 border border-emerald-500/30 rounded-xl p-3">
                    <span className="text-[11px] text-emerald-300 block">صفوف صالحة</span>
                    <strong className="text-emerald-400 font-mono tabular-nums">{excelPreview.validCount}</strong>
                  </div>
                  <div className="bg-slate-950 border border-amber-500/30 rounded-xl p-3">
                    <span className="text-[11px] text-amber-300 block">تحذيرات (تكرار / مورد)</span>
                    <strong className="text-amber-400 font-mono tabular-nums">{excelPreview.warningCount}</strong>
                  </div>
                  <div className="bg-slate-950 border border-rose-500/30 rounded-xl p-3">
                    <span className="text-[11px] text-rose-300 block">أخطاء حرجة</span>
                    <strong className="text-rose-400 font-mono tabular-nums">{excelPreview.errorCount}</strong>
                  </div>
                </div>

                {excelPreview.fileError && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 font-bold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{excelPreview.fileError}</span>
                  </div>
                )}

                {excelPreview.rows.length > 0 && (
                  <>
                    <div className="flex flex-wrap items-center gap-4 bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                      <label className="flex items-center gap-2 cursor-pointer text-slate-200 font-semibold">
                        <input
                          type="checkbox"
                          checked={updateDuplicatesOnImport}
                          onChange={(e) => setUpdateDuplicatesOnImport(e.target.checked)}
                          className="accent-amber-500 w-4 h-4"
                        />
                        <span>تحديث المنتجات المكررة (نفس الشركة والموديل) بدلاً من تجاهلها</span>
                      </label>
                      {excelPreview.missingSupplierNames.length > 0 && (
                        <label className="flex items-center gap-2 cursor-pointer text-amber-300 font-semibold">
                          <input
                            type="checkbox"
                            checked={autoCreateSuppliersOnImport}
                            onChange={(e) => setAutoCreateSuppliersOnImport(e.target.checked)}
                            className="accent-emerald-500 w-4 h-4"
                          />
                          <span>
                            إنشاء الموردين الجدد تلقائياً ({excelPreview.missingSupplierNames.join('، ')})
                          </span>
                        </label>
                      )}
                    </div>

                    <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-x-auto max-h-72 overflow-y-auto">
                      <table className="w-full text-right text-[11px] text-slate-300">
                        <thead className="bg-slate-900 text-slate-400 border-b border-slate-800 sticky top-0">
                          <tr>
                            <th className="p-2.5">#</th>
                            <th className="p-2.5">الحالة</th>
                            <th className="p-2.5">المورد</th>
                            <th className="p-2.5">المنتج والموديل</th>
                            <th className="p-2.5">الشراء</th>
                            <th className="p-2.5">الربح</th>
                            <th className="p-2.5">البيع التلقائي</th>
                            <th className="p-2.5">الكمية</th>
                            <th className="p-2.5">ملاحظات الفحص</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800">
                          {excelPreview.rows.map((r) => (
                            <tr key={r.rowNumber} className="hover:bg-slate-900/50">
                              <td className="p-2.5 font-mono text-slate-400">{r.rowNumber}</td>
                              <td className="p-2.5">
                                <span
                                  className={`px-2 py-0.5 rounded font-bold border ${
                                    r.status === 'error'
                                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                                      : r.status === 'warning'
                                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                  }`}
                                >
                                  {r.status === 'error' ? 'خطأ' : r.status === 'warning' ? 'تحذير' : 'صالح'}
                                </span>
                              </td>
                              <td className="p-2.5 text-slate-200">{r.supplierName || '—'}</td>
                              <td className="p-2.5">
                                <div className="font-bold text-white">{r.productName || '—'}</div>
                                <div className="text-[10px] text-slate-400">
                                  {r.brand} • {r.model}
                                </div>
                              </td>
                              <td className="p-2.5 font-mono tabular-nums text-amber-300">
                                {r.purchasePrice} ₪
                              </td>
                              <td className="p-2.5 font-mono tabular-nums text-sky-300">
                                {r.profitPercentage}%
                              </td>
                              <td className="p-2.5 font-mono tabular-nums text-emerald-400 font-bold">
                                {r.sellingPrice} ₪
                              </td>
                              <td className="p-2.5 font-mono tabular-nums">
                                {r.quantity > 0 ? r.quantity : 20}
                              </td>
                              <td className="p-2.5 text-[10px]">
                                {r.errors.length > 0 && (
                                  <div className="text-rose-400 font-bold">{r.errors.join(' | ')}</div>
                                )}
                                {r.warnings.length > 0 && (
                                  <div className="text-amber-300">{r.warnings.join(' | ')}</div>
                                )}
                                {r.errors.length === 0 && r.warnings.length === 0 && (
                                  <span className="text-emerald-400">جاهز للاستيراد</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    disabled={excelImporting}
                    onClick={() => setIsExcelModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700"
                  >
                    إغلاق
                  </button>
                  <button
                    type="button"
                    disabled={!excelPreview.canExecute || excelImporting}
                    onClick={handleExecuteExcelImport}
                    className="px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-black flex items-center gap-1.5"
                  >
                    {excelImporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    <span>تأكيد واستيراد المنتجات ({excelPreview.validCount + excelPreview.warningCount})</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Batch Landed Cost Calculator Modal */}
      {isLandedCostModalOpen && canViewFinancials && onUpdateProduct && (
        <LandedCostCalculatorModal
          isOpen={isLandedCostModalOpen}
          onClose={() => setIsLandedCostModalOpen(false)}
          products={products}
          onApplyProductsUpdate={(updates) => {
            updates.forEach(({ product, reason }) => {
              onUpdateProduct(product, { reason, source: 'manual' });
            });
          }}
        />
      )}
    </div>
  );
};
