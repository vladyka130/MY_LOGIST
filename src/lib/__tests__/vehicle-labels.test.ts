import { describe, expect, it } from "vitest";
import {
  vehicleStatusLabel,
  vehicleStatusVariant,
} from "@/lib/vehicle-labels";

describe("vehicle-labels: українські статуси ТЗ та варіанти бейджів (#10)", () => {
  it("повертає коректні українські підписи для всіх статусів ТЗ", () => {
    expect(vehicleStatusLabel("active")).toBe("Готовий до рейсу");
    expect(vehicleStatusLabel("in_trip")).toBe("У рейсі");
    expect(vehicleStatusLabel("maintenance")).toBe("На ТО / ремонті");
  });

  it("повертає коректні варіанти бейджів для всіх статусів ТЗ", () => {
    expect(vehicleStatusVariant("active")).toBe("success");
    expect(vehicleStatusVariant("in_trip")).toBe("f1");
    expect(vehicleStatusVariant("maintenance")).toBe("warning");
  });
});
