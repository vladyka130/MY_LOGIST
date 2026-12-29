import { expect, test } from "@playwright/test";

const OWNER_PASSWORD = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";

test.describe("API (AC03, AC10, AC13): /api/vehicles — CRUD, валідація та «Зламай своє API»", () => {
  const suffix = String(Date.now()).slice(-6);
  const createdIds: string[] = [];

  test.beforeEach(async ({ request }) => {
    const login = await request.post("/api/auth/login", {
      data: { password: OWNER_PASSWORD },
    });
    expect(login.status()).toBe(200);
  });

  test.afterAll(async ({ request }) => {
    await request.post("/api/auth/login", {
      data: { password: OWNER_PASSWORD },
    });
    for (const id of createdIds) {
      await request.delete(`/api/vehicles/${id}`);
    }
  });

  test("AC03: успішне створення (201), читання (200), оновлення без підміни id (200) та повторне видалення (404)", async ({
    request,
  }) => {
    const plateNumber = `API ${suffix}`;
    const vin = `APIVIN00000${suffix}`;

    const createRes = await request.post("/api/vehicles", {
      data: {
        plateNumber,
        brand: "DAF",
        model: "XF 480",
        year: 2022,
        vin,
        currentOdometerKm: 120000,
        fuelNormPer100Km: 31,
        status: "active",
      },
    });
    expect(createRes.status()).toBe(201);
    const createdBody = (await createRes.json()) as {
      vehicle: { id: string; plateNumber: string; notes: string | null };
    };
    const vehicleId = createdBody.vehicle.id;
    createdIds.push(vehicleId);
    expect(createdBody.vehicle.plateNumber).toBe(plateNumber);

    const getOneRes = await request.get(`/api/vehicles/${vehicleId}`);
    expect(getOneRes.status()).toBe(200);

    // Спроба підмінити id через PATCH не повинна змінювати первинний ключ запису
    const patchRes = await request.patch(`/api/vehicles/${vehicleId}`, {
      data: {
        id: "hacked-vehicle-id",
        notes: "Оновлено API-тестом",
      },
    });
    expect(patchRes.status()).toBe(200);
    const patched = (await patchRes.json()) as {
      vehicle: { id: string; notes: string | null };
    };
    expect(patched.vehicle.id).toBe(vehicleId);
    expect(patched.vehicle.notes).toBe("Оновлено API-тестом");

    const delFirst = await request.delete(`/api/vehicles/${vehicleId}`);
    expect(delFirst.status()).toBe(200);

    // Повторне видалення вже видаленого ТЗ має повернути 404
    const delSecond = await request.delete(`/api/vehicles/${vehicleId}`);
    expect(delSecond.status()).toBe(404);
  });

  test("AC10: неіснуючий id повертає 404 без технічних деталей", async ({
    request,
  }) => {
    const res = await request.get("/api/vehicles/non-existent-vehicle-id-999");
    expect(res.status()).toBe(404);
    const body = (await res.json()) as { error: string };
    expect(body.error).toBe("Транспортний засіб не знайдено");
  });

  test("AC10: рядок замість числа та короткий VIN повертають 400 із fieldErrors", async ({
    request,
  }) => {
    const res = await request.post("/api/vehicles", {
      data: {
        plateNumber: `BAD ${suffix}`,
        brand: "Volvo",
        model: "FH",
        year: "not-a-year",
        vin: "SHORT123",
        currentOdometerKm: "abc",
        fuelNormPer100Km: "xyz",
      },
    });
    expect(res.status()).toBe(400);
    const body = (await res.json()) as {
      error: string;
      fieldErrors?: Record<string, string>;
    };
    expect(body.fieldErrors?.year).toBeTruthy();
    expect(body.fieldErrors?.vin).toContain("17");
    expect(body.fieldErrors?.currentOdometerKm).toBeTruthy();
    expect(body.fieldErrors?.fuelNormPer100Km).toBeTruthy();
  });

  test("AC10: пробіли замість тексту повертають 400 із fieldErrors", async ({
    request,
  }) => {
    const res = await request.post("/api/vehicles", {
      data: {
        plateNumber: "      ",
        brand: "   ",
        model: "   ",
        year: 2020,
        vin: "                 ",
        currentOdometerKm: 1000,
        fuelNormPer100Km: 30,
      },
    });
    expect(res.status()).toBe(400);
    const body = (await res.json()) as {
      fieldErrors?: Record<string, string>;
    };
    expect(body.fieldErrors?.plateNumber).toBeTruthy();
    expect(body.fieldErrors?.brand).toBeTruthy();
    expect(body.fieldErrors?.model).toBeTruthy();
    expect(body.fieldErrors?.vin).toBeTruthy();
  });

  test("Зламай своє API: порожнє тіло та невалідний JSON у POST /api/vehicles повертають 400 (не 500)", async ({
    request,
  }) => {
    const badJsonRes = await request.post("/api/vehicles", {
      headers: { "content-type": "application/json" },
      data: Buffer.from("{ broken json"),
    });
    expect(badJsonRes.status()).toBe(400);
    const badJsonBody = (await badJsonRes.json()) as { error: string };
    expect(badJsonBody.error).toBe("Тіло запиту не є коректним JSON");

    const emptyRes = await request.post("/api/vehicles", {
      headers: { "content-type": "application/json" },
      data: Buffer.from(""),
    });
    expect(emptyRes.status()).toBe(400);
    const emptyBody = (await emptyRes.json()) as { error: string };
    expect(emptyBody.error).toBe("Тіло запиту не є коректним JSON");
  });
});
