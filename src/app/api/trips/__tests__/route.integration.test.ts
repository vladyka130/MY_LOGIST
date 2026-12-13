import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { DELETE, GET as GET_TRIP, PATCH } from "@/app/api/trips/[id]/route";
import { POST as POST_EXPENSE } from "@/app/api/trips/[id]/expenses/route";
import { POST as POST_MARK_PAID } from "@/app/api/trips/[id]/mark-paid/route";
import { GET, POST } from "@/app/api/trips/route";
import type { TripInput } from "@/lib/validators";
import {
  INTEGRATION_DATABASE_URL,
  INTEGRATION_SETTINGS_MARKER,
} from "../../../../../vitest.integration.setup";

const BASE_URL = "http://localhost/api/trips";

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
        id: "drv-fixed",
        fullName: "Водій Фіксований",
        phone: "+380503333333",
        salaryScheme: "fixed_trip",
        salaryRate: 4500,
        perDiemRateUah: 0,
      },
      {
        id: "drv-zero",
        fullName: "Водій Без Ставки",
        phone: "+380504444444",
        salaryScheme: "percent_freight",
        salaryRate: 0,
        perDiemRateUah: 500,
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
        id: "cnt-far",
        name: "ТОВ «Відстрочка на 100 років»",
        defaultPaymentForm: "F1",
        paymentTermsDays: 36500,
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

function ac02Input(): TripInput {
  return {
    vehicleId: "veh-a",
    driverId: "drv-pct",
    counterpartyId: "cnt-ten",
    origin: "Вінниця",
    destination: "Дніпро",
    startDate: "2026-11-26",
    endDate: "2026-11-28",
    tripDays: 3,
    distanceLoadedKm: 435,
    distanceEmptyKm: 45,
    odometerStartKm: null,
    odometerEndKm: null,
    cargoDescription: "Зерно пшениці, 22,5 т",
    cargoType: "standard",
    cargoQuantity: null,
    weightLoadedTons: 22.5,
    weightUnloadedTons: 22.5,
    shortageNote: null,
    freightAmount: 42000,
    currency: "UAH",
    exchangeRate: 1,
    paymentForm: "F2",
    status: "completed",
    expenses: [
      {
        category: "fuel",
        amountUah: 11270,
        paymentForm: "F1",
        fuelLiters: 200,
        fuelStationName: "WOG",
      },
    ],
  };
}

function postTrip(payload: unknown) {
  return POST(
    new Request(BASE_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    })
  );
}

function postTripWithKey(payload: unknown, clientRequestId: string) {
  return POST(
    new Request(BASE_URL, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": clientRequestId,
      },
      body: JSON.stringify(payload),
    })
  );
}

