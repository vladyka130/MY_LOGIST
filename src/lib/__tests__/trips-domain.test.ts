import { describe, expect, it } from "vitest";
import {
  calculateTripFinance,
  calculateTripTaxAmount,
  calculateWeightDiff,
  computeNextTripNumber,
  type TaxRates,
  type TripFinanceInput,
} from "@/lib/calculations";
import { addDaysToIsoDate } from "@/lib/dates";
import { tripInputSchema, tripListQuerySchema } from "@/lib/validators";
import type { TripInput } from "@/lib/validators";

const TAX_RATES: TaxRates = { F1: 20, F2: 5, F3: 0 };

const AC02_INPUT: TripFinanceInput = {
  freightAmount: 42000,
  exchangeRate: 1,
  paymentForm: "F2",
  taxRates: TAX_RATES,
  tripDays: 3,
  perDiemRateUah: 500,
  driverSalaryScheme: "percent_freight",
  driverSalaryRate: 12,
  totalDistanceKm: 480,
  expenseAmountsUah: [11270],
};

function validTripInput(): TripInput {
  const parsed = tripInputSchema.parse({
    vehicleId: "veh-001",
    driverId: "drv-001",
    counterpartyId: "cnt-001",
    origin: "Вінниця",
    destination: "Дніпро",
    startDate: "2026-11-26",
    endDate: "2026-11-28",
    tripDays: 3,
    distanceLoadedKm: 435,
    distanceEmptyKm: 45,
    cargoDescription: "Зерно пшениці",
    weightLoadedTons: 22.5,
    weightUnloadedTons: 22.5,
    freightAmount: 42000,
    paymentForm: "F2",
    expenses: [
      {
        category: "fuel",
        amountUah: 11270,
        paymentForm: "F1",
        fuelLiters: 200,
        fuelStationName: "WOG",
      },
    ],
  });
  return parsed;
}

describe("T08: Фінанси рейсу — податок Ф1/Ф2/Ф3, витрати, чистий прибуток", () => {
  it("AC02: фрахт 42 000, Ф2 5% -> податок 2 100, витрати 17 810, чистий прибуток 22 090", () => {
    const finance = calculateTripFinance(AC02_INPUT);

    expect(finance.freightAmountUah).toBe(42000);
    expect(finance.taxRatePercent).toBe(5);
    expect(finance.taxAmountUah).toBe(2100);
    expect(finance.roadExpensesUah).toBe(11270);
    expect(finance.driverSalaryUah).toBe(5040);
    expect(finance.perDiemUah).toBe(1500);
    expect(finance.totalExpensesUah).toBe(17810);
    expect(finance.netProfitUah).toBe(22090);
  });

  it("AC02: закладена ставка рейса пріоритетніша за поточні налаштування", () => {
    const kept = calculateTripFinance({
      ...AC02_INPUT,
      taxRates: { F1: 21, F2: 6, F3: 1 },
      lockedTaxRatePercent: 5,
    });

    expect(kept.taxRatePercent).toBe(5);
    expect(kept.netProfitUah).toBe(22090);

    // нульова збережена ставка не «провалюється» на налаштування
    const zeroLocked = calculateTripFinance({
      ...AC02_INPUT,
      paymentForm: "F3",
      taxRates: { F1: 20, F2: 5, F3: 9 },
      lockedTaxRatePercent: 0,
    });
    expect(zeroLocked.taxRatePercent).toBe(0);
    expect(zeroLocked.netProfitUah).toBe(24190);

    const fresh = calculateTripFinance({
      ...AC02_INPUT,
      taxRates: { F1: 20, F2: 6, F3: 0 },
      lockedTaxRatePercent: null,
    });
    expect(fresh.taxRatePercent).toBe(6);
  });

  it("застосовує ставку податку самої форми оплати (Ф1 20%, Ф2 5%, Ф3 0%)", () => {
    const f1 = calculateTripFinance({ ...AC02_INPUT, paymentForm: "F1" });
    const f3 = calculateTripFinance({ ...AC02_INPUT, paymentForm: "F3" });

    expect(f1.taxAmountUah).toBe(8400);
    expect(f1.netProfitUah).toBe(15790);
    expect(f3.taxAmountUah).toBe(0);
    expect(f3.netProfitUah).toBe(24190);
    expect(calculateTripTaxAmount(999.99, 5)).toBe(50);
  });

  it("перераховує фрахт у валюті за курсом і оподатковує суму в гривні", () => {
    const finance = calculateTripFinance({
      ...AC02_INPUT,
      freightAmount: 1000,
      exchangeRate: 41.5,
      paymentForm: "F1",
    });

    expect(finance.freightAmountUah).toBe(41500);
    expect(finance.taxAmountUah).toBe(8300);
    expect(finance.driverSalaryUah).toBe(4980);
    expect(finance.netProfitUah).toBe(15450);
  });

  it("AC15: витрати понад фрахт дають від'ємний чистий прибуток без обрізання до 0", () => {
    const finance = calculateTripFinance({
      ...AC02_INPUT,
      freightAmount: 20000,
      paymentForm: "F3",
      driverSalaryScheme: "fixed_trip",
      driverSalaryRate: 5000,
      tripDays: 5,
      expenseAmountsUah: [14000, 6000],
    });

    expect(finance.totalExpensesUah).toBe(27500);
    expect(finance.netProfitUah).toBe(-7500);
  });

  it("округлює копійки і не накопичує похибку float", () => {
    const finance = calculateTripFinance({
      ...AC02_INPUT,
      freightAmount: 33333.33,
      paymentForm: "F2",
      expenseAmountsUah: [0.1, 0.2],
    });

    expect(finance.taxAmountUah).toBe(1666.67);
    expect(finance.roadExpensesUah).toBe(0.3);
    expect(finance.driverSalaryUah).toBe(4000);
    expect(finance.netProfitUah).toBe(26166.36);
  });

  it("підтримує схеми ЗП за км і фіксовану ставку", () => {
    const perKm = calculateTripFinance({
      ...AC02_INPUT,
      driverSalaryScheme: "per_km",
      driverSalaryRate: 8,
    });
    const fixed = calculateTripFinance({
      ...AC02_INPUT,
      driverSalaryScheme: "fixed_trip",
      driverSalaryRate: 4500,
    });

    expect(perKm.driverSalaryUah).toBe(3840);
    expect(perKm.netProfitUah).toBe(23290);
    expect(fixed.driverSalaryUah).toBe(4500);
    expect(fixed.netProfitUah).toBe(22630);
  });
});

