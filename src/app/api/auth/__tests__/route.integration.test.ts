import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as POST_LOGIN } from "@/app/api/auth/login/route";
import { hashPassword } from "@/lib/auth";
import { LOGIN_RATE_LIMIT } from "@/lib/rate-limit";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/session";
import {
  INTEGRATION_DATABASE_URL,
  INTEGRATION_SETTINGS_MARKER,
} from "../../../../../vitest.integration.setup";

// Тести розділяють блокування за адресою, тому вдають розгортування за
// проксі: без цієї змінної заголовку X-Forwarded-For навмисно не віриться.
process.env.TRUST_PROXY_HEADERS = "true";

const BASE_URL = "http://localhost/api/auth/login";
const OWNER_PASSWORD = "integration-owner-password";

const db = new PrismaClient();

async function resetDatabase() {
  await db.financialTransaction.deleteMany();
  await db.driverPayout.deleteMany();
  await db.maintenanceRecord.deleteMany();
  await db.trip.deleteMany();
  await db.vehicle.deleteMany();
  await db.driver.deleteMany();
  await db.counterparty.deleteMany();
  await db.appSettings.deleteMany();

  await db.appSettings.create({
    data: {
      id: "singleton",
      companyName: INTEGRATION_SETTINGS_MARKER,
      taxRateF1Percent: 20,
      taxRateF2Percent: 5,
      taxRateF3Percent: 0,
      defaultPerDiemUah: 500,
      authPasswordHash: hashPassword(OWNER_PASSWORD),
    },
  });
}

function postLogin(payload: unknown, ip?: string) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (ip) headers["x-forwarded-for"] = ip;
  return POST_LOGIN(
    new Request(BASE_URL, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    })
  );
}

describe("T13 (інтеграція, ізольована БД): /api/auth — авторизація власника", () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL !== INTEGRATION_DATABASE_URL) {
      throw new Error(
        `Відмовлено у запуску: DATABASE_URL="${process.env.DATABASE_URL}" не є ізольованою тестовою БД`
      );
    }
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("AC01: коректний пароль створює підписану HttpOnly-сесію власника", async () => {
    const response = await postLogin({ password: OWNER_PASSWORD });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });

    const setCookie = response.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie.toLowerCase()).toContain("httponly");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");

    const token = setCookie.split(";")[0].slice(`${SESSION_COOKIE_NAME}=`.length);
    const session = await verifySessionToken(token);
    expect(session).toMatchObject({ role: "owner" });
  });

  it("AC12: невірний пароль повертає 401 із підказкою та без сесії", async () => {
    const response = await postLogin({ password: "wrong-password" });

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({
      error: "Невірний пароль. Спробуйте ще раз",
    });
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("AC12: порожній пароль блокується валідацією (400)", async () => {
    const response = await postLogin({ password: "" });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Введіть пароль для входу",
    });
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("AC12: недійсний або відсутній токен сесії не проходить перевірку", async () => {
    expect(await verifySessionToken("garbage-token")).toBeNull();
    expect(await verifySessionToken(undefined)).toBeNull();
    expect(await verifySessionToken(null)).toBeNull();
    expect(await verifySessionToken("")).toBeNull();
  });

  it(
    "SEC: серія невдалих входів блокує цю IP і не чіпає сусідню",
    async () => {
      const ip = "203.0.113.50";
      let lastStatus = 0;
      for (let i = 0; i < LOGIN_RATE_LIMIT; i++) {
        lastStatus = (await postLogin({ password: "wrong-password" }, ip)).status;
      }
      expect(lastStatus).toBe(429);

      const locked = await postLogin({ password: OWNER_PASSWORD }, ip);
      expect(locked.status).toBe(429);
      expect(locked.headers.get("retry-after")).not.toBeNull();
      expect((await locked.json()).error).toContain(
        "Забагато невдалих спроб входу"
      );
      expect(locked.headers.get("set-cookie")).toBeNull();

      const neighbour = await postLogin(
        { password: OWNER_PASSWORD },
        "203.0.113.51"
      );
      expect(neighbour.status).toBe(200);
    },
    60_000
  );

  it(
    "SEC: успішний вхід обнуляє лічильник невдалих спроб",
    async () => {
      const ip = "203.0.113.60";
      for (let i = 0; i < LOGIN_RATE_LIMIT - 1; i++) {
        expect((await postLogin({ password: "wrong-password" }, ip)).status).toBe(
          401
        );
      }
      expect((await postLogin({ password: OWNER_PASSWORD }, ip)).status).toBe(
        200
      );

      let lastStatus = 0;
      for (let i = 0; i < LOGIN_RATE_LIMIT - 1; i++) {
        lastStatus = (await postLogin({ password: "wrong-password" }, ip)).status;
      }
      expect(lastStatus).toBe(401);
    },
    60_000
  );

  it("SEC: тіло входу понад міру відхиляється без 500", async () => {
    const request = new Request(BASE_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: "y".repeat(20 * 1024) }),
    });

    const response = await POST_LOGIN(request);
    expect(response.status).toBe(413);
    expect((await response.json()).error).toBe("Запит завеликий для входу");
  });
});
