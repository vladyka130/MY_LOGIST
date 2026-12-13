import { expect, test, type Page } from "@playwright/test";

/**
 * Домашнє завдання, пункт 14: головний список має фільтр/пошук і два РІЗНІ
 * порожні стани — «нічого не знайдено за фільтром» (з кнопкою скидання) і
 * «ще немає жодного запису» (з кнопкою створення). Реєстри рейсів і фінансів
 * таку відмінність уже мали; смуга доводить її на Парку, Водіях і Замовниках.
 *
 * Тести лише читають і фільтрують, жодного запису не створюють.
 */
const OWNER_PASSWORD = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";

async function loginAsOwner(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Пароль власника").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
}

/** Невід'ємний запит: за фільтром нічого не знаходиться гарантовано. */
const MISSING_QUERY = "ZZZ-неіснуючий-запис-404";

async function expectFilteredListAndReset(
  page: Page,
  route: string,
  searchLabel: string,
  filteredTitle: string,
  emptyTitle: string,
  rowSelector: string
) {
  await loginAsOwner(page);
  await page.goto(route);

  await page.getByLabel(searchLabel).fill(MISSING_QUERY);
  await expect(page.getByText(filteredTitle)).toBeVisible();
  // Стан «ще немає жодного запису» не має змішуватися з фільтрованим.
  await expect(page.getByText(emptyTitle)).toHaveCount(0);

  const reset = page.getByRole("button", { name: "Скинути фільтри" });
  await expect(reset).toBeVisible();
  await reset.click();

  await expect(page.getByLabel(searchLabel)).toHaveValue("");
  await expect(page.locator(rowSelector).first()).toBeVisible();
}

test.describe("HOMEWORK: списки з фільтром і два різні порожні стани", () => {
  test("HOMEWORK: /fleet показує «не знайдено за фільтром» і скидання повертає реєстр ТЗ", async ({
    page,
  }) => {
    await expectFilteredListAndReset(
      page,
      "/fleet",
      "Пошук ТЗ",
      "За обраними фільтрами ТЗ не знайдено",
      "Транспортних засобів ще немає",
      "tbody tr"
    );
  });

  test("HOMEWORK: /drivers показує «не знайдено за фільтром» і скидання повертає список водіїв", async ({
    page,
  }) => {
    await expectFilteredListAndReset(
      page,
      "/drivers",
      "Пошук водіїв",
      "За обраними фільтрами водіїв не знайдено",
      "Водіїв ще немає",
      "tbody tr"
    );
  });

  test("HOMEWORK: /settings показує «не знайдено за фільтром» серед замовників", async ({
    page,
  }) => {
    await expectFilteredListAndReset(
      page,
      "/settings",
      "Пошук замовника",
      "За обраними фільтрами замовників не знайдено",
      "Замовників ще немає",
      "tbody tr"
    );
  });
});