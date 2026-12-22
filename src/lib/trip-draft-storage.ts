import { emptyTripForm, type TripFormState } from "@/lib/trip-form-model";

const TRIP_DRAFT_KEY = "my-logist:trip-draft";

export const CONNECTION_ERROR_MESSAGE =
  "Немає зв'язку з базою даних. Дані збережено в чернетці";

export interface TripDraft {
  clientRequestId: string;
  form: TripFormState;
  failed: boolean;
}

export function generateClientRequestId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function loadTripDraft(): TripDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(TRIP_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<TripDraft> | null;
    if (!parsed || typeof parsed !== "object") return null;
    if (typeof parsed.form !== "object" || parsed.form === null) return null;
    if (
      typeof parsed.clientRequestId !== "string" ||
      parsed.clientRequestId.length === 0
    ) {
      return null;
    }
    return {
      clientRequestId: parsed.clientRequestId,
      form: { ...emptyTripForm(), ...parsed.form } as TripFormState,
      failed: parsed.failed === true,
    };
  } catch {
    return null;
  }
}

export function persistTripDraft(
  form: TripFormState,
  clientRequestId: string,
  failed: boolean,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      TRIP_DRAFT_KEY,
      JSON.stringify({ clientRequestId, form, failed } satisfies TripDraft),
    );
  } catch {
    // localStorage може бути недоступним (приватний режим) — чернетка не критична
  }
}

export function clearTripDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(TRIP_DRAFT_KEY);
  } catch {
    // ігноруємо — чернетка просто залишиться невидаленою
  }
}
