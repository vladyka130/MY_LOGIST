import { expect, test, type Locator, type Page } from "@playwright/test";
import { prisma } from "../src/lib/prisma";

const OWNER_PASSWORD = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";

async function loginAsOwner(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Пароль власника").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
}

async function openCreateModal(page: Page) {
  await page.getByRole("button", { name: "Додати рейс" }).first().click();
  const dialog = page.getByRole("dialog").first();
  await expect(
    dialog.getByRole("heading", { name: "Додати рейс" }),
  ).toBeVisible();
  return dialog;
}

test.describe("T09: Швидке додавання ТЗ/водія/замовника та стійкість форми рейсу", () => {
  test.describe.configure({ mode: "serial" });

  const suffix = String(Date.now()).slice(-6);

  const fixtureVehicle1 = `t09-veh1-${suffix}`;
  const fixtureVehicle2 = `t09-veh2-${suffix}`;
  const fixtureDriver = `t09-drv-${suffix}`;
  const fixtureCounterparty = `t09-cnt-${suffix}`;
  const quickPlatePrefix = `T09Q ${suffix}`;
  const quickDriverName = `Тестовий Водій T09Q ${suffix}`;
  const quickCounterpartyName = `ТОВ «Схід-Транс» T09Q ${suffix}`;

  test.beforeAll(async () => {
    await prisma.vehicle.createMany({
      data: [
        {
          id: fixtureVehicle1,
          plateNumber: `T09F1 ${suffix}`,
          brand: "Volvo",
          model: "FH",
          year: 2019,
          vin: `T09F1${suffix}ZZZZZZ`,
          currentOdometerKm: 200000,
          fuelNormPer100Km: 32,
          status: "active",
        },
        {
          id: fixtureVehicle2,
          plateNumber: `T09F2 ${suffix}`,
          brand: "MAN",
          model: "TGX",
          year: 2020,
          vin: `T09F2${suffix}ZZZZZZ`,
          currentOdometerKm: 150000,
          fuelNormPer100Km: 30,
          status: "active",
        },
      ],
    });
    await prisma.driver.create({
      data: {
        id: fixtureDriver,
        fullName: `Водій T09F ${suffix}`,
        phone: "+380671111111",
        salaryScheme: "percent_freight",
        salaryRate: 10,
        perDiemRateUah: 500,
        status: "available",
      },
    });
    await prisma.counterparty.create({
      data: {
        id: fixtureCounterparty,
        name: `Замовник T09F ${suffix}`,
        defaultPaymentForm: "F2",
        paymentTermsDays: 0,
      },
    });
  });

  test.afterAll(async () => {
    const quickVehicleIds = (
      await prisma.vehicle.findMany({
        where: { plateNumber: { startsWith: quickPlatePrefix } },
        select: { id: true },
      })
    ).map((vehicle) => vehicle.id);
    const vehicleIds = [
      fixtureVehicle1,
      fixtureVehicle2,
      ...quickVehicleIds,
    ];
    const tripIds = (
      await prisma.trip.findMany({
        where: { vehicleId: { in: vehicleIds } },
        select: { id: true },
      })
    ).map((trip) => trip.id);
    await prisma.financialTransaction.deleteMany({
      where: { tripId: { in: tripIds } },
    });
    await prisma.driverPayout.deleteMany({
      where: { tripId: { in: tripIds } },
    });
    await prisma.trip.deleteMany({ where: { id: { in: tripIds } } });
    await prisma.vehicle.deleteMany({ where: { id: { in: vehicleIds } } });
    await prisma.driver.deleteMany({
      where: { id: fixtureDriver },
    });
    await prisma.driver.deleteMany({
      where: { fullName: { startsWith: quickDriverName } },
    });
    await prisma.counterparty.deleteMany({
      where: { id: fixtureCounterparty },
    });
    await prisma.counterparty.deleteMany({
      where: { name: { startsWith: quickCounterpartyName } },
    });
    await prisma.$disconnect();
  });

  async function fillValidTripForm(
    dialog: Locator,
    vehicleId: string,
    origin: string,
  ) {
    await dialog.getByLabel("Транспортний засіб").selectOption(vehicleId);
    await dialog.getByLabel("Водій").selectOption(fixtureDriver);
    await dialog.getByLabel("Замовник").selectOption(fixtureCounterparty);
    await dialog.getByLabel("Точка А (звідки)").fill(origin);
    await dialog.getByLabel("Точка Б (куди)").fill("Дніпро");
    await dialog.getByLabel("Дата виїзду").fill("2026-12-08");
    await dialog.getByLabel("Кілометраж з вантажем").fill("480");
    await dialog.getByLabel("Опис вантажу").fill("Зерно");
    await dialog.getByLabel("Завантажено (т)").fill("20");
    await dialog.getByLabel("Фрахт (ціна доставки)").fill("38000");
  }

  test("T09 (AC07): Швидке додавання замовника з форми рейсу — поля не очищуються, форма оплати підставляється автоматично", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/trips");

    const dialog = await openCreateModal(page);
    await dialog.getByLabel("Точка А (звідки)").fill("Київ");
    await dialog.getByLabel("Точка Б (куди)").fill("Дніпро");
    await dialog.getByLabel("Кілометраж з вантажем").fill("480");
    await dialog.getByLabel("Фрахт (ціна доставки)").fill("38000");

    await dialog.getByRole("button", { name: "+ Швидко додати замовника" }).click();
    const quickDialog = page.getByRole("dialog").last();
    await expect(
      quickDialog.getByRole("heading", { name: "Швидке додавання замовника" }),
    ).toBeVisible();
    await quickDialog.getByLabel("Назва фірми").fill(quickCounterpartyName);
    await quickDialog.getByLabel("Типова форма оплати").selectOption("F1");
    await quickDialog.getByRole("button", { name: "Додати замовника" }).click();

    await expect(page.getByRole("dialog")).toHaveCount(1);
    await expect(dialog.getByLabel("Замовник").locator("option:checked")).toContainText(
      "ТОВ «Схід-Транс»",
    );
    await expect(dialog.locator("#trip-paymentForm")).toHaveValue("F1");

    await expect(dialog.getByLabel("Точка А (звідки)")).toHaveValue("Київ");
    await expect(dialog.getByLabel("Точка Б (куди)")).toHaveValue("Дніпро");
    await expect(dialog.getByLabel("Кілометраж з вантажем")).toHaveValue("480");
    await expect(dialog.getByLabel("Фрахт (ціна доставки)")).toHaveValue("38000");

    const created = await prisma.counterparty.findFirstOrThrow({
      where: { name: quickCounterpartyName },
    });
    expect(created.defaultPaymentForm).toBe("F1");

    await dialog.getByRole("button", { name: "Скасувати" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("T09 (AC07): Швидке додавання тягача і водія — автоматичний вибір у формі рейсу", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/trips");

    const dialog = await openCreateModal(page);
    await dialog.getByLabel("Точка А (звідки)").fill("Вінниця");

    await dialog.getByRole("button", { name: "+ Швидко додати ТЗ" }).click();
    let quickDialog = page.getByRole("dialog").last();
    await expect(
      quickDialog.getByRole("heading", { name: "Швидке додавання ТЗ" }),
    ).toBeVisible();
    const quickPlate = quickPlatePrefix;
    await quickDialog.getByLabel("Держномер ТЗ").fill(quickPlate);
    await quickDialog.getByLabel("Марка").fill("DAF");
    await quickDialog.getByLabel("Модель").fill("XF 480");
    await quickDialog
      .getByLabel("VIN-код (17 символів)")
      .fill(`T09QV${suffix}ZZZZZZ`);
    await quickDialog.getByLabel("Поточний пробіг (км)").fill("250000");
    await quickDialog.getByLabel("Норма ПММ (л/100 км)").fill("33");
    await quickDialog.getByRole("button", { name: "Додати ТЗ" }).click();

    await expect(page.getByRole("dialog")).toHaveCount(1);
    await expect(
      dialog.getByLabel("Транспортний засіб").locator("option:checked"),
    ).toContainText(quickPlate);

    await dialog.getByRole("button", { name: "+ Швидко додати водія" }).click();
    quickDialog = page.getByRole("dialog").last();
    await expect(
      quickDialog.getByRole("heading", { name: "Швидке додавання водія" }),
    ).toBeVisible();
    await quickDialog.getByLabel("ПІБ водія").fill(quickDriverName);
    await quickDialog.getByLabel("Телефон").fill("+380992222222");
    await quickDialog.getByLabel("Ставка ЗП").fill("12");
    await quickDialog.getByLabel("Добові (грн/день)").fill("600");
    await quickDialog.getByRole("button", { name: "Додати водія" }).click();

    await expect(page.getByRole("dialog")).toHaveCount(1);
    await expect(
      dialog.getByLabel("Водій").locator("option:checked"),
    ).toContainText(quickDriverName);
    await expect(dialog.getByLabel("Точка А (звідки)")).toHaveValue("Вінниця");

    const vehicle = await prisma.vehicle.findFirstOrThrow({
      where: { plateNumber: quickPlate },
    });
    expect(vehicle.brand).toBe("DAF");
    expect(vehicle.currentOdometerKm).toBe(250000);

    await dialog.getByRole("button", { name: "Скасувати" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("T09 (AC14): Збій 503 — форма зберігається у чернетку, повторна спроба створює рівно один рейс", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/trips");
    await expect(
      page.getByRole("heading", { name: "Модуль «Рейси»" }),
    ).toBeVisible();

    const dialog = await openCreateModal(page);
    await fillValidTripForm(dialog, fixtureVehicle1, "Київ");

    await page.route("**/api/trips", async (route) => {
      if (route.request().method() === "POST") {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: "Service Unavailable" }),
        });
      } else {
        await route.continue();
      }
    });

    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();
    await expect(
      dialog.getByText("Немає зв'язку з базою даних. Дані збережено в чернетці"),
    ).toBeVisible();
    const retryButton = dialog.getByRole("button", { name: "Повторити спробу" });
    await expect(retryButton).toBeVisible();

    await expect(dialog.getByLabel("Точка А (звідки)")).toHaveValue("Київ");
    await expect(dialog.getByLabel("Фрахт (ціна доставки)")).toHaveValue("38000");

    const draftRaw = await page.evaluate(() =>
      localStorage.getItem("my-logist:trip-draft"),
    );
    expect(draftRaw).not.toBeNull();
    const draft = JSON.parse(draftRaw as string) as {
      clientRequestId: string;
      failed: boolean;
      form: { origin: string };
    };
    expect(draft.clientRequestId).toMatch(/^[\w-]{8,}$/);
    expect(draft.failed).toBe(true);
    expect(draft.form.origin).toBe("Київ");

    await expect
      .poll(() => prisma.trip.count({ where: { vehicleId: fixtureVehicle1 } }))
      .toBe(0);

    await page.unroute("**/api/trips");
    await retryButton.click();

    await expect(page.getByText("Рейс успішно збережено")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect
      .poll(() => prisma.trip.count({ where: { vehicleId: fixtureVehicle1 } }))
      .toBe(1);

    const trip = await prisma.trip.findFirstOrThrow({
      where: { vehicleId: fixtureVehicle1 },
    });
    expect(trip.clientRequestId).toBe(draft.clientRequestId);

    const draftAfter = await page.evaluate(() =>
      localStorage.getItem("my-logist:trip-draft"),
    );
    expect(draftAfter).toBeNull();
  });

  test("T09 (AC14): Після оновлення сторінки чернетка відновлюється з кнопкою «Повторити спробу»", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/trips");

    const dialog = await openCreateModal(page);
    await fillValidTripForm(dialog, fixtureVehicle2, "Полтава");

    await page.route("**/api/trips", async (route) => {
      if (route.request().method() === "POST") {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({ error: "Service Unavailable" }),
        });
      } else {
        await route.continue();
      }
    });
    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();
    await expect(
      dialog.getByText("Немає зв'язку з базою даних. Дані збережено в чернетці"),
    ).toBeVisible();

    await page.unroute("**/api/trips");
    await page.reload();

    const restored = await openCreateModal(page);
    await expect(restored.getByLabel("Точка А (звідки)")).toHaveValue("Полтава");
    await expect(restored.getByLabel("Кілометраж з вантажем")).toHaveValue("480");
    await expect(
      restored.getByText("Немає зв'язку з базою даних. Дані збережено в чернетці"),
    ).toBeVisible();
    await restored.getByRole("button", { name: "Повторити спробу" }).click();

    await expect(page.getByText("Рейс успішно збережено")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect
      .poll(() => prisma.trip.count({ where: { vehicleId: fixtureVehicle2 } }))
      .toBe(1);

    const trip = await prisma.trip.findFirstOrThrow({
      where: { vehicleId: fixtureVehicle2 },
    });
    expect(trip.origin).toBe("Полтава");

    const draftAfter = await page.evaluate(() =>
      localStorage.getItem("my-logist:trip-draft"),
    );
    expect(draftAfter).toBeNull();
  });
});
