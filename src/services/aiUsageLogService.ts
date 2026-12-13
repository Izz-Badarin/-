import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, getFirebaseAuthHeaders, WORKSPACE_ID } from '../firebase';
import type {
  AiLogProvider,
  AiLogRecord,
  AiLogStatus,
  AiUsageLog,
  AiUsageStatus,
} from '../types';

export const AI_USAGE_LOGS_COLLECTION = 'ai_usage_logs';
export const AI_LOGS_COLLECTION = 'ai_logs';
const CLIENT_SESSION_STORAGE_KEY = 'rawafid_ai_client_session_v1';

export function getOrCreateAiClientSessionId(): string {
  if (typeof window === 'undefined') return 'server-session';
  const signedEmail = auth.currentUser?.email;
  if (signedEmail) {
    return `staff_${signedEmail.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60)}`;
  }
  try {
    const existing = window.localStorage.getItem(CLIENT_SESSION_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9._-]{8,64}$/.test(existing)) {
      return existing;
    }
    const generated = `guest_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem(CLIENT_SESSION_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `guest_${Date.now().toString(36)}`;
  }
}

export interface RecordAiUsageInput {
  requestCount: number;
  charCount: number;
  status: AiUsageStatus;
  provider: AiUsageLog['provider'];
  mode: 'explain' | 'chat';
  systemType?: string;
  errorReason?: string;
  userLabel?: string;
}

function normalizeProviderForLog(
  rawProvider: AiUsageLog['provider'] | string
): { provider: AiUsageLog['provider']; tag?: string } {
  switch (rawProvider) {
    case 'gemini-free-tier':
      return { provider: 'gemini-free-tier' };
    case 'openai-compatible-free':
      return { provider: 'openai-compatible-free' };
    case 'guard':
      return { provider: 'guard' };
    case 'groq':
      return { provider: 'groq', tag: 'groq' };
    case 'cache':
      return { provider: 'cache', tag: 'cache_hit' };
    case 'local-knowledge-engine':
    default:
      return { provider: 'local-knowledge-engine' };
  }
}

function generateLogDocId(): string {
  return `ailog-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function recordAiUsageLog(input: RecordAiUsageInput): Promise<void> {
  const signedEmail = auth.currentUser?.email;
  const sessionFallback = getOrCreateAiClientSessionId();
  const safeUserLabel = (
    input.userLabel ||
    (signedEmail ? signedEmail.toLowerCase() : sessionFallback)
  )
    .replace(/\s+/g, '_')
    .slice(0, 120);

  const normalized = normalizeProviderForLog(input.provider);
  const combinedReason = [
    normalized.tag ? `[${normalized.tag}]` : '',
    input.errorReason ? String(input.errorReason).trim() : '',
  ]
    .filter(Boolean)
    .join(' ')
    .slice(0, 240);

  const allowedStatuses: AiUsageStatus[] = [
    'success',
    'rate_limited',
    'cooldown',
    'domain_blocked',
    'validation_rejected',
    'fallback',
    'error',
  ];
  const safeStatus: AiUsageStatus = allowedStatuses.includes(input.status)
    ? input.status
    : 'fallback';

  const logId = generateLogDocId();
  const timestampIso = new Date().toISOString();
  const safeRequestCount = Math.max(1, Math.min(5000, Math.round(input.requestCount || 1)));
  const safeCharCount = Math.max(0, Math.min(5000, Math.round(input.charCount || 0)));
  const safeMode = input.mode === 'explain' ? 'explain' : 'chat';
  const safeSystemType = input.systemType ? input.systemType.slice(0, 40) : undefined;

  // 1. Primary cloud write to Firestore ai_usage_logs
  const firestorePromise = setDoc(doc(db, AI_USAGE_LOGS_COLLECTION, logId), {
    id: logId,
    workspaceId: WORKSPACE_ID,
    timestampIso,
    userLabel: safeUserLabel,
    requestCount: safeRequestCount,
    charCount: safeCharCount,
    status: safeStatus,
    provider: normalized.provider,
    mode: safeMode,
    ...(safeSystemType ? { systemType: safeSystemType } : {}),
    ...(combinedReason ? { errorReason: combinedReason } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch(() => {
    // Silent non-blocking fallback when rules are not yet deployed on external Firebase project
  });

  // 2. Local server mirror (authenticated staff only; visitor queries are logged directly by /api/ai/energy-consultant)
  const serverPromise = auth.currentUser?.emailVerified
    ? getFirebaseAuthHeaders()
        .then((authHeaders) => {
          if (!authHeaders.Authorization) return;
          return fetch('/api/ai/usage-logs', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders },
            body: JSON.stringify({
              userLabel: safeUserLabel,
              requestCount: safeRequestCount,
              charCount: safeCharCount,
              status: safeStatus,
              provider: normalized.provider,
              mode: safeMode,
              ...(safeSystemType ? { systemType: safeSystemType } : {}),
              ...(combinedReason ? { errorReason: combinedReason } : {}),
            }),
          });
        })
        .catch(() => {
          // Non-blocking audit logging failure should not crash user consultation flow
        })
    : Promise.resolve();

  await Promise.allSettled([firestorePromise, serverPromise]);
}

export interface RecordAiLogInput {
  provider: AiLogProvider;
  status: AiLogStatus;
  error?: string;
  responseTime: number;
  userId?: string;
  skipServerMirror?: boolean;
}

export async function recordAiLog(input: RecordAiLogInput): Promise<void> {
  const signedEmail = auth.currentUser?.email;
  const sessionFallback = getOrCreateAiClientSessionId();
  const safeUserId = (
    input.userId ||
    (signedEmail ? signedEmail.toLowerCase() : sessionFallback)
  )
    .replace(/\s+/g, '_')
    .slice(0, 120);

  const logId = generateLogDocId();
  const timestampIso = new Date().toISOString();
  const safeError = String(input.error || '').slice(0, 400);
  const safeResponseTime = Math.max(0, Math.min(600000, Math.round(Number(input.responseTime) || 0)));

  // 1. Primary cloud write to Firestore collection 'ai_logs'
  //    Matches isValidAiLogCreate schema (timestamp, provider, status, error, responseTime, userId)
  const firestorePromise = setDoc(doc(db, AI_LOGS_COLLECTION, logId), {
    id: logId,
    workspaceId: WORKSPACE_ID,
    timestamp: serverTimestamp(),
    timestampIso,
    provider: input.provider,
    status: input.status,
    error: safeError,
    responseTime: safeResponseTime,
    userId: safeUserId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  }).catch(() => {
    // Non-blocking fallback when rules are not yet deployed on external Firebase project
  });

  // 2. Local server mirror (skipped if /api/ai/energy-consultant already appended it or caller is unauthenticated)
  const serverPromise =
    input.skipServerMirror || !auth.currentUser?.emailVerified
      ? Promise.resolve()
      : getFirebaseAuthHeaders()
          .then((authHeaders) => {
            if (!authHeaders.Authorization) return;
            return fetch('/api/ai/logs', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...authHeaders },
              body: JSON.stringify({
                provider: input.provider,
                status: input.status,
                error: safeError,
                responseTime: safeResponseTime,
                userId: safeUserId,
              }),
            });
          })
          .catch(() => {
            // Non-blocking audit logging failure should not crash user consultation flow
          });

  await Promise.allSettled([firestorePromise, serverPromise]);
}

