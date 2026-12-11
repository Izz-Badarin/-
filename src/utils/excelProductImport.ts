import * as XLSX from 'xlsx';
import {
  ExcelImportPreviewResult,
  ExcelImportPreviewRow,
  Product,
  Supplier,
} from '../types';
import {
  calculateSellingPriceFromPurchase,
  getDefaultProfitPercentageForCategory,
  normalizeCategoryInput,
} from './pricingPolicy';

export const EXCEL_TEMPLATE_COLUMNS = [
  'sku',
  'supplier_name',
  'category',
  'brand',
  'product_name',
  'name_en',
  'model',
  'subcategory',
  'unit',
  'purchase_price',
  'selling_price',
  'wholesale_price',
  'min_selling_price',
  'quantity',
  'warranty',
  'barcode',
] as const;

export const EXCEL_REQUIRED_COLUMNS = [
  'supplier_name',
  'category',
  'brand',
  'product_name',
  'model',
  'purchase_price',
] as const;

export const EXCEL_TEMPLATE_SAMPLE_ROWS: Array<Record<string, string | number>> = [
  {
    sku: 'INV-DEYE-12K',
    supplier_name: 'ما تحت الشمس (التلاحمة)',
    category: 'inverter',
    brand: 'Deye',
    product_name: 'Hybrid Low Voltage 12kW',
    name_en: 'Deye Hybrid LV 12kW Inverter',
    model: 'SUN-12K-SG05LP3-EU-SM2',
    subcategory: 'عاكس هجين 3 فاز',
    unit: 'جهاز',
    purchase_price: 6500,
    selling_price: 7800,
    wholesale_price: 7300,
    min_selling_price: 7100,
    quantity: 20,
    warranty: '5 سنوات',
    barcode: '',
  },
  {
    sku: 'BAT-BOSG-5K',
    supplier_name: 'ما تحت الشمس (التلاحمة)',
    category: 'battery',
    brand: 'Deye',
    product_name: 'BOS-G Pro High Voltage 5kWh',
    name_en: 'Deye BOS-G Pro 5kWh HV Battery',
    model: 'BOS-G Pro',
    subcategory: 'بطاريات فولتية عالية',
    unit: 'بطارية',
    purchase_price: 2800,
    selling_price: 3360,
    wholesale_price: 3150,
    min_selling_price: 3000,
    quantity: 20,
    warranty: '10 سنوات',
    barcode: '',
  },
  {
    sku: 'PAN-JINKO-620',
    supplier_name: 'ما تحت الشمس (التلاحمة)',
    category: 'solar_panel',
    brand: 'Jinko',
    product_name: 'Jinko Tiger Neo 620W',
    name_en: 'Jinko Tiger Neo N-Type 620W',
    model: '66HL4M-BDV',
    subcategory: 'ألواح N-Type ثنائية الوجه',
    unit: 'لوح',
    purchase_price: 350,
    selling_price: 420,
    wholesale_price: 395,
    min_selling_price: 380,
    quantity: 20,
    warranty: '12 سنة مصنعية + 25 سنة إنتاج',
    barcode: '',
  },
];

