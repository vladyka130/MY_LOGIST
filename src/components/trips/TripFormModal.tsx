"use client";

import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Plus, Trash2 } from "lucide-react";
import {
  Badge,
  Button,
  Input,
  Modal,
  Select,
  type SelectOption,
} from "@/components/ui";
import {
  QuickCreateModal,
  type QuickCreateKind,
  type QuickCreatedItem,
} from "@/components/trips/QuickCreateModal";
import { calculateTripFinance, calculateWeightDiff } from "@/lib/calculations";
import { paymentFormOptions as buildPaymentFormOptions } from "@/lib/finance-labels";
import {
  formatNumberSpaces,
  formatPlainUah,
  formatSignedUah,
  paymentFormLabel,
} from "@/lib/formatters";
import { collectZodFieldErrors, tripInputSchema } from "@/lib/validators";
import type {
  CargoType,
  Currency,
  PaymentForm,
  SalaryScheme,
  TripStatus,
} from "@/types/models";
import type {
  TripExpenseCategory,
  TripListItem,
  TripOptions,
  TripSelectCounterparty,
  TripSelectDriver,
  TripSelectVehicle,
} from "@/types/trips";

const CARGO_TYPE_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: "standard", label: "Стандартний" },
  { value: "bulk", label: "Насипний" },
  { value: "refrigerated", label: "Рефрижераторний" },
  { value: "adr", label: "Небезпечний (ADR)" },
  { value: "oversized", label: "Негабаритний" },
  { value: "palletized", label: "Палетований" },
];

const TRIP_STATUS_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: "completed", label: "Завершено" },
  { value: "in_progress", label: "У дорозі" },
  { value: "planned", label: "Заплановано" },
  { value: "cancelled", label: "Скасовано" },
];

const EXPENSE_CATEGORY_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: "fuel", label: "Пальне" },
  { value: "parking", label: "Стоянка" },
  { value: "toll", label: "Проїзд" },
  { value: "other", label: "Інше" },
];

const CURRENCY_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: "UAH", label: "грн (UAH)" },
  { value: "EUR", label: "євро (EUR)" },
  { value: "USD", label: "долар (USD)" },
];

const QUICK_CREATE_COUNTERPARTY_VALUE = "__new_counterparty__";

interface ExpenseLineState {
  key: string;
  id?: string;
  category: TripExpenseCategory;
  date: string;
  amountUah: string;
  paymentForm: PaymentForm;
  fuelLiters: string;
  fuelStationName: string;
}

interface TripFormState {
  vehicleId: string;
  driverId: string;
  counterpartyId: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string;
  tripDays: string;
  distanceLoadedKm: string;
  distanceEmptyKm: string;
  odometerStartKm: string;
  odometerEndKm: string;
  cargoDescription: string;
  cargoType: CargoType;
  cargoQuantity: string;
  weightLoadedTons: string;
  weightUnloadedTons: string;
  shortageNote: string;
  freightAmount: string;
  currency: Currency;
  exchangeRate: string;
  paymentForm: "" | PaymentForm;
  status: TripStatus;
  expenses: ExpenseLineState[];
}

export interface TripFormModalProps {
  onClose: () => void;
  options: TripOptions;
  editing: TripListItem | null;
  onSaved: (message: string) => void;
}

let lineSequence = 0;

function newExpenseLine(
  category: TripExpenseCategory = "fuel",
): ExpenseLineState {
  lineSequence += 1;
  return {
    key: `line-${lineSequence}`,
    category,
    date: "",
    amountUah: "",
    paymentForm: "F3",
    fuelLiters: "",
    fuelStationName: "",
  };
}

function emptyForm(): TripFormState {
  return {
    vehicleId: "",
    driverId: "",
    counterpartyId: "",
    origin: "",
    destination: "",
    startDate: "",
    endDate: "",
    tripDays: "1",
    distanceLoadedKm: "",
    distanceEmptyKm: "0",
    odometerStartKm: "",
    odometerEndKm: "",
    cargoDescription: "",
    cargoType: "standard",
    cargoQuantity: "",
    weightLoadedTons: "",
    weightUnloadedTons: "",
    shortageNote: "",
    freightAmount: "",
    currency: "UAH",
    exchangeRate: "1",
    paymentForm: "",
    status: "completed",
    expenses: [],
  };
}

