import type { PaymentForm } from "@/types/models";

/**
 * Форматування сум (UAH), пробігів і дат для українського інтерфейсу My-LOGIST.
 * Підтримує від'ємні значення чистого прибутку без обрізання до 0.
 */

export function formatNumberSpaces(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

export function formatPlainUah(value: number): string {
  return `${formatNumberSpaces(value)} ₴`;
}

export function formatSignedUah(value: number): string {
  const rounded = Math.round(value);
  if (rounded === 0) {
    return "0 ₴";
  }
  const abs = formatNumberSpaces(Math.abs(rounded));
  return `${rounded < 0 ? "−" : "+"}${abs} ₴`;
}

export function isoToUaDate(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

export function paymentFormLabel(form: PaymentForm): string {
  return form === "F1" ? "Ф1" : form === "F2" ? "Ф2" : "Ф3";
}
