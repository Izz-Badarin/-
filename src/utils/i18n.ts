export type UiLang = 'ar' | 'en';

export function tr(lang: UiLang, ar: string, en: string): string {
  return lang === 'en' ? en : ar;
}

export const SIDEBAR_LABELS_EN: Record<string, string> = {
  dashboard: 'Dashboard',
  contracts: 'Quotations & Contracts',
  projects: 'Projects & Sites',
  'solar-systems': 'Solar Kits & Calculator',
  suppliers: 'Suppliers & Purchases',
  inventory: 'Inventory & Stock',
  clients: 'Customers & Balances',
  sales: 'Sales, Invoices & Checks',
  financials: 'Accounting, Expenses & Payroll',
  reports: 'Financial Reports & Partners',
  maintenance: 'Maintenance & Support',
  'public-site': 'Public Website CMS',
  audit: 'Audit & Security Center',
  users: 'Users & Permissions',
  settings: 'Company & System Settings',
};

export const SIDEBAR_GROUPS_EN: Record<string, string> = {
  'العمليات والعقود': 'Operations & Sales',
  'التجارة والمخزون': 'Commerce & Inventory',
  'المالية والنظام': 'Finance & Administration',
};

export const ROLE_LABELS_EN: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
  user: 'Standard User',
};
