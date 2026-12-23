"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button, Input, Select } from "@/components/ui";
import { TripFormSectionTitle } from "@/components/trips/TripFormFields";
import {
  EXPENSE_CATEGORY_OPTIONS,
  EXPENSE_PAYMENT_FORM_OPTIONS,
  type ExpenseLineState,
} from "@/lib/trip-form-model";
import type { PaymentForm } from "@/types/models";
import type { TripExpenseCategory } from "@/types/trips";

export interface TripFormExpensesSectionProps {
  expenses: ReadonlyArray<ExpenseLineState>;
  expenseError: (index: number, field: string) => string | undefined;
  onAdd: () => void;
  onRemove: (index: number) => void;
  onUpdate: (index: number, patch: Partial<ExpenseLineState>) => void;
}

export function TripFormExpensesSection({
  expenses,
  expenseError,
  onAdd,
  onRemove,
  onUpdate,
}: TripFormExpensesSectionProps) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <TripFormSectionTitle>Витрати в дорозі</TripFormSectionTitle>
        <Button
          variant="secondary"
          size="sm"
          leftIcon={<Plus className="w-3.5 h-3.5" />}
          onClick={onAdd}
        >
          Додати витрату
        </Button>
      </div>

      {expenses.length === 0 ? (
        <p className="text-xs text-(--color-text-faint) elev-inset rounded-xl p-3">
          Витрат немає. Додайте заправку, стоянку чи плату за проїзд — вони
          одразу врахуються в прибутку.
        </p>
      ) : (
        <div className="space-y-3">
          {expenses.map((line, index) => (
            <div
              key={line.key}
              className="elev-inset rounded-xl p-3 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-(--color-text)">
                  Витрата {index + 1}
                </span>
                <button
                  type="button"
                  aria-label={`Видалити витрату ${index + 1}`}
                  onClick={() => onRemove(index)}
                  className="p-1.5 rounded-xl text-(--color-danger-deep) hover:bg-(--color-badge-danger-bg)/15 transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <Select
                  aria-label={`Категорія витрати ${index + 1}`}
                  options={EXPENSE_CATEGORY_OPTIONS}
                  value={line.category}
                  onChange={(e) =>
                    onUpdate(index, {
                      category: e.target.value as TripExpenseCategory,
                    })
                  }
                  error={expenseError(index, "category")}
                />
                <Input
                  id={`trip-expense-${index}-date`}
                  aria-label={`Дата витрати ${index + 1}`}
                  type="date"
                  value={line.date ?? ""}
                  title="Порожня дата = дата початку рейса"
                  onChange={(e) => onUpdate(index, { date: e.target.value })}
                  error={expenseError(index, "date")}
                />
                <Input
                  id={`trip-expense-${index}-amountUah`}
                  aria-label={`Сума витрати ${index + 1}`}
                  type="number"
                  min={0.01}
                  step={0.01}
                  tabular
                  placeholder="Сума, ₴"
                  value={line.amountUah}
                  onChange={(e) =>
                    onUpdate(index, {
                      amountUah: e.target.value,
                    })
                  }
                  error={expenseError(index, "amountUah")}
                />
                <Select
                  aria-label={`Форма оплати витрати ${index + 1}`}
                  options={EXPENSE_PAYMENT_FORM_OPTIONS}
                  value={line.paymentForm}
                  onChange={(e) =>
                    onUpdate(index, {
                      paymentForm: e.target.value as PaymentForm,
                    })
                  }
                  error={expenseError(index, "paymentForm")}
                />
                {line.category === "fuel" ? (
                  <Input
                    id={`trip-expense-${index}-fuelLiters`}
                    aria-label={`Літри пального ${index + 1}`}
                    type="number"
                    min={0.1}
                    step={0.1}
                    tabular
                    placeholder="Літри"
                    value={line.fuelLiters}
                    onChange={(e) =>
                      onUpdate(index, {
                        fuelLiters: e.target.value,
                      })
                    }
                    error={expenseError(index, "fuelLiters")}
                  />
                ) : null}
              </div>
              {line.category === "fuel" ? (
                <Input
                  id={`trip-expense-${index}-fuelStationName`}
                  aria-label={`Заправка на АЗС ${index + 1}`}
                  placeholder="АЗС (необов’язково)"
                  value={line.fuelStationName}
                  onChange={(e) =>
                    onUpdate(index, {
                      fuelStationName: e.target.value,
                    })
                  }
                  error={expenseError(index, "fuelStationName")}
                />
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
