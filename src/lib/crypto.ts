import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const IV_HEX = /^[0-9a-fA-F]{24}$/;
const TAG_HEX = /^[0-9a-fA-F]{32}$/;
const CIPHER_HEX = /^[0-9a-fA-F]{2,}$/;
const ZERO_KEY = "0".repeat(64);

function getEncryptionKey(): Buffer {
  const hex = process.env.DATA_ENCRYPTION_KEY;
  if (hex && /^[0-9a-fA-F]{64}$/.test(hex)) {
    if (process.env.NODE_ENV === "production" && hex.toLowerCase() === ZERO_KEY) {
      throw new Error(
        "DATA_ENCRYPTION_KEY не може бути нульовим ключем із .env.example"
      );
    }
    return Buffer.from(hex, "hex");
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "DATA_ENCRYPTION_KEY (64 hex chars) must be configured in production"
    );
  }
  // Детермінований dev-ключ лише для локальної розробки без .env
  return Buffer.from("0".repeat(64), "hex");
}

/**
 * Шифрує рядок за алгоритмом AES-256-GCM у формат `iv:authTag:ciphertext` (hex).
 */
export function encryptAes256Gcm(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Дешифрує рядок формату `iv:authTag:ciphertext` (AES-256-GCM).
 */
export function decryptAes256Gcm(payload: string): string {
  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("Некоректний формат зашифрованих даних");
  }
  const [ivHex, tagHex, dataHex] = parts;
  // Нульовий dev-ключ робить помилки формату «тихими», тому довжину IV,
  // authTag і шифротексту перевіряємо до виклику crypto.
  if (
    !ivHex ||
    !tagHex ||
    !dataHex ||
    !IV_HEX.test(ivHex) ||
    !TAG_HEX.test(tagHex) ||
    !CIPHER_HEX.test(dataHex)
  ) {
    throw new Error("Некоректний формат зашифрованих даних");
  }
  const key = getEncryptionKey();
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

/**
 * Поля, які мають лежати в базі зашифрованими (AGENTS.md §2). VIN сюди не
 * входить: він `@unique`, а випадковий IV робить однакові значення різними,
 * тож унікальність і пошук рівністю перестали б працювати.
 */
export const ENCRYPTED_MODEL_FIELDS: ReadonlySet<string> = new Set([
  "phone",
  "address",
  "edrpou",
]);

/** Форматами `iv:authTag:ciphertext` — тобто значення, які вже зашифровані. */
export function looksEncrypted(value: string): boolean {
  return /^[0-9a-fA-F]{24}:[0-9a-fA-F]{32}:[0-9a-fA-F]{2,}$/.test(value);
}

/** Ідемпотентне шифрування: повторний виклик не подвоює шар. */
export function encryptField(value: string): string {
  return looksEncrypted(value) ? value : encryptAes256Gcm(value);
}

/**
 * Розшифровує те, що схоже на наш шифротекст. Старі записи (і файли копій
 * до появи цього шифрування) лишаються як є, інакше база, наповнена без
 * ключа, робила б весь екран помилкою.
 */
export function decryptField(value: string): string {
  if (!looksEncrypted(value)) return value;
  try {
    return decryptAes256Gcm(value);
  } catch {
    throw new Error(
      "Не вдалося розшифрувати дані з бази: перевірте DATA_ENCRYPTION_KEY"
    );
  }
}