describe("T08: Різниця тоннажу (AC08) і номер рейса", () => {
  it("AC08: 22.5 т -> 21.7 т = нестача 0.8 т (3.56%)", () => {
    const diff = calculateWeightDiff(22.5, 21.7);

    expect(diff.weightDiffTons).toBe(-0.8);
    expect(diff.weightDiffPercent).toBe(-3.56);
  });

  it("без tonnes вивантаження різниця = 0, надлишок — додатний", () => {
    expect(calculateWeightDiff(20, null)).toEqual({
      weightDiffTons: 0,
      weightDiffPercent: 0,
    });
    const surplus = calculateWeightDiff(20, 20.4);
    expect(surplus.weightDiffTons).toBe(0.4);
    expect(surplus.weightDiffPercent).toBe(2);
  });

  it("нумерує рейси як TR-рік-0001 і продовжує найбільший номер року", () => {
    expect(computeNextTripNumber([], 2026)).toBe("TR-2026-0001");
    expect(
      computeNextTripNumber(
        ["TR-2026-0142", "TR-2026-0146", "TR-2025-0200", "TR-2026-0009"],
        2026
      )
    ).toBe("TR-2026-0147");
    expect(computeNextTripNumber(["TR-2026-9999"], 2026)).toBe("TR-2026-10000");
  });

  it("додає дні відстрочки з переходом місяця та року", () => {
    expect(addDaysToIsoDate("2026-11-28", 10)).toBe("2026-12-08");
    expect(addDaysToIsoDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysToIsoDate("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDaysToIsoDate("2026-12-10", 0)).toBe("2026-12-10");
  });
});

describe("T08: Zod-валідатор форми рейса (AC10)", () => {
  it("приймає валідний рейс і підставляє типові значення", () => {
    const parsed = tripInputSchema.safeParse({
      vehicleId: "veh-001",
      driverId: "drv-001",
      counterpartyId: "cnt-001",
      origin: "  Вінниця ",
      destination: "Дніпро",
      startDate: "2026-11-26",
      tripDays: 3,
      distanceLoadedKm: "435",
      cargoDescription: "Зерно",
      weightLoadedTons: "22.5",
      freightAmount: "42000",
      paymentForm: "F2",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.origin).toBe("Вінниця");
      expect(parsed.data.distanceLoadedKm).toBe(435);
      expect(parsed.data.weightLoadedTons).toBe(22.5);
      expect(parsed.data.distanceEmptyKm).toBe(0);
      expect(parsed.data.endDate).toBeNull();
      expect(parsed.data.status).toBe("completed");
      expect(parsed.data.currency).toBe("UAH");
      expect(parsed.data.exchangeRate).toBe(1);
      expect(parsed.data.expenses).toEqual([]);
    }
  });

  it("AC10: відхиляє від'ємний кілометраж і нульовий фрахт зі зрозумілими повідомленнями", () => {
    const km = tripInputSchema.safeParse({
      ...validTripInput(),
      distanceLoadedKm: -540,
    });
    expect(km.success).toBe(false);
    if (!km.success) {
      expect(km.error.issues[0]?.message).toBe(
        "Кілометраж має бути більшим за 0"
      );
    }

    const freight = tripInputSchema.safeParse({
      ...validTripInput(),
      freightAmount: 0,
    });
    expect(freight.success).toBe(false);
    if (!freight.success) {
      expect(freight.error.issues[0]?.message).toBe(
        "Ціна доставки має бути більшою за 0"
      );
    }
  });

  it("AC10: вимагає форму оплати Ф1, Ф2 або Ф3", () => {
    const parsed = tripInputSchema.safeParse({
      ...validTripInput(),
      paymentForm: undefined,
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const formIssue = parsed.error.issues.find(
        (issue) => issue.path[0] === "paymentForm"
      );
      expect(formIssue?.message).toBe("Оберіть форму оплати: Ф1, Ф2 або Ф3");
    }
  });

  it("відхиляє порожні обов'язкові числа та некоректні дати", () => {
    const emptyKm = tripInputSchema.safeParse({
      ...validTripInput(),
      distanceLoadedKm: null,
    });
    expect(emptyKm.success).toBe(false);
    if (!emptyKm.success) {
      expect(emptyKm.error.issues[0]?.message).toBe(
        "Кілометраж має бути більшим за 0"
      );
    }

    const badDates = tripInputSchema.safeParse({
      ...validTripInput(),
      startDate: "2026-11-28",
      endDate: "2026-11-26",
    });
    expect(badDates.success).toBe(false);
    if (!badDates.success) {
      expect(badDates.error.issues[0]?.message).toBe(
        "Дата повернення не може бути раніше за дату виїзду"
      );
    }

    expect(
      tripInputSchema.safeParse({
        ...validTripInput(),
        startDate: "26.11.2026",
      }).success
    ).toBe(false);
    expect(
      tripInputSchema.safeParse({
        ...validTripInput(),
        distanceLoadedKm: 10.5,
      }).success
    ).toBe(false);
  });

  it("валідує кожну витрату окремо і повертає шлях поля", () => {
    const parsed = tripInputSchema.safeParse({
      ...validTripInput(),
      expenses: [
        { category: "fuel", amountUah: 5000, paymentForm: "F1" },
        { category: "parking", amountUah: -100, paymentForm: "F3" },
        { category: "toll", amountUah: 300, paymentForm: "F3", fuelLiters: 20 },
      ],
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const paths = parsed.error.issues.map((issue) => issue.path.join("."));
      expect(paths).toContain("expenses.1.amountUah");
      expect(paths).toContain("expenses.2.category");
    }
  });

  it("валідує фільтри реєстру рейсів", () => {
    expect(
      tripListQuerySchema.safeParse({
        dateFrom: "2026-12-01",
        dateTo: "2026-12-31",
        paymentForm: "F2",
        paymentStatus: "overdue",
        status: "completed",
        search: "Київ",
      }).success
    ).toBe(true);
    expect(
      tripListQuerySchema.safeParse({ paymentForm: "F4" }).success
    ).toBe(false);
    expect(
      tripListQuerySchema.safeParse({ dateFrom: "01.12.2026" }).success
    ).toBe(false);
  });
});
