import { expect, test, type Page } from "@playwright/test";
import { prisma } from "../src/lib/prisma";

/**
 * Смуга адаптиву (Етап 5). AGENTS.md вимагає, щоб таблиці адаптувалися під
 * смартфон, але на десктопному viewport така перевірка нічого не доводить:
 * там усі колони вміщаються без прокрутки. Смуга ходить вузьким екраном і
 * звіряє конкретний контракт верстки: сторінка не виходить за ширину дисплея,
 * замість цього скролиться обгортка таблиці, і до останньої колони можна
 * дістатися.
 */
const OWNER_PASSWORD = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";

async function loginAsOwner(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Пароль власника").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
}

/** Горизонтальний зсув має стосуватися таблиці, а не всього екрана. */
async function expectNoPageOverflow(page: Page) {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
}

/**
 * Вміст таблиці на вузькому екрані має бути досяжним: скроллиться саме
 * обгортка, а не сторінка, і після прокрутки вправо видно останню колону.
 * Окремо ловимо «clipped» — коли скрол-контейнера немає, а батьківський
 * overflow-hidden просто відрізає колони: сторінка при цьому виглядає
 * компактній, тож перевірка ширини документа таку регресію не бачить.
 */
async function expectTableScrollsToLastColumn(page: Page) {
  const table = page.locator("table").first();
  await expect(table).toBeVisible();

  const state = await table.evaluate((el) => {
    let node = el.parentElement;
    while (node) {
      const overflowX = getComputedStyle(node).overflowX;
      if (overflowX === "auto" || overflowX === "scroll") {
        node.scrollLeft = node.scrollWidth;
        const box = node.getBoundingClientRect();
        const headers = el.querySelectorAll("thead th");
        const last = headers[headers.length - 1] as HTMLElement;
        return {
          mode: "scroller" as const,
          scrollWidth: node.scrollWidth,
          clientWidth: node.clientWidth,
          lastIsReachable: last.getBoundingClientRect().right <= box.right + 1,
        };
      }
      if (overflowX === "hidden" && node.scrollWidth > node.clientWidth + 1) {
        return { mode: "clipped" as const };
      }
      node = node.parentElement;
    }
    return {
      mode: document.documentElement.scrollWidth >
        document.documentElement.clientWidth + 1
        ? ("page" as const)
        : ("fits" as const),
    };
  });

  expect(state.mode).toBe("scroller");
  if (state.mode === "scroller") {
    expect(state.scrollWidth).toBeGreaterThan(state.clientWidth);
    expect(state.lastIsReachable).toBe(true);
  }
}

test.describe("Адаптив під смартфон (регрес Етап 5)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsOwner(page);
    // Смуга має сенс лише вузьким екраном: якщо конфіг раптом поверне
    // десктопний viewport, перевірки прокрутки стануть порожніми.
    const width = await page.evaluate(() => window.innerWidth);
    expect(width).toBeLessThanOrEqual(420);
  });

  test("RESP: реєстр рейсів вміщається в екран і докручується до останньої колони", async ({
    page,
  }) => {
    await page.goto("/trips");
    await expect(page.getByRole("heading", { name: "Рейси" })).toBeVisible();
    await expect(page.locator("tbody tr").first()).toBeVisible();

    await expectNoPageOverflow(page);
    await expectTableScrollsToLastColumn(page);
  });

  test("RESP: фільтр статусу рейсу доступний і спрацьовує на вузькому екрані", async ({
    page,
  }) => {
    await page.goto("/trips");
    await expect(page.locator("tbody tr").first()).toBeVisible();
    const unfiltered = await page.locator("tbody tr").count();

    const statusFilter = page.getByLabel("Фільтр статусу рейсу");
    await expect(statusFilter).toBeVisible();
    await statusFilter.selectOption("completed");

    await expect(page.locator("tbody tr").first()).toBeVisible();
    const filtered = await page.locator("tbody tr").count();
    expect(filtered).toBeGreaterThan(0);
    expect(filtered).toBeLessThanOrEqual(unfiltered);
    await expect(
      page.locator("tbody tr:not(:has-text('Завершено'))"),
    ).toHaveCount(0);
    await expectNoPageOverflow(page);
  });

  test("RESP: журнал фінансів докручується до підсумкової колони", async ({
    page,
  }) => {
    await page.goto("/finance");
    await expect(page.getByRole("heading", { name: "Фінанси" })).toBeVisible();
    await expect(page.locator("tbody tr").first()).toBeVisible();

    await expectNoPageOverflow(page);
    await expectTableScrollsToLastColumn(page);
  });

  test("RESP: картка рейса з витратами показує податок і прибуток без зсуву сторінки", async ({
    page,
  }) => {
    // Таблиці на картці рендеряться лише коли є витрати, тому рейса беремо з
    // бази за цією ознакою, а не «перший у реєстрі» — інакше тест залежав би
    // від того, які саме рейси залишили інші смуги.
    const expense = await prisma.financialTransaction.findFirst({
      where: { type: "expense", tripId: { not: null } },
      select: { tripId: true },
      orderBy: { date: "asc" },
    });
    expect(expense?.tripId).toBeTruthy();

    await page.goto(`/trips/${expense?.tripId}`);
    await expect(page.getByTestId("trip-tax-amount")).toBeVisible();
    await expect(page.getByTestId("trip-net-profit")).toBeVisible();
    await expectNoPageOverflow(page);
    await expectTableScrollsToLastColumn(page);
  });
});
