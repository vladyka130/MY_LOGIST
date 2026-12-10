import { defineConfig } from "vitest/config";
import path from "path";
import { INTEGRATION_DATABASE_URL } from "./vitest.integration.setup";

const alias = { "@": path.resolve(__dirname, "./src") };

export default defineConfig({
  esbuild: {
    jsx: "automatic",
  },
  resolve: { alias },
  test: {
    // Інтеграційні тести спільно використовують одну ізольовану БД —
    // файли мають виконуватися послідовно, без паралельних resetDatabase()
    fileParallelism: false,
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "node",
          include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
          exclude: ["src/**/*.integration.test.ts", "**/node_modules/**"],
        },
      },
      {
        extends: true,
        test: {
          name: "integration",
          environment: "node",
          include: ["src/**/*.integration.test.ts"],
          env: { DATABASE_URL: INTEGRATION_DATABASE_URL },
          globalSetup: ["./vitest.integration.setup.ts"],
        },
      },
    ],
  },
});
