import type { PaymentForm, TransactionCategory } from "@/types/models";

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

const PAYMENT_FORM_SHORT_LABELS: Record<PaymentForm, string> = {
  F1: "Ф1 — з ПДВ",
  F2: "Ф2 — без ПДВ",
  F3: "Ф3 — готівка",
};

const PAYMENT_FORM_DESCRIPTIONS: Record<PaymentForm, string> = {
  F1: "Безготівка з ПДВ",
  F2: "ФОП єдиний податок",
  F3: "Прямий розрахунок",
};

/** Ставки Ф1/Ф2/Ф3 власник змінює в «Налаштуваннях», тому підписи будуємо з фактичних цифр. */
function formatTaxRate(value: number): string {
  return Number.isInteger(value) ? String(value) : String(value).replace(".", ",");
}

export function paymentFormTitle(
  form: PaymentForm,
  taxRates: Record<PaymentForm, number>,
): string {
  return `${PAYMENT_FORM_SHORT_LABELS[form]} (${formatTaxRate(taxRates[form])}%)`;
}

export function paymentFormDescription(
  form: PaymentForm,
  taxRates: Record<PaymentForm, number>,
): string {
  return `Ф${form.slice(1)} — ${PAYMENT_FORM_DESCRIPTIONS[form]} (${formatTaxRate(taxRates[form])}%)`;
}

export function paymentFormOptions(
  taxRates: Record<PaymentForm, number>,
): ReadonlyArray<{ value: PaymentForm; label: string }> {
  return (Object.keys(PAYMENT_FORM_SHORT_LABELS) as PaymentForm[]).map((form) => ({
    value: form,
    label: paymentFormTitle(form, taxRates),
  }));
}
