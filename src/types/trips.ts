import type {
  PaymentForm,
  SalaryScheme,
  Trip,
} from "./models";

export type TripExpenseCategory = "fuel" | "parking" | "toll" | "other";

export interface TripExpenseLine {
  id: string;
  category: TripExpenseCategory;
  amountUah: number;
  paymentForm: PaymentForm;
  fuelLiters: number | null;
  fuelStationName: string | null;
}

export interface TripListItem extends Omit<Trip, "createdAt" | "updatedAt"> {
  vehicle: { id: string; plateNumber: string } | null;
  driver: { id: string; fullName: string } | null;
  counterparty: { id: string; name: string } | null;
  expenses: TripExpenseLine[];
  salaryPaid: boolean;
  perDiemPaid: boolean;
}

export interface TripListSummary {
  tripCount: number;
  totalKm: number;
  pendingUah: number;
  pendingCount: number;
  overdueCount: number;
  paidUah: number;
  netProfitUah: number;
  lossCount: number;
}

export interface TripSelectVehicle {
  id: string;
  plateNumber: string;
  brand: string;
  model: string;
  currentOdometerKm: number;
  isArchived: boolean;
}

export interface TripSelectDriver {
  id: string;
  fullName: string;
  salaryScheme: SalaryScheme;
  salaryRate: number;
  perDiemRateUah: number;
  isArchived: boolean;
}

export interface TripSelectCounterparty {
  id: string;
  name: string;
  defaultPaymentForm: PaymentForm;
  paymentTermsDays: number;
  isArchived: boolean;
}

export interface TripOptions {
  vehicles: TripSelectVehicle[];
  drivers: TripSelectDriver[];
  counterparties: TripSelectCounterparty[];
  taxRates: Record<PaymentForm, number>;
}

export interface TripsListResponse {
  trips: TripListItem[];
  summary: TripListSummary;
  options: TripOptions;
  today: string;
}
