import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { signSessionToken, verifySessionToken } from "@/lib/session";

describe("T04: Хешування пароля (scrypt) та HMAC-сесія", () => {
  it("коректно хешує та перевіряє пароль власника", () => {
    const hash = hashPassword("admin1234");
    expect(hash).toContain(":");
    expect(verifyPassword("admin1234", hash)).toBe(true);
    expect(verifyPassword("wrong-pass", hash)).toBe(false);
    expect(verifyPassword("admin1234", "invalid-format")).toBe(false);
  });

  it("підписує та верифікує токен сесії", async () => {
    const token = await signSessionToken();
    const payload = await verifySessionToken(token);
    expect(payload).not.toBeNull();
    expect(payload?.role).toBe("owner");

    expect(await verifySessionToken(`${token}tampered`)).toBeNull();
    expect(await verifySessionToken(undefined)).toBeNull();
  });
});
