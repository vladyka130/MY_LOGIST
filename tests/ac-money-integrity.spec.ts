import { expect, test, type Locator, type Page } from "@playwright/test";
import { prisma } from "../src/lib/prisma";

/**
 * Регрес Етапу 1 «цілісність грошей»: підсумки рейса з реєстру «Фінанси»,
 * дата витрати рейса, сума з комою та виплата залишку в межах періоду.
 */
const OWNER_PASSWORD = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";

const suffix = String(Date.now()).slice(-6);
const fuelVehicleId = `mi-veh-a-${suffix}`;
const editVehicleId = `mi-veh-b-${suffix}`;
const driverId = `mi-drv-${suffix}`;
const settleDriverId = `mi-drv2-${suffix}`;
const counterpartyId = `mi-cnt-${suffix}`;

async function loginAsOwner(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Пароль власника").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
}

test.describe("Цілісність грошей (регрес Етап 1): AC04 / AC08 / AC10 / AC11", () => {
  test.describe.configure({ mode: "serial" });

  const vehicleIds = [fuelVehicleId, editVehicleId];
  const driverIds = [driverId, settleDriverId];
  let tripId: string | null = null;
  let datedTripId: string | null = null;

  test.beforeAll(async () => {
    await prisma.vehicle.createMany({
      data: vehicleIds.map((id, index) => ({
        id,
        plateNumber: `MI ${suffix}-${index}`,
        brand: "DAF",
        model: "XF 105",
        year: 2018,
        vin: `MIVIN${suffix}${index}000001`,
        currentOdometerKm: 500000,
        fuelNormPer100Km: 32,
        status: "active",
      })),
    });
    await prisma.driver.createMany({
      data: [
        {
          id: driverId,
          fullName: `Регрес Водій ${suffix}`,
          phone: "+380670000001",
          salaryScheme: "percent_freight",
          salaryRate: 10,
          perDiemRateUah: 500,
          status: "available",
        },
        {
          id: settleDriverId,
          fullName: `Період Водій ${suffix}`,
          phone: "+380670000002",
          salaryScheme: "fixed_trip",
          salaryRate: 0,
          perDiemRateUah: 0,
          status: "available",
        },
      ],
    });
    await prisma.counterparty.create({
      data: {
        id: counterpartyId,
        name: `Регрес Замовник ${suffix}`,
        defaultPaymentForm: "F2",
        paymentTermsDays: 10,
      },
    });
    await prisma.driverPayout.createMany({
      data: [
        {
          id: `mi-po-oct-${suffix}`,
          driverId: settleDriverId,
          date: "2026-10-05",
          payoutType: "salary",
          amountUah: 4000,
          paymentForm: "F3",
          isPaid: false,
        },
        {
          id: `mi-po-oct2-${suffix}`,
          driverId: settleDriverId,
          date: "2026-10-20",
          payoutType: "per_diem",
          amountUah: 1500,
          paymentForm: "F3",
          isPaid: false,
        },
        {
          id: `mi-po-dec-${suffix}`,
          driverId: settleDriverId,
          date: "2026-12-05",
          payoutType: "bonus",
          amountUah: 2000,
          paymentForm: "F3",
          isPaid: false,
        },
      ],
    });
  });

  test.afterAll(async () => {
    const tripIds = [tripId, datedTripId].filter((id): id is string => Boolean(id));
    await prisma.financialTransaction.deleteMany({
      where: {
        OR: [
          { tripId: { in: tripIds } },
          { vehicleId: { in: vehicleIds } },
          { driverId: { in: driverIds } },
        ],
      },
    });
    await prisma.driverPayout.deleteMany({ where: { driverId: { in: driverIds } } });
    await prisma.maintenanceRecord.deleteMany({ where: { vehicleId: { in: vehicleIds } } });
    await prisma.trip.deleteMany({ where: { OR: [{ id: { in: tripIds } }, { vehicleId: { in: vehicleIds } }] } });
    await prisma.vehicle.deleteMany({ where: { id: { in: vehicleIds } } });
    await prisma.driver.deleteMany({ where: { id: { in: driverIds } } });
    await prisma.counterparty.deleteMany({ where: { id: counterpartyId } });
    await prisma.$disconnect();
  });

  async function fillTripBasics(
    dialog: Locator,
    options: { vehicleId: string; from: string; to: string; startDate: string; endDate: string }
  ) {
    await dialog.getByLabel("Транспортний засіб").selectOption(options.vehicleId);
    await dialog.getByLabel("Водій").selectOption(driverId);
    await dialog.getByLabel("Замовник").selectOption(counterpartyId);
    await dialog.getByLabel("Точка А (звідки)").fill(options.from);
    await dialog.getByLabel("Точка Б (куди)").fill(options.to);
    await dialog.getByLabel("Дата виїзду").fill(options.startDate);
    await dialog.getByLabel("Дата повернення").fill(options.endDate);
    await dialog.getByLabel("Днів у відрядженні").fill("2");
    await dialog.getByLabel("Кілометраж з вантажем").fill("540");
    await dialog.getByLabel("Опис вантажу").fill("Пшениця, 22,5 т");
    await dialog.getByLabel("Завантажено (т)").fill("22.5");
    await dialog.getByLabel("Фрахт (ціна доставки)").fill("42000");
  }

  async function submitTripEdit(page: Page, dialog: Locator) {
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === "PATCH" &&
        response.url().includes("/api/trips/")
    );
    await dialog.getByRole("button", { name: "Зберегти зміни" }).click();
    expect((await saved).status()).toBe(200);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }

  test("AC08 (E2E): ремонт у дорозі лишається в підсумках після редагування рейса", async ({
    page,
  }) => {
    await loginAsOwner(page);

    await page.goto("/trips");
    await page.getByRole("button", { name: "Додати рейс" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Додати рейс" })).toBeVisible();
    await fillTripBasics(dialog, {
      vehicleId: fuelVehicleId,
      from: "Суми",
      to: "Херсон",
      startDate: "2026-11-20",
      endDate: "2026-11-22",
    });
    await dialog.getByRole("button", { name: "Додати витрату" }).click();
    await dialog.getByLabel("Сума витрати 1").fill("5000");
    await dialog.getByLabel("Літри пального 1").fill("90");
    await dialog.getByLabel("Заправка на АЗС 1").fill("WOG");
    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();
    await expect(page.getByText("Рейс успішно збережено")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const created = await prisma.trip.findFirstOrThrow({ where: { vehicleId: fuelVehicleId } });
    tripId = created.id;
    await page.goto(`/trips/${tripId}`);
    await expect(page.getByTestId("trip-net-profit")).toBeVisible();

    // 42 000 − 2 100 (Ф2 5%) − (5 000 ПММ + 4 200 ЗП + 1 000 добові) = 29 700
    await expect(page.getByTestId("trip-net-profit")).toHaveText("29 700 ₴");

    await page.getByRole("button", { name: "Додати витрату" }).first().click();
    const expenseDialog = page.getByRole("dialog");
    await expenseDialog.getByLabel("Категорія витрати").selectOption("repair");
    await expenseDialog
      .getByLabel("Опис поломки та робіт")
      .fill("Заміна гальмівних колодок");
    await expenseDialog.getByLabel("Запчастини (₴)").fill("650");
    await expenseDialog.getByLabel("Роботи СТО (₴)").fill("1200");
    await expenseDialog.getByLabel("Форма оплати").selectOption("F3");
    await expenseDialog.getByRole("button", { name: "Зберегти витрату" }).click();
    await expect(page.getByTestId("trip-net-profit")).toHaveText("27 850 ₴");

    // редагування форми рейса не повинно «з'їсти» ремонт із підсумків
    await page.getByRole("button", { name: "Редагувати рейс" }).click();
    const editDialog = page.getByRole("dialog");
    await editDialog.getByLabel("Опис вантажу").fill("Пшениця, 22,4 т");
    await submitTripEdit(page, editDialog);
    await expect(page.getByText("Зміни рейсу збережено")).toBeVisible();

    await expect(page.getByTestId("trip-net-profit")).toHaveText("27 850 ₴");

    const stored = await prisma.trip.findUniqueOrThrow({ where: { id: tripId } });
    expect(stored).toMatchObject({ totalExpensesUah: 12050, netProfitUah: 27850 });

    // журнал рейса: 5 000 ПММ + 1 850 ремонт
    const journal = await prisma.financialTransaction.aggregate({
      _sum: { amountUah: true },
      where: { tripId, type: "expense" },
    });
    expect(journal._sum.amountUah).toBe(6850);
  });

  test("AC11 (E2E): дата витрати рейса лишається за записом і змінюється лише явно", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/trips");
    await page.getByRole("button", { name: "Додати рейс" }).first().click();
    const dialog = page.getByRole("dialog");
    await fillTripBasics(dialog, {
      vehicleId: editVehicleId,
      from: "Вінниця",
      to: "Одеса",
      startDate: "2026-11-10",
      endDate: "2026-11-12",
    });
    await dialog.getByRole("button", { name: "Додати витрату" }).click();
    await dialog.getByLabel("Дата витрати 1").fill("2026-11-08");
    await dialog.getByLabel("Сума витрати 1").fill("4800");
    await dialog.getByLabel("Літри пального 1").fill("96");
    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();
    await expect(page.getByText("Рейс успішно збережено")).toBeVisible();

    const trip = await prisma.trip.findFirstOrThrow({ where: { vehicleId: editVehicleId } });
    datedTripId = trip.id;
    const fuel = await prisma.financialTransaction.findFirstOrThrow({
      where: { tripId: trip.id, category: "fuel" },
    });
    expect(fuel.date).toBe("2026-11-08");

    // перенесення дат рейса не рухає вже збережену заправку
    await page.goto(`/trips/${trip.id}`);
    await expect(page.getByTestId("trip-net-profit")).toBeVisible();
    await page.getByRole("button", { name: "Редагувати рейс" }).click();
    const editDialog = page.getByRole("dialog");
    await expect(editDialog.getByLabel("Дата витрати 1")).toHaveValue("2026-11-08");
    await editDialog.getByLabel("Дата виїзду").fill("2026-11-14");
    await editDialog.getByLabel("Дата повернення").fill("2026-11-16");
    await submitTripEdit(page, editDialog);

    expect(
      (await prisma.financialTransaction.findUniqueOrThrow({ where: { id: fuel.id } })).date
    ).toBe("2026-11-08");
    await expect(page.locator("section").filter({ hasText: "Витрати рейсу" })).toContainText(
      "08.11.2026"
    );

    // явна дата з форми застосовується
    await page.getByRole("button", { name: "Редагувати рейс" }).click();
    const secondEdit = page.getByRole("dialog");
    await secondEdit.getByLabel("Дата витрати 1").fill("2026-11-09");
    await submitTripEdit(page, secondEdit);

    expect(
      (await prisma.financialTransaction.findUniqueOrThrow({ where: { id: fuel.id } })).date
    ).toBe("2026-11-09");
  });

  test("AC10 (E2E): сума та літри з комою у «Фінансах» зберігаються без спотворень", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/finance");
    await page.getByRole("button", { name: "Додати операцію" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(
      dialog.getByRole("heading", { name: "Додати фінансову операцію" })
    ).toBeVisible();

    await dialog.getByLabel("Категорія витрати").selectOption("fuel");
    await dialog.getByLabel("Сума витрати, грн").fill("1234,56");
    await dialog.getByLabel("Кількість літрів").fill("120,5");
    await dialog.getByLabel("Назва АЗС").fill("WOG");
    await dialog.getByLabel("Дата операції").fill("2026-10-15");
    await dialog.getByLabel("Форма оплати").selectOption("F3");
    await dialog.getByLabel("Тягач (необов'язково)").selectOption(fuelVehicleId);

    await expect(dialog.getByText("10,25 грн/л")).toBeVisible();
    await dialog.getByRole("button", { name: "Додати операцію" }).click();
    await expect(
      page.getByText("Операцію додано до фінансового журналу").last()
    ).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const stored = await prisma.financialTransaction.findFirstOrThrow({
      where: { vehicleId: fuelVehicleId, date: "2026-10-15" },
    });
    expect(stored).toMatchObject({
      amountUah: 1234.56,
      fuelLiters: 120.5,
      fuelPricePerLiter: 10.25,
    });
  });

  test("AC04 (E2E): виплата залишку закриває нарахування лише обраного періоду", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto(`/drivers/${settleDriverId}`);
    await expect(
      page.getByRole("heading", { name: `Період Водій ${suffix}` })
    ).toBeVisible();

    await page.getByLabel("Період від").fill("2026-10-01");
    await page.getByLabel("Період до").fill("2026-10-31");
    await expect(page.getByTestId("driver-balance-due")).toContainText("5 500");
    await expect(page.getByText("Очікує", { exact: true })).toHaveCount(2);

    await page.getByRole("button", { name: /Виплатити залишок/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Буде закрито нарахувань: 2")).toBeVisible();
    await dialog.getByLabel("Форма виплати").selectOption("F2");
    await dialog.getByRole("button", { name: "Підтвердити виплату" }).click();

    await expect(page.getByText(/закрито нарахувань: 2/)).toBeVisible();
    await expect(page.getByTestId("driver-balance-due")).toContainText("0");
    await expect(page.getByText("Виплачено", { exact: true })).toHaveCount(2);

    const october = await prisma.driverPayout.findMany({
      where: { driverId: settleDriverId, date: { lte: "2026-10-31" } },
    });
    expect(october).toHaveLength(2);
    expect(october.every((payout) => payout.isPaid && payout.paymentForm === "F2")).toBe(true);

    const december = await prisma.driverPayout.findFirstOrThrow({
      where: { id: `mi-po-dec-${suffix}` },
    });
    expect(december.isPaid).toBe(false);
    expect(
      await prisma.financialTransaction.count({ where: { driverId: settleDriverId } })
    ).toBe(2);
  });
});
