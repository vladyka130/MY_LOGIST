"use client";

import React, { useState, type FormEvent } from "react";
import { Button, Input, Modal, Select, type SelectOption } from "@/components/ui";
import { paymentFormOptions as buildPaymentFormOptions } from "@/lib/finance-labels";
import type { PaymentForm, SalaryScheme } from "@/types/models";
import type {
  TripSelectCounterparty,
  TripSelectDriver,
  TripSelectVehicle,
} from "@/types/trips";

export type QuickCreateKind = "vehicle" | "driver" | "counterparty";

export type QuickCreatedItem =
  | TripSelectVehicle
  | TripSelectDriver
  | TripSelectCounterparty;

export interface QuickCreateModalProps {
  kind: QuickCreateKind;
  taxRates: Record<PaymentForm, number>;
  onClose: () => void;
  onCreated: (item: QuickCreatedItem) => void;
}

const KIND_TITLES: Record<QuickCreateKind, string> = {
  vehicle: "Швидке додавання ТЗ",
  driver: "Швидке додавання водія",
  counterparty: "Швидке додавання замовника",
};

const KIND_SUBTITLES: Record<QuickCreateKind, string> = {
  vehicle: "Новий тягач одразу з’явиться у формі рейсу",
  driver: "Новий водій одразу з’явиться у формі рейсу",
  counterparty: "Новий замовник одразу з’явиться у формі рейсу",
};

const KIND_SUBMIT_LABELS: Record<QuickCreateKind, string> = {
  vehicle: "Додати ТЗ",
  driver: "Додати водія",
  counterparty: "Додати замовника",
};

const KIND_ENDPOINTS: Record<QuickCreateKind, string> = {
  vehicle: "/api/vehicles",
  driver: "/api/drivers",
  counterparty: "/api/counterparties",
};

const SALARY_SCHEME_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: "percent_freight", label: "Відсоток від фрахту" },
  { value: "per_km", label: "За кілометр" },
  { value: "fixed_trip", label: "Фіксована сума за рейс" },
];

interface VehicleFormState {
  plateNumber: string;
  trailerPlateNumber: string;
  brand: string;
  model: string;
  year: string;
  vin: string;
  currentOdometerKm: string;
  fuelNormPer100Km: string;
}

interface DriverFormState {
  fullName: string;
  phone: string;
  address: string;
  salaryScheme: SalaryScheme;
  salaryRate: string;
  perDiemRateUah: string;
}

interface CounterpartyFormState {
  name: string;
  edrpou: string;
  contactPerson: string;
  phone: string;
  defaultPaymentForm: PaymentForm;
  paymentTermsDays: string;
}

type QuickCreateFormState =
  | ({ kind: "vehicle" } & VehicleFormState)
  | ({ kind: "driver" } & DriverFormState)
  | ({ kind: "counterparty" } & CounterpartyFormState);

function emptyState(kind: QuickCreateKind): QuickCreateFormState {
  if (kind === "vehicle") {
    return {
      kind,
      plateNumber: "",
      trailerPlateNumber: "",
      brand: "",
      model: "",
      year: "2020",
      vin: "",
      currentOdometerKm: "0",
      fuelNormPer100Km: "35",
    };
  }
  if (kind === "driver") {
    return {
      kind,
      fullName: "",
      phone: "",
      address: "",
      salaryScheme: "percent_freight",
      salaryRate: "10",
      perDiemRateUah: "500",
    };
  }
  return {
    kind,
    name: "",
    edrpou: "",
    contactPerson: "",
    phone: "",
    defaultPaymentForm: "F2",
    paymentTermsDays: "0",
  };
}

function toNumber(value: string): number {
  return value.trim() === "" ? 0 : Number(value);
}

function buildPayload(state: QuickCreateFormState): Record<string, unknown> {
  if (state.kind === "vehicle") {
    return {
      plateNumber: state.plateNumber,
      trailerPlateNumber: state.trailerPlateNumber,
      brand: state.brand,
      model: state.model,
      year: toNumber(state.year),
      vin: state.vin,
      currentOdometerKm: toNumber(state.currentOdometerKm),
      fuelNormPer100Km: toNumber(state.fuelNormPer100Km),
    };
  }
  if (state.kind === "driver") {
    return {
      fullName: state.fullName,
      phone: state.phone,
      address: state.address,
      salaryScheme: state.salaryScheme,
      salaryRate: toNumber(state.salaryRate),
      perDiemRateUah: toNumber(state.perDiemRateUah),
    };
  }
  return {
    name: state.name,
    edrpou: state.edrpou,
    contactPerson: state.contactPerson,
    phone: state.phone,
    defaultPaymentForm: state.defaultPaymentForm,
    paymentTermsDays: toNumber(state.paymentTermsDays),
  };
}

