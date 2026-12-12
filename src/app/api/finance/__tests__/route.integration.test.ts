import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE, PATCH } from "@/app/api/finance/[id]/route";
import { GET, POST } from "@/app/api/finance/route";
import {
  INTEGRATION_DATABASE_URL,
  INTEGRATION_SETTINGS_MARKER,
} from "../../../../../vitest.integration.setup";

const BASE_URL = "http://localhost/api/finance";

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
      {
        id: "veh-arch",
        plateNumber: "CC 3333 CC",
        brand: "Volvo",
        model: "FH",
        year: 2015,
        vin: "VF333CCCCCCCCCCCC3",
        currentOdometerKm: 900000,
        fuelNormPer100Km: 34,
        isArchived: true,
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
      {
        id: "drv-arch",
        fullName: "Водій Архівний",
        phone: "+380505555555",
        salaryScheme: "percent_freight",
        salaryRate: 10,
        perDiemRateUah: 500,
        isArchived: true,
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
      {
        id: "cnt-arch",
        name: "ТОВ «Архівний замовник»",
        defaultPaymentForm: "F1",
        paymentTermsDays: 7,
        isArchived: true,
      },
    ],
  });
}

/**
 * Базові системні фікстури журналу:
 * - рейс TR-8101 (veh-a): фрахт 42 000 грн Ф2, очікує оплати;
 * - рейс TR-8102 (veh-b): фрахт 30 000 грн Ф1, оплачено;
 * - ремонт veh-a: 1 850 грн Ф3;
 * - виплата ЗП drv-pct: 4 500 грн Ф3 (проведена).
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
    ],
  });
  await db.maintenanceRecord.create({
    data: {
      id: "mr-1",
      vehicleId: "veh-a",
      date: "2026-11-22",
      serviceType: "repair",
      description: "Заміна гальмівних колодок",
      odometerKm: 685000,
      partsCostUah: 1500,
      laborCostUah: 350,
      totalCostUah: 1850,
      paymentForm: "F3",
    },
  });
  await db.financialTransaction.create({
    data: {
      id: "fin-repair",
      date: "2026-11-22",
      type: "expense",
      category: "repair",
      amountUah: 1850,
      paymentForm: "F3",
      status: "completed",
      description: "Ремонт, Заміна гальмівних колодок",
      maintenanceRecordId: "mr-1",
      vehicleId: "veh-a",
    },
  });
  await db.driverPayout.create({
    data: {
      id: "dp-1",
      driverId: "drv-pct",
      date: "2026-11-23",
      payoutType: "salary",
      amountUah: 4500,
      paymentForm: "F3",
      isPaid: true,
      comment: "ЗП за листопад",
    },
  });
  await db.financialTransaction.create({
    data: {
      id: "fin-salary",
      date: "2026-11-23",
      type: "expense",
      category: "salary",
      amountUah: 4500,
      paymentForm: "F3",
      status: "completed",
      description: "Зарплата, ЗП за листопад",
      driverPayoutId: "dp-1",
      driverId: "drv-pct",
    },
  });
}

function getFinance(query = "") {
  return GET(new Request(`${BASE_URL}?${query}`));
}

function postFinance(payload: unknown) {
  return POST(
    new Request(BASE_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

function patchFinance(id: string, payload: unknown) {
  return PATCH(
    new Request(`${BASE_URL}/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }),
    { params: Promise.resolve({ id }) }
  );
}

function deleteFinance(id: string) {
  return DELETE(new Request(`${BASE_URL}/${id}`, { method: "DELETE" }), {
    params: Promise.resolve({ id }),
  });
}

describe("T11 (інтеграція, ізольована БД): /api/finance", () => {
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

  it("T11 (AC05): агрегати рахуються лише за відфільтрованими рядками (ТЗ + Ф3 + період)", async () => {
    await seedSystemFixtures();

    const all = await getFinance();
    expect(all.status).toBe(200);
    const allBody = await all.json();
    expect(allBody.totals).toMatchObject({
      incomeCompletedUah: 30000,
      receivablesUah: 42000,
      expensesUah: 6350,
      balanceUah: 23650,
      incomeCompletedCount: 1,
      receivablesCount: 1,
      expensesCount: 2,
    });
    expect(allBody.transactions).toHaveLength(4);
    expect(allBody.transactions[0]).toMatchObject({
      category: "freight",
      status: "completed",
      isManual: false,
    });
    expect(allBody.transactions[0].trip).toMatchObject({
      id: "trip-paid",
      tripNumber: "TR-8102",
      origin: "Львів",
      destination: "Одеса",
    });

    const filtered = await getFinance(
      "vehicleId=veh-a&paymentForm=F3&dateFrom=2026-11-01&dateTo=2026-11-30"
    );
    expect(filtered.status).toBe(200);
    const filteredBody = await filtered.json();
    expect(filteredBody.transactions).toHaveLength(1);
    expect(filteredBody.transactions[0]).toMatchObject({
      category: "repair",
      amountUah: 1850,
      paymentForm: "F3",
      vehicle: { id: "veh-a", plateNumber: "AA 1111 AA" },
      isManual: false,
    });
    expect(filteredBody.totals).toMatchObject({
      incomeCompletedUah: 0,
      receivablesUah: 0,
      expensesUah: 1850,
      balanceUah: -1850,
      incomeCompletedCount: 0,
      receivablesCount: 0,
      expensesCount: 1,
    });

    const incomePending = await getFinance("type=income&status=pending");
    expect(incomePending.status).toBe(200);
    const pendingBody = await incomePending.json();
    expect(pendingBody.transactions).toHaveLength(1);
    expect(pendingBody.totals).toMatchObject({
      incomeCompletedUah: 0,
      receivablesUah: 42000,
      expensesUah: 0,
      balanceUah: 0,
    });
  });

  it("T11: POST позарейсового доходу створює проведену операцію", async () => {
    await seedSystemFixtures();

    const response = await postFinance({
      type: "income",
      category: "other",
      date: "2026-11-28",
      amountUah: 5000,
      paymentForm: "F2",
      description: "Компенсація за простій",
      vehicleId: "veh-a",
    });
    expect(response.status).toBe(201);
    const { transaction } = await response.json();
    expect(transaction).toMatchObject({
      type: "income",
      category: "other",
      amountUah: 5000,
      paymentForm: "F2",
      status: "completed",
      description: "Компенсація за простій",
      tripId: null,
      maintenanceRecordId: null,
      driverPayoutId: null,
    });

    const after = await getFinance();
    const afterBody = await after.json();
    expect(afterBody.totals.incomeCompletedUah).toBe(35000);
    expect(afterBody.transactions).toHaveLength(5);
  });

  it("T11: POST витрати на ПММ рахує ціну за літр та зберігає АЗС", async () => {
    const response = await postFinance({
      type: "expense",
      category: "fuel",
      date: "2026-11-27",
      amountUah: 5000,
      paymentForm: "F3",
      description: null,
      fuelLiters: 90,
      fuelStationName: "OKKO",
    });
    expect(response.status).toBe(201);
    const { transaction } = await response.json();
    expect(transaction).toMatchObject({
      type: "expense",
      category: "fuel",
      amountUah: 5000,
      status: "completed",
      fuelLiters: 90,
      fuelPricePerLiter: 55.56,
      fuelStationName: "OKKO",
      description: "OKKO, 90 л",
    });
  });

  it("T11: POST витрати без опису (не ПММ) повертає 400 із підказкою", async () => {
    const response = await postFinance({
      type: "expense",
      category: "parking",
      date: "2026-11-27",
      amountUah: 250,
      paymentForm: "F3",
      description: null,
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.fieldErrors?.description).toBe("Опишіть витрату");
    expect(await db.financialTransaction.count()).toBe(0);
  });

  it("T11: POST доходу з системною категорією freight блокується (400)", async () => {
    const response = await postFinance({
      type: "income",
      category: "freight",
      date: "2026-11-27",
      amountUah: 1000,
      paymentForm: "F3",
      description: "Спроба фрахту",
    });
    expect(response.status).toBe(400);

    const zeroAmount = await postFinance({
      type: "expense",
      category: "parking",
      date: "2026-11-27",
      amountUah: 0,
      paymentForm: "F3",
      description: "Стоянка",
    });
    expect(zeroAmount.status).toBe(400);
    expect(await db.financialTransaction.count()).toBe(0);
  });

  it("T11: POST з неіснуючим ТЗ повертає 400 із fieldErrors.vehicleId", async () => {
    const response = await postFinance({
      type: "expense",
      category: "toll",
      date: "2026-11-27",
      amountUah: 400,
      paymentForm: "F3",
      description: "Плата за проїзд",
      vehicleId: "veh-missing",
    });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.fieldErrors?.vehicleId).toBeTruthy();
    expect(await db.financialTransaction.count()).toBe(0);
  });

  it("T11: PATCH оновлює позарейсову операцію; зміна категорії очищає ПММ-поля", async () => {
    const created = await postFinance({
      type: "expense",
      category: "fuel",
      date: "2026-11-27",
      amountUah: 5000,
      paymentForm: "F3",
      description: null,
      fuelLiters: 90,
      fuelStationName: "OKKO",
    });
    expect(created.status).toBe(201);
    const { transaction } = await created.json();

    const updated = await patchFinance(transaction.id, {
      category: "parking",
      description: "Нічна стоянка на терміналі",
      amountUah: 300,
    });
    expect(updated.status).toBe(200);
    const { transaction: next } = await updated.json();
    expect(next).toMatchObject({
      category: "parking",
      amountUah: 300,
      description: "Нічна стоянка на терміналі",
      fuelLiters: null,
      fuelPricePerLiter: null,
      fuelStationName: null,
    });

    const paymentOnly = await patchFinance(transaction.id, { paymentForm: "F1" });
    expect(paymentOnly.status).toBe(200);
    const { transaction: afterPayment } = await paymentOnly.json();
    expect(afterPayment).toMatchObject({
      paymentForm: "F1",
      category: "parking",
      amountUah: 300,
    });
  });

  it("T11: PATCH системної операції блокується (409)", async () => {
    await seedSystemFixtures();

    const response = await patchFinance("fin-repair", { amountUah: 9999 });
    expect(response.status).toBe(409);

    const unchanged = await db.financialTransaction.findUniqueOrThrow({
      where: { id: "fin-repair" },
    });
    expect(unchanged.amountUah).toBe(1850);
  });

  it("T11: PATCH неіснуючої операції повертає 404", async () => {
    const response = await patchFinance("fin-missing", { amountUah: 100 });
    expect(response.status).toBe(404);
  });

  it("T11: PATCH доходу зі спробою зміни категорії блокується (400)", async () => {
    const created = await postFinance({
      type: "income",
      category: "other",
      date: "2026-11-28",
      amountUah: 5000,
      paymentForm: "F3",
      description: "Повернення коштів",
    });
    expect(created.status).toBe(201);
    const { transaction } = await created.json();

    const response = await patchFinance(transaction.id, { category: "fuel" });
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.fieldErrors?.category).toBeTruthy();
  });

  it("T11: DELETE позарейсової операції видаляє її з журналу, повтор — 404", async () => {
    await seedSystemFixtures();
    const created = await postFinance({
      type: "expense",
      category: "other",
      date: "2026-11-29",
      amountUah: 700,
      paymentForm: "F3",
      description: "Мито та збори",
    });
    expect(created.status).toBe(201);
    const { transaction } = await created.json();

    const removed = await deleteFinance(transaction.id);
    expect(removed.status).toBe(200);
    expect(await removed.json()).toEqual({ ok: true });
    expect(
      await db.financialTransaction.findUnique({ where: { id: transaction.id } })
    ).toBeNull();

    const again = await deleteFinance(transaction.id);
    expect(again.status).toBe(404);
  });

  it("T11: DELETE системної операції блокується (409)", async () => {
    await seedSystemFixtures();

    const response = await deleteFinance("fin-repair");
    expect(response.status).toBe(409);
    expect(
      await db.financialTransaction.findUnique({ where: { id: "fin-repair" } })
    ).not.toBeNull();
  });

  it("T11: GET з некоректною датою періоду повертає 400", async () => {
    const response = await getFinance("dateFrom=не-дата");
    expect(response.status).toBe(400);
  });

  it("AC10: сума та літри з комою (український формат) зберігаються без спотворень", async () => {
    const response = await postFinance({
      type: "expense",
      category: "fuel",
      date: "2026-11-27",
      amountUah: "1234,56",
      paymentForm: "F3",
      description: null,
      fuelLiters: "120,5",
      fuelStationName: "WOG",
    });
    expect(response.status).toBe(201);
    const { transaction } = await response.json();
    expect(transaction).toMatchObject({
      amountUah: 1234.56,
      fuelLiters: 120.5,
      fuelPricePerLiter: 10.25,
    });

    const stored = await db.financialTransaction.findUniqueOrThrow({
      where: { id: transaction.id },
    });
    expect(stored.amountUah).toBe(1234.56);

    const edited = await patchFinance(transaction.id, { amountUah: "2000,00" });
    expect(edited.status).toBe(200);
    expect(
      (
        await db.financialTransaction.findUniqueOrThrow({
          where: { id: transaction.id },
        })
      ).amountUah
    ).toBe(2000);

    const after = await getFinance("dateFrom=2026-11-27&dateTo=2026-11-27");
    const afterBody = await after.json();
    expect(afterBody.totals.expensesUah).toBe(2000);
  });

  it("AC05: /api/finance віддає ставки податків з налаштувань для підписів форм", async () => {
    await db.appSettings.update({
      where: { id: "singleton" },
      data: { taxRateF1Percent: 7, taxRateF2Percent: 4.5 },
    });

    const response = await GET(new Request(BASE_URL));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.options.taxRates).toEqual({ F1: 7, F2: 4.5, F3: 0 });
  });
});