function patchTrip(id: string, payload: unknown) {
  return PATCH(
    new Request(`${BASE_URL}/${id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }),
    { params: Promise.resolve({ id }) }
  );
}

function getTrips(query = "") {
  return GET(new Request(`${BASE_URL}?${query}`));
}

async function createAc02Trip() {
  const response = await postTrip(ac02Input());
  expect(response.status).toBe(201);
  return (await response.json()).trip as { id: string };
}

async function vehicleOdometer(vehicleId: string) {
  const vehicle = await db.vehicle.findUniqueOrThrow({ where: { id: vehicleId } });
  return vehicle.currentOdometerKm;
}

async function countAllRecords() {
  const [trips, transactions, payouts] = await Promise.all([
    db.trip.count(),
    db.financialTransaction.count(),
    db.driverPayout.count(),
  ]);
  return { trips, transactions, payouts };
}

describe("T08 (інтеграція, ізольована БД): /api/trips", () => {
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

  describe("POST /api/trips — транзакційне створення рейса", () => {
    it("AC02: зберігає рейс із прибутком 22 090, пробігом 684 520 км, нарахуваннями та транзакціями", async () => {
      const trip = await createAc02Trip();

      expect(trip).toMatchObject({
        tripNumber: "TR-2026-0001",
        status: "completed",
        paymentStatus: "pending",
        paymentDueDate: "2026-12-08",
        taxRatePercent: 5,
        weightDiffTons: 0,
        totalExpensesUah: 17810,
        netProfitUah: 22090,
      });

      expect(await vehicleOdometer("veh-a")).toBe(684520);

      const payouts = await db.driverPayout.findMany({
        where: { tripId: trip.id },
        orderBy: { payoutType: "asc" },
      });
      expect(payouts).toHaveLength(2);
      expect(payouts[0]).toMatchObject({
        driverId: "drv-pct",
        payoutType: "per_diem",
        amountUah: 1500,
        paymentForm: "F3",
        isPaid: false,
        date: "2026-11-28",
        comment: "Відрядні: 3 дн x 500 грн",
      });
      expect(payouts[1]).toMatchObject({
        driverId: "drv-pct",
        payoutType: "salary",
        amountUah: 5040,
        paymentForm: "F3",
        isPaid: false,
        comment: "12% від фрахту 42 000 грн",
      });

      const transactions = await db.financialTransaction.findMany({
        where: { tripId: trip.id },
        orderBy: { type: "asc" },
      });
      // Невиплачені нарахування НЕ дублюються у Фінансах
      expect(transactions).toHaveLength(2);
      expect(transactions[0]).toMatchObject({
        type: "expense",
        category: "fuel",
        amountUah: 11270,
        paymentForm: "F1",
        status: "completed",
        date: "2026-11-26",
        fuelLiters: 200,
        fuelPricePerLiter: 56.35,
        fuelStationName: "WOG",
        description: "Заправка ПММ, WOG, 200 л, рейс TR-2026-0001",
      });
      expect(transactions[1]).toMatchObject({
        type: "income",
        category: "freight",
        amountUah: 42000,
        paymentForm: "F2",
        status: "pending",
        date: "2026-11-28",
        counterpartyId: "cnt-ten",
        description:
          "Фрахт по рейсу TR-2026-0001 (Вінниця → Дніпро), очікує оплати до 08.12.2026",
      });
    });

    it("AC10: невалідні дані повертають 400 і нічого не записують у базу", async () => {
      const before = await countAllRecords();
      expect(before).toEqual({ trips: 0, transactions: 0, payouts: 0 });

      const negativeKm = await postTrip({ ...ac02Input(), distanceLoadedKm: -540 });
      expect(negativeKm.status).toBe(400);
      const kmBody = await negativeKm.json();
      expect(kmBody.fieldErrors.distanceLoadedKm).toBe(
        "Кілометраж має бути більшим за 0"
      );

      const zeroFreight = await postTrip({ ...ac02Input(), freightAmount: 0 });
      expect(zeroFreight.status).toBe(400);
      expect((await zeroFreight.json()).fieldErrors.freightAmount).toBe(
        "Ціна доставки має бути більшою за 0"
      );

      const withoutForm: Record<string, unknown> = { ...ac02Input() };
      delete withoutForm.paymentForm;
      const noForm = await postTrip(withoutForm);
      expect(noForm.status).toBe(400);
      expect((await noForm.json()).fieldErrors.paymentForm).toBe(
        "Оберіть форму оплати: Ф1, Ф2 або Ф3"
      );

      const badExpense = await postTrip({
        ...ac02Input(),
        expenses: [{ category: "parking", amountUah: -1, paymentForm: "F3" }],
      });
      expect(badExpense.status).toBe(400);
      expect(
        (await badExpense.json()).fieldErrors["expenses.0.amountUah"]
      ).toBe("Сума витрати має бути більшою за 0");

      expect(await countAllRecords()).toEqual(before);
      expect(await vehicleOdometer("veh-a")).toBe(684040);
    });

    it("AC13: не дозволяє призначити неіснуючі або архівні ТЗ, водія чи замовника", async () => {
      const cases: Array<[string, Partial<TripInput>, string, string]> = [
        ["ТЗ", { vehicleId: "veh-missing" }, "vehicleId", "Транспортний засіб не знайдено"],
        ["водія", { driverId: "drv-missing" }, "driverId", "Водія не знайдено"],
        ["замовника", { counterpartyId: "cnt-missing" }, "counterpartyId", "Замовника не знайдено"],
        ["архівне ТЗ", { vehicleId: "veh-arch" }, "vehicleId", "Архівний тягач не можна призначати на рейс"],
        ["архівного водія", { driverId: "drv-arch" }, "driverId", "Архівного водія не можна призначати на рейс"],
        ["архівного замовника", { counterpartyId: "cnt-arch" }, "counterpartyId", "Архівного замовника не можна призначати на рейс"],
      ];

      for (const [label, patch, field, message] of cases) {
        const response = await postTrip({ ...ac02Input(), ...patch });
        expect(response.status, label).toBe(400);
        const body = await response.json();
        expect(body.error, label).toBe(message);
        expect(body.fieldErrors[field], label).toBe(message);
      }

      expect(await countAllRecords()).toEqual({
        trips: 0,
        transactions: 0,
        payouts: 0,
      });
    });

    it("AC15: збитковий рейс зберігається з від'ємним прибутком −7 500", async () => {
      const response = await postTrip({
        ...ac02Input(),
        driverId: "drv-fixed",
        counterpartyId: "cnt-zero",
        tripDays: 5,
        weightLoadedTons: 22.5,
        weightUnloadedTons: 21.7,
        shortageNote: "Нестача на вивантаженні",
        freightAmount: 20000,
        paymentForm: "F3",
        expenses: [
          { category: "fuel", amountUah: 20500, paymentForm: "F1", fuelLiters: 360 },
          { category: "toll", amountUah: 2500, paymentForm: "F3" },
        ],
      });

      expect(response.status).toBe(201);
      const { trip } = await response.json();
      expect(trip).toMatchObject({
        taxRatePercent: 0,
        totalExpensesUah: 27500,
        netProfitUah: -7500,
        weightDiffTons: -0.8,
        shortageNote: "Нестача на вивантаженні",
        paymentDueDate: "2026-11-28",
      });
    });

    it("нумерує рейси послідовно, рахує ЗП за км / фіксовану і не рухає пробіг для запланованого рейса", async () => {
      await createAc02Trip();

      const perKm = await postTrip({
        ...ac02Input(),
        driverId: "drv-km",
        tripDays: 2,
        distanceLoadedKm: 455,
        startDate: "2026-12-01",
        endDate: null,
      });
      expect(perKm.status).toBe(201);
      const perKmTrip = (await perKm.json()).trip;
      expect(perKmTrip.tripNumber).toBe("TR-2026-0002");
      expect(perKmTrip.totalExpensesUah).toBe(11270 + 4000 + 600);

      const payouts = await db.driverPayout.findMany({
        where: { tripId: perKmTrip.id },
        orderBy: { payoutType: "asc" },
      });
      expect(payouts.map((p) => [p.payoutType, p.amountUah, p.comment])).toEqual([
        ["per_diem", 600, "Відрядні: 2 дн x 300 грн"],
        ["salary", 4000, "500 км x 8 грн/км"],
      ]);

      const planned = await postTrip({
        ...ac02Input(),
        driverId: "drv-fixed",
        status: "planned",
      });
      expect(planned.status).toBe(201);
      const plannedPayouts = await db.driverPayout.findMany({
        where: { tripId: (await planned.json()).trip.id },
      });
      expect(plannedPayouts).toHaveLength(1);
      expect(plannedPayouts[0]).toMatchObject({
        payoutType: "salary",
        amountUah: 4500,
        comment: "Фіксована ставка за рейс",
      });

      const zeroSalary = await postTrip({ ...ac02Input(), driverId: "drv-zero" });
      expect(zeroSalary.status).toBe(201);
      const zeroPayouts = await db.driverPayout.findMany({
        where: { tripId: (await zeroSalary.json()).trip.id },
      });
      expect(zeroPayouts.map((p) => p.payoutType)).toEqual(["per_diem"]);

      // Запланований рейс не додає кілометри; два завершені — додають
      expect(await vehicleOdometer("veh-a")).toBe(684040 + 480 + 500 + 480);
    });

    it("рахує податок і фрахт у гривнях для валютного рейса", async () => {
      const response = await postTrip({
        ...ac02Input(),
        freightAmount: 1000,
        currency: "EUR",
        exchangeRate: 41.5,
        paymentForm: "F1",
      });

      const { trip } = await response.json();
      expect(trip).toMatchObject({
        currency: "EUR",
        exchangeRate: 41.5,
        taxRatePercent: 20,
        totalExpensesUah: 11270 + 4980 + 1500,
        netProfitUah: 15450,
      });
      const income = await db.financialTransaction.findFirstOrThrow({
        where: { tripId: trip.id, type: "income" },
      });
      expect(income.amountUah).toBe(41500);
    });

    it("AC14: повторний POST із тим самим Idempotency-Key не створює дублікат", async () => {
      const key = "draft-key-ac14-0001";
      const payload = ac02Input();

      const first = await postTripWithKey(payload, key);
      expect(first.status).toBe(201);
      const firstTrip = (await first.json()).trip;
      expect(firstTrip.clientRequestId).toBe(key);

      const retry = await postTripWithKey(payload, key);
      expect(retry.status).toBe(200);
      const retriedTrip = (await retry.json()).trip;
      expect(retriedTrip.id).toBe(firstTrip.id);
      expect(retriedTrip.clientRequestId).toBe(key);

      const otherKey = await postTripWithKey(payload, "draft-key-ac14-0002");
      expect(otherKey.status).toBe(201);
      expect((await otherKey.json()).trip.id).not.toBe(firstTrip.id);

      expect(await db.trip.count()).toBe(2);
      expect(await db.trip.count({ where: { clientRequestId: key } })).toBe(1);
    });
  });

  describe("GET /api/trips — реєстр із фільтрами та підсумками", () => {
    beforeEach(async () => {
      await postTrip({ ...ac02Input() }); // TR-0001: pending, F2, veh-a, drv-pct, 26.11
      await postTrip({
        ...ac02Input(),
        origin: "Київ",
        destination: "Львів",
        driverId: "drv-km",
        vehicleId: "veh-b",
        startDate: "2026-12-03",
        endDate: "2026-12-03",
        paymentForm: "F3",
        freightAmount: 30000,
      }); // TR-0002
      await postTrip({
        ...ac02Input(),
        origin: "Одеса",
        driverId: "drv-fixed",
        counterpartyId: "cnt-far",
        startDate: "2026-12-05",
        endDate: null,
        paymentForm: "F1",
        freightAmount: 10000,
        expenses: [
          { category: "other", amountUah: 30000, paymentForm: "F3" },
        ],
      }); // TR-0003: збитковий
      await db.trip.update({
        where: { tripNumber: "TR-2026-0002" },
        data: { paymentStatus: "paid", paidAt: "2026-12-03" },
      });
      await db.trip.update({
        where: { tripNumber: "TR-2026-0001" },
        data: { paymentDueDate: "2026-12-01" },
      });
    });

    it("повертає рейси від нових до старих із довідниками та податковими ставками", async () => {
      const response = await getTrips();
      expect(response.status).toBe(200);
      const body = await response.json();

      expect(body.trips.map((t: { tripNumber: string }) => t.tripNumber)).toEqual([
        "TR-2026-0003",
        "TR-2026-0002",
        "TR-2026-0001",
      ]);
      expect(body.trips[0]).toMatchObject({
        vehicle: { id: "veh-a", plateNumber: "AA 1111 AA" },
        driver: { id: "drv-fixed", fullName: "Водій Фіксований" },
        counterparty: { id: "cnt-far", name: "ТОВ «Відстрочка на 100 років»" },
        expenses: [{ category: "other", amountUah: 30000 }],
        salaryPaid: false,
      });
      expect(body.trips[2].expenses).toHaveLength(1);
      expect(body.options.taxRates).toEqual({ F1: 20, F2: 5, F3: 0 });
      expect(body.options.vehicles.map((v: { id: string; isArchived: boolean }) => [v.id, v.isArchived])).toContainEqual([
        "veh-arch",
        true,
      ]);
      expect(body.options.drivers).toHaveLength(5);
      expect(body.options.counterparties).toHaveLength(4);
      expect(body.today).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it("фільтрує за датою, ТЗ, водієм, замовником, формою оплати і статусом рейса", async () => {
      const numbers = async (query: string) =>
        (await (await getTrips(query)).json()).trips.map(
          (t: { tripNumber: string }) => t.tripNumber
        );

      expect(await numbers("dateFrom=2026-12-01&dateTo=2026-12-04")).toEqual([
        "TR-2026-0002",
      ]);
      expect(await numbers("dateFrom=2026-12-03")).toEqual([
        "TR-2026-0003",
        "TR-2026-0002",
      ]);
      expect(await numbers("dateTo=2026-11-30")).toEqual(["TR-2026-0001"]);
      expect(await numbers("vehicleId=veh-b")).toEqual(["TR-2026-0002"]);
      expect(await numbers("driverId=drv-fixed")).toEqual(["TR-2026-0003"]);
      expect(await numbers("counterpartyId=cnt-zero")).toEqual([]);
      expect(await numbers("paymentForm=F1")).toEqual(["TR-2026-0003"]);
      expect(await numbers("status=planned")).toEqual([]);
      expect(
        await numbers("vehicleId=veh-a&paymentForm=F2&status=completed")
      ).toEqual(["TR-2026-0001"]);
    });

    it("розрізняє оплачені, очікувані та прострочені платежі", async () => {
      const numbers = async (query: string) =>
        (await (await getTrips(query)).json()).trips.map(
          (t: { tripNumber: string }) => t.tripNumber
        );

      expect(await numbers("paymentStatus=paid")).toEqual(["TR-2026-0002"]);
      expect(await numbers("paymentStatus=overdue")).toEqual([
        "TR-2026-0001",
      ]);
      expect(await numbers("paymentStatus=pending")).toEqual([
        "TR-2026-0003",
      ]);
    });

    it("шукає за номером, маршрутом, вантажем, номером ТЗ та ім'ям водія", async () => {
      const search = async (term: string) =>
        (await (await getTrips(`search=${encodeURIComponent(term)}`)).json())
          .trips.length;

      expect(await search("TR-2026-0002")).toBe(1);
      expect(await search("Львів")).toBe(1);
      expect(await search("Зерно")).toBe(3);
      expect(await search("BB 2222")).toBe(1);
      expect(await search("Покилометровий")).toBe(1);
      expect(await search("Десять днів")).toBe(2);
      expect(await search("неіснуючий")).toBe(0);
    });

    it("рахує підсумки лише за відфільтрованими рейсами, включно зі збитковими", async () => {
      const all = (await (await getTrips()).json()).summary;
      // TR-0002: 30 000 − 0 (Ф3) − (11 270 + 3 840 + 900) = 13 990
      // TR-0003: 10 000 − 2 000 (Ф1) − (30 000 + 4 500 + 0) = −26 500
      expect(all).toEqual({
        tripCount: 3,
        totalKm: 1440,
        pendingUah: 10000 + 42000,
        pendingCount: 2,
        overdueCount: 1,
        paidUah: 30000,
        netProfitUah: 22090 + 13990 - 26500,
        lossCount: 1,
      });

      const onlyLoss = (await (await getTrips("paymentForm=F1")).json()).summary;
      expect(onlyLoss).toMatchObject({
        tripCount: 1,
        netProfitUah: -26500,
        lossCount: 1,
        pendingUah: 10000,
      });

      expect((await getTrips("paymentForm=F9")).status).toBe(400);
      expect((await getTrips("dateFrom=bad")).status).toBe(400);
    });
  });

  describe("PATCH /api/trips/[id] — редагування з синхронізацією фінансів", () => {
    it("оновлює прибуток, транзакцію фрахту і невиплачене нарахування", async () => {
      const trip = await createAc02Trip();

      const response = await patchTrip(trip.id, {
        ...ac02Input(),
        origin: "Хмельницький",
        freightAmount: 50000,
        tripDays: 2,
        expenses: [
          { category: "fuel", amountUah: 12000, paymentForm: "F1", fuelLiters: 200 },
          { category: "parking", amountUah: 300, paymentForm: "F3" },
        ],
      });

      expect(response.status).toBe(200);
      const { trip: updated } = await response.json();
      // 50 000 − 2 500 − (12 300 + 6 000 + 1 000) = 28 200
      expect(updated).toMatchObject({
        id: trip.id,
        tripNumber: "TR-2026-0001",
        origin: "Хмельницький",
        freightAmount: 50000,
        totalExpensesUah: 19300,
        netProfitUah: 28200,
      });

      const income = await db.financialTransaction.findFirstOrThrow({
        where: { tripId: trip.id, type: "income" },
      });
      expect(income).toMatchObject({ amountUah: 50000, paymentForm: "F2" });
      expect(await db.financialTransaction.count({ where: { tripId: trip.id } })).toBe(3);

      const payouts = await db.driverPayout.findMany({
        where: { tripId: trip.id },
        orderBy: { payoutType: "asc" },
      });
      expect(payouts.map((p) => [p.payoutType, p.amountUah])).toEqual([
        ["per_diem", 1000],
        ["salary", 6000],
      ]);
      expect(payouts[1].comment).toBe("12% від фрахту 50 000 грн");
    });

    it("AC02: підняття ставки у налаштуваннях не переписує старий рейс, а новий бере свіжу", async () => {
      const trip = await createAc02Trip();
      expect(
        (await db.trip.findUniqueOrThrow({ where: { id: trip.id } }))
          .taxRatePercent
      ).toBe(5);

      await db.appSettings.update({
        where: { id: "singleton" },
        data: { taxRateF2Percent: 6 },
      });

      const patched = await patchTrip(trip.id, { ...ac02Input(), origin: "Львів" });
      expect(patched.status).toBe(200);
      // ставка закладена в рейсі: 42 000 − 2 100 − 17 810 = 22 090, як і до правки налаштувань
      expect((await patched.json()).trip).toMatchObject({
        origin: "Львів",
        taxRatePercent: 5,
        netProfitUah: 22090,
      });

      const fresh = await postTrip(ac02Input());
      expect(fresh.status).toBe(201);
      // той самий Ф2, але нова ставка: 42 000 − 2 520 − 17 810 = 21 670
      const freshTrip = (await fresh.json()).trip as {
        id: string;
        taxRatePercent: number;
        netProfitUah: number;
      };
      expect(freshTrip).toMatchObject({
        taxRatePercent: 6,
        netProfitUah: 21670,
      });

      // зміна форми оплати — це новий податковий вибір, тому ставка свіжа (Ф1 20%)
      const switched = await patchTrip(freshTrip.id, {
        ...ac02Input(),
        paymentForm: "F1",
      });
      expect((await switched.json()).trip.taxRatePercent).toBe(20);
    });

    it("оновлює, додає та видаляє витрати форми без зайвих транзакцій", async () => {
      const fuelId = (
        await db.financialTransaction.findFirstOrThrow({
          where: { tripId: (await createAc02Trip()).id, category: "fuel" },
        })
      ).id;

      const trip = await db.trip.findFirstOrThrow();
      await db.financialTransaction.create({
        data: {
          date: "2026-11-27",
          type: "expense",
          category: "parking",
          amountUah: 200,
          paymentForm: "F3",
          status: "completed",
          description: "Стоянка, рейс TR-2026-0001",
          tripId: trip.id,
          vehicleId: "veh-a",
        },
      });
      const salaryPayout = await db.driverPayout.findFirstOrThrow({
        where: { tripId: trip.id, payoutType: "salary" },
      });
      await db.financialTransaction.create({
        data: {
          date: "2026-11-28",
          type: "expense",
          category: "salary",
          amountUah: 5040,
          paymentForm: "F3",
          status: "completed",
          description: "Виплата ЗП",
          tripId: trip.id,
          driverPayoutId: salaryPayout.id,
        },
      });

      const response = await patchTrip(trip.id, {
        ...ac02Input(),
        expenses: [
          {
            id: fuelId,
            category: "fuel",
            amountUah: 12000,
            paymentForm: "F1",
            fuelLiters: 200,
            fuelStationName: "WOG",
          },
          { category: "toll", amountUah: 300, paymentForm: "F3" },
        ],
      });

      expect(response.status).toBe(200);
      const tripExpenses = await db.financialTransaction.findMany({
        where: { tripId: trip.id },
        orderBy: { category: "asc" },
      });
      // платіж зарплати (driverPayoutId) не торкається і не дублюється
      expect(tripExpenses.map((t) => [t.category, t.amountUah, t.driverPayoutId === null])).toEqual([
        ["freight", 42000, true],
        ["fuel", 12000, true],
        ["salary", 5040, false],
        ["toll", 300, true],
      ]);
      expect(tripExpenses[1]).toMatchObject({ fuelPricePerLiter: 60 });
      expect((await response.json()).trip.totalExpensesUah).toBe(12000 + 300 + 5040 + 1500);
    });

    it("перераховує пробіг ТЗ при зміні кілометражу, статусу чи тягача", async () => {
      const trip = await createAc02Trip();
      expect(await vehicleOdometer("veh-a")).toBe(684520);

      const shorter = await patchTrip(trip.id, {
        ...ac02Input(),
        distanceLoadedKm: 355,
      });
      expect(shorter.status).toBe(200);
      expect(await vehicleOdometer("veh-a")).toBe(684440);

      const moved = await patchTrip(trip.id, {
        ...ac02Input(),
        distanceLoadedKm: 355,
        vehicleId: "veh-b",
      });
      expect(moved.status).toBe(200);
      expect(await vehicleOdometer("veh-a")).toBe(684040);
      expect(await vehicleOdometer("veh-b")).toBe(100400);

      const planned = await patchTrip(trip.id, {
        ...ac02Input(),
        vehicleId: "veh-b",
        status: "planned",
      });
      expect(planned.status).toBe(200);
      expect(await vehicleOdometer("veh-b")).toBe(100000);

      const completed = await patchTrip(trip.id, {
        ...ac02Input(),
        distanceLoadedKm: 355,
        vehicleId: "veh-b",
        status: "completed",
      });
      expect(completed.status).toBe(200);
      expect(await vehicleOdometer("veh-b")).toBe(100400);
    });

    it("переносить невиплачене нарахування на нового водія і дозволяє редагувати рейс з архівним тягачем", async () => {
      const trip = await createAc02Trip();
      await db.vehicle.update({ where: { id: "veh-a" }, data: { isArchived: true } });

      const response = await patchTrip(trip.id, {
        ...ac02Input(),
        driverId: "drv-km",
      });

      expect(response.status).toBe(200);
      const payouts = await db.driverPayout.findMany({ where: { tripId: trip.id } });
      expect(payouts).toHaveLength(2);
      expect(payouts.every((p) => p.driverId === "drv-km")).toBe(true);
      expect(payouts.find((p) => p.payoutType === "salary")?.amountUah).toBe(3840);
      // 42 000 − 2 100 − (11 270 + 3 840 + 900)
      expect((await response.json()).trip.netProfitUah).toBe(23890);
    });

    it("не дає змінити фрахт після виплати зарплати, але дозволяє правки, що не міняють її суму", async () => {
      const trip = await createAc02Trip();
      const salary = await db.driverPayout.findFirstOrThrow({
        where: { tripId: trip.id, payoutType: "salary" },
      });
      await db.driverPayout.update({ where: { id: salary.id }, data: { isPaid: true } });

      const blocked = await patchTrip(trip.id, { ...ac02Input(), freightAmount: 43000 });
      expect(blocked.status).toBe(400);
      const body = await blocked.json();
      expect(body.error).toContain("Зарплата за цей рейс вже виплачена");
      expect(body.fieldErrors.form).toBeTruthy();

      const unchanged = await db.trip.findUniqueOrThrow({ where: { id: trip.id } });
      expect(unchanged.freightAmount).toBe(42000);
      expect(unchanged.netProfitUah).toBe(22090);

      const blockedDriver = await patchTrip(trip.id, { ...ac02Input(), driverId: "drv-km" });
      expect(blockedDriver.status).toBe(400);

      // кілометраж не впливає на % від фрахту — правка дозволена
      const allowed = await patchTrip(trip.id, { ...ac02Input(), distanceLoadedKm: 500 });
      expect(allowed.status).toBe(200);
      expect((await db.trip.findUniqueOrThrow({ where: { id: trip.id } })).netProfitUah).toBe(22090);
    });

    it("не дає змінити кількість днів або водія після виплати добових", async () => {
      const trip = await createAc02Trip();
      const perDiem = await db.driverPayout.findFirstOrThrow({
        where: { tripId: trip.id, payoutType: "per_diem" },
      });
      await db.driverPayout.update({ where: { id: perDiem.id }, data: { isPaid: true } });

      const blocked = await patchTrip(trip.id, { ...ac02Input(), tripDays: 4 });
      expect(blocked.status).toBe(400);
      expect((await blocked.json()).fieldErrors.tripDays).toBeTruthy();

      const blockedDriver = await patchTrip(trip.id, { ...ac02Input(), driverId: "drv-km" });
      expect(blockedDriver.status).toBe(400);
      const blockedDriverBody = await blockedDriver.json();
      expect(blockedDriverBody.error).toContain("Добові за цей рейс вже виплачені");
      const storedTrip = await db.trip.findUniqueOrThrow({ where: { id: trip.id } });
      const payouts = await db.driverPayout.findMany({ where: { tripId: trip.id } });
      expect(payouts.every((p) => p.driverId === storedTrip.driverId)).toBe(true);

      const sameAmount = await patchTrip(trip.id, { ...ac02Input(), origin: "Жмеринка" });
      expect(sameAmount.status).toBe(200);
    });

    it("відкочує всю транзакцію, якщо одна з витрат належить іншому рейсу", async () => {
      const tripA = await createAc02Trip();
      const tripB = (await (await postTrip(ac02Input())).json()).trip;
      const foreignExpense = await db.financialTransaction.findFirstOrThrow({
        where: { tripId: tripB.id, category: "fuel" },
      });

      const before = await countAllRecords();
      const response = await patchTrip(tripA.id, {
        ...ac02Input(),
        freightAmount: 50000,
        expenses: [
          { category: "parking", amountUah: 300, paymentForm: "F3" },
          {
            id: foreignExpense.id,
            category: "fuel",
            amountUah: 1,
            paymentForm: "F1",
          },
        ],
      });

      expect(response.status).toBe(400);
      expect((await response.json()).error).toBe(
        "Одна з витрат не належить до цього рейса"
      );
      expect(await countAllRecords()).toEqual(before);
      expect(
        (await db.trip.findUniqueOrThrow({ where: { id: tripA.id } })).freightAmount
      ).toBe(42000);
      expect(
        (await db.financialTransaction.findUniqueOrThrow({
          where: { id: foreignExpense.id },
        })).amountUah
      ).toBe(11270);
    });

    it("повертає 404 для неіснуючого рейса і 400 для невалідних даних", async () => {
      const missing = await patchTrip("trip-missing", ac02Input());
      expect(missing.status).toBe(404);
      expect((await missing.json()).error).toBe("Рейс не знайдено");

      const trip = await createAc02Trip();
      const invalid = await patchTrip(trip.id, { ...ac02Input(), distanceLoadedKm: -540 });
      expect(invalid.status).toBe(400);
      expect((await invalid.json()).fieldErrors.distanceLoadedKm).toBe(
        "Кілометраж має бути більшим за 0"
      );
    });
  });
});

describe("T10 (інтеграція, ізольована БД): картка аудиту рейса /api/trips/[id]", () => {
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

  function getTripDetail(id: string) {
    return GET_TRIP(new Request(`${BASE_URL}/${id}`), {
      params: Promise.resolve({ id }),
    });
  }

  function deleteTripRequest(id: string) {
    return DELETE(new Request(`${BASE_URL}/${id}`), {
      params: Promise.resolve({ id }),
    });
  }

  function postTripExpense(id: string, payload: unknown) {
    return POST_EXPENSE(
      new Request(`${BASE_URL}/${id}/expenses`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      }),
      { params: Promise.resolve({ id }) }
    );
  }

  function markTripPaidRequest(id: string, payload: unknown) {
    return POST_MARK_PAID(
      new Request(`${BASE_URL}/${id}/mark-paid`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      }),
      { params: Promise.resolve({ id }) }
    );
  }

  it("AC08: ремонт у дорозі створює MaintenanceRecord і перераховує маржу рейса", async () => {
    const trip = await createAc02Trip();
    const before = (await (await getTripDetail(trip.id)).json()).trip;
    expect(before.finance).toMatchObject({
      freightAmountUah: 42000,
      taxAmountUah: 2100,
      roadExpensesUah: 11270,
      driverSalaryUah: 5040,
      perDiemUah: 1500,
      totalExpensesUah: 17810,
      netProfitUah: 22090,
    });
    expect(before.vehicle).toMatchObject({ id: "veh-a", plateNumber: "AA 1111 AA" });
    expect(before.driver).toMatchObject({ id: "drv-pct", fullName: "Водій Відсотковий" });
    expect(before.counterparty).toMatchObject({ id: "cnt-ten" });
    expect(before.payouts).toHaveLength(2);

    const response = await postTripExpense(trip.id, {
      date: "2026-11-27",
      category: "repair",
      description: "Заміна гальмівних колодок",
      serviceStationName: "СТО «Дорожник»",
      partsCostUah: 650,
      laborCostUah: 1200,
      paymentForm: "F3",
    });

    expect(response.status).toBe(201);
    const { trip: updated } = await response.json();
    expect(updated.totalExpensesUah).toBe(17810 + 1850);
    expect(updated.netProfitUah).toBe(22090 - 1850);

    const record = await db.maintenanceRecord.findFirstOrThrow({
      where: { tripId: trip.id },
    });
    expect(record).toMatchObject({
      vehicleId: "veh-a",
      serviceType: "repair",
      description: "Заміна гальмівних колодок",
      serviceStationName: "СТО «Дорожник»",
      partsCostUah: 650,
      laborCostUah: 1200,
      totalCostUah: 1850,
      paymentForm: "F3",
    });
    const transaction = await db.financialTransaction.findFirstOrThrow({
      where: { maintenanceRecordId: record.id },
    });
    expect(transaction).toMatchObject({
      tripId: trip.id,
      type: "expense",
      category: "repair",
      amountUah: 1850,
      status: "completed",
      paymentForm: "F3",
    });

    const detail = (await (await getTripDetail(trip.id)).json()).trip;
    expect(
      detail.expenses.some((e: { category: string; amountUah: number }) =>
        e.category === "repair" && e.amountUah === 1850
      )
    ).toBe(true);
    expect(detail.finance.roadExpensesUah).toBe(11270 + 1850);
    expect(detail.maintenanceRecords).toHaveLength(1);
  });

  it("AC08: додає пальне з літрами й АЗС та стоянку з перерахунком фінансів", async () => {
    const trip = await createAc02Trip();

    const fuel = await postTripExpense(trip.id, {
      date: "2026-11-27",
      category: "fuel",
      amountUah: 3000,
      fuelLiters: 55,
      fuelStationName: "OKKO",
      paymentForm: "F1",
    });
    expect(fuel.status).toBe(201);

    const parking = await postTripExpense(trip.id, {
      date: "2026-11-28",
      category: "parking",
      amountUah: 250,
      paymentForm: "F3",
      description: "Нічна стоянка біля митниці",
    });
    expect(parking.status).toBe(201);

    const { trip: updated } = await parking.json();
    expect(updated.totalExpensesUah).toBe(17810 + 3000 + 250);
    expect(updated.netProfitUah).toBe(22090 - 3250);

    const fuelTransaction = await db.financialTransaction.findFirstOrThrow({
      where: { tripId: trip.id, category: "fuel", amountUah: 3000 },
    });
    expect(fuelTransaction).toMatchObject({
      fuelLiters: 55,
      fuelPricePerLiter: 54.55,
      fuelStationName: "OKKO",
    });
    const parkingTransaction = await db.financialTransaction.findFirstOrThrow({
      where: { tripId: trip.id, category: "parking" },
    });
    expect(parkingTransaction.description).toBe(
      `Стоянка, Нічна стоянка біля митниці, рейс ${updated.tripNumber}`
    );
  });

  it("повертає 400 і нічого не записує для невалідних витрат", async () => {
    const trip = await createAc02Trip();

    const zeroRepair = await postTripExpense(trip.id, {
      date: "2026-11-27",
      category: "repair",
      description: "Дрібний ремонт",
      partsCostUah: 0,
      laborCostUah: 0,
      paymentForm: "F3",
    });
    expect(zeroRepair.status).toBe(400);
    expect((await zeroRepair.json()).fieldErrors.partsCostUah).toBe(
      "Вкажіть вартість запчастин або робіт"
    );

    const badDate = await postTripExpense(trip.id, {
      date: "27-11-2026",
      category: "parking",
      amountUah: 100,
      paymentForm: "F3",
    });
    expect(badDate.status).toBe(400);
    expect((await badDate.json()).fieldErrors.date).toBeTruthy();

    const negativeAmount = await postTripExpense(trip.id, {
      date: "2026-11-27",
      category: "toll",
      amountUah: -5,
      paymentForm: "F3",
    });
    expect(negativeAmount.status).toBe(400);

    // лише транзакція фрахту + пальне з AC02 — витрат не додано
    expect(
      await db.financialTransaction.count({
        where: { tripId: trip.id, category: { not: "freight" } },
      })
    ).toBe(1);
    expect(await db.maintenanceRecord.count()).toBe(0);
  });

  it("AC09: mark-paid переводить фрахт у completed і оновлює статус оплати", async () => {
    const trip = await createAc02Trip();

    const response = await markTripPaidRequest(trip.id, { paidAt: "2026-12-05" });
    expect(response.status).toBe(200);
    const { trip: updated } = await response.json();
    expect(updated).toMatchObject({
      paymentStatus: "paid",
      paidAt: "2026-12-05",
    });

    const income = await db.financialTransaction.findFirstOrThrow({
      where: { tripId: trip.id, type: "income" },
    });
    expect(income).toMatchObject({
      category: "freight",
      status: "completed",
      amountUah: 42000,
    });
    expect(income.description).toBe(
      "Фрахт по рейсу TR-2026-0001 (Вінниця → Дніпро), оплачено"
    );

    // ідемпотентність: повторний виклик не змінює дату оплати
    const retry = await markTripPaidRequest(trip.id, { paidAt: "2026-12-06" });
    expect(retry.status).toBe(200);
    expect((await retry.json()).trip.paidAt).toBe("2026-12-05");
  });

  it("повертає 404 для неіснуючого рейса і 400 для невалідної дати оплати", async () => {
    expect((await getTripDetail("trip-missing")).status).toBe(404);
    expect((await (await getTripDetail("trip-missing")).json()).error).toBe(
      "Рейс не знайдено"
    );

    const trip = await createAc02Trip();
    const bad = await markTripPaidRequest(trip.id, { paidAt: "05.12.2026" });
    expect(bad.status).toBe(400);
    expect((await bad.json()).fieldErrors.paidAt).toBeTruthy();
    expect((await db.trip.findUniqueOrThrow({ where: { id: trip.id } })).paymentStatus).toBe(
      "pending"
    );
  });

  it("видаляє рейс: транзакції форми, нарахування та пробіг відкочуються, ремонт лишається", async () => {
    const trip = await createAc02Trip();
    await postTripExpense(trip.id, {
      date: "2026-11-27",
      category: "repair",
      description: "Ремонт у дорозі",
      partsCostUah: 1850,
      laborCostUah: 0,
      paymentForm: "F3",
    });
    expect(await vehicleOdometer("veh-a")).toBe(684520);

    const response = await deleteTripRequest(trip.id);
    expect(response.status).toBe(200);

    expect(await db.trip.count({ where: { id: trip.id } })).toBe(0);
    // фрахт і витрати форми видалені; ремонтна транзакція лишається без рейса
    expect(await db.financialTransaction.count({ where: { tripId: trip.id } })).toBe(0);
    expect(await db.financialTransaction.count({ where: { category: "repair" } })).toBe(1);
    expect(
      (await db.financialTransaction.findFirstOrThrow({ where: { category: "repair" } }))
        .tripId
    ).toBeNull();
    // MaintenanceRecord лишається у картці ТЗ, але без прив'язки до видаленого рейса
    expect(await db.maintenanceRecord.count()).toBe(1);
    expect(await db.maintenanceRecord.count({ where: { tripId: trip.id } })).toBe(0);
    expect(await db.driverPayout.count({ where: { tripId: trip.id } })).toBe(0);
    expect(await vehicleOdometer("veh-a")).toBe(684040);
  });

  it("не видаляє оплачений рейс (409) і не чіпає базу", async () => {
    const trip = await createAc02Trip();
    await markTripPaidRequest(trip.id, { paidAt: "2026-12-05" });

    const before = await countAllRecords();
    const response = await deleteTripRequest(trip.id);
    expect(response.status).toBe(409);
    expect((await response.json()).error).toContain("не можна видалити");
    expect(await countAllRecords()).toEqual(before);
    expect(await db.trip.count({ where: { id: trip.id } })).toBe(1);
  });

  it("AC08: редагування форми рейса зберігає ремонт у дорозі в підсумках", async () => {
    const trip = await createAc02Trip();
    const repair = await postTripExpense(trip.id, {
      date: "2026-11-27",
      category: "repair",
      description: "Заміна гальмівних колодок",
      serviceStationName: "СТО «Дорожник»",
      partsCostUah: 650,
      laborCostUah: 1200,
      paymentForm: "F3",
    });
    expect(repair.status).toBe(201);

    const fuel = await db.financialTransaction.findFirstOrThrow({
      where: { tripId: trip.id, category: "fuel" },
    });
    const edited = await patchTrip(trip.id, {
      ...ac02Input(),
      expenses: [{ ...ac02Input().expenses[0], id: fuel.id }],
    });
    expect(edited.status).toBe(200);

    // реєстр «Фінанси» для рейса: 11 270 ПММ + 1 850 ремонт
    const journal = await db.financialTransaction.aggregate({
      _sum: { amountUah: true },
      where: { tripId: trip.id, type: "expense" },
    });
    expect(journal._sum.amountUah).toBe(13120);

    const stored = await db.trip.findUniqueOrThrow({ where: { id: trip.id } });
    expect(stored).toMatchObject({
      totalExpensesUah: 19660,
      netProfitUah: 20240,
    });

    const detail = (await (await getTripDetail(trip.id)).json()).trip;
    expect(detail.finance).toMatchObject({
      roadExpensesUah: 13120,
      totalExpensesUah: 19660,
      netProfitUah: 20240,
    });

    const list = await (await getTrips()).json();
    expect(list.trips[0]).toMatchObject({ id: trip.id, netProfitUah: 20240 });
    expect(list.summary.netProfitUah).toBe(20240);
  });

  it("AC11: дата витрати рейса лишається за записом і змінюється лише явно", async () => {
    const payload = {
      ...ac02Input(),
      startDate: "2026-12-01",
      endDate: "2026-12-04",
      tripDays: 4,
      expenses: [
        {
          category: "fuel",
          date: "2026-12-02",
          amountUah: 6000,
          paymentForm: "F3",
          fuelLiters: 100,
          fuelStationName: "OKKO",
        },
      ],
    };

    const created = await postTrip(payload);
    expect(created.status).toBe(201);
    const tripId = (await created.json()).trip.id as string;
    const fuel = await db.financialTransaction.findFirstOrThrow({
      where: { tripId, category: "fuel" },
    });
    expect(fuel.date).toBe("2026-12-02");

    // перенесення початку рейса не рухає вже збережену заправку
    const moved = await patchTrip(tripId, {
      ...payload,
      startDate: "2026-12-05",
      endDate: "2026-12-08",
      expenses: [{ ...payload.expenses[0], id: fuel.id }],
    });
    expect(moved.status).toBe(200);
    expect(
      (await db.financialTransaction.findUniqueOrThrow({ where: { id: fuel.id } }))
        .date
    ).toBe("2026-12-02");

    // явна дата з форми застосовується
    const explicit = await patchTrip(tripId, {
      ...payload,
      startDate: "2026-12-05",
      endDate: "2026-12-08",
      expenses: [{ ...payload.expenses[0], id: fuel.id, date: "2026-12-06" }],
    });
    expect(explicit.status).toBe(200);
    expect(
      (await db.financialTransaction.findUniqueOrThrow({ where: { id: fuel.id } }))
        .date
    ).toBe("2026-12-06");
  });

  it("AC10: витрата рейса приймає суму та літри з комою", async () => {
    const response = await postTrip({
      ...ac02Input(),
      expenses: [
        {
          category: "fuel",
          amountUah: "11270,56",
          paymentForm: "F1",
          fuelLiters: "200,5",
          fuelStationName: "WOG",
        },
      ],
    });
    expect(response.status).toBe(201);

    const fuel = await db.financialTransaction.findFirstOrThrow({
      where: { category: "fuel" },
    });
    expect(fuel).toMatchObject({ amountUah: 11270.56, fuelLiters: 200.5 });
  });
});