function mapCreated(kind: QuickCreateKind, body: unknown): QuickCreatedItem {
  const record = body as {
    vehicle?: TripSelectVehicle;
    driver?: TripSelectDriver;
    counterparty?: TripSelectCounterparty;
  };
  if (kind === "vehicle") {
    const vehicle = record.vehicle;
    if (!vehicle) throw new Error("Vehicle missing in response");
    return {
      id: vehicle.id,
      plateNumber: vehicle.plateNumber,
      brand: vehicle.brand,
      model: vehicle.model,
      currentOdometerKm: vehicle.currentOdometerKm,
      isArchived: false,
    };
  }
  if (kind === "driver") {
    const driver = record.driver;
    if (!driver) throw new Error("Driver missing in response");
    return {
      id: driver.id,
      fullName: driver.fullName,
      salaryScheme: driver.salaryScheme,
      salaryRate: driver.salaryRate,
      perDiemRateUah: driver.perDiemRateUah,
      isArchived: false,
    };
  }
  const counterparty = record.counterparty;
  if (!counterparty) throw new Error("Counterparty missing in response");
  return {
    id: counterparty.id,
    name: counterparty.name,
    defaultPaymentForm: counterparty.defaultPaymentForm,
    paymentTermsDays: counterparty.paymentTermsDays,
    isArchived: false,
  };
}

