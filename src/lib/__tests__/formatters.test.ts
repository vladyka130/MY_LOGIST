import { describe, expect, it } from "vitest";
import {
  formatNumberSpaces,
  formatPlainUah,
  formatSignedUah,
  isoToUaDate,
  paymentFormLabel,
} from "@/lib/formatters";

describe("Форматування сум для українського інтерфейсу", () => {
  it("цілі гривні показує без копійок, з розділювачем розрядів", () => {
    expect(formatPlainUah(42000)).toBe("42 000 ₴");
    expect(formatPlainUah(0)).toBe("0 ₴");
    expect(formatPlainUah(-7500)).toBe("−7 500 ₴");
    expect(formatSignedUah(1250)).toBe("+1 250 ₴");
    expect(formatSignedUah(-7500)).toBe("−7 500 ₴");
  });

  it("AC10: зберігає копійки, які ввів власник", () => {
    expect(formatPlainUah(33333.33)).toBe("33 333,33 ₴");
    expect(formatPlainUah(1200.5)).toBe("1 200,50 ₴");
    expect(formatSignedUah(26166.36)).toBe("+26 166,36 ₴");
    expect(formatSignedUah(-0.07)).toBe("−0,07 ₴");
  });

  it("не показує «,00» через float-шум округлених сум", () => {
    expect(formatPlainUah(22090.0000000004)).toBe("22 090 ₴");
    expect(formatPlainUah(0.1 + 0.2)).toBe("0,30 ₴");
    expect(formatSignedUah(0.001)).toBe("0 ₴");
    expect(formatSignedUah(-0.004)).toBe("0 ₴");
  });

  it("пробіги лишаються цілими з розрядами", () => {
    expect(formatNumberSpaces(123456)).toBe("123 456");
    expect(formatNumberSpaces(1234.5)).toBe("1 235");
  });

  it("дає підписи форм оплати та дати у форматі ДД.ММ.РРРР", () => {
    expect(paymentFormLabel("F1")).toBe("Ф1");
    expect(paymentFormLabel("F2")).toBe("Ф2");
    expect(paymentFormLabel("F3")).toBe("Ф3");
    expect(isoToUaDate("2026-11-26")).toBe("26.11.2026");
    expect(isoToUaDate("не дата")).toBe("не дата");
  });
});
