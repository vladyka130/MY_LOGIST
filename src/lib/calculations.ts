import type { PayoutType } from "@/types/models";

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