function mapUsageLogRow(d: any): AiUsageLog {
  return {
    id: String(d.id || ''),
    workspaceId: String(d.workspaceId || WORKSPACE_ID),
    timestampIso: String(d.timestampIso || new Date().toISOString()),
    userLabel: String(d.userLabel || 'guest'),
    requestCount: Number(d.requestCount) || 1,
    charCount: Number(d.charCount) || 0,
    status: (d.status || 'success') as AiUsageStatus,
    provider: (d.provider || 'gemini-free-tier') as AiUsageLog['provider'],
    mode: d.mode === 'explain' ? 'explain' : 'chat',
    systemType: typeof d.systemType === 'string' ? d.systemType : undefined,
    errorReason: typeof d.errorReason === 'string' ? d.errorReason : undefined,
  };
}

function mapAiLogRow(d: any): AiLogRecord {
  return {
    id: String(d.id || ''),
    workspaceId: String(d.workspaceId || WORKSPACE_ID),
    timestampIso: String(d.timestampIso || new Date().toISOString()),
    provider: (d.provider || 'local') as AiLogProvider,
    status: (d.status || 'fallback') as AiLogStatus,
    error: typeof d.error === 'string' ? d.error : '',
    responseTime: Number(d.responseTime) || 0,
    userId: String(d.userId || 'guest'),
  };
}

async function fetchServerUsageLogs(maxRows = 80): Promise<AiUsageLog[]> {
  if (!auth.currentUser?.emailVerified) return [];
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    if (!authHeaders.Authorization) return [];
    const resp = await fetch('/api/ai/usage-logs', { cache: 'no-store', headers: authHeaders });
    if (!resp.ok) return [];
    const data = (await resp.json().catch(() => null)) as { ok?: boolean; logs?: any[] } | null;
    if (!data || !Array.isArray(data.logs)) return [];
    return data.logs.slice(0, maxRows).map(mapUsageLogRow);
  } catch {
    return [];
  }
}

