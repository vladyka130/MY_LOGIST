import { expect, test, type Page } from "@playwright/test";
import { prisma } from "../src/lib/prisma";

const OWNER_PASSWORD = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";

async function loginAsOwner(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Пароль власника").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
}

async function applyDashboardPeriod(page: Page, from: string, to: string) {
  // Інпути періоду рендеряться сервером: чекаємо, поки дашборд завантажить
  // дані (ознака завершеної гідратації), перш ніж змінювати період.
  await expect(page.getByTestId("dashboard-kpi-trips")).toContainText(
    "Рейси за період",
  );
  await page.getByLabel("Період на головній: від").fill(from);
  await page.getByLabel("Період на головній: до").fill(to);
}

test.describe("T12: Головна панель (/): KPI, розбивка Ф1/Ф2/Ф3, останні рейси та стани UI", () => {
  test.describe.configure({ mode: "serial" });

  const suffix = String(Date.now()).slice(-6);
  const vehicleId = `t12-veh-${suffix}`;
  const driverId = `t12-drv-${suffix}`;
  const counterpartyId = `t12-cnt-${suffix}`;
  const tripAId = `t12-trip-a-${suffix}`;
  const tripBId = `t12-trip-b-${suffix}`;
  const tripNumberA = `T12A-${suffix}`;
  const tripNumberB = `T12B-${suffix}`;

  test.beforeAll(async () => {
    await prisma.vehicle.create({
      data: {
        id: vehicleId,
        plateNumber: `T12 ${suffix}`,
        brand: "DAF",
        model: "XF 105",
        year: 2018,
        vin: `T12VIN${suffix}0`,
        currentOdometerKm: 500000,
        fuelNormPer100Km: 32,
        status: "active",
      },
    });
    await prisma.driver.create({
      data: {
        id: driverId,
        fullName: `Тестовий Водій T12 ${suffix}`,
        phone: "+380671112399",
        salaryScheme: "percent_freight",
        salaryRate: 10,
        perDiemRateUah: 500,
        status: "available",
      },
    });
    await prisma.counterparty.create({
      data: {
        id: counterpartyId,
        name: `Тестовий Замовник T12 ${suffix}`,
        defaultPaymentForm: "F2",
        paymentTermsDays: 10,
      },
    });
    await prisma.trip.createMany({
      data: [
        {
          id: tripAId,
          tripNumber: tripNumberA,
          vehicleId,
          driverId,
          counterpartyId,
          origin: `T12-Пункт-А ${suffix}`,
          destination: `T12-Пункт-Б ${suffix}`,
          startDate: "2027-03-05",
          tripDays: 2,
          distanceLoadedKm: 400,
          cargoDescription: "Пиломатеріали",
          weightLoadedTons: 22,
          freightAmount: 42000,
          paymentForm: "F2",
          taxRatePercent: 5,
          status: "completed",
          paymentStatus: "pending",
          paymentDueDate: "2027-03-20",
        },
        {
          id: tripBId,
          tripNumber: tripNumberB,
          vehicleId,
          driverId,
          counterpartyId,
          origin: `T12-Пункт-А ${suffix}`,
          destination: `T12-Пункт-Б ${suffix}`,
          startDate: "2027-03-10",
          tripDays: 2,
          distanceLoadedKm: 650,
          cargoDescription: "Будматеріали",
          weightLoadedTons: 23,
          freightAmount: 30000,
          paymentForm: "F1",
          taxRatePercent: 20,
          status: "completed",
          paymentStatus: "paid",
          paidAt: "2027-03-12",
        },
      ],
    });
    await prisma.financialTransaction.createMany({
      data: [
        {
          date: "2027-03-05",
          type: "income",
          category: "freight",
          amountUah: 42000,
          paymentForm: "F2",
          status: "pending",
          description: `Фрахт, рейс ${tripNumberA}`,
          tripId: tripAId,
          vehicleId,
          driverId,
          counterpartyId,
        },
        {
          date: "2027-03-10",
          type: "income",
          category: "freight",
          amountUah: 30000,
          paymentForm: "F1",
          status: "completed",
          description: `Фрахт, рейс ${tripNumberB}`,
          tripId: tripBId,
          vehicleId,
          driverId,
          counterpartyId,
        },
        {
          date: "2027-03-12",
          type: "expense",
          category: "parking",
          amountUah: 1850,
          paymentForm: "F3",
          status: "completed",
          description: "Стоянка терміналу T12",
          vehicleId,
        },
      ],
    });
  });

  test.afterAll(async () => {
    await prisma.financialTransaction.deleteMany({
      where: {
        OR: [
          { tripId: { in: [tripAId, tripBId] } },
          { vehicleId },
          { driverId },
          { counterpartyId },
        ],
      },
    });
    await prisma.driverPayout.deleteMany({
      where: { OR: [{ tripId: { in: [tripAId, tripBId] } }, { driverId }] },
    });
    await prisma.maintenanceRecord.deleteMany({ where: { vehicleId } });
    await prisma.trip.deleteMany({ where: { id: { in: [tripAId, tripBId] } } });
    await prisma.vehicle.deleteMany({ where: { id: vehicleId } });
    await prisma.driver.deleteMany({ where: { id: driverId } });
    await prisma.counterparty.deleteMany({ where: { id: counterpartyId } });
    await prisma.$disconnect();
  });

  test("T12 (AC01): Дашборд показує точні KPI, розбивку Ф1/Ф2/Ф3 та останні рейси за період 2027-03", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await applyDashboardPeriod(page, "2027-03-01", "2027-03-31");

    await expect(page.getByTestId("dashboard-kpi-trips")).toContainText(
      "Загальний пробіг: 1 050 км",
    );
    await expect(page.getByTestId("dashboard-kpi-income")).toContainText(
      "30 000 ₴",
    );
    await expect(page.getByTestId("dashboard-kpi-receivables")).toContainText(
      "42 000 ₴",
    );
    await expect(page.getByTestId("dashboard-kpi-balance")).toContainText(
      "28 150 ₴",
    );

    await expect(page.getByTestId("dashboard-form-f1")).toContainText(
      "Отримано: 30 000 ₴",
    );
    await expect(page.getByTestId("dashboard-form-f2")).toContainText(
      "Дебіторка: 42 000 ₴",
    );
    await expect(page.getByTestId("dashboard-form-f3")).toContainText(
      "Витрати: 1 850 ₴",
    );

    await expect(
      page.getByRole("heading", { name: "Витрати по категоріях" }),
    ).toBeVisible();
    await expect(page.getByText("Стоянка")).toBeVisible();

    const rowA = page.getByRole("row", { name: new RegExp(tripNumberA) });
    const rowB = page.getByRole("row", { name: new RegExp(tripNumberB) });
    await expect(rowA).toBeVisible();
    await expect(rowB).toBeVisible();
    await expect(rowA).toContainText("Очікує оплати");
    await expect(rowB).toContainText("Оплачено");
  });

  test("T12 (AC09): Оплата фрахту переміщує 42 000 грн із дебіторки у фактичні надходження на дашборді", async ({
    page,
  }) => {
    await loginAsOwner(page);

    const markPaid = await page.request.post(`/api/trips/${tripAId}/mark-paid`, {
      data: { paidAt: "2027-03-20" },
    });
    expect(markPaid.ok()).toBeTruthy();

    await applyDashboardPeriod(page, "2027-03-01", "2027-03-31");

    await expect(page.getByTestId("dashboard-kpi-receivables")).toContainText(
      "0 ₴",
    );
    await expect(page.getByTestId("dashboard-kpi-income")).toContainText(
      "72 000 ₴",
    );
    await expect(page.getByTestId("dashboard-kpi-balance")).toContainText(
      "70 150 ₴",
    );
    await expect(
      page.getByRole("row", { name: new RegExp(tripNumberA) }),
    ).toContainText("Оплачено");
  });

  test("T12 (AC15): Порожній період показує Empty State зі швидкими діями, а «Скинути період» повертає дані", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await applyDashboardPeriod(page, "2025-01-01", "2025-01-31");

    await expect(
      page.getByText("За обраний період даних ще немає"),
    ).toBeVisible();
    await expect(page.getByTestId("dashboard-kpi-trips")).toContainText(
      "0 рейсів",
    );
    await expect(
      page.getByRole("button", { name: "+ Додати рейс" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "+ Додати витрату" }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Скинути період" }).click();
    await expect(page.getByLabel("Період на головній: від")).toHaveValue("");
    await expect(page.getByLabel("Період на головній: до")).toHaveValue("");
    await expect(
      page.getByRole("heading", {
        name: "Баланс за формами оплати (Ф1 • Ф2 • Ф3)",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("row", { name: new RegExp(tripNumberA) }),
    ).toBeVisible();
  });

  test("T12: Неіснуючі рейс, ТЗ та водій відкривають 404-сторінки з поверненням до реєстру", async ({
    page,
  }) => {
    await loginAsOwner(page);

    await page.goto("/trips/definitely-missing-trip-404");
    await expect(
      page.getByRole("heading", { name: "Рейс не знайдено" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Повернутися до реєстру рейсів" }),
    ).toBeVisible();

    await page.goto("/fleet/definitely-missing-vehicle-404");
    await expect(
      page.getByRole("heading", { name: "Транспортний засіб не знайдено" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Повернутися до парку" }),
    ).toBeVisible();

    await page.goto("/drivers/definitely-missing-driver-404");
    await expect(
      page.getByRole("heading", { name: "Водія не знайдено" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Повернутися до списку водіїв" }),
    ).toBeVisible();

    await page.goto("/this-page-does-not-exist");
    await expect(
      page.getByRole("heading", { name: "Такої сторінки не існує" }),
    ).toBeVisible();
  });

  test("T12: Швидка дія «Додати витрату» на головній створює операцію та оновлює KPI", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await applyDashboardPeriod(page, "2027-03-01", "2027-03-31");
    await expect(page.getByTestId("dashboard-kpi-income")).toContainText(
      "72 000 ₴",
    );

    await page
      .locator("header")
      .getByRole("button", { name: "Додати витрату" })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "Додати фінансову операцію" }),
    ).toBeVisible();

    await dialog.getByLabel("Категорія витрати").selectOption("parking");
    await dialog.getByLabel("Сума витрати, грн").fill("400");
    await dialog.getByLabel("Дата операції").fill("2027-03-14");
    await dialog.getByLabel("Опис витрати").fill("Мийка тягача T12");
    await dialog.getByLabel("Тягач (необов'язково)").selectOption(vehicleId);
    await dialog.getByRole("button", { name: "Додати операцію" }).click();

    await expect(
      page.getByText("Операцію додано до фінансового журналу").last(),
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await expect(page.getByTestId("dashboard-form-f3")).toContainText(
      "Витрати: 2 250 ₴",
    );
    await expect(page.getByTestId("dashboard-kpi-balance")).toContainText(
      "69 750 ₴",
    );
    await expect(
      page.getByText("Операційні витрати: 2 250 ₴"),
    ).toBeVisible();
  });
});
