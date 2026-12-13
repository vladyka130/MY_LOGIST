import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as GET_EXPORT } from "@/app/api/backup/export/route";
import { POST as POST_RESTORE } from "@/app/api/backup/restore/route";
import { hashPassword } from "@/lib/auth";
import { decryptAes256Gcm, looksEncrypted } from "@/lib/crypto";
import { BACKUP_MAX_JSON_BODY_BYTES } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { RESTORE_RATE_LIMIT, resetRateLimit } from "@/lib/rate-limit";
import {
  INTEGRATION_DATABASE_URL,
  INTEGRATION_SETTINGS_MARKER,
} from "../../../../../vitest.integration.setup";

// Кожне відновлення отримує свою адресу, щоб лічильники тестів не блокували
// одне одного: це можливо лише в режимі довіреного проксі.
process.env.TRUST_PROXY_HEADERS = "true";

const RESTORE_URL = "http://localhost/api/backup/restore";
const OWNER_PASSWORD = "restore-owner-password";
const ORIGINAL_HASH = hashPassword(OWNER_PASSWORD);
/** Стабільна адреса для тесту блокування: лічильник невдалих підтвердженнь — на IP. */
const LOCKOUT_IP = "10.77.9.9";
/** Телефон «для перевірки leak-у»: у файлі копії його бути не повинно. */
const DRIVER_PHONE = "+380631234567";

const db = new PrismaClient();

const ENTITY_KEYS = [
  "appSettings",
  "vehicles",
  "drivers",
  "counterparties",
  "trips",
  "maintenanceRecords",
  "driverPayouts",
  "financialTransactions",
] as const;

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
      authPasswordHash: ORIGINAL_HASH,
    },
  });
  await db.vehicle.create({
    data: {
      id: "veh-a",
      plateNumber: "AA 1111 AA",
      brand: "DAF",
      model: "XF 105",
      year: 2019,
      vin: "VF111AAAAAAAAAAAA1",
      currentOdometerKm: 684040,
      fuelNormPer100Km: 32,
    },
  });
  await db.driver.create({
    data: {
      id: "drv-a",
      fullName: "Водій Резервний",
      phone: "+380501111111",
      salaryScheme: "percent_freight",
      salaryRate: 12,
      perDiemRateUah: 500,
    },
  });
  await db.counterparty.create({
    data: {
      id: "cnt-a",
      name: "ТОВ «Резервний замовник»",
      defaultPaymentForm: "F2",
      paymentTermsDays: 10,
    },
  });
  await db.trip.create({
    data: {
      id: "trp-a",
      tripNumber: "TR-2026-9001",
      vehicleId: "veh-a",
      driverId: "drv-a",
      counterpartyId: "cnt-a",
      origin: "Вінниця",
      destination: "Одеса",
      startDate: "2026-11-20",
      tripDays: 2,
      distanceLoadedKm: 435,
      cargoDescription: "Пиломатеріали",
      weightLoadedTons: 22,
      freightAmount: 42000,
      paymentForm: "F2",
      taxRatePercent: 5,
      status: "completed",
    },
  });
  await db.maintenanceRecord.create({
    data: {
      id: "mnt-a",
      vehicleId: "veh-a",
      tripId: "trp-a",
      date: "2026-11-21",
      serviceType: "repair",
      description: "Заміна гальмівних колодок",
      odometerKm: 684500,
      partsCostUah: 1500,
      laborCostUah: 350,
      totalCostUah: 1850,
      paymentForm: "F3",
    },
  });
  await db.driverPayout.create({
    data: {
      id: "pay-a",
      driverId: "drv-a",
      tripId: "trp-a",
      date: "2026-11-22",
      payoutType: "per_diem",
      amountUah: 1000,
      paymentForm: "F3",
      isPaid: false,
      comment: "Відрядні: 2 дн x 500 грн",
    },
  });
  await db.financialTransaction.createMany({
    data: [
      {
        id: "fin-freight",
        date: "2026-11-20",
        type: "income",
        category: "freight",
        amountUah: 42000,
        paymentForm: "F2",
        status: "pending",
        description: "Фрахт по рейсу TR-2026-9001",
        tripId: "trp-a",
        vehicleId: "veh-a",
        driverId: "drv-a",
        counterpartyId: "cnt-a",
      },
      {
        id: "fin-repair",
        date: "2026-11-21",
        type: "expense",
        category: "repair",
        amountUah: 1850,
        paymentForm: "F3",
        status: "completed",
        description: "Ремонт: Заміна гальмівних колодок",
        tripId: "trp-a",
        vehicleId: "veh-a",
        maintenanceRecordId: "mnt-a",
      },
    ],
  });
}