async function fetchServerAiLogs(maxRows = 80): Promise<AiLogRecord[]> {
  if (!auth.currentUser?.emailVerified) return [];
  try {
    const authHeaders = await getFirebaseAuthHeaders();
    if (!authHeaders.Authorization) return [];
    const resp = await fetch('/api/ai/logs', { cache: 'no-store', headers: authHeaders });
    if (!resp.ok) return [];
    const data = (await resp.json().catch(() => null)) as { ok?: boolean; logs?: any[] } | null;
    if (!data || !Array.isArray(data.logs)) return [];
    return data.logs.slice(0, maxRows).map(mapAiLogRow);
  } catch {
    return [];
  }
}

export async function fetchAiUsageLogs(maxRows = 80): Promise<AiUsageLog[]> {
  if (auth.currentUser?.emailVerified) {
    try {
      const q = query(
        collection(db, AI_USAGE_LOGS_COLLECTION),
        orderBy('createdAt', 'desc'),
        limit(maxRows)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        return snap.docs.map((docSnap) => mapUsageLogRow({ id: docSnap.id, ...docSnap.data() }));
      }
    } catch {
      // Fallback to server cache mirror
    }
  }
  return fetchServerUsageLogs(maxRows);
}

export async function fetchAiLogs(maxRows = 80): Promise<AiLogRecord[]> {
  if (auth.currentUser?.emailVerified) {
    try {
      const q = query(
        collection(db, AI_LOGS_COLLECTION),
        orderBy('createdAt', 'desc'),
        limit(maxRows)
      );
      const snap = await getDocs(q);
      if (!snap.empty) {
        return snap.docs.map((docSnap) => mapAiLogRow({ id: docSnap.id, ...docSnap.data() }));
      }
    } catch {
      // Fallback to server cache mirror
    }
  }
  return fetchServerAiLogs(maxRows);
}

export function subscribeAiUsageLogs(
  onData: (logs: AiUsageLog[]) => void,
  _onError?: (err: Error) => void,
  maxRows = 80
): Unsubscribe {
  let active = true;
  let unsubFirestore: Unsubscribe | null = null;

  const pullServer = async () => {
    const items = await fetchServerUsageLogs(maxRows);
    if (active) onData(items);
  };

  if (auth.currentUser?.emailVerified) {
    try {
      const q = query(
        collection(db, AI_USAGE_LOGS_COLLECTION),
        orderBy('createdAt', 'desc'),
        limit(maxRows)
      );
      unsubFirestore = onSnapshot(
        q,
        (snap) => {
          if (!active) return;
          if (!snap.empty) {
            onData(snap.docs.map((docSnap) => mapUsageLogRow({ id: docSnap.id, ...docSnap.data() })));
          } else {
            void pullServer();
          }
        },
        () => {
          void pullServer();
        }
      );
    } catch {
      void pullServer();
    }
  } else {
    void pullServer();
  }

  const timer =
    typeof window !== 'undefined' && !unsubFirestore
      ? window.setInterval(() => void pullServer(), 8000)
      : null;

  return () => {
    active = false;
    if (unsubFirestore) unsubFirestore();
    if (timer !== null && typeof window !== 'undefined') {
      window.clearInterval(timer);
    }
  };
}

export function subscribeAiLogs(
  onData: (logs: AiLogRecord[]) => void,
  _onError?: (err: Error) => void,
  maxRows = 80
): Unsubscribe {
  let active = true;
  let unsubFirestore: Unsubscribe | null = null;

  const pullServer = async () => {
    const items = await fetchServerAiLogs(maxRows);
    if (active) onData(items);
  };

  if (auth.currentUser?.emailVerified) {
    try {
      const q = query(
        collection(db, AI_LOGS_COLLECTION),
        orderBy('createdAt', 'desc'),
        limit(maxRows)
      );
      unsubFirestore = onSnapshot(
        q,
        (snap) => {
          if (!active) return;
          if (!snap.empty) {
            onData(snap.docs.map((docSnap) => mapAiLogRow({ id: docSnap.id, ...docSnap.data() })));
          } else {
            void pullServer();
          }
        },
        () => {
          void pullServer();
        }
      );
    } catch {
      void pullServer();
    }
  } else {
    void pullServer();
  }

  const timer =
    typeof window !== 'undefined' && !unsubFirestore
      ? window.setInterval(() => void pullServer(), 8000)
      : null;

  return () => {
    active = false;
    if (unsubFirestore) unsubFirestore();
    if (timer !== null && typeof window !== 'undefined') {
      window.clearInterval(timer);
    }
  };
}
