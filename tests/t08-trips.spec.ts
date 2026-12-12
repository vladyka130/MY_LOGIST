import { expect, test, type Page } from "@playwright/test";
import { prisma } from "../src/lib/prisma";
import { addDaysToIsoDate, isoDateTodayKyiv } from "../src/lib/dates";

const OWNER_PASSWORD = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";

async function loginAsOwner(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Пароль власника").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
}

test.describe("T08: Модуль «Рейси» (/trips), авторозрахунок фінансів", () => {
  test.describe.configure({ mode: "serial" });

  const suffix = String(Date.now()).slice(-6);
  const vehicleId = `t08-veh-${suffix}`;
  const archivedVehicleId = `t08-veh-arch-${suffix}`;
  const driverId = `t08-drv-${suffix}`;
  const counterpartyId = `t08-cnt-${suffix}`;
  const plateNumber = `T08 ${suffix}`;

  test.beforeAll(async () => {
    await prisma.vehicle.createMany({
      data: [
        {
          id: vehicleId,
          plateNumber,
          brand: "Volvo",
          model: "FH 500",
          year: 2020,
          vin: `T08VIN${suffix}A`,
          currentOdometerKm: 100000,
          fuelNormPer100Km: 32,
          status: "active",
        },
        {
          id: archivedVehicleId,
          plateNumber: `T08A ${suffix}`,
          brand: "MAN",
          model: "TGX",
          year: 2010,
          vin: `T08VIN${suffix}B`,
          currentOdometerKm: 900000,
          fuelNormPer100Km: 34,
          status: "active",
          isArchived: true,
        },
      ],
    });
    await prisma.driver.create({
      data: {
        id: driverId,
        fullName: `Тестовий Водій T08 ${suffix}`,
        phone: "+380671112288",
        salaryScheme: "percent_freight",
        salaryRate: 10,
        perDiemRateUah: 500,
        status: "available",
      },
    });
    await prisma.counterparty.create({
      data: {
        id: counterpartyId,
        name: `Тестовий Замовник T08 ${suffix}`,
        defaultPaymentForm: "F1",
        paymentTermsDays: 10,
      },
    });
  });

  test.afterAll(async () => {
    const trips = await prisma.trip.findMany({
      where: { vehicleId: { in: [vehicleId, archivedVehicleId] } },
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
      where: { id: { in: [vehicleId, archivedVehicleId] } },
    });
    await prisma.driver.deleteMany({ where: { id: driverId } });
    await prisma.counterparty.deleteMany({ where: { id: counterpartyId } });
    await prisma.$disconnect();
  });

  async function openCreateModal(page: Page) {
    await page.getByRole("button", { name: "Додати рейс" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "Додати рейс" }),
    ).toBeVisible();
    return dialog;
  }

  test("T08 (AC02, AC08): Створення рейсу — живий розрахунок, нестача тоннажу, одометр і записи у БД", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/trips");
    await expect(
      page.getByRole("heading", { name: "Модуль «Рейси»" }),
    ).toBeVisible();

    // Дати прив'язані до «сьогодні»: заборгованість рейса має лишатися в
    // стані «Очікує», а не перетворюватися на «Прострочено» довільною датою.
    const startIso = addDaysToIsoDate(isoDateTodayKyiv(), -5);
    const endIso = addDaysToIsoDate(startIso, 2);
    const dialog = await openCreateModal(page);
    await dialog.getByLabel("Транспортний засіб").selectOption(vehicleId);
    await dialog.getByLabel("Водій").selectOption(driverId);
    await dialog.getByLabel("Замовник").selectOption(counterpartyId);
    await expect(dialog.getByLabel("Форма оплати")).toHaveValue("F1");
    await dialog.getByLabel("Точка А (звідки)").fill("Київ");
    await dialog.getByLabel("Точка Б (куди)").fill("Львів");
    await dialog.getByLabel("Дата виїзду").fill(startIso);
    await dialog.getByLabel("Дата повернення").fill(endIso);
    await dialog.getByLabel("Днів у відрядженні").fill("3");
    await dialog.getByLabel("Кілометраж з вантажем").fill("400");
    await dialog.getByLabel("Кілометраж порожняком").fill("80");
    await dialog.getByLabel("Опис вантажу").fill("Соняшникова олія");
    await dialog.getByLabel("Завантажено (т)").fill("20");
    await dialog.getByLabel("Вивантажено (т)").fill("19.5");
    await dialog
      .getByLabel("Причина нестачі вантажу")
      .fill("Розхід при перевезенні");
    await dialog.getByLabel("Фрахт (ціна доставки)").fill("50000");

    await dialog.getByRole("button", { name: "Додати витрату" }).click();
    await dialog.getByLabel("Сума витрати 1").fill("6000");
    await dialog.getByLabel("Літри пального 1").fill("200");
    await dialog.getByLabel("Заправка на АЗС 1").fill("WOG");
    await dialog.getByRole("button", { name: "Додати витрату" }).click();
    await dialog.getByLabel("Категорія витрати 2").selectOption("parking");
    await dialog.getByLabel("Сума витрати 2").fill("200");

    await expect(dialog.getByTestId("trip-preview-net-profit")).toHaveText(
      "27 300 ₴",
    );
    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();

    await expect(page.getByText("Рейс успішно збережено")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByLabel("Фільтр тягача").selectOption(vehicleId);
    const row = page.getByRole("row", { name: /Київ → Львів/ });
    await expect(row).toBeVisible();
    await expect(row.getByText("Нестача -0,5 т")).toBeVisible();
    await expect(row.getByText("27 300 ₴")).toBeVisible();
    await expect(row.getByText("Ф1", { exact: true })).toBeVisible();
    await expect(row.getByText("Завершено")).toBeVisible();
    await expect(row.getByText("Очікує", { exact: true })).toBeVisible();
    await expect(
      page.locator("div.rounded-2xl").filter({ hasText: /^Дебіторка/ }),
    ).toContainText("50 000 ₴");

    const trip = await prisma.trip.findFirstOrThrow({
      where: { vehicleId },
      include: { financialTransactions: true, driverPayouts: true },
    });
    expect(trip.tripNumber).toMatch(/^TR-2026-\d{4}$/);
    expect(trip.paymentDueDate).toBe(addDaysToIsoDate(endIso, 10));
    expect(trip.paymentStatus).toBe("pending");
    expect(trip.taxRatePercent).toBe(20);
    expect(trip.weightDiffTons).toBe(-0.5);
    expect(trip.netProfitUah).toBe(27300);
    expect(trip.financialTransactions).toHaveLength(3);
    expect(
      trip.financialTransactions.find((tx) => tx.type === "income"),
    ).toMatchObject({ amountUah: 50000, status: "pending" });
    expect(
      trip.financialTransactions.filter((tx) => tx.type === "expense"),
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ category: "fuel", amountUah: 6000 }),
        expect.objectContaining({ category: "parking", amountUah: 200 }),
      ]),
    );
    expect(trip.driverPayouts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          payoutType: "salary",
          amountUah: 5000,
          isPaid: false,
        }),
        expect.objectContaining({
          payoutType: "per_diem",
          amountUah: 1500,
          isPaid: false,
        }),
      ]),
    );

    const vehicle = await prisma.vehicle.findUniqueOrThrow({
      where: { id: vehicleId },
    });
    expect(vehicle.currentOdometerKm).toBe(100480);
  });

  test("T08 (AC10): Валідація форми рейсу — повідомлення полів, збереження введеного, нічого не записується", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/trips");
    const tripsBefore = await prisma.trip.count({ where: { vehicleId } });

    const dialog = await openCreateModal(page);
    await dialog.getByLabel("Опис вантажу").fill("x");
    await dialog.getByLabel("Дата виїзду").fill("2026-12-05");
    await dialog.getByLabel("Дата повернення").fill("2026-12-01");
    await dialog.getByLabel("Кілометраж з вантажем").fill("0");
    await dialog.getByLabel("Фрахт (ціна доставки)").fill("0");
    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();

    await expect(
      dialog
        .getByRole("alert")
        .filter({ hasText: "Перевірте коректність заповнення рейсу" }),
    ).toBeVisible();
    await expect(
      dialog.getByText("Кілометраж має бути більшим за 0"),
    ).toBeVisible();
    await expect(
      dialog.getByText("Ціна доставки має бути більшою за 0"),
    ).toBeVisible();
    await expect(
      dialog.getByText("Оберіть форму оплати: Ф1, Ф2 або Ф3"),
    ).toBeVisible();
    await expect(dialog.locator("#trip-vehicleId-error")).toBeVisible();
    await expect(dialog.locator("#trip-driverId-error")).toBeVisible();

    await expect(dialog.getByLabel("Опис вантажу")).toHaveValue("x");
    await expect(dialog.getByLabel("Кілометраж з вантажем")).toHaveValue("0");
    await expect(dialog.getByLabel("Фрахт (ціна доставки)")).toHaveValue("0");
    await expect(dialog.getByLabel("Дата виїзду")).toHaveValue("2026-12-05");
    await expect(page.getByRole("dialog")).toBeVisible();

    // Міжпольове правило: всі поля коректні, крім дат
    await dialog.getByLabel("Транспортний засіб").selectOption(vehicleId);
    await dialog.getByLabel("Водій").selectOption(driverId);
    await dialog.getByLabel("Замовник").selectOption(counterpartyId);
    await dialog.getByLabel("Точка А (звідки)").fill("Київ");
    await dialog.getByLabel("Точка Б (куди)").fill("Одеса");
    await dialog.getByLabel("Кілометраж з вантажем").fill("300");
    await dialog.getByLabel("Опис вантажу").fill("Пшениця");
    await dialog.getByLabel("Завантажено (т)").fill("20");
    await dialog.getByLabel("Фрахт (ціна доставки)").fill("10000");
    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();
    await expect(
      dialog.getByText("Дата повернення не може бути раніше за дату виїзду"),
    ).toBeVisible();
    await expect(
      dialog.getByText("Кілометраж має бути більшим за 0"),
    ).toHaveCount(0);
    await expect
      .poll(() => prisma.trip.count({ where: { vehicleId } }))
      .toBe(tripsBefore);

    await dialog.getByRole("button", { name: "Скасувати" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("T08 (AC15): Збитковий рейс — від'ємний прибуток не обрізається, позначка «Збитковий рейс», порожній стан фільтра", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/trips");

    const dialog = await openCreateModal(page);
    await dialog.getByLabel("Транспортний засіб").selectOption(vehicleId);
    await dialog.getByLabel("Водій").selectOption(driverId);
    await dialog.getByLabel("Замовник").selectOption(counterpartyId);
    await dialog.getByLabel("Точка А (звідки)").fill("Житомир");
    await dialog.getByLabel("Точка Б (куди)").fill("Рівне");
    await dialog.getByLabel("Дата виїзду").fill("2026-12-04");
    await dialog.getByLabel("Днів у відрядженні").fill("1");
    await dialog.getByLabel("Кілометраж з вантажем").fill("100");
    await dialog.getByLabel("Опис вантажу").fill("Будматеріали");
    await dialog.getByLabel("Завантажено (т)").fill("10");
    await dialog.getByLabel("Фрахт (ціна доставки)").fill("5000");
    await dialog.getByRole("button", { name: "Додати витрату" }).click();
    await dialog.getByLabel("Сума витрати 1").fill("8000");

    await expect(dialog.getByTestId("trip-preview-net-profit")).toHaveText(
      "−5 000 ₴",
    );
    await expect(dialog.getByText("Збитковий рейс")).toBeVisible();
    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();
    await expect(page.getByText("Рейс успішно збережено")).toBeVisible();

    await page.getByLabel("Фільтр тягача").selectOption(vehicleId);
    const row = page.getByRole("row", { name: /Житомир → Рівне/ });
    await expect(row.getByText("−5 000 ₴")).toBeVisible();
    await expect(row.getByText("Збитковий рейс")).toBeVisible();

    const trip = await prisma.trip.findFirstOrThrow({
      where: { origin: "Житомир", vehicleId },
    });
    expect(trip.netProfitUah).toBe(-5000);

    await page.getByLabel("Пошук рейсів").fill("Такого рейсу не існує 000");
    await expect(
      page.getByText("За обраними фільтрами рейсів не знайдено"),
    ).toBeVisible({ timeout: 10000 });
    await page.getByRole("button", { name: "Скинути фільтри" }).first().click();
    await expect(page.getByRole("row", { name: /Київ → Львів/ })).toBeVisible();
  });

  test("T08 (AC13): Архівний тягач не пропонується для нового рейса; редагування рейсу оновлює фінанси", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/trips");

    const dialog = await openCreateModal(page);
    const vehicleOptions = await dialog
      .getByLabel("Транспортний засіб")
      .locator("option")
      .allTextContents();
    expect(
      vehicleOptions.some((text) => text.startsWith(`${plateNumber} —`)),
    ).toBe(true);
    expect(
      vehicleOptions.some((text) => text.startsWith(`T08A ${suffix} —`)),
    ).toBe(false);
    await dialog.getByRole("button", { name: "Скасувати" }).click();

    await page.getByLabel("Фільтр тягача").selectOption(vehicleId);
    const tripBefore = await prisma.trip.findFirstOrThrow({
      where: { origin: "Київ", vehicleId },
    });
    const row = page.getByRole("row", { name: /Київ → Львів/ });
    await row.getByRole("button", { name: "Редагувати" }).click();

    const editDialog = page.getByRole("dialog");
    await expect(
      editDialog.getByRole("heading", {
        name: `Редагувати рейс ${tripBefore.tripNumber}`,
      }),
    ).toBeVisible();
    await expect(editDialog.getByLabel("Опис вантажу")).toHaveValue(
      "Соняшникова олія",
    );
    await expect(editDialog.locator("#trip-paymentForm")).toHaveValue("F1");
    await editDialog.getByLabel("Фрахт (ціна доставки)").fill("60000");
    await expect(editDialog.getByTestId("trip-preview-net-profit")).toHaveText(
      "34 300 ₴",
    );
    await editDialog.getByRole("button", { name: "Зберегти зміни" }).click();

    await expect(page.getByText("Зміни рейсу збережено")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(row.getByText("34 300 ₴")).toBeVisible();

    const tripAfter = await prisma.trip.findFirstOrThrow({
      where: { origin: "Київ", vehicleId },
    });
    expect(tripAfter.tripNumber).toBe(tripBefore.tripNumber);
    expect(tripAfter.netProfitUah).toBe(34300);
    const income = await prisma.financialTransaction.findFirstOrThrow({
      where: { tripId: tripAfter.id, type: "income" },
    });
    expect(income.amountUah).toBe(60000);
    const salary = await prisma.driverPayout.findFirstOrThrow({
      where: { tripId: tripAfter.id, payoutType: "salary" },
    });
    expect(salary.amountUah).toBe(6000);
  });
});
