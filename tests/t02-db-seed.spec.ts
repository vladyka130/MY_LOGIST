import { expect, test } from "@playwright/test";
import { prisma } from "../src/lib/prisma";

test.describe("T02: Перевірка схеми БД, унікальності та Seed-даних", () => {
  test.afterAll(async () => {
    await prisma.$disconnect();
  });

  test("T02 (AC02, AC09): БД містить seed-дані в усіх 8 таблицях та зв’язки рейсу TR-2026-0142", async () => {
    const [
      settings,
      vehiclesCount,
      driversCount,
      counterpartiesCount,
      tripsCount,
      maintenanceCount,
      payoutsCount,
      transactionsCount,
    ] = await Promise.all([
      prisma.appSettings.findUnique({ where: { id: "singleton" } }),
      prisma.vehicle.count(),
      prisma.driver.count(),
      prisma.counterparty.count(),
      prisma.trip.count(),
      prisma.maintenanceRecord.count(),
      prisma.driverPayout.count(),
      prisma.financialTransaction.count(),
    ]);

    expect(settings).not.toBeNull();
    expect(settings?.taxRateF1Percent).toBe(20);
    expect(settings?.taxRateF2Percent).toBe(5);
    expect(settings?.taxRateF3Percent).toBe(0);

    expect(vehiclesCount).toBeGreaterThanOrEqual(4);
    expect(driversCount).toBeGreaterThanOrEqual(4);
    expect(counterpartiesCount).toBeGreaterThanOrEqual(4);
    expect(tripsCount).toBeGreaterThanOrEqual(5);
    expect(maintenanceCount).toBeGreaterThanOrEqual(2);
    expect(payoutsCount).toBeGreaterThanOrEqual(4);
    expect(transactionsCount).toBeGreaterThanOrEqual(9);

    const trip = await prisma.trip.findUnique({
      where: { tripNumber: "TR-2026-0142" },
      include: {
        vehicle: true,
        driver: true,
        counterparty: true,
        financialTransactions: true,
        maintenanceRecords: true,
        driverPayouts: true,
      },
    });

    expect(trip).not.toBeNull();
    expect(trip?.vehicle.plateNumber).toBe("AA 4821 KO");
    expect(trip?.driver.fullName).toContain("Коваленко");
    expect(trip?.counterparty.name).toContain("АгроЛогістик");
    expect(trip?.paymentStatus).toBe("pending");
    expect(trip?.netProfitUah).toBe(20240);
    expect(trip?.financialTransactions.length).toBeGreaterThanOrEqual(4);
    expect(trip?.maintenanceRecords.length).toBe(1);
    expect(trip?.driverPayouts.length).toBe(2);
  });

  test("T02 (AC11): Схема БД блокує дублювання держномера та VIN-коду ТЗ", async () => {
    await expect(
      prisma.vehicle.create({
        data: {
          plateNumber: "AA 4821 KO",
          brand: "DAF",
          model: "XF 105",
          year: 2017,
          vin: "UNIQUEVIN00000001",
          currentOdometerKm: 1000,
          fuelNormPer100Km: 32,
        },
      })
    ).rejects.toThrow();

    await expect(
      prisma.vehicle.create({
        data: {
          plateNumber: "AA 9999 XX",
          brand: "DAF",
          model: "XF 105",
          year: 2017,
          vin: "XLRTE47MS0E948215",
          currentOdometerKm: 1000,
          fuelNormPer100Km: 32,
        },
      })
    ).rejects.toThrow();
  });

  test("T02 (AC13): Сутності Vehicle, Driver та Counterparty мають активний прапорець isArchived = false за замовчуванням", async () => {
    const [vehicle, driver, counterparty] = await Promise.all([
      prisma.vehicle.findUnique({ where: { id: "veh-001" } }),
      prisma.driver.findUnique({ where: { id: "drv-001" } }),
      prisma.counterparty.findUnique({ where: { id: "cnt-001" } }),
    ]);

    expect(vehicle?.isArchived).toBe(false);
    expect(driver?.isArchived).toBe(false);
    expect(counterparty?.isArchived).toBe(false);
  });
});
