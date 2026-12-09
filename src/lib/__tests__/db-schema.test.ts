import { afterAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";

describe("T02: Схема БД (Prisma), типи та ідемпотентний Seed", () => {
  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("містить початкові дані в усіх 8 таблицях після seed", async () => {
    const [
      settings,
      vehicles,
      drivers,
      counterparties,
      trips,
      maintenance,
      payouts,
      transactions,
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
    expect(vehicles).toBeGreaterThanOrEqual(2);
    expect(drivers).toBeGreaterThanOrEqual(2);
    expect(counterparties).toBeGreaterThanOrEqual(2);
    expect(trips).toBeGreaterThanOrEqual(1);
    expect(maintenance).toBeGreaterThanOrEqual(1);
    expect(payouts).toBeGreaterThanOrEqual(2);
    expect(transactions).toBeGreaterThanOrEqual(4);
  });

  it("перевіряє зв’язки рейсу TR-2026-0142 та обмеження унікальності", async () => {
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
    expect(trip?.financialTransactions.length).toBeGreaterThanOrEqual(4);
    expect(trip?.maintenanceRecords.length).toBe(1);
    expect(trip?.driverPayouts.length).toBe(2);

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
  });
});
