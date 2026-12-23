"use client";

import React from "react";
import { Input, Select, type SelectOption } from "@/components/ui";
import type { QuickCreateKind } from "@/components/trips/QuickCreateModal";
import {
  CARGO_TYPE_OPTIONS,
  CURRENCY_OPTIONS,
  QUICK_CREATE_COUNTERPARTY_VALUE,
  TRIP_STATUS_OPTIONS,
  type TripFormState,
} from "@/lib/trip-form-model";
import type {
  CargoType,
  Currency,
  PaymentForm,
  TripStatus,
} from "@/types/models";

export function TripFormSectionTitle({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <h3 className="text-xs font-bold uppercase tracking-wide text-(--color-text-muted)">
      {children}
    </h3>
  );
}

export interface TripFormFieldsProps {
  form: TripFormState;
  vehicleOptions: ReadonlyArray<SelectOption>;
  driverOptions: ReadonlyArray<SelectOption>;
  counterpartyOptions: ReadonlyArray<SelectOption>;
  paymentFormChoices: ReadonlyArray<SelectOption>;
  hasWeightShortage: boolean;
  error: (key: string) => string | undefined;
  onFieldChange: <K extends keyof TripFormState>(
    key: K,
    value: TripFormState[K],
  ) => void;
  onCounterpartyChange: (counterpartyId: string) => void;
  onQuickCreate: (kind: QuickCreateKind) => void;
}

