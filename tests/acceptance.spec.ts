import { expect, test, type Page } from "@playwright/test";

async function loginAsOwner(page: Page) {
  await page.goto("/login");
  await page
    .getByLabel("Пароль власника")
    .fill(process.env.OWNER_INITIAL_PASSWORD ?? "admin1234");
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Фактичні надходження")).toBeVisible();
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
    await page
      .getByRole("navigation", { name: "Основна навігація" })
      .getByRole("button", { name: /Рейси/ })
      .click();

    await expect(
      page.getByText("За обраними фільтрами рейсів не знайдено")
    ).toBeVisible();

    await page.getByRole("button", { name: "+ Додати рейс" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/Звідки \(Точка А\)/).fill("Полтава");
    await dialog.getByLabel(/Куди \(Точка Б\)/).fill("Миколаїв");
    await dialog.getByLabel(/Пробіг \(км\)/).fill("1500");
    await dialog.getByLabel(/Фрахт \(₴\)/).fill("10000");
    await dialog.getByLabel(/Форма оплати/).selectOption("F3");
    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();

    await expect(
      page.getByRole("cell", { name: /Полтава → Миколаїв/ })
    ).toBeVisible();

    const searchInput = page.getByLabel("Пошук");
    await searchInput.fill("Неіснуючий маршрут 999");

    await expect(
      page.getByText("За обраними фільтрами рейсів не знайдено")
    ).toBeVisible();

    await page.getByRole("button", { name: "Скинути фільтри" }).click();
    await expect(
      page.getByRole("cell", { name: /Полтава → Миколаїв/ })
    ).toBeVisible();
  });

  test("AC05: Фільтрація рейсів на головній сторінці за оплатою, водієм, авто та статусом «Авто у рейсі»", async ({
    page,
  }) => {
    // Додаємо два рейси через вкладку «Рейси»: оплачений (F3) та очікує оплати (F2)
    await page
      .getByRole("navigation", { name: "Основна навігація" })
      .getByRole("button", { name: /Рейси/ })
      .click();

    await page.getByRole("button", { name: "+ Додати рейс" }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel(/Звідки \(Точка А\)/).fill("Київ");
    await dialog.getByLabel(/Куди \(Точка Б\)/).fill("Одеса");
    await dialog.getByLabel(/Пробіг \(км\)/).fill("480");
    await dialog.getByLabel(/Фрахт \(₴\)/).fill("48000");
    await dialog.getByLabel(/Форма оплати/).selectOption("F3");
    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();

    await page.getByRole("button", { name: "+ Додати рейс" }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel(/Звідки \(Точка А\)/).fill("Львів");
    await dialog.getByLabel(/Куди \(Точка Б\)/).fill("Дніпро");
    await dialog.getByLabel(/Пробіг \(км\)/).fill("950");
    await dialog.getByLabel(/Фрахт \(₴\)/).fill("62000");
    await dialog.getByLabel(/Форма оплати/).selectOption("F2");
    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();

    await page
      .getByRole("navigation", { name: "Основна навігація" })
      .getByRole("button", { name: /Головна/ })
      .click();

    const filterGroup = page.getByRole("group", {
      name: "Фільтр рейсів на головній",
    });
    await expect(filterGroup).toBeVisible();

    await filterGroup.getByRole("button", { name: "Очікує оплату" }).click();
    await expect(
      page.getByRole("cell", { name: /Львів → Дніпро/ })
    ).toBeVisible();
    await expect(
      page.getByRole("cell", { name: /Київ → Одеса/ })
    ).toBeHidden();

    await filterGroup.getByRole("button", { name: "Оплачені" }).click();
    await expect(
      page.getByRole("cell", { name: /Київ → Одеса/ })
    ).toBeVisible();
    await expect(
      page.getByRole("cell", { name: /Львів → Дніпро/ })
    ).toBeHidden();

    await filterGroup.getByRole("button", { name: "Авто у рейсі" }).click();
    await expect(
      page.getByText("За вибраними фільтрами рейсів не знайдено")
    ).toBeVisible();

    await page.getByRole("button", { name: "Скинути всі фільтри" }).click();
    await page.getByLabel("Фільтр по водію").selectOption("Коваленко Сергій");
    await expect(
      page.getByRole("cell", { name: /Київ → Одеса/ })
    ).toBeVisible();

    await page
      .getByLabel("Фільтр по авто")
      .selectOption("DAF XF 105 • AA 4821 KO");
    await expect(
      page.getByRole("cell", { name: /Львів → Дніпро/ })
    ).toBeVisible();
  });
});
