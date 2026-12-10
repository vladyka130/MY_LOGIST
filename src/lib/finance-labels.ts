import type { TransactionCategory } from "@/types/models";

/** Підписи категорій фінансових операцій для таблиці та фільтрів «Фінансів». */
export const FINANCE_CATEGORY_LABELS: Record<TransactionCategory, string> = {
  freight: "Фрахт",
  fuel: "Пальне",
  salary: "Зарплата",
  per_diem: "Добові",
  bonus: "Премія",
  repair: "Ремонт / ТО",
  parking: "Стоянка",
  toll: "Проїзд",
  other: "Інше",
};

export const FINANCE_TYPE_LABELS = {
  income: "Дохід",
  expense: "Витрата",
} as const;

export const FINANCE_STATUS_LABELS = {
  completed: "Проведено",
  pending: "Очікує",
} as const;
