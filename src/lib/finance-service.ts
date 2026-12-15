import type { Prisma } from "@prisma/client";
import type {
  FinanceTransactionRow,
  TransactionStatus,
} from "@/types/finance";
import type {
  FinanceListQuery,
  FinanceTransactionCreateInput,
  FinanceTransactionUpdateInput,
} from "./validators";
import type {
  PaymentForm,
  TransactionCategory,
  TransactionType,
} from "@/types/models";
import { fuelPricePerLiter, roundMoney } from "./calculations";
import { isoDateTodayKyiv } from "./dates";
import { loadTaxRates } from "./trips-service";

export class FinanceDomainError extends Error {
  readonly status: number;
  readonly fieldErrors: Record<string, string>;

  constructor(
    status: number,
    message: string,
    fieldErrors: Record<string, string> = {},
  ) {
    super(message);
    this.name = "FinanceDomainError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

type FinanceDb = Prisma.TransactionClient;

const MANUAL_EXPENSE_CATEGORIES = ["fuel", "parking", "toll", "other"] as const;

function normalizeOptional(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

function formatDecimal(value: number): string {
  const rounded = roundMoney(value);
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(".", ",");
}

export function isManualTransaction(tx: {
  tripId: string | null;
  maintenanceRecordId: string | null;
  driverPayoutId: string | null;
  category: string;
}): boolean {
  return (
    tx.tripId === null &&
    tx.maintenanceRecordId === null &&
    tx.driverPayoutId === null &&
    tx.category !== "freight"
  );
}

export function buildFinanceWhere(
  query: FinanceListQuery,
): Prisma.FinancialTransactionWhereInput {
  const conditions: Prisma.FinancialTransactionWhereInput[] = [];
  if (query.dateFrom || query.dateTo) {
    conditions.push({
      date: {
        ...(query.dateFrom ? { gte: query.dateFrom } : {}),
        ...(query.dateTo ? { lte: query.dateTo } : {}),
      },
    });
  }
  if (query.type) conditions.push({ type: query.type });
  if (query.category) conditions.push({ category: query.category });
  if (query.paymentForm) conditions.push({ paymentForm: query.paymentForm });
  if (query.vehicleId) conditions.push({ vehicleId: query.vehicleId });
  if (query.driverId) conditions.push({ driverId: query.driverId });
  if (query.counterpartyId) conditions.push({ counterpartyId: query.counterpartyId });
  if (query.status) conditions.push({ status: query.status });
  return conditions.length > 0 ? { AND: conditions } : {};
}

export async function listFinance(db: FinanceDb, query: FinanceListQuery) {
  const [rows, vehicles, drivers, counterparties, taxRates] = await Promise.all([
    db.financialTransaction.findMany({
      where: buildFinanceWhere(query),
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      include: {
        trip: { select: { id: true, tripNumber: true, origin: true, destination: true } },
        vehicle: { select: { id: true, plateNumber: true } },
        driver: { select: { id: true, fullName: true } },
        counterparty: { select: { id: true, name: true } },
      },
    }),
    db.vehicle.findMany({
      orderBy: { plateNumber: "asc" },
      select: { id: true, plateNumber: true, brand: true, model: true, isArchived: true },
    }),
    db.driver.findMany({
      orderBy: { fullName: "asc" },
      select: { id: true, fullName: true, isArchived: true },
    }),
    db.counterparty.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, isArchived: true },
    }),
    loadTaxRates(db),
  ]);

  let incomeCompletedUah = 0;
  let receivablesUah = 0;
  let expensesUah = 0;
  let incomeCompletedCount = 0;
  let receivablesCount = 0;
  let expensesCount = 0;

  for (const row of rows) {
    if (row.type === "income") {
      if (row.status === "completed") {
        incomeCompletedUah += row.amountUah;
        incomeCompletedCount += 1;
      } else {
        receivablesUah += row.amountUah;
        receivablesCount += 1;
      }
    } else {
      expensesUah += row.amountUah;
      expensesCount += 1;
    }
  }

  const roundedIncome = roundMoney(incomeCompletedUah);
  const roundedReceivables = roundMoney(receivablesUah);
  const roundedExpenses = roundMoney(expensesUah);

