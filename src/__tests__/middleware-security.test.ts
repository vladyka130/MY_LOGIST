import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { middleware } from "@/middleware";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/lib/session";

const APP = "http://localhost:3000";

type NextRequestInit = ConstructorParameters<typeof NextRequest>[1];

async function call(path: string, init?: NextRequestInit) {
  return middleware(new NextRequest(`${APP}${path}`, init));
}

describe("SEC: middleware — заголовки, same-origin та межі тіла", () => {
  it("кожна відповідь несе базові заголовки безпеки", async () => {
    const response = await call("/login");
    const csp = response.headers.get("content-security-policy") ?? "";

    expect(response.status).toBe(200);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("permissions-policy")).toContain("camera=()");
  });

  it("POST з чужого Origin отримує 403 замість виконання дії", async () => {
    const response = await call("/api/trips", {
      method: "POST",
      headers: { origin: "https://attacker.example" },
      body: "{}",
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error:
        "Запит з іншого сайту заблоковано. Оновіть сторінку та повторіть дію.",
    });
  });

  it("Sec-Fetch-Site: cross-site блокується так само", async () => {
    const response = await call("/api/settings", {
      method: "PATCH",
      headers: { "sec-fetch-site": "cross-site" },
      body: "{}",
    });
    expect(response.status).toBe(403);
  });

  it("заявлений content-length понад ліміт відхиляється ще до читання (413)", async () => {
    const request = new NextRequest(`${APP}/api/backup/restore`, {
      method: "POST",
      body: "{}",
    });
    // На живому сервері заголовок приходить із мережі; у Request його не
    // передати, тому емулюємо значення напряму в headers.
    request.headers.set("content-length", String(25 * 1024 * 1024));

    const response = await middleware(request);

    expect(response.status).toBe(413);
    expect((await response.json()).error).toContain("завеликий");
  });

  it("легітимний same-origin запит із сесією проходить і не кешується", async () => {
    const token = await signSessionToken();
    const response = await call("/api/dashboard", {
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=${token}`,
        origin: APP,
        "sec-fetch-site": "same-origin",
      },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("без сесії API відповідає 401 і теж із заголовками безпеки", async () => {
    const response = await call("/api/dashboard");

    expect(response.status).toBe(401);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("SEC: діагностика бази анонімно недоступна", async () => {
    const response = await call("/api/system/db");

    expect(response.status).toBe(401);
  });

  it("анонімний вхід проходити має, а крос-сайтовий — ні", async () => {
    const legit = await call("/api/auth/login", {
      method: "POST",
      headers: { origin: APP, "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ password: "будь-який" }),
    });
    expect(legit.status).not.toBe(401);
    expect(legit.status).not.toBe(403);

    const forged = await call("/api/auth/login", {
      method: "POST",
      headers: { origin: "https://attacker.example" },
      body: JSON.stringify({ password: "будь-який" }),
    });
    expect(forged.status).toBe(403);
  });
});
