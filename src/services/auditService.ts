import * as XLSX from 'xlsx';
import { AuditLogRecord, Product, Supplier, UserRole } from '../types';

export interface AuditActorContext {
  email: string;
  displayName?: string;
  name?: string;
  role?: UserRole | string;
}

function makeAuditId(prefix: string): string {
  return `aud-${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function buildPriceAuditLog(params: {
  product: Product;
  oldPurchasePrice: number;
  newPurchasePrice: number;
  oldSalePrice: number;
  newSalePrice: number;
  oldProfitPercentage: number;
  newProfitPercentage: number;
  reason: string;
  actor: AuditActorContext;
}): AuditLogRecord {
  return {
    id: makeAuditId('prc'),
    entityType: 'price',
    entityId: params.product.id,
    entityName: `${params.product.name}${params.product.model ? ` (${params.product.model})` : ''}`,
    operationType: 'price_change',
    fieldChanged: 'pricing',
    oldValue: `شراء: ${params.oldPurchasePrice} | بيع: ${params.oldSalePrice} | ربح: ${params.oldProfitPercentage}%`,
    newValue: `شراء: ${params.newPurchasePrice} | بيع: ${params.newSalePrice} | ربح: ${params.newProfitPercentage}%`,
    oldPurchasePrice: params.oldPurchasePrice,
    newPurchasePrice: params.newPurchasePrice,
    oldSalePrice: params.oldSalePrice,
    newSalePrice: params.newSalePrice,
    oldProfitPercentage: params.oldProfitPercentage,
    newProfitPercentage: params.newProfitPercentage,
    supplierName: params.product.supplierName,
    reason: params.reason.trim() || 'تحديث السعر',
    performedBy: params.actor.email,
    performedByName: params.actor.displayName || params.actor.name || params.actor.email,
    performedByRole: params.actor.role || 'admin',
    timestampIso: new Date().toISOString(),
    status: 'success',
  };
}

export function buildInventoryAuditLog(params: {
  product: Product;
  operationType: 'stock_added' | 'stock_deducted' | 'stock_reserved' | 'reservation_released' | 'stock_reset';
  oldQty: number;
  newQty: number;
  reason: string;
  actor: AuditActorContext;
}): AuditLogRecord {
  return {
    id: makeAuditId('inv'),
    entityType: 'inventory',
    entityId: params.product.id,
    entityName: `${params.product.name}${params.product.model ? ` (${params.product.model})` : ''}`,
    operationType: params.operationType,
    fieldChanged: params.operationType === 'stock_reserved' || params.operationType === 'reservation_released' ? 'reservedQty' : 'stockQty',
    oldValue: String(params.oldQty),
    newValue: String(params.newQty),
    quantityDelta: Number((params.newQty - params.oldQty).toFixed(2)),
    supplierName: params.product.supplierName,
    reason: params.reason.trim() || 'تعديل كمية المخزون',
    performedBy: params.actor.email,
    performedByName: params.actor.displayName || params.actor.name || params.actor.email,
    performedByRole: params.actor.role || 'admin',
    timestampIso: new Date().toISOString(),
    status: 'success',
  };
}

export function buildProductLifecycleAuditLog(params: {
  product: Product;
  operationType: 'create' | 'update' | 'delete' | 'excel_import';
  fieldChanged?: string;
  oldValue?: string;
  newValue?: string;
  reason?: string;
  actor: AuditActorContext;
}): AuditLogRecord {
  return {
    id: makeAuditId('prd'),
    entityType: 'product',
    entityId: params.product.id,
    entityName: `${params.product.name}${params.product.model ? ` (${params.product.model})` : ''}`,
    operationType: params.operationType,
    fieldChanged: params.fieldChanged,
    oldValue: params.oldValue,
    newValue: params.newValue,
    supplierName: params.product.supplierName,
    reason: params.reason,
    performedBy: params.actor.email,
    performedByName: params.actor.displayName || params.actor.name || params.actor.email,
    performedByRole: params.actor.role || 'admin',
    timestampIso: new Date().toISOString(),
    status: 'success',
  };
}

export function buildSupplierAuditLog(params: {
  supplier: Supplier;
  operationType: 'create' | 'update' | 'delete' | 'archive';
  fieldChanged?: string;
  oldValue?: string;
  newValue?: string;
  reason?: string;
  actor: AuditActorContext;
}): AuditLogRecord {
  return {
    id: makeAuditId('sup'),
    entityType: 'supplier',
    entityId: params.supplier.id,
    entityName: params.supplier.companyName || params.supplier.name,
    operationType: params.operationType,
    fieldChanged: params.fieldChanged,
    oldValue: params.oldValue,
    newValue: params.newValue,
    supplierName: params.supplier.companyName || params.supplier.name,
    reason: params.reason,
    performedBy: params.actor.email,
    performedByName: params.actor.displayName || params.actor.name || params.actor.email,
    performedByRole: params.actor.role || 'admin',
    timestampIso: new Date().toISOString(),
    status: 'success',
  };
}

export function buildSecurityOrUserAuditLog(params: {
  entityType: 'user' | 'security';
  entityId: string;
  entityName: string;
  operationType: 'create' | 'update' | 'delete' | 'role_change' | 'permission_denied' | 'validation_failed';
  fieldChanged?: string;
  oldValue?: string;
  newValue?: string;
  reason: string;
  actor: AuditActorContext;
  status?: 'success' | 'failed';
}): AuditLogRecord {
  return {
    id: makeAuditId('sec'),
    entityType: params.entityType,
    entityId: params.entityId,
    entityName: params.entityName,
    operationType: params.operationType,
    fieldChanged: params.fieldChanged,
    oldValue: params.oldValue,
    newValue: params.newValue,
    reason: params.reason,
    performedBy: params.actor.email,
    performedByName: params.actor.displayName || params.actor.name || params.actor.email,
    performedByRole: params.actor.role || 'user',
    timestampIso: new Date().toISOString(),
    status: params.status || (params.operationType === 'permission_denied' || params.operationType === 'validation_failed' ? 'failed' : 'success'),
  };
}

export function buildQuotationPricingAuditLog(params: {
  quotationId: string;
  quotationNumber: string;
  operationType: 'pricing_override' | 'approval_requested' | 'approval_granted' | 'approval_rejected';
  fieldChanged?: string;
  oldValue?: string;
  newValue?: string;
  oldProfitPercentage?: number;
  newProfitPercentage?: number;
  oldSalePrice?: number;
  newSalePrice?: number;
  reason: string;
  actor: AuditActorContext;
}): AuditLogRecord {
  return {
    id: makeAuditId('qpr'),
    entityType: 'quotation',
    entityId: params.quotationId,
    entityName: params.quotationNumber,
    operationType: params.operationType,
    fieldChanged: params.fieldChanged || 'pricingCompliance',
    oldValue: params.oldValue,
    newValue: params.newValue,
    oldProfitPercentage: params.oldProfitPercentage,
    newProfitPercentage: params.newProfitPercentage,
    oldSalePrice: params.oldSalePrice,
    newSalePrice: params.newSalePrice,
    reason: params.reason.trim() || 'إجراء رقابة تسعير',
    performedBy: params.actor.email,
    performedByName: params.actor.displayName || params.actor.name || params.actor.email,
    performedByRole: params.actor.role || 'admin',
    timestampIso: new Date().toISOString(),
    status: 'success',
  };
}

export const AUDIT_OPERATION_LABELS: Record<AuditLogRecord['operationType'], string> = {
  create: 'إضافة سجل',
  update: 'تحديث بيانات',
  delete: 'حذف سجل',
  archive: 'أرشفة / تغيير حالة',
  price_change: 'تعديل السعر والربح',
  pricing_override: 'استثناء / تعديل تسعير عرض',
  approval_requested: 'طلب اعتماد استثناء سعر',
  approval_granted: 'موافقة الإدارة على التسعير',
  approval_rejected: 'رفض استثناء التسعير',
  stock_added: 'إضافة مخزون',
  stock_deducted: 'خصم مخزون',
  stock_reserved: 'حجز مخزون',
  reservation_released: 'تحرير حجز مخزون',
  stock_reset: 'تصفير مخزون',
  excel_import: 'استيراد Excel',
  role_change: 'تعديل صلاحية مستخدم',
  permission_denied: 'محاولة غير مصرح بها',
  validation_failed: 'فشل تحقق من المدخلات',
};

export const AUDIT_ENTITY_LABELS: Record<AuditLogRecord['entityType'], string> = {
  price: 'الأسعار',
  inventory: 'المخزون',
  supplier: 'الموردون',
  product: 'المنتجات',
  quotation: 'عروض الأسعار',
  user: 'المستخدمون',
  security: 'الأمان والرقابة',
};

export function exportAuditLogsToExcel(logs: AuditLogRecord[], fileName = 'rawafid_audit_logs.xlsx'): void {
  const rows = logs.map((l) => ({
    'التاريخ والوقت': l.timestampIso.replace('T', ' ').slice(0, 19),
    'القسم': AUDIT_ENTITY_LABELS[l.entityType] || l.entityType,
    'العملية': AUDIT_OPERATION_LABELS[l.operationType] || l.operationType,
    'السجل / المنتج': l.entityName,
    'المورد': l.supplierName || '—',
    'الحقل المعدل': l.fieldChanged || '—',
    'القيمة السابقة': l.oldValue || '—',
    'القيمة الجديدة': l.newValue || '—',
    'السبب': l.reason || '—',
    'المستخدم': l.performedByName || l.performedBy,
    'البريد الإلكتروني': l.performedBy,
    'الدور': l.performedByRole || '—',
    'الحالة': l.status === 'failed' ? 'مرفوضة / فاشلة' : 'ناجحة',
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 20 },
    { wch: 14 },
    { wch: 18 },
    { wch: 30 },
    { wch: 24 },
    { wch: 16 },
    { wch: 28 },
    { wch: 28 },
    { wch: 30 },
    { wch: 22 },
    { wch: 26 },
    { wch: 14 },
    { wch: 14 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'AuditLogs');
  XLSX.writeFile(wb, fileName);
}

export function exportAuditLogsToCsv(logs: AuditLogRecord[], fileName = 'rawafid_audit_logs.csv'): void {
  const headers = [
    'التاريخ والوقت',
    'القسم',
    'العملية',
    'السجل',
    'المورد',
    'الحقل',
    'القيمة السابقة',
    'القيمة الجديدة',
    'السبب',
    'المستخدم',
    'الدور',
    'الحالة',
  ];
  const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = logs.map((l) =>
    [
      l.timestampIso.replace('T', ' ').slice(0, 19),
      AUDIT_ENTITY_LABELS[l.entityType] || l.entityType,
      AUDIT_OPERATION_LABELS[l.operationType] || l.operationType,
      l.entityName,
      l.supplierName || '',
      l.fieldChanged || '',
      l.oldValue || '',
      l.newValue || '',
      l.reason || '',
      `${l.performedByName || ''} (${l.performedBy})`,
      l.performedByRole || '',
      l.status === 'failed' ? 'فاشلة' : 'ناجحة',
    ]
      .map(escape)
      .join(',')
  );
  const csv = '\uFEFF' + [headers.map(escape).join(','), ...lines].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
