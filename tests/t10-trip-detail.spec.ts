import { expect, test, type Page } from "@playwright/test";
import { prisma } from "../src/lib/prisma";
import { addDaysToIsoDate, isoDateTodayKyiv } from "../src/lib/dates";
import { isoToUaDate } from "../src/lib/formatters";

// Фікстура живого рейса: виїзд відносний, щоб борг завше показував «Очікує».
const startIso = addDaysToIsoDate(isoDateTodayKyiv(), -5);
const endIso = addDaysToIsoDate(startIso, 1);
const paidIso = addDaysToIsoDate(startIso, 4);

const OWNER_PASSWORD = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";

async function loginAsOwner(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Пароль власника").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
}

test.describe("T10: Картка детального аудиту рейса (/trips/:id)", () => {
  test.describe.configure({ mode: "serial" });

  const suffix = String(Date.now()).slice(-6);
  const vehicleId = `t10-veh-${suffix}`;
  const driverId = `t10-drv-${suffix}`;
  const counterpartyId = `t10-cnt-${suffix}`;
  const plateNumber = `T10 ${suffix}`;

  test.beforeAll(async () => {
    await prisma.vehicle.create({
      data: {
        id: vehicleId,
        plateNumber,
        brand: "DAF",
        model: "XF 105",
        year: 2018,
        vin: `T10VIN${suffix}0`,
        currentOdometerKm: 500000,
        fuelNormPer100Km: 32,
        status: "active",
      },
    });
    await prisma.driver.create({
      data: {
        id: driverId,
        fullName: `Тестовий Водій T10 ${suffix}`,
        phone: "+380671112299",
        salaryScheme: "percent_freight",
        salaryRate: 10,
        perDiemRateUah: 500,
        status: "available",
      },
    });
    await prisma.counterparty.create({
      data: {
        id: counterpartyId,
        name: `Тестовий Замовник T10 ${suffix}`,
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
        OR: [{ tripId: { in: tripIds } }, { vehicleId }],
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

  async function createFixtureTrip(page: Page) {
    await page.goto("/trips");
    await page.getByRole("button", { name: "Додати рейс" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "Додати рейс" })
    ).toBeVisible();

    await dialog.getByLabel("Транспортний засіб").selectOption(vehicleId);
    await dialog.getByLabel("Водій").selectOption(driverId);
    await dialog.getByLabel("Замовник").selectOption(counterpartyId);
    await expect(dialog.getByLabel("Форма оплати")).toHaveValue("F2");
    await dialog.getByLabel("Точка А (звідки)").fill("Суми");
    await dialog.getByLabel("Точка Б (куди)").fill("Херсон");
    await dialog.getByLabel("Дата виїзду").fill(startIso);
    await dialog.getByLabel("Дата повернення").fill(endIso);
    await dialog.getByLabel("Днів у відрядженні").fill("2");
    await dialog.getByLabel("Кілометраж з вантажем").fill("540");
    await dialog.getByLabel("Опис вантажу").fill("Пшениця, 22,5 т");
    await dialog.getByLabel("Завантажено (т)").fill("22.5");
    await dialog.getByLabel("Фрахт (ціна доставки)").fill("42000");

    await dialog.getByRole("button", { name: "Додати витрату" }).click();
    await dialog.getByLabel("Сума витрати 1").fill("5000");
    await dialog.getByLabel("Літри пального 1").fill("90");
    await dialog.getByLabel("Заправка на АЗС 1").fill("WOG");

    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();
    await expect(page.getByText("Рейс успішно збережено")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    return prisma.trip.findFirstOrThrow({ where: { vehicleId } });
  }

  async function openDetailPage(page: Page) {
    await page.goto("/trips");
    await page.getByLabel("Фільтр тягача").selectOption(vehicleId);
    const trip = await prisma.trip.findFirstOrThrow({
      where: { vehicleId },
    });
    await page.getByRole("link", { name: trip.tripNumber }).click();
    await expect(
      page.getByRole("heading", { name: `Рейс ${trip.tripNumber}` })
    ).toBeVisible();
    return trip;
  }

  test("T10 (AC08): Нестача тоннажу −0,8 т і ремонт у дорозі 1 850 грн перераховують маржу та відображаються у картці ТЗ", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await createFixtureTrip(page);
    const trip = await openDetailPage(page);

    // Крок 1: чистий прибуток до нестачі й ремонту
    // 42 000 − 2 100 (Ф2 5%) − (5 000 ПММ + 4 200 ЗП + 1 000 добові) = 29 700
    await expect(page.getByTestId("trip-net-profit")).toHaveText("29 700 ₴");
    await expect(
      page.getByTestId("trip-payment-status")
    ).toContainText("Очікує");

    // Крок 2: редагування тоннажу — нестача −0,8 т (−3,56%) з коментарем
    await page.getByRole("button", { name: "Редагувати рейс" }).click();
    const editDialog = page.getByRole("dialog");
    await expect(
      editDialog.getByRole("heading", { name: /Редагувати рейс/ })
    ).toBeVisible();
    await editDialog.getByLabel("Вивантажено (т)").fill("21.7");
    await editDialog
      .getByLabel("Причина нестачі вантажу")
      .fill("Нестача на вагах терміналу");
    await editDialog.getByRole("button", { name: "Зберегти зміни" }).click();
    await expect(page.getByText("Зміни рейсу збережено")).toBeVisible();

    const weightBadge = page.getByTestId("trip-weight-diff-badge");
    await expect(weightBadge).toBeVisible();
    await expect(weightBadge).toContainText("Нестача -0,8 т");
    await expect(weightBadge).toContainText("-3,56%");
    await expect(weightBadge).toContainText("Нестача на вагах терміналу");

    const stored = await prisma.trip.findUniqueOrThrow({
      where: { id: trip.id },
    });
    expect(stored.weightDiffTons).toBe(-0.8);
    expect(stored.netProfitUah).toBe(29700);
    const beforeRepair = stored.netProfitUah;

    // Крок 3: ремонт у дорозі — запчастини 650 + роботи 1 200 (Ф3)
    await page.getByRole("button", { name: "Додати витрату" }).first().click();
    const expenseDialog = page.getByRole("dialog");
    await expect(
      expenseDialog.getByRole("heading", { name: /Додати витрату/ })
    ).toBeVisible();
    await expenseDialog
      .getByLabel("Категорія витрати")
      .selectOption("repair");
    await expenseDialog
      .getByLabel("Опис поломки та робіт")
      .fill("Заміна турбіни на трасі");
    await expenseDialog.getByLabel("Назва СТО").fill("СТО «Дорожник»");
    await expenseDialog.getByLabel("Запчастини (₴)").fill("650");
    await expenseDialog.getByLabel("Роботи СТО (₴)").fill("1200");
    await expenseDialog.getByLabel("Форма оплати").selectOption("F3");
    await expect(expenseDialog.getByTestId("trip-expense-repair-total")).toHaveText(
      "1 850 ₴"
    );
    await expenseDialog
      .getByRole("button", { name: "Зберегти витрату" })
      .click();

    await expect(
      page.getByText(/Ремонт у дорозі \(1 850 ₴\) додано/)
    ).toBeVisible();
    await expect(page.getByTestId("trip-net-profit")).toHaveText("27 850 ₴");

    const afterRepair = await prisma.trip.findUniqueOrThrow({
      where: { id: trip.id },
    });
    expect(afterRepair.totalExpensesUah).toBe(10200 + 1850);
    expect(afterRepair.netProfitUah).toBe(beforeRepair - 1850);

    const maintenance = await prisma.maintenanceRecord.findFirstOrThrow({
      where: { tripId: trip.id },
    });
    expect(maintenance).toMatchObject({
      vehicleId,
      serviceType: "repair",
      description: "Заміна турбіни на трасі",
      partsCostUah: 650,
      laborCostUah: 1200,
      totalCostUah: 1850,
      paymentForm: "F3",
    });
    const repairTransaction =
      await prisma.financialTransaction.findFirstOrThrow({
        where: { maintenanceRecordId: maintenance.id },
      });
    expect(repairTransaction).toMatchObject({
      tripId: trip.id,
      category: "repair",
      amountUah: 1850,
      paymentForm: "F3",
      status: "completed",
    });

    // Таблиця витрат рейса показує ремонт з поділом на запчастини/роботи
    const expensesTable = page
      .locator("section")
      .filter({ hasText: "Витрати рейсу" });
    await expect(expensesTable).toContainText("Ремонт у дорозі");
    await expect(expensesTable).toContainText("Заміна турбіни на трасі");
    await expect(expensesTable).toContainText("Запчастини: 650 ₴");
    await expect(expensesTable).toContainText("Роботи: 1 200 ₴");

    // Крок 4: ремонт з'являється у журналі ремонтів ТЗ
    await page.goto(`/fleet/${vehicleId}`);
    await expect(
      page.getByRole("heading", { name: /Картка транспортного засобу|DAF/ })
    ).toBeVisible();
    const maintTable = page
      .locator("section")
      .filter({ hasText: "Журнал ремонтів та ТО" });
    await expect(maintTable).toContainText("Заміна турбіни на трасі");
    await expect(maintTable).toContainText("Ремонт");
    await expect(maintTable).toContainText("1 850 ₴");
  });

  test("T10 (AC09): «Позначити як оплачений» переводить фрахт у фактичні надходження", async ({
    page,
  }) => {
    await loginAsOwner(page);
    const trip = await openDetailPage(page);

    await page.getByRole("button", { name: "Позначити як оплачений" }).click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "Позначити рейс як оплачений" })
    ).toBeVisible();
    await dialog.getByLabel("Дата оплати").fill(paidIso);
    await dialog.getByRole("button", { name: "Підтвердити оплату" }).click();

    await expect(
      page.getByText(`Оплату рейсу ${trip.tripNumber} підтверджено`)
    ).toBeVisible();
    await expect(page.getByTestId("trip-payment-status")).toContainText(
      "Оплачено"
    );
    await expect(page.getByText("Дата оплати")).toBeVisible();
    await expect(page.getByText(isoToUaDate(paidIso))).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Позначити як оплачений" })
    ).toHaveCount(0);

    const stored = await prisma.trip.findUniqueOrThrow({
      where: { id: trip.id },
    });
    expect(stored).toMatchObject({ paymentStatus: "paid", paidAt: paidIso });
    const income = await prisma.financialTransaction.findFirstOrThrow({
      where: { tripId: trip.id, type: "income" },
    });
    expect(income).toMatchObject({ category: "freight", status: "completed" });
    expect(income.amountUah).toBe(42000);

    // У реєстрі: оплачений статус і КПІ «Отримано» = 42 000 ₴
    await page.goto("/trips");
    await page.getByLabel("Фільтр тягача").selectOption(vehicleId);
    const row = page.getByRole("row", { name: /Суми → Херсон/ });
    await expect(row.getByText("Оплачено")).toBeVisible();
    await expect(
      page.locator("div.rounded-2xl").filter({ hasText: /^Отримано/ })
    ).toContainText("42 000 ₴");
    await expect(
      page.locator("div.rounded-2xl").filter({ hasText: /^Дебіторка/ })
    ).toContainText("0 ₴");
  });

  test("T10: Ремонт у дорозі з нульовою сумою блокується валідацією", async ({
    page,
  }) => {
    await loginAsOwner(page);
    const trip = await openDetailPage(page);
    const beforeRecords = await prisma.maintenanceRecord.count({
      where: { tripId: trip.id },
    });
    const beforeRepairTransactions = await prisma.financialTransaction.count({
      where: { tripId: trip.id, category: "repair" },
    });

    await page.getByRole("button", { name: "Додати витрату" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Категорія витрати").selectOption("repair");
    await dialog.getByLabel("Опис поломки та робіт").fill("Порожній ремонт");
    await dialog.getByLabel("Запчастини (₴)").fill("0");
    await dialog.getByLabel("Роботи СТО (₴)").fill("0");
    await dialog.getByRole("button", { name: "Зберегти витрату" }).click();

    await expect(
      dialog.getByText("Вкажіть вартість запчастин або робіт")
    ).toBeVisible();
    await expect(dialog).toBeVisible();

    expect(
      await prisma.maintenanceRecord.count({ where: { tripId: trip.id } })
    ).toBe(beforeRecords);
    expect(
      await prisma.financialTransaction.count({
        where: { tripId: trip.id, category: "repair" },
      })
    ).toBe(beforeRepairTransactions);
  });
});
