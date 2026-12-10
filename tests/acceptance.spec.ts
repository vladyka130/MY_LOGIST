import { expect, test, type Locator, type Page } from "@playwright/test";
import { prisma } from "../src/lib/prisma";

async function loginAsOwner(page: Page) {
  await page.goto("/login");
  await page
    .getByLabel("Пароль власника")
    .fill(process.env.OWNER_INITIAL_PASSWORD ?? "admin1234");
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
  await page.waitForLoadState("networkidle");
  await expect(
    page.getByText("Фактичні надходження", { exact: true })
  ).toBeVisible();
}

test.describe("My-LOGIST E2E (поточний стан застосунку)", () => {
  test.describe.configure({ mode: "serial" });

  const suffix = String(Date.now()).slice(-6);
  const vehicleAId = `acc-veh-a-${suffix}`;
  const vehicleBId = `acc-veh-b-${suffix}`;
  const driverAId = `acc-drv-a-${suffix}`;
  const driverBId = `acc-drv-b-${suffix}`;
  const counterpartyId = `acc-cnt-${suffix}`;
  const plateA = `ACC A ${suffix}`;
  const plateB = `ACC B ${suffix}`;
  const driverAName = `Водій Акцепт А ${suffix}`;
  const driverBName = `Водій Акцепт Б ${suffix}`;

  test.beforeAll(async () => {
    await prisma.vehicle.createMany({
      data: [
        {
          id: vehicleAId,
          plateNumber: plateA,
          brand: "Volvo",
          model: "FH",
          year: 2020,
          vin: `ACCVINA-${suffix}`,
          currentOdometerKm: 150000,
          fuelNormPer100Km: 32,
          status: "active",
        },
        {
          id: vehicleBId,
          plateNumber: plateB,
          brand: "DAF",
          model: "XF",
          year: 2021,
          vin: `ACCVINB-${suffix}`,
          currentOdometerKm: 80000,
          fuelNormPer100Km: 30,
          status: "active",
        },
      ],
    });
    await prisma.driver.createMany({
      data: [
        {
          id: driverAId,
          fullName: driverAName,
          phone: "+380671110001",
          salaryScheme: "percent_freight",
          salaryRate: 10,
          perDiemRateUah: 500,
          status: "available",
        },
        {
          id: driverBId,
          fullName: driverBName,
          phone: "+380671110002",
          salaryScheme: "percent_freight",
          salaryRate: 10,
          perDiemRateUah: 500,
          status: "available",
        },
      ],
    });
    await prisma.counterparty.create({
      data: {
        id: counterpartyId,
        name: `Замовник Акцепт ${suffix}`,
        defaultPaymentForm: "F2",
        paymentTermsDays: 10,
      },
    });
  });

  test.afterAll(async () => {
    const trips = await prisma.trip.findMany({
      where: { vehicleId: { in: [vehicleAId, vehicleBId] } },
      select: { id: true },
    });
    const tripIds = trips.map((trip) => trip.id);
    await prisma.financialTransaction.deleteMany({
      where: { tripId: { in: tripIds } },
    });
    await prisma.driverPayout.deleteMany({
      where: { tripId: { in: tripIds } },
    });
    await prisma.trip.deleteMany({ where: { id: { in: tripIds } } });
    await prisma.vehicle.deleteMany({
      where: { id: { in: [vehicleAId, vehicleBId] } },
    });
    await prisma.driver.deleteMany({
      where: { id: { in: [driverAId, driverBId] } },
    });
    await prisma.counterparty.deleteMany({ where: { id: counterpartyId } });
    await prisma.$disconnect();
  });

  test.beforeEach(async ({ page }) => {
    await loginAsOwner(page);
  });

  async function openTripsViaSidebar(page: Page) {
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Основна навігація" })
      .getByRole("link", { name: /Рейси/ })
      .click();
    await expect(page).toHaveURL(/\/trips$/);
    await expect(
      page.getByRole("heading", { name: "Модуль «Рейси»" }),
    ).toBeVisible();
  }

  async function openCreateTripDialog(page: Page): Promise<Locator> {
    await page.getByRole("button", { name: "Додати рейс" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "Додати рейс" }),
    ).toBeVisible();
    return dialog;
  }

  async function fillTripCore(
    dialog: Locator,
    opts: {
      vehicleId: string;
      driverId: string;
      origin: string;
      destination: string;
      km: string;
      freight: string;
      form: "F2" | "F3";
    },
  ) {
    await dialog.getByLabel("Транспортний засіб").selectOption(opts.vehicleId);
    await dialog.getByLabel("Водій").selectOption(opts.driverId);
    await dialog.getByLabel("Замовник").selectOption(counterpartyId);
    await dialog.getByLabel("Точка А (звідки)").fill(opts.origin);
    await dialog.getByLabel("Точка Б (куди)").fill(opts.destination);
    await dialog.getByLabel("Дата виїзду").fill("2026-12-09");
    await dialog.getByLabel("Дата повернення").fill("2026-12-10");
    await dialog.getByLabel("Днів у відрядженні").fill("2");
    await dialog.getByLabel("Опис вантажу").fill("Палети");
    await dialog.getByLabel("Завантажено (т)").fill("20");
    await dialog.getByLabel("Кілометраж з вантажем").fill(opts.km);
    await dialog.getByLabel("Фрахт (ціна доставки)").fill(opts.freight);
    await dialog.locator("#trip-paymentForm").selectOption(opts.form);
  }

  test("AC01: Головна панель відображає KPI-картки та бокове меню модулів", async ({
    page,
  }) => {
    await expect(page).toHaveURL(/\/$/);

    const sidebar = page.getByRole("navigation", {
      name: "Основна навігація",
    });
    await expect(sidebar).toBeVisible();

    for (const moduleName of [
      "Головна",
      "Рейси",
      "Фінанси",
      "Парк",
      "Водії",
      "Налаштування",
    ]) {
      await expect(
        sidebar.getByRole("link", { name: new RegExp(moduleName) })
      ).toBeVisible();
    }

    await expect(page.locator("aside").getByText("My-LOGIST")).toBeVisible();
    await expect(
      page.getByText("Фактичні надходження", { exact: true })
    ).toBeVisible();
    await expect(page.getByText("Чистий баланс")).toBeVisible();
  });

  test("AC02: Створення рейсу через форму «Додати рейс» додає запис у реєстр", async ({
    page,
  }) => {
    await openTripsViaSidebar(page);

    const dialog = await openCreateTripDialog(page);
    await fillTripCore(dialog, {
      vehicleId: vehicleAId,
      driverId: driverAId,
      origin: "Вінниця",
      destination: "Одеса",
      km: "480",
      freight: "42000",
      form: "F2",
    });
    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByText("Рейс успішно збережено")).toBeVisible();

    const row = page.getByRole("row", { name: /Вінниця → Одеса/ }).first();
    await expect(row).toBeVisible();
    await expect(row.getByText("Ф2", { exact: true })).toBeVisible();
  });

  test("AC10: Блокування збереження рейсу при невалідному пробігу або фрахті", async ({
    page,
  }) => {
    await openTripsViaSidebar(page);

    const dialog = await openCreateTripDialog(page);
    await dialog.getByLabel("Транспортний засіб").selectOption(vehicleAId);
    await dialog.getByLabel("Водій").selectOption(driverAId);
    await dialog.getByLabel("Замовник").selectOption(counterpartyId);
    await dialog.getByLabel("Точка А (звідки)").fill("Львів");
    await dialog.getByLabel("Точка Б (куди)").fill("Київ");
    await dialog.getByLabel("Кілометраж з вантажем").fill("-540");
    await dialog.getByLabel("Фрахт (ціна доставки)").fill("0");

    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();

    await expect(
      dialog.locator("#trip-distanceLoadedKm-error"),
    ).toContainText("Кілометраж має бути більшим за 0");
    await expect(dialog.locator("#trip-freightAmount-error")).toContainText(
      "Ціна доставки має бути більшою за 0",
    );
    await expect(
      dialog.getByText("Перевірте коректність заповнення рейсу"),
    ).toBeVisible();
    await expect(dialog.getByLabel("Точка А (звідки)")).toHaveValue("Львів");
    await expect(dialog.getByLabel("Точка Б (куди)")).toHaveValue("Київ");
    await expect(dialog).toBeVisible();
  });

  test("AC15: Порожній стан фільтрації реєстру рейсів (Empty State)", async ({
    page,
  }) => {
    await openTripsViaSidebar(page);

    const dialog = await openCreateTripDialog(page);
    await fillTripCore(dialog, {
      vehicleId: vehicleAId,
      driverId: driverAId,
      origin: "Полтава",
      destination: "Миколаїв",
      km: "1500",
      freight: "10000",
      form: "F3",
    });
    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();
    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole("cell", { name: /Полтава → Миколаїв/ }),
    ).toBeVisible();

    await page.getByLabel("Пошук рейсів").fill("Неіснуючий маршрут 999");
    await expect(
      page.getByText("За обраними фільтрами рейсів не знайдено"),
    ).toBeVisible();

    await page.getByRole("button", { name: "Скинути фільтри" }).first().click();
    await expect(
      page.getByRole("cell", { name: /Полтава → Миколаїв/ }),
    ).toBeVisible();
  });

  test("AC05: Фільтрація реєстру рейсів за оплатою, водієм, авто та статусом рейсу", async ({
    page,
  }) => {
    await openTripsViaSidebar(page);

    let dialog = await openCreateTripDialog(page);
    await fillTripCore(dialog, {
      vehicleId: vehicleAId,
      driverId: driverAId,
      origin: "Київ",
      destination: "Одеса",
      km: "480",
      freight: "48000",
      form: "F3",
    });
    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();
    await expect(dialog).toBeHidden();

    dialog = await openCreateTripDialog(page);
    await fillTripCore(dialog, {
      vehicleId: vehicleBId,
      driverId: driverBId,
      origin: "Львів",
      destination: "Дніпро",
      km: "950",
      freight: "62000",
      form: "F2",
    });
    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();
    await expect(dialog).toBeHidden();

    const kyivRow = page.getByRole("row", { name: /Київ → Одеса/ }).first();
    const lvivRow = page.getByRole("row", { name: /Львів → Дніпро/ }).first();
    await expect(kyivRow).toBeVisible();
    await expect(lvivRow).toBeVisible();

    const paymentGroup = page.getByRole("group", { name: "Статус оплати" });
    await paymentGroup.getByRole("button", { name: "Очікує" }).click();
    await expect(kyivRow).toBeVisible();
    await expect(lvivRow).toBeVisible();

    await paymentGroup.getByRole("button", { name: "Оплачено" }).click();
    await expect(kyivRow).toBeHidden();
    await expect(lvivRow).toBeHidden();

    await page.getByRole("button", { name: "Скинути фільтри" }).first().click();
    await expect(kyivRow).toBeVisible();

    await page.getByLabel("Фільтр тягача").selectOption(vehicleBId);
    await expect(lvivRow).toBeVisible();
    await expect(kyivRow).toBeHidden();

    await page.getByRole("button", { name: "Скинути фільтри" }).first().click();
    await expect(kyivRow).toBeVisible();

    await page.getByLabel("Фільтр водія").selectOption(driverAId);
    await expect(kyivRow).toBeVisible();
    await expect(lvivRow).toBeHidden();

    await page.getByRole("button", { name: "Скинути фільтри" }).first().click();
    await expect(lvivRow).toBeVisible();

    await page.getByLabel("Фільтр статусу рейсу").selectOption("in_progress");
    await expect(kyivRow).toBeHidden();
    await expect(lvivRow).toBeHidden();

    await page.getByLabel("Фільтр статусу рейсу").selectOption("completed");
    await expect(kyivRow).toBeVisible();
    await expect(lvivRow).toBeVisible();
  });
});