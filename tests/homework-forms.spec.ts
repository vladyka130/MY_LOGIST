import { expect, test, type Page } from "@playwright/test";
import { prisma } from "../src/lib/prisma";

/**
 * Домашнє завдання, пункт 5: форма за специфікацією (docs/FORMS.md).
 *
 * Існуючий T08 (AC10) уже перевіряє порожні selectи, нульовий кілометраж, нульовий
 * фрахт, форму оплати і порядок дат. Ця смуга закриває правила, яких там немає:
 * дві міжпольні умови, межові значення та захист від подвійного натискання.
 *
 * Усі тести пишуть у ізольовану копію бази (lane `chromium-guard` це перевіряє) і
 * рахують рейси за унікальним маркером в описі вантажу, тож не зачіпають записи
 * інших тестів.
 */
const OWNER_PASSWORD = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";
const suffix = String(Date.now()).slice(-6);
/** База маркера; кожен тест додає свій суфікс, бо рейси рахуються за описом вантажу. */
const markerBase = `HOMEWORK-FORM-${suffix}`;

/**
 * Власні ТЗ, водій і замовник для цих тестів. Форма створює рейси, а рейси
 * посилання на довідники: якщо брати «перший за списком», рейси цього файлу
 * опинялися б прив'язаними до записів інших специв, і їх прибирання в afterAll
 * тих специв падало б на зовнішньому ключі. Тому довідники створюються тут.
 */
const ids = {
  vehicle: `hw-veh-${suffix}`,
  driver: `hw-drv-${suffix}`,
  counterparty: `hw-cnt-${suffix}`,
};

test.beforeAll(async () => {
  await prisma.vehicle.create({
    data: {
      id: ids.vehicle,
      plateNumber: `HW ${suffix}`,
      brand: "Volvo",
      model: "FH",
      year: 2020,
      vin: `HWVIN-${suffix}`,
      currentOdometerKm: 100000,
      fuelNormPer100Km: 32,
      status: "active",
    },
  });
  await prisma.driver.create({
    data: {
      id: ids.driver,
      fullName: `Водій Домашка ${suffix}`,
      phone: "+380671110099",
      salaryScheme: "percent_freight",
      salaryRate: 10,
      perDiemRateUah: 500,
      status: "available",
    },
  });
  await prisma.counterparty.create({
    data: {
      id: ids.counterparty,
      name: `Замовник Домашка ${suffix}`,
      defaultPaymentForm: "F2",
      paymentTermsDays: 10,
    },
  });
});

test.afterAll(async () => {
  const trips = await prisma.trip.findMany({
    where: { vehicleId: ids.vehicle },
    select: { id: true },
  });
  const tripIds = trips.map((trip) => trip.id);
  await prisma.financialTransaction.deleteMany({
    where: { tripId: { in: tripIds } },
  });
  await prisma.driverPayout.deleteMany({ where: { tripId: { in: tripIds } } });
  await prisma.trip.deleteMany({ where: { id: { in: tripIds } } });
  await prisma.vehicle.deleteMany({ where: { id: ids.vehicle } });
  await prisma.driver.deleteMany({ where: { id: ids.driver } });
  await prisma.counterparty.deleteMany({ where: { id: ids.counterparty } });
});

async function loginAsOwner(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Пароль власника").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: "Увійти" }).click();
  await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
}

