import type { Prisma } from "@prisma/client";
import { listFinance } from "./finance-service";
import { roundMoney } from "./calculations";
import type { PaymentForm, TransactionCategory } from "@/types/models";
import type {
  DashboardPaymentFormBreakdown,
  DashboardRecentTrip,
  DashboardResponse,
} from "@/types/dashboard";

type DashboardDb = Prisma.TransactionClient;

const PAYMENT_FORMS: ReadonlyArray<PaymentForm> = ["F1", "F2", "F3"];

const EXPENSE_CATEGORIES: ReadonlyArray<TransactionCategory> = [
  "freight",
  "fuel",
  "salary",
  "per_diem",
  "bonus",
  "repair",
  "parking",
  "toll",
  "other",
];

export interface DashboardQuery {
  dateFrom?: string;
  dateTo?: string;
}

/**
 * Зведені метрики головної панелі. Фінансові агрегати обчислюються тим самим
 * сервісом, що й модуль «Фінанси», тому цифри збігаються на 100%.
 */
export async function getDashboardData(
  db: DashboardDb,
  query: DashboardQuery,
): Promise<DashboardResponse> {
  const finance = await listFinance(db, {
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
  });

  const byPaymentForm = Object.fromEntries(
    PAYMENT_FORMS.map((form) => [
      form,
      { incomeCompletedUah: 0, receivablesUah: 0, expensesUah: 0 },
    ]),
  ) as Record<PaymentForm, DashboardPaymentFormBreakdown>;

  const expensesByCategory = Object.fromEntries(
    EXPENSE_CATEGORIES.map((category) => [category, 0]),
  ) as Record<TransactionCategory, number>;

  for (const tx of finance.transactions) {
    if (tx.type === "income") {
      if (tx.status === "completed") {
        byPaymentForm[tx.paymentForm].incomeCompletedUah += tx.amountUah;
      } else {
        byPaymentForm[tx.paymentForm].receivablesUah += tx.amountUah;
      }
    } else {
      byPaymentForm[tx.paymentForm].expensesUah += tx.amountUah;
      expensesByCategory[tx.category] += tx.amountUah;
    }
  }

  for (const form of PAYMENT_FORMS) {
    const row = byPaymentForm[form];
    row.incomeCompletedUah = roundMoney(row.incomeCompletedUah);
    row.receivablesUah = roundMoney(row.receivablesUah);
    row.expensesUah = roundMoney(row.expensesUah);
  }
  for (const category of EXPENSE_CATEGORIES) {
    expensesByCategory[category] = roundMoney(expensesByCategory[category]);
  }

  const trips = await db.trip.findMany({
    where: {
      ...(query.dateFrom || query.dateTo
        ? {
            startDate: {
              ...(query.dateFrom ? { gte: query.dateFrom } : {}),
              ...(query.dateTo ? { lte: query.dateTo } : {}),
            },
          }
        : {}),
    },
    orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
    include: {
      vehicle: { select: { id: true, plateNumber: true } },
      driver: { select: { id: true, fullName: true } },
      counterparty: { select: { id: true, name: true } },
    },
  });

  const totalKm = trips.reduce(
    (sum, trip) => sum + trip.distanceLoadedKm + trip.distanceEmptyKm,
    0,
  );

  const recentTrips: DashboardRecentTrip[] = trips.slice(0, 5).map((trip) => ({
    id: trip.id,
    tripNumber: trip.tripNumber,
    startDate: trip.startDate,
    origin: trip.origin,
    destination: trip.destination,
    counterparty: trip.counterparty,
    vehicle: trip.vehicle,
    driver: trip.driver,
    freightAmount: trip.freightAmount,
    paymentForm: trip.paymentForm as PaymentForm,
    paymentStatus: trip.paymentStatus === "paid" ? "paid" : "pending",
    netProfitUah: trip.netProfitUah,
  }));

  return {
    period: { from: query.dateFrom ?? null, to: query.dateTo ?? null },
    trips: { count: trips.length, totalKm },
    totals: finance.totals,
    byPaymentForm,
    expensesByCategory,
    recentTrips,
    options: finance.options,
    today: finance.today,
  };
}
