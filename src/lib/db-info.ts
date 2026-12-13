import path from "node:path";

export interface DatabaseTarget {
  provider: "sqlite" | "external";
  /** Абсолютний шлях до SQLite-файлу; для зовнішньої БД (PostgreSQL) — null. */
  filePath: string | null;
}

/**
 * Куди насправді підʼєднаний цей запущений процес.
 *
 * Prisma рахує відносний `file:`-шлях від папки схеми (prisma/), тому
 * діагностика мусить робити те саме — інакше «жива» база й копія виглядали б
 * як різні файли.
 */
export function resolveDatabaseTarget(
  databaseUrl: string | undefined = process.env.DATABASE_URL,
  schemaDir: string = path.resolve(process.cwd(), "prisma")
): DatabaseTarget {
  const url = databaseUrl?.trim() ?? "";
  if (!url.startsWith("file:")) {
    return { provider: "external", filePath: null };
  }

  const raw = url.slice("file:".length);
  if (!raw) {
    return { provider: "sqlite", filePath: null };
  }
  return {
    provider: "sqlite",
    filePath: path.isAbsolute(raw) ? raw : path.resolve(schemaDir, raw),
  };
}