  const transactions: FinanceTransactionRow[] = rows.map((row) => ({
    id: row.id,
    date: row.date,
    type: row.type as TransactionType,
    category: row.category as TransactionCategory,
    amountUah: row.amountUah,
    paymentForm: row.paymentForm as PaymentForm,
    status: row.status as TransactionStatus,
    description: row.description,
    trip: row.trip,
    vehicle: row.vehicle,
    driver: row.driver,
    counterparty: row.counterparty,
    fuelLiters: row.fuelLiters,
    fuelPricePerLiter: row.fuelPricePerLiter,
    fuelStationName: row.fuelStationName,
    maintenanceRecordId: row.maintenanceRecordId,
    driverPayoutId: row.driverPayoutId,
    isManual: isManualTransaction(row),
  }));

  return {
    transactions,
    totals: {
      incomeCompletedUah: roundedIncome,
      receivablesUah: roundedReceivables,
      expensesUah: roundedExpenses,
      balanceUah: roundMoney(roundedIncome - roundedExpenses),
      incomeCompletedCount,
      receivablesCount,
      expensesCount,
    },
    options: { vehicles, drivers, counterparties, taxRates },
    today: isoDateTodayKyiv(),
  };
}

interface ResolvedRefs {
  vehicleId: string | null;
  driverId: string | null;
  counterpartyId: string | null;
}

async function resolveOptionalRefs(
  db: FinanceDb,
  input: {
    vehicleId?: string | null;
    driverId?: string | null;
    counterpartyId?: string | null;
  },
): Promise<ResolvedRefs> {
  const vehicleId = normalizeOptional(input.vehicleId);
  const driverId = normalizeOptional(input.driverId);
  const counterpartyId = normalizeOptional(input.counterpartyId);

  const [vehicle, driver, counterparty] = await Promise.all([
    vehicleId ? db.vehicle.findUnique({ where: { id: vehicleId }, select: { id: true } }) : null,
    driverId ? db.driver.findUnique({ where: { id: driverId }, select: { id: true } }) : null,
    counterpartyId
      ? db.counterparty.findUnique({ where: { id: counterpartyId }, select: { id: true } })
      : null,
  ]);

  if (vehicleId && !vehicle) {
    throw new FinanceDomainError(400, "Транспортний засіб не знайдено", {
      vehicleId: "Транспортний засіб не знайдено. Перезавантажте сторінку та спробуйте ще раз.",
    });
  }
  if (driverId && !driver) {
    throw new FinanceDomainError(400, "Водія не знайдено", {
      driverId: "Водія не знайдено. Перезавантажте сторінку та спробуйте ще раз.",
    });
  }
  if (counterpartyId && !counterparty) {
    throw new FinanceDomainError(400, "Контрагента не знайдено", {
      counterpartyId: "Контрагента не знайдено. Перезавантажте сторінку та спробуйте ще раз.",
    });
  }

  return { vehicleId, driverId, counterpartyId };
}

interface FuelDetails {
  fuelLiters: number | null;
  fuelPricePerLiter: number | null;
  fuelStationName: string | null;
}

function buildFuelDetails(
  amountUah: number,
  category: string,
  liters: number | null | undefined,
  station: string | null | undefined,
): FuelDetails {
  if (category !== "fuel") {
    return { fuelLiters: null, fuelPricePerLiter: null, fuelStationName: null };
  }
  const fuelLiters = liters ?? null;
  const fuelStationName = normalizeOptional(station);
  const pricePerLiter =
    fuelLiters !== null && fuelLiters > 0
      ? fuelPricePerLiter(amountUah, fuelLiters)
      : null;
  return { fuelLiters, fuelPricePerLiter: pricePerLiter, fuelStationName };
}

function fuelDisplayParts(liters: number | null, station: string | null): string | null {
  const parts = [station, liters !== null ? `${formatDecimal(liters)} л` : null].filter(
    (part): part is string => Boolean(part),
  );
  return parts.length > 0 ? parts.join(", ") : null;
}

export async function createManualTransaction(
  db: FinanceDb,
  input: FinanceTransactionCreateInput,
) {
  const refs = await resolveOptionalRefs(db, input);
  const description = normalizeOptional(input.description);
  const fuel = buildFuelDetails(
    input.amountUah,
    input.category,
    input.type === "expense" ? input.fuelLiters : null,
    input.type === "expense" ? input.fuelStationName : null,
  );

  return db.financialTransaction.create({
    data: {
      date: input.date,
      type: input.type,
      category: input.category,
      amountUah: roundMoney(input.amountUah),
      paymentForm: input.paymentForm,
      status: "completed",
      description:
        description ??
        (input.type === "expense" && input.category === "fuel"
          ? (fuelDisplayParts(fuel.fuelLiters, fuel.fuelStationName) ?? "Заправка ПММ")
          : "Інші надходження"),
      vehicleId: refs.vehicleId,
      driverId: refs.driverId,
      counterpartyId: refs.counterpartyId,
      fuelLiters: fuel.fuelLiters,
      fuelPricePerLiter: fuel.fuelPricePerLiter,
      fuelStationName: fuel.fuelStationName,
    },
  });
}