export function buildProductsTemplateWorkbook(): XLSX.WorkBook {
  const ws = XLSX.utils.json_to_sheet(EXCEL_TEMPLATE_SAMPLE_ROWS, {
    header: [...EXCEL_TEMPLATE_COLUMNS],
  });
  ws['!cols'] = [
    { wch: 28 }, // supplier_name
    { wch: 16 }, // category
    { wch: 16 }, // brand
    { wch: 30 }, // product_name
    { wch: 26 }, // model
    { wch: 16 }, // purchase_price
    { wch: 12 }, // quantity
    { wch: 28 }, // warranty
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Products');
  return wb;
}

export function downloadProductsExcelTemplate(): void {
  const wb = buildProductsTemplateWorkbook();
  XLSX.writeFile(wb, 'products_import_template.xlsx');
}

function normalizeHeaderKey(key: string): string {
  return String(key || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_');
}

export function isAllowedExcelFilename(fileName: string): boolean {
  const lower = String(fileName || '').trim().toLowerCase();
  return lower.endsWith('.xlsx') || lower.endsWith('.xls');
}

export function parseAndValidateExcelBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  existingProducts: Product[],
  existingSuppliers: Supplier[]
): ExcelImportPreviewResult {
  if (!isAllowedExcelFilename(fileName)) {
    return {
      fileName,
      totalRows: 0,
      validCount: 0,
      warningCount: 0,
      errorCount: 1,
      missingColumns: [],
      missingSupplierNames: [],
      fileError: 'صيغة الملف غير مدعومة. يرجى رفع ملف Excel بصيغة .xlsx أو .xls فقط (يُرفض CSV).',
      rows: [],
      canExecute: false,
    };
  }

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: 'array' });
  } catch {
    return {
      fileName,
      totalRows: 0,
      validCount: 0,
      warningCount: 0,
      errorCount: 1,
      missingColumns: [],
      missingSupplierNames: [],
      fileError: 'تعذر قراءة ملف Excel. تأكد من أن الملف غير تالف وبصيغة .xlsx صحيحة.',
      rows: [],
      canExecute: false,
    };
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return {
      fileName,
      totalRows: 0,
      validCount: 0,
      warningCount: 0,
      errorCount: 1,
      missingColumns: [...EXCEL_REQUIRED_COLUMNS],
      missingSupplierNames: [],
      fileError: 'ملف Excel فارغ ولا يحتوي على أوراق عمل.',
      rows: [],
      canExecute: false,
    };
  }

  const sheet = workbook.Sheets[firstSheetName];
  const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  if (!rawMatrix || rawMatrix.length === 0) {
    return {
      fileName,
      totalRows: 0,
      validCount: 0,
      warningCount: 0,
      errorCount: 1,
      missingColumns: [...EXCEL_REQUIRED_COLUMNS],
      missingSupplierNames: [],
      fileError: 'الورقة الأولى داخل الملف فارغة.',
      rows: [],
      canExecute: false,
    };
  }

  const rawHeaders = (rawMatrix[0] || []).map((cell) => normalizeHeaderKey(String(cell || '')));
  const missingColumns = EXCEL_REQUIRED_COLUMNS.filter((col) => !rawHeaders.includes(col));

  if (missingColumns.length > 0) {
    return {
      fileName,
      totalRows: Math.max(0, rawMatrix.length - 1),
      validCount: 0,
      warningCount: 0,
      errorCount: missingColumns.length,
      missingColumns: [...missingColumns],
      missingSupplierNames: [],
      fileError: `الأعمدة الإلزامية التالية مفقودة في الصف الأول: ${missingColumns.join('، ')}`,
      rows: [],
      canExecute: false,
    };
  }

  const colIndex = new Map<string, number>();
  rawHeaders.forEach((h, idx) => {
    if (h && !colIndex.has(h)) colIndex.set(h, idx);
  });

  const existingByBrandModel = new Map<string, Product>();
  const existingBySku = new Map<string, Product>();
  existingProducts.forEach((p) => {
    const k = `${String(p.brand || '').trim().toLowerCase()}::${String(p.model || '').trim().toLowerCase()}`;
    if (k !== '::') existingByBrandModel.set(k, p);
    const skuKey = String(p.sku || '').trim().toLowerCase();
    if (skuKey) existingBySku.set(skuKey, p);
  });

  const existingSupMap = new Map<string, Supplier>();
  existingSuppliers.forEach((s) => {
    if (s.name?.trim()) existingSupMap.set(s.name.trim().toLowerCase(), s);
    if (s.companyName?.trim()) existingSupMap.set(s.companyName.trim().toLowerCase(), s);
  });

  const seenInFileKeys = new Set<string>();
  const seenInFileSkus = new Set<string>();
  const missingSupSet = new Set<string>();
  const rows: ExcelImportPreviewRow[] = [];

  for (let i = 1; i < rawMatrix.length; i += 1) {
    const arr = rawMatrix[i] || [];
    const isEmptyRow = arr.every((c) => String(c ?? '').trim() === '');
    if (isEmptyRow) continue;

    const getVal = (col: string): unknown => {
      const idx = colIndex.get(col);
      return idx !== undefined ? arr[idx] : '';
    };

    const rowNumber = i + 1;
    const supplierName = String(getVal('supplier_name') ?? '').trim();
    const rawCategory = String(getVal('category') ?? '').trim();
    const brand = String(getVal('brand') ?? '').trim();
    const productName = String(getVal('product_name') ?? '').trim();
    const model = String(getVal('model') ?? '').trim();
    const rawPrice = getVal('purchase_price');
    const rawQty = getVal('quantity');
    const warranty = String(getVal('warranty') ?? '').trim() || '5 سنوات';

    const errors: string[] = [];
    const warnings: string[] = [];

    if (!productName) errors.push('اسم المنتج (product_name) مطلوب');
    if (!model) errors.push('الموديل (model) مطلوب');
    if (!brand) errors.push('الشركة المصنعة (brand) مطلوبة');
    if (!supplierName) errors.push('اسم المورد (supplier_name) مطلوب');

    const purchasePriceNum =
      typeof rawPrice === 'number' ? rawPrice : Number(String(rawPrice ?? '').replace(/,/g, '').trim());
    if (!Number.isFinite(purchasePriceNum) || purchasePriceNum <= 0) {
      errors.push('سعر الشراء غير صالح (يجب أن يكون رقماً موجباً أكبر من 0)');
    }

    let quantityNum = 0;
    if (String(rawQty ?? '').trim() !== '') {
      quantityNum =
        typeof rawQty === 'number' ? rawQty : Number(String(rawQty ?? '').replace(/,/g, '').trim());
      if (!Number.isFinite(quantityNum) || quantityNum < 0) {
        errors.push('الكمية غير صالحة (لا يُسمح بكمية سالبة)');
      }
    }

    const catInfo = normalizeCategoryInput(rawCategory);
    if (!catInfo) {
      errors.push(`التصنيف غير معروف ("${rawCategory || 'فارغ'}")`);
    }

    const matchedSupplier = supplierName ? existingSupMap.get(supplierName.toLowerCase()) : undefined;
    const isMissingSupplier = Boolean(supplierName && !matchedSupplier);
    if (isMissingSupplier) {
      missingSupSet.add(supplierName);
      warnings.push(`المورد "${supplierName}" غير موجود في النظام (يمكن إنشاؤه تلقائياً عند الاستيراد)`);
    }

    const skuVal = String(getVal('sku') ?? '').trim();
    const skuKey = skuVal.toLowerCase();
    const dupKey = `${brand.toLowerCase()}::${model.toLowerCase()}`;
    const existingSkuDup = skuKey ? existingBySku.get(skuKey) : undefined;
    const existingDuplicate =
      existingSkuDup || (brand && model ? existingByBrandModel.get(dupKey) : undefined);

    let isDuplicate = false;
    if (skuKey && seenInFileSkus.has(skuKey)) {
      errors.push(`رمز الصنف (SKU: ${skuVal}) مكرر داخل نفس ملف Excel`);
    } else if (existingSkuDup) {
      isDuplicate = true;
      warnings.push(`رمز الصنف (SKU: ${skuVal}) مستخدم مسبقاً للصنف «${existingSkuDup.name}» — سيتم تحديثه أو تجاهله`);
    } else if (existingDuplicate) {
      isDuplicate = true;
      warnings.push(`منتج موجود مسبقاً (${existingDuplicate.name}) — سيتم تحديث بياناته أو تجاهله حسب اختيارك`);
    } else if (brand && model && seenInFileKeys.has(dupKey)) {
      isDuplicate = true;
      warnings.push('منتج مكرر داخل نفس ملف Excel');
    }
    if (brand && model) seenInFileKeys.add(dupKey);
    if (skuKey) seenInFileSkus.add(skuKey);

    const resolvedCategory = catInfo?.category || 'accessories';
    const profitPercentage = getDefaultProfitPercentageForCategory(resolvedCategory);
    const rawSelling = getVal('selling_price');
    const parsedSelling =
      typeof rawSelling === 'number' ? rawSelling : Number(String(rawSelling ?? '').replace(/,/g, '').trim());
    const sellingPrice =
      Number.isFinite(parsedSelling) && parsedSelling > 0
        ? parsedSelling
        : Number.isFinite(purchasePriceNum) && purchasePriceNum > 0
          ? calculateSellingPriceFromPurchase(purchasePriceNum, profitPercentage)
          : 0;

    const parseOptionalNum = (val: unknown): number | undefined => {
      if (String(val ?? '').trim() === '') return undefined;
      const n = typeof val === 'number' ? val : Number(String(val ?? '').replace(/,/g, '').trim());
      return Number.isFinite(n) && n >= 0 ? n : undefined;
    };
    const productNameEn = String(getVal('name_en') ?? '').trim() || undefined;
    const subcategory = String(getVal('subcategory') ?? '').trim() || undefined;
    const unit = String(getVal('unit') ?? '').trim() || undefined;
    const barcode = String(getVal('barcode') ?? '').trim() || undefined;
    const wholesalePrice = parseOptionalNum(getVal('wholesale_price'));
    const minSellingPrice = parseOptionalNum(getVal('min_selling_price'));

    const status: ExcelImportPreviewRow['status'] =
      errors.length > 0 ? 'error' : warnings.length > 0 ? 'warning' : 'valid';

    rows.push({
      rowNumber,
      sku: skuVal || undefined,
      barcode,
      supplierName,
      supplierId: matchedSupplier?.id,
      rawCategory,
      category: resolvedCategory,
      subcategory,
      brand,
      productName,
      productNameEn,
      model,
      unit,
      purchasePrice: Number.isFinite(purchasePriceNum) ? purchasePriceNum : 0,
      profitPercentage,
      sellingPrice,
      wholesalePrice,
      minSellingPrice,
      quantity: Number.isFinite(quantityNum) && quantityNum >= 0 ? quantityNum : 0,
      warranty,
      status,
      errors,
      warnings,
      isDuplicate,
      existingProductId: existingDuplicate?.id,
      missingSupplier: isMissingSupplier,
    });
  }

  const validCount = rows.filter((r) => r.status === 'valid').length;
  const warningCount = rows.filter((r) => r.status === 'warning').length;
  const errorCount = rows.filter((r) => r.status === 'error').length;

  return {
    fileName,
    totalRows: rows.length,
    validCount,
    warningCount,
    errorCount,
    missingColumns: [],
    missingSupplierNames: Array.from(missingSupSet),
    rows,
    canExecute: rows.length > 0 && errorCount === 0,
  };
}

