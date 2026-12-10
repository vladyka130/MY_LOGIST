import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as getDashboard } from "@/app/api/dashboard/route";
import { GET as getFinance } from "@/app/api/finance/route";
import type { DashboardResponse } from "@/types/dashboard";
import type { FinanceListResponse } from "@/types/finance";
import {
  INTEGRATION_DATABASE_URL,
  INTEGRATION_SETTINGS_MARKER,
} from "../../../../../vitest.integration.setup";

const BASE_URL = "http://localhost/api/dashboard";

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
      authPasswordHash: "not-a-real-hash",
    },
  });
  await db.vehicle.createMany({
    data: [
      {
        id: "veh-a",
        plateNumber: "AA 1111 AA",
        brand: "DAF",
        model: "XF 105",
        year: 2019,
        vin: "VF111AAAAAAAAAAAA1",
        currentOdometerKm: 684040,
        fuelNormPer100Km: 32,
      },
      {
        id: "veh-b",
        plateNumber: "BB 2222 BB",
        brand: "MAN",
        model: "TGX",
        year: 2020,
        vin: "VF222BBBBBBBBBBBB2",
        currentOdometerKm: 100000,
        fuelNormPer100Km: 30,
      },
    ],
  });
  await db.driver.createMany({
    data: [
      {
        id: "drv-pct",
        fullName: "Водій Відсотковий",
        phone: "+380501111111",
        salaryScheme: "percent_freight",
        salaryRate: 12,
        perDiemRateUah: 500,
      },
      {
        id: "drv-km",
        fullName: "Водій Покилометровий",
        phone: "+380502222222",
        salaryScheme: "per_km",
        salaryRate: 8,
        perDiemRateUah: 300,
      },
    ],
  });
  await db.counterparty.createMany({
    data: [
      {
        id: "cnt-ten",
        name: "ТОВ «Десять днів відстрочки»",
        defaultPaymentForm: "F2",
        paymentTermsDays: 10,
      },
      {
        id: "cnt-zero",
        name: "ФОП «Без відстрочки»",
        defaultPaymentForm: "F3",
        paymentTermsDays: 0,
      },
    ],
  });
}

/**
 * Фікстури за листопад 2026:
 * - рейс TR-8101 (veh-a): фрахт 42 000 грн Ф2, очікує оплати, 435 км;
 * - рейс TR-8102 (veh-b): фрахт 30 000 грн Ф1, оплачено, 790 км;
 * - ремонт veh-a: 1 850 грн Ф3;
 * - виплата ЗП drv-pct: 4 500 грн Ф3.
 */
async function seedSystemFixtures() {
  await db.trip.createMany({
    data: [
      {
        id: "trip-pend",
        tripNumber: "TR-8101",
        vehicleId: "veh-a",
        driverId: "drv-pct",
        counterpartyId: "cnt-ten",
        origin: "Вінниця",
        destination: "Дніпро",
        startDate: "2026-11-20",
        tripDays: 2,
        distanceLoadedKm: 435,
        cargoDescription: "Зерно пшениці",
        weightLoadedTons: 22.5,
        freightAmount: 42000,
        paymentForm: "F2",
        taxRatePercent: 5,
        status: "completed",
        paymentStatus: "pending",
        paymentDueDate: "2026-11-30",
      },
      {
        id: "trip-paid",
        tripNumber: "TR-8102",
        vehicleId: "veh-b",
        driverId: "drv-km",
        counterpartyId: "cnt-zero",
        origin: "Львів",
        destination: "Одеса",
        startDate: "2026-11-15",
        tripDays: 3,
        distanceLoadedKm: 790,
        cargoDescription: "Будматеріали",
        weightLoadedTons: 24,
        freightAmount: 30000,
        paymentForm: "F1",
        taxRatePercent: 20,
        status: "completed",
        paymentStatus: "paid",
        paidAt: "2026-11-25",
      },
    ],
  });
  await db.financialTransaction.createMany({
    data: [
      {
        id: "fin-pend",
        date: "2026-11-20",
        type: "income",
        category: "freight",
        amountUah: 42000,
        paymentForm: "F2",
        status: "pending",
        description: "Фрахт, рейс TR-8101",
        tripId: "trip-pend",
        vehicleId: "veh-a",
        driverId: "drv-pct",
        counterpartyId: "cnt-ten",
      },
      {
        id: "fin-paid",
        date: "2026-11-25",
        type: "income",
        category: "freight",
        amountUah: 30000,
        paymentForm: "F1",
        status: "completed",
        description: "Фрахт, рейс TR-8102",
        tripId: "trip-paid",
        vehicleId: "veh-b",
        driverId: "drv-km",
        counterpartyId: "cnt-zero",
      },
      {
        id: "fin-repair",
        date: "2026-11-22",
        type: "expense",
        category: "repair",
        amountUah: 1850,
        paymentForm: "F3",
        status: "completed",
        description: "Ремонт, Заміна гальмівних колодок",
        vehicleId: "veh-a",
      },
      {
        id: "fin-salary",
        date: "2026-11-23",
        type: "expense",
        category: "salary",
        amountUah: 4500,
        paymentForm: "F3",
        status: "completed",
        description: "Зарплата, ЗП за листопад",
        driverId: "drv-pct",
      },
    ],
  });
}

async function fetchDashboard(query = ""): Promise<{
  status: number;
  body: (DashboardResponse & { error?: string }) | null;
}> {
  const res = await getDashboard(
    new Request(`${BASE_URL}?${query}`),
  );
  return { status: res.status, body: (await res.json()) as DashboardResponse };
}

