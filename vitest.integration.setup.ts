import { execFileSync } from "node:child_process";
import path from "node:path";

/** Окрема файлова БД для інтеграційних тестів (gitignored: prisma/*.db). */
export const INTEGRATION_DATABASE_URL = "file:./test-integration.db";

export const INTEGRATION_SETTINGS_MARKER = "My-LOGIST Integration Test";

export default function setupIntegrationDatabase() {
  execFileSync(
    process.execPath,
    [
      path.resolve("node_modules/prisma/build/index.js"),
      "db",
      "push",
      "--schema",
      "prisma/schema.prisma",
      "--skip-generate",
    ],
    {
      env: { ...process.env, DATABASE_URL: INTEGRATION_DATABASE_URL },
      stdio: ["ignore", "ignore", "pipe"],
    }
  );
}
