import { expect, test, type Page } from "@playwright/test";

/**
 * Домашнє завдання «стани, дизайн і code review», частина А, пункт 1:
 * стани головного екрана та ще одного екрана з даними.
 *
 * ?simulate=slow|error|empty працює лише у dev-режимі (перевірка
 * process.env.NODE_ENV у сторінках), а E2E-сервер Playwright запускається
 * саме через `next dev`, тому ці тести проходять тим самим шляхом, яким
 * власник перевіряє стани руками в браузері. Тести нічого не пишуть у базу.
 */
const OWNER_PASSWORD = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";

async function loginAsOwner(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Пароль власника").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
}

test.describe("HOMEWORK: стани UI через ?simulate= (тільки dev-режим)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsOwner(page);
  });

  test("HOMEWORK: дашборд ?simulate=error показує ErrorState, «Спробувати ще раз» завантажує дані", async ({
    page,
  }) => {
    await page.goto("/?simulate=error");
    await expect(
      page.getByRole("heading", { name: "Помилка завантаження" }),
    ).toBeVisible();
    await expect(page.getByText(/Імітація збою завантаження/)).toBeVisible();

    const retry = page.getByRole("button", { name: "Спробувати ще раз" });
    await expect(retry).toBeVisible();
    await retry.click();

    await expect(page.locator('[data-testid="dashboard-kpi-trips"]')).toBeVisible(
      { timeout: 15000 },
    );
    await expect(
      page.getByRole("heading", { name: "Помилка завантаження" }),
    ).toHaveCount(0);
  });

  test("HOMEWORK: дашборд ?simulate=empty показує EmptyState з кнопкою першої дії", async ({
    page,
  }) => {
    await page.goto("/?simulate=empty");
    await expect(
      page.getByRole("heading", { name: "За обраний період даних ще немає" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "+ Додати рейс" }),
    ).toBeVisible();
  });

  test("HOMEWORK: дашборд ?simulate=slow тримає скелетон не менше 2 секунд", async ({
    page,
  }) => {
    const startedAt = Date.now();
    await page.goto("/?simulate=slow");
    await expect(
      page.getByRole("status", { name: "Завантаження даних" }),
    ).toBeVisible();
    await expect(page.locator('[data-testid="dashboard-kpi-trips"]')).toBeVisible(
      { timeout: 15000 },
    );
    const elapsedMs = Date.now() - startedAt;
    expect(elapsedMs).toBeGreaterThanOrEqual(1900);
  });

  test("HOMEWORK: реєстр рейсів ?simulate=error показує ErrorState, «Спробувати ще раз» повертає таблицю", async ({
    page,
  }) => {
    await page.goto("/trips?simulate=error");
    await expect(
      page.getByRole("heading", { name: "Помилка завантаження" }),
    ).toBeVisible();
    await expect(page.getByText(/Імітація збою завантаження/)).toBeVisible();

    await page.getByRole("button", { name: "Спробувати ще раз" }).click();
    await expect(page.locator("table tbody tr").first()).toBeVisible({
      timeout: 15000,
    });
  });

  test("HOMEWORK: реєстр рейсів ?simulate=empty показує «Рейсів ще немає» з першою дією", async ({
    page,
  }) => {
    await page.goto("/trips?simulate=empty");
    await expect(
      page.getByRole("heading", { name: "Рейсів ще немає" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Додати рейс" }).first(),
    ).toBeVisible();
  });
});