const TRIP_DRAFT_KEY = "my-logist:trip-draft";

const CONNECTION_ERROR_MESSAGE =
  "Немає зв'язку з базою даних. Дані збережено в чернетці";

interface TripDraft {
  clientRequestId: string;
  form: TripFormState;
  failed: boolean;
}

function generateClientRequestId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function loadDraft(): TripDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(TRIP_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TripDraft> | null;
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.form !== "object" || parsed.form === null) return null;
    if (
      typeof parsed.clientRequestId !== "string" ||
      parsed.clientRequestId.length === 0
    ) {
      return null;
    }
    return {
      clientRequestId: parsed.clientRequestId,
      form: { ...emptyForm(), ...parsed.form } as TripFormState,
      failed: parsed.failed === true,
    };
  } catch {
    return null;
  }
}

function persistTripDraft(
  form: TripFormState,
  clientRequestId: string,
  failed: boolean,
) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      TRIP_DRAFT_KEY,
      JSON.stringify({ clientRequestId, form, failed } satisfies TripDraft),
    );
  } catch {
    // localStorage може бути недоступним (приватний режим) — чернетка не критична
  }
}

function clearTripDraft() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(TRIP_DRAFT_KEY);
  } catch {
    // ігноруємо — чернетка просто залишиться невидаленою
  }
}

function formFromTrip(trip: TripListItem): TripFormState {
  return {
    vehicleId: trip.vehicleId,
    driverId: trip.driverId,
    counterpartyId: trip.counterpartyId,
    origin: trip.origin,
    destination: trip.destination,
    startDate: trip.startDate,
    endDate: trip.endDate ?? "",
    tripDays: String(trip.tripDays),
    distanceLoadedKm: String(trip.distanceLoadedKm),
    distanceEmptyKm: String(trip.distanceEmptyKm),
    odometerStartKm:
      trip.odometerStartKm === null ? "" : String(trip.odometerStartKm),
    odometerEndKm:
      trip.odometerEndKm === null ? "" : String(trip.odometerEndKm),
    cargoDescription: trip.cargoDescription,
    cargoType: trip.cargoType,
    cargoQuantity: trip.cargoQuantity ?? "",
    weightLoadedTons: String(trip.weightLoadedTons),
    weightUnloadedTons:
      trip.weightUnloadedTons === null ? "" : String(trip.weightUnloadedTons),
    shortageNote: trip.shortageNote ?? "",
    freightAmount: String(trip.freightAmount),
    currency: trip.currency,
    exchangeRate: String(trip.exchangeRate),
    paymentForm: trip.paymentForm,
    status: trip.status,
    expenses: trip.expenses.map((expense) => newExpenseLineFromTrip(expense)),
  };
}

function newExpenseLineFromTrip(
  expense: TripListItem["expenses"][number],
): ExpenseLineState {
  const line = newExpenseLine(expense.category);
  return {
    ...line,
    id: expense.id,
    date: expense.date ?? "",
    amountUah: String(expense.amountUah),
    paymentForm: expense.paymentForm,
    fuelLiters: expense.fuelLiters === null ? "" : String(expense.fuelLiters),
    fuelStationName: expense.fuelStationName ?? "",
  };
}

