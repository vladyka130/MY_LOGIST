import { describe, expect, it } from "vitest";
import {
  ENCRYPTED_MODEL_FIELDS,
  decryptAes256Gcm,
  decryptField,
  encryptAes256Gcm,
  encryptField,
  looksEncrypted,
} from "@/lib/crypto";
import {
  appSettingsUpdateSchema,
  counterpartyCreateSchema,
} from "@/lib/validators";

describe("T07: Шифрування AES-256-GCM та валідатори налаштувань/замовників", () => {
  it("шифрує та дешифрує рядок через AES-256-GCM і відхиляє підмінені дані", () => {
    const secret = "salt123:hash456";
    const encrypted = encryptAes256Gcm(secret);

    expect(encrypted.split(":")).toHaveLength(3);
    expect(encrypted).not.toContain(secret);
    expect(decryptAes256Gcm(encrypted)).toBe(secret);

    const tampered = `${encrypted.slice(0, -2)}ff`;
    expect(() => decryptAes256Gcm(tampered)).toThrow();
  });

  it("відхиляє битий формат шифротексту до виклику crypto", () => {
    const encrypted = encryptAes256Gcm("salt123:hash456");
    const [iv, tag, data] = encrypted.split(":");

    expect(() => decryptAes256Gcm(`${iv?.slice(0, 20)}:${tag}:${data}`)).toThrow(
      "Некоректний формат зашифрованих даних"
    );
    expect(() => decryptAes256Gcm(`${iv}:${tag?.slice(0, 20)}:${data}`)).toThrow(
      "Некоректний формат зашифрованих даних"
    );
    expect(() => decryptAes256Gcm(`${iv}:${tag}:`)).toThrow(
      "Некоректний формат зашифрованих даних"
    );
    expect(() => decryptAes256Gcm(`${iv}:${tag}:zzzz`)).toThrow(
      "Некоректний формат зашифрованих даних"
    );
    expect(() => decryptAes256Gcm("не-три-частини")).toThrow(
      "Некоректний формат зашифрованих даних"
    );
  });

  it("валідує налаштування Ф1/Ф2/Ф3 та створення замовника", () => {
    expect(
      appSettingsUpdateSchema.safeParse({
        taxRateF1Percent: 20,
        taxRateF2Percent: 5,
        taxRateF3Percent: 0,
      }).success
    ).toBe(true);

    expect(
      appSettingsUpdateSchema.safeParse({
        taxRateF2Percent: 150,
      }).success
    ).toBe(false);

    expect(
      counterpartyCreateSchema.safeParse({
        name: "ТОВ «Схід-Транс»",
        defaultPaymentForm: "F1",
        paymentTermsDays: 10,
      }).success
    ).toBe(true);
  });

  it("поля бази, обіцяні AGENTS.md §2 зашифрованими, перелічені явно", () => {
    expect([...ENCRYPTED_MODEL_FIELDS].sort()).toEqual([
      "address",
      "edrpou",
      "phone",
    ]);
    // VIN — @unique: випадковий IV зробив би однакові VIN різними, тож
    // унікальність і пошук рівністю перестали б працювати.
    expect(ENCRYPTED_MODEL_FIELDS.has("vin")).toBe(false);
  });

  it("encryptField ідемпотентний, а decryptField терпимий до рядків без шифрування", () => {
    const phone = "+380501111111";
    const once = encryptField(phone);

    expect(looksEncrypted(once)).toBe(true);
    expect(encryptField(once)).toBe(once);
    expect(decryptField(once)).toBe(phone);

    // Рядки, наповнені до шифрування, не повинні робити екран помилкою.
    expect(decryptField(phone)).toBe(phone);
    expect(decryptField("")).toBe("");
  });

  it("decryptField повідомляє про причину, коли ключ не той", () => {
    const foreign = encryptAes256Gcm("тел+380");
    const saved = process.env.DATA_ENCRYPTION_KEY;
    process.env.DATA_ENCRYPTION_KEY = "f".repeat(64);
    try {
      expect(() => decryptField(foreign)).toThrow("перевірте DATA_ENCRYPTION_KEY");
    } finally {
      if (saved === undefined) delete process.env.DATA_ENCRYPTION_KEY;
      else process.env.DATA_ENCRYPTION_KEY = saved;
    }
  });
});