export function QuickCreateModal({
  kind,
  taxRates,
  onClose,
  onCreated,
}: QuickCreateModalProps) {
  const paymentFormChoices = buildPaymentFormOptions(taxRates);
  const [state, setState] = useState<QuickCreateFormState>(() =>
    emptyState(kind),
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  function setField(key: string, value: string) {
    setState((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setSubmitError(null);
    setFieldErrors({});
    try {
      const response = await fetch(KIND_ENDPOINTS[kind], {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(buildPayload(state)),
      });
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        fieldErrors?: Record<string, string>;
      } | null;

      if (response.ok) {
        onCreated(mapCreated(kind, body));
        return;
      }
      if (body?.fieldErrors) {
        setFieldErrors(body.fieldErrors);
      }
      setSubmitError(body?.error ?? "Не вдалося зберегти. Спробуйте ще раз.");
    } catch {
      setSubmitError("Немає зв’язку з сервером. Перевірте з’єднання.");
    } finally {
      setIsSaving(false);
    }
  }

  const error = (key: string) => fieldErrors[key];

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={KIND_TITLES[kind]}
      subtitle={KIND_SUBTITLES[kind]}
      maxWidth="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSaving}>
            Скасувати
          </Button>
          <Button
            type="submit"
            form="quick-create-form"
            isLoading={isSaving}
            loadingText="Збереження..."
          >
            {KIND_SUBMIT_LABELS[kind]}
          </Button>
        </>
      }
    >
      <form
        id="quick-create-form"
        onSubmit={handleSubmit}
        noValidate
        className="space-y-4"
      >
        {submitError ? (
          <div
            role="alert"
            className="elev-inset rounded-xl p-3 text-sm font-medium text-[#8A4233] flex items-start gap-2"
          >
            <span aria-hidden="true">!</span>
            <span>{submitError}</span>
          </div>
        ) : null}

        {kind === "vehicle" && state.kind === "vehicle" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              id="quick-vehicle-plateNumber"
              label="Держномер ТЗ"
              required
              placeholder="AA1234BB"
              value={state.plateNumber}
              onChange={(e) => setField("plateNumber", e.target.value)}
              error={error("plateNumber")}
            />
            <Input
              id="quick-vehicle-trailerPlateNumber"
              label="Держномер причепа"
              placeholder="AA5678XX"
              value={state.trailerPlateNumber}
              onChange={(e) => setField("trailerPlateNumber", e.target.value)}
              error={error("trailerPlateNumber")}
            />
            <Input
              id="quick-vehicle-brand"
              label="Марка"
              required
              placeholder="DAF"
              value={state.brand}
              onChange={(e) => setField("brand", e.target.value)}
              error={error("brand")}
            />
            <Input
              id="quick-vehicle-model"
              label="Модель"
              required
              placeholder="XF 105"
              value={state.model}
              onChange={(e) => setField("model", e.target.value)}
              error={error("model")}
            />
            <Input
              id="quick-vehicle-year"
              label="Рік випуску"
              required
              type="number"
              min={1990}
              max={2030}
              step={1}
              value={state.year}
              onChange={(e) => setField("year", e.target.value)}
              error={error("year")}
            />
            <Input
              id="quick-vehicle-vin"
              label="VIN-код (17 символів)"
              required
              placeholder="XLRAS47M000000000"
              maxLength={17}
              value={state.vin}
              onChange={(e) => setField("vin", e.target.value)}
              error={error("vin")}
            />
            <Input
              id="quick-vehicle-currentOdometerKm"
              label="Поточний пробіг (км)"
              required
              type="number"
              min={0}
              step={1}
              tabular
              value={state.currentOdometerKm}
              onChange={(e) => setField("currentOdometerKm", e.target.value)}
              error={error("currentOdometerKm")}
            />
            <Input
              id="quick-vehicle-fuelNormPer100Km"
              label="Норма ПММ (л/100 км)"
              required
              type="number"
              min={0}
              step={0.1}
              tabular
              value={state.fuelNormPer100Km}
              onChange={(e) => setField("fuelNormPer100Km", e.target.value)}
              error={error("fuelNormPer100Km")}
            />
          </div>
        ) : null}

        {kind === "driver" && state.kind === "driver" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              id="quick-driver-fullName"
              label="ПІБ водія"
              required
              placeholder="Шевченко Тарас Григорович"
              value={state.fullName}
              onChange={(e) => setField("fullName", e.target.value)}
              error={error("fullName")}
            />
            <Input
              id="quick-driver-phone"
              label="Телефон"
              required
              placeholder="+380 67 123 45 67"
              value={state.phone}
              onChange={(e) => setField("phone", e.target.value)}
              error={error("phone")}
            />
            <Input
              id="quick-driver-address"
              label="Адреса"
              placeholder="м. Вінниця"
              value={state.address}
              onChange={(e) => setField("address", e.target.value)}
              error={error("address")}
            />
            <Select
              id="quick-driver-salaryScheme"
              label="Схема ЗП"
              options={SALARY_SCHEME_OPTIONS}
              value={state.salaryScheme}
              onChange={(e) =>
                setField("salaryScheme", e.target.value as SalaryScheme)
              }
            />
            <Input
              id="quick-driver-salaryRate"
              label="Ставка ЗП"
              required
              type="number"
              min={0}
              step={0.1}
              tabular
              value={state.salaryRate}
              onChange={(e) => setField("salaryRate", e.target.value)}
              error={error("salaryRate")}
            />
            <Input
              id="quick-driver-perDiemRateUah"
              label="Добові (грн/день)"
              required
              type="number"
              min={0}
              step={1}
              tabular
              value={state.perDiemRateUah}
              onChange={(e) => setField("perDiemRateUah", e.target.value)}
              error={error("perDiemRateUah")}
            />
          </div>
        ) : null}

        {kind === "counterparty" && state.kind === "counterparty" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Input
              id="quick-counterparty-name"
              label="Назва фірми"
              required
              placeholder="ТОВ «Схід-Транс»"
              value={state.name}
              onChange={(e) => setField("name", e.target.value)}
              error={error("name")}
            />
            <Input
              id="quick-counterparty-edrpou"
              label="ЄДРПОУ / ІПН"
              placeholder="12345678"
              value={state.edrpou}
              onChange={(e) => setField("edrpou", e.target.value)}
              error={error("edrpou")}
            />
            <Input
              id="quick-counterparty-contactPerson"
              label="Контактна особа"
              placeholder="Іваненко Іван"
              value={state.contactPerson}
              onChange={(e) => setField("contactPerson", e.target.value)}
              error={error("contactPerson")}
            />
            <Input
              id="quick-counterparty-phone"
              label="Телефон"
              placeholder="+380 44 123 45 67"
              value={state.phone}
              onChange={(e) => setField("phone", e.target.value)}
              error={error("phone")}
            />
            <Select
              id="quick-counterparty-defaultPaymentForm"
              label="Типова форма оплати"
              options={paymentFormChoices}
              value={state.defaultPaymentForm}
              onChange={(e) =>
                setField("defaultPaymentForm", e.target.value as PaymentForm)
              }
            />
            <Input
              id="quick-counterparty-paymentTermsDays"
              label="Відстрочка (днів)"
              required
              type="number"
              min={0}
              max={365}
              step={1}
              tabular
              value={state.paymentTermsDays}
              onChange={(e) => setField("paymentTermsDays", e.target.value)}
              error={error("paymentTermsDays")}
            />
          </div>
        ) : null}
      </form>
    </Modal>
  );
}
