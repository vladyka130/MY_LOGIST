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

test.describe("T05: Модуль «Парк» (/fleet), ремонти та Soft Delete", () => {
  test.afterAll(async () => {
    await prisma.$disconnect();
  });

  test("T05 (AC11): Блокування дубліката держномера AA 4821 KO та невалідного VIN-коду (12 символів)", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/fleet");

    await page.getByRole("button", { name: "+ Додати ТЗ" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByLabel(/Держномер тягача/).fill("AA 4821 KO");
    await dialog.getByLabel(/Марка/).fill("DAF");
    await dialog.getByLabel(/Модель/).fill("XF 105");
    await dialog.getByLabel(/VIN-код/).fill("SHORTVIN1234");
    await dialog.getByRole("button", { name: "Зберегти ТЗ" }).click();

    await expect(
      dialog.getByText("VIN-код має складатися рівно з 17 символів")
    ).toBeVisible();

    await dialog.getByLabel(/VIN-код/).fill("TESTVIN1234567890");
    await dialog.getByRole("button", { name: "Зберегти ТЗ" }).click();

    await expect(
      dialog.getByText(
        "Транспортний засіб із номером AA 4821 KO вже існує в базі"
      )
    ).toBeVisible();
  });

  test("T05 (AC03): Додавання планового ремонту на /fleet/veh-001 створює запис і рівно одну транзакцію у Фінансах", async ({
    page,
  }) => {
    const uniqueDesc = `Заміна мастила і фільтрів (${Date.now()})`;
    let createdRecordId: string | null = null;

    try {
      await loginAsOwner(page);
      await page.goto("/fleet/veh-001");

      await expect(page.getByText("AA 4821 KO").first()).toBeVisible();

      await page.getByRole("button", { name: /\+ Додати ремонт \/ ТО/ }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();

      await dialog.getByLabel(/Тип робіт/).selectOption("planned_to");
      await dialog.getByLabel(/Пробіг \(км\)/).fill("685000");
      await dialog.getByLabel(/Опис робіт/).fill(uniqueDesc);
      await dialog.getByLabel(/Запчастини \(₴\)/).fill("8400");
      await dialog.getByLabel(/Роботи СТО \(₴\)/).fill("2600");
      await dialog.getByLabel(/Форма оплати/).selectOption("F3");

      await dialog.getByRole("button", { name: "Зберегти" }).click();

      await expect(dialog).toBeHidden();
      await expect(page.getByText(uniqueDesc)).toBeVisible();
      await expect(
        page.getByRole("cell", { name: "11 000 ₴" }).first()
      ).toBeVisible();

      const record = await prisma.maintenanceRecord.findFirst({
        where: { vehicleId: "veh-001", description: uniqueDesc },
      });
      expect(record).not.toBeNull();
      expect(record?.totalCostUah).toBe(11000);
      createdRecordId = record?.id ?? null;

      const txs = await prisma.financialTransaction.findMany({
        where: { maintenanceRecordId: record?.id },
      });
      expect(txs).toHaveLength(1);
      expect(txs[0]?.type).toBe("expense");
      expect(txs[0]?.category).toBe("repair");
      expect(txs[0]?.amountUah).toBe(11000);
      expect(txs[0]?.paymentForm).toBe("F3");
    } finally {
      if (createdRecordId) {
        await prisma.financialTransaction.deleteMany({
          where: { maintenanceRecordId: createdRecordId },
        });
        await prisma.maintenanceRecord.deleteMany({
          where: { id: createdRecordId },
        });
      }
      await prisma.vehicle.update({
        where: { id: "veh-001" },
        data: { currentOdometerKm: 684520 },
      });
    }
  });

  test("T05 (AC13): Видалення ТЗ із рейсами в історії переводить його в архів (Soft Delete)", async ({
    page,
  }) => {
    const suffix = String(Date.now()).slice(-6);
    const tempVehicleId = `veh-tmp-${suffix}`;
    const tempTripId = `trp-tmp-${suffix}`;
    const tempPlate = `AA ${suffix.slice(0, 4)} TT`;
    const tempVin = `TMPVIN00000${suffix}`;

    await prisma.vehicle.create({
      data: {
        id: tempVehicleId,
        plateNumber: tempPlate,
        brand: "Iveco",
        model: "Stralis",
        year: 2018,
        vin: tempVin,
        currentOdometerKm: 320000,
        fuelNormPer100Km: 30.5,
        status: "active",
      },
    });

    await prisma.trip.create({
      data: {
        id: tempTripId,
        tripNumber: `TR-TMP-${suffix}`,
        vehicleId: tempVehicleId,
        driverId: "drv-001",
        counterpartyId: "cnt-001",
        origin: "Київ",
        destination: "Рівне",
        startDate: "2026-12-08",
        tripDays: 1,
        distanceLoadedKm: 320,
        distanceEmptyKm: 0,
        cargoDescription: "Тестовий вантаж",
        cargoType: "standard",
        weightLoadedTons: 20,
        freightAmount: 25000,
        paymentForm: "F2",
        taxRatePercent: 5,
      },
    });

    try {
      await loginAsOwner(page);
      await page.goto("/fleet");

      await expect(page.getByText(tempPlate)).toBeVisible();

      await page.getByRole("button", { name: `Видалити ${tempPlate}` }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText("1 рейсів в історії");
      await expect(dialog).toContainText(
        "Замість видалення його буде переведено в архів"
      );

      await dialog.getByRole("button", { name: "Перевести в архів" }).click();
      await expect(dialog).toBeHidden();
      await expect(page.getByText(tempPlate)).toBeHidden();

      await page.getByLabel("Показувати архівні").check();
      await expect(page.getByText(tempPlate)).toBeVisible();

      const archivedVehicle = await prisma.vehicle.findUnique({
        where: { id: tempVehicleId },
      });
      expect(archivedVehicle?.isArchived).toBe(true);
    } finally {
      await prisma.trip.deleteMany({ where: { id: tempTripId } });
      await prisma.vehicle.deleteMany({ where: { id: tempVehicleId } });
    }
  });
});
