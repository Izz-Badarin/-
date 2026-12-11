import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  BOOTSTRAP_ADMIN_EMAILS,
  BOOTSTRAP_SUPER_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { ManagedUserRecord, ManagedUserRole, UserStatus } from '../types';

export const INITIAL_MANAGED_USERS: Array<{
  email: string;
  fullName: string;
  role: ManagedUserRole;
  status: UserStatus;
}> = [
  {
    email: 'eng.izzbadarin@gmail.com',
    fullName: 'عزالدين بدارين',
    role: 'super_admin',
    status: 'active',
  },
  {
    email: 'hraibat.malek@gmail.com',
    fullName: 'مالك حريبات',
    role: 'admin',
    status: 'active',
  },
  {
    email: 'emoalb96@gmail.com',
    fullName: 'Izz Badarin',
    role: 'admin',
    status: 'active',
  },
];

export function normalizeEmail(email: string): string {
  return String(email || '').trim().toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  return /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/i.test(normalizeEmail(email));
}

export function isPrimarySuperAdminEmail(email: string): boolean {
  return normalizeEmail(email) === BOOTSTRAP_SUPER_ADMIN_EMAIL;
}

export function getBootstrapRoleForEmail(email: string): ManagedUserRole | null {
  const norm = normalizeEmail(email);
  if (norm === BOOTSTRAP_SUPER_ADMIN_EMAIL) return 'super_admin';
  if ((BOOTSTRAP_ADMIN_EMAILS as readonly string[]).includes(norm)) return 'admin';
  return null;
}

function timestampToIso(val: unknown): string | undefined {
  if (!val) return undefined;
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return undefined;
}

function mapDocToManagedUser(id: string, data: Record<string, unknown>): ManagedUserRecord {
  const email = normalizeEmail(String(data.email || id));
  const rawRole = String(data.role || 'viewer');
  const role: ManagedUserRole = (['super_admin', 'admin', 'editor', 'viewer'] as const).includes(
    rawRole as ManagedUserRole
  )
    ? (rawRole as ManagedUserRole)
    : 'viewer';
  const rawStatus = String(data.status || 'active');
  const status: UserStatus = rawStatus === 'disabled' ? 'disabled' : 'active';

  return {
    id: email,
    email,
    fullName: String(data.fullName || email),
    role,
    status,
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : undefined,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

export async function seedInitialUsersIfNeeded(actorEmail: string): Promise<void> {
  const normActor = normalizeEmail(actorEmail);
  if (normActor !== BOOTSTRAP_SUPER_ADMIN_EMAIL) {
    // Only Super Admin can seed super_admin/admin entries per security rules
    return;
  }

  for (const seed of INITIAL_MANAGED_USERS) {
    const emailId = normalizeEmail(seed.email);
    const ref = doc(db, 'user_directory', emailId);
    try {
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          email: emailId,
          fullName: seed.fullName,
          role: seed.role,
          status: seed.status,
          createdBy: normActor,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.warn(`Seed check skipped for ${emailId}:`, err);
    }
  }
}

export function subscribeOwnDirectoryEntry(
  email: string,
  onData: (entry: ManagedUserRecord | null) => void,
  onError?: (err: Error) => void
): () => void {
  const emailId = normalizeEmail(email);
  if (!isValidEmailAddress(emailId)) {
    onData(null);
    return () => {};
  }
  const ref = doc(db, 'user_directory', emailId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(mapDocToManagedUser(snap.id, snap.data() as Record<string, unknown>));
    },
    (err) => {
      if (onError) onError(err);
      else console.error('Own directory subscription error:', err);
    }
  );
}

export function subscribeUserDirectory(
  onData: (users: ManagedUserRecord[]) => void,
  onError?: (err: Error) => void
): () => void {
  const colRef = collection(db, 'user_directory');
  return onSnapshot(
    colRef,
    (snapshot) => {
      const list = snapshot.docs.map((d) =>
        mapDocToManagedUser(d.id, d.data() as Record<string, unknown>)
      );
      const rank: Record<ManagedUserRole, number> = {
        super_admin: 0,
        admin: 1,
        editor: 2,
        viewer: 3,
      };
      list.sort((a, b) => {
        const diff = rank[a.role] - rank[b.role];
        if (diff !== 0) return diff;
        return a.fullName.localeCompare(b.fullName);
      });
      onData(list);
    },
    (err) => {
      if (onError) {
        onError(err);
      } else {
        handleFirestoreError(err, OperationType.LIST, 'user_directory');
      }
    }
  );
}

export async function createManagedUser(params: {
  email: string;
  fullName: string;
  role: ManagedUserRole;
  actorEmail: string;
}): Promise<void> {
  const emailId = normalizeEmail(params.email);
  const fullName = params.fullName.trim().slice(0, 140);
  if (!isValidEmailAddress(emailId)) {
    throw new Error('يرجى إدخال بريد إلكتروني صحيح.');
  }
  if (fullName.length < 2) {
    throw new Error('يرجى إدخال الاسم الكامل للمستخدم.');
  }

  const ref = doc(db, 'user_directory', emailId);
  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      throw new Error('هذا البريد الإلكتروني مسجل مسبقاً في دليل المستخدمين.');
    }
    await setDoc(ref, {
      email: emailId,
      fullName,
      role: params.role,
      status: 'active',
      createdBy: normalizeEmail(params.actorEmail),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (err instanceof Error && err.message.includes('مسجل مسبقاً')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, `user_directory/${emailId}`);
  }
}

export async function updateManagedUser(params: {
  email: string;
  fullName: string;
  role: ManagedUserRole;
  status: UserStatus;
}): Promise<void> {
  const emailId = normalizeEmail(params.email);
  const fullName = params.fullName.trim().slice(0, 140);
  if (!isValidEmailAddress(emailId)) {
    throw new Error('البريد الإلكتروني غير صالح.');
  }
  if (fullName.length < 2) {
    throw new Error('يرجى إدخال الاسم الكامل للمستخدم.');
  }
  if (isPrimarySuperAdminEmail(emailId) && (params.role !== 'super_admin' || params.status !== 'active')) {
    throw new Error('لا يمكن تغيير صلاحية أو تعطيل حساب مدير النظام الرئيسي (Super Admin).');
  }

  const ref = doc(db, 'user_directory', emailId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      throw new Error('المستخدم غير موجود في قاعدة البيانات.');
    }
    await updateDoc(ref, {
      fullName,
      role: params.role,
      status: params.status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('غير موجود') || err.message.includes('لا يمكن'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `user_directory/${emailId}`);
  }
}

export async function toggleManagedUserStatus(
  user: ManagedUserRecord
): Promise<void> {
  const nextStatus: UserStatus = user.status === 'active' ? 'disabled' : 'active';
  await updateManagedUser({
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    status: nextStatus,
  });
}

export async function deleteManagedUser(email: string): Promise<void> {
  const emailId = normalizeEmail(email);
  if (isPrimarySuperAdminEmail(emailId)) {
    throw new Error('لا يمكن حذف حساب مدير النظام الرئيسي (Super Admin).');
  }
  const ref = doc(db, 'user_directory', emailId);
  try {
    await deleteDoc(ref);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `user_directory/${emailId}`);
  }
}
