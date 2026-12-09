import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export function hashPassword(plainPassword: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(plainPassword, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(
  plainPassword: string,
  storedHash: string
): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const expectedBuf = Buffer.from(expectedHex, "hex");
    const derivedBuf = scryptSync(plainPassword, salt, 64);
    if (expectedBuf.length !== derivedBuf.length) return false;
    return timingSafeEqual(expectedBuf, derivedBuf);
  } catch {
    return false;
  }
}
