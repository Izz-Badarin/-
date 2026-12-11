import * as XLSX from 'xlsx';
import { AppSettings, DailySale, ExpenseRecord, Invoice, JournalEntry, Partner, TechnicianPayroll } from '../types';
import { convertIlsToDisplay, DEFAULT_APP_SETTINGS, formatMoney, getCurrencySymbol } from './settings';

export type ExportScope = 'all' | 'journal' | 'summary';
export type ExportFormat = 'csv' | 'xlsx';

export interface FinancialExportPayload {
  journalEntries: JournalEntry[];
  invoices: Invoice[];
  expenses: ExpenseRecord[];
  dailySales: DailySale[];
  payrolls: TechnicianPayroll[];
  partners: Partner[];
  periodLabel?: string;
}

type CellValue = string | number | boolean | null | undefined;

interface SheetDefinition {
  name: string;
  headers: string[];
  rows: CellValue[][];
  totalsRow?: CellValue[];
}

const EXPENSE_CATEGORY_LABELS: Record<ExpenseRecord['category'], string> = {
  transport: 'نقل وشحن',
  tools: 'أدوات ومعدات',
  salaries: 'رواتب',
  office: 'مكتبية وإدارية',
  fuel: 'وقود وسيارات',
  maintenance: 'صيانة',
  other: 'أخرى',
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  cash: 'نقداً',
  bank_transfer: 'تحويل بنكي',
  check: 'شيك',
  credit: 'آجل / ذمم',
};

const STATUS_LABELS: Record<string, string> = {
  paid: 'مدفوعة / مسددة',
  partial: 'مدفوعة جزئياً',
  unpaid: 'غير مدفوعة',
  pending: 'قيد الانتظار',
  canceled: 'ملغاة',
};

