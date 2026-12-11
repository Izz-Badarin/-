import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  testConnection,
  WORKSPACE_ID,
} from '../firebase';
import {
  getBootstrapRoleForEmail,
  INITIAL_MANAGED_USERS,
  isPrimarySuperAdminEmail,
  normalizeEmail,
  seedInitialUsersIfNeeded,
  subscribeOwnDirectoryEntry,
} from '../services/userDirectory';
import { ManagedUserRecord, UserProfile, UserRole } from '../types';

export interface AuthContextValue {
  profile: UserProfile | null;
  authReady: boolean;
  isAuthenticated: boolean;
  isAuthorizedTeamMember: boolean;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  canManageUsers: boolean;
  canAccessSettings: boolean;
  canAccessReports: boolean;
  canEditRecords: boolean;
  canDeleteRecords: boolean;
  canManageSuppliers: boolean;
  canDeleteSuppliers: boolean;
  canEditProducts: boolean;
  canEditProductPrices: boolean;
  canEditBaseProfitRules: boolean;
  canDeleteProducts: boolean;
  canImportExcel: boolean;
  canResetStock: boolean;
  canAccessAuditCenter: boolean;
  canViewSecurityAuditLogs: boolean;
  isSigningIn: boolean;
  authError: string | null;
  unauthorizedDomain: string | null;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function cleanupPreMigrationLocalCaches(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (
        k &&
        k.startsWith('rawafid_') &&
        k !== 'rawafid_public_theme' &&
        k !== 'rawafid_ui_theme' &&
        k !== 'rawafid_favorite_products_v1' &&
        k !== 'rawafid_recent_products_v1' &&
        k !== 'rawafid_quotation_draft_v1' &&
        k !== 'rawafid_quotation_templates_v1'
      ) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Ignore storage access restrictions
  }
}

async function upsertUserSessionProfile(user: User, email: string): Promise<void> {
  if (!user.emailVerified) return;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = (user.displayName || email.split('@')[0] || 'User').slice(0, 140);
    const photoURL = (user.photoURL || '').slice(0, 500);
    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        email,
        displayName,
        ...(photoURL ? { photoURL } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        email,
        displayName,
        ...(photoURL ? { photoURL } : {}),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Session profile sync skipped:', err);
  }
}

function resolveUserProfileFromDirectory(
  user: User,
  dirEntry: ManagedUserRecord | null
): UserProfile {
  const email = normalizeEmail(user.email || '');
  const bootstrapRole = getBootstrapRoleForEmail(email);

  if (!user.emailVerified) {
    return {
      uid: user.uid,
      email,
      displayName: user.displayName || email,
      photoURL: user.photoURL || undefined,
      role: 'user',
      status: 'active',
      workspaceId: WORKSPACE_ID,
    };
  }

  if (isPrimarySuperAdminEmail(email)) {
    return {
      uid: user.uid,
      email,
      displayName: dirEntry?.fullName || user.displayName || 'عزالدين بدارين',
      photoURL: user.photoURL || undefined,
      role: 'super_admin',
      status: 'active',
      workspaceId: WORKSPACE_ID,
      isBootstrap: true,
    };
  }

  if (dirEntry) {
    if (dirEntry.status === 'disabled') {
      return {
        uid: user.uid,
        email,
        displayName: dirEntry.fullName || user.displayName || email,
        photoURL: user.photoURL || undefined,
        role: 'user',
        status: 'disabled',
        workspaceId: WORKSPACE_ID,
      };
    }
    return {
      uid: user.uid,
      email,
      displayName: dirEntry.fullName || user.displayName || email,
      photoURL: user.photoURL || undefined,
      role: dirEntry.role,
      status: 'active',
      workspaceId: WORKSPACE_ID,
      isBootstrap: Boolean(bootstrapRole),
    };
  }

  if (bootstrapRole) {
    const bootstrapSeed = INITIAL_MANAGED_USERS.find((u) => normalizeEmail(u.email) === email);
    return {
      uid: user.uid,
      email,
      displayName: bootstrapSeed?.fullName || user.displayName || email,
      photoURL: user.photoURL || undefined,
      role: bootstrapRole,
      status: 'active',
      workspaceId: WORKSPACE_ID,
      isBootstrap: true,
    };
  }

  return {
    uid: user.uid,
    email,
    displayName: user.displayName || email,
    photoURL: user.photoURL || undefined,
    role: 'user',
    status: 'active',
    workspaceId: WORKSPACE_ID,
  };
}

function mapFirebaseAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code || '')
      : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'تم إغلاق نافذة تسجيل الدخول عبر Google قبل إتمام العملية.';
    case 'auth/popup-blocked':
      return 'تم حظر النافذة المنبثقة من المتصفح. يرجى السماح بالنوافذ المنبثقة لهذا الموقع والمحاولة مجدداً.';
    case 'auth/unauthorized-domain':
      return 'هذا النطاق غير مضاف بعد إلى النطاقات المصرح بها في Firebase Authentication.';
    case 'auth/network-request-failed':
      return 'تعذر الاتصال بخدمة المصادقة. تأكد من اتصالك بالإنترنت وحاول مجدداً.';
    default:
      return err instanceof Error && err.message
        ? err.message
        : 'تعذر إتمام تسجيل الدخول عبر Google.';
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [unauthorizedDomain, setUnauthorizedDomain] = useState<string | null>(null);
  const dirUnsubRef = useRef<(() => void) | null>(null);
  const seededForEmailRef = useRef<string | null>(null);

  useEffect(() => {
    cleanupPreMigrationLocalCaches();
    void testConnection();

    const unsubAuth = onAuthStateChanged(auth, (firebaseUser) => {
      if (dirUnsubRef.current) {
        dirUnsubRef.current();
        dirUnsubRef.current = null;
      }

      if (!firebaseUser) {
        setProfile(null);
        setAuthReady(true);
        return;
      }

      const email = normalizeEmail(firebaseUser.email || '');
      // Set immediate baseline profile while directory subscription settles
      setProfile(resolveUserProfileFromDirectory(firebaseUser, null));

      if (firebaseUser.emailVerified && email) {
        void upsertUserSessionProfile(firebaseUser, email);
        if (
          isPrimarySuperAdminEmail(email) &&
          seededForEmailRef.current !== email
        ) {
          seededForEmailRef.current = email;
          void seedInitialUsersIfNeeded(email);
        }

        let settled = false;
        dirUnsubRef.current = subscribeOwnDirectoryEntry(
          email,
          (entry) => {
            setProfile(resolveUserProfileFromDirectory(firebaseUser, entry));
            if (!settled) {
              settled = true;
              setAuthReady(true);
            }
          },
          () => {
            setProfile(resolveUserProfileFromDirectory(firebaseUser, null));
            if (!settled) {
              settled = true;
              setAuthReady(true);
            }
          }
        );
      } else {
        setAuthReady(true);
      }
    });

    return () => {
      unsubAuth();
      if (dirUnsubRef.current) {
        dirUnsubRef.current();
        dirUnsubRef.current = null;
      }
    };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setIsSigningIn(true);
    setAuthError(null);
    setUnauthorizedDomain(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code || '')
          : '';
      if (code === 'auth/unauthorized-domain' && typeof window !== 'undefined' && window.location?.hostname) {
        setUnauthorizedDomain(window.location.hostname);
      }
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      setIsSigningIn(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setAuthError(null);
    setUnauthorizedDomain(null);
    try {
      await signOut(auth);
      setProfile(null);
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    }
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setUnauthorizedDomain(null);
  }, []);

  const role: UserRole = profile?.role || 'user';
  const isActive = Boolean(profile && profile.status === 'active');
  const isAuthorizedTeamMember = Boolean(
    isActive && (role === 'super_admin' || role === 'admin' || role === 'editor' || role === 'viewer')
  );
  const isSuperAdmin = Boolean(isActive && role === 'super_admin');
  const isAdmin = Boolean(isActive && role === 'admin');
  const canManageUsers = Boolean(isActive && (role === 'super_admin' || role === 'admin'));
  const canAccessSettings = isSuperAdmin;
  const canAccessReports = Boolean(isActive && (role === 'super_admin' || role === 'admin'));
  const canEditRecords = Boolean(
    isActive && (role === 'super_admin' || role === 'admin' || role === 'editor')
  );
  const canDeleteRecords = Boolean(isActive && (role === 'super_admin' || role === 'admin'));
  const canManageSuppliers = Boolean(isActive && (role === 'super_admin' || role === 'admin'));
  const canDeleteSuppliers = isSuperAdmin;
  const canEditProducts = Boolean(isActive && (role === 'super_admin' || role === 'admin'));
  const canEditProductPrices = Boolean(isActive && (role === 'super_admin' || role === 'admin'));
  const canEditBaseProfitRules = isSuperAdmin;
  const canDeleteProducts = Boolean(isActive && (role === 'super_admin' || role === 'admin'));
  const canImportExcel = Boolean(isActive && (role === 'super_admin' || role === 'admin'));
  const canResetStock = isSuperAdmin;
  const canAccessAuditCenter = Boolean(isActive && (role === 'super_admin' || role === 'admin'));
  const canViewSecurityAuditLogs = isSuperAdmin;

  return (
    <AuthContext.Provider
      value={{
        profile,
        authReady,
        isAuthenticated: Boolean(profile),
        isAuthorizedTeamMember,
        isSuperAdmin,
        isAdmin,
        canManageUsers,
        canAccessSettings,
        canAccessReports,
        canEditRecords,
        canDeleteRecords,
        canManageSuppliers,
        canDeleteSuppliers,
        canEditProducts,
        canEditProductPrices,
        canEditBaseProfitRules,
        canDeleteProducts,
        canImportExcel,
        canResetStock,
        canAccessAuditCenter,
        canViewSecurityAuditLogs,
        isSigningIn,
        authError,
        unauthorizedDomain,
        signInWithGoogle,
        logout,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    return {
      profile: null,
      authReady: true,
      isAuthenticated: false,
      isAuthorizedTeamMember: false,
      isSuperAdmin: false,
      isAdmin: false,
      canManageUsers: false,
      canAccessSettings: false,
      canAccessReports: false,
      canEditRecords: false,
      canDeleteRecords: false,
      canManageSuppliers: false,
      canDeleteSuppliers: false,
      canEditProducts: false,
      canEditProductPrices: false,
      canEditBaseProfitRules: false,
      canDeleteProducts: false,
      canImportExcel: false,
      canResetStock: false,
      canAccessAuditCenter: false,
      canViewSecurityAuditLogs: false,
      isSigningIn: false,
      authError: null,
      unauthorizedDomain: null,
      signInWithGoogle: async () => {},
      logout: async () => {},
      clearAuthError: () => {},
    };
  }
  return ctx;
}
