import { expect, test, type Page } from "@playwright/test";
import { prisma } from "../src/lib/prisma";

async function loginAsOwner(page: Page) {
  await page.goto("/login");
  await page
    .getByLabel("Пароль власника")
    .fill(process.env.OWNER_INITIAL_PASSWORD ?? "admin1234");
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
  await page.waitForLoadState("networkidle");
}

test.describe("T06: Модуль «Водії» (/drivers), баланс ЗП та Soft Delete", () => {
  test.afterAll(async () => {
    await prisma.$disconnect();
  });

  test("T06 (AC04): Розрахунок балансу водія (16 000 ₴), премія та фіксація виплати у Фінансах", async ({
    page,
  }) => {
    const suffix = String(Date.now()).slice(-6);
    const tempDriverId = `drv-ac04-${suffix}`;

    await prisma.driver.create({
      data: {
        id: tempDriverId,
        fullName: `Тестовий Водій ${suffix}`,
        phone: "+380671112299",
        salaryScheme: "percent_freight",
        salaryRate: 12,
        perDiemRateUah: 500,
        status: "available",
      },
    });

    await prisma.driverPayout.createMany({
      data: [
        {
          id: `pay-sal-${suffix}`,
          driverId: tempDriverId,
          date: "2026-12-01",
          payoutType: "salary",
          amountUah: 15000,
          paymentForm: "F3",
          isPaid: false,
          comment: "Зарплата за місяць",
        },
        {
          id: `pay-pd-${suffix}`,
          driverId: tempDriverId,
          date: "2026-12-02",
          payoutType: "per_diem",
          amountUah: 3000,
          paymentForm: "F3",
          isPaid: false,
          comment: "Відрядні",
        },
        {
          id: `pay-adv-${suffix}`,
          driverId: tempDriverId,
          date: "2026-12-03",
          payoutType: "advance",
          amountUah: 4000,
          paymentForm: "F3",
          isPaid: true,
          comment: "Аванс готівкою",
        },
      ],
    });

    try {
      await loginAsOwner(page);
      await page.goto(`/drivers/${tempDriverId}`);

      await expect(page.getByTestId("driver-balance-due")).toHaveText(
        "14 000 ₴"
      );

      await page
        .getByRole("button", { name: /Премія \/ Виплата \/ Аванс/ })
        .click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();

      await dialog.getByLabel(/Тип операції/).selectOption("bonus");
      await dialog.getByLabel(/Сума \(₴\)/).fill("2000");
      await dialog.getByLabel(/Форма оплати/).selectOption("F3");
      await dialog.getByLabel(/Коментар/).fill("За економію пального");
      await dialog.getByRole("button", { name: "Зберегти" }).click();

      await expect(dialog).toBeHidden();
      await expect(page.getByTestId("driver-balance-due")).toHaveText(
        "16 000 ₴"
      );

      await page
        .getByRole("button", { name: /Виплатити залишок \(16 000 ₴\)/ })
        .click();
      const settleDialog = page.getByRole("dialog");
      await expect(settleDialog).toBeVisible();
      await settleDialog
        .getByRole("button", { name: "Підтвердити виплату" })
        .click();

      await expect(settleDialog).toBeHidden();
      await expect(page.getByTestId("driver-balance-due")).toHaveText("0 ₴");

      const createdTxs = await prisma.financialTransaction.findMany({
        where: { driverId: tempDriverId, paymentForm: "F3" },
      });
      const categories = createdTxs.map((t) => t.category);
      expect(categories).toContain("salary");
      expect(categories).toContain("per_diem");
      expect(categories).toContain("bonus");
    } finally {
      await prisma.financialTransaction.deleteMany({
        where: { driverId: tempDriverId },
      });
      await prisma.driverPayout.deleteMany({
        where: { driverId: tempDriverId },
      });
      await prisma.driver.deleteMany({ where: { id: tempDriverId } });
    }
  });

  test("T06 (AC13): Видалення водія з рейсами в історії переводить його в архів (Soft Delete)", async ({
    page,
  }) => {
    const suffix = String(Date.now()).slice(-6);
    const tempDriverId = `drv-arch-${suffix}`;
    const tempTripId = `trp-drv-${suffix}`;
    const driverName = `Архівний Водій ${suffix}`;

    await prisma.driver.create({
      data: {
        id: tempDriverId,
        fullName: driverName,
        phone: "+380501234567",
        salaryScheme: "per_km",
        salaryRate: 8,
        perDiemRateUah: 500,
      },
    });

    await prisma.trip.create({
      data: {
        id: tempTripId,
        tripNumber: `TR-DRV-${suffix}`,
        vehicleId: "veh-001",
        driverId: tempDriverId,
        counterpartyId: "cnt-001",
        origin: "Вінниця",
        destination: "Київ",
        startDate: "2026-12-08",
        tripDays: 1,
        distanceLoadedKm: 270,
        distanceEmptyKm: 0,
        cargoDescription: "Тест архівування водія",
        cargoType: "standard",
        weightLoadedTons: 20,
        freightAmount: 22000,
        paymentForm: "F2",
        taxRatePercent: 5,
      },
    });

    try {
      await loginAsOwner(page);
      await page.goto("/drivers");

      await expect(page.getByText(driverName)).toBeVisible();

      await page.getByRole("button", { name: `Видалити ${driverName}` }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText("1 рейсів в історії");
      await expect(dialog).toContainText(
        "Замість видалення його буде переведено в архів"
      );

      await dialog.getByRole("button", { name: "Перевести в архів" }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText(driverName)).toBeHidden();

      await page.getByLabel("Показувати архівні").check();
      await expect(page.getByText(driverName)).toBeVisible();

      const archivedDriver = await prisma.driver.findUnique({
        where: { id: tempDriverId },
      });
      expect(archivedDriver?.isArchived).toBe(true);
    } finally {
      await prisma.trip.deleteMany({ where: { id: tempTripId } });
      await prisma.driver.deleteMany({ where: { id: tempDriverId } });
    }
  });

  test("T06: Зміна схеми ЗП у формі водія динамічно змінює тип поля ставки (% / фіксована / за км)", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/drivers");

    await page.getByRole("button", { name: "Додати водія" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    await expect(dialog.getByLabel(/Ставка ЗП \(% від фрахту\)/)).toBeVisible();

    await dialog.getByLabel(/Схема ЗП/).selectOption("fixed_trip");
    await expect(
      dialog.getByLabel(/Фіксована ставка \(₴ \/ рейс\)/)
    ).toBeVisible();

    await dialog.getByLabel(/Схема ЗП/).selectOption("per_km");
    await expect(dialog.getByLabel(/Ставка ЗП \(₴ \/ км\)/)).toBeVisible();

    await dialog.getByLabel(/Схема ЗП/).selectOption("percent_freight");
    await expect(dialog.getByLabel(/Ставка ЗП \(% від фрахту\)/)).toBeVisible();
  });

  test("T06: Статус водія автоматично підтягується з активних рейсів (У рейсі / Вільний)", async ({
    page,
  }) => {
    const suffix = String(Date.now()).slice(-6);
    const tempDriverId = `drv-auto-${suffix}`;
    const tempTripId = `trp-auto-${suffix}`;
    const driverName = `Автостатус Водій ${suffix}`;

    await prisma.driver.create({
      data: {
        id: tempDriverId,
        fullName: driverName,
        phone: "+380673334455",
        salaryScheme: "percent_freight",
        salaryRate: 12,
        perDiemRateUah: 500,
        status: "available",
      },
    });

    await prisma.trip.create({
      data: {
        id: tempTripId,
        tripNumber: `TR-AUTO-${suffix}`,
        vehicleId: "veh-002",
        driverId: tempDriverId,
        counterpartyId: "cnt-001",
        origin: "Київ",
        destination: "Одеса",
        startDate: "2026-12-09",
        tripDays: 2,
        distanceLoadedKm: 480,
        distanceEmptyKm: 0,
        cargoDescription: "Тест статусу",
        cargoType: "standard",
        weightLoadedTons: 20,
        freightAmount: 40000,
        paymentForm: "F2",
        taxRatePercent: 5,
        status: "in_progress",
      },
    });

    try {
      await loginAsOwner(page);
      await page.goto("/drivers");

      const row = page.locator("tr", { hasText: driverName });
      await expect(row).toContainText("У рейсі");

      // Завершуємо рейс -> статус автоматично стає «Вільний»
      await prisma.trip.update({
        where: { id: tempTripId },
        data: { status: "completed" },
      });

      await page.reload();
      await expect(page.locator("tr", { hasText: driverName })).toContainText(
        "Вільний"
      );
    } finally {
      await prisma.trip.deleteMany({ where: { id: tempTripId } });
      await prisma.driver.deleteMany({ where: { id: tempDriverId } });
    }
  });
});
