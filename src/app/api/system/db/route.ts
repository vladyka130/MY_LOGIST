import { NextResponse } from "next/server";
import { resolveDatabaseTarget } from "@/lib/db-info";

/**
 * Діагностика: до якого саме файла бази підʼєднаний цей запущений сервер.
 * Шлях у файловій системі — внутрішня інформація, тому в продакшені
 * повертаємо лише тип сховища.
 */
export async function GET() {
  const target = resolveDatabaseTarget();

  return NextResponse.json({
    database: {
      provider: target.provider,
      file: process.env.NODE_ENV === "production" ? null : target.filePath,
    },
  });
}
