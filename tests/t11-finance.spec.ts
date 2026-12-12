import { expect, test, type Page } from "@playwright/test";
import { prisma } from "../src/lib/prisma";

const OWNER_PASSWORD = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";

async function loginAsOwner(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Пароль власника").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
}

test.describe("T11: Модуль «Фінанси» (/finance): журнал Ф1/Ф2/Ф3, дебіторка та фільтри", () => {
  test.describe.configure({ mode: "serial" });

  const suffix = String(Date.now()).slice(-6);
  const vehicleId = `t11-veh-${suffix}`;
  const driverId = `t11-drv-${suffix}`;
  const counterpartyId = `t11-cnt-${suffix}`;
  const plateNumber = `T11 ${suffix}`;

  test.beforeAll(async () => {
    await prisma.vehicle.create({
      data: {
        id: vehicleId,
        plateNumber,
        brand: "DAF",
        model: "XF 105",
        year: 2018,
        vin: `T11VIN${suffix}0`,
        currentOdometerKm: 500000,
        fuelNormPer100Km: 32,
        status: "active",
      },
    });
    await prisma.driver.create({
      data: {
        id: driverId,
        fullName: `Тестовий Водій T11 ${suffix}`,
        phone: "+380671112398",
        salaryScheme: "percent_freight",
        salaryRate: 10,
        perDiemRateUah: 500,
        status: "available",
      },
    });
    await prisma.counterparty.create({
      data: {
        id: counterpartyId,
        name: `Тестовий Замовник T11 ${suffix}`,
        defaultPaymentForm: "F2",
        paymentTermsDays: 10,
      },
    });
  });

  test.afterAll(async () => {
    const trips = await prisma.trip.findMany({
      where: { vehicleId },
      select: { id: true },
    });
    const tripIds = trips.map((trip) => trip.id);
    await prisma.financialTransaction.deleteMany({
      where: {
        OR: [
          { tripId: { in: tripIds } },
          { vehicleId },
          { driverId },
          { counterpartyId },
        ],
      },
    });
    await prisma.driverPayout.deleteMany({
      where: { OR: [{ tripId: { in: tripIds } }, { driverId }] },
    });
    await prisma.maintenanceRecord.deleteMany({ where: { vehicleId } });
    await prisma.trip.deleteMany({ where: { id: { in: tripIds } } });
    await prisma.vehicle.deleteMany({ where: { id: vehicleId } });
    await prisma.driver.deleteMany({ where: { id: driverId } });
    await prisma.counterparty.deleteMany({ where: { id: counterpartyId } });
    await prisma.$disconnect();
  });

  async function createOperation(
    page: Page,
    payload: {
      type: "income" | "expense";
      category: "fuel" | "parking" | "toll" | "other";
      date: string;
      amount: string;
      paymentForm: "F1" | "F2" | "F3";
      description?: string;
      liters?: string;
      station?: string;
    },
  ) {
    await page
      .locator("header")
      .getByRole("button", { name: "Додати операцію" })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "Додати фінансову операцію" })
    ).toBeVisible();

    if (payload.type === "income") {
      await dialog.getByLabel("Тип операції").selectOption("income");
      await dialog.getByLabel("Сума доходу, грн").fill(payload.amount);
      if (payload.description) {
        await dialog.getByLabel("Опис доходу").fill(payload.description);
      }
    } else {
      await dialog.getByLabel("Категорія витрати").selectOption(payload.category);
      await dialog.getByLabel("Сума витрати, грн").fill(payload.amount);
      if (payload.category === "fuel") {
        if (payload.liters) {
          await dialog.getByLabel("Кількість літрів").fill(payload.liters);
        }
        if (payload.station) {
          await dialog.getByLabel("Назва АЗС").fill(payload.station);
        }
        if (payload.description) {
          await dialog
            .getByLabel("Опис (необов'язково для ПММ)")
            .fill(payload.description);
        }
      } else if (payload.description) {
        await dialog.getByLabel("Опис витрати").fill(payload.description);
      }
    }

    await dialog.getByLabel("Дата операції").fill(payload.date);
    await dialog.getByLabel("Форма оплати").selectOption(payload.paymentForm);
    await dialog.getByLabel("Тягач (необов'язково)").selectOption(vehicleId);

    await dialog.getByRole("button", { name: "Додати операцію" }).click();
    await expect(
      page.getByText("Операцію додано до фінансового журналу").last()
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }

  async function applyVehicleF3PeriodFilter(page: Page) {
    await page.getByLabel("Фільтр тягача").selectOption(vehicleId);
    await page
      .getByRole("group", { name: "Форма оплати" })
      .getByRole("button", { name: "Ф3" })
      .click();
    await page.getByLabel("Фільтр дати операції: від").fill("2026-11-01");
    await page.getByLabel("Фільтр дати операції: до").fill("2026-11-30");
  }

  test("T11 (AC05): Комбінований фільтр ТЗ + Ф3 + період перераховує KPI лише за відфільтрованими рядками", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/finance");
    await expect(
      page.getByRole("heading", { name: "Модуль «Фінанси»" })
    ).toBeVisible();

    await createOperation(page, {
      type: "expense",
      category: "parking",
      date: "2026-11-10",
      amount: "1200",
      paymentForm: "F3",
      description: "Паркування на терміналі",
    });
    await createOperation(page, {
      type: "income",
      category: "other",
      date: "2026-11-15",
      amount: "5000",
      paymentForm: "F3",
      description: "Компенсація за простій",
    });
    await createOperation(page, {
      type: "expense",
      category: "fuel",
      date: "2026-12-01",
      amount: "700",
      paymentForm: "F2",
      description: "Дизель на маршрут",
      liters: "12",
      station: "WOG",
    });

    await applyVehicleF3PeriodFilter(page);

    await expect(
      page.getByRole("row", { name: /Паркування на терміналі/ })
    ).toBeVisible();
    await expect(
      page.getByRole("row", { name: /Компенсація за простій/ })
    ).toBeVisible();
    await expect(page.getByText("Дизель на маршрут")).toHaveCount(0);
    await expect(page.locator("tbody tr")).toHaveCount(2);

    await expect(page.getByTestId("finance-kpi-income")).toContainText("5 000 ₴");
    await expect(page.getByTestId("finance-kpi-receivables")).toContainText("0 ₴");
    await expect(page.getByTestId("finance-kpi-expenses")).toContainText("1 200 ₴");
    await expect(page.getByTestId("finance-kpi-balance")).toContainText("3 800 ₴");
  });

  test("T11 (AC15): Порожній період показує Empty State із «Скинути фільтри»", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/finance");

    await page.getByLabel("Фільтр дати операції: від").fill("2025-01-01");
    await page.getByLabel("Фільтр дати операції: до").fill("2025-01-31");

    await expect(
      page.getByText("За обраними фільтрами операцій не знайдено")
    ).toBeVisible();
    await expect(page.locator("tbody tr")).toHaveCount(0);

    await page
      .getByRole("button", { name: "Скинути фільтри" })
      .last()
      .click();

    await expect(
      page.getByText("За обраними фільтрами операцій не знайдено")
    ).toHaveCount(0);
    await expect(page.getByLabel("Фільтр дати операції: від")).toHaveValue("");
    await expect(page.getByLabel("Фільтр дати операції: до")).toHaveValue("");
    await expect(
      page.getByRole("row", { name: /Паркування на терміналі/ })
    ).toBeVisible();
    await expect(page.getByTestId("finance-kpi-income")).toContainText("₴");
  });

  test("T11 (AC09): Оплата фрахту переміщує 42 000 грн із Дебіторки у Фактичні надходження", async ({
    page,
  }) => {
    const tripId = `t11-trip-${suffix}`;
    const tripNumber = `T11-${suffix}`;
    await prisma.trip.create({
      data: {
        id: tripId,
        tripNumber,
        vehicleId,
        driverId,
        counterpartyId,
        origin: "Житомир",
        destination: "Миколаїв",
        startDate: "2026-11-18",
        tripDays: 2,
        distanceLoadedKm: 400,
        cargoDescription: "Пиломатеріали",
        weightLoadedTons: 22,
        freightAmount: 42000,
        paymentForm: "F2",
        taxRatePercent: 5,
        status: "completed",
        paymentStatus: "pending",
        paymentDueDate: "2026-11-30",
      },
    });
    await prisma.financialTransaction.create({
      data: {
        date: "2026-11-18",
        type: "income",
        category: "freight",
        amountUah: 42000,
        paymentForm: "F2",
        status: "pending",
        description: `Фрахт, рейс ${tripNumber}`,
        tripId,
        vehicleId,
        driverId,
        counterpartyId,
      },
    });

    await loginAsOwner(page);
    await page.goto("/finance");
    await page.getByLabel("Фільтр тягача").selectOption(vehicleId);

    // Фільтр за тягачем містить ще дохід 5 000 грн «Компенсація за простій»
    // з тесту AC05 (serial), тому порівнюємо точні суми з його урахуванням.
    await expect(page.getByTestId("finance-kpi-receivables")).toContainText(
      "42 000 ₴"
    );
    await expect(page.getByTestId("finance-kpi-income")).toContainText("5 000 ₴");

    const markPaid = await page.request.post(`/api/trips/${tripId}/mark-paid`, {
      data: { paidAt: "2026-12-05" },
    });
    expect(markPaid.ok()).toBeTruthy();

    await page.reload();
    await page.getByLabel("Фільтр тягача").selectOption(vehicleId);

    await expect(page.getByTestId("finance-kpi-receivables")).toContainText("0 ₴");
    await expect(page.getByTestId("finance-kpi-income")).toContainText("47 000 ₴");
    await expect(
      page.getByRole("row", { name: new RegExp(tripNumber) })
    ).toContainText("Проведено");
  });

  test("T11: Модалка операції: валідація опису, створення, редагування та видалення", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/finance");

    await page
      .locator("header")
      .getByRole("button", { name: "Додати операцію" })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "Додати фінансову операцію" })
    ).toBeVisible();

    await dialog.getByLabel("Категорія витрати").selectOption("parking");
    await dialog.getByLabel("Сума витрати, грн").fill("250");
    await dialog.getByLabel("Тягач (необов'язково)").selectOption(vehicleId);
    await dialog.getByRole("button", { name: "Додати операцію" }).click();

    await expect(
      dialog.getByText("Перевірте коректність заповнення операції")
    ).toBeVisible();
    await expect(dialog.getByText("Опишіть витрату")).toBeVisible();

    await dialog.getByLabel("Опис витрати").fill("Ваги на терміналі");
    await dialog.getByRole("button", { name: "Додати операцію" }).click();

    await expect(
      page.getByText("Операцію додано до фінансового журналу")
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const createdRow = page.getByRole("row", { name: /Ваги на терміналі/ });
    await expect(createdRow).toBeVisible();
    await expect(createdRow).toContainText("−250 ₴");

    await page
      .getByRole("button", { name: "Редагувати операцію Ваги на терміналі" })
      .click();
    const editDialog = page.getByRole("dialog");
    await expect(
      editDialog.getByRole("heading", { name: "Редагувати операцію" })
    ).toBeVisible();
    await editDialog.getByLabel("Сума витрати, грн").fill("300");
    await editDialog.getByRole("button", { name: "Зберегти зміни" }).click();

    await expect(
      page.getByText("Операцію оновлено у фінансовому журналі")
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(createdRow).toContainText("−300 ₴");

    await page
      .getByRole("button", { name: "Видалити операцію Ваги на терміналі" })
      .click();
    const deleteDialog = page.getByRole("dialog");
    await expect(
      deleteDialog.getByRole("heading", { name: "Видалити операцію" })
    ).toBeVisible();
    await deleteDialog.getByRole("button", { name: "Видалити" }).click();

    await expect(
      page.getByText("Операцію видалено з фінансового журналу")
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Ваги на терміналі")).toHaveCount(0);

    expect(
      await prisma.financialTransaction.count({
        where: { description: "Ваги на терміналі" },
      })
    ).toBe(0);
  });

  test("T11 (AC05): підписи форм оплати у модалці відповідають ставкам із налаштувань", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/finance");

    const settings = await prisma.appSettings.findUniqueOrThrow({
      where: { id: "singleton" },
    });
    const response = await page.request.get("/api/finance");
    expect(response.ok()).toBeTruthy();
    const { options } = await response.json();
    expect(options.taxRates).toEqual({
      F1: settings.taxRateF1Percent,
      F2: settings.taxRateF2Percent,
      F3: settings.taxRateF3Percent,
    });

    await page
      .locator("header")
      .getByRole("button", { name: "Додати операцію" })
      .click();
    const dialog = page.getByRole("dialog");
    const labels = await dialog
      .getByLabel("Форма оплати")
      .locator("option")
      .allInnerTexts();

    expect(labels).toEqual(
      (["F1", "F2", "F3"] as const).map((form) => {
        const rate = options.taxRates[form] as number;
        const title =
          form === "F1"
            ? "Ф1 — з ПДВ"
            : form === "F2"
              ? "Ф2 — без ПДВ"
              : "Ф3 — готівка";
        return `${title} (${Number.isInteger(rate) ? rate : String(rate).replace(".", ",")}%)`;
      })
    );
    await dialog.getByRole("button", { name: "Скасувати" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
