import type {
  PaymentForm,
  SalaryScheme,
  Trip,
} from "./models";

export type TripExpenseCategory = "fuel" | "parking" | "toll" | "other";

export interface TripExpenseLine {
  id: string;
  category: TripExpenseCategory;
  date: string;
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

export type TripDetailExpenseCategory = TripExpenseCategory | "repair";

export interface TripDetailExpense {
  id: string;
  date: string;
  category: TripDetailExpenseCategory;
  amountUah: number;
  paymentForm: PaymentForm;
  description: string;
  fuelLiters: number | null;
  fuelPricePerLiter: number | null;
  fuelStationName: string | null;
  maintenanceRecordId: string | null;
}

export interface TripDetailPayout {
  id: string;
  date: string;
  payoutType: "salary" | "per_diem";
  amountUah: number;
  isPaid: boolean;
  comment: string | null;
}

export interface TripDetailMaintenance {
  id: string;
  date: string;
  serviceType: string;
  description: string;
  serviceStationName: string | null;
  odometerKm: number;
  partsCostUah: number;
  laborCostUah: number;
  totalCostUah: number;
  paymentForm: PaymentForm;
}

export interface TripFinanceBreakdown {
  freightAmountUah: number;
  taxRatePercent: number;
  taxAmountUah: number;
  roadExpensesUah: number;
  driverSalaryUah: number;
  perDiemUah: number;
  totalExpensesUah: number;
  netProfitUah: number;
  weightDiffPercent: number;
}

export interface TripDetail extends Omit<Trip, "createdAt" | "updatedAt"> {
  vehicle: { id: string; plateNumber: string; brand: string; model: string } | null;
  driver: {
    id: string;
    fullName: string;
    salaryScheme: SalaryScheme;
    salaryRate: number;
    perDiemRateUah: number;
  } | null;
  counterparty: { id: string; name: string } | null;
  expenses: TripDetailExpense[];
  payouts: TripDetailPayout[];
  maintenanceRecords: TripDetailMaintenance[];
  finance: TripFinanceBreakdown;
  salaryPaid: boolean;
  perDiemPaid: boolean;
}

export interface TripDetailResponse {
  trip: TripDetail;
  options: TripOptions;
  today: string;
}
