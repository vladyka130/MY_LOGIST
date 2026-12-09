import { describe, expect, it } from "vitest";
import {
  calculateDriverBalance,
  calculateDriverSalaryForTrip,
  resolveDriverStatus,
} from "@/lib/calculations";
import {
  driverCreateSchema,
  driverPayoutCreateSchema,
} from "@/lib/validators";

describe("T06: Розрахунок балансу водія (AC04) та валідатори водіїв", () => {
  it("обчислює залишок 15 000 + 3 000 + 2 000 − 4 000 = 16 000 грн (AC04)", () => {
    const summary = calculateDriverBalance([
      { payoutType: "salary", amountUah: 15000, isPaid: false },
      { payoutType: "per_diem", amountUah: 3000, isPaid: false },
      { payoutType: "bonus", amountUah: 2000, isPaid: false },
      { payoutType: "advance", amountUah: 4000, isPaid: true },
    ]);

    expect(summary.grossUnpaidUah).toBe(20000);
    expect(summary.advancesUah).toBe(4000);
    expect(summary.balanceDueUah).toBe(16000);
  });

  it("повертає 0 грн після виплати всіх нарахувань", () => {
    const settled = calculateDriverBalance([
      { payoutType: "salary", amountUah: 15000, isPaid: true },
      { payoutType: "per_diem", amountUah: 3000, isPaid: true },
      { payoutType: "bonus", amountUah: 2000, isPaid: true },
      { payoutType: "advance", amountUah: 4000, isPaid: true },
    ]);

    expect(settled.balanceDueUah).toBe(0);
  });

  it("валідує створення водія та нарахування", () => {
    expect(
      driverCreateSchema.safeParse({
        fullName: "Сидоренко Іван",
        phone: "+380671112233",
        salaryScheme: "percent_freight",
        salaryRate: 12,
        perDiemRateUah: 500,
      }).success
    ).toBe(true);

    expect(
      driverPayoutCreateSchema.safeParse({
        date: "2026-12-09",
        payoutType: "bonus",
        amountUah: -500,
        paymentForm: "F3",
      }).success
    ).toBe(false);

    expect(
      driverCreateSchema.safeParse({
        fullName: "Сидоренко Іван",
        phone: "+380671112233",
        salaryScheme: "percent_freight",
        salaryRate: 120,
        perDiemRateUah: 500,
      }).success
    ).toBe(false);
  });

  it("використовує відсоткову ставку з картки водія та пріоритет індивідуальної ставки рейсу", () => {
    const defaultSalary = calculateDriverSalaryForTrip({
      freightAmountUah: 40000,
      totalDistanceKm: 500,
      driverSalaryScheme: "percent_freight",
      driverSalaryRate: 12,
    });
    expect(defaultSalary).toBe(4800);

    const overrideSalary = calculateDriverSalaryForTrip({
      freightAmountUah: 40000,
      totalDistanceKm: 500,
      driverSalaryScheme: "percent_freight",
      driverSalaryRate: 12,
      tripSalaryRateOverride: 15,
    });
    expect(overrideSalary).toBe(6000);
  });

  it("автоматично визначає статус водія за наявністю активного рейсу", () => {
    expect(resolveDriverStatus("available", 1)).toBe("in_trip");
    expect(resolveDriverStatus("in_trip", 0)).toBe("available");
    expect(resolveDriverStatus("vacation", 0)).toBe("vacation");
    expect(resolveDriverStatus("vacation", 1)).toBe("in_trip");
  });
});
