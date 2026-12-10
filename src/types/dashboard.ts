import type { PaymentForm, TransactionCategory } from "./models";
import type { FinanceOptions, FinanceTotals } from "./finance";

export interface DashboardPaymentFormBreakdown {
  incomeCompletedUah: number;
  receivablesUah: number;
  expensesUah: number;
}

export interface DashboardRecentTrip {
  id: string;
  tripNumber: string;
  startDate: string;
  origin: string;
  destination: string;
  counterparty: { id: string; name: string } | null;
  vehicle: { id: string; plateNumber: string } | null;
  driver: { id: string; fullName: string } | null;
  freightAmount: number;
  paymentForm: PaymentForm;
  paymentStatus: "paid" | "pending";
  netProfitUah: number;
}

export interface DashboardResponse {
  period: { from: string | null; to: string | null };
  trips: { count: number; totalKm: number };
  /** Ті самі агрегати, що повертає /api/finance за той самий період. */
  totals: FinanceTotals;
  byPaymentForm: Record<PaymentForm, DashboardPaymentFormBreakdown>;
  expensesByCategory: Record<TransactionCategory, number>;
  recentTrips: DashboardRecentTrip[];
  options: FinanceOptions;
  today: string;
}
