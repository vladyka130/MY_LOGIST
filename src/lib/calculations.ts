import type { DriverStatus, PayoutType, SalaryScheme } from "@/types/models";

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