function toNumber(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

function toText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function buildPayload(form: TripFormState): Record<string, unknown> {
  return {
    vehicleId: form.vehicleId,
    driverId: form.driverId,
    counterpartyId: form.counterpartyId,
    origin: form.origin,
    destination: form.destination,
    startDate: form.startDate,
    endDate: toText(form.endDate),
    tripDays: toNumber(form.tripDays),
    distanceLoadedKm: toNumber(form.distanceLoadedKm),
    distanceEmptyKm: toNumber(form.distanceEmptyKm) ?? 0,
    odometerStartKm: toNumber(form.odometerStartKm),
    odometerEndKm: toNumber(form.odometerEndKm),
    cargoDescription: form.cargoDescription,
    cargoType: form.cargoType,
    cargoQuantity: toText(form.cargoQuantity),
    weightLoadedTons: toNumber(form.weightLoadedTons),
    weightUnloadedTons: toNumber(form.weightUnloadedTons),
    shortageNote: toText(form.shortageNote),
    freightAmount: toNumber(form.freightAmount),
    currency: form.currency,
    exchangeRate: form.currency === "UAH" ? 1 : toNumber(form.exchangeRate),
    paymentForm: form.paymentForm,
    status: form.status,
    expenses: form.expenses.map((line) => ({
      id: line.id,
      category: line.category,
      date: toText(line.date ?? ""),
      amountUah: toNumber(line.amountUah),
      paymentForm: line.paymentForm,
      fuelLiters: line.category === "fuel" ? toNumber(line.fuelLiters) : null,
      fuelStationName:
        line.category === "fuel" ? toText(line.fuelStationName) : null,
    })),
  };
}

function formatUa(value: number, fractionDigits = 2): string {
  return value
    .toFixed(fractionDigits)
    .replace(/\.?0+$/, "")
    .replace(".", ",");
}

function schemeLabel(scheme: SalaryScheme, rate: number): string {
  if (scheme === "percent_freight") return `${formatUa(rate)}% від фрахту`;
  if (scheme === "per_km") return `${formatUa(rate)} грн/км`;
  return `${formatPlainUah(rate)}/рейс`;
}

function fieldElementId(key: string): string {
  const parts = key.split(".");
  if (parts[0] === "expenses" && parts.length === 3) {
    return `trip-expense-${parts[1]}-${parts[2]}`;
  }
  return `trip-${key}`;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-xs font-bold uppercase tracking-wide text-[#5C5850]">
      {children}
    </h3>
  );
}

function CalcRow({
  label,
  value,
  muted = false,
}: {
  label: string;
  value: string;
  muted?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={muted ? "text-xs text-[#7A7469]" : "text-[#5C5850]"}>
        {label}
      </dt>
      <dd className="font-semibold tabular-nums text-right text-[#262522]">
        {value}
      </dd>
    </div>
  );
}

export function TripFormModal({
  onClose,
  options,
  editing,
  onSaved,
}: TripFormModalProps) {
  const [draft] = useState<TripDraft | null>(() =>
    editing ? null : loadDraft(),
  );
  const [form, setForm] = useState<TripFormState>(() =>
    editing ? formFromTrip(editing) : (draft?.form ?? emptyForm()),
  );
  const clientRequestIdRef = useRef(
    draft?.clientRequestId ?? generateClientRequestId(),
  );
  const draftFailedRef = useRef(draft?.failed === true);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(() =>
    draft?.failed === true ? CONNECTION_ERROR_MESSAGE : null,
  );
  const [canRetry, setCanRetry] = useState(() => draft?.failed === true);
  const [isSaving, setIsSaving] = useState(false);
  const [localOptions, setLocalOptions] = useState<TripOptions>(options);
  const [quickCreate, setQuickCreate] = useState<QuickCreateKind | null>(null);
  const paymentFormChoices = buildPaymentFormOptions(options.taxRates);

  useEffect(() => {
    if (editing) return;
    persistTripDraft(form, clientRequestIdRef.current, draftFailedRef.current);
  }, [form, editing]);

  const selectedDriver =
    localOptions.drivers.find((d) => d.id === form.driverId) ?? null;
  const selectedVehicle =
    localOptions.vehicles.find((v) => v.id === form.vehicleId) ?? null;

  const vehicleOptions = useMemo(
    () =>
      localOptions.vehicles
        .filter((v) => !v.isArchived || v.id === editing?.vehicleId)
        .map((v) => ({
          value: v.id,
          label: `${v.plateNumber} — ${v.brand} ${v.model} (${formatNumberSpaces(v.currentOdometerKm)} км)`,
        })),
    [localOptions.vehicles, editing?.vehicleId],
  );
  const driverOptions = useMemo(
    () =>
      localOptions.drivers
        .filter((d) => !d.isArchived || d.id === editing?.driverId)
        .map((d) => ({
          value: d.id,
          label: `${d.fullName} — ${schemeLabel(d.salaryScheme, d.salaryRate)}, добові ${formatPlainUah(d.perDiemRateUah)}/день`,
        })),
    [localOptions.drivers, editing?.driverId],
  );
  const counterpartyOptions = useMemo(
    () => [
      {
        value: QUICK_CREATE_COUNTERPARTY_VALUE,
        label: "+ Новий замовник…",
      },
      ...localOptions.counterparties
        .filter((c) => !c.isArchived || c.id === editing?.counterpartyId)
        .map((c) => ({
          value: c.id,
          label: `${c.name} (відстрочка ${c.paymentTermsDays} дн., типово ${paymentFormLabel(c.defaultPaymentForm)})`,
        })),
    ],
    [localOptions.counterparties, editing?.counterpartyId],
  );

  const preview = useMemo(() => {
    const totalKm =
      (toNumber(form.distanceLoadedKm) ?? 0) +
      (toNumber(form.distanceEmptyKm) ?? 0);
    const freightAmount = toNumber(form.freightAmount) ?? 0;
    const exchangeRate =
      form.currency === "UAH" ? 1 : (toNumber(form.exchangeRate) ?? 0);
    const taxRates = options.taxRates;
    const paymentForm = form.paymentForm === "" ? null : form.paymentForm;
    // Картка редагування показує ту саму ставку, що й лишиться в рейсі,
    // інакше превʼю розходилося б з тим, що збереже сервер.
    const lockedTaxRatePercent =
      editing && paymentForm === editing.paymentForm
        ? editing.taxRatePercent
        : null;
    const finance = paymentForm
      ? calculateTripFinance({
          freightAmount,
          exchangeRate,
          paymentForm,
          taxRates,
          lockedTaxRatePercent,
          tripDays: toNumber(form.tripDays) ?? 0,
          perDiemRateUah: selectedDriver?.perDiemRateUah ?? 0,
          driverSalaryScheme: selectedDriver?.salaryScheme ?? "percent_freight",
          driverSalaryRate: selectedDriver?.salaryRate ?? 0,
          totalDistanceKm: totalKm,
          expenseAmountsUah: form.expenses.map(
            (line) => toNumber(line.amountUah) ?? 0,
          ),
        })
      : null;
    const weight = calculateWeightDiff(
      toNumber(form.weightLoadedTons) ?? 0,
      toNumber(form.weightUnloadedTons),
    );
    const fuelLiters = form.expenses
      .filter((line) => line.category === "fuel")
      .reduce((sum, line) => sum + (toNumber(line.fuelLiters) ?? 0), 0);
    return {
      totalKm,
      freightAmount,
      exchangeRate,
      paymentForm,
      finance,
      weight,
      fuelLiters,
    };
  }, [form, options.taxRates, selectedDriver, editing]);

  function setField<K extends keyof TripFormState>(
    key: K,
    value: TripFormState[K],
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function updateExpenseLine(index: number, patch: Partial<ExpenseLineState>) {
    setForm((prev) => ({
      ...prev,
      expenses: prev.expenses.map((line, i) =>
        i === index ? { ...line, ...patch } : line,
      ),
    }));
    setFieldErrors((prev) => {
      const prefix = `expenses.${index}.`;
      if (!Object.keys(prev).some((key) => key.startsWith(prefix))) return prev;
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        if (key.startsWith(prefix)) delete next[key];
      }
      return next;
    });
  }

  function clearError(key: string) {
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function focusFirstInvalid(errors: Record<string, string>) {
    const firstKey = Object.keys(errors)[0];
    if (!firstKey) return;
    const element = document.getElementById(fieldElementId(firstKey));
    if (element) {
      element.focus();
      element.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }

  async function submitTrip() {
    const payload = buildPayload(form);
    const parsed = tripInputSchema.safeParse(payload);
    if (!parsed.success) {
      const errors = collectZodFieldErrors(parsed.error.issues);
      setFieldErrors(errors);
      setSubmitError("Перевірте коректність заповнення рейсу");
      focusFirstInvalid(errors);
      return;
    }

    setIsSaving(true);
    setSubmitError(null);
    setCanRetry(false);
    setFieldErrors({});
    try {
      const response = await fetch(
        editing ? `/api/trips/${editing.id}` : "/api/trips",
        {
          method: editing ? "PATCH" : "POST",
          headers: {
            "content-type": "application/json",
            ...(editing ? {} : { "idempotency-key": clientRequestIdRef.current }),
          },
          body: JSON.stringify(payload),
        },
      );
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        fieldErrors?: Record<string, string>;
      } | null;

      if (response.ok) {
        if (!editing) {
          draftFailedRef.current = false;
          clearTripDraft();
        }
        onSaved(editing ? "Зміни рейсу збережено" : "Рейс успішно збережено");
        return;
      }
      if (response.status >= 500) {
        draftFailedRef.current = true;
        persistTripDraft(form, clientRequestIdRef.current, true);
        setSubmitError(CONNECTION_ERROR_MESSAGE);
        setCanRetry(true);
        return;
      }
      if (response.status === 400 && body?.fieldErrors) {
        setFieldErrors(body.fieldErrors);
        setSubmitError(body.error ?? "Перевірте коректність заповнення рейсу");
        focusFirstInvalid(body.fieldErrors);
        return;
      }
      setSubmitError(body?.error ?? "Не вдалося зберегти рейс. Спробуйте ще раз.");
    } catch {
      draftFailedRef.current = true;
      persistTripDraft(form, clientRequestIdRef.current, true);
      setSubmitError(CONNECTION_ERROR_MESSAGE);
      setCanRetry(true);
    } finally {
      setIsSaving(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitTrip();
  }

  function handleQuickCreated(item: QuickCreatedItem, kind: QuickCreateKind) {
    setLocalOptions((prev) => {
      if (kind === "vehicle") {
        return {
          ...prev,
          vehicles: [...prev.vehicles, item as TripSelectVehicle],
        };
      }
      if (kind === "driver") {
        return {
          ...prev,
          drivers: [...prev.drivers, item as TripSelectDriver],
        };
      }
      return {
        ...prev,
        counterparties: [
          ...prev.counterparties,
          item as TripSelectCounterparty,
        ],
      };
    });

    if (kind === "vehicle") {
      setField("vehicleId", item.id);
    } else if (kind === "driver") {
      setField("driverId", item.id);
    } else {
      setForm((prev) => {
        const next = { ...prev, counterpartyId: item.id };
        if (prev.paymentForm === "") {
          next.paymentForm = (item as TripSelectCounterparty).defaultPaymentForm;
        }
        return next;
      });
      clearError("counterpartyId");
    }
    setQuickCreate(null);
  }

  function handleOuterClose() {
    if (quickCreate) return;
    onClose();
  }

  const error = (key: string) => fieldErrors[key];
  const expenseError = (index: number, field: string) =>
    fieldErrors[`expenses.${index}.${field}`];
  const hasPaidAccruals = Boolean(editing?.salaryPaid || editing?.perDiemPaid);
  const { finance, paymentForm, weight } = preview;

  return (
    <>
      <Modal
        isOpen
        onClose={handleOuterClose}
        title={editing ? `Редагувати рейс ${editing.tripNumber}` : "Додати рейс"}
        subtitle="Всі фінансові показники рахуються автоматично під час заповнення"
        maxWidth="xl"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={handleOuterClose}
              disabled={isSaving}
            >
              Скасувати
            </Button>
            <Button
              type="submit"
              form="trip-form"
              isLoading={isSaving}
              loadingText="Збереження..."
            >
              {editing ? "Зберегти зміни" : "Зберегти рейс"}
            </Button>
          </>
        }
      >
        <form
          id="trip-form"
          onSubmit={handleSubmit}
          noValidate
          className="space-y-5"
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
              {canRetry ? (
                <div className="mt-2.5 flex justify-end">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void submitTrip()}
                    disabled={isSaving}
                  >
                    Повторити спробу
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

        {hasPaidAccruals ? (
          <p
            role="note"
            className="elev-inset rounded-xl p-3 text-xs text-[#5C5850] leading-relaxed"
          >
            Зарплата або добові за цей рейс вже виплачені. Зміни, які інакше
            обчислюють виплачену суму (фрахт, курс, водій, кілометраж, дні у
            відрядженні), не можна зберегти.
          </p>
        ) : null}

        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_272px] gap-5">
          <div className="space-y-6 min-w-0">
            <section className="space-y-3">
              <SectionTitle>Тягач, водій і замовник</SectionTitle>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Select
                  id="trip-vehicleId"
                  label="Транспортний засіб"
                  required
                  placeholder="Оберіть тягач"
                  options={vehicleOptions}
                  value={form.vehicleId}
                  onChange={(e) => setField("vehicleId", e.target.value)}
                  error={error("vehicleId")}
                  actionSlot={
                    <button
                      type="button"
                      onClick={() => setQuickCreate("vehicle")}
                      className="text-xs font-semibold text-[#8A6B45] hover:text-[#6E5436] hover:underline cursor-pointer"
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
                  onChange={(e) => setField("driverId", e.target.value)}
                  error={error("driverId")}
                  actionSlot={
                    <button
                      type="button"
                      onClick={() => setQuickCreate("driver")}
                      className="text-xs font-semibold text-[#8A6B45] hover:text-[#6E5436] hover:underline cursor-pointer"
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
                      setQuickCreate("counterparty");
                      return;
                    }
                    const counterpartyId = e.target.value;
                    setForm((prev) => {
                      const next = { ...prev, counterpartyId };
                      if (prev.paymentForm === "") {
                        const counterparty = localOptions.counterparties.find(
                          (c) => c.id === counterpartyId,
                        );
                        if (counterparty)
                          next.paymentForm = counterparty.defaultPaymentForm;
                      }
                      return next;
                    });
                    clearError("counterpartyId");
                  }}
                  error={error("counterpartyId")}
                  actionSlot={
                    <button
                      type="button"
                      onClick={() => setQuickCreate("counterparty")}
                      className="text-xs font-semibold text-[#8A6B45] hover:text-[#6E5436] hover:underline cursor-pointer"
                    >
                      + Швидко додати замовника
                    </button>
                  }
                />
              </div>
            </section>

            <section className="space-y-3">
              <SectionTitle>Маршрут і пробіг</SectionTitle>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  id="trip-origin"
                  label="Точка А (звідки)"
                  required
                  placeholder="Вінниця"
                  value={form.origin}
                  onChange={(e) => setField("origin", e.target.value)}
                  error={error("origin")}
                />
                <Input
                  id="trip-destination"
                  label="Точка Б (куди)"
                  required
                  placeholder="Дніпро"
                  value={form.destination}
                  onChange={(e) => setField("destination", e.target.value)}
                  error={error("destination")}
                />
                <Input
                  id="trip-startDate"
                  label="Дата виїзду"
                  required
                  type="date"
                  value={form.startDate}
                  onChange={(e) => setField("startDate", e.target.value)}
                  error={error("startDate")}
                />
                <Input
                  id="trip-endDate"
                  label="Дата повернення"
                  type="date"
                  helperText="Необов’язково для запланованого рейсу"
                  value={form.endDate}
                  onChange={(e) => setField("endDate", e.target.value)}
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
                  onChange={(e) => setField("tripDays", e.target.value)}
                  error={error("tripDays")}
                />
                <Input
                  id="trip-cargoQuantity"
                  label="Кількість вантажу"
                  placeholder="22,5 т / 33 палети"
                  value={form.cargoQuantity}
                  onChange={(e) => setField("cargoQuantity", e.target.value)}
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
                  onChange={(e) => setField("distanceLoadedKm", e.target.value)}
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
                  onChange={(e) => setField("distanceEmptyKm", e.target.value)}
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
                  onChange={(e) => setField("odometerStartKm", e.target.value)}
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
                  onChange={(e) => setField("odometerEndKm", e.target.value)}
                  error={error("odometerEndKm")}
                />
              </div>
            </section>

            <section className="space-y-3">
              <SectionTitle>Вантаж і тоннаж</SectionTitle>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  id="trip-cargoDescription"
                  label="Опис вантажу"
                  required
                  placeholder="Зерно пшениці"
                  value={form.cargoDescription}
                  onChange={(e) => setField("cargoDescription", e.target.value)}
                  error={error("cargoDescription")}
                />
                <Select
                  id="trip-cargoType"
                  label="Тип вантажу"
                  options={CARGO_TYPE_OPTIONS}
                  value={form.cargoType}
                  onChange={(e) =>
                    setField("cargoType", e.target.value as CargoType)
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
                  onChange={(e) => setField("weightLoadedTons", e.target.value)}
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
                    setField("weightUnloadedTons", e.target.value)
                  }
                  error={error("weightUnloadedTons")}
                />
                {weight.weightDiffTons < 0 ? (
                  <Input
                    id="trip-shortageNote"
                    label="Причина нестачі вантажу"
                    containerClassName="sm:col-span-2"
                    placeholder="Уточнити причину нестачі на вивантаженні"
                    value={form.shortageNote}
                    onChange={(e) => setField("shortageNote", e.target.value)}
                    error={error("shortageNote")}
                  />
                ) : null}
              </div>
            </section>

            <section className="space-y-3">
              <SectionTitle>Оплата замовника</SectionTitle>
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
                  onChange={(e) => setField("freightAmount", e.target.value)}
                  error={error("freightAmount")}
                />
                <Select
                  id="trip-currency"
                  label="Валюта"
                  options={CURRENCY_OPTIONS}
                  value={form.currency}
                  onChange={(e) =>
                    setField("currency", e.target.value as Currency)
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
                  onChange={(e) => setField("exchangeRate", e.target.value)}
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
                    setField("paymentForm", e.target.value as "" | PaymentForm)
                  }
                  error={error("paymentForm")}
                />
                <Select
                  id="trip-status"
                  label="Статус рейсу"
                  options={TRIP_STATUS_OPTIONS}
                  value={form.status}
                  onChange={(e) =>
                    setField("status", e.target.value as TripStatus)
                  }
                  error={error("status")}
                />
              </div>
            </section>

            <section className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <SectionTitle>Витрати в дорозі</SectionTitle>
                <Button
                  variant="secondary"
                  size="sm"
                  leftIcon={<Plus className="w-3.5 h-3.5" />}
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      expenses: [...prev.expenses, newExpenseLine()],
                    }))
                  }
                >
                  Додати витрату
                </Button>
              </div>

              {form.expenses.length === 0 ? (
                <p className="text-xs text-[#7A7469] elev-inset rounded-xl p-3">
                  Витрат немає. Додайте заправку, стоянку чи плату за проїзд —
                  вони одразу врахуються в прибутку.
                </p>
              ) : (
                <div className="space-y-3">
                  {form.expenses.map((line, index) => (
                    <div
                      key={line.key}
                      className="elev-inset rounded-xl p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#262522]">
                          Витрата {index + 1}
                        </span>
                        <button
                          type="button"
                          aria-label={`Видалити витрату ${index + 1}`}
                          onClick={() => {
                            setForm((prev) => ({
                              ...prev,
                              expenses: prev.expenses.filter(
                                (_, i) => i !== index,
                              ),
                            }));
                            setFieldErrors({});
                          }}
                          className="p-1.5 rounded-xl text-[#8A4233] hover:bg-[#A67562]/15 transition cursor-pointer"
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
                            updateExpenseLine(index, {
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
                          onChange={(e) =>
                            updateExpenseLine(index, { date: e.target.value })
                          }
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
                            updateExpenseLine(index, {
                              amountUah: e.target.value,
                            })
                          }
                          error={expenseError(index, "amountUah")}
                        />
                        <Select
                          aria-label={`Форма оплати витрати ${index + 1}`}
                          options={[
                            { value: "F1", label: "Ф1 (картка)" },
                            { value: "F2", label: "Ф2" },
                            { value: "F3", label: "Ф3 (готівка)" },
                          ]}
                          value={line.paymentForm}
                          onChange={(e) =>
                            updateExpenseLine(index, {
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
                              updateExpenseLine(index, {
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
                            updateExpenseLine(index, {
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
          </div>

          <aside className="lg:sticky lg:top-0 self-start">
            <div className="elev-raised rounded-2xl p-4 space-y-3 text-sm">
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#5C5850]">
                Розрахунок рейсу
              </h3>
              <dl className="space-y-1.5">
                <CalcRow
                  label={form.currency === "UAH" ? "Фрахт" : "Фрахт у гривні"}
                  value={formatPlainUah(
                    preview.freightAmount * preview.exchangeRate,
                  )}
                />
                {finance && paymentForm ? (
                  <>
                    <CalcRow
                      label={`Податок ${paymentFormLabel(paymentForm)} (${formatUa(finance.taxRatePercent)}%)`}
                      value={formatSignedUah(-finance.taxAmountUah)}
                    />
                    <CalcRow
                      label="Витрати в дорозі"
                      value={formatSignedUah(-finance.roadExpensesUah)}
                    />
                    <CalcRow
                      label={
                        selectedDriver
                          ? `ЗП водія (${schemeLabel(selectedDriver.salaryScheme, selectedDriver.salaryRate)})`
                          : "ЗП водія"
                      }
                      value={formatSignedUah(-finance.driverSalaryUah)}
                    />
                    <CalcRow
                      label={`Добові (${form.tripDays} дн.)`}
                      value={formatSignedUah(-finance.perDiemUah)}
                    />
                    <CalcRow
                      label="Разом витрат"
                      value={formatPlainUah(finance.totalExpensesUah)}
                    />
                  </>
                ) : (
                  <p className="text-xs text-[#7A7469]">
                    Оберіть форму оплати, щоб розрахувати податок і прибуток.
                  </p>
                )}
              </dl>
              {finance ? (
                <>
                  <div
                    className={[
                      "elev-inset rounded-xl p-3 space-y-1",
                      finance.netProfitUah < 0 ? "bg-[#A67562]/10" : "",
                    ].join(" ")}
                  >
                    <div className="text-xs text-[#5C5850]">
                      Чистий прибуток
                    </div>
                    <div
                      data-testid="trip-preview-net-profit"
                      className={[
                        "text-xl font-bold tabular-nums",
                        finance.netProfitUah < 0
                          ? "text-[#8A4233]"
                          : "text-[#355C56]",
                      ].join(" ")}
                    >
                      {finance.netProfitUah < 0
                        ? formatSignedUah(finance.netProfitUah)
                        : formatPlainUah(finance.netProfitUah)}
                    </div>
                    {finance.netProfitUah < 0 ? (
                      <Badge variant="danger">Збитковий рейс</Badge>
                    ) : null}
                  </div>
                </>
              ) : null}

              <dl className="space-y-1.5 pt-2 border-t border-[#DFD8CC]">
                <CalcRow
                  muted
                  label="Пробіг"
                  value={`${formatNumberSpaces(preview.totalKm)} км`}
                />
                {selectedVehicle && !editing && form.status === "completed" ? (
                  <CalcRow
                    muted
                    label="Пробіг тягача після рейсу"
                    value={`${formatNumberSpaces(selectedVehicle.currentOdometerKm + preview.totalKm)} км`}
                  />
                ) : null}
                {preview.fuelLiters > 0 && preview.totalKm > 0 ? (
                  <CalcRow
                    muted
                    label="Витрата пального"
                    value={`${formatUa((preview.fuelLiters / preview.totalKm) * 100, 1)} л/100 км`}
                  />
                ) : null}
                <CalcRow
                  muted
                  label="Різниця тоннажу"
                  value={
                    form.weightUnloadedTons.trim() === ""
                      ? "не враховується"
                      : `${formatUa(weight.weightDiffTons, 3)} т (${formatUa(weight.weightDiffPercent, 2)}%)`
                  }
                />
              </dl>
            </div>
          </aside>
        </div>
      </form>
      </Modal>
      {quickCreate ? (
        <QuickCreateModal
          kind={quickCreate}
          taxRates={options.taxRates}
          onClose={() => setQuickCreate(null)}
          onCreated={(item) => handleQuickCreated(item, quickCreate)}
        />
      ) : null}
    </>
  );
}
