import type {
  DriverStatus,
  PaymentForm,
  PayoutType,
  SalaryScheme,
} from "@/types/models";

export function roundMoney(value: number): number {
  return Number(value.toFixed(2));
}

/** Ціна літра ПММ за сумою витрати та кількістю літрів (округлення до копійки). */
export function fuelPricePerLiter(amountUah: number, liters: number): number {
  return roundMoney(amountUah / liters);
}

export type TaxRates = Record<PaymentForm, number>;

export function resolveTripTaxRate(
  paymentForm: PaymentForm,
  taxRates: TaxRates
): number {
  if (paymentForm === "F1") return taxRates.F1;
  if (paymentForm === "F2") return taxRates.F2;
  return taxRates.F3;
}

export function calculateTripTaxAmount(
  freightAmountUah: number,
  taxRatePercent: number
): number {
  return roundMoney((freightAmountUah * taxRatePercent) / 100);
}

export function calculatePerDiem(
  tripDays: number,
  perDiemRateUah: number
): number {
  return roundMoney(tripDays * perDiemRateUah);
}

export interface TripFinanceInput {
  freightAmount: number;
  exchangeRate: number;
  paymentForm: PaymentForm;
  taxRates: TaxRates;
  /**
   * Ставка, уже закладена в рейс. Редагування не повинно переглядати її за
   * поточними налаштуваннями — нову ставку формують лише нові рейси.
   */
  lockedTaxRatePercent?: number | null;
  tripDays: number;
  perDiemRateUah: number;
  driverSalaryScheme: SalaryScheme;
  driverSalaryRate: number;
  totalDistanceKm: number;
  /** Суми витрат у дорозі, уведених у формі рейсу (уже в грн) */
  expenseAmountsUah: ReadonlyArray<number>;
}

export interface TripFinanceSummary {
  freightAmountUah: number;
  taxRatePercent: number;
  taxAmountUah: number;
  roadExpensesUah: number;
  driverSalaryUah: number;
  perDiemUah: number;
  totalExpensesUah: number;
  netProfitUah: number;
}

/**
 * Фінанси рейса за формулою DATA_MODEL.md:
 * netProfitUah = фрахт (у грн) − податок форми оплати − (витрати в дорозі + ЗП водія + добові).
 * Збитковий рейс дає від'ємний прибуток — не обрізається до 0.
 */
export function calculateTripFinance(input: TripFinanceInput): TripFinanceSummary {
  const freightAmountUah = roundMoney(
    input.freightAmount * input.exchangeRate
  );
  const taxRatePercent =
    input.lockedTaxRatePercent ??
    resolveTripTaxRate(input.paymentForm, input.taxRates);
  const taxAmountUah = calculateTripTaxAmount(
    freightAmountUah,
    taxRatePercent
  );
  const roadExpensesUah = roundMoney(
    input.expenseAmountsUah.reduce((sum, amount) => sum + amount, 0)
  );
  const driverSalaryUah = calculateDriverSalaryForTrip({
    freightAmountUah,
    totalDistanceKm: input.totalDistanceKm,
    driverSalaryScheme: input.driverSalaryScheme,
    driverSalaryRate: input.driverSalaryRate,
  });
  const perDiemUah = calculatePerDiem(input.tripDays, input.perDiemRateUah);
  const totalExpensesUah = roundMoney(
    roadExpensesUah + driverSalaryUah + perDiemUah
  );
  const netProfitUah = roundMoney(
    freightAmountUah - taxAmountUah - totalExpensesUah
  );

  return {
    freightAmountUah,
    taxRatePercent,
    taxAmountUah,
    roadExpensesUah,
    driverSalaryUah,
    perDiemUah,
    totalExpensesUah,
    netProfitUah,
  };
}

export interface WeightDiffSummary {
  weightDiffTons: number;
  /** Відсоток різниці від тоннажу завантаження; 0, якщо завантаження не вказане */
  weightDiffPercent: number;
}

/**
 * Різниця тоннажу: weightUnloadedTons − weightLoadedTons (нестача — від'ємна).
 * Якщо тоннаж вивантаження не вказаний, різниця вважається нульовою.
 */
export function calculateWeightDiff(
  weightLoadedTons: number,
  weightUnloadedTons: number | null
): WeightDiffSummary {
  const weightDiffTons =
    weightUnloadedTons === null
      ? 0
      : Number((weightUnloadedTons - weightLoadedTons).toFixed(3));
  const weightDiffPercent =
    weightLoadedTons > 0
      ? Number(((weightDiffTons / weightLoadedTons) * 100).toFixed(2))
      : 0;
  return { weightDiffTons, weightDiffPercent };
}

