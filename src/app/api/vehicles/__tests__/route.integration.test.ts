import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { GET as GET_LIST, POST } from "@/app/api/vehicles/route";
import { POST as POST_MAINTENANCE } from "@/app/api/vehicles/[id]/maintenance/route";
import { DELETE, PATCH as PATCH_VEHICLE } from "@/app/api/vehicles/[id]/route";
import {
  INTEGRATION_DATABASE_URL,
  INTEGRATION_SETTINGS_MARKER,
} from "../../../../../vitest.integration.setup";

const BASE_URL = "http://localhost/api/vehicles";

const db = new PrismaClient();

const validVehicle = {
  plateNumber: "DD 4444 DD",
  brand: "Scania",
  model: "R450",
  year: 2021,
  vin: "YS2R4X20009123456",
  currentOdometerKm: 50000,
  fuelNormPer100Km: 28,
};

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
  await db.driver.create({
    data: {
      id: "drv-a",
      fullName: "Водій Парковий",
      phone: "+380501111111",
      salaryScheme: "percent_freight",
      salaryRate: 12,
      perDiemRateUah: 500,
    },
  });
  await db.counterparty.create({
    data: {
      id: "cnt-a",
      name: "ТОВ «Парковий замовник»",
      defaultPaymentForm: "F2",
      paymentTermsDays: 10,
    },
  });
  await db.trip.createMany({
    data: [
      {
        id: "trp-1",
        tripNumber: "TR-2026-9101",
        vehicleId: "veh-a",
        driverId: "drv-a",
        counterpartyId: "cnt-a",
        origin: "Київ",
        destination: "Львів",
        startDate: "2026-11-01",
        distanceLoadedKm: 400,
        cargoDescription: "Цемент",
        weightLoadedTons: 22,
        freightAmount: 30000,
        paymentForm: "F1",
        taxRatePercent: 20,
        status: "completed",
      },
      {
        id: "trp-2",
        tripNumber: "TR-2026-9102",
        vehicleId: "veh-a",
        driverId: "drv-a",
        counterpartyId: "cnt-a",
        origin: "Львів",
        destination: "Київ",
        startDate: "2026-11-05",
        distanceLoadedKm: 410,
        cargoDescription: "Метал",
        weightLoadedTons: 21,
        freightAmount: 31000,
        paymentForm: "F2",
        taxRatePercent: 5,
        status: "completed",
      },
    ],
  });
  await db.financialTransaction.create({
    data: {
      id: "fin-a",
      date: "2026-11-02",
      type: "expense",
      category: "fuel",
      amountUah: 9000,
      paymentForm: "F1",
      status: "completed",
      description: "Заправка ПММ по рейсу TR-2026-9101",
      tripId: "trp-1",
      vehicleId: "veh-a",
      driverId: "drv-a",
    },
  });
}

