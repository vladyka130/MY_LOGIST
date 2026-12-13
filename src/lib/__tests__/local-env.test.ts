import { existsSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { applyLocalEnvFallback, readLocalEnv } from "@/lib/local-env";

/**
 * `vite-node`, Prisma CLI та раннер тестів не завантажують `.env`, а Next —
 * так. Різниця виглядає як «шифрування зламалося», тому пріоритети тут
 * зафіксовані тестом: явне середовище завжди перемагає файл.
 */
const PROBE = "MY_LOGIST_PROBE_VALUE";
const MISSING = "MY_LOGIST_PROBE_MISSING";
const hasEnvFile = existsSync(path.resolve(process.cwd(), ".env"));

describe("local-env: значення для скриптів і тестів", () => {
  afterEach(() => {
    delete process.env[PROBE];
    delete process.env[MISSING];
  });

  it("явне значення середовища не перезаписується з .env", () => {
    process.env[PROBE] = "з-середовища";

    applyLocalEnvFallback([PROBE]);

    expect(process.env[PROBE]).toBe("з-середовища");
    expect(readLocalEnv(PROBE)).toBe("з-середовища");
  });

  it("відсутньої змінної не створює", () => {
    applyLocalEnvFallback([MISSING]);

    expect(process.env[MISSING]).toBeUndefined();
    expect(readLocalEnv(MISSING)).toBe("");
  });

  it.skipIf(!hasEnvFile)("DATABASE_URL береться з .env, коли його не передали", () => {
    const fromEnv = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;

    expect(readLocalEnv("DATABASE_URL")).toMatch(/^file:/);

    if (fromEnv) process.env.DATABASE_URL = fromEnv;
  });
});