async function openCreateModal(page: Page) {
  await page.getByRole("button", { name: "Додати рейс" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Додати рейс" })).toBeVisible();
  return dialog;
}

type Dialog = Awaited<ReturnType<typeof openCreateModal>>;

/**
 * Повністю валідна форма рейсу: далі кожен тест змінює лише одне поле, щоб
 * помилка належала саме обраному правилу.
 */
async function fillValidTripForm(
  dialog: Dialog,
  cargoMarker: string,
  overrides: Record<string, string> = {}
) {
  await dialog.getByLabel("Транспортний засіб").selectOption(ids.vehicle);
  await dialog.getByLabel("Водій").selectOption(ids.driver);
  await dialog.getByLabel("Замовник").selectOption(ids.counterparty);

  const values: Record<string, string> = {
    "Точка А (звідки)": "Київ",
    "Точка Б (куди)": "Одеса",
    "Дата виїзду": "2026-12-05",
    "Дата повернення": "2026-12-08",
    "Днів у відрядженні": "4",
    "Кілометраж з вантажем": "300",
    "Кілометраж порожняком": "100",
    "Одометр на виїзді (км)": "100000",
    "Одометр на поверненні (км)": "100400",
    "Опис вантажу": cargoMarker,
    "Завантажено (т)": "20",
    "Вивантажено (т)": "19.5",
    "Фрахт (ціна доставки)": "10000",
    ...overrides,
  };
  for (const [label, value] of Object.entries(values)) {
    await dialog.getByLabel(label).fill(value);
  }
  return dialog;
}

async function submitAndExpectError(
  dialog: Dialog,
  message: string,
  cargoMarker: string
) {
  await dialog.getByRole("button", { name: "Зберегти рейс" }).click();
  await expect(dialog.getByText(message)).toBeVisible();
  // Загальний блок помилки й помилки полів обидва мають role="alert", тож
  // банер шукаємо серед них за текстом.
  await expect(
    dialog
      .getByRole("alert")
      .filter({ hasText: "Перевірте коректність заповнення рейсу" })
  ).toBeVisible();
  // Помилка валідації не має доходити до бази.
  expect(
    await prisma.trip.count({ where: { cargoDescription: cargoMarker } })
  ).toBe(0);
  await expect(dialog).toBeVisible();
}

test.describe("HOMEWORK: форма рейсу за специфікацією docs/FORMS.md", () => {
  test.beforeEach(async ({ page }) => {
    await loginAsOwner(page);
    await page.goto("/trips");
  });

  test("HOMEWORK: точка Б, що дорівнює точці А, блокує збереження рейсу", async ({
    page,
  }) => {
    const dialog = await openCreateModal(page);
    const cargoMarker = `${markerBase}-origin-equal`;
    // Регістр не значення: правило порівнює точки без урахування великих літер.
    await fillValidTripForm(dialog, cargoMarker, { "Точка Б (куди)": "київ" });
    await submitAndExpectError(
      dialog,
      "Точка Б має відрізнятися від точки А",
      cargoMarker
    );
    await expect(dialog.locator("#trip-destination-error")).toBeVisible();
    await expect(dialog.getByLabel("Точка А (звідки)")).toHaveValue("Київ");
  });

  test("HOMEWORK: одометр на поверненні менший за початковий блокує збереження рейсу", async ({
    page,
  }) => {
    const dialog = await openCreateModal(page);
    const cargoMarker = `${markerBase}-odometer`;
    await fillValidTripForm(dialog, cargoMarker, {
      "Одометр на поверненні (км)": "99999",
    });
    await submitAndExpectError(
      dialog,
      "Кінцеве показання одометра не може бути меншим за початкове",
      cargoMarker
    );
    await expect(dialog.locator("#trip-odometerEndKm-error")).toBeVisible();
  });

  test("HOMEWORK: межові значення — 0 і 61 день, тоннаж понад 100 т відхилено", async ({
    page,
  }) => {
    const dialog = await openCreateModal(page);
    const cargoMarker = `${markerBase}-bounds`;
    await fillValidTripForm(dialog, cargoMarker);

    await dialog.getByLabel("Днів у відрядженні").fill("0");
    await submitAndExpectError(
      dialog,
      "Кількість днів у відрядженні має бути не менше 1",
      cargoMarker
    );

    await dialog.getByLabel("Днів у відрядженні").fill("61");
    await submitAndExpectError(
      dialog,
      "Кількість днів у відрядженні не може перевищувати 60",
      cargoMarker
    );

    await dialog.getByLabel("Днів у відрядженні").fill("4");
    await dialog.getByLabel("Завантажено (т)").fill("100.1");
    await submitAndExpectError(
      dialog,
      "Тоннаж завантаження занадто великий",
      cargoMarker
    );

    // Межа приймається: рівно 100 т — валідне значення, рейс створюється.
    await dialog.getByLabel("Завантажено (т)").fill("100");
    await dialog.getByRole("button", { name: "Зберегти рейс" }).click();
    await expect(page.getByText("Рейс успішно збережено")).toBeVisible();
    expect(
      await prisma.trip.count({ where: { cargoDescription: cargoMarker } })
    ).toBe(1);
  });

  test("HOMEWORK: подвійне натискання «Зберегти рейс» створює рівно один рейс", async ({
    page,
  }) => {
    const dialog = await openCreateModal(page);
    const cargoMarker = `${markerBase}-double-click`;
    await fillValidTripForm(dialog, cargoMarker);

    // Затримка тільки для POST: GET-запити реєстру не чіпаємо. Відповідь
    // тримаємо за гейтом, щоб встигнути побачити стан кнопки під час збереження
    // і не отримати «Route is already handled» від unroute завчасно.
    let release = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/trips", async (route) => {
      if (route.request().method() !== "POST") {
        await route.continue();
        return;
      }
      await gate;
      await route.continue();
    });

    const posts: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().endsWith("/api/trips")) {
        posts.push(request.headers()["idempotency-key"] ?? "");
      }
    });

    // Під час збереження кнопка показує «Збереження...», тож імя її стає іншим —
    // ловимо її як єдину submit-кнопку форми.
    const save = dialog.locator('button[type="submit"]');
    await expect(save).toHaveText("Зберегти рейс");
    await save.click();
    // На час збереження кнопка блокується — другий клік користувача не проходить.
    await expect(save).toBeDisabled();
    await expect(save).toContainText("Збереження");
    await expect(dialog.getByRole("button", { name: "Скасувати" })).toBeDisabled();

    release();
    // Route навмисно не знімаємо: `unroute` під час активного запиту дає
    // «Route is already handled», а після розблокування гейта перехоплювач
    // пропускає запити далі без змін. Сторінка все одно знищується з тестом.
    await expect(page.getByText("Рейс успішно збережено")).toBeVisible();
    await expect(dialog).toHaveCount(0);

    // Рівно один запит і ключ ідемпотентності: повтор не створює другого рейса.
    expect(posts).toHaveLength(1);
    expect(posts[0]).not.toBe("");
    expect(
      await prisma.trip.count({ where: { cargoDescription: cargoMarker } })
    ).toBe(1);
  });
});
