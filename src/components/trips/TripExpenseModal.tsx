"use client";

import React, { useState, type FormEvent } from "react";
import {
  Badge,
  Button,
  Input,
  Modal,
  Select,
  type SelectOption,
} from "@/components/ui";
import { formatPlainUah } from "@/lib/formatters";
import type { PaymentForm } from "@/types/models";

type ExpenseCategory = "fuel" | "parking" | "toll" | "other" | "repair";

export interface TripExpenseModalProps {
  tripId: string;
  tripNumber: string;
  vehicleOdometerKm: number;
  defaultDate: string;
  onClose: () => void;
  onSaved: (message: string) => void;
}

const CATEGORY_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: "fuel", label: "Пальне" },
  { value: "parking", label: "Стоянка" },
  { value: "toll", label: "Плата за проїзд" },
  { value: "other", label: "Інша витрата" },
  { value: "repair", label: "Ремонт у дорозі" },
];

const PAYMENT_FORM_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: "F1", label: "Ф1 (Безготівка ПДВ)" },
  { value: "F2", label: "Ф2 (ФОП)" },
  { value: "F3", label: "Ф3 (Готівка)" },
];

const FUEL_ONLY_FIELDS: ReadonlyArray<ExpenseCategory> = ["fuel"];

export function TripExpenseModal({
  tripId,
  tripNumber,
  vehicleOdometerKm,
  defaultDate,
  onClose,
  onSaved,
}: TripExpenseModalProps) {
  const [category, setCategory] = useState<ExpenseCategory>("fuel");
  const [date, setDate] = useState(defaultDate);
  const [paymentForm, setPaymentForm] = useState<PaymentForm>("F3");
  const [amountUah, setAmountUah] = useState("");
  const [description, setDescription] = useState("");
  const [fuelLiters, setFuelLiters] = useState("");
  const [fuelStationName, setFuelStationName] = useState("");
  const [serviceStationName, setServiceStationName] = useState("");
  const [odometerKm, setOdometerKm] = useState(String(vehicleOdometerKm));
  const [partsCostUah, setPartsCostUah] = useState("");
  const [laborCostUah, setLaborCostUah] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  const isRepair = category === "repair";
  const isFuel = category === "fuel";
  const repairTotal = (Number(partsCostUah) || 0) + (Number(laborCostUah) || 0);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setFieldErrors({});

    const payload: Record<string, unknown> = {
      date,
      category,
      paymentForm,
    };
    if (isRepair) {
      payload.description = description;
      payload.serviceStationName = serviceStationName || null;
      payload.odometerKm = Number(odometerKm) || null;
      payload.partsCostUah = Number(partsCostUah) || 0;
      payload.laborCostUah = Number(laborCostUah) || 0;
    } else {
      payload.amountUah = Number(amountUah) || 0;
      if (isFuel) {
        payload.fuelLiters = Number(fuelLiters) || null;
        payload.fuelStationName = fuelStationName || null;
      } else {
        payload.description = description || null;
      }
    }

    try {
      const res = await fetch(`/api/trips/${tripId}/expenses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        fieldErrors?: Record<string, string>;
      };
      if (!res.ok) {
        setFieldErrors(data.fieldErrors ?? { form: data.error ?? "Помилка" });
        return;
      }
      onSaved(
        isRepair
          ? `Ремонт у дорозі (${formatPlainUah(repairTotal)}) додано до рейсу ${tripNumber}, маржу перераховано`
          : `Витрату додано до рейсу ${tripNumber}, маржу перераховано`
      );
    } catch {
      setFieldErrors({ form: "Немає зв'язку з базою даних. Спробуйте ще раз." });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Додати витрату — рейс ${tripNumber}`}
      subtitle="Сума одразу зменшить чистий прибуток рейса і відобразиться у «Фінансах»"
      maxWidth="lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <Select
            label="Категорія витрати"
            required
            aria-label="Категорія витрати"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as ExpenseCategory);
              setFieldErrors({});
            }}
            options={CATEGORY_OPTIONS}
          />
          <Input
            label="Дата витрати"
            type="date"
            required
            tabular
            value={date}
            onChange={(e) => setDate(e.target.value)}
            error={fieldErrors.date}
          />
          <Select
            label="Форма оплати"
            required
            value={paymentForm}
            onChange={(e) => setPaymentForm(e.target.value as PaymentForm)}
            options={PAYMENT_FORM_OPTIONS}
            error={fieldErrors.paymentForm}
          />
        </div>

        {isRepair ? (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Input
                label="Опис поломки та робіт"
                required
                placeholder="Заміна гальмівних колодок"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                error={fieldErrors.description}
              />
              <Input
                label="Назва СТО"
                placeholder="СТО «Дорожник»"
                value={serviceStationName}
                onChange={(e) => setServiceStationName(e.target.value)}
                error={fieldErrors.serviceStationName}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <Input
                label="Запчастини (₴)"
                type="number"
                tabular
                value={partsCostUah}
                onChange={(e) => setPartsCostUah(e.target.value)}
                error={fieldErrors.partsCostUah}
              />
              <Input
                label="Роботи СТО (₴)"
                type="number"
                tabular
                value={laborCostUah}
                onChange={(e) => setLaborCostUah(e.target.value)}
                error={fieldErrors.laborCostUah}
              />
              <Input
                label="Пробіг на момент ремонту (км)"
                type="number"
                tabular
                value={odometerKm}
                onChange={(e) => setOdometerKm(e.target.value)}
                error={fieldErrors.odometerKm}
              />
            </div>
            <div className="flex items-center justify-between rounded-xl elev-inset px-4 py-2.5">
              <span className="text-sm text-[#5C5850]">
                Загальна сума ремонту
              </span>
              <Badge variant="danger">
                <span data-testid="trip-expense-repair-total">
                  {formatPlainUah(repairTotal)}
                </span>
              </Badge>
            </div>
          </>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <Input
                label="Сума (₴)"
                type="number"
                required
                tabular
                value={amountUah}
                onChange={(e) => setAmountUah(e.target.value)}
                error={fieldErrors.amountUah}
              />
              {FUEL_ONLY_FIELDS.includes(category) ? (
                <Input
                  label="Літри пального"
                  type="number"
                  tabular
                  value={fuelLiters}
                  onChange={(e) => setFuelLiters(e.target.value)}
                  error={fieldErrors.fuelLiters}
                />
              ) : (
                <Input
                  label="Опис витрати"
                  placeholder="Нічна стоянка біля митниці"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  error={fieldErrors.description}
                />
              )}
            </div>
            {FUEL_ONLY_FIELDS.includes(category) ? (
              <Input
                label="Заправка на АЗС"
                placeholder="WOG"
                value={fuelStationName}
                onChange={(e) => setFuelStationName(e.target.value)}
                error={fieldErrors.fuelStationName}
              />
            ) : null}
          </>
        )}

        {fieldErrors.form ? (
          <p className="text-sm text-[#8A4233]">{fieldErrors.form}</p>
        ) : null}

        <div className="flex items-center justify-end gap-3 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Скасувати
          </Button>
          <Button type="submit" isLoading={isSaving} loadingText="Збереження...">
            Зберегти витрату
          </Button>
        </div>
      </form>
    </Modal>
  );
}
