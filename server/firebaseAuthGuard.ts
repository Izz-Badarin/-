import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { UserRole } from '../src/types.js';

export interface VerifiedApiActor {
  authenticated: boolean;
  uid?: string;
  email: string;
  displayName: string;
  role: UserRole;
  error?: string;
}

interface FirebaseAppletConfig {
  projectId?: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
}

interface CachedActorEntry {
  actor: VerifiedApiActor;
  expiresAtMs: number;
}

const TOKEN_CACHE_TTL_MS = 2 * 60 * 1000;
const tokenActorCache = new Map<string, CachedActorEntry>();

const PRIMARY_SUPER_ADMIN_EMAIL = (
  process.env.VITE_SUPER_ADMIN_EMAIL || 'eng.izzbadarin@gmail.com'
)
  .trim()
  .toLowerCase();

const BOOTSTRAP_ADMIN_EMAILS = new Set(
  (process.env.VITE_ADMIN_EMAILS || 'hraibat.malek@gmail.com,emoalb96@gmail.com')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
);

function loadFirebaseAppletConfig(): FirebaseAppletConfig {
  try {
    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);
    const candidates = [
      path.resolve(__dirname, '../firebase-applet-config.json'),
      path.resolve(process.cwd(), 'firebase-applet-config.json'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          return parsed as FirebaseAppletConfig;
        }
      }
    }
  } catch {
    // Fallback to environment variables
  }
  return {};
}

const appletConfig = loadFirebaseAppletConfig();

function getFirebaseApiKey(): string {
  return (
    process.env.VITE_FIREBASE_API_KEY?.trim() ||
    process.env.FIREBASE_WEB_API_KEY?.trim() ||
    appletConfig.apiKey?.trim() ||
    ''
  );
}

export function getFirebaseProjectId(): string {
  return (
    process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    appletConfig.projectId?.trim() ||
    ''
  );
}

export function getFirestoreDatabaseId(): string {
  return (
    process.env.VITE_FIREBASE_DATABASE_ID?.trim() ||
    process.env.FIREBASE_DATABASE_ID?.trim() ||
    appletConfig.firestoreDatabaseId?.trim() ||
    '(default)'
  );
}

export function getFirestoreRestContext(): {
  projectId: string;
  databaseId: string;
  documentsBaseUrl: string;
} {
  const projectId = getFirebaseProjectId();
  const databaseId = getFirestoreDatabaseId();
  const documentsBaseUrl = projectId
    ? `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/${encodeURIComponent(databaseId)}/documents`
    : '';
  return { projectId, databaseId, documentsBaseUrl };
}

export function extractBearerToken(headers: Record<string, unknown> | undefined): string | null {
  if (!headers) return null;
  const rawAuth = headers.authorization ?? headers.Authorization;
  const authStr = Array.isArray(rawAuth) ? String(rawAuth[0] || '') : String(rawAuth || '');
  const trimmed = authStr.trim();
  if (!/^Bearer\s+/i.test(trimmed)) return null;
  const token = trimmed.replace(/^Bearer\s+/i, '').trim();
  return token.length >= 20 ? token : null;
}

export function hasRoleAtLeast(role: UserRole, minimum: 'viewer' | 'editor' | 'admin' | 'super_admin'): boolean {
  const rank: Record<UserRole, number> = {
    user: 0,
    viewer: 1,
    editor: 2,
    admin: 3,
    super_admin: 4,
  };
  return (rank[role] ?? 0) >= rank[minimum];
}

