import { expect, test, type Page } from "@playwright/test";

async function loginAsOwner(page: Page) {
  await page.goto("/login");
  await page
    .getByLabel("Пароль власника")
    .fill(process.env.OWNER_INITIAL_PASSWORD ?? "admin1234");
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
}

test.describe("My-LOGIST E2E (поточний стан застосунку)", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsOwner(page);
  });

  test("AC01: Головна панель відображає KPI-картки та бокове меню модулів", async ({
    page,
  }) => {
    await expect(page).toHaveURL(/\/$/);

    const sidebar = page.getByRole("navigation", {
      name: "Основна навігація",
    });
    await expect(sidebar).toBeVisible();

    for (const moduleName of [
      "Головна",
      "Рейси",
      "Витрати",
      "Фінанси",
      "Парк",
      "Водії",
      "Налаштування",
    ]) {
      await expect(
        sidebar.getByRole("button", { name: new RegExp(moduleName) })
      ).toBeVisible();
    }

    await expect(page.getByText("My-LOGIST").first()).toBeVisible();
    await expect(page.getByText("Фактичні надходження")).toBeVisible();
    await expect(page.getByText("Чистий прибуток (Маржа)")).toBeVisible();
  });

  test("AC02: Створення рейсу через форму «+ Додати рейс» додає запис у реєстр", async ({
    page,
  }) => {
    await page.goto("/");

    await page
      .getByRole("navigation", { name: "Основна навігація" })
      .getByRole("button", { name: /Рейси/ })
      .click();

    await page.getByRole("button", { name: "+ Додати рейс" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByLabel(/Звідки \(Точка А\)/).fill("Вінниця");
    await dialog.getByLabel(/Куди \(Точка Б\)/).fill("Одеса");
    await dialog.getByLabel(/Пробіг \(км\)/).fill("480");
    await dialog.getByLabel(/Фрахт \(₴\)/).fill("42000");
    await dialog.getByLabel(/Форма оплати/).selectOption("F2");

    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByText(/Рейс Вінниця → Одеса збережено/)).toBeVisible();
    await expect(
      page.getByRole("cell", { name: /Вінниця → Одеса/ })
    ).toBeVisible();
  });

  test("AC10: Блокування збереження рейсу при невалідному пробігу або фрахті", async ({
    page,
  }) => {
    await page.goto("/");

    await page
      .getByRole("navigation", { name: "Основна навігація" })
      .getByRole("button", { name: /Рейси/ })
      .click();

    await page.getByRole("button", { name: "+ Додати рейс" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    await dialog.getByLabel(/Звідки \(Точка А\)/).fill("Львів");
    await dialog.getByLabel(/Куди \(Точка Б\)/).fill("Київ");
    await dialog.getByLabel(/Пробіг \(км\)/).fill("-540");
    await dialog.getByLabel(/Фрахт \(₴\)/).fill("0");

    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();

    await expect(dialog.getByRole("alert")).toContainText(
      "Маршрут обов’язковий, а кілометраж і сума фрахту мають бути більшими за 0."
    );
    await expect(dialog.getByLabel(/Звідки \(Точка А\)/)).toHaveValue("Львів");
    await expect(dialog.getByLabel(/Куди \(Точка Б\)/)).toHaveValue("Київ");
  });

  test("AC15: Відображення збиткового рейсу та порожнього стану фільтрації (Empty State)", async ({
    page,
  }) => {
    await page.goto("/");

    await page
      .getByRole("navigation", { name: "Основна навігація" })
      .getByRole("button", { name: /Рейси/ })
      .click();

    await expect(page.getByText("TR-2026-0143")).toBeVisible();
    await expect(page.getByText("Нестача -0,8 т")).toBeVisible();

    const searchInput = page.getByLabel("Пошук");
    await searchInput.fill("Неіснуючий маршрут 999");

    await expect(
      page.getByText("За обраними фільтрами рейсів не знайдено")
    ).toBeVisible();

    await page.getByRole("button", { name: "Скинути фільтри" }).click();

    await expect(page.getByText("TR-2026-0143")).toBeVisible();
  });

  test("AC05: Фільтрація рейсів на головній сторінці за оплатою, водієм, авто та статусом «Авто у рейсі»", async ({
    page,
  }) => {
    await page.goto("/");

    const filterGroup = page.getByRole("group", {
      name: "Фільтр рейсів на головній",
    });
    await expect(filterGroup).toBeVisible();

    // Очікує оплату -> TR-2026-0145, TR-2026-0144 видимі; TR-2026-0146 (paid) прихований
    await filterGroup.getByRole("button", { name: "Очікує оплату" }).click();
    await expect(page.getByText("TR-2026-0145")).toBeVisible();
    await expect(page.getByText("TR-2026-0146")).toBeHidden();

    // Оплачені -> TR-2026-0146 видимий; TR-2026-0145 (pending) прихований
    await filterGroup.getByRole("button", { name: "Оплачені" }).click();
    await expect(page.getByText("TR-2026-0146")).toBeVisible();
    await expect(page.getByText("TR-2026-0145")).toBeHidden();

    // Авто у рейсі -> TR-2026-0146 і TR-2026-0144 видимі; TR-2026-0143 прихований
    await filterGroup.getByRole("button", { name: "Авто у рейсі" }).click();
    await expect(page.getByText("TR-2026-0146")).toBeVisible();
    await expect(page.getByText("TR-2026-0144")).toBeVisible();
    await expect(page.getByText("TR-2026-0143")).toBeHidden();

    // Скинути до «Усі» і перевірити фільтр по водію та авто
    await filterGroup.getByRole("button", { name: "Усі" }).click();
    await page.getByLabel("Фільтр по водію").selectOption("Мельник Андрій");
    await expect(page.getByText("TR-2026-0145")).toBeVisible();
    await expect(page.getByText("TR-2026-0146")).toBeHidden();

    await page.getByRole("button", { name: "Скинути фільтри" }).click();
    await page
      .getByLabel("Фільтр по авто")
      .selectOption("Scania R450 • AA 8820 HT");
    await expect(page.getByText("TR-2026-0143")).toBeVisible();
    await expect(page.getByText("TR-2026-0146")).toBeHidden();
  });
});
