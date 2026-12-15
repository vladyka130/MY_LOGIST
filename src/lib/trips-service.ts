import type { Prisma, Trip } from "@prisma/client";
import type { PaymentForm, SalaryScheme } from "@/types/models";
import type {
  TripDetail,
  TripDetailExpenseCategory,
  TripDetailPayout,
  TripDetailResponse,
  TripExpenseCategory,
  TripFinanceBreakdown,
  TripListItem,
  TripListSummary,
  TripOptions,
  TripsListResponse,
} from "@/types/trips";
import {
  calculateTripFinance,
  calculateTripTaxAmount,
  calculateWeightDiff,
  computeNextTripNumber,
  fuelPricePerLiter,
  roundMoney,
  type TaxRates,
  type TripFinanceSummary,
} from "./calculations";
import { addDaysToIsoDate, isoDateTodayKyiv } from "./dates";
import { formatNumberSpaces, isoToUaDate } from "./formatters";
import type {
  TripExpenseCreateInput,
  TripExpenseInput,
  TripInput,
  TripListQuery,
  TripMarkPaidInput,
} from "./validators";
import { tripExpenseCategorySchema } from "./validators";

export class TripDomainError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string>;

  constructor(
    status: number,
    message: string,
    fieldErrors: Record<string, string> = {}
  ) {
    super(message);
    this.name = "TripDomainError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

const EXPENSE_CATEGORY_LABELS: Record<TripExpenseInput["category"], string> = {
  fuel: "Заправка ПММ",
  parking: "Стоянка",
  toll: "Плата за проїзд",
  other: "Інша витрата",
};

function expenseDescription(params: {
  category: TripExpenseInput["category"];
  description?: string | null;
  station: string | null;
  liters: number | null;
  tripNumber: string;
}): string {
  const parts = [EXPENSE_CATEGORY_LABELS[params.category]];
  if (params.description) parts.push(params.description);
  if (params.station) parts.push(params.station);
  if (params.liters !== null) parts.push(`${formatDecimal(params.liters)} л`);
  parts.push(`рейс ${params.tripNumber}`);
  return parts.join(", ");
}

const EXPENSE_CATEGORIES = tripExpenseCategorySchema.options;

interface TripReferences {
  vehicle: { id: string; currentOdometerKm: number };
  driver: {
    id: string;
    salaryScheme: string;
    salaryRate: number;
    perDiemRateUah: number;
  };
  counterparty: { id: string; paymentTermsDays: number };
  taxRates: TaxRates;
}

type TripWithLinks = Prisma.TripGetPayload<{
  include: { financialTransactions: true; driverPayouts: true };
}>;

interface IncomeTransactionData {
  date: string;
  amountUah: number;
  paymentForm: PaymentForm;
  description: string;
  vehicleId: string;
  driverId: string;
  counterpartyId: string;
}

interface ExpenseTransactionData {
  date: string;
  type: "expense";
  category: TripExpenseInput["category"];
  amountUah: number;
  paymentForm: PaymentForm;
  status: "completed";
  description: string;
  vehicleId: string;
  driverId: string;
  fuelLiters: number | null;
  fuelPricePerLiter: number | null;
  fuelStationName: string | null;
}

interface TripLinkedIds {
  vehicleId: string;
  driverId: string;
  counterpartyId: string;
}

export async function loadTaxRates(
  db: Prisma.TransactionClient
): Promise<TaxRates> {
  const settings = await db.appSettings.findUnique({
    where: { id: "singleton" },
  });
  if (!settings) {
    throw new TripDomainError(
      500,
      "Налаштування застосунку не знайдено. Виконайте початкове наповнення бази даних."
    );
  }
  return {
    F1: settings.taxRateF1Percent,
    F2: settings.taxRateF2Percent,
    F3: settings.taxRateF3Percent,
  };
}

function computeFinance(
  data: TripInput,
  refs: Pick<TripReferences, "driver" | "taxRates">,
  lockedTaxRatePercent?: number | null
): TripFinanceSummary {
  return calculateTripFinance({
    freightAmount: data.freightAmount,
    exchangeRate: data.exchangeRate,
    paymentForm: data.paymentForm,
    taxRates: refs.taxRates,
    lockedTaxRatePercent,
    tripDays: data.tripDays,
    perDiemRateUah: refs.driver.perDiemRateUah,
    driverSalaryScheme: refs.driver.salaryScheme as SalaryScheme,
    driverSalaryRate: refs.driver.salaryRate,
    totalDistanceKm: data.distanceLoadedKm + data.distanceEmptyKm,
    expenseAmountsUah: data.expenses.map((expense) => expense.amountUah),
  });
}

function totalTripKm(data: TripInput): number {
  return data.distanceLoadedKm + data.distanceEmptyKm;
}

async function resolveTripReferences(
  db: Prisma.TransactionClient,
  data: TripInput,
  existing?: TripLinkedIds
): Promise<TripReferences> {
  const [vehicle, driver, counterparty, taxRates] = await Promise.all([
    db.vehicle.findUnique({ where: { id: data.vehicleId } }),
    db.driver.findUnique({ where: { id: data.driverId } }),
    db.counterparty.findUnique({ where: { id: data.counterpartyId } }),
    loadTaxRates(db),
  ]);

  if (!vehicle) {
    throw new TripDomainError(400, "Транспортний засіб не знайдено", {
      vehicleId: "Транспортний засіб не знайдено",
    });
  }
  if (!driver) {
    throw new TripDomainError(400, "Водія не знайдено", {
      driverId: "Водія не знайдено",
    });
  }
  if (!counterparty) {
    throw new TripDomainError(400, "Замовника не знайдено", {
      counterpartyId: "Замовника не знайдено",
    });
  }
  if (vehicle.isArchived && existing?.vehicleId !== vehicle.id) {
    throw new TripDomainError(
      400,
      "Архівний тягач не можна призначати на рейс",
      { vehicleId: "Архівний тягач не можна призначати на рейс" }
    );
  }
  if (driver.isArchived && existing?.driverId !== driver.id) {
    throw new TripDomainError(
      400,
      "Архівного водія не можна призначати на рейс",
      { driverId: "Архівного водія не можна призначати на рейс" }
    );
  }
  if (
    counterparty.isArchived &&
    existing?.counterpartyId !== counterparty.id
  ) {
    throw new TripDomainError(
      400,
      "Архівного замовника не можна призначати на рейс",
      { counterpartyId: "Архівного замовника не можна призначати на рейс" }
    );
  }

  return { vehicle, driver, counterparty, taxRates };
}

async function allocateTripNumber(
  db: Prisma.TransactionClient,
  startDate: string
): Promise<string> {
  const year = Number.parseInt(startDate.slice(0, 4), 10);
  const rows = await db.trip.findMany({
    where: { tripNumber: { startsWith: `TR-${year}-` } },
    select: { tripNumber: true },
  });
  return computeNextTripNumber(
    rows.map((row) => row.tripNumber),
    year
  );
}

function computePaymentDueDate(
  settlementDate: string,
  paymentTermsDays: number
): string {
  return addDaysToIsoDate(settlementDate, paymentTermsDays);
}

function formatDecimal(value: number): string {
  return Number.isInteger(value) ? String(value) : String(value).replace(".", ",");
}

function incomeDescription(
  tripNumber: string,
  route: string,
  isPaid: boolean,
  paymentDueDate: string | null
): string {
  const base = `Фрахт по рейсу ${tripNumber} (${route})`;
  if (isPaid) {
    return `${base}, оплачено`;
  }
  return paymentDueDate
    ? `${base}, очікує оплати до ${isoToUaDate(paymentDueDate)}`
    : base;
}

function incomeTransactionData(
  context: {
    tripNumber: string;
    route: string;
    date: string;
    paymentDueDate: string;
    isPaid: boolean;
  },
  data: TripInput,
  finance: TripFinanceSummary
): IncomeTransactionData {
  return {
    date: context.date,
    amountUah: finance.freightAmountUah,
    paymentForm: data.paymentForm,
    description: incomeDescription(
      context.tripNumber,
      context.route,
      context.isPaid,
      context.paymentDueDate
    ),
    vehicleId: data.vehicleId,
    driverId: data.driverId,
    counterpartyId: data.counterpartyId,
  };
}

function expenseTransactionData(
  expense: TripExpenseInput,
  context: { tripNumber: string; date: string; vehicleId: string; driverId: string }
): ExpenseTransactionData {
  const isFuel = expense.category === "fuel";
  const liters =
    isFuel && expense.fuelLiters !== null && expense.fuelLiters !== undefined
      ? expense.fuelLiters
      : null;
  const station = isFuel ? (expense.fuelStationName ?? null) : null;
  return {
    date: expense.date ?? context.date,
    type: "expense",
    category: expense.category,
    amountUah: roundMoney(expense.amountUah),
    paymentForm: expense.paymentForm,
    status: "completed",
    description: expenseDescription({
      category: expense.category,
      station,
      liters,
      tripNumber: context.tripNumber,
    }),
    vehicleId: context.vehicleId,
    driverId: context.driverId,
    fuelLiters: liters,
    fuelPricePerLiter:
      liters !== null && liters > 0
        ? fuelPricePerLiter(expense.amountUah, liters)
        : null,
    fuelStationName: station,
  };
}

function salaryComment(
  scheme: SalaryScheme,
  rate: number,
  finance: TripFinanceSummary,
  totalKm: number
): string {
  if (scheme === "percent_freight") {
    return `${formatDecimal(rate)}% від фрахту ${formatNumberSpaces(finance.freightAmountUah)} грн`;
  }
  if (scheme === "per_km") {
    return `${formatNumberSpaces(totalKm)} км x ${formatDecimal(rate)} грн/км`;
  }
  return "Фіксована ставка за рейс";
}

async function upsertPayout(
  db: Prisma.TransactionClient,
  params: {
    existing: { id: string; isPaid: boolean } | null;
    payoutType: "salary" | "per_diem";
    amountUah: number;
    comment: string;
    driverId: string;
    tripId: string;
    date: string;
  }
): Promise<void> {
  if (params.existing) {
    if (params.existing.isPaid) return;
    await db.driverPayout.update({
      where: { id: params.existing.id },
      data: {
        amountUah: params.amountUah,
        comment: params.comment,
        driverId: params.driverId,
        date: params.date,
      },
    });
    return;
  }
  if (params.amountUah <= 0) return;
  await db.driverPayout.create({
    data: {
      driverId: params.driverId,
      tripId: params.tripId,
      date: params.date,
      payoutType: params.payoutType,
      amountUah: params.amountUah,
      paymentForm: "F3",
      isPaid: false,
      comment: params.comment,
    },
  });
}

type TripAccountingFields = Pick<
  Prisma.TripUncheckedCreateInput,
  | "vehicleId"
  | "driverId"
  | "counterpartyId"
  | "origin"
  | "destination"
  | "startDate"
  | "endDate"
  | "tripDays"
  | "distanceLoadedKm"
  | "distanceEmptyKm"
  | "odometerStartKm"
  | "odometerEndKm"
  | "cargoDescription"
  | "cargoType"
  | "cargoQuantity"
  | "weightLoadedTons"
  | "weightUnloadedTons"
  | "weightDiffTons"
  | "shortageNote"
  | "freightAmount"
  | "currency"
  | "exchangeRate"
  | "paymentForm"
  | "taxRatePercent"
  | "status"
  | "totalExpensesUah"
  | "netProfitUah"
>;

function tripAccountingFields(
  data: TripInput,
  finance: TripFinanceSummary
): TripAccountingFields {
  const { weightDiffTons } = calculateWeightDiff(
    data.weightLoadedTons,
    data.weightUnloadedTons ?? null
  );
  return {
    vehicleId: data.vehicleId,
    driverId: data.driverId,
    counterpartyId: data.counterpartyId,
    origin: data.origin,
    destination: data.destination,
    startDate: data.startDate,
    endDate: data.endDate ?? null,
    tripDays: data.tripDays,
    distanceLoadedKm: data.distanceLoadedKm,
    distanceEmptyKm: data.distanceEmptyKm,
    odometerStartKm: data.odometerStartKm ?? null,
    odometerEndKm: data.odometerEndKm ?? null,
    cargoDescription: data.cargoDescription,
    cargoType: data.cargoType,
    cargoQuantity: data.cargoQuantity ?? null,
    weightLoadedTons: data.weightLoadedTons,
    weightUnloadedTons: data.weightUnloadedTons ?? null,
    weightDiffTons,
    shortageNote: data.shortageNote ?? null,
    freightAmount: data.freightAmount,
    currency: data.currency,
    exchangeRate: data.exchangeRate,
    paymentForm: data.paymentForm,
    taxRatePercent: finance.taxRatePercent,
    status: data.status,
    totalExpensesUah: finance.totalExpensesUah,
    netProfitUah: finance.netProfitUah,
  };
}

function settlementDateOf(data: TripInput): string {
  return data.endDate ?? data.startDate;
}

async function createTripFinancials(
  db: Prisma.TransactionClient,
  params: {
    trip: Trip;
    data: TripInput;
    finance: TripFinanceSummary;
    refs: TripReferences;
  }
): Promise<void> {
  const { trip, data, finance, refs } = params;
  const settlementDate = settlementDateOf(data);
  const paymentDueDate = computePaymentDueDate(
    settlementDate,
    refs.counterparty.paymentTermsDays
  );
  const route = `${data.origin} → ${data.destination}`;

  await db.financialTransaction.create({
    data: {
      ...incomeTransactionData(
        {
          tripNumber: trip.tripNumber,
          route,
          date: settlementDate,
          paymentDueDate,
          isPaid: false,
        },
        data,
        finance
      ),
      type: "income",
      category: "freight",
      status: "pending",
      tripId: trip.id,
    },
  });

  for (const expense of data.expenses) {
    await db.financialTransaction.create({
      data: {
        ...expenseTransactionData(expense, {
          tripNumber: trip.tripNumber,
          date: data.startDate,
          vehicleId: data.vehicleId,
          driverId: data.driverId,
        }),
        tripId: trip.id,
      },
    });
  }

  await upsertPayout(db, {
    existing: null,
    payoutType: "salary",
    amountUah: finance.driverSalaryUah,
    comment: salaryComment(
      refs.driver.salaryScheme as SalaryScheme,
      refs.driver.salaryRate,
      finance,
      totalTripKm(data)
    ),
    driverId: data.driverId,
    tripId: trip.id,
    date: settlementDate,
  });
  await upsertPayout(db, {
    existing: null,
    payoutType: "per_diem",
    amountUah: finance.perDiemUah,
    comment: `Відрядні: ${data.tripDays} дн x ${formatNumberSpaces(refs.driver.perDiemRateUah)} грн`,
    driverId: data.driverId,
    tripId: trip.id,
    date: settlementDate,
  });
}

/**
 * Створює рейс разом із усіма похідними фінансовими записами.
 * Обов'язково викликати всередині prisma.$transaction, щоб рейс, пробіг ТЗ,
 * нарахування водієві та транзакції були збережені або не збережені разом.
 */
export interface CreateTripResult {
  trip: Trip;
  created: boolean;
}

export async function createTrip(
  db: Prisma.TransactionClient,
  data: TripInput,
  clientRequestId?: string
): Promise<CreateTripResult> {
  if (clientRequestId) {
    const existing = await db.trip.findUnique({ where: { clientRequestId } });
    if (existing) {
      return { trip: existing, created: false };
    }
  }

  const refs = await resolveTripReferences(db, data);
  const finance = computeFinance(data, refs);

  const trip = await db.trip.create({
    data: {
      ...tripAccountingFields(data, finance),
      clientRequestId: clientRequestId ?? null,
      tripNumber: await allocateTripNumber(db, data.startDate),
      paymentStatus: "pending",
      paymentDueDate: computePaymentDueDate(
        settlementDateOf(data),
        refs.counterparty.paymentTermsDays
      ),
    },
  });

  if (data.status === "completed") {
    await db.vehicle.update({
      where: { id: refs.vehicle.id },
      data: { currentOdometerKm: { increment: totalTripKm(data) } },
    });
  }

  await createTripFinancials(db, { trip, data, finance, refs });
  return { trip, created: true };
}

function isManagedExpense(
  transaction: TripWithLinks["financialTransactions"][number]
): boolean {
  return (
    transaction.type === "expense" &&
    transaction.maintenanceRecordId === null &&
    transaction.driverPayoutId === null &&
    (EXPENSE_CATEGORIES as ReadonlyArray<string>).includes(transaction.category)
  );
}

/**
 * Редагує рейс і синхронізує його похідні записи: транзакцію фрахту, витрати
 * форми, нарахування водієві та пробіг ТЗ (лише завершені рейси додають кілометри).
 * Виплачені нарахування не перезаписуються — зміни, що інакше обчислюють їхню
 * суму, відхиляються.
 */
export async function updateTrip(
  db: Prisma.TransactionClient,
  tripId: string,
  data: TripInput
): Promise<Trip> {
  const existing = await db.trip.findUnique({
    where: { id: tripId },
    include: {
      financialTransactions: { where: { tripId } },
      driverPayouts: { where: { tripId } },
    },
  });
  if (!existing) {
    throw new TripDomainError(404, "Рейс не знайдено");
  }

  const refs = await resolveTripReferences(db, data, existing);
  // Ставка рейса фіксується у момент створення: редагування з тією ж формою
  // оплати не повинно перераховувати історію за новими налаштуваннями.
  const finance = computeFinance(
    data,
    refs,
    data.paymentForm === existing.paymentForm
      ? existing.taxRatePercent
      : null
  );

  const salaryPayout =
    existing.driverPayouts.find((p) => p.payoutType === "salary") ?? null;
  const perDiemPayout =
    existing.driverPayouts.find((p) => p.payoutType === "per_diem") ?? null;
  if (
    salaryPayout?.isPaid &&
    (finance.driverSalaryUah !== salaryPayout.amountUah ||
      data.driverId !== salaryPayout.driverId)
  ) {
    throw new TripDomainError(
      400,
      "Зарплата за цей рейс вже виплачена. Зміни, що інакше обчислюють її суму або змінюють водія, не можна зберегти — спочатку скоригуйте нарахування у картці водія.",
      { form: "Зарплата за рейс вже виплачена — поточні зміни фінансових полів відхилено" }
    );
  }
  if (
    perDiemPayout?.isPaid &&
    (finance.perDiemUah !== perDiemPayout.amountUah ||
      data.driverId !== perDiemPayout.driverId)
  ) {
    throw new TripDomainError(
      400,
      "Добові за цей рейс вже виплачені. Зміни, що інакше обчислюють їхню суму або змінюють водія, не можна зберегти — спочатку скоригуйте нарахування у картці водія.",
      { tripDays: "Добові вже виплачені — кількість днів або водія змінювати не можна" }
    );
  }

  const settlementDate = settlementDateOf(data);
  const paymentDueDate = computePaymentDueDate(
    settlementDate,
    refs.counterparty.paymentTermsDays
  );
  const route = `${data.origin} → ${data.destination}`;
  const transactionContext = {
    tripNumber: existing.tripNumber,
    route,
    date: settlementDate,
    paymentDueDate,
  };

  const income =
    existing.financialTransactions.find(
      (t) => t.type === "income" && t.category === "freight"
    ) ?? null;
  const isPaid = existing.paymentStatus === "paid";
  const incomeData = incomeTransactionData(
    { ...transactionContext, isPaid },
    data,
    finance
  );
  if (income) {
    await db.financialTransaction.update({
      where: { id: income.id },
      data: incomeData,
    });
  } else {
    await db.financialTransaction.create({
      data: {
        ...incomeData,
        type: "income",
        category: "freight",
        status: isPaid ? "completed" : "pending",
        tripId: existing.id,
      },
    });
  }

  const managedExpenses = existing.financialTransactions.filter(
    isManagedExpense
  );
  const managedIds = new Set(managedExpenses.map((t) => t.id));
  const managedById = new Map(managedExpenses.map((t) => [t.id, t]));
  const expenseContext = {
    tripNumber: existing.tripNumber,
    date: data.startDate,
    vehicleId: data.vehicleId,
    driverId: data.driverId,
  };
  const keptIds = new Set<string>();
  for (const expense of data.expenses) {
    const previous = expense.id ? managedById.get(expense.id) : undefined;
    const expenseData = expenseTransactionData(expense, {
      ...expenseContext,
      // Дата вже збереженої витрати належить запису в «Фінансах», а не формі
      // рейса: інакше редагування рейса переносило б заправку в інший місяць.
      date: expense.date ?? previous?.date ?? data.startDate,
    });
    if (expense.id) {
      if (!managedIds.has(expense.id)) {
        throw new TripDomainError(
          400,
          "Одна з витрат не належить до цього рейса",
          { expenses: "Одна з витрат не належить до цього рейса" }
        );
      }
      keptIds.add(expense.id);
      await db.financialTransaction.update({
        where: { id: expense.id },
        data: expenseData,
      });
    } else {
      await db.financialTransaction.create({
        data: { ...expenseData, tripId: existing.id },
      });
    }
  }
  const removedIds = managedExpenses
    .filter((t) => !keptIds.has(t.id))
    .map((t) => t.id);
  if (removedIds.length > 0) {
    await db.financialTransaction.deleteMany({
      where: {
        id: { in: removedIds },
        tripId: existing.id,
        maintenanceRecordId: null,
        driverPayoutId: null,
      },
    });
  }

  await upsertPayout(db, {
    existing: salaryPayout,
    payoutType: "salary",
    amountUah: finance.driverSalaryUah,
    comment: salaryComment(
      refs.driver.salaryScheme as SalaryScheme,
      refs.driver.salaryRate,
      finance,
      totalTripKm(data)
    ),
    driverId: data.driverId,
    tripId: existing.id,
    date: settlementDate,
  });
  await upsertPayout(db, {
    existing: perDiemPayout,
    payoutType: "per_diem",
    amountUah: finance.perDiemUah,
    comment: `Відрядні: ${data.tripDays} дн x ${formatNumberSpaces(refs.driver.perDiemRateUah)} грн`,
    driverId: data.driverId,
    tripId: existing.id,
    date: settlementDate,
  });

  await db.trip.update({
    where: { id: existing.id },
    data: {
      ...tripAccountingFields(data, finance),
      paymentDueDate: isPaid ? existing.paymentDueDate : paymentDueDate,
    },
  });

  const wasCounted = existing.status === "completed";
  const isCounted = data.status === "completed";
  const oldKm = existing.distanceLoadedKm + existing.distanceEmptyKm;
  const newKm = totalTripKm(data);
  const sameVehicle = existing.vehicleId === data.vehicleId;
  if (wasCounted && (!isCounted || !sameVehicle)) {
    await db.vehicle.update({
      where: { id: existing.vehicleId },
      data: { currentOdometerKm: { increment: -oldKm } },
    });
  }
  if (isCounted && (!wasCounted || !sameVehicle)) {
    await db.vehicle.update({
      where: { id: data.vehicleId },
      data: { currentOdometerKm: { increment: newKm } },
    });
  }
  if (wasCounted && isCounted && sameVehicle && newKm !== oldKm) {
    await db.vehicle.update({
      where: { id: data.vehicleId },
      data: { currentOdometerKm: { increment: newKm - oldKm } },
    });
  }

  // Підсумки рейса — за фактичними записами (реєстр «Фінанси» + нарахування),
  // інакше ремонти в дорозі зникають з totalExpensesUah/netProfitUah після
  // будь-якого редагування форми рейса.
  return recalculateTripFinance(db, existing.id);
}

async function loadTripOptions(
  db: Prisma.TransactionClient
): Promise<TripOptions> {
  const [vehicles, drivers, counterparties, taxRates] = await Promise.all([
    db.vehicle.findMany({
      orderBy: { plateNumber: "asc" },
      select: {
        id: true,
        plateNumber: true,
        brand: true,
        model: true,
        currentOdometerKm: true,
        isArchived: true,
      },
    }),
    db.driver.findMany({
      orderBy: { fullName: "asc" },
      select: {
        id: true,
        fullName: true,
        salaryScheme: true,
        salaryRate: true,
        perDiemRateUah: true,
        isArchived: true,
      },
    }),
    db.counterparty.findMany({
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        defaultPaymentForm: true,
        paymentTermsDays: true,
        isArchived: true,
      },
    }),
    loadTaxRates(db),
  ]);
  return {
    vehicles,
    drivers: drivers.map((driver) => ({
      ...driver,
      salaryScheme: driver.salaryScheme as SalaryScheme,
    })),
    counterparties: counterparties.map((counterparty) => ({
      ...counterparty,
      defaultPaymentForm: counterparty.defaultPaymentForm as PaymentForm,
    })),
    taxRates,
  };
}

