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

/**
 * Сума в гривнях: копійки показуємо лише коли вони є, цілі суми лишаємо
 * без «,00». Округлення до копійки знімає float-шум на кшталт 22090.0000000004.
 */
function formatUahAmount(value: number): string {
  const kopecks = Math.round(Math.abs(value) * 100);
  if (kopecks === 0) return "0";
  const whole = Math.floor(kopecks / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const cents = kopecks % 100;
  const amount =
    cents === 0 ? whole : `${whole},${String(cents).padStart(2, "0")}`;
  return value < 0 ? `−${amount}` : amount;
}

export function formatPlainUah(value: number): string {
  return `${formatUahAmount(value)} ₴`;
}

export function formatSignedUah(value: number): string {
  if (Math.round(value * 100) === 0) {
    return "0 ₴";
  }
  return `${value < 0 ? "−" : "+"}${formatUahAmount(Math.abs(value))} ₴`;
}

export function isoToUaDate(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

export function paymentFormLabel(form: PaymentForm): string {
  return form === "F1" ? "Ф1" : form === "F2" ? "Ф2" : "Ф3";
}
