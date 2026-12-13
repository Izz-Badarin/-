import process from 'node:process';

export interface DistributedRateLimitOptions {
  namespace: string;
  key: string;
  maxHits: number;
  windowMs: number;
  cooldownMs?: number;
  cooldownMessage?: string;
  limitMessage?: string;
}

export interface DistributedRateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds?: number;
  reason?: string;
  backend: 'upstash-redis-rest' | 'in-memory-instance';
}

interface MemoryRateBucket {
  windowKey: string;
  count: number;
  lastAt: number;
  expiresAt: number;
}

const memoryBuckets = new Map<string, MemoryRateBucket>();

export function resetRateLimiterForTests(): void {
  memoryBuckets.clear();
}

function resolveUpstashConfig(): { url: string; token: string } | null {
  const rawUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const rawToken = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!rawUrl || !rawToken) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return null;
    return {
      url: rawUrl.replace(/\/+$/, ''),
      token: rawToken,
    };
  } catch {
    return null;
  }
}

export function getRateLimiterBackendMode(): 'upstash-redis-rest' | 'in-memory-instance' {
  return resolveUpstashConfig() ? 'upstash-redis-rest' : 'in-memory-instance';
}

function pruneMemoryBuckets(now: number): void {
  if (memoryBuckets.size < 4000) return;
  for (const [k, v] of memoryBuckets.entries()) {
    if (now > v.expiresAt) {
      memoryBuckets.delete(k);
    }
  }
}

function checkMemoryRateLimit(opts: DistributedRateLimitOptions): DistributedRateLimitResult {
  const now = Date.now();
  pruneMemoryBuckets(now);
  const windowId = Math.floor(now / opts.windowMs);
  const bucketKey = `${opts.namespace}:${opts.key}`;
  const windowKey = String(windowId);
  const prev = memoryBuckets.get(bucketKey);

  if (!prev || prev.windowKey !== windowKey) {
    memoryBuckets.set(bucketKey, {
      windowKey,
      count: 1,
      lastAt: now,
      expiresAt: (windowId + 1) * opts.windowMs,
    });
    return {
      allowed: true,
      remaining: Math.max(0, opts.maxHits - 1),
      backend: 'in-memory-instance',
    };
  }

  if (opts.cooldownMs && opts.cooldownMs > 0 && now - prev.lastAt < opts.cooldownMs) {
    return {
      allowed: false,
      remaining: Math.max(0, opts.maxHits - prev.count),
      retryAfterSeconds: Math.max(1, Math.ceil((opts.cooldownMs - (now - prev.lastAt)) / 1000)),
      reason: opts.cooldownMessage || 'يرجى الانتظار بضع ثوانٍ ثم المحاولة مجدداً.',
      backend: 'in-memory-instance',
    };
  }

  if (prev.count >= opts.maxHits) {
    const retryAfterSeconds = Math.max(1, Math.ceil((prev.expiresAt - now) / 1000));
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
      reason: opts.limitMessage || 'تم الوصول إلى الحد الأقصى المسموح مؤقتاً.',
      backend: 'in-memory-instance',
    };
  }

  prev.count += 1;
  prev.lastAt = now;
  return {
    allowed: true,
    remaining: Math.max(0, opts.maxHits - prev.count),
    backend: 'in-memory-instance',
  };
}

export async function checkDistributedFixedWindow(
  opts: DistributedRateLimitOptions
): Promise<DistributedRateLimitResult> {
  const upstash = resolveUpstashConfig();
  if (!upstash) {
    return checkMemoryRateLimit(opts);
  }

  const now = Date.now();
  const windowId = Math.floor(now / opts.windowMs);
  const safeActorKey = opts.key.replace(/[^a-zA-Z0-9._:@-]/g, '_').slice(0, 120);
  const countRedisKey = `rawafid:rl:${opts.namespace}:${safeActorKey}:${windowId}`;
  const cooldownRedisKey = `rawafid:cd:${opts.namespace}:${safeActorKey}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    if (opts.cooldownMs && opts.cooldownMs > 0) {
      const cdResp = await fetch(
        `${upstash.url}/set/${encodeURIComponent(cooldownRedisKey)}/1/PX/${Math.max(
          500,
          Math.round(opts.cooldownMs)
        )}/NX`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: { Authorization: `Bearer ${upstash.token}` },
        }
      );
      if (cdResp.ok) {
        const cdJson = (await cdResp.json()) as { result?: string | null };
        if (cdJson.result === null) {
          return {
            allowed: false,
            remaining: opts.maxHits,
            retryAfterSeconds: Math.max(1, Math.ceil(opts.cooldownMs / 1000)),
            reason: opts.cooldownMessage || 'يرجى الانتظار بضع ثوانٍ ثم المحاولة مجدداً.',
            backend: 'upstash-redis-rest',
          };
        }
      }
    }

    const pipelineResp = await fetch(`${upstash.url}/pipeline`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${upstash.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', countRedisKey],
        ['PEXPIRE', countRedisKey, Math.max(1000, Math.round(opts.windowMs))],
      ]),
    });

    if (!pipelineResp.ok) {
      return checkMemoryRateLimit(opts);
    }

    const results = (await pipelineResp.json()) as Array<{ result?: number }>;
    const count = Number(results?.[0]?.result) || 1;
    if (count > opts.maxHits) {
      const windowEnd = (windowId + 1) * opts.windowMs;
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((windowEnd - now) / 1000)),
        reason: opts.limitMessage || 'تم الوصول إلى الحد الأقصى المسموح مؤقتاً.',
        backend: 'upstash-redis-rest',
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, opts.maxHits - count),
      backend: 'upstash-redis-rest',
    };
  } catch {
    return checkMemoryRateLimit(opts);
  } finally {
    clearTimeout(timer);
  }
}