function buildTripListWhere(
  query: TripListQuery,
  today: string
): Prisma.TripWhereInput {
  const conditions: Prisma.TripWhereInput[] = [];

  if (query.dateFrom || query.dateTo) {
    conditions.push({
      startDate: {
        ...(query.dateFrom ? { gte: query.dateFrom } : {}),
        ...(query.dateTo ? { lte: query.dateTo } : {}),
      },
    });
  }
  if (query.vehicleId) conditions.push({ vehicleId: query.vehicleId });
  if (query.driverId) conditions.push({ driverId: query.driverId });
  if (query.counterpartyId) conditions.push({ counterpartyId: query.counterpartyId });
  if (query.paymentForm) conditions.push({ paymentForm: query.paymentForm });
  if (query.status) conditions.push({ status: query.status });

  if (query.paymentStatus === "paid") {
    conditions.push({ paymentStatus: "paid" });
  } else if (query.paymentStatus === "overdue") {
    conditions.push({ paymentStatus: "pending", paymentDueDate: { lt: today } });
  } else if (query.paymentStatus === "pending") {
    conditions.push({
      paymentStatus: "pending",
      OR: [{ paymentDueDate: null }, { paymentDueDate: { gte: today } }],
    });
  }

  if (query.search) {
    const search = { contains: query.search };
    conditions.push({
      OR: [
        { tripNumber: search },
        { origin: search },
        { cargoDescription: search },
        { destination: search },
        { vehicle: { is: { plateNumber: search } } },
        { driver: { is: { fullName: search } } },
        { counterparty: { is: { name: search } } },
      ],
    });
  }

  return conditions.length > 0 ? { AND: conditions } : {};
}

