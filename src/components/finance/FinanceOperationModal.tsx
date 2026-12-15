"use client";

import React, { useState, type FormEvent } from "react";
import { Button, Input, Modal, Select, type SelectOption } from "@/components/ui";
import {
  collectZodFieldErrors,
  financeTransactionCreateSchema,
  financeTransactionUpdateSchema,
} from "@/lib/validators";
import { paymentFormOptions as buildPaymentFormOptions } from "@/lib/finance-labels";
import { fuelPricePerLiter } from "@/lib/calculations";
import type { PaymentForm } from "@/types/models";
import type {
  FinanceOptions,
  FinanceTransactionRow,
} from "@/types/finance";

const TYPE_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: "expense", label: "Витрата" },
  { value: "income", label: "Дохід" },
];

const EXPENSE_CATEGORY_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: "fuel", label: "Пальне" },
  { value: "parking", label: "Стоянка" },
  { value: "toll", label: "Проїзд" },
  { value: "other", label: "Інша витрата" },
];

function toReferenceOptions<T extends { id: string; isArchived: boolean }>(
  items: ReadonlyArray<T>,
  placeholder: string,
  labelOf: (item: T) => string,
): ReadonlyArray<SelectOption> {
  return [
    { value: "", label: placeholder },
    ...items.map((item) => ({
      value: item.id,
      label: item.isArchived ? `${labelOf(item)} (архів)` : labelOf(item),
    })),
  ];
}

function formatDecimalInput(value: number): string {
  return Number.isInteger(value)
    ? String(value)
    : String(value).replace(".", ",");
}

export interface FinanceOperationModalProps {
  onClose: () => void;
  options: FinanceOptions;
  editing: FinanceTransactionRow | null;
  today: string;
  onSaved: (message: string) => void;
}

