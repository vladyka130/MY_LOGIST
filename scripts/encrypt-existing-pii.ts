/**
 * Дошифрування PII, яке лежить у базі відкритим текстом.
 *
 * Хук у `src/lib/prisma.ts` шифрує лише ті записи, що входять через застосунок,
 * тож база, наповнена до нього (сид, старі копії, імпорти), лишається з
 * відкритими телефонами, адресами та ЄДРПОУ. Скрипт перекладає саме такі
 * рядки, тому його можна запускати повторно: зашифроване він не чіпає.
 *
 *   npx vite-node scripts/encrypt-existing-pii.ts            # лише звірка
 *   npx vite-node scripts/encrypt-existing-pii.ts --apply    # запис
 */
import { existsSync } from "node:fs";
import path from "node:path";
import type { Prisma } from "@prisma/client";
import { encryptField, looksEncrypted } from "../src/lib/crypto";
import { applyLocalEnvFallback, readLocalEnv } from "../src/lib/local-env";
import { prismaRaw } from "../src/lib/prisma";

const APPLY = process.argv.includes("--apply");
const root = process.cwd();

/** `file:./dev.db` у .env рахується від папки `prisma/`, як у Prisma. */
function describeTarget(url: string): string {
  return url.startsWith("file:")
    ? `SQLite: ${path.resolve(root, "prisma", url.slice("file:".length).replace(/^\.\//, ""))}`
    : "зовнішня база даних (PostgreSQL)";
}

/** Імена полів і зашифровані значення для одного рядка. */
type PlainValues = Record<string, string>;

interface Report {
  id: string;
  label: string;
  fields: string[];
  preview: string;
}

interface DriverPatch extends Report {
  data: Prisma.DriverUpdateInput;
}

interface CounterpartyPatch extends Report {
  data: Prisma.CounterpartyUpdateInput;
}

function plainFields(values: Record<string, string | null>): PlainValues {
  const out: PlainValues = {};
  for (const [field, value] of Object.entries(values)) {
    if (typeof value === "string" && value.length > 0 && !looksEncrypted(value)) {
      out[field] = value;
    }
  }
  return out;
}

/** Перші символи значення: у лог не повинен потрапляти весь номер чи адреса. */
function mask(value: string): string {
  return value.length <= 4
    ? "•".repeat(value.length)
    : `${value.slice(0, 4)}… (${value.length} симв.)`;
}

function previewOf(values: PlainValues): string {
  return Object.entries(values)
    .map(([field, value]) => `${field}=${mask(value)}`)
    .join(", ");
}

function reportOf(id: string, label: string, values: PlainValues): Report {
  return { id, label, fields: Object.keys(values), preview: previewOf(values) };
}

function toDriverPatch(
  row: { id: string; fullName: string; phone: string; address: string | null },
  values: PlainValues
): DriverPatch {
  const data: Prisma.DriverUpdateInput = {};
  if (values.phone) data.phone = encryptField(values.phone);
  if (values.address) data.address = encryptField(values.address);
  return { ...reportOf(row.id, row.fullName, values), data };
}

function toCounterpartyPatch(
  row: { id: string; name: string; edrpou: string | null; phone: string | null },
  values: PlainValues
): CounterpartyPatch {
  const data: Prisma.CounterpartyUpdateInput = {};
  if (values.phone) data.phone = encryptField(values.phone);
  if (values.edrpou) data.edrpou = encryptField(values.edrpou);
  return { ...reportOf(row.id, row.name, values), data };
}

async function collectPlain() {
  const [drivers, counterparties] = await Promise.all([
    prismaRaw.driver.findMany({
      select: { id: true, fullName: true, phone: true, address: true },
      orderBy: { fullName: "asc" },
    }),
    prismaRaw.counterparty.findMany({
      select: { id: true, name: true, edrpou: true, phone: true },
      orderBy: { name: "asc" },
    }),
  ]);

  return {
    drivers: drivers
      .map((row) =>
        toDriverPatch(row, plainFields({ phone: row.phone, address: row.address }))
      )
      .filter((patch) => patch.fields.length > 0),
    counterparties: counterparties
      .map((row) =>
        toCounterpartyPatch(
          row,
          plainFields({ phone: row.phone, edrpou: row.edrpou })
        )
      )
      .filter((patch) => patch.fields.length > 0),
    driverTotal: drivers.length,
    counterpartyTotal: counterparties.length,
  };
}

function countFields(rows: ReadonlyArray<Report>): number {
  return rows.reduce((sum, row) => sum + row.fields.length, 0);
}

async function main() {
  const databaseUrl = readLocalEnv("DATABASE_URL");
  if (!databaseUrl) {
    console.error("Помилка: DATABASE_URL не задано і .env не знайдено.");
    process.exit(1);
  }
  process.env.DATABASE_URL = databaseUrl;
  if (databaseUrl.startsWith("file:") && !existsSync(path.join(root, "prisma"))) {
    console.error("Помилка: папка prisma/ не знайдена — запускайте з кореня проєкту.");
    process.exit(1);
  }

  applyLocalEnvFallback(["DATA_ENCRYPTION_KEY"]);
  const key = process.env.DATA_ENCRYPTION_KEY ?? "";
  if (!/^[0-9a-fA-F]{64}$/.test(key)) {
    console.error(
      "Помилка: DATA_ENCRYPTION_KEY (64 hex) немає ні в середовищі, ні в .env.\n" +
        "Без ключа скрипт зашифрував би дані «нульовим» dev-ключем, і застосунок " +
        "з іншим ключем їх уже не прочитає."
    );
    process.exit(1);
  }
  if (/^0+$/.test(key)) {
    console.warn("Увага: ключ нульовий — це прийнятно лише для локальної демо-бази.");
  }

  console.log(`Цільова БД: ${describeTarget(databaseUrl)}`);
  console.log(APPLY ? "Режим: запис (--apply)" : "Режим: лише звірка (без запису)");

  const before = await collectPlain();
  const rows: ReadonlyArray<Report> = [...before.drivers, ...before.counterparties];
  const fieldCount = countFields(rows);

  console.log(
    `У базі ${before.driverTotal} водіїв і ${before.counterpartyTotal} замовників. ` +
      `Відкритих полів для дошифрування: ${fieldCount}.`
  );
  for (const row of rows.slice(0, 10)) {
    console.log(`  ${row.label} — ${row.preview}`);
  }
  if (rows.length > 10) console.log(`  … та ще ${rows.length - 10} рядків`);

  if (!APPLY) {
    console.log(
      fieldCount === 0
        ? "Усе вже зашифровано, запис не потрібен."
        : "Нічого не змінено. Для запису додайте --apply."
    );
    return;
  }

  for (const row of before.drivers) {
    await prismaRaw.driver.update({ where: { id: row.id }, data: row.data });
  }
  for (const row of before.counterparties) {
    await prismaRaw.counterparty.update({ where: { id: row.id }, data: row.data });
  }

  const after = await collectPlain();
  const remaining = countFields([...after.drivers, ...after.counterparties]);
  console.log(
    remaining === 0
      ? `Готово: зашифровано ${fieldCount} полів, відкритого PII у базі не лишилось.`
      : `Увага: після запису ${remaining} полів усе ще відкриті.`
  );
}

main()
  .catch((error: unknown) => {
    console.error(`Помилка: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(() => {
    void prismaRaw.$disconnect();
  });