function toTripListItem(
  row: Prisma.TripGetPayload<{
    include: {
      vehicle: { select: { id: true; plateNumber: true } };
      driver: { select: { id: true; fullName: true } };
      counterparty: { select: { id: true; name: true } };
      financialTransactions: true;
      driverPayouts: { select: { payoutType: true; isPaid: true } };
    };
  }>
): TripListItem {
  const { vehicle, driver, counterparty, financialTransactions, driverPayouts, ...trip } = row;
  return {
    ...trip,
    cargoType: trip.cargoType as TripListItem["cargoType"],
    currency: trip.currency as TripListItem["currency"],
    paymentForm: trip.paymentForm as TripListItem["paymentForm"],
    status: trip.status as TripListItem["status"],
    paymentStatus: trip.paymentStatus as TripListItem["paymentStatus"],
    vehicle,
    driver,
    counterparty,
    expenses: financialTransactions.map((t) => ({
      id: t.id,
      category: t.category as TripExpenseCategory,
      date: t.date,
      amountUah: t.amountUah,
      paymentForm: t.paymentForm as PaymentForm,
      fuelLiters: t.fuelLiters,
      fuelStationName: t.fuelStationName,
    })),
    salaryPaid: driverPayouts.some(
      (p) => p.payoutType === "salary" && p.isPaid
    ),
    perDiemPaid: driverPayouts.some(
      (p) => p.payoutType === "per_diem" && p.isPaid
    ),
  };
}

