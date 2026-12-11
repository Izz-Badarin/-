import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Loader2,
  Lock,
  Mail,
  Plus,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserCog,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  createManagedUser,
  deleteManagedUser,
  INITIAL_MANAGED_USERS,
  isPrimarySuperAdminEmail,
  isValidEmailAddress,
  normalizeEmail,
  seedInitialUsersIfNeeded,
  subscribeUserDirectory,
  toggleManagedUserStatus,
  updateManagedUser,
} from '../services/userDirectory';
import { AuditLogRecord, ManagedUserRecord, ManagedUserRole, UserStatus } from '../types';
import { buildSecurityOrUserAuditLog } from '../services/auditService';
import { appendErpAuditLog } from '../services/firestoreErp';

const ROLE_META: Record<
  ManagedUserRole,
  { label: string; shortLabel: string; description: string; toneClass: string }
> = {
  super_admin: {
    label: 'مدير النظام الرئيسي (Super Admin)',
    shortLabel: 'Super Admin',
    description: 'صلاحية كاملة للمستخدمين والأدوار وإعدادات النظام الحرجة وجميع البيانات.',
    toneClass: 'text-amber-400',
  },
  admin: {
    label: 'مدير (Admin)',
    shortLabel: 'Admin',
    description: 'إدارة المحتوى والسجلات والتقارير، واستعراض المستخدمين وإدارة المحررين والمشاهدين.',
    toneClass: 'text-sky-400',
  },
  editor: {
    label: 'محرر (Editor)',
    shortLabel: 'Editor',
    description: 'إنشاء وتعديل المشاريع والعقود والفواتير والمخزون والمحتوى العام.',
    toneClass: 'text-emerald-400',
  },
  viewer: {
    label: 'مشاهد (Viewer)',
    shortLabel: 'Viewer',
    description: 'استعراض البيانات والتقارير الداخلية للقراءة فقط دون تعديل أو حذف.',
    toneClass: 'text-slate-300',
  },
};

function parseUserMgmtError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (raw.includes('permission-denied') || raw.includes('insufficient permissions')) {
    return 'لا تملك صلاحية تنفيذ هذا الإجراء وفق قواعد الأمان السحابية.';
  }
  return raw || 'تعذر تنفيذ العملية المطلوبة.';
}

interface UserManagementViewProps {
  onAuditLog?: (entry: AuditLogRecord) => void;
}

