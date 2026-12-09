import { readFile } from "node:fs/promises";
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

test.describe("T07: Налаштування (/settings), довідник замовників та Backup (AC06)", () => {
  test.afterAll(async () => {
    await prisma.$disconnect();
  });

  test("T07 (AC06): Завантаження резервної копії БД формує JSON усіх 8 сутностей та оновлює lastBackupAt", async ({
    page,
  }) => {
    const before = await prisma.appSettings.findUnique({
      where: { id: "singleton" },
      select: { lastBackupAt: true },
    });

    await loginAsOwner(page);
    await page.goto("/settings");

    const downloadPromise = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Завантажити резервну копію БД" })
      .click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(
      /^my-logist-backup-\d{4}-\d{2}-\d{2}\.json$/
    );

    const filePath = await download.path();
    expect(filePath).not.toBeNull();
    const raw = await readFile(filePath!, "utf8");
    const json = JSON.parse(raw) as {
      version: string;
      exportedAt: string;
      entities: Record<string, unknown> & {
        appSettings?: { authHashEncrypted?: boolean };
      };
    };

    expect(json.version).toBe("1.0");
    expect(json.entities.appSettings?.authHashEncrypted).toBe(true);
    for (const key of [
      "appSettings",
      "vehicles",
      "drivers",
      "counterparties",
      "trips",
      "maintenanceRecords",
      "driverPayouts",
      "financialTransactions",
    ]) {
      expect(json.entities).toHaveProperty(key);
    }

    await expect(
      page.getByText("Резервну копію успішно створено")
    ).toBeVisible();

    const after = await prisma.appSettings.findUnique({
      where: { id: "singleton" },
      select: { lastBackupAt: true },
    });
    expect(after?.lastBackupAt).not.toBeNull();
    expect(after?.lastBackupAt).not.toBe(before?.lastBackupAt);
  });

  test("T07: Зміна ставки Ф2 та додавання/видалення замовника в довіднику", async ({
    page,
  }) => {
    const cpName = `ТОВ «Тест-Логістик-${Date.now()}»`;

    await loginAsOwner(page);
    await page.goto("/settings");

    const f2Input = page.getByLabel("Ставка Ф2 (%)");
    await f2Input.fill("6");
    await page.getByRole("button", { name: "Зберегти налаштування" }).click();
    await expect(
      page.getByText("Налаштування компанії та ставок Ф1/Ф2/Ф3 збережено")
    ).toBeVisible();

    // Повертаємо стандартну ставку 5%
    await f2Input.fill("5");
    await page.getByRole("button", { name: "Зберегти налаштування" }).click();

    // Додаємо замовника
    await page.getByRole("button", { name: "Додати замовника" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(/Назва фірми-замовника/).fill(cpName);
    await dialog.getByLabel(/Типова форма оплати/).selectOption("F1");
    await dialog.getByRole("button", { name: "Зберегти" }).click();

    await expect(dialog).toBeHidden();
    await expect(
      page.getByRole("cell", { name: cpName, exact: true })
    ).toBeVisible();

    // Видаляємо тестового замовника
    await page.getByRole("button", { name: `Видалити ${cpName}` }).click();
    const delDialog = page.getByRole("dialog");
    await expect(delDialog).toBeVisible();
    await delDialog.getByRole("button", { name: "Видалити" }).click();
    await expect(delDialog).toBeHidden();
    await expect(
      page.getByRole("cell", { name: cpName, exact: true })
    ).toBeHidden();
  });
});
