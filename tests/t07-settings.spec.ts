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
  // Усі тести цієї смуги правлять спільний рядок appSettings, тож вони мають
  // йти послідовно в одному воркері — інакше «бачать» ставку сусіднього тесту.
  test.describe.configure({ mode: "serial" });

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

  test("T07 (AC06): Відновлення з копії блокується без поточного пароля власника", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/settings");

    const downloadPromise = page.waitForEvent("download");
    await page
      .getByRole("button", { name: "Завантажити резервну копію БД" })
      .click();
    const download = await downloadPromise;
    const backupPath = await download.path();
    expect(backupPath).not.toBeNull();
    const buffer = await readFile(backupPath!);

    const chooserPromise = page.waitForEvent("filechooser");
    await page.getByText("Відновити з JSON").click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: "my-logist-backup.json",
      mimeType: "application/json",
      buffer,
    });

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const confirm = dialog.getByRole("button", {
      name: "Підтвердити відновлення",
    });
    await expect(confirm).toBeDisabled();

    await dialog
      .getByLabel("Поточний пароль власника")
      .fill("wrong-owner-password");
    await expect(confirm).toBeEnabled();

    const responsePromise = page.waitForResponse(
      (res) =>
        res.url().endsWith("/api/backup/restore") &&
        res.request().method() === "POST"
    );
    await confirm.click();
    const response = await responsePromise;
    // 403 — пароль не підходить; 429 — лічильник невдалих підтверджень ще з
    // попереднього запуску проти цього ж dev-сервера. Відновлення забране в
    // обох випадках, тож обидва статуси тут вважаються захистом.
    expect([403, 429]).toContain(response.status());

    await expect(
      dialog.getByText(/Пароль не підходить|Забагато невдалих спроб/)
    ).toBeVisible();
    await expect(dialog).toBeVisible();
    await expect(
      page.getByText("Базу даних успішно відновлено з резервної копії")
    ).toHaveCount(0);

    await dialog.getByRole("button", { name: "Скасувати" }).click();
    await expect(dialog).toBeHidden();
    // Цілісність таблиць після відмови доведено інтеграційними тестами; тут
    // перевіряємо, що невдала спроба не спорожнила журнали в реальному застосунку.
    expect(await prisma.trip.count()).toBeGreaterThan(0);
    expect(await prisma.financialTransaction.count()).toBeGreaterThan(0);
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

  test("T07 (AC02): підвищена ставка Ф2 не переписує податок уже створеного рейса", async ({
    page,
  }) => {
    const trip = await prisma.trip.findFirstOrThrow({
      where: { paymentForm: "F2" },
      orderBy: { startDate: "desc" },
      select: {
        id: true,
        taxRatePercent: true,
        freightAmount: true,
        exchangeRate: true,
      },
    });
    const storedRate = trip.taxRatePercent;
    const newRate = storedRate === 6 ? 7 : 6;
    const caption = Number.isInteger(storedRate)
      ? String(storedRate)
      : String(storedRate).replace(".", ",");
    // Очікуваний податок рахуємо за ставкою самого рейса, як його збережено в БД.
    const expectedTax = `−${Math.round(
      (trip.freightAmount * trip.exchangeRate * storedRate) / 100
    )
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, " ")} ₴`;

    await loginAsOwner(page);
    await page.goto(`/trips/${trip.id}`);
    const taxAmount = page.getByTestId("trip-tax-amount");
    await expect(taxAmount).toHaveText(expectedTax);

    await page.goto("/settings");
    await page.getByLabel("Ставка Ф2 (%)").fill(String(newRate));
    await page.getByRole("button", { name: "Зберегти налаштування" }).click();
    await expect(
      page.getByText("Налаштування компанії та ставок Ф1/Ф2/Ф3 збережено")
    ).toBeVisible();

    try {
      await page.goto(`/trips/${trip.id}`);
      // Картка й далі показує власну ставку рейса, а не щойно змінену.
      await expect(
        page.getByText(`Податок (Ф2 ${newRate}%)`)
      ).toHaveCount(0);

      await page.getByRole("button", { name: "Редагувати рейс" }).click();
      const editDialog = page.getByRole("dialog");
      await expect(
        editDialog.getByText(`Податок Ф2 (${caption}%)`)
      ).toBeVisible();
      await expect(
        editDialog.getByText(`Податок Ф2 (${newRate}%)`)
      ).toHaveCount(0);

      await editDialog.getByRole("button", { name: "Зберегти зміни" }).click();
      await expect(page.getByText("Зміни рейсу збережено")).toBeVisible();
      await expect(taxAmount).toHaveText(expectedTax);

      const stored = await prisma.trip.findUniqueOrThrow({
        where: { id: trip.id },
        select: { taxRatePercent: true },
      });
      expect(stored.taxRatePercent).toBe(storedRate);
    } finally {
      await page.goto("/settings");
      await page.getByLabel("Ставка Ф2 (%)").fill(caption);
      await page.getByRole("button", { name: "Зберегти налаштування" }).click();
      await expect(
        page.getByText("Налаштування компанії та ставок Ф1/Ф2/Ф3 збережено")
      ).toBeVisible();
    }
  });
});
