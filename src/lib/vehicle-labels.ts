import type { VehicleStatus } from "@/types/models";

export type VehicleStatusBadgeVariant = "success" | "f1" | "warning";

export function vehicleStatusLabel(status: VehicleStatus): string {
  if (status === "in_trip") return "У рейсі";
  if (status === "maintenance") return "На ТО / ремонті";
  return "Готовий до рейсу";
}

export function vehicleStatusVariant(
  status: VehicleStatus,
): VehicleStatusBadgeVariant {
  if (status === "in_trip") return "f1";
  if (status === "maintenance") return "warning";
  return "success";
}
