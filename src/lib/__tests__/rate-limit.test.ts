import { describe, expect, it } from "vitest";
import {
  checkRateLimit,
  clientScope,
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

  it("SEC: без довіреного проксі клієнт не може розвести спроби по різних ключах заголовком", () => {
    const previous = process.env.TRUST_PROXY_HEADERS;
    delete process.env.TRUST_PROXY_HEADERS;
    try {
      expect(clientScope(new Headers({ "x-forwarded-for": "203.0.113.1" }))).toBe(
        clientScope(new Headers({ "x-forwarded-for": "203.0.113.2" }))
      );
      expect(clientScope(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe(
        clientScope(new Headers())
      );

      const sharedKey = `login:${clientScope(new Headers())}`;
      resetRateLimit(sharedKey);
      for (let i = 0; i < LIMIT; i++) {
        registerFailure(
          `login:${clientScope(
            new Headers({ "x-forwarded-for": `10.9.9.${i}` })
          )}`,
          LIMIT,
          WINDOW,
          2_000_000 + i
        );
      }
      expect(
        checkRateLimit(sharedKey, LIMIT, WINDOW, 2_000_000 + LIMIT).allowed
      ).toBe(false);
      resetRateLimit(sharedKey);
    } finally {
      if (previous === undefined) delete process.env.TRUST_PROXY_HEADERS;
      else process.env.TRUST_PROXY_HEADERS = previous;
    }
  });

  it("SEC: за довіреного проксі ротація адрес впирається у спільну стелю", () => {
    const previous = process.env.TRUST_PROXY_HEADERS;
    process.env.TRUST_PROXY_HEADERS = "true";
    try {
      expect(
        clientScope(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))
      ).toBe("203.0.113.7");
      expect(clientScope(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe(
        "198.51.100.4"
      );
      expect(clientScope(new Headers())).toBe("shared");
      expect(clientScope(new Headers({ "x-forwarded-for": "" }))).toBe("shared");

      // Кожна адреса отримує рівно свій ліміт — по одній зайвій спробі.
      for (let ip = 0; ip < LIMIT * 5; ip++) {
        registerFailure(`login:10.9.9.${ip}`, LIMIT, WINDOW, 4_000_000 + ip);
      }
      // Після 25 невдалих спроб сумарно блокується навіть нова адреса.
      expect(
        checkRateLimit("login:10.9.9.999", LIMIT, WINDOW, 4_000_200).allowed
      ).toBe(false);
      // Успішний вхід одного клієнта не скидає спільну стелю.
      resetRateLimit("login:10.9.9.0");
      expect(
        checkRateLimit("login:10.9.9.999", LIMIT, WINDOW, 4_000_300).allowed
      ).toBe(false);
    } finally {
      if (previous === undefined) delete process.env.TRUST_PROXY_HEADERS;
      else process.env.TRUST_PROXY_HEADERS = previous;
    }
  });

  it("формат retry-after округлюється до хвилин", () => {
    expect(formatRetryAfter(1)).toBe("1");
    expect(formatRetryAfter(95_000)).toBe("2");
  });
});