async function exportBackup(): Promise<Record<string, unknown>> {
  const response = await GET_EXPORT();
  expect(response.status).toBe(200);
  return (await response.json()) as Record<string, unknown>;
}

let restoreIpSeed = 0;

/**
 * Лімічник підтвердження відновлення прив'язаний до IP, тому кожен виклик за
 * замовчуванням отримує свою адресу — інакше тести блокували б одне одного.
 */
async function postRestore(
  payload: unknown,
  ip = `10.77.0.${++restoreIpSeed}`
): Promise<Response> {
  return POST_RESTORE(
    new Request(RESTORE_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": ip,
      },
      body: JSON.stringify(payload),
    })
  );
}

/** Стан «база вже зіпсована», щоб перевірити, що невдале відновлення її не чіпає. */
async function spoilDatabase(): Promise<void> {
  await db.trip.deleteMany();
  await db.appSettings.update({
    where: { id: "singleton" },
    data: { companyName: "Назва після правок", taxRateF1Percent: 99 },
  });
}

async function expectDatabaseUntouched(): Promise<void> {
  expect(await db.trip.count()).toBe(0);
  expect(await db.vehicle.count()).toBe(1);
  expect(await db.financialTransaction.count()).toBe(2);
  const settings = await db.appSettings.findUniqueOrThrow({
    where: { id: "singleton" },
  });
  expect(settings.companyName).toBe("Назва після правок");
  expect(settings.taxRateF1Percent).toBe(99);
  expect(settings.authPasswordHash).toBe(ORIGINAL_HASH);
}

