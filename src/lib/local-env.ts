import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * Next підхоплює `.env` сам, а Prisma CLI, `vite-node` і раннер тестів — ні.
 * Без `DATA_ENCRYPTION_KEY` скрипт шифрував би PII «нульовим» dev-ключем, і
 * застосунок не зміг би прочитати те, що щойно записав, тому значення з файлу
 * підставляємо явно.
 */
let cached: Map<string, string> | null = null;

function parseLocalEnv(): Map<string, string> {
  if (cached) return cached;
  const values = new Map<string, string>();
  const file = path.resolve(process.cwd(), ".env");
  if (existsSync(file)) {
    for (const row of readFileSync(file, "utf8").split("\n")) {
      const line = row.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq < 1) continue;
      values.set(
        line.slice(0, eq).trim(),
        line.slice(eq + 1).trim().replace(/^["']|["']$/g, "")
      );
    }
  }
  cached = values;
  return values;
}

/** Значення з реального середовища, а якщо його немає — з `.env`. */
export function readLocalEnv(name: string): string {
  const fromEnv = process.env[name]?.trim();
  if (fromEnv) return fromEnv;
  return parseLocalEnv().get(name)?.trim() ?? "";
}

/**
 * Заповнює з `.env` лише відсутні змінні: явно передане середовище (CI, `.env.local`,
 * запуск вручну) завжди має вищий пріоритет.
 */
export function applyLocalEnvFallback(names: readonly string[]): void {
  for (const name of names) {
    if (process.env[name]?.trim()) continue;
    const value = parseLocalEnv().get(name);
    if (value) process.env[name] = value;
  }
}