export async function updateManualTransaction(
  db: FinanceDb,
  id: string,
  input: FinanceTransactionUpdateInput,
) {
  const existing = await db.financialTransaction.findUnique({ where: { id } });
  if (!existing) {
    throw new FinanceDomainError(404, "Операцію не знайдено. Можливо, її вже видалено.");
  }
  if (!isManualTransaction(existing)) {
    throw new FinanceDomainError(
      409,
      "Цю операцію створено системою (рейс, ремонт або виплата водієві). Редагувати можна лише позарейсові операції.",
    );
  }

  const isIncome = existing.type === "income";
  const nextCategory = isIncome ? "other" : (input.category ?? existing.category);

  if (isIncome && input.category !== undefined) {
    throw new FinanceDomainError(400, "Категорія доходу «Інші надходження» не змінюється", {
      category: "Для доходу доступна лише категорія «Інші надходження».",
    });
  }
  if (!isIncome && !MANUAL_EXPENSE_CATEGORIES.includes(nextCategory as (typeof MANUAL_EXPENSE_CATEGORIES)[number])) {
    throw new FinanceDomainError(400, "Некоректна категорія витрати", {
      category: "Оберіть категорію зі списку: ПММ, стоянка, проїзд або інша витрата.",
    });
  }

  const nextAmountUah =
    input.amountUah !== undefined ? roundMoney(input.amountUah) : existing.amountUah;

  const fuel = buildFuelDetails(
    nextAmountUah,
    nextCategory,
    input.fuelLiters !== undefined && input.fuelLiters !== null
      ? input.fuelLiters
      : input.fuelLiters === null
        ? null
        : existing.fuelLiters,
    input.fuelStationName !== undefined && input.fuelStationName !== null
      ? input.fuelStationName
      : input.fuelStationName === null
        ? null
        : existing.fuelStationName,
  );

  let description: string | null;
  if (input.description !== undefined && input.description !== null) {
    description = normalizeOptional(input.description);
  } else if (input.description === null) {
    description = null;
  } else {
    description = existing.description;
  }

  if (isIncome && (description === null || description.length < 3)) {
    throw new FinanceDomainError(400, "Опишіть призначення доходу", {
      description: "Опишіть призначення доходу (щонайменше 3 символи).",
    });
  }
  if (!isIncome && nextCategory !== "fuel" && (description === null || description.length < 3)) {
    throw new FinanceDomainError(400, "Опишіть витрату", {
      description: "Опишіть витрату (щонайменше 3 символи).",
    });
  }

  const refs = await resolveOptionalRefs(db, {
    vehicleId: input.vehicleId === undefined ? existing.vehicleId : input.vehicleId,
    driverId: input.driverId === undefined ? existing.driverId : input.driverId,
    counterpartyId:
      input.counterpartyId === undefined ? existing.counterpartyId : input.counterpartyId,
  });

  const finalDescription =
    description ??
    (isIncome
      ? "Інші надходження"
      : nextCategory === "fuel"
        ? (fuelDisplayParts(fuel.fuelLiters, fuel.fuelStationName) ?? "Заправка ПММ")
        : "Витрата");

  return db.financialTransaction.update({
    where: { id },
    data: {
      date: input.date ?? existing.date,
      type: existing.type,
      category: nextCategory,
      amountUah: nextAmountUah,
      paymentForm: input.paymentForm ?? existing.paymentForm,
      description: finalDescription,
      vehicleId: refs.vehicleId,
      driverId: refs.driverId,
      counterpartyId: refs.counterpartyId,
      fuelLiters: fuel.fuelLiters,
      fuelPricePerLiter: fuel.fuelPricePerLiter,
      fuelStationName: fuel.fuelStationName,
    },
  });
}

export async function deleteManualTransaction(db: FinanceDb, id: string) {
  const existing = await db.financialTransaction.findUnique({ where: { id } });
  if (!existing) {
    throw new FinanceDomainError(404, "Операцію не знайдено. Можливо, її вже видалено.");
  }
  if (!isManualTransaction(existing)) {
    throw new FinanceDomainError(
      409,
      "Системну операцію не можна видалити з «Фінансів» — вона створена рейсом, ремонтом або виплатою водієві.",
    );
  }
  await db.financialTransaction.delete({ where: { id } });
}
