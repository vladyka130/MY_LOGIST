import { expect, test } from "@playwright/test";
import { prisma } from "../../src/lib/prisma";

const OWNER_PASSWORD = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";

test.describe("API (AC02, AC08, AC10): /api/trips — CRUD, валідація та «Зламай своє API»", () => {
  test.describe.configure({ mode: "serial" });

  const suffix = String(Date.now()).slice(-6);
  const vehicleId = `api-trip-veh-${suffix}`;
  const driverId = `api-trip-drv-${suffix}`;
  const counterpartyId = `api-trip-cnt-${suffix}`;

  test.beforeAll(async () => {
    await prisma.vehicle.create({
      data: {
        id: vehicleId,
        plateNumber: `AT ${suffix}`,
        brand: "MAN",
        model: "TGX",
        year: 2021,
        vin: `ATVIN000000${suffix}`,
        currentOdometerKm: 100000,
        fuelNormPer100Km: 32,
        status: "active",
      },
    });
    await prisma.driver.create({
      data: {
        id: driverId,
        fullName: `API Водій ${suffix}`,
        phone: "+380671112233",
        salaryScheme: "percent_freight",
        salaryRate: 10,
        perDiemRateUah: 500,
        status: "available",
      },
    });
    await prisma.counterparty.create({
      data: {
        id: counterpartyId,
        name: `API Замовник ${suffix}`,
        defaultPaymentForm: "F3",
        paymentTermsDays: 7,
      },
    });
  });

  test.afterAll(async () => {
    const trips = await prisma.trip.findMany({
      where: { vehicleId },
      select: { id: true },
    });
    const tripIds = trips.map((t) => t.id);
    await prisma.financialTransaction.deleteMany({
      where: { tripId: { in: tripIds } },
    });
    await prisma.driverPayout.deleteMany({
      where: { tripId: { in: tripIds } },
    });
    await prisma.trip.deleteMany({ where: { id: { in: tripIds } } });
    await prisma.vehicle.deleteMany({ where: { id: vehicleId } });
    await prisma.driver.deleteMany({ where: { id: driverId } });
    await prisma.counterparty.deleteMany({ where: { id: counterpartyId } });
    await prisma.$disconnect();
  });

  test.beforeEach(async ({ request }) => {
    const login = await request.post("/api/auth/login", {
      data: { password: OWNER_PASSWORD },
    });
    expect(login.status()).toBe(200);
  });

  function validTripPayload(overrides: Record<string, unknown> = {}) {
    return {
      vehicleId,
      driverId,
      counterpartyId,
      origin: "Київ",
      destination: "Одеса",
      startDate: "2026-12-10",
      endDate: "2026-12-12",
      tripDays: 2,
      distanceLoadedKm: 450,
      distanceEmptyKm: 50,
      cargoDescription: "Пшениця озима",
      cargoType: "bulk",
      weightLoadedTons: 20,
      weightUnloadedTons: 20,
      freightAmount: 40000,
      currency: "UAH",
      exchangeRate: 1,
      paymentForm: "F3",
      status: "completed",
      expenses: [],
      ...overrides,
    };
  }

  test("AC02: створення (201), читання (200), PATCH без підміни id (200) і повторне видалення (404)", async ({
    request,
  }) => {
    const createRes = await request.post("/api/trips", {
      data: validTripPayload(),
    });
    expect(createRes.status()).toBe(201);
    const created = (await createRes.json()) as {
      trip: { id: string; netProfitUah: number };
    };
    const tripId = created.trip.id;
    // 40000 - 0 (Ф3) - 4000 (10% ЗП) - 1000 (2*500 добові) = 35000
    expect(created.trip.netProfitUah).toBe(35000);

    const getRes = await request.get(`/api/trips/${tripId}`);
    expect(getRes.status()).toBe(200);

    const patchRes = await request.patch(`/api/trips/${tripId}`, {
      data: validTripPayload({
        id: "hacked-trip-id",
        destination: "Миколаїв",
      }),
    });
    expect(patchRes.status()).toBe(200);
    const patched = (await patchRes.json()) as {
      trip: { id: string; destination: string };
    };
    expect(patched.trip.id).toBe(tripId);
    expect(patched.trip.destination).toBe("Миколаїв");

    const del1 = await request.delete(`/api/trips/${tripId}`);
    expect(del1.status()).toBe(200);

    const del2 = await request.delete(`/api/trips/${tripId}`);
    expect(del2.status()).toBe(404);
  });

  test("AC10: неіснуючий id рейсу повертає 404", async ({ request }) => {
    const res = await request.get("/api/trips/non-existent-trip-id-999");
    expect(res.status()).toBe(404);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("Рейс не знайдено");
  });

  test("AC10: рядок замість числа у фрахті/пробігу та пробіли замість маршруту повертають 400 із fieldErrors", async ({
    request,
  }) => {
    const res = await request.post("/api/trips", {
      data: validTripPayload({
        origin: "   ",
        destination: "   ",
        distanceLoadedKm: "not-a-km",
        freightAmount: "not-money",
      }),
    });
    expect(res.status()).toBe(400);
    const body = (await res.json()) as {
      fieldErrors?: Record<string, string>;
    };
    expect(body.fieldErrors?.origin).toBeTruthy();
    expect(body.fieldErrors?.destination).toBeTruthy();
    expect(body.fieldErrors?.distanceLoadedKm).toBeTruthy();
    expect(body.fieldErrors?.freightAmount).toBeTruthy();
  });

  test("AC10: точка Б = точці А та дата повернення раніше за виїзд повертають 400 із fieldErrors", async ({
    request,
  }) => {
    const res = await request.post("/api/trips", {
      data: validTripPayload({
        origin: "Київ",
        destination: "київ",
        startDate: "2026-12-15",
        endDate: "2026-12-10",
      }),
    });
    expect(res.status()).toBe(400);
    const body = (await res.json()) as {
      fieldErrors?: Record<string, string>;
    };
    expect(body.fieldErrors?.destination).toContain("відрізнятися");
    expect(body.fieldErrors?.endDate).toContain("раніше");
  });

  test("Зламай своє API: порожнє тіло та невалідний JSON у POST /api/trips повертають 400 (не 500)", async ({
    request,
  }) => {
    const badJsonRes = await request.post("/api/trips", {
      headers: { "content-type": "application/json" },
      data: Buffer.from("not-json-at-all"),
    });
    expect(badJsonRes.status()).toBe(400);
    const badJsonBody = (await badJsonRes.json()) as { error: string };
    expect(badJsonBody.error).toBe("Тіло запиту не є коректним JSON");

    const emptyRes = await request.post("/api/trips", {
      headers: { "content-type": "application/json" },
      data: Buffer.from(""),
    });
    expect(emptyRes.status()).toBe(400);
    const emptyBody = (await emptyRes.json()) as { error: string };
    expect(emptyBody.error).toBe("Тіло запиту не є коректним JSON");
  });
});