describe("T13 (інтеграція, ізольована БД): /api/backup — резервні копії", () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL !== INTEGRATION_DATABASE_URL) {
      throw new Error(
        `Відмовлено у запуску: DATABASE_URL="${process.env.DATABASE_URL}" не є ізольованою тестовою БД`
      );
    }
  });

  beforeEach(async () => {
    resetRateLimit(`restore:${LOCKOUT_IP}`);
    await resetDatabase();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("AC06: експорт віддає файл з усіма 8 сутностями, шифрує хеш пароля та оновлює lastBackupAt", async () => {
    const response = await GET_EXPORT();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    const disposition = response.headers.get("content-disposition") ?? "";
    expect(disposition).toMatch(
      /attachment; filename="my-logist-backup-\d{4}-\d{2}-\d{2}\.json"/
    );

    const payload = (await response.json()) as {
      version: string;
      exportedAt: string;
      entities: Record<string, unknown>;
    };
    expect(payload.version).toBe("1.0");
    expect(typeof payload.exportedAt).toBe("string");

    for (const key of ENTITY_KEYS) {
      expect(payload.entities, `сутність ${key}`).toHaveProperty(key);
    }

    const entities = payload.entities as {
      appSettings: {
        companyName: string;
        authPasswordHash: string;
        authHashEncrypted?: boolean;
      };
      vehicles: unknown[];
      trips: unknown[];
      financialTransactions: unknown[];
    };
    expect(entities.vehicles).toHaveLength(1);
    expect(entities.trips).toHaveLength(1);
    expect(entities.financialTransactions).toHaveLength(2);
    expect(entities.appSettings.companyName).toBe(INTEGRATION_SETTINGS_MARKER);

    expect(entities.appSettings.authHashEncrypted).toBe(true);
    expect(entities.appSettings.authPasswordHash).not.toBe(ORIGINAL_HASH);
    expect(decryptAes256Gcm(entities.appSettings.authPasswordHash)).toBe(
      ORIGINAL_HASH
    );

    const settings = await db.appSettings.findUniqueOrThrow({
      where: { id: "singleton" },
    });
    expect(settings.lastBackupAt).toBe(payload.exportedAt);
  });

  it("AC06: файл копії несе чутливі поля зашифрованими, а після відновлення вони знов читані", async () => {
    // Водія створюємо клієнтом застосунку — так, як це робить UI/ API.
    await prisma.driver.create({
      data: {
        id: "drv-secret",
        fullName: "Водій із копії",
        phone: DRIVER_PHONE,
        address: "м. Вінниця, вул. Келецька, 45",
        salaryScheme: "percent_freight",
        salaryRate: 12,
        perDiemRateUah: 500,
      },
    });

    const backup = await exportBackup();
    const drivers = (backup.entities as { drivers: Array<Record<string, string>> })
      .drivers;
    const exported = drivers.find((row) => row.id === "drv-secret");
    expect(exported?.phone).not.toBe(DRIVER_PHONE);
    expect(looksEncrypted(String(exported?.phone))).toBe(true);
    expect(JSON.stringify(backup)).not.toContain(DRIVER_PHONE);

    // «Флешка в іншому портативному профілі»: запис зникає, копія лишається.
    await db.driver.delete({ where: { id: "drv-secret" } });
    const response = await postRestore({
      ...backup,
      confirmPassword: OWNER_PASSWORD,
    });
    expect(response.status).toBe(200);

    const stored = await db.driver.findUniqueOrThrow({ where: { id: "drv-secret" } });
    expect(looksEncrypted(stored.phone)).toBe(true);
    const viaApp = await prisma.driver.findUniqueOrThrow({
      where: { id: "drv-secret" },
    });
    expect(viaApp.phone).toBe(DRIVER_PHONE);
    // Старий рядок із відкритим номером після відновлення теж стає шифротекстом.
    const legacy = await db.driver.findUniqueOrThrow({ where: { id: "drv-a" } });
    expect(looksEncrypted(legacy.phone)).toBe(true);
  });

  it("AC06: відновлення з резервної копії повертає видалені записи та налаштування", async () => {
    const backup = await exportBackup();

    await db.trip.deleteMany();
    await db.appSettings.update({
      where: { id: "singleton" },
      data: { companyName: "Змінена назва", taxRateF1Percent: 99 },
    });

    const response = await postRestore({
      ...backup,
      confirmPassword: OWNER_PASSWORD,
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      message: "Базу даних успішно відновлено з резервної копії",
    });

    expect(await db.trip.count()).toBe(1);
    expect(await db.vehicle.count()).toBe(1);
    expect(await db.financialTransaction.count()).toBe(2);

    const settings = await db.appSettings.findUniqueOrThrow({
      where: { id: "singleton" },
    });
    expect(settings.companyName).toBe(INTEGRATION_SETTINGS_MARKER);
    expect(settings.taxRateF1Percent).toBe(20);
    expect(settings.authPasswordHash).toBe(ORIGINAL_HASH);
  });

  it("AC06: копія невідомої версії відхиляється (400) з поясненням", async () => {
    const backup = await exportBackup();
    const response = await postRestore({
      ...backup,
      version: "2.0",
      confirmPassword: OWNER_PASSWORD,
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error:
        "Формат резервної копії не підтримується: знайдено версію 2.0, застосунок відновлює 1.0",
    });
    expect(await db.trip.count()).toBe(1);
    expect(await db.vehicle.count()).toBe(1);
  });

  it("AC06: копія з посиланням на відсутній запис відхиляється до очищення БД (400)", async () => {
    const backup = await exportBackup();
    const entities = backup.entities as { vehicles: unknown[] };
    entities.vehicles = [];

    const response = await postRestore({
      ...backup,
      confirmPassword: OWNER_PASSWORD,
    });

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toContain("посилається на відсутні записи");
    expect(body.error).toContain("Відновлення скасовано, база не змінена");
    expect(await db.trip.count()).toBe(1);
    expect(await db.vehicle.count()).toBe(1);
    expect(await db.financialTransaction.count()).toBe(2);
  });

  it("AC06: копія з некоректними полями сутностей відхиляється (400)", async () => {
    const backup = await exportBackup();
    const entities = backup.entities as {
      trips: Array<Record<string, unknown>>;
    };
    entities.trips = entities.trips.map((trip) => ({
      ...trip,
      startDate: "20.11.2026",
    }));

    const response = await postRestore({
      ...backup,
      confirmPassword: OWNER_PASSWORD,
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Файл резервної копії має некоректний формат",
    });
    expect(await db.trip.count()).toBe(1);
  });

  it("AC06 SEC: відновлення без пароля власника відхиляється (400) до змін у БД", async () => {
    const backup = await exportBackup();
    await spoilDatabase();

    const response = await postRestore(backup);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Підтвердіть відновлення поточним паролем власника",
      fieldErrors: { confirmPassword: "Введіть поточний пароль власника" },
    });
    await expectDatabaseUntouched();
  });

  it("AC06 SEC: невірний пароль скасовує відновлення (403), база лишається цілою", async () => {
    const backup = await exportBackup();
    await spoilDatabase();

    const response = await postRestore({
      ...backup,
      confirmPassword: "wrong-owner-password",
    });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: "Пароль не підходить — відновлення скасовано, база не змінена",
      fieldErrors: { confirmPassword: "Пароль не підходить" },
    });
    await expectDatabaseUntouched();
  });

  it("AC06 SEC: послідовні невдалі підтвердження блокуються (429) навіть із правильним паролем", async () => {
    const backup = await exportBackup();
    await spoilDatabase();

    // Остання невдала спроба вичерпує бюджет і вже відповідає блокуванням.
    for (let attempt = 1; attempt < RESTORE_RATE_LIMIT; attempt++) {
      const blocked = await postRestore(
        { ...backup, confirmPassword: "wrong-owner-password" },
        LOCKOUT_IP
      );
      expect(blocked.status).toBe(403);
    }

    const exhausted = await postRestore(
      { ...backup, confirmPassword: "wrong-owner-password" },
      LOCKOUT_IP
    );
    expect(exhausted.status).toBe(429);
    expect(Number(exhausted.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await exhausted.json()).error).toContain(
      "Забагато невдалих спроб підтвердження"
    );

    const limited = await postRestore(
      { ...backup, confirmPassword: OWNER_PASSWORD },
      LOCKOUT_IP
    );
    expect(limited.status).toBe(429);
    await expectDatabaseUntouched();

    resetRateLimit(`restore:${LOCKOUT_IP}`);
  });

  it("AC06: файл із некоректним форматом відхиляється (400)", async () => {
    const response = await postRestore({
      foo: "bar",
      confirmPassword: OWNER_PASSWORD,
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "Файл резервної копії має некоректний формат",
    });
  });

  it("AC06 SEC: надмірно великий файл відхиляється (413) і база лишається цілою", async () => {
    const huge = JSON.stringify({
      version: "1.0",
      exportedAt: "2026-12-13T00:00",
      entities: {
        appSettings: {
          id: "singleton",
          companyName: "Pad",
          taxRateF1Percent: 20,
          taxRateF2Percent: 5,
          taxRateF3Percent: 0,
          defaultPerDiemUah: 500,
          authPasswordHash: "plain-test-hash",
        },
        vehicles: [],
        drivers: [],
        counterparties: [],
        trips: [],
        maintenanceRecords: [],
        driverPayouts: [],
        financialTransactions: [
          { description: "z".repeat(BACKUP_MAX_JSON_BODY_BYTES) },
        ],
      },
    });

    const response = await POST_RESTORE(
      new Request(RESTORE_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: huge,
      })
    );

    expect(response.status).toBe(413);
    expect((await response.json()).error).toContain("завелика для відновлення");
    expect(await db.trip.count()).toBe(1);
    expect(await db.vehicle.count()).toBe(1);
    expect(await db.financialTransaction.count()).toBe(2);
  });
});