function postVehicle(payload: unknown) {
  return POST(
    new Request(BASE_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

function deleteVehicle(id: string) {
  return DELETE(new Request(`${BASE_URL}/${id}`, { method: "DELETE" }), {
    params: Promise.resolve({ id }),
  });
}

function patchVehicle(id: string, payload: unknown) {
  return PATCH_VEHICLE(
    new Request(`${BASE_URL}/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }),
    { params: Promise.resolve({ id }) }
  );
}

function listVehicles(query = "") {
  return GET_LIST(new Request(`${BASE_URL}${query}`));
}

function postMaintenance(vehicleId: string, payload: unknown) {
  return POST_MAINTENANCE(
    new Request(`${BASE_URL}/${vehicleId}/maintenance`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }),
    { params: Promise.resolve({ id: vehicleId }) }
  );
}

describe("T13 (інтеграція, ізольована БД): /api/vehicles — валідація та Soft Delete", () => {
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

  it("AC11: дубль держномера блокується (409) із конкретною підказкою", async () => {
    const response = await postVehicle({
      ...validVehicle,
      plateNumber: "aa 1111 aa", // схема приводить до верхнього регістру
    });

    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.error).toBe(
      "Транспортний засіб із номером AA 1111 AA вже існує в базі"
    );
    expect(body.fieldErrors.plateNumber).toBe(
      "Транспортний засіб із номером AA 1111 AA вже існує в базі"
    );
    expect(await db.vehicle.count()).toBe(2);
  });

  it("AC11: VIN завдовжки 12 символів блокується (400) із підказкою про 17 символів", async () => {
    const response = await postVehicle({
      ...validVehicle,
      vin: "ABCDEF123456",
    });

    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.error).toBe("Перевірте коректність заповнення полів");
    expect(body.fieldErrors.vin).toBe(
      "VIN-код має складатися рівно з 17 символів"
    );
    expect(await db.vehicle.count()).toBe(2);
  });

  it("AC11: унікальні номер і VIN додають ТЗ у парк (201)", async () => {
    const response = await postVehicle(validVehicle);

    expect(response.status).toBe(201);
    const { vehicle } = await response.json();
    expect(vehicle).toMatchObject({
      plateNumber: "DD 4444 DD",
      vin: "YS2R4X20009123456",
      isArchived: false,
    });
    expect(await db.vehicle.count()).toBe(3);
  });

  it("AC13: ТЗ з історією архівується замість видалення, історія зберігається", async () => {
    const response = await deleteVehicle("veh-a");

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.archived).toBe(true);
    expect(body.tripsCount).toBe(2);
    expect(body.message).toBe(
      "Автомобіль має 2 рейсів в історії. Замість видалення його переведено в архів"
    );

    const archived = await db.vehicle.findUniqueOrThrow({
      where: { id: "veh-a" },
    });
    expect(archived.isArchived).toBe(true);
    expect(await db.trip.count({ where: { vehicleId: "veh-a" } })).toBe(2);
    expect(
      await db.financialTransaction.count({ where: { vehicleId: "veh-a" } })
    ).toBe(1);
  });

  it("AC13: архівний ТЗ зникає зі списку вибору, але доступний з includeArchived", async () => {
    await deleteVehicle("veh-a");

    const activeList = await listVehicles();
    const activeBody = await activeList.json();
    expect(activeList.status).toBe(200);
    expect(
      activeBody.vehicles.some((v: { id: string }) => v.id === "veh-a")
    ).toBe(false);

    const allList = await listVehicles("?includeArchived=true");
    const allBody = await allList.json();
    expect(allList.status).toBe(200);
    expect(
      allBody.vehicles.some((v: { id: string }) => v.id === "veh-a")
    ).toBe(true);
  });

  it("AC13: ТЗ без історії фізично видаляється, неіснуючий — 404", async () => {
    const deleted = await deleteVehicle("veh-b");
    expect(deleted.status).toBe(200);
    expect(await deleted.json()).toEqual({ archived: false, deleted: true });
    expect(await db.vehicle.count({ where: { id: "veh-b" } })).toBe(0);

    const missing = await deleteVehicle("veh-ghost");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({
      error: "Транспортний засіб не знайдено",
    });
  });

  it("AC08: ремонт ТЗ із прив'язкою до рейса перераховує підсумки рейса", async () => {
    await db.driverPayout.createMany({
      data: [
        {
          id: "dp-salary",
          driverId: "drv-a",
          tripId: "trp-1",
          date: "2026-11-03",
          payoutType: "salary",
          amountUah: 3000,
          paymentForm: "F3",
          isPaid: false,
        },
        {
          id: "dp-perdiem",
          driverId: "drv-a",
          tripId: "trp-1",
          date: "2026-11-03",
          payoutType: "per_diem",
          amountUah: 1000,
          paymentForm: "F3",
          isPaid: false,
        },
      ],
    });
    await db.trip.update({
      where: { id: "trp-1" },
      data: { totalExpensesUah: 13000, netProfitUah: 11000 },
    });

    const response = await postMaintenance("veh-a", {
      date: "2026-11-02",
      serviceType: "repair",
      description: "Заміна колеса в дорозі",
      odometerKm: 684500,
      partsCostUah: 1500,
      laborCostUah: 350,
      paymentForm: "F3",
      tripId: "trp-1",
    });
    expect(response.status).toBe(201);

    // реєстр: 9 000 ПММ (фікстура) + 1 850 ремонт = 10 850;
    // підсумки рейса = 10 850 + 3 000 ЗП + 1 000 добові = 14 850;
    // чистий прибуток = 30 000 − 6 000 ПДВ(Ф1) − 14 850 = 9 150
    const journal = await db.financialTransaction.aggregate({
      _sum: { amountUah: true },
      where: { tripId: "trp-1", type: "expense" },
    });
    expect(journal._sum.amountUah).toBe(10850);

    const { trip } = await response.json();
    expect(trip).toMatchObject({
      id: "trp-1",
      totalExpensesUah: 14850,
      netProfitUah: 9150,
    });
    const stored = await db.trip.findUniqueOrThrow({ where: { id: "trp-1" } });
    expect(stored).toMatchObject({
      totalExpensesUah: 14850,
      netProfitUah: 9150,
    });
  });

  it("AC03: ремонт не можна прив'язати до рейса іншого тягача (400) чи неіснуючого рейса (404)", async () => {
    const foreign = await postMaintenance("veh-b", {
      date: "2026-11-02",
      serviceType: "repair",
      description: "Чужий рейс",
      odometerKm: 100100,
      partsCostUah: 500,
      laborCostUah: 200,
      paymentForm: "F3",
      tripId: "trp-1",
    });
    expect(foreign.status).toBe(400);
    const foreignBody = await foreign.json();
    expect(foreignBody.error).toBe("Перевірте коректність даних ремонту");
    expect(foreignBody.fieldErrors.tripId).toBe("Цей рейс належить іншому тягачу");

    const ghost = await postMaintenance("veh-a", {
      date: "2026-11-02",
      serviceType: "repair",
      description: "Рейс-привид",
      odometerKm: 684500,
      partsCostUah: 500,
      laborCostUah: 200,
      paymentForm: "F3",
      tripId: "trp-ghost",
    });
    expect(ghost.status).toBe(404);
    const ghostBody = await ghost.json();
    expect(ghostBody.error).toBe("Рейс не знайдено");
    expect(ghostBody.fieldErrors.tripId).toBe("Рейс не знайдено");

    expect(await db.maintenanceRecord.count()).toBe(0);
  });

  it("AC11: зменшення одометра в картці ТЗ блокується, фіксація показника — ні", async () => {
    const decrease = await patchVehicle("veh-a", { currentOdometerKm: 684039 });
    expect(decrease.status).toBe(400);
    const body = await decrease.json();
    expect(body.fieldErrors.currentOdometerKm).toContain(
      "Одометр не може зменшуватися: поточний показник 684040 км"
    );
    expect(
      (await db.vehicle.findUniqueOrThrow({ where: { id: "veh-a" } }))
        .currentOdometerKm
    ).toBe(684040);

    const same = await patchVehicle("veh-a", { currentOdometerKm: 684040 });
    expect(same.status).toBe(200);

    const increase = await patchVehicle("veh-a", { currentOdometerKm: 684500 });
    expect(increase.status).toBe(200);
    expect(
      (await increase.json()).vehicle.currentOdometerKm
    ).toBe(684500);
  });
});