export async function listTrips(
  db: Prisma.TransactionClient,
  query: TripListQuery
): Promise<TripsListResponse> {
  const today = isoDateTodayKyiv();
  const [rows, options] = await Promise.all([
    db.trip.findMany({
      where: buildTripListWhere(query, today),
      orderBy: [{ startDate: "desc" }, { tripNumber: "desc" }],
      include: {
        vehicle: { select: { id: true, plateNumber: true } },
        driver: { select: { id: true, fullName: true } },
        counterparty: { select: { id: true, name: true } },
        financialTransactions: {
          where: {
            type: "expense",
            maintenanceRecordId: null,
            driverPayoutId: null,
            category: { in: [...EXPENSE_CATEGORIES] },
          },
        },
        driverPayouts: { select: { payoutType: true, isPaid: true } },
      },
    }),
    loadTripOptions(db),
  ]);

  const trips = rows.map(toTripListItem);
  const summary: TripListSummary = trips.reduce<TripListSummary>(
    (acc, trip) => {
      const freightUah = roundMoney(trip.freightAmount * trip.exchangeRate);
      const isPaid = trip.paymentStatus === "paid";
      const isOverdue =
        trip.paymentStatus === "pending" &&
        trip.paymentDueDate !== null &&
        trip.paymentDueDate < today;
      acc.tripCount += 1;
      acc.totalKm += trip.distanceLoadedKm + trip.distanceEmptyKm;
      acc.paidUah += isPaid ? freightUah : 0;
      acc.pendingUah += !isPaid ? freightUah : 0;
      acc.pendingCount += !isPaid ? 1 : 0;
      acc.overdueCount += isOverdue ? 1 : 0;
      acc.netProfitUah += trip.netProfitUah;
      acc.lossCount += trip.netProfitUah < 0 ? 1 : 0;
      return acc;
    },
    {
      tripCount: 0,
      totalKm: 0,
      pendingUah: 0,
      pendingCount: 0,
      overdueCount: 0,
      paidUah: 0,
      netProfitUah: 0,
      lossCount: 0,
    }
  );

  return {
    trips,
    summary: {
      ...summary,
      pendingUah: roundMoney(summary.pendingUah),
      paidUah: roundMoney(summary.paidUah),
      netProfitUah: roundMoney(summary.netProfitUah),
    },
    options,
    today,
  };
}

