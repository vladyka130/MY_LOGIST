import { describe, expect, it } from "vitest";
import {
  resolveTripPaymentBadge,
  TRIP_STATUS_BADGE,
  TRIP_STATUS_LABELS,
} from "@/lib/trip-labels";

describe("trip-labels: статуси рейсів і бейдж оплати (#13)", () => {
  it("містить українські підписи та варіанти бейджів для всіх статусів рейсу", () => {
    expect(TRIP_STATUS_LABELS).toEqual({
      planned: "Заплановано",
      in_progress: "У дорозі",
      completed: "Завершено",
      cancelled: "Скасовано",
    });
    expect(TRIP_STATUS_BADGE).toEqual({
      completed: "success",
      in_progress: "f1",
      planned: "default",
      cancelled: "archived",
    });
  });

  it("resolveTripPaymentBadge розрізняє Оплачено, Прострочено та Очікує", () => {
    expect(resolveTripPaymentBadge("paid", "2026-12-01", "2026-12-23")).toEqual(
      { label: "Оплачено", variant: "success" },
    );
    expect(
      resolveTripPaymentBadge("pending", "2026-12-10", "2026-12-23"),
    ).toEqual({ label: "Прострочено", variant: "danger" });
    expect(
      resolveTripPaymentBadge("pending", "2026-12-23", "2026-12-23"),
    ).toEqual({ label: "Очікує", variant: "warning" });
    expect(resolveTripPaymentBadge("pending", null, "2026-12-23")).toEqual({
      label: "Очікує",
      variant: "warning",
    });
  });
});
