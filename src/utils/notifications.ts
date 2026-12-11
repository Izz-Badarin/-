import { AppSettings, CheckRecord, MaintenanceTicket, Product, Project } from '../types';
import { ActiveTab } from '../components/Sidebar';
import { formatMoney } from './settings';

export type NotificationCategory = 'project' | 'inventory' | 'maintenance' | 'check';
export type NotificationSeverity = 'critical' | 'warning' | 'info';

export interface AppNotification {
  id: string;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  message: string;
  meta: string;
  targetTab: ActiveTab;
  sortOrder: number;
}

const UPCOMING_WINDOW_DAYS = 30;

function parseLocalDate(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]);
}

function getDaysUntil(dateStr?: string): number | null {
  const target = parseLocalDate(dateStr);
  if (!target) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatDeadlineBadge(days: number): string {
  if (days < 0) return `متأخر منذ ${Math.abs(days)} يوم`;
  if (days === 0) return 'يستحق اليوم';
  if (days === 1) return 'غداً';
  if (days === 2) return 'بعد يومين';
  return `متبقي ${days} يوم`;
}

export function buildSystemNotifications(
  projects: Project[],
  products: Product[],
  tickets: MaintenanceTicket[],
  settings?: AppSettings,
  checks: CheckRecord[] = []
): AppNotification[] {
  const alerts: AppNotification[] = [];

  // 1. Upcoming or Overdue Project Deadlines & Milestones
  projects.forEach((proj) => {
    const isFinished = proj.status === 'installed' || proj.status === 'warranty';

    if (!isFinished && proj.endDate) {
      const days = getDaysUntil(proj.endDate);
      if (days !== null && days <= UPCOMING_WINDOW_DAYS) {
        const severity: NotificationSeverity =
          days <= 0 ? 'critical' : days <= 7 ? 'warning' : 'info';
        alerts.push({
          id: `proj-deadline-${proj.id}-${proj.endDate}`,
          category: 'project',
          severity,
          title: `موعد تسليم مشروع: ${proj.projectName}`,
          message: `العميل: ${proj.clientName} • المهندس: ${proj.assignedEngineer}`,
          meta: `${formatDeadlineBadge(days)} (${proj.endDate})`,
          targetTab: 'projects',
          sortOrder: severity === 'critical' ? 1 : severity === 'warning' ? 2 : 3,
        });
      }
    }

    if (proj.status !== 'warranty') {
      proj.milestones.forEach((ms) => {
        if (ms.status === 'paid') return;
        const days = getDaysUntil(ms.dueDate);
        const isOverdueStatus = ms.status === 'overdue';
        if (isOverdueStatus || (days !== null && days <= UPCOMING_WINDOW_DAYS)) {
          const effectiveDays = days ?? -1;
          const severity: NotificationSeverity =
            isOverdueStatus || effectiveDays <= 0
              ? 'critical'
              : effectiveDays <= 7
              ? 'warning'
              : 'info';
          alerts.push({
            id: `proj-ms-${proj.id}-${ms.id}-${ms.dueDate}`,
            category: 'project',
            severity,
            title: `استحقاق دفعة مشروع: ${ms.title}`,
            message: `${proj.projectName} • المبلغ: ${formatMoney(ms.amount, settings)}`,
            meta: `${formatDeadlineBadge(effectiveDays)} (${ms.dueDate})`,
            targetTab: 'projects',
            sortOrder: severity === 'critical' ? 1 : severity === 'warning' ? 2 : 3,
          });
        }
      });
    }
  });

  // 2. Low-Stock & Out-of-Stock Inventory Alerts
  products.forEach((prod) => {
    if (prod.stockQty <= prod.minLimit) {
      const isOut = prod.stockQty <= 0;
      const severity: NotificationSeverity = isOut ? 'critical' : 'warning';
      alerts.push({
        id: `inv-low-${prod.id}-${prod.stockQty}`,
        category: 'inventory',
        severity,
        title: isOut ? `نفاد المخزون: ${prod.name}` : `انخفاض مخزون: ${prod.name}`,
        message: `المتوفر حالياً: ${prod.stockQty} ${prod.unit} (الحد الأدنى: ${prod.minLimit} ${prod.unit})`,
        meta: prod.supplierName,
        targetTab: 'inventory',
        sortOrder: isOut ? 1 : 2,
      });
    }
  });

  // 3. Pending Maintenance Tickets (open / in_progress)
  tickets.forEach((tkt) => {
    if (tkt.status === 'resolved') return;
    const isUrgent = tkt.priority === 'urgent';
    const severity: NotificationSeverity = isUrgent ? 'critical' : 'warning';
    const statusText = tkt.status === 'in_progress' ? 'قيد المعالجة' : 'تذكرة مفتوحة';
    alerts.push({
      id: `tkt-pending-${tkt.id}-${tkt.status}-${tkt.priority}`,
      category: 'maintenance',
      severity,
      title: isUrgent
        ? `صيانة عاجلة: ${tkt.clientName}`
        : `تذكرة صيانة معلقة: ${tkt.clientName}`,
      message: `${tkt.systemInfo} — ${tkt.issueDescription}`,
      meta: `${statusText} • الفني: ${tkt.technician}`,
      targetTab: 'maintenance',
      sortOrder: isUrgent ? 1 : 2,
    });
  });

  // 4. Pending Checks Due Within 7 Days (or Overdue)
  checks.forEach((chk) => {
    if (chk.status !== 'pending' || !chk.dueDate) return;
    const days = getDaysUntil(chk.dueDate);
    if (days !== null && days <= 7) {
      const severity: NotificationSeverity = days <= 0 ? 'critical' : 'warning';
      const directionLabel = chk.type === 'incoming' ? 'شيك وارد' : 'شيك صادر';
      alerts.push({
        id: `chk-due-${chk.id}-${chk.dueDate}`,
        category: 'check',
        severity,
        title: `استحقاق ${directionLabel}: ${chk.checkNumber}`,
        message: `${chk.drawerName} • ${chk.bankName} • ${formatMoney(chk.amount, settings)}`,
        meta: `${formatDeadlineBadge(days)} (${chk.dueDate})`,
        targetTab: 'checks',
        sortOrder: severity === 'critical' ? 1 : 2,
      });
    }
  });

  return alerts.sort((a, b) => a.sortOrder - b.sortOrder);
}
