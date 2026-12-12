import { describe, expect, it } from "vitest";
import {
  paymentFormDescription,
  paymentFormOptions,
  paymentFormTitle,
} from "@/lib/finance-labels";

const rates = { F1: 20, F2: 5, F3: 0 };

describe("T13: підписи форм оплати будуються зі ставок із «Налаштувань»", () => {
  it("одиниці цілих ставок показуються без зайвих знаків", () => {
    expect(paymentFormTitle("F1", rates)).toBe("Ф1 — з ПДВ (20%)");
    expect(paymentFormTitle("F2", rates)).toBe("Ф2 — без ПДВ (5%)");
    expect(paymentFormTitle("F3", rates)).toBe("Ф3 — готівка (0%)");
  });

  it("нестандартні ставки з дробовим значенням форматуються комою", () => {
    const custom = { F1: 7, F2: 4.5, F3: 0 };
    expect(paymentFormTitle("F1", custom)).toBe("Ф1 — з ПДВ (7%)");
    expect(paymentFormTitle("F2", custom)).toBe("Ф2 — без ПДВ (4,5%)");
    expect(paymentFormDescription("F2", custom)).toBe(
      "Ф2 — ФОП єдиний податок (4,5%)"
    );
  });

  it("список вибору містить три форми в порядку Ф1 → Ф3", () => {
    expect(paymentFormOptions({ F1: 9, F2: 3, F3: 1 })).toEqual([
      { value: "F1", label: "Ф1 — з ПДВ (9%)" },
      { value: "F2", label: "Ф2 — без ПДВ (3%)" },
      { value: "F3", label: "Ф3 — готівка (1%)" },
    ]);
  });
});
