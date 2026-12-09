/** Додає дні до дати РРРР-ММ-ДД без зсуву часових поясів. */
export function addDaysToIsoDate(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function isoDateTodayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}