interface TripFinanceSources {
  freightAmount: number;
  exchangeRate: number;
  taxRatePercent: number;
  weightLoadedTons: number;
  weightUnloadedTons: number | null;
}

/**
 * Розшифровка фінансів рейса за фактичними записами: витрати в дорозі = усі
 * видаткові транзакції (включно з ремонтами в дорозі), ЗП та добові — з нарахувань
 * водієві. Транзакції виплачених нарахувань (driverPayoutId) не дублюються.
 */
function summarizeTripFinance(
  trip: TripFinanceSources,
  transactions: ReadonlyArray<{
    type: string;
    driverPayoutId: string | null;
    amountUah: number;
  }>,
  payouts: ReadonlyArray<{ payoutType: string; amountUah: number }>
): TripFinanceBreakdown {
  const freightAmountUah = roundMoney(trip.freightAmount * trip.exchangeRate);
  const taxAmountUah = calculateTripTaxAmount(
    freightAmountUah,
    trip.taxRatePercent
  );
  const roadExpensesUah = roundMoney(
    transactions
      .filter((t) => t.type === "expense" && t.driverPayoutId === null)
      .reduce((sum, t) => sum + t.amountUah, 0)
  );
  const payoutSum = (payoutType: string) =>
    roundMoney(
      payouts
        .filter((p) => p.payoutType === payoutType)
        .reduce((sum, p) => sum + p.amountUah, 0)
    );
  const driverSalaryUah = payoutSum("salary");
  const perDiemUah = payoutSum("per_diem");
  const totalExpensesUah = roundMoney(
    roadExpensesUah + driverSalaryUah + perDiemUah
  );
  const netProfitUah = roundMoney(
    freightAmountUah - taxAmountUah - totalExpensesUah
  );
  const { weightDiffPercent } = calculateWeightDiff(
    trip.weightLoadedTons,
    trip.weightUnloadedTons
  );
  return {
    freightAmountUah,
    taxRatePercent: trip.taxRatePercent,
    taxAmountUah,
    roadExpensesUah,
    driverSalaryUah,
    perDiemUah,
    totalExpensesUah,
    netProfitUah,
    weightDiffPercent,
  };
}

