import type {
  PaymentForm,
  TransactionCategory,
  TransactionType,
} from "./models";

export type TransactionStatus = "pending" | "completed";

export interface FinanceTripLink {
  id: string;
  tripNumber: string;
  origin: string;
  destination: string;
}

export interface FinanceVehicleLink {
  id: string;
  plateNumber: string;
}

export interface FinanceDriverLink {
  id: string;
  fullName: string;
}

export interface FinanceCounterpartyLink {
  id: string;
  name: string;
}

export interface FinanceTransactionRow {
  id: string;
  date: string;
  type: TransactionType;
  category: TransactionCategory;
  amountUah: number;
  paymentForm: PaymentForm;
  status: TransactionStatus;
  description: string;
  trip: FinanceTripLink | null;
  vehicle: FinanceVehicleLink | null;
  driver: FinanceDriverLink | null;
  counterparty: FinanceCounterpartyLink | null;
  fuelLiters: number | null;
  fuelPricePerLiter: number | null;
  fuelStationName: string | null;
  maintenanceRecordId: string | null;
  driverPayoutId: string | null;
  /** Позарейсова операція, яку можна редагувати та видаляти у «Фінансах». */
  isManual: boolean;
}

export interface FinanceTotals {
  incomeCompletedUah: number;
  receivablesUah: number;
  expensesUah: number;
  balanceUah: number;
  incomeCompletedCount: number;
  receivablesCount: number;
  expensesCount: number;
}

export interface FinanceVehicleOption {
  id: string;
  plateNumber: string;
  brand: string;
  model: string;
  isArchived: boolean;
}

export interface FinanceDriverOption {
  id: string;
  fullName: string;
  isArchived: boolean;
}

export interface FinanceCounterpartyOption {
  id: string;
  name: string;
  isArchived: boolean;
}

export interface FinanceOptions {
  vehicles: FinanceVehicleOption[];
  drivers: FinanceDriverOption[];
  counterparties: FinanceCounterpartyOption[];
  /** Ставки податків з AppSettings — підписи форм оплати мають показувати їх. */
  taxRates: Record<PaymentForm, number>;
}

export interface FinanceListResponse {
  transactions: FinanceTransactionRow[];
  totals: FinanceTotals;
  options: FinanceOptions;
  today: string;
}
