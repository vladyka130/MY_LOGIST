import { describe, expect, it } from "vitest";
import {
  maintenanceCreateSchema,
  vehicleCreateSchema,
} from "@/lib/validators";

describe("T05: Zod-валідатори для ТЗ (AC11) та ремонтів (AC03)", () => {
  it("приймає валідний транспортний засіб і нормалізує регістр", () => {
    const parsed = vehicleCreateSchema.safeParse({
      plateNumber: "aa 1234 bb",
      brand: "DAF",
      model: "XF 105",
      year: 2019,
      vin: "xlrte47ms0e948219",
      currentOdometerKm: 150000,
      fuelNormPer100Km: 32.5,
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.plateNumber).toBe("AA 1234 BB");
      expect(parsed.data.vin).toBe("XLRTE47MS0E948219");
    }
  });

  it("відхиляє VIN довжиною не 17 символів (AC11)", () => {
    const parsed = vehicleCreateSchema.safeParse({
      plateNumber: "AA 1234 BB",
      brand: "DAF",
      model: "XF 105",
      year: 2019,
      vin: "SHORTVIN1234",
      currentOdometerKm: 150000,
      fuelNormPer100Km: 32.5,
    });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues[0]?.message).toBe(
        "VIN-код має складатися рівно з 17 символів"
      );
    }
  });

  it("валідує запис ремонту/ТО та суми (AC03)", () => {
    const ok = maintenanceCreateSchema.safeParse({
      date: "2026-12-09",
      serviceType: "planned_to",
      description: "Заміна мастила і фільтрів",
      odometerKm: 685000,
      partsCostUah: 8400,
      laborCostUah: 2600,
      paymentForm: "F3",
    });
    expect(ok.success).toBe(true);

    const bad = maintenanceCreateSchema.safeParse({
      date: "2026-12-09",
      serviceType: "planned_to",
      description: "ТО",
      odometerKm: -10,
      partsCostUah: -100,
      laborCostUah: 0,
      paymentForm: "F3",
    });
    expect(bad.success).toBe(false);
  });
});
