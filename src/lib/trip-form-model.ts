import {
  calculateTripFinance,
  calculateWeightDiff,
  type TaxRates,
  type TripFinanceSummary,
  type WeightDiffSummary,
} from "@/lib/calculations";
import {
  formatNumberSpaces,
  formatPlainUah,
  paymentFormLabel,
} from "@/lib/formatters";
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
  TripSelectCounterparty,
  TripSelectDriver,
  TripSelectVehicle,
} from "@/types/trips";

export interface TripSelectOption {
  value: string;
  label: string;
}

export const CARGO_TYPE_OPTIONS: ReadonlyArray<TripSelectOption> = [
  { value: "standard", label: "Стандартний" },
  { value: "bulk", label: "Насипний" },
  { value: "refrigerated", label: "Рефрижераторний" },
  { value: "adr", label: "Небезпечний (ADR)" },
  { value: "oversized", label: "Негабаритний" },
  { value: "palletized", label: "Палетований" },
];

export const TRIP_STATUS_OPTIONS: ReadonlyArray<TripSelectOption> = [
  { value: "completed", label: "Завершено" },
  { value: "in_progress", label: "У дорозі" },
  { value: "planned", label: "Заплановано" },
  { value: "cancelled", label: "Скасовано" },
];

export const EXPENSE_CATEGORY_OPTIONS: ReadonlyArray<TripSelectOption> = [
  { value: "fuel", label: "Пальне" },
  { value: "parking", label: "Стоянка" },
  { value: "toll", label: "Проїзд" },
  { value: "other", label: "Інше" },
];

export const EXPENSE_PAYMENT_FORM_OPTIONS: ReadonlyArray<TripSelectOption> = [
  { value: "F1", label: "Ф1 (картка)" },
  { value: "F2", label: "Ф2" },
  { value: "F3", label: "Ф3 (готівка)" },
];

export const CURRENCY_OPTIONS: ReadonlyArray<TripSelectOption> = [
  { value: "UAH", label: "грн (UAH)" },
  { value: "EUR", label: "євро (EUR)" },
  { value: "USD", label: "долар (USD)" },
];

export const QUICK_CREATE_COUNTERPARTY_VALUE = "__new_counterparty__";

export interface ExpenseLineState {
  key: string;
  id?: string;
  category: TripExpenseCategory;
  date: string;
  amountUah: string;
  paymentForm: PaymentForm;
  fuelLiters: string;
  fuelStationName: string;
}

export interface TripFormState {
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

export interface TripFormPreview {
  totalKm: number;
  freightAmount: number;
  exchangeRate: number;
  freightUah: number;
  paymentForm: PaymentForm | null;
  finance: TripFinanceSummary | null;
  weight: WeightDiffSummary;
  fuelLiters: number;
  fuelConsumptionPer100Km: number | null;
  projectedOdometerKm: number | null;
}

let lineSequence = 0;

export function newExpenseLine(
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

export function emptyTripForm(): TripFormState {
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

export function formFromTrip(trip: TripListItem): TripFormState {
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

export function toNumber(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

export function toText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

export function buildTripPayload(
  form: TripFormState,
): Record<string, unknown> {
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

export function formatTripDecimal(value: number, fractionDigits = 2): string {
  return value
    .toFixed(fractionDigits)
    .replace(/\.?0+$/, "")
    .replace(".", ",");
}

export function formatDriverSchemeLabel(
  scheme: SalaryScheme,
  rate: number,
): string {
  if (scheme === "percent_freight")
    return `${formatTripDecimal(rate)}% від фрахту`;
  if (scheme === "per_km") return `${formatTripDecimal(rate)} грн/км`;
  return `${formatPlainUah(rate)}/рейс`;
}

export function fieldElementId(key: string): string {
  const parts = key.split(".");
  if (parts[0] === "expenses" && parts.length === 3) {
    return `trip-expense-${parts[1]}-${parts[2]}`;
  }
  return `trip-${key}`;
}

export function buildVehicleSelectOptions(
  vehicles: ReadonlyArray<TripSelectVehicle>,
  editingVehicleId?: string,
): TripSelectOption[] {
  return vehicles
    .filter((v) => !v.isArchived || v.id === editingVehicleId)
    .map((v) => ({
      value: v.id,
      label: `${v.plateNumber} — ${v.brand} ${v.model} (${formatNumberSpaces(v.currentOdometerKm)} км)`,
    }));
}

export function buildDriverSelectOptions(
  drivers: ReadonlyArray<TripSelectDriver>,
  editingDriverId?: string,
): TripSelectOption[] {
  return drivers
    .filter((d) => !d.isArchived || d.id === editingDriverId)
    .map((d) => ({
      value: d.id,
      label: `${d.fullName} — ${formatDriverSchemeLabel(d.salaryScheme, d.salaryRate)}, добові ${formatPlainUah(d.perDiemRateUah)}/день`,
    }));
}

export function buildCounterpartySelectOptions(
  counterparties: ReadonlyArray<TripSelectCounterparty>,
  editingCounterpartyId?: string,
): TripSelectOption[] {
  return [
    {
      value: QUICK_CREATE_COUNTERPARTY_VALUE,
      label: "+ Новий замовник…",
    },
    ...counterparties
      .filter((c) => !c.isArchived || c.id === editingCounterpartyId)
      .map((c) => ({
        value: c.id,
        label: `${c.name} (відстрочка ${c.paymentTermsDays} дн., типово ${paymentFormLabel(c.defaultPaymentForm)})`,
      })),
  ];
}

export function computeTripFormPreview(input: {
  form: TripFormState;
  taxRates: TaxRates;
  selectedDriver: TripSelectDriver | null;
  selectedVehicle: TripSelectVehicle | null;
  editing: TripListItem | null;
}): TripFormPreview {
  const { form, taxRates, selectedDriver, selectedVehicle, editing } = input;
  const totalKm =
    (toNumber(form.distanceLoadedKm) ?? 0) +
    (toNumber(form.distanceEmptyKm) ?? 0);
  const freightAmount = toNumber(form.freightAmount) ?? 0;
  const exchangeRate =
    form.currency === "UAH" ? 1 : (toNumber(form.exchangeRate) ?? 0);
  const freightUah = freightAmount * exchangeRate;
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
  const fuelConsumptionPer100Km =
    fuelLiters > 0 && totalKm > 0 ? (fuelLiters / totalKm) * 100 : null;
  const projectedOdometerKm =
    selectedVehicle && !editing && form.status === "completed"
      ? selectedVehicle.currentOdometerKm + totalKm
      : null;

  return {
    totalKm,
    freightAmount,
    exchangeRate,
    freightUah,
    paymentForm,
    finance,
    weight,
    fuelLiters,
    fuelConsumptionPer100Km,
    projectedOdometerKm,
  };
}