export const UserManagementView: React.FC<UserManagementViewProps> = ({ onAuditLog }) => {
  const { profile, isSuperAdmin, isAdmin } = useAuth();
  const auditActor = useMemo(
    () => ({
      email: profile?.email || 'system@rawafid.ps',
      displayName: profile?.displayName || profile?.email || 'مدير النظام',
      role: profile?.role || 'admin',
    }),
    [profile?.displayName, profile?.email, profile?.role]
  );

  const recordUserAudit = (entry: AuditLogRecord) => {
    if (onAuditLog) {
      onAuditLog(entry);
    } else {
      void appendErpAuditLog(entry, profile?.email);
    }
  };
  const [directoryUsers, setDirectoryUsers] = useState<ManagedUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | ManagedUserRole>('all');

  // Add / Edit modal state
  const [modalMode, setModalMode] = useState<'add' | 'edit' | null>(null);
  const [editingUser, setEditingUser] = useState<ManagedUserRecord | null>(null);
  const [formFullName, setFormFullName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formRole, setFormRole] = useState<ManagedUserRole>('editor');
  const [formStatus, setFormStatus] = useState<UserStatus>('active');
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Inline feedback & delete confirm
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteEmail, setConfirmDeleteEmail] = useState<string | null>(null);
  const [busyEmail, setBusyEmail] = useState<string | null>(null);
  const [seedingDefaults, setSeedingDefaults] = useState(false);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeUserDirectory(
      (list) => {
        setDirectoryUsers(list);
        setLoading(false);
        setLoadError(null);
      },
      (err) => {
        setLoadError(parseUserMgmtError(err));
        setLoading(false);
      }
    );
    return () => unsub();
  }, []);

  // Ensure initial accounts are always visible even before first write settles
  const mergedUsers = useMemo<ManagedUserRecord[]>(() => {
    const byEmail = new Map<string, ManagedUserRecord>();
    directoryUsers.forEach((u) => byEmail.set(normalizeEmail(u.email), u));
    const missingInitials: ManagedUserRecord[] = [];
    INITIAL_MANAGED_USERS.forEach((seed) => {
      const email = normalizeEmail(seed.email);
      if (!byEmail.has(email)) {
        missingInitials.push({
          id: email,
          email,
          fullName: seed.fullName,
          role: seed.role,
          status: seed.status,
          createdBy: 'bootstrap',
        });
      }
    });
    const combined = [...directoryUsers, ...missingInitials];
    const rank: Record<ManagedUserRole, number> = {
      super_admin: 0,
      admin: 1,
      editor: 2,
      viewer: 3,
    };
    return combined.sort((a, b) => {
      const diff = rank[a.role] - rank[b.role];
      if (diff !== 0) return diff;
      return a.fullName.localeCompare(b.fullName);
    });
  }, [directoryUsers]);

  const unseededDefaultCount = useMemo(() => {
    const existing = new Set(directoryUsers.map((u) => normalizeEmail(u.email)));
    return INITIAL_MANAGED_USERS.filter((s) => !existing.has(normalizeEmail(s.email))).length;
  }, [directoryUsers]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mergedUsers.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        ROLE_META[u.role].label.toLowerCase().includes(q)
      );
    });
  }, [mergedUsers, search, roleFilter]);

  const stats = useMemo(() => {
    const total = mergedUsers.length;
    const active = mergedUsers.filter((u) => u.status === 'active').length;
    const disabled = mergedUsers.filter((u) => u.status === 'disabled').length;
    const admins = mergedUsers.filter((u) => u.role === 'super_admin' || u.role === 'admin').length;
    return { total, active, disabled, admins };
  }, [mergedUsers]);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  };

  const canModifyTarget = (target: ManagedUserRecord): boolean => {
    if (isPrimarySuperAdminEmail(target.email)) {
      // Only allow display-name update by Super Admin; never disable/downgrade/delete
      return isSuperAdmin;
    }
    if (isSuperAdmin) return true;
    if (isAdmin) {
      return target.role === 'editor' || target.role === 'viewer';
    }
    return false;
  };

  const canDeleteTarget = (target: ManagedUserRecord): boolean => {
    if (isPrimarySuperAdminEmail(target.email)) return false;
    if (normalizeEmail(profile?.email || '') === normalizeEmail(target.email)) return false;
    if (isSuperAdmin) return true;
    if (isAdmin) return target.role === 'editor' || target.role === 'viewer';
    return false;
  };

  const canToggleTarget = (target: ManagedUserRecord): boolean => {
    if (isPrimarySuperAdminEmail(target.email)) return false;
    if (normalizeEmail(profile?.email || '') === normalizeEmail(target.email)) return false;
    if (isSuperAdmin) return true;
    if (isAdmin) return target.role === 'editor' || target.role === 'viewer';
    return false;
  };

  const allowedRoleOptions: ManagedUserRole[] = isSuperAdmin
    ? ['super_admin', 'admin', 'editor', 'viewer']
    : ['editor', 'viewer'];

  const openAddModal = () => {
    setModalMode('add');
    setEditingUser(null);
    setFormFullName('');
    setFormEmail('');
    setFormRole('editor');
    setFormStatus('active');
    setModalError(null);
  };

  const openEditModal = (user: ManagedUserRecord) => {
    setModalMode('edit');
    setEditingUser(user);
    setFormFullName(user.fullName);
    setFormEmail(user.email);
    setFormRole(user.role);
    setFormStatus(user.status);
    setModalError(null);
  };

  const closeModal = () => {
    if (submitting) return;
    setModalMode(null);
    setEditingUser(null);
    setModalError(null);
  };

  const handleSeedDefaults = async () => {
    if (!profile?.email || !isSuperAdmin) return;
    setSeedingDefaults(true);
    try {
      await seedInitialUsersIfNeeded(profile.email);
      showToast('ok', 'تمت مزامنة الحسابات الافتراضية في قاعدة البيانات السحابية.');
    } catch (err) {
      showToast('err', parseUserMgmtError(err));
    } finally {
      setSeedingDefaults(false);
    }
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    const cleanName = formFullName.trim();
    const cleanEmail = normalizeEmail(formEmail);

    if (cleanName.length < 2) {
      setModalError('يرجى إدخال الاسم الكامل للمستخدم (حرفان على الأقل).');
      return;
    }
    if (!isValidEmailAddress(cleanEmail)) {
      setModalError('يرجى إدخال عنوان بريد إلكتروني صحيح (Google Email).');
      return;
    }

    if (!isSuperAdmin && (formRole === 'super_admin' || formRole === 'admin')) {
      setModalError('فقط مدير النظام الرئيسي (Super Admin) يمكنه تعيين صلاحيات Admin أو Super Admin.');
      return;
    }

    setSubmitting(true);
    try {
      if (modalMode === 'add') {
        await createManagedUser({
          email: cleanEmail,
          fullName: cleanName,
          role: formRole,
          actorEmail: profile?.email || '',
        });
        recordUserAudit(
          buildSecurityOrUserAuditLog({
            entityType: 'user',
            entityId: cleanEmail,
            entityName: `${cleanName} (${cleanEmail})`,
            operationType: 'create',
            fieldChanged: 'role',
            newValue: ROLE_META[formRole].shortLabel,
            reason: `إضافة مستخدم جديد بصلاحية ${ROLE_META[formRole].shortLabel}`,
            actor: auditActor,
          })
        );
        showToast('ok', `تمت إضافة المستخدم "${cleanName}" بصلاحية ${ROLE_META[formRole].shortLabel}.`);
      } else if (modalMode === 'edit' && editingUser) {
        const isPrimary = isPrimarySuperAdminEmail(editingUser.email);
        const safeRole: ManagedUserRole = isPrimary ? 'super_admin' : formRole;
        const safeStatus: UserStatus = isPrimary ? 'active' : formStatus;

        // If record isn't seeded in Firestore yet (bootstrap display), seed first or create
        const existsInDb = directoryUsers.some(
          (u) => normalizeEmail(u.email) === normalizeEmail(editingUser.email)
        );
        if (!existsInDb && isSuperAdmin) {
          await createManagedUser({
            email: editingUser.email,
            fullName: cleanName,
            role: safeRole,
            actorEmail: profile?.email || '',
          });
        } else {
          await updateManagedUser({
            email: editingUser.email,
            fullName: cleanName,
            role: safeRole,
            status: safeStatus,
          });
        }
        const roleChanged = editingUser.role !== safeRole;
        recordUserAudit(
          buildSecurityOrUserAuditLog({
            entityType: 'user',
            entityId: editingUser.email,
            entityName: `${cleanName} (${editingUser.email})`,
            operationType: roleChanged ? 'role_change' : 'update',
            fieldChanged: roleChanged ? 'role' : 'profile',
            oldValue: `${ROLE_META[editingUser.role].shortLabel} | ${editingUser.status}`,
            newValue: `${ROLE_META[safeRole].shortLabel} | ${safeStatus}`,
            reason: roleChanged
              ? `تغيير صلاحية المستخدم من ${ROLE_META[editingUser.role].shortLabel} إلى ${ROLE_META[safeRole].shortLabel}`
              : 'تحديث بيانات المستخدم في دليل الصلاحيات',
            actor: auditActor,
          })
        );
        showToast('ok', `تم تحديث بيانات وصلاحيات "${cleanName}" بنجاح.`);
      }
      setModalMode(null);
      setEditingUser(null);
    } catch (err) {
      recordUserAudit(
        buildSecurityOrUserAuditLog({
          entityType: 'security',
          entityId: cleanEmail || editingUser?.email || 'user-mgmt',
          entityName: cleanName || editingUser?.fullName || 'إدارة المستخدمين',
          operationType: 'permission_denied',
          reason: parseUserMgmtError(err),
          actor: auditActor,
          status: 'failed',
        })
      );
      setModalError(parseUserMgmtError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (target: ManagedUserRecord) => {
    if (!canToggleTarget(target)) return;
    setBusyEmail(target.email);
    try {
      const existsInDb = directoryUsers.some(
        (u) => normalizeEmail(u.email) === normalizeEmail(target.email)
      );
      if (!existsInDb && isSuperAdmin) {
        await createManagedUser({
          email: target.email,
          fullName: target.fullName,
          role: target.role,
          actorEmail: profile?.email || '',
        });
      }
      await toggleManagedUserStatus(target);
      const nextStatus: UserStatus = target.status === 'active' ? 'disabled' : 'active';
      recordUserAudit(
        buildSecurityOrUserAuditLog({
          entityType: 'user',
          entityId: target.email,
          entityName: `${target.fullName} (${target.email})`,
          operationType: 'update',
          fieldChanged: 'status',
          oldValue: target.status,
          newValue: nextStatus,
          reason:
            nextStatus === 'disabled'
              ? `تعطيل حساب المستخدم ${target.fullName}`
              : `إعادة تفعيل حساب المستخدم ${target.fullName}`,
          actor: auditActor,
        })
      );
      showToast(
        'ok',
        target.status === 'active'
          ? `تم تعطيل دخول "${target.fullName}" مؤقتاً.`
          : `تم تفعيل حساب "${target.fullName}" بنجاح.`
      );
    } catch (err) {
      showToast('err', parseUserMgmtError(err));
    } finally {
      setBusyEmail(null);
    }
  };

  const handleConfirmDelete = async (email: string) => {
    setBusyEmail(email);
    const target = mergedUsers.find((u) => normalizeEmail(u.email) === normalizeEmail(email));
    try {
      await deleteManagedUser(email);
      recordUserAudit(
        buildSecurityOrUserAuditLog({
          entityType: 'user',
          entityId: email,
          entityName: target ? `${target.fullName} (${email})` : email,
          operationType: 'delete',
          oldValue: target ? ROLE_META[target.role].shortLabel : undefined,
          reason: `حذف المستخدم ${email} من دليل الصلاحيات`,
          actor: auditActor,
        })
      );
      setConfirmDeleteEmail(null);
      showToast('ok', `تم حذف المستخدم (${email}) من دليل الصلاحيات.`);
    } catch (err) {
      showToast('err', parseUserMgmtError(err));
    } finally {
      setBusyEmail(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-slate-900 p-5 rounded-2xl border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-white flex items-center gap-2.5">
            <UserCog className="w-6 h-6 text-amber-400 shrink-0" />
            <span>إدارة المستخدمين والصلاحيات (User Management)</span>
          </h2>
          <p className="text-xs text-slate-400">
            إضافة حسابات Google المصرح لها بالدخول إلى لوحة الإدارة وتحديد الأدوار ({'Super Admin'} · {'Admin'} · {'Editor'} · {'Viewer'}) بمزامنة سحابية لحظية.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isSuperAdmin && unseededDefaultCount > 0 && (
            <button
              type="button"
              disabled={seedingDefaults}
              onClick={() => void handleSeedDefaults()}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap"
            >
              {seedingDefaults ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span>مزامنة الحسابات الأساسية ({unseededDefaultCount})</span>
            </button>
          )}
          <button
            type="button"
            onClick={openAddModal}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-black flex items-center gap-2 transition whitespace-nowrap"
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            <span>إضافة مستخدم جديد</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-bold flex items-center justify-between gap-3 ${
            feedback.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : 'bg-red-500/15 border-red-500/40 text-red-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-0.5 opacity-80 hover:opacity-100"
            aria-label="إغلاق التنبيه"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {loadError && (
        <div className="p-3.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-300 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* KPI Strip (Tabular Numerals, Single Elevation) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
          <span className="text-xs text-slate-400">إجمالي المستخدمين</span>
          <div className="text-2xl font-black text-white font-mono tabular-nums">{stats.total}</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
          <span className="text-xs text-slate-400">الحسابات المفعّلة</span>
          <div className="text-2xl font-black text-emerald-400 font-mono tabular-nums">
            {stats.active}
          </div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
          <span className="text-xs text-slate-400">حسابات الإدارة العليا</span>
          <div className="text-2xl font-black text-amber-400 font-mono tabular-nums">
            {stats.admins}
          </div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-1">
          <span className="text-xs text-slate-400">الحسابات المعطّلة</span>
          <div className="text-2xl font-black text-slate-300 font-mono tabular-nums">
            {stats.disabled}
          </div>
        </div>
      </div>

      {/* Role Permissions Legend */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        {(['super_admin', 'admin', 'editor', 'viewer'] as ManagedUserRole[]).map((r) => (
          <div key={r} className="space-y-1">
            <div className={`font-bold flex items-center gap-1.5 ${ROLE_META[r].toneClass}`}>
              <Shield className="w-3.5 h-3.5 shrink-0" />
              <span>{ROLE_META[r].shortLabel}</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">{ROLE_META[r].description}</p>
          </div>
        ))}
      </div>

      {/* Search & Filter Controls */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالاسم أو البريد الإلكتروني أو الصلاحية..."
            className="w-full bg-slate-950 border border-slate-700 rounded-xl pr-9 pl-3 py-2 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-amber-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-xl">
          {(
            [
              { id: 'all', label: 'الكل' },
              { id: 'super_admin', label: 'Super Admin' },
              { id: 'admin', label: 'Admin' },
              { id: 'editor', label: 'Editor' },
              { id: 'viewer', label: 'Viewer' },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setRoleFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                roleFilter === f.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="p-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
            <span>جاري تحميل دليل المستخدمين...</span>
          </div>
        ) : filteredUsers.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <Users className="w-8 h-8 text-slate-500 mx-auto" />
            <p className="text-sm font-bold text-slate-200">لا توجد حسابات مطابقة للبحث الحالي</p>
            <p className="text-xs text-slate-400">
              يمكنك إضافة مستخدم جديد عبر بريده في Google أو تعديل معايير التصفية.
            </p>
            <button
              type="button"
              onClick={openAddModal}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة مستخدم</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-950/70 border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-3 px-4 font-bold">المستخدم</th>
                  <th className="py-3 px-4 font-bold">البريد الإلكتروني (Google)</th>
                  <th className="py-3 px-4 font-bold">الصلاحية (Role)</th>
                  <th className="py-3 px-4 font-bold">الحالة</th>
                  <th className="py-3 px-4 font-bold text-left">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredUsers.map((u) => {
                  const isPrimary = isPrimarySuperAdminEmail(u.email);
                  const isCurrentSelf =
                    normalizeEmail(profile?.email || '') === normalizeEmail(u.email);
                  const editable = canModifyTarget(u);
                  const toggleable = canToggleTarget(u);
                  const deletable = canDeleteTarget(u);
                  const isBusy = busyEmail === u.email;
                  const roleInfo = ROLE_META[u.role];

                  return (
                    <tr
                      key={u.email}
                      className="hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-amber-400 shrink-0">
                            {u.fullName.trim().slice(0, 1).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-white flex items-center gap-1.5">
                              <span className="truncate">{u.fullName}</span>
                              {isCurrentSelf && (
                                <span className="text-[10px] text-amber-400 font-semibold">
                                  · حسابك الحالي
                                </span>
                              )}
                            </div>
                            {isPrimary && (
                              <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                                <Lock className="w-3 h-3 text-amber-400" />
                                <span>حساب النظام الأساسي المحمي</span>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-mono text-slate-300" dir="ltr">
                        <div className="flex items-center justify-end gap-1.5">
                          <span>{u.email}</span>
                          <Mail className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span className={`font-bold ${roleInfo.toneClass}`}>
                          {roleInfo.shortLabel}
                        </span>
                        <span className="text-slate-500 mx-1.5">·</span>
                        <span className="text-slate-400">{roleInfo.label.split('(')[0].trim()}</span>
                      </td>

                      <td className="py-3.5 px-4">
                        {u.status === 'active' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-400 font-bold">
                            <UserCheck className="w-3.5 h-3.5 shrink-0" />
                            <span>مفعّل</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-red-400 font-bold">
                            <UserX className="w-3.5 h-3.5 shrink-0" />
                            <span>معطّل</span>
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {editable ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openEditModal(u)}
                              title="تعديل بيانات وصلاحية المستخدم"
                              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center gap-1 transition disabled:opacity-50 whitespace-nowrap"
                            >
                              <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                              <span>تعديل</span>
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-500 px-2">
                              للقراءة فقط
                            </span>
                          )}

                          {toggleable && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleStatus(u)}
                              title={u.status === 'active' ? 'تعطيل الحساب' : 'تفعيل الحساب'}
                              className={`px-2.5 py-1.5 rounded-lg font-semibold flex items-center gap-1 transition disabled:opacity-50 whitespace-nowrap ${
                                u.status === 'active'
                                  ? 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300'
                              }`}
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : u.status === 'active' ? (
                                <UserX className="w-3.5 h-3.5 text-amber-400" />
                              ) : (
                                <UserCheck className="w-3.5 h-3.5" />
                              )}
                              <span>{u.status === 'active' ? 'تعطيل' : 'تفعيل'}</span>
                            </button>
                          )}

                          {deletable && confirmDeleteEmail !== u.email && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteEmail(u.email)}
                              title="حذف المستخدم"
                              className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 transition disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {deletable && confirmDeleteEmail === u.email && (
                            <div className="flex items-center gap-1 bg-red-500/15 border border-red-500/40 rounded-lg px-2 py-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleConfirmDelete(u.email)}
                                className="text-[11px] font-black text-red-300 hover:text-white px-1.5"
                              >
                                تأكيد الحذف
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteEmail(null)}
                                className="text-[11px] text-slate-300 hover:text-white px-1"
                              >
                                إلغاء
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalMode && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={modalMode === 'add' ? 'إضافة مستخدم جديد' : 'تعديل المستخدم'}
        >
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                {modalMode === 'add' ? (
                  <UserPlus className="w-5 h-5 text-amber-400" />
                ) : (
                  <Edit3 className="w-5 h-5 text-amber-400" />
                )}
                <span>
                  {modalMode === 'add' ? 'إضافة مستخدم مصرح له' : 'تعديل بيانات وصلاحية المستخدم'}
                </span>
              </h3>
              <button
                type="button"
                onClick={closeModal}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleModalSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1.5">
                  الاسم الكامل (Full Name) *
                </label>
                <input
                  type="text"
                  required
                  value={formFullName}
                  onChange={(e) => setFormFullName(e.target.value)}
                  placeholder="مثال: أحمد محمد"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1.5">
                  البريد الإلكتروني لحساب Google (Email Address) *
                </label>
                <input
                  type="email"
                  required
                  dir="ltr"
                  disabled={modalMode === 'edit'}
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="name@gmail.com"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white font-mono focus:outline-none focus:border-amber-500 disabled:opacity-60 text-left"
                />
                {modalMode === 'edit' && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    البريد الإلكتروني يمثل معرف الحساب ولا يمكن تغييره بعد الإنشاء.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1.5">
                  الصلاحية (Role) *
                </label>
                <select
                  value={formRole}
                  disabled={Boolean(editingUser && isPrimarySuperAdminEmail(editingUser.email))}
                  onChange={(e) => setFormRole(e.target.value as ManagedUserRole)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-amber-500 disabled:opacity-60"
                >
                  {allowedRoleOptions.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_META[r].label}
                    </option>
                  ))}
                </select>
                {!isSuperAdmin && (
                  <p className="text-[11px] text-slate-400 mt-1">
                    يمكن لحسابات Admin إضافة وتعديل صلاحيات Editor و Viewer فقط.
                  </p>
                )}
              </div>

              {modalMode === 'edit' &&
                !(editingUser && isPrimarySuperAdminEmail(editingUser.email)) && (
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1.5">
                      حالة الحساب
                    </label>
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value as UserStatus)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-amber-500"
                    >
                      <option value="active">مفعّل (Active)</option>
                      <option value="disabled">معطّل (Disabled)</option>
                    </select>
                  </div>
                )}

              {modalError && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-300 font-semibold flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={closeModal}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center gap-1.5 disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{modalMode === 'add' ? 'إضافة المستخدم' : 'حفظ التعديلات'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
