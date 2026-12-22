import { expect, test, type Page } from "@playwright/test";

/**
 * Страхові тести перед MVC-розбиттям TripFormModal.tsx (ДЗ «MVC і безпечний цикл»).
 * Фіксують поточну поведінку модалки, яка ще не покрита іншими спеками:
 * валютний фрахт у прев'ю, видалення рядка витрат, приховування полів ПММ
 * при зміні категорії, підрахунок витрати пального та одометра після рейсу.
 */
const OWNER_PASSWORD = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";

async function loginAsOwner(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Пароль власника").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
}

async function openCreateModal(page: Page) {
  await page.getByRole("button", { name: "Додати рейс" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: "Додати рейс" }),
  ).toBeVisible();
  return dialog;
}

test.describe("HOMEWORK MVC (AC02, AC08): Страхова фіксація поведінки TripFormModal", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsOwner(page);
    await page.goto("/trips");
  });

  test("AC02, AC08: валютний фрахт (EUR) перемикає поле курсу й перераховує прев'ю у гривні", async ({
    page,
  }) => {
    const dialog = await openCreateModal(page);

    const exchangeRateInput = dialog.getByLabel("Курс до гривні");
    await expect(exchangeRateInput).toBeDisabled();
    await expect(exchangeRateInput).toHaveValue("1");

    await dialog.getByLabel("Валюта").selectOption("EUR");
    await expect(exchangeRateInput).toBeEnabled();
    await exchangeRateInput.fill("45");
    await dialog.getByLabel("Фрахт (ціна доставки)").fill("1000");
    await dialog.locator("#trip-paymentForm").selectOption("F3");

    await expect(dialog.getByText("Фрахт у гривні")).toBeVisible();
    await expect(dialog.getByTestId("trip-preview-net-profit")).toHaveText(
      "45 000 ₴",
    );

    await dialog.getByRole("button", { name: "Скасувати" }).click();
  });

  test("AC02: додавання/видалення рядка витрат, перемикання полів ПММ і розрахунок л/100 км у прев'ю", async ({
    page,
  }) => {
    const dialog = await openCreateModal(page);

    await dialog.getByLabel("Кілометраж з вантажем").fill("400");
    await dialog.getByLabel("Кілометраж порожняком").fill("100");
    await dialog.getByLabel("Фрахт (ціна доставки)").fill("30000");
    await dialog.locator("#trip-paymentForm").selectOption("F3");

    await expect(dialog.getByText("500 км")).toBeVisible();

    await dialog.getByRole("button", { name: "Додати витрату" }).click();
    await dialog.getByLabel("Сума витрати 1").fill("5000");
    await dialog.getByLabel("Літри пального 1").fill("160");
    await expect(dialog.getByLabel("Заправка на АЗС 1")).toBeVisible();

    // 160 / 500 * 100 = 32 л/100 км; чистий прибуток = 30 000 - 5 000 = 25 000 ₴
    await expect(dialog.getByText("32 л/100 км")).toBeVisible();
    await expect(dialog.getByTestId("trip-preview-net-profit")).toHaveText(
      "25 000 ₴",
    );

    // Зміна категорії на «Проїзд» ховає поля літрів та АЗС
    await dialog.getByLabel("Категорія витрати 1").selectOption("toll");
    await expect(dialog.getByLabel("Літри пального 1")).toHaveCount(0);
    await expect(dialog.getByLabel("Заправка на АЗС 1")).toHaveCount(0);
    await expect(dialog.getByText("Витрата пального")).toHaveCount(0);

    // Видалення рядка витрати повертає порожній текст і перераховує прибуток
    await dialog.getByRole("button", { name: "Видалити витрату 1" }).click();
    await expect(dialog.getByText(/Витрат немає\./)).toBeVisible();
    await expect(dialog.getByTestId("trip-preview-net-profit")).toHaveText(
      "30 000 ₴",
    );

    await dialog.getByRole("button", { name: "Скасувати" }).click();
  });
});
