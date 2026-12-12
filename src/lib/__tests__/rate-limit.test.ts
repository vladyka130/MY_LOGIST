import { describe, expect, it } from "vitest";
import {
  checkRateLimit,
  clientIp,
  formatRetryAfter,
  registerFailure,
  resetRateLimit,
} from "@/lib/rate-limit";

const LIMIT = 5;
const WINDOW = 60_000;

describe("SEC: rate limit для входу", () => {
  it("рахує лише невдалі спроби й блокує після ліміту", () => {
    const key = "login:test-block";
    resetRateLimit(key);
    const t0 = 1_000_000;

    for (let i = 0; i < LIMIT; i++) {
      const decision = registerFailure(key, LIMIT, WINDOW, t0 + i * 1000);
      expect(decision.allowed).toBe(i < LIMIT - 1);
    }

    const blocked = checkRateLimit(key, LIMIT, WINDOW, t0 + LIMIT * 1000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);

    resetRateLimit(key);
    expect(checkRateLimit(key, LIMIT, WINDOW, t0).allowed).toBe(true);
  });

  it("нові удари не подовжують блокування, а сплиле вікно звільняє ключ", () => {
    const key = "login:test-window";
    resetRateLimit(key);
    const t0 = 2_000_000;

    for (let i = 0; i < LIMIT; i++) {
      registerFailure(key, LIMIT, WINDOW, t0 + i * 1000);
    }

    const blocked = checkRateLimit(key, LIMIT, WINDOW, t0 + 30_000);
    expect(blocked).toMatchObject({ allowed: false, remaining: 0 });

    registerFailure(key, LIMIT, WINDOW, t0 + 30_000);
    expect(checkRateLimit(key, LIMIT, WINDOW, t0 + 30_010).allowed).toBe(false);

    // Якби спроба під час блокування записалася, це вікно ще було б закрито.
    expect(
      checkRateLimit(key, LIMIT, WINDOW, t0 + WINDOW + 1_000).allowed
    ).toBe(true);
  });

  it("успішний вхід скидає лічильник", () => {
    const key = "login:test-reset";
    registerFailure(key, LIMIT, WINDOW, 3_000_000);
    registerFailure(key, LIMIT, WINDOW, 3_000_001);
    resetRateLimit(key);
    expect(checkRateLimit(key, LIMIT, WINDOW, 3_000_002)).toMatchObject({
      allowed: true,
      remaining: LIMIT,
    });
  });

  it("IP береться з проксі-заголовків, а не з браузерних", () => {
    expect(
      clientIp(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))
    ).toBe("203.0.113.7");
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe(
      "198.51.100.4"
    );
    expect(clientIp(new Headers())).toBe("local");
    expect(formatRetryAfter(1)).toBe("1");
    expect(formatRetryAfter(95_000)).toBe("2");
  });
});
