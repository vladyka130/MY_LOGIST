// ==========================================
// Переліки та доменні типи (Enums / Unions)
// ==========================================

export type PaymentForm = "F1" | "F2" | "F3";

export type Currency = "UAH" | "EUR" | "USD";

export type VehicleStatus = "active" | "in_trip" | "maintenance";

export type DriverStatus = "available" | "in_trip" | "vacation";

export type SalaryScheme = "percent_freight" | "per_km" | "fixed_trip";

export type OrderSource = "direct" | "lardi" | "della" | "forwarder" | "other";

export type CargoType =
  | "standard"
  | "bulk"
  | "refrigerated"
  | "adr"
  | "oversized"
  | "palletized";

export type TripStatus = "planned" | "in_progress" | "completed" | "cancelled";

export type PaymentStatus = "pending" | "paid" | "overdue";

export type TransactionType = "income" | "expense";

export type TransactionCategory =
  | "freight"
  | "fuel"
  | "salary"
  | "per_diem"
  | "bonus"
  | "repair"
  | "parking"
  | "toll"
  | "other";

export type MaintenanceType =
  | "planned_to"
  | "repair"
  | "parts_purchase"
  | "tires";

export type PayoutType =
  | "salary"
  | "per_diem"
  | "bonus"
  // Історичний тип: нові аванси не створюються, але наявні записи в БД можуть його містити
  | "advance"
  | "deduction";

// ==========================================
// Основні сутності (Entities)
// ==========================================

export interface Vehicle {
  id: string;
  plateNumber: string;
  trailerPlateNumber: string | null;
  brand: string;
  model: string;
  year: number;
  vin: string;
  currentOdometerKm: number;
  fuelNormPer100Km: number;
  status: VehicleStatus;
  notes: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Driver {
  id: string;
  fullName: string;
  phone: string;
  address: string | null;
  defaultVehicleId: string | null;
  salaryScheme: SalaryScheme;
  salaryRate: number;
  perDiemRateUah: number;
  status: DriverStatus;
  notes: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Counterparty {
  id: string;
  name: string;
  edrpou: string | null;
  contactPerson: string | null;
  phone: string | null;
  sourceChannel: OrderSource;
  defaultPaymentForm: PaymentForm;
  paymentTermsDays: number;
  isArchived: boolean;
  createdAt: string;
}

export interface Trip {
  id: string;
  tripNumber: string;
  vehicleId: string;
  driverId: string;
  counterpartyId: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string | null;
  tripDays: number;
  distanceLoadedKm: number;
  distanceEmptyKm: number;
  odometerStartKm: number | null;
  odometerEndKm: number | null;
  cargoDescription: string;
  cargoType: CargoType;
  cargoQuantity: string | null;
  weightLoadedTons: number;
  weightUnloadedTons: number | null;
  weightDiffTons: number;
  shortageNote: string | null;
  freightAmount: number;
  currency: Currency;
  exchangeRate: number;
  paymentForm: PaymentForm;
  taxRatePercent: number;
  status: TripStatus;
  paymentStatus: PaymentStatus;
  paymentDueDate: string | null;
  paidAt: string | null;
  totalExpensesUah: number;
  netProfitUah: number;
  createdAt: string;
  updatedAt: string;
}

export interface FinancialTransaction {
  id: string;
  date: string;
  type: TransactionType;
  category: TransactionCategory;
  amountUah: number;
  paymentForm: PaymentForm;
  status: "pending" | "completed";
  description: string;
  tripId: string | null;
  vehicleId: string | null;
  driverId: string | null;
  counterpartyId: string | null;
  fuelLiters: number | null;
  fuelPricePerLiter: number | null;
  fuelStationName: string | null;
  maintenanceRecordId: string | null;
  driverPayoutId: string | null;
  createdAt: string;
}

export interface MaintenanceRecord {
  id: string;
  vehicleId: string;
  tripId: string | null;
  date: string;
  serviceType: MaintenanceType;
  description: string;
  serviceStationName: string | null;
  odometerKm: number;
  partsCostUah: number;
  laborCostUah: number;
  totalCostUah: number;
  paymentForm: PaymentForm;
  createdAt: string;
}

export interface DriverPayout {
  id: string;
  driverId: string;
  tripId: string | null;
  date: string;
  payoutType: PayoutType;
  amountUah: number;
  paymentForm: PaymentForm;
  isPaid: boolean;
  comment: string | null;
  createdAt: string;
}

export interface AppSettings {
  id: "singleton";
  companyName: string;
  taxRateF1Percent: number;
  taxRateF2Percent: number;
  taxRateF3Percent: number;
  defaultPerDiemUah: number;
  authPasswordHash: string;
  lastBackupAt: string | null;
}
