/** Додає дні до дати РРРР-ММ-ДД без зсуву часових поясів. */
export function addDaysToIsoDate(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * Робочий день власника рахується в Києві: дата у форматі РРРР-ММ-ДД за
 * київським часом, з урахуванням переходів на літній/зимовий час.
 */
export function isoDateTodayKyiv(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("uk", {
    timeZone: "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "00";
  return `${read("year")}-${read("month")}-${read("day")}`;
}
