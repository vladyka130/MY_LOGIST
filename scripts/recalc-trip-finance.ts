/**
 * Одноразова звірка підсумків рейсів із журналом «Фінанси».
 *
 * За замовчуванням лише друкує відмінності (dry-run) і нічого не змінює.
 * Запис виконується лише з прапорцем --apply:
 *   npx vite-node scripts/recalc-trip-finance.ts            # звірка
 *   npx vite-node scripts/recalc-trip-finance.ts --apply    # перерахунок
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { computeTripTotals, recalculateTripFinance } from "../src/lib/trips-service";

const APPLY = process.argv.includes("--apply");
const root = process.cwd();

function resolveDatabaseUrl(): string {
  const fromEnv = process.env.DATABASE_URL?.trim();
  if (fromEnv) return fromEnv;
  const envPath = path.join(root, ".env");
  if (!existsSync(envPath)) {
    console.error("Помилка: DATABASE_URL не задано і .env не знайдено.");
    process.exit(1);
  }
  const line = readFileSync(envPath, "utf8")
    .split("\n")
    .map((row) => row.trim())
    .find((row) => row.startsWith("DATABASE_URL="));
  if (!line) {
    console.error("Помилка: у .env немає рядка DATABASE_URL.");
    process.exit(1);
  }
  return line.slice("DATABASE_URL=".length).replace(/^["']|["']$/g, "");
}

function describeTarget(url: string): string {
  return url.startsWith("file:")
    ? `SQLite: ${path.resolve(root, "prisma", url.slice("file:".length).replace(/^\.\//, ""))}`
    : "зовнішня база даних (PostgreSQL)";
}

async function main() {
  const databaseUrl = resolveDatabaseUrl();
  process.env.DATABASE_URL = databaseUrl;
  console.log(`Цільова БД: ${describeTarget(databaseUrl)}`);
  console.log(APPLY ? "Режим: запис (--apply)" : "Режим: лише звірка (без запису)");

  const prisma = new PrismaClient();
  const trips = await prisma.trip.findMany({
    orderBy: [{ startDate: "desc" }, { tripNumber: "desc" }],
    select: {
      id: true,
      tripNumber: true,
      startDate: true,
      status: true,
      totalExpensesUah: true,
      netProfitUah: true,
      _count: {
        select: { financialTransactions: true, driverPayouts: true },
      },
    },
  });

  const expenseRows = await prisma.financialTransaction.groupBy({
    by: ["tripId"],
    where: { type: "expense", tripId: { not: null } },
    _count: { _all: true },
  });
  const expenseCounts = new Map<string, number>();
  for (const row of expenseRows) {
    if (row.tripId !== null) {
      expenseCounts.set(row.tripId, row._count._all);
    }
  }

  const skipped: string[] = [];
  const drift: Array<{
    id: string;
    tripNumber: string;
    manualOnly: boolean;
    from: { totalExpensesUah: number; netProfitUah: number };
    to: { totalExpensesUah: number; netProfitUah: number };
  }> = [];

  for (const trip of trips) {
    // Рейс без жодного запису в журналі та без нарахувань: перерахунок
    // обнулив би його підсумки, тому такий рейс лише показуємо, але не чіпаємо.
    if (trip._count.financialTransactions === 0 && trip._count.driverPayouts === 0) {
      skipped.push(`${trip.tripNumber} (${trip.id}, статус ${trip.status})`);
      continue;
    }
    const recomputed = await computeTripTotals(prisma, trip.id);
    if (
      recomputed.totalExpensesUah !== trip.totalExpensesUah ||
      recomputed.netProfitUah !== trip.netProfitUah
    ) {
      drift.push({
        id: trip.id,
        tripNumber: trip.tripNumber,
        manualOnly: (expenseCounts.get(trip.id) ?? 0) === 0,
        from: {
          totalExpensesUah: trip.totalExpensesUah,
          netProfitUah: trip.netProfitUah,
        },
        to: recomputed,
      });
    }
  }

  console.log(
    `\nРейсів у базі: ${trips.length}. Розбіжностей із журналом: ${drift.length}. ` +
      `Пропущено (порожній журнал): ${skipped.length}`
  );
  for (const row of drift) {
    console.log(
      `  ${row.tripNumber} (${row.id}, ${row.to.netProfitUah - row.from.netProfitUah >= 0 ? "+" : ""}${
        row.to.netProfitUah - row.from.netProfitUah
      } до прибутку): витрати ${row.from.totalExpensesUah} → ${row.to.totalExpensesUah}, ` +
        `прибуток ${row.from.netProfitUah} → ${row.to.netProfitUah}` +
        (row.manualOnly
          ? "  ⚠ видатків у журналі немає — поточні цифри введені вручну, перерахунок їх знехтує"
          : "")
    );
  }
  for (const row of skipped) {
    console.log(`  пропущено: ${row} — підсумки введені вручну, у журналі записів немає`);
  }

  if (!APPLY) {
    console.log("\nЗміни не записано. Додайте --apply, щоб перерахувати підсумки.");
    await prisma.$disconnect();
    return;
  }

  let updated = 0;
  for (const row of drift) {
    await recalculateTripFinance(prisma, row.id);
    updated += 1;
  }
  console.log(`\nПерераховано підсумків рейсів: ${updated}`);
  await prisma.$disconnect();
}

void main().catch(async (error) => {
  console.error("Помилка перерахунку:", error instanceof Error ? error.message : error);
  process.exit(1);
});
