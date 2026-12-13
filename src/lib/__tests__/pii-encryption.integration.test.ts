import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { looksEncrypted } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";
import { INTEGRATION_DATABASE_URL } from "../../../vitest.integration.setup";

/**
 * AGENTS.md §2 обіцяє AES-256-GCM для чутливих полів бази. Перевіряємо це там,
 * де обіцянка або тримається, або ламається: сирий SQL показує, що реально
 * лежить у файлі, а клієнт застосунку — що бачить користувач. Окремо ловимо
 * `$transaction` і `createMany`, бо саме ними пишуть відновлення копії та сид.
 */
const PHONE = "+380671234567";
const ADDRESS = "м. Вінниця, вул. Келецька, 45";
const EDRPOU = "41289451";
const CP_PHONE = "+380503129940";

const db = new PrismaClient();

let seq = 0;
function nextId(prefix: string): string {
  seq += 1;
  return `pii-${prefix}-${seq}`;
}

async function wipe(): Promise<void> {
  await prisma.financialTransaction.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.maintenanceRecord.deleteMany();
  await prisma.driverPayout.deleteMany();
  await prisma.driver.deleteMany();
  await prisma.counterparty.deleteMany();
  await prisma.vehicle.deleteMany();
}

async function rawPhone(driverId: string): Promise<string> {
  const row = await db.driver.findUniqueOrThrow({
    where: { id: driverId },
    select: { phone: true },
  });
  return row.phone;
}