function sanitizeText(value: string): string {
  // Strip invalid XML 1.0 control characters
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

function escapeCsvCell(value: CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  if (typeof value === 'boolean') {
    return value ? 'نعم' : 'لا';
  }
  let text = sanitizeText(String(value));
  // Neutralize potential spreadsheet formula injection for string values
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function getDateStamp(): string {
  return new Date().toISOString().split('T')[0];
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildFinancialMetrics(data: FinancialExportPayload) {
  const validDailySales = data.dailySales.filter((s) => s.status !== 'canceled');
  const validInvoices = data.invoices.filter((i) => i.status !== 'canceled');
  const saleInvoiceNumbers = new Set(
    validDailySales.map((s) => s.invoiceNumber.trim().toLowerCase()).filter(Boolean)
  );
  const nonDupInvoices = validInvoices.filter(
    (inv) => !saleInvoiceNumbers.has(inv.invoiceNumber.trim().toLowerCase())
  );

  const totalRevenue =
    validDailySales.reduce((sum, s) => sum + s.amount, 0) +
    nonDupInvoices.reduce((sum, i) => sum + i.totalAmount, 0);
  const totalSalesTax =
    validDailySales.reduce((sum, s) => sum + (s.tax || 0), 0) +
    nonDupInvoices.reduce((sum, i) => sum + (i.taxAmount || 0), 0);
  const totalExpenses = data.expenses.reduce((sum, e) => sum + e.amount, 0);
  const paidPayrolls = data.payrolls
    .filter((p) => p.status === 'paid')
    .reduce((sum, p) => sum + p.amount, 0);
  const pendingPayrolls = data.payrolls
    .filter((p) => p.status !== 'paid')
    .reduce((sum, p) => sum + p.amount, 0);
  const netProfit = totalRevenue - (totalExpenses + paidPayrolls);

  const totalInvoiced = validInvoices.reduce((sum, i) => sum + i.totalAmount, 0);
  const totalInvoiceSubTotal = validInvoices.reduce((sum, i) => sum + i.subTotal, 0);
  const totalInvoiceTax = validInvoices.reduce((sum, i) => sum + i.taxAmount, 0);
  const paidInvoicesTotal = validInvoices
    .filter((i) => i.status === 'paid')
    .reduce((sum, i) => sum + i.totalAmount, 0);
  const unpaidInvoicesTotal = validInvoices
    .filter((i) => i.status !== 'paid')
    .reduce((sum, i) => sum + i.totalAmount, 0);

  const totalJournalVolume = data.journalEntries.reduce((sum, j) => sum + j.amount, 0);

  return {
    validDailySalesCount: validDailySales.length,
    validInvoicesCount: validInvoices.length,
    totalRevenue,
    totalSalesTax,
    totalExpenses,
    paidPayrolls,
    pendingPayrolls,
    netProfit,
    totalInvoiced,
    totalInvoiceSubTotal,
    totalInvoiceTax,
    paidInvoicesTotal,
    unpaidInvoicesTotal,
    totalJournalVolume,
  };
}

function buildSheets(data: FinancialExportPayload, scope: ExportScope, settings: AppSettings = DEFAULT_APP_SETTINGS): SheetDefinition[] {
  const metrics = buildFinancialMetrics(data);
  const sym = getCurrencySymbol(settings);
  const conv = (val: number) => convertIlsToDisplay(val, settings);
  const companyLabel = settings.companyNameAr || 'شركة الروافد لحلول الطاقة البديلة';
  const exportTimestamp = new Date().toLocaleString('ar-EG');

  const periodText = data.periodLabel || 'كامل الفترات المسجلة';

  const summarySheet: SheetDefinition = {
    name: 'الملخص المالي',
    headers: ['البند المالي', 'التصنيف', `القيمة (${sym})`, 'ملاحظات'],
    rows: [
      ['تاريخ الأرشفة والتصدير', 'معلومات الأرشيف', exportTimestamp, `${companyLabel} (${settings.officialCurrency})`],
      ['الفترة المشمولة بالأرشفة', 'نطاق التقرير', periodText, 'نطاق التصفية الزمني المحدد عند التصدير'],
      ['إجمالي الإيرادات (المبيعات والفواتير المعتمدة)', 'الإيرادات', conv(metrics.totalRevenue), `${metrics.validDailySalesCount} مبيعات يومية معتمدة`],
      ['ضرائب المبيعات والفواتير', 'الضرائب', conv(metrics.totalSalesTax), 'إجمالي الضريبة المحتسبة (غير الملغاة)'],
      ['إجمالي المصاريف التشغيلية', 'المصاريف', conv(metrics.totalExpenses), `${data.expenses.length} سجل مصروف`],
      ['أجور الفنيين والمقاولين (المسددة)', 'الأجور', conv(metrics.paidPayrolls), `${data.payrolls.filter((p) => p.status === 'paid').length} دفعة مسددة`],
      ['أجور الفنيين (المعلقة)', 'التزامات', conv(metrics.pendingPayrolls), `${data.payrolls.filter((p) => p.status !== 'paid').length} دفعة قيد الانتظار`],
      ['صافي الربح التشغيلي (Net Profit)', 'الأرباح والخسائر', conv(metrics.netProfit), 'الإيرادات مطروحاً منها المصاريف والأجور المسددة'],
      ['إجمالي قيمة الفواتير الصادرة المعتمدة', 'الفوترة', conv(metrics.totalInvoiced), `${metrics.validInvoicesCount} فاتورة فعالة`],
      ['ضريبة القيمة المضافة على الفواتير', 'الضرائب', conv(metrics.totalInvoiceTax), 'VAT'],
      ['إجمالي الفواتير المحصلة', 'التحصيل', conv(metrics.paidInvoicesTotal), 'فواتير بحالة مدفوعة'],
      ['إجمالي الفواتير غير المحصلة / الجزئية', 'الذمم المدينة', conv(metrics.unpaidInvoicesTotal), 'متابعة التحصيل'],
      ['إجمالي حركة قيود اليومية', 'دفتر اليومية', conv(metrics.totalJournalVolume), `${data.journalEntries.length} قيد محاسبي`],
    ],
  };

  const expenseCategoriesMap: Record<string, number> = {};
  data.expenses.forEach((exp) => {
    const label = EXPENSE_CATEGORY_LABELS[exp.category] || exp.category;
    expenseCategoriesMap[label] = (expenseCategoriesMap[label] || 0) + exp.amount;
  });

  const expenseBreakdownRows: CellValue[][] = Object.entries(expenseCategoriesMap).map(([categoryName, amount]) => [
    categoryName,
    conv(amount),
    metrics.totalExpenses > 0 ? Number(((amount / metrics.totalExpenses) * 100).toFixed(1)) : 0,
  ]);

  const expenseBreakdownSheet: SheetDefinition = {
    name: 'توزيع المصاريف',
    headers: ['فئة المصروف', `المبلغ الإجمالي (${sym})`, 'النسبة من المصاريف (%)'],
    rows: expenseBreakdownRows,
    totalsRow: ['الإجمالي', conv(metrics.totalExpenses), expenseBreakdownRows.length > 0 ? 100 : 0],
  };

  const partnersSheet: SheetDefinition = {
    name: 'أرباح الشركاء',
    headers: [
      'اسم الشريك',
      'رقم التواصل',
      'نسبة الحصة (%)',
      `رأس المال المستثمر (${sym})`,
      `حصة الأرباح الصافية (${sym})`,
      `إجمالي حقوق الملكية (${sym})`,
      'العائد على الاستثمار (%)',
      'ملاحظات',
    ],
    rows: data.partners.map((partner) => {
      const partnerProfit = Math.round((metrics.netProfit * partner.sharePercentage) / 100);
      const totalEquity = partner.investedCapital + partnerProfit;
      const roi = partner.investedCapital > 0 ? Number(((partnerProfit / partner.investedCapital) * 100).toFixed(1)) : 0;
      return [
        partner.name,
        partner.phone,
        partner.sharePercentage,
        conv(partner.investedCapital),
        conv(partnerProfit),
        conv(totalEquity),
        roi,
        partner.notes || '',
      ];
    }),
    totalsRow: [
      'الإجمالي',
      '',
      data.partners.reduce((sum, p) => sum + p.sharePercentage, 0),
      conv(data.partners.reduce((sum, p) => sum + p.investedCapital, 0)),
      conv(data.partners.reduce((sum, p) => sum + Math.round((metrics.netProfit * p.sharePercentage) / 100), 0)),
      conv(
        data.partners.reduce(
          (sum, p) => sum + p.investedCapital + Math.round((metrics.netProfit * p.sharePercentage) / 100),
          0
        )
      ),
      '',
      '',
    ],
  };

  const journalSheet: SheetDefinition = {
    name: 'قيود اليومية',
    headers: ['رقم القيد', 'التاريخ', 'البيان (الوصف)', 'الحساب المدين (Debit)', 'الحساب الدائن (Credit)', `المبلغ (${sym})`],
    rows: data.journalEntries.map((je) => [
      je.id,
      je.date,
      je.description,
      je.debitAccount,
      je.creditAccount,
      conv(je.amount),
    ]),
    totalsRow: ['الإجمالي', '', `${data.journalEntries.length} قيد يومية`, '', '', conv(metrics.totalJournalVolume)],
  };

  const invoicesSheet: SheetDefinition = {
    name: 'الفواتير',
    headers: ['رقم الفاتورة', 'اسم العميل', 'تاريخ الإصدار', 'تاريخ الاستحقاق', `المبلغ الفرعي (${sym})`, `الضريبة (${sym})`, `الإجمالي (${sym})`, 'الحالة'],
    rows: data.invoices.map((inv) => [
      inv.invoiceNumber,
      inv.clientName,
      inv.issueDate,
      inv.dueDate,
      conv(inv.subTotal),
      conv(inv.taxAmount),
      conv(inv.totalAmount),
      STATUS_LABELS[inv.status] || inv.status,
    ]),
    totalsRow: [
      'الإجمالي (المعتمد)',
      '',
      '',
      '',
      conv(metrics.totalInvoiceSubTotal),
      conv(metrics.totalInvoiceTax),
      conv(metrics.totalInvoiced),
      '',
    ],
  };

  const dailySalesSheet: SheetDefinition = {
    name: 'المبيعات اليومية',
    headers: ['رقم الفاتورة', 'التاريخ', 'العميل', 'المشروع', `المبلغ (${sym})`, `الضريبة (${sym})`, 'طريقة الدفع', 'الحالة', 'المسؤول'],
    rows: data.dailySales.map((sale) => [
      sale.invoiceNumber,
      sale.date,
      sale.clientName,
      sale.projectName,
      conv(sale.amount),
      conv(sale.tax),
      PAYMENT_METHOD_LABELS[sale.paymentMethod] || sale.paymentMethod,
      STATUS_LABELS[sale.status] || sale.status,
      sale.salesRep,
    ]),
    totalsRow: ['الإجمالي', '', '', '', conv(metrics.totalRevenue), conv(metrics.totalSalesTax), '', '', ''],
  };

  const expensesSheet: SheetDefinition = {
    name: 'المصاريف التشغيلية',
    headers: ['التاريخ', 'الفئة', 'البيان', `المبلغ (${sym})`, 'طريقة الدفع', 'مصدر السداد', 'سجل بواسطة'],
    rows: data.expenses.map((exp) => [
      exp.date,
      EXPENSE_CATEGORY_LABELS[exp.category] || exp.category,
      exp.description,
      conv(exp.amount),
      PAYMENT_METHOD_LABELS[exp.paymentMethod] || exp.paymentMethod,
      exp.paidSource === 'partner' && exp.paidByPartnerName
        ? `شريك: ${exp.paidByPartnerName}`
        : exp.paidSource === 'bank'
        ? 'الحساب البنكي'
        : 'الصندوق الرئيسي',
      exp.recordedBy,
    ]),
    totalsRow: ['الإجمالي', '', `${data.expenses.length} سجل`, conv(metrics.totalExpenses), '', '', ''],
  };

  const payrollsSheet: SheetDefinition = {
    name: 'أجور الفنيين',
    headers: ['اسم الفني / المقاول', 'المشروع', 'التاريخ', `المبلغ (${sym})`, 'الحالة'],
    rows: data.payrolls.map((pay) => [
      pay.technicianName,
      pay.projectName,
      pay.date,
      conv(pay.amount),
      STATUS_LABELS[pay.status] || pay.status,
    ]),
    totalsRow: [
      'الإجمالي',
      '',
      '',
      conv(data.payrolls.reduce((sum, p) => sum + p.amount, 0)),
      `مسدد: ${formatMoney(metrics.paidPayrolls, settings)}`,
    ],
  };

  if (scope === 'journal') {
    return [journalSheet];
  }

  if (scope === 'summary') {
    return [summarySheet, partnersSheet, expenseBreakdownSheet];
  }

  return [
    summarySheet,
    partnersSheet,
    journalSheet,
    invoicesSheet,
    dailySalesSheet,
    expensesSheet,
    payrollsSheet,
    expenseBreakdownSheet,
  ];
}

export function exportFinancialCsv(
  data: FinancialExportPayload,
  scope: ExportScope = 'all',
  settings: AppSettings = DEFAULT_APP_SETTINGS
): string {
  const sheets = buildSheets(data, scope, settings);
  const lines: string[] = [];

  sheets.forEach((sheet, index) => {
    if (index > 0) {
      lines.push('');
    }
    lines.push(escapeCsvCell(`=== ${sheet.name} ===`));
    lines.push(sheet.headers.map(escapeCsvCell).join(','));
    sheet.rows.forEach((row) => {
      lines.push(row.map(escapeCsvCell).join(','));
    });
    if (sheet.totalsRow) {
      lines.push(sheet.totalsRow.map(escapeCsvCell).join(','));
    }
  });

  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const scopeSuffix = scope === 'journal' ? 'journal-entries' : scope === 'summary' ? 'summary-report' : 'full-financial-report';
  const filename = `rawafid-${scopeSuffix}-${getDateStamp()}.csv`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename);
  return filename;
}

// =========================================================================
// SheetJS (xlsx) Multi-Sheet RTL Excel Exporter
// =========================================================================

function sanitizeSheetName(name: string, fallbackIndex: number): string {
  const cleaned = name.replace(/[:\\/?*\[\]]/g, ' ').trim();
  const sliced = cleaned.slice(0, 31).trim();
  return sliced || `Sheet${fallbackIndex + 1}`;
}

function computeColumnWidths(sheet: SheetDefinition): Array<{ wch: number }> {
  const colCount = sheet.headers.length;
  const widths = new Array<number>(colCount).fill(14);
  const allRows: CellValue[][] = [sheet.headers, ...sheet.rows];
  if (sheet.totalsRow) allRows.push(sheet.totalsRow);

  allRows.forEach((row) => {
    for (let c = 0; c < colCount; c++) {
      const val = row[c];
      if (val !== null && val !== undefined) {
        const len = String(val).length;
        widths[c] = Math.min(48, Math.max(widths[c], len + 5));
      }
    }
  });

  return widths.map((wch) => ({ wch }));
}

function normalizeCellForXlsx(value: CellValue): string | number | boolean {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا';
  return sanitizeText(String(value));
}

export function exportFinancialXlsx(
  data: FinancialExportPayload,
  scope: ExportScope = 'all',
  settings: AppSettings = DEFAULT_APP_SETTINGS
): string {
  const sheets = buildSheets(data, scope, settings);
  const workbook = XLSX.utils.book_new();
  workbook.Workbook = { Views: [{ RTL: true }] };

  const usedNames = new Set<string>();
  sheets.forEach((sheet, idx) => {
    let baseName = sanitizeSheetName(sheet.name, idx);
    if (usedNames.has(baseName)) {
      baseName = `${baseName.slice(0, 28)}_${idx + 1}`;
    }
    usedNames.add(baseName);

    const aoa: Array<Array<string | number | boolean>> = [
      sheet.headers.map(normalizeCellForXlsx),
      ...sheet.rows.map((row) => row.map(normalizeCellForXlsx)),
    ];
    if (sheet.totalsRow) {
      aoa.push(sheet.totalsRow.map(normalizeCellForXlsx));
    }

    const worksheet = XLSX.utils.aoa_to_sheet(aoa);
    worksheet['!cols'] = computeColumnWidths(sheet);
    worksheet['!views'] = [{ rightToLeft: true }];
    XLSX.utils.book_append_sheet(workbook, worksheet, baseName);
  });

  const scopeSuffix =
    scope === 'journal' ? 'journal-entries' : scope === 'summary' ? 'summary-report' : 'full-financial-archive';
  const filename = `rawafid-${scopeSuffix}-${getDateStamp()}.xlsx`;
  XLSX.writeFile(workbook, filename, { compression: true });
  return filename;
}