/**
 * Фактичні підсумки рейса за реєстром (без запису в БД) — для звірки та
 * одноразового перерахунку історичних рейсів.
 */
export async function computeTripTotals(
  db: Prisma.TransactionClient,
  tripId: string
): Promise<Pick<Trip, "totalExpensesUah" | "netProfitUah">> {
  const trip = await db.trip.findUnique({ where: { id: tripId } });
  if (!trip) {
    throw new TripDomainError(404, "Рейс не знайдено");
  }
  const [transactions, payouts] = await Promise.all([
    db.financialTransaction.findMany({ where: { tripId } }),
    db.driverPayout.findMany({ where: { tripId } }),
  ]);
  const finance = summarizeTripFinance(trip, transactions, payouts);
  return {
    totalExpensesUah: finance.totalExpensesUah,
    netProfitUah: finance.netProfitUah,
  };
}

/**
 * Перераховує totalExpensesUah та netProfitUah рейса за фактичними
 * транзакціями й нарахуваннями (після додавання витрати чи ремонту в дорозі).
 */
export async function recalculateTripFinance(
  db: Prisma.TransactionClient,
  tripId: string
): Promise<Trip> {
  const totals = await computeTripTotals(db, tripId);
  return db.trip.update({ where: { id: tripId }, data: totals });
}