describe("Шифрування PII на межі бази (інтеграція, ізольована БД)", () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL !== INTEGRATION_DATABASE_URL) {
      throw new Error(
        `Відмовлено у запуску: DATABASE_URL="${process.env.DATABASE_URL}" не є ізольованою тестовою БД`
      );
    }
  });

  beforeEach(async () => {
    await wipe();
  });

  afterAll(async () => {
    await wipe();
    await db.$disconnect();
  });

  it("create через клієнт застосунку: у файлі бази шифротекст, у читанні — відкриті дані", async () => {
    const id = nextId("drv");
    await prisma.driver.create({
      data: {
        id,
        fullName: "Коваленко Олег",
        phone: PHONE,
        address: ADDRESS,
        salaryScheme: "percent_freight",
        salaryRate: 12,
        perDiemRateUah: 500,
      },
    });

    const stored = await db.driver.findUniqueOrThrow({ where: { id } });
    expect(stored.phone).not.toBe(PHONE);
    expect(stored.address).not.toBe(ADDRESS);
    expect(looksEncrypted(stored.phone)).toBe(true);
    expect(looksEncrypted(String(stored.address))).toBe(true);
    // ПІБ і код schemes не в переліку чутливих — їх лишаємо відкритими, інакше
    // пошук по імені та фільтрація за схемою оплати перестали б працювати.
    expect(stored.fullName).toBe("Коваленко Олег");

    const [rawRow] = await db.$queryRaw<{ phone: string }[]>`SELECT phone FROM Driver WHERE id = ${id}`;
    expect(looksEncrypted(rawRow?.phone ?? "")).toBe(true);

    const read = await prisma.driver.findUniqueOrThrow({ where: { id } });
    expect(read.phone).toBe(PHONE);
    expect(read.address).toBe(ADDRESS);
  });

  it("$transaction і createMany (шлях відновлення копії та сид) також шифрують", async () => {
    const inside = nextId("tx");
    await prisma.$transaction(async (tx) => {
      await tx.driver.create({
        data: {
          id: inside,
          fullName: "Водій Транзакційний",
          phone: PHONE,
          salaryScheme: "percent_freight",
          salaryRate: 12,
          perDiemRateUah: 500,
        },
      });
    });
    expect(looksEncrypted(await rawPhone(inside))).toBe(true);

    const many = [nextId("m1"), nextId("m2")];
    await prisma.driver.createMany({
      data: many.map((id) => ({
        id,
        fullName: `Водій Пакет ${id}`,
        phone: PHONE,
        salaryScheme: "percent_freight",
        salaryRate: 12,
        perDiemRateUah: 500,
      })),
    });

    for (const id of many) {
      expect(looksEncrypted(await rawPhone(id))).toBe(true);
    }
    const back = await prisma.driver.findMany({ where: { id: { in: many } } });
    expect(back.map((row) => row.phone)).toEqual([PHONE, PHONE]);
  });

  it("оновлення телефона перешифровує значення й не лишає старого відкрито", async () => {
    const id = nextId("upd");
    await prisma.driver.create({
      data: {
        id,
        fullName: "Водій Оновлений",
        phone: PHONE,
        salaryScheme: "percent_freight",
        salaryRate: 12,
        perDiemRateUah: 500,
      },
    });
    const before = await rawPhone(id);

    const updated = await prisma.driver.update({
      where: { id },
      data: { phone: "+380999998877" },
    });
    const after = await rawPhone(id);

    expect(updated.phone).toBe("+380999998877");
    expect(after).not.toBe(before);
    expect(looksEncrypted(after)).toBe(true);
    expect(after).not.toContain("+380");
  });

  it("старі рядки з відкритим номером лишаються читаними", async () => {
    const id = nextId("legacy");
    await db.driver.create({
      data: {
        id,
        fullName: "Водій зі старої бази",
        phone: PHONE,
        salaryScheme: "percent_freight",
        salaryRate: 12,
        perDiemRateUah: 500,
      },
    });

    expect(await rawPhone(id)).toBe(PHONE);
    const read = await prisma.driver.findUniqueOrThrow({ where: { id } });
    expect(read.phone).toBe(PHONE);
  });

  it("шифрування ідемпотентне: повторний запис не подвоює шар", async () => {
    const id = nextId("idem");
    const data = {
      fullName: "Водій Ідемпотентний",
      salaryScheme: "percent_freight",
      salaryRate: 12,
      perDiemRateUah: 500,
    } as const;
    await prisma.driver.create({ data: { id, phone: PHONE, ...data } });
    const first = await rawPhone(id);

    const again = await prisma.driver.update({
      where: { id },
      data: { phone: first },
    });

    expect(again.phone).toBe(PHONE);
    expect(await rawPhone(id)).toBe(first);
  });

  it("навісне читання рейса та контрагента: телефон, адреса й ЄДРПОУ шифруються, решта — ні", async () => {
    const vehicleId = nextId("veh");
    const driverId = nextId("drv");
    const counterpartyId = nextId("cnt");
    const tripId = nextId("trip");

    await prisma.vehicle.create({
      data: {
        id: vehicleId,
        plateNumber: "AA 1111 AA",
        brand: "DAF",
        model: "XF 105",
        year: 2019,
        vin: "VF111AAAAAAAAAAAA1",
        currentOdometerKm: 684040,
        fuelNormPer100Km: 32,
      },
    });
    await prisma.driver.create({
      data: {
        id: driverId,
        fullName: "Водій Навісний",
        phone: PHONE,
        address: ADDRESS,
        salaryScheme: "percent_freight",
        salaryRate: 12,
        perDiemRateUah: 500,
      },
    });
    await prisma.counterparty.create({
      data: {
        id: counterpartyId,
        name: "ТОВ «Резервний замовник»",
        edrpou: EDRPOU,
        phone: CP_PHONE,
        defaultPaymentForm: "F2",
        paymentTermsDays: 10,
      },
    });
    await prisma.trip.create({
      data: {
        id: tripId,
        tripNumber: "TR-PII-1",
        vehicleId,
        driverId,
        counterpartyId,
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

    const stored = await db.counterparty.findUniqueOrThrow({
      where: { id: counterpartyId },
    });
    expect(looksEncrypted(String(stored.edrpou))).toBe(true);
    expect(looksEncrypted(String(stored.phone))).toBe(true);
    expect(stored.name).toBe("ТОВ «Резервний замовник»");
    expect(looksEncrypted(await rawPhone(driverId))).toBe(true);

    const trip = await prisma.trip.findUniqueOrThrow({
      where: { id: tripId },
      include: { driver: true, counterparty: true },
    });
    expect(trip.driver.phone).toBe(PHONE);
    expect(trip.driver.address).toBe(ADDRESS);
    expect(trip.counterparty?.edrpou).toBe(EDRPOU);
    expect(trip.counterparty?.phone).toBe(CP_PHONE);
    // DateTime має лишатися exactly Date: обхід чутливих полів не повинен
    // перетворити дату на рядок або порожній об'єкт.
    expect(trip.createdAt).toBeInstanceOf(Date);
    expect(trip.driver.createdAt).toBeInstanceOf(Date);
    expect(trip.startDate).toBe("2026-11-20");
    expect(typeof trip.freightAmount).toBe("number");
  });
});
