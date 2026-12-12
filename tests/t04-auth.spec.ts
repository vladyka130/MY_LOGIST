import { expect, test } from "@playwright/test";

test.describe("T04: Авторизація власника (/login) та захист маршрутів", () => {
  test("T04 (AC12): Неавторизований перехід на /finance перенаправляє на /login, а невірний пароль очищує поле", async ({
    page,
  }) => {
    await page.goto("/finance");
    await expect(page).toHaveURL(/\/login$/);

    const passwordInput = page.getByLabel("Пароль власника");
    await passwordInput.fill("wrong-password-123");
    await page.getByRole("button", { name: "Увійти" }).click();

    await expect(
      page.getByText("Невірний пароль. Спробуйте ще раз")
    ).toBeVisible();
    await expect(passwordInput).toHaveValue("");

    const meRes = await page.request.get("/api/auth/me");
    expect(meRes.status()).toBe(401);
  });

  test("T04 (AC01): Успішна авторизація на /login відкриває головну панель / та підтримує вихід", async ({
    page,
  }) => {
    await page.goto("/login");

    const passwordInput = page.getByLabel("Пароль власника");
    await expect(passwordInput).toHaveAttribute("type", "password");

    await page.getByRole("button", { name: "Показати пароль" }).click();
    await expect(passwordInput).toHaveAttribute("type", "text");

    await passwordInput.fill(process.env.OWNER_INITIAL_PASSWORD ?? "admin1234");
    await page.getByRole("button", { name: "Увійти" }).click();

    await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
    await page.waitForLoadState("networkidle");
    await expect(
      page.getByText("Фактичні надходження", { exact: true })
    ).toBeVisible();

    const sidebar = page.getByRole("navigation", {
      name: "Основна навігація",
    });
    for (const moduleName of [
      "Головна",
      "Рейси",
      "Фінанси",
      "Парк",
      "Водії",
      "Налаштування",
    ]) {
      await expect(
        sidebar.getByRole("link", { name: new RegExp(moduleName) })
      ).toBeVisible();
    }

    await page.getByRole("button", { name: /Вихід/ }).click();
    await expect(page).toHaveURL(/\/login$/, { timeout: 15000 });

    const meRes = await page.request.get("/api/auth/me");
    expect(meRes.status()).toBe(401);
  });

  test("T04 SEC: заголовки безпеки не ламають гідратацію, а API не кешується", async ({
    page,
  }) => {
    const cspErrors: string[] = [];
    page.on("console", (message) => {
      if (
        message.type() === "error" &&
        message.text().includes("Content Security Policy")
      ) {
        cspErrors.push(message.text());
      }
    });

    const loginResponse = await page.goto("/login");
    const headers = loginResponse?.headers() ?? {};

    expect(headers["content-security-policy"]).toContain(
      "frame-ancestors 'none'"
    );
    expect(headers["content-security-policy"]).toContain("base-uri 'self'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("no-referrer");
    expect(headers["permissions-policy"]).toContain("geolocation=()");

    await page
      .getByLabel("Пароль власника")
      .fill(process.env.OWNER_INITIAL_PASSWORD ?? "admin1234");
    await page.getByRole("button", { name: "Увійти" }).click();
    await expect(page).toHaveURL(/\/$/, { timeout: 15000 });
    await expect(
      page.getByText("Фактичні надходження", { exact: true })
    ).toBeVisible();
    expect(cspErrors).toEqual([]);

    const dashboard = await page.request.get("/api/dashboard");
    expect(dashboard.status()).toBe(200);
    expect(dashboard.headers()["cache-control"]).toContain("no-store");
    expect(dashboard.headers()["content-security-policy"]).toContain(
      "frame-ancestors"
    );
  });
});
