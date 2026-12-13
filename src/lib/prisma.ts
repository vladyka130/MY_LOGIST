import { PrismaClient } from "@prisma/client";
import {
  ENCRYPTED_MODEL_FIELDS,
  decryptField,
  encryptField,
} from "./crypto";

const WRITE_ARGUMENT_KEYS = ["data", "create", "update"] as const;
const WRITE_OPERATIONS = new Set([
  "create",
  "createMany",
  "createManyAndReturn",
  "update",
  "updateMany",
  "upsert",
]);

type PlainObject = Record<string, unknown>;

/**
 * Dates, Buffers та класи Prisma лишаємо як є: Deep-обхід має чіпати лише
 * звичайні об'єкти, інакше Prisma отримав би замість дати порожній об'єкт.
 */
function isPlainObject(value: unknown): value is PlainObject {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value) as object | null;
  return proto === Object.prototype || proto === null;
}

function mapFields(node: unknown, transform: (value: string) => string): unknown {
  if (Array.isArray(node)) return node.map((item) => mapFields(item, transform));
  if (!isPlainObject(node)) return node;
  const result: PlainObject = {};
  for (const [key, value] of Object.entries(node)) {
    result[key] =
      ENCRYPTED_MODEL_FIELDS.has(key) && typeof value === "string" && value
        ? transform(value)
        : mapFields(value, transform);
  }
  return result;
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const base =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = base;
}

/**
 * Клиєнт без PII-перетворень. Потрібен там, де навмисно працюють із тим, що
 * реально лежить у файлі бази, — наприклад, резервна копія має винести
 * зашифровані значення, а не відкриті.
 */
export const prismaRaw = base;

/**
 * Шифрування чутливих полів на межі доступу до бази, а не в кожному маршруті:
 * PII пишуть рейси, форми водіїв і контрагентів та відновлення копії, і
 * будь-яка забувлена гілка лишила б у файлі бази відкритий номер телефона.
 *
 * Тип лишаємо `PrismaClient`: перетворення прозорі — форми запитів і відповідей
 * ті самі, що без хука, а сервіси працюють із `Prisma.TransactionClient`, який
 * інакше розійшовся б із розширеним клієнтом у кожному виклику.
 */
const piiClient = base.$extends({
  query: {
    $allModels: {
      async $allOperations({ operation, args, query }) {
        const outgoing = WRITE_OPERATIONS.has(operation)
          ? withWritePayload(args, (value) => mapFields(value, encryptField))
          : args;
        const result = await query(outgoing as Parameters<typeof query>[0]);
        return mapFields(result, decryptField);
      },
    },
  },
});

export const prisma = piiClient as unknown as PrismaClient;

/** Перетворює лише ту частину аргументів, яка є даними запиту. */
function withWritePayload(
  args: unknown,
  transform: (value: unknown) => unknown
): unknown {
  if (!isPlainObject(args)) return args;
  const result: PlainObject = { ...args };
  for (const key of WRITE_ARGUMENT_KEYS) {
    if (key in result) result[key] = transform(result[key]);
  }
  return result;
}