describe("T12 (інтеграція, ізольована БД): /api/dashboard", () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL !== INTEGRATION_DATABASE_URL) {
      throw new Error(
        `Відмовлено у запуску: DATABASE_URL="${process.env.DATABASE_URL}" не є ізольованою тестовою БД`
      );
    }
  });

  beforeEach(async () => {
    await resetDatabase();
    await seedSystemFixtures();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("повертає зведені метрики за період: рейси, км, КПІ та розбивку Ф1/Ф2/Ф3", async () => {
    const { status, body } = await fetchDashboard("from=2026-11-01&to=2026-11-30");
    expect(status).toBe(200);
    if (!body) throw new Error("Очікувалося тіло відповіді");

    expect(body.period).toEqual({ from: "2026-11-01", to: "2026-11-30" });

    expect(body.trips.count).toBe(2);
    expect(body.trips.totalKm).toBe(435 + 790);

    expect(body.totals.incomeCompletedUah).toBe(30000);
    expect(body.totals.incomeCompletedCount).toBe(1);
    expect(body.totals.receivablesUah).toBe(42000);
    expect(body.totals.receivablesCount).toBe(1);
    expect(body.totals.expensesUah).toBe(6350);
    expect(body.totals.expensesCount).toBe(2);
    expect(body.totals.balanceUah).toBe(23650);

    expect(body.byPaymentForm.F1).toEqual({
      incomeCompletedUah: 30000,
      receivablesUah: 0,
      expensesUah: 0,
    });
    expect(body.byPaymentForm.F2).toEqual({
      incomeCompletedUah: 0,
      receivablesUah: 42000,
      expensesUah: 0,
    });
    expect(body.byPaymentForm.F3).toEqual({
      incomeCompletedUah: 0,
      receivablesUah: 0,
      expensesUah: 6350,
    });

    expect(body.expensesByCategory.repair).toBe(1850);
    expect(body.expensesByCategory.salary).toBe(4500);
    expect(body.expensesByCategory.fuel).toBe(0);
    expect(body.expensesByCategory.freight).toBe(0);

    expect(body.recentTrips).toHaveLength(2);
    expect(body.recentTrips[0].tripNumber).toBe("TR-8101");
    expect(body.recentTrips[1].tripNumber).toBe("TR-8102");
    expect(body.recentTrips[0].vehicle?.plateNumber).toBe("AA 1111 AA");
    expect(body.recentTrips[0].paymentStatus).toBe("pending");
    expect(body.recentTrips[1].paymentStatus).toBe("paid");

    expect(body.options.vehicles).toHaveLength(2);
    expect(body.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("цифри дашборда на 100% збігаються з /api/finance за той самий період", async () => {
    const dashboard = await fetchDashboard("from=2026-11-01&to=2026-11-30");
    const financeRes = await getFinance(
      new Request("http://localhost/api/finance?dateFrom=2026-11-01&dateTo=2026-11-30"),
    );
    expect(financeRes.status).toBe(200);
    const finance = (await financeRes.json()) as FinanceListResponse;

    expect(dashboard.body?.totals.incomeCompletedUah).toBe(
      finance.totals.incomeCompletedUah,
    );
    expect(dashboard.body?.totals.receivablesUah).toBe(
      finance.totals.receivablesUah,
    );
    expect(dashboard.body?.totals.expensesUah).toBe(finance.totals.expensesUah);
    expect(dashboard.body?.totals.balanceUah).toBe(finance.totals.balanceUah);
  });

  it("повертає порожні метрики для періоду без даних", async () => {
    const { status, body } = await fetchDashboard("from=2025-01-01&to=2025-01-31");
    expect(status).toBe(200);
    if (!body) throw new Error("Очікувалося тіло відповіді");

    expect(body.trips.count).toBe(0);
    expect(body.trips.totalKm).toBe(0);
    expect(body.totals.incomeCompletedUah).toBe(0);
    expect(body.totals.receivablesUah).toBe(0);
    expect(body.totals.expensesUah).toBe(0);
    expect(body.totals.balanceUah).toBe(0);
    expect(body.byPaymentForm.F1.incomeCompletedUah).toBe(0);
    expect(body.expensesByCategory.repair).toBe(0);
    expect(body.recentTrips).toHaveLength(0);
  });

  it("повертає 400 на некоректний формат дати періоду", async () => {
    const { status } = await fetchDashboard("from=2026-13-1");
    expect(status).toBe(400);
  });

  it("обмежує список останніх рейсів п'ятьма записами у порядку спадання дати", async () => {
    await db.trip.createMany({
      data: Array.from({ length: 6 }).map((_, index) => ({
        id: `extra-trip-${index}`,
        tripNumber: `TR-900${index}`,
        vehicleId: "veh-a",
        driverId: "drv-pct",
        counterpartyId: "cnt-ten",
        origin: "Київ",
        destination: "Харків",
        startDate: `2026-11-${String(10 + index).padStart(2, "0")}`,
        distanceLoadedKm: 300 + index,
        cargoDescription: "Вантаж",
        weightLoadedTons: 20,
        freightAmount: 10000 + index,
        paymentForm: "F3",
        taxRatePercent: 0,
        status: "completed",
        paymentStatus: "paid",
      })),
    });

    const { body } = await fetchDashboard("from=2026-11-01&to=2026-11-30");
    if (!body) throw new Error("Очікувалося тіло відповіді");

    expect(body.recentTrips).toHaveLength(5);
    expect(body.recentTrips[0].tripNumber).toBe("TR-8101");
    expect(body.recentTrips.map((trip) => trip.startDate)).toEqual([
      "2026-11-20",
      "2026-11-15",
      "2026-11-15",
      "2026-11-14",
      "2026-11-13",
    ]);
  });
});