/** Повна картка аудиту рейса: витрати, нарахування, ремонти, розшифровка прибутку. */
export async function getTripDetail(
  db: Prisma.TransactionClient,
  tripId: string
): Promise<TripDetailResponse> {
  const row = await db.trip.findUnique({
    where: { id: tripId },
    include: {
      vehicle: {
        select: { id: true, plateNumber: true, brand: true, model: true },
      },
      driver: {
        select: {
          id: true,
          fullName: true,
          salaryScheme: true,
          salaryRate: true,
          perDiemRateUah: true,
        },
      },
      counterparty: { select: { id: true, name: true } },
      financialTransactions: {
        orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      },
      driverPayouts: { orderBy: [{ date: "asc" }, { createdAt: "asc" }] },
      maintenanceRecords: { orderBy: [{ date: "asc" }, { createdAt: "asc" }] },
    },
  });
  if (!row) {
    throw new TripDomainError(404, "Рейс не знайдено");
  }

  const {
    vehicle,
    driver,
    counterparty,
    financialTransactions,
    driverPayouts,
    maintenanceRecords,
    ...trip
  } = row;

  return {
    trip: {
      ...trip,
      cargoType: trip.cargoType as TripDetail["cargoType"],
      currency: trip.currency as TripDetail["currency"],
      paymentForm: trip.paymentForm as TripDetail["paymentForm"],
      status: trip.status as TripDetail["status"],
      paymentStatus: trip.paymentStatus as TripDetail["paymentStatus"],
      vehicle,
      driver: driver
        ? { ...driver, salaryScheme: driver.salaryScheme as SalaryScheme }
        : null,
      counterparty,
      expenses: financialTransactions
        .filter((t) => t.type === "expense")
        .map((t) => ({
          id: t.id,
          date: t.date,
          category: t.category as TripDetailExpenseCategory,
          amountUah: t.amountUah,
          paymentForm: t.paymentForm as PaymentForm,
          description: t.description,
          fuelLiters: t.fuelLiters,
          fuelPricePerLiter: t.fuelPricePerLiter,
          fuelStationName: t.fuelStationName,
          maintenanceRecordId: t.maintenanceRecordId,
        })),
      payouts: driverPayouts
        .filter((p) => p.payoutType === "salary" || p.payoutType === "per_diem")
        .map((p) => ({
          id: p.id,
          date: p.date,
          payoutType: p.payoutType as TripDetailPayout["payoutType"],
          amountUah: p.amountUah,
          isPaid: p.isPaid,
          comment: p.comment,
        })),
      maintenanceRecords: maintenanceRecords.map((m) => ({
        id: m.id,
        date: m.date,
        serviceType: m.serviceType,
        description: m.description,
        serviceStationName: m.serviceStationName,
        odometerKm: m.odometerKm,
        partsCostUah: m.partsCostUah,
        laborCostUah: m.laborCostUah,
        totalCostUah: m.totalCostUah,
        paymentForm: m.paymentForm as PaymentForm,
      })),
      finance: summarizeTripFinance(trip, financialTransactions, driverPayouts),
      salaryPaid: driverPayouts.some(
        (p) => p.payoutType === "salary" && p.isPaid
      ),
      perDiemPaid: driverPayouts.some(
        (p) => p.payoutType === "per_diem" && p.isPaid
      ),
    },
    options: await loadTripOptions(db),
    today: isoDateTodayKyiv(),
  };
}

/**
 * Додає витрату до рейса. Ремонт у дорозі автоматично створює MaintenanceRecord
 * (із поділом на запчастини/роботи), після чого маржа рейса перераховується.
 */