export function exportProductsCatalogToXlsx(products: Product[], filePrefix = 'rawafid-products-catalog'): string {
  const rows = products.map((p) => ({
    sku: p.sku || '',
    product_name: p.name,
    name_en: p.nameEn || '',
    category: p.category,
    subcategory: p.subcategory || '',
    brand: p.brand || '',
    model: p.model || '',
    unit: p.unit || 'قطعة',
    purchase_price: Number(p.costPrice || p.supplierPrice || 0),
    selling_price: Number(p.sellingPrice || 0),
    wholesale_price: Number(p.wholesalePrice || 0),
    min_selling_price: Number(p.minSellingPrice || 0),
    default_discount_pct: Number(p.defaultDiscountPercent || 0),
    quantity: Number(p.stockQty || 0),
    min_limit: Number(p.minLimit || 0),
    supplier_name: p.supplierName || '',
    warranty: p.warranty || '',
    barcode: p.barcode || '',
    active: p.active !== false ? 'نشط' : 'غير نشط',
    specs: p.specs || '',
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!views'] = [{ rightToLeft: true }];
  ws['!cols'] = [
    { wch: 16 },
    { wch: 30 },
    { wch: 26 },
    { wch: 14 },
    { wch: 18 },
    { wch: 16 },
    { wch: 22 },
    { wch: 10 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 12 },
    { wch: 10 },
    { wch: 10 },
    { wch: 24 },
    { wch: 24 },
    { wch: 16 },
    { wch: 10 },
    { wch: 34 },
  ];
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, 'Products');
  const dateStamp = new Date().toISOString().split('T')[0];
  const filename = `${filePrefix}-${dateStamp}.xlsx`;
  XLSX.writeFile(wb, filename, { compression: true });
  return filename;
}
