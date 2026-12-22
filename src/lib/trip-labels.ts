import type { PaymentStatus, TripStatus } from "@/types/models";

export type TripStatusBadgeVariant = "success" | "f1" | "default" | "archived";
export type TripPaymentBadgeVariant = "success" | "danger" | "warning";

export const TRIP_STATUS_LABELS: Record<TripStatus, string> = {
  planned: "Заплановано",
  in_progress: "У дорозі",
  completed: "Завершено",
  cancelled: "Скасовано",
};

export const TRIP_STATUS_BADGE: Record<TripStatus, TripStatusBadgeVariant> = {
  completed: "success",
  in_progress: "f1",
  planned: "default",
  cancelled: "archived",
};

export function resolveTripPaymentBadge(
  paymentStatus: PaymentStatus,
  paymentDueDate: string | null,
  today: string,
): { label: string; variant: TripPaymentBadgeVariant } {
  if (paymentStatus === "paid") {
    return { label: "Оплачено", variant: "success" };
  }
  if (paymentDueDate !== null && paymentDueDate < today) {
    return { label: "Прострочено", variant: "danger" };
  }
  return { label: "Очікує", variant: "warning" };
}
