import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveDatabaseTarget } from "@/lib/db-info";

const SCHEMA_DIR = path.resolve("/repo", "prisma");

describe("Діагностика цілі бази (SEC)", () => {
  it("рахує відносний file:-шлях від папки схеми, як Prisma", () => {
    expect(resolveDatabaseTarget("file:./dev.db", SCHEMA_DIR)).toEqual({
      provider: "sqlite",
      filePath: path.resolve(SCHEMA_DIR, "dev.db"),
    });
    expect(resolveDatabaseTarget("file:dev.db", SCHEMA_DIR)).toEqual({
      provider: "sqlite",
      filePath: path.resolve(SCHEMA_DIR, "dev.db"),
    });
  });

  it("абсолютний шлях копії повертає без змін", () => {
    expect(
      resolveDatabaseTarget("file:/tmp/my-logist-e2e-abc/e2e.db", SCHEMA_DIR)
    ).toEqual({
      provider: "sqlite",
      filePath: "/tmp/my-logist-e2e-abc/e2e.db",
    });
  });

  it("зовнішню БД не називає SQLite-файлом і не витягує рядок підключення", () => {
    expect(
      resolveDatabaseTarget(
        "postgresql://user:secret@db.internal:5432/mylogist?sslmode=require",
        SCHEMA_DIR
      )
    ).toEqual({ provider: "external", filePath: null });
    expect(resolveDatabaseTarget("", SCHEMA_DIR).provider).toBe("external");
    expect(resolveDatabaseTarget(undefined, SCHEMA_DIR).provider).toBe(
      "external"
    );
  });
});