async function resolveDirectoryRoleForEmail(
  idToken: string,
  email: string
): Promise<{ role: UserRole; disabled: boolean; fullName?: string }> {
  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail === PRIMARY_SUPER_ADMIN_EMAIL) {
    return { role: 'super_admin', disabled: false };
  }

  const projectId = getFirebaseProjectId();
  const databaseId = getFirestoreDatabaseId();
  if (projectId) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3500);
      try {
        const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
          projectId
        )}/databases/${encodeURIComponent(databaseId)}/documents/user_directory/${encodeURIComponent(
          normalizedEmail
        )}`;
        const resp = await fetch(url, {
          method: 'GET',
          signal: controller.signal,
          headers: { Authorization: `Bearer ${idToken}` },
        });
        if (resp.ok) {
          const docJson = (await resp.json()) as {
            fields?: {
              role?: { stringValue?: string };
              status?: { stringValue?: string };
              fullName?: { stringValue?: string };
            };
          };
          const status = docJson.fields?.status?.stringValue || 'active';
          if (status === 'disabled') {
            return { role: 'user', disabled: true };
          }
          const dirRole = (docJson.fields?.role?.stringValue || '').toLowerCase() as UserRole;
          if (['super_admin', 'admin', 'editor', 'viewer'].includes(dirRole)) {
            return {
              role: dirRole,
              disabled: false,
              fullName: docJson.fields?.fullName?.stringValue,
            };
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Fall through to bootstrap check
    }
  }

  if (BOOTSTRAP_ADMIN_EMAILS.has(normalizedEmail)) {
    return { role: 'admin', disabled: false };
  }

  return { role: 'user', disabled: false };
}

export async function verifyFirebaseRequestActor(
  req: { headers?: Record<string, unknown> }
): Promise<VerifiedApiActor> {
  const token = extractBearerToken(req?.headers);
  if (!token) {
    return {
      authenticated: false,
      email: '',
      displayName: '',
      role: 'user',
      error: 'مطلوب رمز مصادقة Firebase صالح (Authorization: Bearer).',
    };
  }

  const cacheKey = crypto.createHash('sha256').update(token).digest('hex');
  const cached = tokenActorCache.get(cacheKey);
  if (cached && cached.expiresAtMs > Date.now()) {
    return cached.actor;
  }

  const apiKey = getFirebaseApiKey();
  if (!apiKey) {
    return {
      authenticated: false,
      email: '',
      displayName: '',
      role: 'user',
      error: 'إعدادات التحقق من Firebase غير مكتملة على الخادم.',
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    let resp: globalThis.Response;
    try {
      resp = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: token }),
        }
      );
    } finally {
      clearTimeout(timer);
    }

    if (!resp.ok) {
      return {
        authenticated: false,
        email: '',
        displayName: '',
        role: 'user',
        error: 'رمز الجلسة منتهي الصلاحية أو غير صالح.',
      };
    }

    const json = (await resp.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        displayName?: string;
        disabled?: boolean;
      }>;
    };
    const fbUser = json.users?.[0];
    const email = String(fbUser?.email || '').trim().toLowerCase();
    if (!fbUser || !email || fbUser.disabled) {
      return {
        authenticated: false,
        email: '',
        displayName: '',
        role: 'user',
        error: 'الحساب غير مفعل أو غير موجود.',
      };
    }

    if (!fbUser.emailVerified) {
      return {
        authenticated: false,
        email,
        displayName: String(fbUser.displayName || email),
        role: 'user',
        error: 'يجب توثيق البريد الإلكتروني قبل تنفيذ هذه العملية.',
      };
    }

    const dirInfo = await resolveDirectoryRoleForEmail(token, email);
    if (dirInfo.disabled) {
      return {
        authenticated: false,
        email,
        displayName: String(fbUser.displayName || email),
        role: 'user',
        error: 'تم تعطيل صلاحيات هذا الحساب في دليل المستخدمين.',
      };
    }

    const actor: VerifiedApiActor = {
      authenticated: true,
      uid: fbUser.localId,
      email,
      displayName: dirInfo.fullName || String(fbUser.displayName || email),
      role: dirInfo.role,
    };

    if (tokenActorCache.size > 200) {
      tokenActorCache.clear();
    }
    tokenActorCache.set(cacheKey, {
      actor,
      expiresAtMs: Date.now() + TOKEN_CACHE_TTL_MS,
    });

    return actor;
  } catch {
    return {
      authenticated: false,
      email: '',
      displayName: '',
      role: 'user',
      error: 'تعذر التحقق من جلسة المصادقة مع Firebase.',
    };
  }
}
