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

/** Обласний ключ, коли застосунок не стоїть за проксі: усі спроби рахуються разом. */
const SHARED_SCOPE = "shared";

/**
 * Коли ключі розрізняються, додається ще й спільний лічильник у
 * GLOBAL_FACTOR разів ширший за клієнтський: помилки одного власника не
 * блокують інших, але ротація адрес не дає нескінченного бруту.
 */
const GLOBAL_FACTOR = 5;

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

/**
 * Ключі, які рахуються для одного запиту. Коли клієнти розрізняються
 * (TRUST_PROXY_HEADERS=true), додається спільний лічильник з стелею у
 * GLOBAL_FACTOR разів вищою: він не дає обійти обмеження ротацією ключів і
 * водночас не блокує інших клієнтів через помилки одного.
 */
function bucketsFor(
  key: string,
  limit: number
): ReadonlyArray<[string, number]> {
  if (process.env.TRUST_PROXY_HEADERS !== "true") return [[key, limit]];
  return [
    [key, limit],
    [`global:${limit}`, limit * GLOBAL_FACTOR],
  ];
}

function decide(
  bucket: string,
  limit: number,
  windowMs: number,
  now: number
): RateLimitDecision {
  const fresh = windowOf(bucket, now, windowMs);
  const oldest = fresh[0];
  return {
    allowed: fresh.length < limit,
    remaining: Math.max(0, limit - fresh.length),
    retryAfterMs:
      oldest === undefined ? 0 : Math.max(0, windowMs - (now - oldest)),
  };
}

/**
 * Заблоковано, якщо хоч один лічильник вичерпано; інакше показуємо найближчий
 * до вичерпання, щоб `remaining` не брехав у бік більшого запасу.
 */
function strictest(
  key: string,
  limit: number,
  windowMs: number,
  now: number
): RateLimitDecision {
  let blocked: RateLimitDecision | null = null;
  let tightest: RateLimitDecision | null = null;
  for (const [bucket, bucketLimit] of bucketsFor(key, limit)) {
    const decision = decide(bucket, bucketLimit, windowMs, now);
    if (
      !decision.allowed &&
      (blocked === null || decision.retryAfterMs > blocked.retryAfterMs)
    ) {
      blocked = decision;
    }
    if (tightest === null || decision.remaining < tightest.remaining) {
      tightest = decision;
    }
  }
  return (
    blocked ??
    tightest ?? { allowed: true, remaining: limit, retryAfterMs: 0 }
  );
}

export function checkRateLimit(
  key: string,
  limit = LOGIN_RATE_LIMIT,
  windowMs = LOGIN_RATE_WINDOW_MS,
  now = Date.now()
): RateLimitDecision {
  return strictest(key, limit, windowMs, now);
}

/** Записує невдалу спробу; під час блокування лічильник не продовжується. */
export function registerFailure(
  key: string,
  limit = LOGIN_RATE_LIMIT,
  windowMs = LOGIN_RATE_WINDOW_MS,
  now = Date.now()
): RateLimitDecision {
  for (const [bucket, bucketLimit] of bucketsFor(key, limit)) {
    const fresh = windowOf(bucket, now, windowMs);
    if (fresh.length < bucketLimit) failures.set(bucket, [...fresh, now]);
  }
  evictOverflow(now, windowMs);
  return strictest(key, limit, windowMs, now);
}

/**
 * Скидає лише власний лічильник клієнта. Спільний не скидається, інакше
 * вхід одного користувача «прощав би» невдалі спроби іншому.
 */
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

/**
 * Ключ ліміту для запиту. `X-Forwarded-For` і `X-Real-IP` пише сам клієнт,
 * тому без явного `TRUST_PROXY_HEADERS=true` вони ігноруються: інакше
 * ротацією заголовка блокування логіна обходилося. За проксі, який
 * перезаписує ці заголовки, змінну вмикають у деплої.
 */
export function clientScope(headers: Headers): string {
  if (process.env.TRUST_PROXY_HEADERS !== "true") return SHARED_SCOPE;
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || SHARED_SCOPE;
}

export function formatRetryAfter(retryAfterMs: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterMs / 60000));
  return String(minutes);
}
