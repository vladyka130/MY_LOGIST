/**
 * Базові типи UI-рівня (T01).
 * Повні доменні інтерфейси 8 сутностей DATA_MODEL.md додаються в src/types/models.ts у задачі T02.
 */

export type UiStateKind = "empty" | "loading" | "error" | "success";

export interface DateRangeFilter {
  from: string;
  to: string;
}
