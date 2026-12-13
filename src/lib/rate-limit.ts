/**
 * Окремий модуль, бо middleware не бачить результат перевірки пароля, а
 * рахувати треба саме невдалі спроби.
 */
export const LOGIN_RATE_LIMIT = 20;
export const LOGIN_RATE_WINDOW_MS = 15 * 60 * 1000;

/** Відновлення затирає всю базу, тому підтвердження паролем лімітується жорсткіше. */
export const RESTORE_RATE_LIMIT = 5;
export const RESTORE_RATE_WINDOW_MS = 15 * 60 * 1000;

const MAX_TRACKED_KEYS = 500;

const failures = new Map<string, number[]>();

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

function windowOf(key: string, now: number, windowMs: number): number[] {
  const fresh = (failures.get(key) ?? []).filter(
    (attempt) => now - attempt < windowMs
  );
  if (fresh.length === 0) failures.delete(key);
  else failures.set(key, fresh);
  return fresh;
}

export function checkRateLimit(
  key: string,
  limit = LOGIN_RATE_LIMIT,
  windowMs = LOGIN_RATE_WINDOW_MS,
  now = Date.now()
): RateLimitDecision {
  const fresh = windowOf(key, now, windowMs);
  const oldest = fresh[0];
  return {
    allowed: fresh.length < limit,
    remaining: Math.max(0, limit - fresh.length),
    retryAfterMs:
      oldest === undefined ? 0 : Math.max(0, windowMs - (now - oldest)),
  };
}

/** Записує невдалу спробу; під час блокування лічильник не продовжується. */
export function registerFailure(
  key: string,
  limit = LOGIN_RATE_LIMIT,
  windowMs = LOGIN_RATE_WINDOW_MS,
  now = Date.now()
): RateLimitDecision {
  const fresh = windowOf(key, now, windowMs);
  if (fresh.length < limit) {
    failures.set(key, [...fresh, now]);
    evictOverflow(now, windowMs);
  }
  return checkRateLimit(key, limit, windowMs, now);
}

export function resetRateLimit(key: string): void {
  failures.delete(key);
}

function evictOverflow(now: number, windowMs: number): void {
  if (failures.size <= MAX_TRACKED_KEYS) return;
  for (const [key, attempts] of failures) {
    if (failures.size <= MAX_TRACKED_KEYS) return;
    const last = attempts[attempts.length - 1];
    if (last === undefined || now - last >= windowMs) failures.delete(key);
  }
  while (failures.size > MAX_TRACKED_KEYS) {
    const oldestKey = failures.keys().next().value;
    if (oldestKey === undefined) break;
    failures.delete(oldestKey);
  }
}

export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || "local";
}

export function formatRetryAfter(retryAfterMs: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterMs / 60000));
  return String(minutes);
}
