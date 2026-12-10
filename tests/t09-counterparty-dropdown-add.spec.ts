import { expect, test, type Page } from "@playwright/test";
import { prisma } from "../src/lib/prisma";

const OWNER_PASSWORD = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";
const QUICK_CREATE_VALUE = "__new_counterparty__";

async function loginAsOwner(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Пароль власника").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
}

test.describe("T09 (AC07): Опція «+ Новий замовник…» у випадаючому списку форми рейсу", () => {
  test.describe.configure({ mode: "serial" });

  const suffix = String(Date.now()).slice(-6);
  const newCounterpartyName = `ТОВ «Новий Замовник» ${suffix}`;

  test.afterAll(async () => {
    await prisma.counterparty.deleteMany({
      where: { name: { startsWith: "ТОВ «Новий Замовник»" } },
    });
    await prisma.$disconnect();
  });

  test("T09 (AC07): Вибір опції відкриває форму швидкого додавання, скасування не втрачає введені поля", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/trips");

    await page.getByRole("button", { name: "Додати рейс" }).first().click();
    const dialog = page.getByRole("dialog").first();
    await expect(
      dialog.getByRole("heading", { name: "Додати рейс" }),
    ).toBeVisible();

    await dialog.getByLabel("Точка А (звідки)").fill("Київ");
    await dialog.getByLabel("Точка Б (куди)").fill("Дніпро");

    const counterpartySelect = dialog.getByLabel("Замовник");
    await expect(
      counterpartySelect.locator("option", {
        hasText: "+ Новий замовник…",
      }),
    ).toHaveCount(1);

    await counterpartySelect.selectOption(QUICK_CREATE_VALUE);
    const quickDialog = page.getByRole("dialog").last();
    await expect(
      quickDialog.getByRole("heading", { name: "Швидке додавання замовника" }),
    ).toBeVisible();

    await quickDialog.getByRole("button", { name: "Скасувати" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(1);

    // Після скасування список повертається до попереднього стану,
    // а введені поля маршруту зберігаються.
    await expect(counterpartySelect).toHaveValue("");
    await expect(
      counterpartySelect.locator("option:checked"),
    ).toContainText("Оберіть замовника");
    await expect(dialog.getByLabel("Точка А (звідки)")).toHaveValue("Київ");
    await expect(dialog.getByLabel("Точка Б (куди)")).toHaveValue("Дніпро");

    await dialog.getByRole("button", { name: "Скасувати" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("T09 (AC07): Через опцію у списку можна створити нового замовника, і він підставляється у форму без втрати полів", async ({
    page,
  }) => {
    await loginAsOwner(page);
    await page.goto("/trips");

    await page.getByRole("button", { name: "Додати рейс" }).first().click();
    const dialog = page.getByRole("dialog").first();
    await expect(
      dialog.getByRole("heading", { name: "Додати рейс" }),
    ).toBeVisible();

    await dialog.getByLabel("Точка А (звідки)").fill("Київ");
    await dialog.getByLabel("Точка Б (куди)").fill("Дніпро");
    await dialog.getByLabel("Кілометраж з вантажем").fill("480");

    await dialog
      .getByLabel("Замовник")
      .selectOption(QUICK_CREATE_VALUE);
    const quickDialog = page.getByRole("dialog").last();
    await expect(
      quickDialog.getByRole("heading", { name: "Швидке додавання замовника" }),
    ).toBeVisible();

    await quickDialog.getByLabel("Назва фірми").fill(newCounterpartyName);
    await quickDialog
      .getByLabel("Типова форма оплати")
      .selectOption("F2");
    await quickDialog
      .getByRole("button", { name: "Додати замовника" })
      .click();

    await expect(page.getByRole("dialog")).toHaveCount(1);
    await expect(
      dialog.getByLabel("Замовник").locator("option:checked"),
    ).toContainText(newCounterpartyName);
    await expect(dialog.locator("#trip-paymentForm")).toHaveValue("F2");
    await expect(dialog.getByLabel("Точка А (звідки)")).toHaveValue("Київ");
    await expect(dialog.getByLabel("Точка Б (куди)")).toHaveValue("Дніпро");
    await expect(dialog.getByLabel("Кілометраж з вантажем")).toHaveValue(
      "480",
    );

    const created = await prisma.counterparty.findFirstOrThrow({
      where: { name: newCounterpartyName },
    });
    expect(created.defaultPaymentForm).toBe("F2");

    await dialog.getByRole("button", { name: "Скасувати" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
