import { expect, test, type Page } from "@playwright/test";

/**
 * Домашнє завдання «екрани, компоненти, форма», пункт 1: усі екрани за Screen
 * Map і навігація.
 *
 * Смуга перевіряє саме вимоги завдання — кожен пункт меню веде на свій екран,
 * активний пункт підсвічений, невідома адреса дає 404, — а не вміст модулів
 * (його закривають AC01–AC15 в інших спеках).
 *
 * Смуга лише читає: жодної форми не надсилає, тому можна спокійно тримати її
 * у регулярному прогоні. Працює в lane Desktop Chrome — там панель навігації
 * видима без бургера.
 */
const OWNER_PASSWORD = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";

/** Шість пунктів бічної панелі — ті самі, що й у `NAV_LINKS` (AppShell.tsx). */
const MENU = [
  { label: "Головна", href: "/", title: "Головна панель" },
  { label: "Рейси", href: "/trips", title: "Модуль «Рейси»" },
  { label: "Фінанси", href: "/finance", title: "Модуль «Фінанси»" },
  { label: "Парк", href: "/fleet", title: "Модуль «Парк»" },
  { label: "Водії", href: "/drivers", title: "Модуль «Водії»" },
  { label: "Налаштування", href: "/settings", title: "Налаштування" },
] as const;

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Пароль власника").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
}

const sidebar = (page: Page) =>
  page.getByRole("navigation", { name: "Основна навігація" });

const pageTitle = (page: Page) => page.getByRole("heading", { level: 1 });

/**
 * Перше посилання на картку з реєстру: конкретний ідентифікатор у базі не
 * відомий, а без запису картка показує власну 404-сторінку.
 */
async function firstDetailLink(page: Page, listUrl: string, hrefPrefix: string) {
  await page.goto(listUrl);
  const link = page.locator(`a[href^="${hrefPrefix}"]`).first();
  await expect(link).toBeVisible();
  return {
    href: (await link.getAttribute("href")) ?? "",
    label: ((await link.textContent()) ?? "").trim(),
  };
}

test.describe("HOMEWORK: екрани за Screen Map, навігація та 404", () => {
  test("HOMEWORK: екран /login відкритий анонімно і не містить панелі навігації", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/, { timeout: 15000 });
    await expect(page.getByLabel("Пароль власника")).toBeVisible();
    await expect(page.getByRole("button", { name: "Увійти" })).toBeVisible();
    await expect(sidebar(page)).toHaveCount(0);
  });

  test("HOMEWORK: кожен пункт меню відкриває свій екран і саме він підсвічується", async ({
    page,
  }) => {
    await signIn(page);

    for (const item of MENU) {
      const link = sidebar(page).getByRole("link", { name: item.label, exact: true });
      await link.click();

      await expect(page).toHaveURL(
        item.href === "/" ? /\/$/ : new RegExp(`${item.href}$`)
      );
      await expect(pageTitle(page)).toHaveText(item.title);
      await expect(link).toHaveClass(/nav-btn-active/);
      await expect(sidebar(page).locator(".nav-btn-active")).toHaveCount(1);
    }
  });

  test("HOMEWORK: картки рейса, ТЗ і водія відкриваються за :id і лишують активним батьківський пункт", async ({
    page,
  }) => {
    await signIn(page);

    await test.step("Рейс /trips/:id", async () => {
      const trip = await firstDetailLink(page, "/trips", "/trips/");
      await page.goto(trip.href);
      await expect(page).toHaveURL(new RegExp(`${trip.href}$`));
      await expect(pageTitle(page)).toHaveText(new RegExp("Рейс"));
      await expect(
        sidebar(page).getByRole("link", { name: "Рейси", exact: true })
      ).toHaveClass(/nav-btn-active/);
    });

    await test.step("Тягач /fleet/:id", async () => {
      const vehicle = await firstDetailLink(page, "/fleet", "/fleet/");
      expect(vehicle.label).not.toBe("");
      await page.goto(vehicle.href);
      await expect(page).toHaveURL(new RegExp(`${vehicle.href}$`));
      // Картка ТЗ називається маркою, моделлю та номером — номер є в заголовку.
      await expect(pageTitle(page)).toContainText(vehicle.label);
      await expect(
        sidebar(page).getByRole("link", { name: "Парк", exact: true })
      ).toHaveClass(/nav-btn-active/);
    });

    await test.step("Водій /drivers/:id", async () => {
      const driver = await firstDetailLink(page, "/drivers", "/drivers/");
      expect(driver.label).not.toBe("");
      await page.goto(driver.href);
      await expect(page).toHaveURL(new RegExp(`${driver.href}$`));
      await expect(pageTitle(page)).toContainText(driver.label);
      await expect(
        sidebar(page).getByRole("link", { name: "Водії", exact: true })
      ).toHaveClass(/nav-btn-active/);
    });
  });

  test("HOMEWORK: неіснуюча адреса показує 404, а картка відсутнього рейса — власну 404", async ({
    page,
  }) => {
    await signIn(page);

    await page.goto("/ajskod-iai-nee-isnye");
    await expect(pageTitle(page)).toContainText("404");
    await expect(page.getByText("Такої сторінки не існує")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "До реєстру рейсів" })
    ).toBeVisible();

    await page.getByRole("button", { name: "До реєстру рейсів" }).click();
    await expect(page).toHaveURL(/\/trips$/);
    await expect(pageTitle(page)).toHaveText("Модуль «Рейси»");

    await page.goto("/trips/neiisnuichyi-reis-404");
    await expect(pageTitle(page)).toContainText("404");
    await expect(page.getByText("Рейс не знайдено")).toBeVisible();
  });
});
