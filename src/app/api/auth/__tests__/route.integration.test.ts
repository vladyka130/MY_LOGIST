import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as POST_LOGIN } from "@/app/api/auth/login/route";
import { hashPassword } from "@/lib/auth";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/session";
import {
  INTEGRATION_DATABASE_URL,
  INTEGRATION_SETTINGS_MARKER,
} from "../../../../../vitest.integration.setup";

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

function postLogin(payload: unknown) {
  return POST_LOGIN(
    new Request(BASE_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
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
});
