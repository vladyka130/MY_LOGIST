import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "html",
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [
    // Спец «Налаштувань» править спільний рядок appSettings (ставки Ф1/Ф2/Ф3),
    // а решта специв рахує гроші саме за цими ставками, тому ця смуга має
    // завершитися до старту решти, а не йти з нею в паралелі.
    {
      name: "chromium-settings",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /t07-settings\.spec\.ts/,
    },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
      testMatch: /.*\.spec\.ts/,
      testIgnore: /t07-settings\.spec\.ts/,
      dependencies: ["chromium-settings"],
    },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120 * 1000,
  },
});