export async function addTripExpense(
  db: Prisma.TransactionClient,
  tripId: string,
  input: TripExpenseCreateInput
): Promise<Trip> {
  const trip = await db.trip.findUnique({ where: { id: tripId } });
  if (!trip) {
    throw new TripDomainError(404, "Рейс не знайдено");
  }

  if (input.category === "repair") {
    const partsCostUah = roundMoney(input.partsCostUah ?? 0);
    const laborCostUah = roundMoney(input.laborCostUah ?? 0);
    const totalCostUah = roundMoney(partsCostUah + laborCostUah);
    const vehicle = await db.vehicle.findUnique({
      where: { id: trip.vehicleId },
      select: { currentOdometerKm: true },
    });
    const record = await db.maintenanceRecord.create({
      data: {
        vehicleId: trip.vehicleId,
        tripId,
        date: input.date,
        serviceType: "repair",
        description: input.description,
        serviceStationName: input.serviceStationName,
        odometerKm: input.odometerKm ?? vehicle?.currentOdometerKm ?? 0,
        partsCostUah,
        laborCostUah,
        totalCostUah,
        paymentForm: input.paymentForm,
      },
    });
    await db.financialTransaction.create({
      data: {
        date: input.date,
        type: "expense",
        category: "repair",
        amountUah: totalCostUah,
        paymentForm: input.paymentForm,
        status: "completed",
        description: `${input.description}, рейс ${trip.tripNumber}`,
        tripId,
        vehicleId: trip.vehicleId,
        driverId: trip.driverId,
        maintenanceRecordId: record.id,
      },
    });
  } else {
    const isFuel = input.category === "fuel";
    await db.financialTransaction.create({
      data: {
        date: input.date,
        type: "expense",
        category: input.category,
        amountUah: roundMoney(input.amountUah),
        paymentForm: input.paymentForm,
        status: "completed",
        description: expenseDescription({
          category: input.category,
          description: "description" in input ? input.description : null,
          station: isFuel ? (input.fuelStationName ?? null) : null,
          liters: isFuel ? (input.fuelLiters ?? null) : null,
          tripNumber: trip.tripNumber,
        }),
        tripId,
        vehicleId: trip.vehicleId,
        driverId: trip.driverId,
        fuelLiters: isFuel ? (input.fuelLiters ?? null) : null,
        fuelPricePerLiter:
          isFuel && input.fuelLiters !== null && input.fuelLiters !== undefined
            ? fuelPricePerLiter(input.amountUah, input.fuelLiters)
            : null,
        fuelStationName: isFuel ? (input.fuelStationName ?? null) : null,
      },
    });
  }

  return recalculateTripFinance(db, tripId);
}

/**
 * Підтвердження оплати фрахту: paymentStatus 'pending' → 'paid' та
 * FinancialTransaction фрахту 'pending' → 'completed'. Повторний виклик ідемпотентний.
 */
export async function markTripPaid(
  db: Prisma.TransactionClient,
  tripId: string,
  input: TripMarkPaidInput
): Promise<Trip> {
  const trip = await db.trip.findUnique({
    where: { id: tripId },
    include: {
      financialTransactions: {
        where: { type: "income", category: "freight" },
      },
    },
  });
  if (!trip) {
    throw new TripDomainError(404, "Рейс не знайдено");
  }
  if (trip.paymentStatus === "paid") {
    return trip;
  }

  const income = trip.financialTransactions[0] ?? null;
  if (income) {
    await db.financialTransaction.update({
      where: { id: income.id },
      data: {
        status: "completed",
        description: incomeDescription(
          trip.tripNumber,
          `${trip.origin} → ${trip.destination}`,
          true,
          trip.paymentDueDate
        ),
      },
    });
  }
  return db.trip.update({
    where: { id: tripId },
    data: { paymentStatus: "paid", paidAt: input.paidAt },
  });
}

/**
 * Видаляє рейс (лише неоплачений): транзакція фрахту, витрати форми та
 * невиплачені нарахування видаляються; ремонти в дорозі й виплачені нарахування
 * зберігаються (tripId стає null); пробіг завершеного рейса відкочується з ТЗ.
 */
export async function deleteTrip(
  db: Prisma.TransactionClient,
  tripId: string
): Promise<void> {
  const trip = await db.trip.findUnique({
    where: { id: tripId },
    include: { financialTransactions: true, driverPayouts: true },
  });
  if (!trip) {
    throw new TripDomainError(404, "Рейс не знайдено");
  }
  if (trip.paymentStatus === "paid") {
    throw new TripDomainError(
      409,
      "Оплачений рейс не можна видалити: фрахт уже зафіксовано у «Фінансах»."
    );
  }

  const removableTransactionIds = trip.financialTransactions
    .filter(
      (t) =>
        isManagedExpense(t) || (t.type === "income" && t.category === "freight")
    )
    .map((t) => t.id);
  const unpaidPayoutIds = trip.driverPayouts
    .filter((p) => !p.isPaid)
    .map((p) => p.id);

  if (removableTransactionIds.length > 0) {
    await db.financialTransaction.deleteMany({
      where: { id: { in: removableTransactionIds } },
    });
  }
  if (unpaidPayoutIds.length > 0) {
    await db.driverPayout.deleteMany({
      where: { id: { in: unpaidPayoutIds } },
    });
  }
  await db.trip.delete({ where: { id: tripId } });

  if (trip.status === "completed") {
    await db.vehicle.update({
      where: { id: trip.vehicleId },
      data: {
        currentOdometerKm: {
          decrement: trip.distanceLoadedKm + trip.distanceEmptyKm,
        },
      },
    });
  }
}
