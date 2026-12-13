import { defineConfig, devices } from "@playwright/test";
import { copyFileSync, existsSync, mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const PROJECT_ROOT = __dirname;
const DEMO_DB = path.join(PROJECT_ROOT, "prisma", "dev.db");

/** Беремо DATABASE_URL із середовища, а якщо його немає — з .env, як Prisma. */
function readDatabaseUrl(): string {
  const fromEnv = process.env.DATABASE_URL?.trim();
  if (fromEnv) return fromEnv;
  try {
    const line = readFileSync(path.join(PROJECT_ROOT, ".env"), "utf8")
      .split("\n")
      .map((row) => row.trim())
      .find((row) => row.startsWith("DATABASE_URL="));
    return line
      ? line.slice("DATABASE_URL=".length).replace(/^["']|["']$/g, "")
      : "";
  } catch {
    return "";
  }
}

/** SQLite-файл, куди вказує url; для зовнішньої БД (PostgreSQL) — null. */
function resolveSqliteFile(url: string): string | null {
  if (!url.startsWith("file:")) return null;
  const raw = url.slice("file:".length);
  return path.isAbsolute(raw)
    ? raw
    : path.resolve(PROJECT_ROOT, "prisma", raw.replace(/^\.\//, ""));
}

// Тести створюють і правлять записи, тому демо-файл власника не повинен бути
// мішенню: без явного DATABASE_URL готуємо одноразову копію dev.db.
// Конфіг перевиконується в кожному процесі воркера, тож рішення про копію
// приймає головний процес і передає його маркером E2E_DB_COPY — інакше воркери
// порахують інший порт і вдарять по живому серверу на 3000.
const marker = process.env.E2E_DB_COPY;
let isolatedCopy: string | null = null;
if (marker) {
  isolatedCopy = marker;
  process.env.DATABASE_URL = `file:${marker}`;
} else if (
  resolveSqliteFile(readDatabaseUrl()) === DEMO_DB &&
  existsSync(DEMO_DB)
) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "my-logist-e2e-"));
  isolatedCopy = path.join(dir, "e2e.db");
  copyFileSync(DEMO_DB, isolatedCopy);
  process.env.DATABASE_URL = `file:${isolatedCopy}`;
  process.env.E2E_DB_COPY = isolatedCopy;
  console.log(`E2E: ізольована копія демо-бази — ${isolatedCopy}`);
}

// Ізольований прогін бере власний порт, щоб не конфліктувати з dev-сервером
// власника на 3000 (той працює на живій базі й не повинен бути використаним).
const PORT = isolatedCopy ? 3100 : 3000;
const APP_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./tests",
  globalTeardown: "./tests/e2e-teardown.ts",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "html",
  use: {
    baseURL: APP_URL,
    trace: "on-first-retry",
  },
  projects: [
    // Першою йде звірка: тест говорить саме з тією копією, яку готував
    // головний процес, а не з живим сервером на іншому порту.
    {
      name: "chromium-guard",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /e2e-db-guard\.spec\.ts/,
    },
    // Спец «Налаштувань» править спільний рядок appSettings (ставки Ф1/Ф2/Ф3),
    // а решта специв рахує гроші саме за цими ставками, тому ця смуга має
    // завершитися до старту решти, а не йти з нею в паралелі.
    {
      name: "chromium-settings",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /t07-settings\.spec\.ts/,
      dependencies: ["chromium-guard"],
    },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /.*\.spec\.ts/,
      testIgnore: [
        /t07-settings\.spec\.ts/,
        /e2e-db-guard\.spec\.ts/,
        /ac-responsive\.spec\.ts/,
      ],
      dependencies: ["chromium-settings"],
    },
    // Вузький екран окремою смугою: на десктопі contract адаптиву не
    // перевіряється взагалі, бо колони вміщаються без прокрутки.
    {
      name: "chromium-mobile",
      use: { ...devices["Pixel 7"] },
      testMatch: /ac-responsive\.spec\.ts/,
      dependencies: ["chromium"],
    },
  ],
  webServer: {
    command: `npm run dev -- -p ${PORT}`,
    url: APP_URL,
    // Впіймати вже запущений dev-сервер на живій демо-базі означало б втратити
    // ізоляцію, тому з авто-копією сервер завжди піднімаємо власний.
    reuseExistingServer: !process.env.CI && !isolatedCopy,
    timeout: 120 * 1000,
  },
});