export function FinanceOperationModal({
  onClose,
  options,
  editing,
  today,
  onSaved,
}: FinanceOperationModalProps) {
  const paymentFormChoices = buildPaymentFormOptions(options.taxRates);
  const [type, setType] = useState<"income" | "expense">(
    editing?.type ?? "expense",
  );
  const [category, setCategory] = useState<"fuel" | "parking" | "toll" | "other">(
    editing && editing.type === "expense"
      ? (editing.category as "fuel" | "parking" | "toll" | "other")
      : editing?.type === "income"
        ? "other"
        : "fuel",
  );
  const [date, setDate] = useState(editing?.date ?? today);
  const [amountUah, setAmountUah] = useState(
    editing ? formatDecimalInput(editing.amountUah) : "",
  );
  const [paymentForm, setPaymentForm] = useState<PaymentForm>(
    editing?.paymentForm ?? "F3",
  );
  const [description, setDescription] = useState(editing?.description ?? "");
  const [vehicleId, setVehicleId] = useState(editing?.vehicle?.id ?? "");
  const [driverId, setDriverId] = useState(editing?.driver?.id ?? "");
  const [counterpartyId, setCounterpartyId] = useState(
    editing?.counterparty?.id ?? "",
  );
  const [fuelLiters, setFuelLiters] = useState(
    editing?.fuelLiters != null ? formatDecimalInput(editing.fuelLiters) : "",
  );
  const [fuelStationName, setFuelStationName] = useState(
    editing?.fuelStationName ?? "",
  );

  const [isSaving, setIsSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const isExpense = type === "expense";
  const isFuel = isExpense && category === "fuel";
  const isEditing = Boolean(editing);

  function handleTypeChange(value: string) {
    if (editing) return;
    const next = value as "income" | "expense";
    setType(next);
    setCategory(next === "expense" ? "fuel" : "other");
    setFuelLiters("");
    setFuelStationName("");
    setFieldErrors({});
  }

  function buildPayload() {
    const common = {
      date,
      amountUah,
      paymentForm,
      description: description.trim() || null,
      vehicleId: vehicleId || null,
      driverId: driverId || null,
      counterpartyId: counterpartyId || null,
    };
    if (type === "income") {
      return {
        ...common,
        ...(isEditing ? {} : { type: "income" as const, category: "other" as const }),
      };
    }
    return {
      ...common,
      ...(isEditing ? {} : { type: "expense" as const }),
      category,
      fuelLiters: isFuel ? fuelLiters : null,
      fuelStationName: isFuel ? fuelStationName.trim() || null : null,
    };
  }

  async function submit() {
    const payload = buildPayload();
    const schema = isEditing
      ? financeTransactionUpdateSchema
      : financeTransactionCreateSchema;
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
      setFieldErrors(collectZodFieldErrors(parsed.error.issues));
      setSubmitError("Перевірте коректність заповнення операції");
      return;
    }

    setIsSaving(true);
    setSubmitError(null);
    setFieldErrors({});
    try {
      const response = await fetch(
        editing ? `/api/finance/${editing.id}` : "/api/finance",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        fieldErrors?: Record<string, string>;
      } | null;

      if (response.ok) {
        onSaved(
          editing
            ? "Операцію оновлено у фінансовому журналі"
            : "Операцію додано до фінансового журналу",
        );
        return;
      }
      if (response.status === 400 && body?.fieldErrors) {
        setFieldErrors(body.fieldErrors);
        setSubmitError(body.error ?? "Перевірте коректність заповнення операції");
        return;
      }
      setSubmitError(
        body?.error ?? "Не вдалося зберегти операцію. Спробуйте ще раз.",
      );
    } catch {
      setSubmitError("Помилка з'єднання. Перевірте інтернет і спробуйте ще раз.");
    } finally {
      setIsSaving(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submit();
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={isEditing ? "Редагувати операцію" : "Додати фінансову операцію"}
      subtitle={
        isEditing
          ? "Позарейсова операція: змініть суму, категорію чи прив'язку до ТЗ"
          : "Дохід або витрата, не пов'язана з рейсом: ПММ, стоянка, проїзд, інші надходження"
      }
      maxWidth="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={isSaving}>
            Скасувати
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="finance-operation-form"
            disabled={isSaving}
          >
            {isSaving
              ? "Збереження…"
              : isEditing
                ? "Зберегти зміни"
                : "Додати операцію"}
          </Button>
        </>
      }
    >
      <form
        id="finance-operation-form"
        onSubmit={handleSubmit}
        className="space-y-5"
        noValidate
      >
        {submitError ? (
          <div
            role="alert"
            className="elev-inset rounded-xl p-3 text-sm font-medium text-[#8A4233]"
          >
            <div className="flex items-start gap-2">
              <span aria-hidden="true">!</span>
              <span>{submitError}</span>
            </div>
          </div>
        ) : null}

        <div className="grid grid-cols-2 gap-4">
          <Select
            label="Тип операції"
            options={TYPE_OPTIONS}
            value={type}
            onChange={(e) => handleTypeChange(e.target.value)}
            disabled={isEditing}
            helperText={
              isEditing
                ? "Тип операції не змінюється після створення"
                : undefined
            }
          />
          {isExpense ? (
            <Select
              label="Категорія витрати"
              options={EXPENSE_CATEGORY_OPTIONS}
              value={category}
              onChange={(e) => {
                setCategory(e.target.value as "fuel" | "parking" | "toll" | "other");
                setFieldErrors((prev) => ({ ...prev, description: "" }));
              }}
              error={fieldErrors.category}
            />
          ) : (
            <Select
              label="Категорія доходу"
              options={[{ value: "other", label: "Інші надходження" }]}
              value="other"
              disabled
              helperText="Для позарейсового доходу доступна лише ця категорія"
            />
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Дата операції"
            type="date"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            error={fieldErrors.date}
          />
          <Input
            label={isExpense ? "Сума витрати, грн" : "Сума доходу, грн"}
            type="text"
            inputMode="decimal"
            required
            placeholder="0,00"
            value={amountUah}
            onChange={(e) => setAmountUah(e.target.value)}
            error={fieldErrors.amountUah}
          />
        </div>

        <Select
          label="Форма оплати"
          options={paymentFormChoices}
          value={paymentForm}
          onChange={(e) => setPaymentForm(e.target.value as PaymentForm)}
          error={fieldErrors.paymentForm}
        />

        <Input
          label={
            isExpense
              ? isFuel
                ? "Опис (необов'язково для ПММ)"
                : "Опис витрати"
              : "Опис доходу"
          }
          required={!isFuel}
          placeholder={
            isFuel ? "Напр., планова заправка перед маршрутом" : "Напр., ваги на терміналі"
          }
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          error={fieldErrors.description}
        />

        {isFuel ? (
          <div className="grid grid-cols-2 gap-4">
            <Input
              label="Кількість літрів"
              type="text"
              inputMode="decimal"
              placeholder="0,00"
              value={fuelLiters}
              onChange={(e) => setFuelLiters(e.target.value)}
              error={fieldErrors.fuelLiters}
            />
            <Input
              label="Назва АЗС"
              placeholder="Напр., WOG"
              value={fuelStationName}
              onChange={(e) => setFuelStationName(e.target.value)}
              error={fieldErrors.fuelStationName}
            />
          </div>
        ) : null}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Select
            label="Тягач (необов'язково)"
            options={toReferenceOptions(
              options.vehicles,
              "Без прив'язки до ТЗ",
              (item) => item.plateNumber,
            )}
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
            error={fieldErrors.vehicleId}
          />
          <Select
            label="Водій (необов'язково)"
            options={toReferenceOptions(
              options.drivers,
              "Без прив'язки до водія",
              (item) => item.fullName,
            )}
            value={driverId}
            onChange={(e) => setDriverId(e.target.value)}
            error={fieldErrors.driverId}
          />
          <Select
            label="Контрагент (необов'язково)"
            options={toReferenceOptions(
              options.counterparties,
              "Без прив'язки до контрагента",
              (item) => item.name,
            )}
            value={counterpartyId}
            onChange={(e) => setCounterpartyId(e.target.value)}
            error={fieldErrors.counterpartyId}
          />
        </div>

        {isFuel && amountUah !== "" && fuelLiters !== "" ? (
          <p className="text-xs text-[#7A7469] tabular-nums">
            Розрахункова ціна:{" "}
            {Number.isFinite(Number(amountUah.replace(",", "."))) &&
            Number(fuelLiters.replace(",", ".")) > 0
              ? `${fuelPricePerLiter(
                  Number(amountUah.replace(",", ".")),
                  Number(fuelLiters.replace(",", ".")),
                )
                  .toFixed(2)
                  .replace(".", ",")} грн/л`
              : "—"}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
