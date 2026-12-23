import { describe, expect, it } from "vitest";
import {
  buildCounterpartySelectOptions,
  buildTripPayload,
  buildVehicleSelectOptions,
  computeTripFormPreview,
  emptyTripForm,
  fieldElementId,
  formatDriverSchemeLabel,
  newExpenseLine,
  QUICK_CREATE_COUNTERPARTY_VALUE,
} from "@/lib/trip-form-model";
import type {
  TripSelectCounterparty,
  TripSelectDriver,
  TripSelectVehicle,
} from "@/types/trips";

const TAX_RATES = { F1: 20, F2: 5, F3: 0 };

const DRIVER: TripSelectDriver = {
  id: "drv-1",
  fullName: "Іван Петренко",
  salaryScheme: "percent_freight",
  salaryRate: 10,
  perDiemRateUah: 500,
  isArchived: false,
};

const VEHICLE: TripSelectVehicle = {
  id: "veh-1",
  plateNumber: "AA 1111 AA",
  brand: "Volvo",
  model: "FH",
  currentOdometerKm: 100000,
  isArchived: false,
};

describe("trip-form-model: чиста модель форми рейсу (MVC)", () => {
  it("buildTripPayload перетворює числа, очищує пробіли та скидає поля ПММ для непаливних витрат", () => {
    const fuelLine = {
      ...newExpenseLine("fuel"),
      amountUah: "6000",
      fuelLiters: "150",
      fuelStationName: "  WOG  ",
    };
    const tollLine = {
      ...newExpenseLine("toll"),
      amountUah: "450",
      fuelLiters: "99",
      fuelStationName: "OKKO",
    };
    const form = {
      ...emptyTripForm(),
      vehicleId: "veh-1",
      driverId: "drv-1",
      counterpartyId: "cnt-1",
      origin: "Київ",
      destination: "Львів",
      startDate: "2026-12-10",
      endDate: "   ",
      tripDays: "2",
      distanceLoadedKm: "400",
      distanceEmptyKm: "",
      freightAmount: "50000",
      currency: "UAH" as const,
      exchangeRate: "42",
      paymentForm: "F1" as const,
      expenses: [fuelLine, tollLine],
    };

    const payload = buildTripPayload(form);
    expect(payload.endDate).toBeNull();
    expect(payload.distanceLoadedKm).toBe(400);
    expect(payload.distanceEmptyKm).toBe(0);
    expect(payload.exchangeRate).toBe(1);
    expect(payload.expenses).toEqual([
      expect.objectContaining({
        category: "fuel",
        amountUah: 6000,
        fuelLiters: 150,
        fuelStationName: "WOG",
      }),
      expect.objectContaining({
        category: "toll",
        amountUah: 450,
        fuelLiters: null,
        fuelStationName: null,
      }),
    ]);
  });

  it("computeTripFormPreview рахує валютний фрахт, прибуток, л/100 км і прогноз одометра", () => {
    const form = {
      ...emptyTripForm(),
      tripDays: "2",
      distanceLoadedKm: "400",
      distanceEmptyKm: "100",
      weightLoadedTons: "20",
      weightUnloadedTons: "19.5",
      freightAmount: "1000",
      currency: "EUR" as const,
      exchangeRate: "45",
      paymentForm: "F2" as const,
      status: "completed" as const,
      expenses: [
        {
          ...newExpenseLine("fuel"),
          amountUah: "5000",
          fuelLiters: "160",
        },
      ],
    };

    const preview = computeTripFormPreview({
      form,
      taxRates: TAX_RATES,
      selectedDriver: DRIVER,
      selectedVehicle: VEHICLE,
      editing: null,
    });

    expect(preview.totalKm).toBe(500);
    expect(preview.freightUah).toBe(45000);
    expect(preview.fuelConsumptionPer100Km).toBeCloseTo(32, 5);
    expect(preview.projectedOdometerKm).toBe(100500);
    expect(preview.weight.weightDiffTons).toBe(-0.5);
    // 45000 - податок 5% (2250) - витрати (5000) - ЗП 10% (4500) - добові 2*500 (1000) = 32250
    expect(preview.finance?.netProfitUah).toBe(32250);
  });

  it("computeTripFormPreview зберігає від'ємний чистий прибуток для збиткового рейсу (AC15)", () => {
    const form = {
      ...emptyTripForm(),
      tripDays: "1",
      distanceLoadedKm: "100",
      freightAmount: "5000",
      paymentForm: "F3" as const,
      expenses: [{ ...newExpenseLine("fuel"), amountUah: "8000" }],
    };

    const preview = computeTripFormPreview({
      form,
      taxRates: TAX_RATES,
      selectedDriver: DRIVER,
      selectedVehicle: VEHICLE,
      editing: null,
    });

    // 5000 - 0 (Ф3) - 8000 - 500 (ЗП) - 500 (добові) = -4000
    expect(preview.finance?.netProfitUah).toBe(-4000);
  });

  it("buildVehicleSelectOptions та buildCounterpartySelectOptions фільтрують архів, але лишають поточний при редагуванні", () => {
    const archivedVehicle: TripSelectVehicle = {
      ...VEHICLE,
      id: "veh-arch",
      plateNumber: "AA 9999 AA",
      isArchived: true,
    };
    expect(
      buildVehicleSelectOptions([VEHICLE, archivedVehicle]).map((o) => o.value),
    ).toEqual(["veh-1"]);
    expect(
      buildVehicleSelectOptions([VEHICLE, archivedVehicle], "veh-arch").map(
        (o) => o.value,
      ),
    ).toEqual(["veh-1", "veh-arch"]);

    const counterparties: TripSelectCounterparty[] = [
      {
        id: "cnt-1",
        name: "ТОВ Активний",
        defaultPaymentForm: "F1",
        paymentTermsDays: 10,
        isArchived: false,
      },
      {
        id: "cnt-arch",
        name: "ТОВ Архівний",
        defaultPaymentForm: "F2",
        paymentTermsDays: 5,
        isArchived: true,
      },
    ];
    expect(
      buildCounterpartySelectOptions(counterparties).map((o) => o.value),
    ).toEqual([QUICK_CREATE_COUNTERPARTY_VALUE, "cnt-1"]);
  });

  it("fieldElementId та formatDriverSchemeLabel формують коректні ідентифікатори й підписи", () => {
    expect(fieldElementId("origin")).toBe("trip-origin");
    expect(fieldElementId("expenses.2.amountUah")).toBe(
      "trip-expense-2-amountUah",
    );
    expect(formatDriverSchemeLabel("percent_freight", 12.5)).toBe(
      "12,5% від фрахту",
    );
    expect(formatDriverSchemeLabel("per_km", 8)).toBe("8 грн/км");
    expect(formatDriverSchemeLabel("fixed_trip", 3500)).toBe("3 500 ₴/рейс");
  });
});
