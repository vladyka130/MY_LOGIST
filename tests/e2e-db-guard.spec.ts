import { test, expect } from "@playwright/test";

/**
 * Перший тест смуги: переконується, що сервер, з яким говорять тести, тримає
 * ізольовану копію демо-бази, а не живий prisma/dev.db власника. Конфіг
 * Playwright виконується в кількох процесах, і без такої звірки розбіжність
 * між ними пройшла б непомітно — просто замість копії порівнявся б живий файл.
 */
test("SEC: E2E говорить з копією демо-бази, а не з живою", async ({
  request,
}) => {
  const copy = process.env.E2E_DB_COPY;
  test.skip(!copy, "DATABASE_URL задано вручну — ізоляцію обрав власник");

  const login = await request.post("/api/auth/login", {
    data: { password: process.env.OWNER_INITIAL_PASSWORD ?? "admin1234" },
  });
  expect(login.ok()).toBeTruthy();

  const response = await request.get("/api/system/db");
  expect(response.status()).toBe(200);

  const body = (await response.json()) as {
    database: { provider: string; file: string | null };
  };
  expect(body.database.provider).toBe("sqlite");
  expect(body.database.file).toBe(copy);
});