export function TripFormFields({
  form,
  vehicleOptions,
  driverOptions,
  counterpartyOptions,
  paymentFormChoices,
  hasWeightShortage,
  error,
  onFieldChange,
  onCounterpartyChange,
  onQuickCreate,
}: TripFormFieldsProps) {
  return (
    <>
      <section className="space-y-3">
        <TripFormSectionTitle>Тягач, водій і замовник</TripFormSectionTitle>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Select
            id="trip-vehicleId"
            label="Транспортний засіб"
            required
            placeholder="Оберіть тягач"
            options={vehicleOptions}
            value={form.vehicleId}
            onChange={(e) => onFieldChange("vehicleId", e.target.value)}
            error={error("vehicleId")}
            actionSlot={
              <button
                type="button"
                onClick={() => onQuickCreate("vehicle")}
                className="text-xs font-semibold text-(--color-warning-strong) hover:text-(--color-warning-text) hover:underline cursor-pointer"
              >
                + Швидко додати ТЗ
              </button>
            }
          />
          <Select
            id="trip-driverId"
            label="Водій"
            required
            placeholder="Оберіть водія"
            options={driverOptions}
            value={form.driverId}
            onChange={(e) => onFieldChange("driverId", e.target.value)}
            error={error("driverId")}
            actionSlot={
              <button
                type="button"
                onClick={() => onQuickCreate("driver")}
                className="text-xs font-semibold text-(--color-warning-strong) hover:text-(--color-warning-text) hover:underline cursor-pointer"
              >
                + Швидко додати водія
              </button>
            }
          />
          <Select
            id="trip-counterpartyId"
            label="Замовник"
            required
            placeholder="Оберіть замовника"
            options={counterpartyOptions}
            value={form.counterpartyId}
            onChange={(e) => {
              if (e.target.value === QUICK_CREATE_COUNTERPARTY_VALUE) {
                e.target.value = form.counterpartyId;
                onQuickCreate("counterparty");
                return;
              }
              onCounterpartyChange(e.target.value);
            }}
            error={error("counterpartyId")}
            actionSlot={
              <button
                type="button"
                onClick={() => onQuickCreate("counterparty")}
                className="text-xs font-semibold text-(--color-warning-strong) hover:text-(--color-warning-text) hover:underline cursor-pointer"
              >
                + Швидко додати замовника
              </button>
            }
          />
        </div>
      </section>

      <section className="space-y-3">
        <TripFormSectionTitle>Маршрут і пробіг</TripFormSectionTitle>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            id="trip-origin"
            label="Точка А (звідки)"
            required
            placeholder="Вінниця"
            value={form.origin}
            onChange={(e) => onFieldChange("origin", e.target.value)}
            error={error("origin")}
          />
          <Input
            id="trip-destination"
            label="Точка Б (куди)"
            required
            placeholder="Дніпро"
            value={form.destination}
            onChange={(e) => onFieldChange("destination", e.target.value)}
            error={error("destination")}
          />
          <Input
            id="trip-startDate"
            label="Дата виїзду"
            required
            type="date"
            value={form.startDate}
            onChange={(e) => onFieldChange("startDate", e.target.value)}
            error={error("startDate")}
          />
          <Input
            id="trip-endDate"
            label="Дата повернення"
            type="date"
            helperText="Необов’язково для запланованого рейсу"
            value={form.endDate}
            onChange={(e) => onFieldChange("endDate", e.target.value)}
            error={error("endDate")}
          />
          <Input
            id="trip-tripDays"
            label="Днів у відрядженні"
            required
            type="number"
            min={1}
            step={1}
            tabular
            value={form.tripDays}
            onChange={(e) => onFieldChange("tripDays", e.target.value)}
            error={error("tripDays")}
          />
          <Input
            id="trip-cargoQuantity"
            label="Кількість вантажу"
            placeholder="22,5 т / 33 палети"
            value={form.cargoQuantity}
            onChange={(e) => onFieldChange("cargoQuantity", e.target.value)}
            error={error("cargoQuantity")}
          />
          <Input
            id="trip-distanceLoadedKm"
            label="Кілометраж з вантажем"
            required
            type="number"
            min={1}
            step={1}
            tabular
            value={form.distanceLoadedKm}
            onChange={(e) => onFieldChange("distanceLoadedKm", e.target.value)}
            error={error("distanceLoadedKm")}
          />
          <Input
            id="trip-distanceEmptyKm"
            label="Кілометраж порожняком"
            required
            type="number"
            min={0}
            step={1}
            tabular
            value={form.distanceEmptyKm}
            onChange={(e) => onFieldChange("distanceEmptyKm", e.target.value)}
            error={error("distanceEmptyKm")}
          />
          <Input
            id="trip-odometerStartKm"
            label="Одометр на виїзді (км)"
            type="number"
            min={0}
            step={1}
            tabular
            value={form.odometerStartKm}
            onChange={(e) => onFieldChange("odometerStartKm", e.target.value)}
            error={error("odometerStartKm")}
          />
          <Input
            id="trip-odometerEndKm"
            label="Одометр на поверненні (км)"
            type="number"
            min={0}
            step={1}
            tabular
            value={form.odometerEndKm}
            onChange={(e) => onFieldChange("odometerEndKm", e.target.value)}
            error={error("odometerEndKm")}
          />
        </div>
      </section>

      <section className="space-y-3">
        <TripFormSectionTitle>Вантаж і тоннаж</TripFormSectionTitle>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            id="trip-cargoDescription"
            label="Опис вантажу"
            required
            placeholder="Зерно пшениці"
            value={form.cargoDescription}
            onChange={(e) => onFieldChange("cargoDescription", e.target.value)}
            error={error("cargoDescription")}
          />
          <Select
            id="trip-cargoType"
            label="Тип вантажу"
            options={CARGO_TYPE_OPTIONS}
            value={form.cargoType}
            onChange={(e) =>
              onFieldChange("cargoType", e.target.value as CargoType)
            }
            error={error("cargoType")}
          />
          <Input
            id="trip-weightLoadedTons"
            label="Завантажено (т)"
            required
            type="number"
            min={0.1}
            step={0.1}
            tabular
            value={form.weightLoadedTons}
            onChange={(e) => onFieldChange("weightLoadedTons", e.target.value)}
            error={error("weightLoadedTons")}
          />
          <Input
            id="trip-weightUnloadedTons"
            label="Вивантажено (т)"
            type="number"
            min={0}
            step={0.1}
            tabular
            helperText="Порожнє поле означає, що різниці тоннажу немає"
            value={form.weightUnloadedTons}
            onChange={(e) =>
              onFieldChange("weightUnloadedTons", e.target.value)
            }
            error={error("weightUnloadedTons")}
          />
          {hasWeightShortage ? (
            <Input
              id="trip-shortageNote"
              label="Причина нестачі вантажу"
              containerClassName="sm:col-span-2"
              placeholder="Уточнити причину нестачі на вивантаженні"
              value={form.shortageNote}
              onChange={(e) => onFieldChange("shortageNote", e.target.value)}
              error={error("shortageNote")}
            />
          ) : null}
        </div>
      </section>

      <section className="space-y-3">
        <TripFormSectionTitle>Оплата замовника</TripFormSectionTitle>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input
            id="trip-freightAmount"
            label="Фрахт (ціна доставки)"
            required
            type="number"
            min={0.01}
            step={0.01}
            tabular
            value={form.freightAmount}
            onChange={(e) => onFieldChange("freightAmount", e.target.value)}
            error={error("freightAmount")}
          />
          <Select
            id="trip-currency"
            label="Валюта"
            options={CURRENCY_OPTIONS}
            value={form.currency}
            onChange={(e) =>
              onFieldChange("currency", e.target.value as Currency)
            }
          />
          <Input
            id="trip-exchangeRate"
            label="Курс до гривні"
            type="number"
            min={0.0001}
            step={0.0001}
            tabular
            disabled={form.currency === "UAH"}
            value={form.exchangeRate}
            onChange={(e) => onFieldChange("exchangeRate", e.target.value)}
            error={error("exchangeRate")}
          />
          <Select
            id="trip-paymentForm"
            label="Форма оплати"
            required
            placeholder="Оберіть форму оплати"
            options={paymentFormChoices}
            value={form.paymentForm}
            onChange={(e) =>
              onFieldChange("paymentForm", e.target.value as "" | PaymentForm)
            }
            error={error("paymentForm")}
          />
          <Select
            id="trip-status"
            label="Статус рейсу"
            options={TRIP_STATUS_OPTIONS}
            value={form.status}
            onChange={(e) =>
              onFieldChange("status", e.target.value as TripStatus)
            }
            error={error("status")}
          />
        </div>
      </section>
    </>
  );
}