/** Номер рейса виду TR-2026-0147 — наступний за найбільшим існуючим у році виїзду. */
export function computeNextTripNumber(
  existingNumbers: ReadonlyArray<string>,
  year: number
): string {
  const prefix = `TR-${year}-`;
  const maxSequence = existingNumbers.reduce((max, number) => {
    if (!number.startsWith(prefix)) return max;
    const sequence = Number.parseInt(number.slice(prefix.length), 10);
    return Number.isFinite(sequence) ? Math.max(max, sequence) : max;
  }, 0);
  return `${prefix}${String(maxSequence + 1).padStart(4, "0")}`;
}

/**
 * Автоматично визначає актуальний статус водія на основі активних рейсів (`in_progress`):
 * - якщо є активний рейс -> "in_trip"
 * - якщо немає активних рейсів і водій у відпустці -> "vacation"
 * - інакше -> "available" ("Вільний")
 */
export function resolveDriverStatus(
  storedStatus: DriverStatus | string,
  activeTripsCount: number
): DriverStatus {
  if (activeTripsCount > 0) return "in_trip";
  if (storedStatus === "vacation") return "vacation";
  return "available";
}

export interface TripSalaryCalculationInput {
  freightAmountUah: number;
  totalDistanceKm: number;
  driverSalaryScheme: SalaryScheme;
  driverSalaryRate: number;
  /** Пріоритетна ставка для конкретного рейсу (якщо власник вказав вручну) */
  tripSalaryRateOverride?: number | null;
}

/**
 * Обчислює ЗП водія за рейс:
 * якщо для рейсу вказано індивідуальну ставку, вона має пріоритет над ставкою з картки водія.
 */
export function calculateDriverSalaryForTrip(
  input: TripSalaryCalculationInput
): number {
  const effectiveRate =
    input.tripSalaryRateOverride !== undefined &&
    input.tripSalaryRateOverride !== null
      ? input.tripSalaryRateOverride
      : input.driverSalaryRate;

  if (input.driverSalaryScheme === "percent_freight") {
    return Number(((input.freightAmountUah * effectiveRate) / 100).toFixed(2));
  }
  if (input.driverSalaryScheme === "per_km") {
    return Number((input.totalDistanceKm * effectiveRate).toFixed(2));
  }
  return Number(effectiveRate.toFixed(2));
}

export interface DriverPayoutBalanceItem {
  payoutType: PayoutType | string;
  amountUah: number;
  isPaid: boolean;
}

export interface DriverBalanceSummary {
  salaryUnpaidUah: number;
  perDiemUnpaidUah: number;
  bonusUnpaidUah: number;
  advancesUah: number;
  deductionsUah: number;
  grossUnpaidUah: number;
  balanceDueUah: number;
}

/**
 * Обчислює деталізацію балансу водія до виплати:
 * ЗП + відрядні + премії (невиплачені) − аванси − утримання.
 */
export function calculateDriverBalance(
  payouts: ReadonlyArray<DriverPayoutBalanceItem>
): DriverBalanceSummary {
  let salaryUnpaidUah = 0;
  let perDiemUnpaidUah = 0;
  let bonusUnpaidUah = 0;
  let advancesUah = 0;
  let deductionsUah = 0;

  for (const p of payouts) {
    if (p.payoutType === "salary" && !p.isPaid) {
      salaryUnpaidUah += p.amountUah;
    } else if (p.payoutType === "per_diem" && !p.isPaid) {
      perDiemUnpaidUah += p.amountUah;
    } else if (p.payoutType === "bonus" && !p.isPaid) {
      bonusUnpaidUah += p.amountUah;
    } else if (p.payoutType === "advance") {
      advancesUah += p.amountUah;
    } else if (p.payoutType === "deduction") {
      deductionsUah += p.amountUah;
    }
  }

  const grossUnpaidUah = Number(
    (salaryUnpaidUah + perDiemUnpaidUah + bonusUnpaidUah).toFixed(2)
  );

  // Якщо всі нарахування вже виплачено (grossUnpaidUah === 0), борг перед водієм = 0
  const balanceDueUah =
    grossUnpaidUah === 0
      ? 0
      : Number(
          Math.max(0, grossUnpaidUah - advancesUah - deductionsUah).toFixed(2)
        );

  return {
    salaryUnpaidUah: Number(salaryUnpaidUah.toFixed(2)),
    perDiemUnpaidUah: Number(perDiemUnpaidUah.toFixed(2)),
    bonusUnpaidUah: Number(bonusUnpaidUah.toFixed(2)),
    advancesUah: Number(advancesUah.toFixed(2)),
    deductionsUah: Number(deductionsUah.toFixed(2)),
    grossUnpaidUah,
    balanceDueUah,
  };
}
