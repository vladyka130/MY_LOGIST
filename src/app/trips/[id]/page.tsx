"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, notFound } from "next/navigation";
import {
  ArrowLeft,
  BadgeCheck,
  Edit3,
  Plus,
  TriangleAlert,
  Trash2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { TripExpenseModal } from "@/components/trips/TripExpenseModal";
import { TripFormModal } from "@/components/trips/TripFormModal";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Modal,
  TableRowsSkeleton,
  useToast,
} from "@/components/ui";
import {
  formatNumberSpaces,
  formatPlainUah,
  formatSignedUah,
  isoToUaDate,
  paymentFormLabel,
} from "@/lib/formatters";
import type { PaymentForm, TripStatus } from "@/types/models";
import type {
  TripDetail,
  TripDetailExpenseCategory,
  TripDetailResponse,
  TripListItem,
  TripOptions,
} from "@/types/trips";

const TRIP_STATUS_LABELS: Record<TripStatus, string> = {
  planned: "Заплановано",
  in_progress: "У дорозі",
  completed: "Завершено",
  cancelled: "Скасовано",
};

const TRIP_STATUS_BADGE: Record<
  TripStatus,
  "success" | "f1" | "default" | "archived"
> = {
  completed: "success",
  in_progress: "f1",
  planned: "default",
  cancelled: "archived",
};

const EXPENSE_LABELS: Record<TripDetailExpenseCategory, string> = {
  fuel: "Пальне",
  parking: "Стоянка",
  toll: "Плата за проїзд",
  other: "Інша витрата",
  repair: "Ремонт у дорозі",
};

const MANAGED_CATEGORIES: ReadonlyArray<TripDetailExpenseCategory> = [
  "fuel",
  "parking",
  "toll",
  "other",
];

function toListItem(trip: TripDetail): TripListItem {
  return {
    ...trip,
    vehicle: trip.vehicle
      ? { id: trip.vehicle.id, plateNumber: trip.vehicle.plateNumber }
      : null,
    driver: trip.driver
      ? { id: trip.driver.id, fullName: trip.driver.fullName }
      : null,
    counterparty: trip.counterparty
      ? { id: trip.counterparty.id, name: trip.counterparty.name }
      : null,
    expenses: trip.expenses
      .filter(
        (e) =>
          MANAGED_CATEGORIES.includes(e.category) &&
          e.maintenanceRecordId === null
      )
      .map((e) => ({
        id: e.id,
        category: e.category as TripListItem["expenses"][number]["category"],
        date: e.date,
        amountUah: e.amountUah,
        paymentForm: e.paymentForm,
        fuelLiters: e.fuelLiters,
        fuelStationName: e.fuelStationName,
      })),
    salaryPaid: trip.salaryPaid,
    perDiemPaid: trip.perDiemPaid,
  };
}

function paymentFormBadge(form: PaymentForm) {
  return (
    <Badge variant={form.toLowerCase() as "f1" | "f2" | "f3"}>
      {paymentFormLabel(form)}
    </Badge>
  );
}

function stripTripSuffix(description: string, tripNumber: string): string {
  const suffix = `, рейс ${tripNumber}`;
  return description.endsWith(suffix)
    ? description.slice(0, -suffix.length)
    : description;
}

export default function TripDetailPage() {
  const params = useParams<{ id: string }>();
  const tripId = params.id;
  const router = useRouter();
  const { showToast } = useToast();

  const [detail, setDetail] = useState<TripDetailResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isMissing, setIsMissing] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [paidAt, setPaidAt] = useState("");
  const [paidAtError, setPaidAtError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const fetchDetail = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    let res: Response;
    try {
      res = await fetch(`/api/trips/${tripId}`);
    } catch {
      setLoadError("Немає зв'язку з базою даних. Спробуйте ще раз.");
      setIsLoading(false);
      return;
    }
    if (res.status === 404) {
      setIsLoading(false);
      setIsMissing(true);
      return;
    }
    if (!res.ok) {
      setLoadError("Не вдалося завантажити картку рейса. Спробуйте ще раз.");
      setIsLoading(false);
      return;
    }
    const data = (await res.json()) as TripDetailResponse;
    setDetail(data);
    setIsLoading(false);
  }, [tripId]);

  useEffect(() => {
    void fetchDetail();
  }, [fetchDetail]);

  const trip = detail?.trip ?? null;
  const options: TripOptions | null = detail?.options ?? null;

  async function handleMarkPaid(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setPaidAtError("");
    try {
      const res = await fetch(`/api/trips/${tripId}/mark-paid`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paidAt }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        fieldErrors?: Record<string, string>;
      };
      if (!res.ok) {
        setPaidAtError(
          data.fieldErrors?.paidAt ?? data.error ?? "Не вдалося підтвердити оплату"
        );
        return;
      }
      setPayOpen(false);
      showToast(`Оплату рейсу ${trip?.tripNumber ?? ""} підтверджено`, "success");
      await fetchDetail();
    } catch {
      setPaidAtError("Немає зв'язку з базою даних. Спробуйте ще раз.");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleDelete() {
    setIsSaving(true);
    try {
      const res = await fetch(`/api/trips/${tripId}`, { method: "DELETE" });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        showToast(
          data.error ?? "Не вдалося видалити рейс. Спробуйте ще раз.",
          "error"
        );
        return;
      }
      setDeleteOpen(false);
      showToast(`Рейс ${trip?.tripNumber ?? ""} видалено`, "success");
      router.push("/trips");
    } catch {
      showToast("Немає зв'язку з базою даних. Спробуйте ще раз.", "error");
    } finally {
      setIsSaving(false);
    }
  }

  function paymentBadge() {
    if (!trip) return null;
    if (trip.paymentStatus === "paid") {
      return <Badge variant="success">Оплачено</Badge>;
    }
    if (trip.paymentDueDate !== null && trip.paymentDueDate < (detail?.today ?? "")) {
      return <Badge variant="danger">Прострочено</Badge>;
    }
    return <Badge variant="warning">Очікує</Badge>;
  }

  const finance = trip?.finance;

  // notFound() має викликатися під час рендеру, а не в async-функції:
  // інакше помилка стає unhandled rejection і 404-сторінка не показується.
  if (isMissing) {
    notFound();
  }

  return (
    <AppShell
      title={trip ? `Рейс ${trip.tripNumber}` : "Картка рейса"}
      subtitle={
        trip
          ? `${trip.origin} → ${trip.destination} · детальний аудит витрат і оплати`
          : "Детальний аудит рейса"
      }
      headerActions={
        <>
          <Link href="/trips">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ArrowLeft className="w-4 h-4" />}
            >
              До реєстру
            </Button>
          </Link>
          {trip ? (
            <>
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Edit3 className="w-4 h-4" />}
                onClick={() => setEditOpen(true)}
              >
                Редагувати рейс
              </Button>
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Plus className="w-4 h-4" />}
                onClick={() => setExpenseOpen(true)}
              >
                Додати витрату
              </Button>
              {trip.paymentStatus !== "paid" ? (
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<BadgeCheck className="w-4 h-4" />}
                  onClick={() => {
                    setPaidAt(detail?.today ?? "");
                    setPayOpen(true);
                  }}
                >
                  Позначити як оплачений
                </Button>
              ) : null}
              {trip.paymentStatus !== "paid" ? (
                <Button
                  variant="danger"
                  size="sm"
                  leftIcon={<Trash2 className="w-4 h-4" />}
                  onClick={() => setDeleteOpen(true)}
                >
                  Видалити рейс
                </Button>
              ) : null}
            </>
          ) : null}
        </>
      }
    >
      {isLoading ? (
        <section className="elev-raised rounded-2xl p-5 space-y-4">
          <TableRowsSkeleton rows={5} />
        </section>
      ) : loadError || !trip || !finance ? (
        <section className="elev-raised rounded-2xl">
          <EmptyState
            compact
            title="Картку рейса не знайдено"
            description={loadError ?? "Перевірте посилання або поверніться до реєстру."}
            actionLabel="Повернутися до реєстру рейсів"
            onAction={() => router.push("/trips")}
            secondaryActionLabel="Оновити сторінку"
            onSecondaryAction={() => void fetchDetail()}
          />
        </section>
      ) : (
        <>
          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <div className="elev-raised rounded-2xl p-4 md:col-span-2 xl:col-span-1">
              <div className="text-xs font-medium text-[#5C5850]">Маршрут</div>
              <div className="mt-1 text-lg font-bold tracking-tight text-[#262522]">
                {trip.origin} → {trip.destination}
              </div>
              <div className="mt-2 space-y-1 text-sm text-[#262522]">
                <div className="flex justify-between gap-3">
                  <span className="text-[#7A7469]">Виїзд / повернення</span>
                  <span className="tabular-nums">
                    {isoToUaDate(trip.startDate)}
                    {trip.endDate ? ` — ${isoToUaDate(trip.endDate)}` : ""}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#7A7469]">Кілометраж</span>
                  <span className="tabular-nums">
                    {formatNumberSpaces(
                      trip.distanceLoadedKm + trip.distanceEmptyKm
                    )}{" "}
                    км · {trip.tripDays} дн.
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#7A7469]">Вантаж</span>
                  <span className="text-right">{trip.cargoDescription}</span>
                </div>
              </div>
              <div className="mt-3 pt-3 border-t border-[#DFD8CC] space-y-1.5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#7A7469]">Тягач</span>
                  {trip.vehicle ? (
                    <Link
                      href={`/fleet/${trip.vehicle.id}`}
                      className="font-medium text-[#262522] underline-offset-2 hover:underline"
                    >
                      {trip.vehicle.plateNumber}
                    </Link>
                  ) : (
                    <span>—</span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#7A7469]">Водій</span>
                  {trip.driver ? (
                    <Link
                      href={`/drivers/${trip.driver.id}`}
                      className="font-medium text-[#262522] underline-offset-2 hover:underline"
                    >
                      {trip.driver.fullName}
                    </Link>
                  ) : (
                    <span>—</span>
                  )}
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#7A7469]">Замовник</span>
                  <span className="text-right">
                    {trip.counterparty?.name ?? "—"}
                  </span>
                </div>
              </div>
            </div>

            <div className="elev-raised rounded-2xl p-4">
              <div className="text-xs font-medium text-[#5C5850]">
                Тоннаж вантажу
              </div>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <div>
                  <div className="text-xs text-[#7A7469]">Завантажено</div>
                  <div className="text-lg font-bold tabular-nums text-[#262522]">
                    {String(trip.weightLoadedTons).replace(".", ",")} т
                  </div>
                </div>
                <div>
                  <div className="text-xs text-[#7A7469]">Вивантажено</div>
                  <div className="text-lg font-bold tabular-nums text-[#262522]">
                    {trip.weightUnloadedTons !== null
                      ? `${String(trip.weightUnloadedTons).replace(".", ",")} т`
                      : "—"}
                  </div>
                </div>
              </div>
              {trip.weightDiffTons < 0 ? (
                <div
                  data-testid="trip-weight-diff-badge"
                  className="mt-3 rounded-xl border border-[#D9B44A]/60 bg-[#F4E3B2] px-3 py-2.5"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#8A6D1F]">
                    <TriangleAlert className="w-4 h-4 shrink-0" />
                    <span>
                      Нестача{" "}
                      <span className="tabular-nums">
                        {String(trip.weightDiffTons).replace(".", ",")} т
                      </span>{" "}
                      (
                      <span className="tabular-nums">
                        {String(finance.weightDiffPercent).replace(".", ",")}%
                      </span>
                      )
                    </span>
                  </div>
                  {trip.shortageNote ? (
                    <p className="mt-1 text-xs text-[#8A6D1F]">
                      {trip.shortageNote}
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="mt-3 text-xs text-[#7A7469]">
                  Різниця тоннажу в межах норми
                </p>
              )}
            </div>

            <div className="elev-raised rounded-2xl p-4">
              <div className="text-xs font-medium text-[#5C5850]">
                Оплата фрахту
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                {paymentFormBadge(trip.paymentForm)}
                <span className="text-xs text-[#7A7469] tabular-nums">
                  податок {String(trip.taxRatePercent).replace(".", ",")}%
                </span>
              </div>
              <div className="mt-3 space-y-1 text-sm">
                <div className="flex justify-between gap-3">
                  <span className="text-[#7A7469]">Фрахт</span>
                  <span className="font-semibold tabular-nums text-[#262522]">
                    {formatPlainUah(trip.freightAmount)}{" "}
                    {trip.currency !== "UAH" ? (
                      <span className="font-normal text-[#7A7469]">
                        ({formatPlainUah(finance.freightAmountUah)})
                      </span>
                    ) : null}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-[#7A7469]">Статус рейсу</span>
                  <Badge variant={TRIP_STATUS_BADGE[trip.status]} dot>
                    {TRIP_STATUS_LABELS[trip.status]}
                  </Badge>
                </div>
                <div
                  className="flex justify-between gap-3"
                  data-testid="trip-payment-status"
                >
                  <span className="text-[#7A7469]">Оплата</span>
                  {paymentBadge()}
                </div>
                {trip.paymentStatus === "paid" && trip.paidAt ? (
                  <div className="flex justify-between gap-3">
                    <span className="text-[#7A7469]">Дата оплати</span>
                    <span className="tabular-nums">{isoToUaDate(trip.paidAt)}</span>
                  </div>
                ) : trip.paymentDueDate ? (
                  <div className="flex justify-between gap-3">
                    <span className="text-[#7A7469]">Оплатити до</span>
                    <span className="tabular-nums">
                      {isoToUaDate(trip.paymentDueDate)}
                    </span>
                  </div>
                ) : null}
              </div>
            </div>
          </section>

          <section className="elev-raised rounded-2xl p-4 sm:p-5">
            <h2 className="text-base font-bold text-[#262522]">
              Розшифровка чистого прибутку
            </h2>
            <p className="text-xs text-[#5C5850]">
              Покроковий розрахунок маржі рейса за фактичними витратами
            </p>
            <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5">
              <div className="flex justify-between gap-3 text-sm">
                <dt className="text-[#5C5850]">Фрахт (у грн)</dt>
                <dd className="font-semibold tabular-nums text-[#262522]">
                  {formatPlainUah(finance.freightAmountUah)}
                </dd>
              </div>
              <div className="flex justify-between gap-3 text-sm">
                <dt className="text-[#5C5850]">
                  Податок ({paymentFormLabel(trip.paymentForm)}{" "}
                  {String(trip.taxRatePercent).replace(".", ",")}%)
                </dt>
                <dd
                  data-testid="trip-tax-amount"
                  className="font-semibold tabular-nums text-[#8A4233]"
                >
                  −{formatPlainUah(finance.taxAmountUah)}
                </dd>
              </div>
              <div className="flex justify-between gap-3 text-sm">
                <dt className="text-[#5C5850]">Витрати в дорозі</dt>
                <dd className="font-semibold tabular-nums text-[#8A4233]">
                  −{formatPlainUah(finance.roadExpensesUah)}
                </dd>
              </div>
              <div className="flex justify-between gap-3 text-sm">
                <dt className="text-[#5C5850]">ЗП водія</dt>
                <dd className="font-semibold tabular-nums text-[#8A4233]">
                  −{formatPlainUah(finance.driverSalaryUah)}
                </dd>
              </div>
              <div className="flex justify-between gap-3 text-sm">
                <dt className="text-[#5C5850]">Добові</dt>
                <dd className="font-semibold tabular-nums text-[#8A4233]">
                  −{formatPlainUah(finance.perDiemUah)}
                </dd>
              </div>
              <div className="flex justify-between gap-3 text-sm">
                <dt className="text-[#5C5850]">Разом витрат</dt>
                <dd className="font-semibold tabular-nums text-[#262522]">
                  {formatPlainUah(finance.totalExpensesUah)}
                </dd>
              </div>
              <div className="sm:col-span-2 flex items-center justify-between gap-3 border-t border-[#DFD8CC] pt-2.5">
                <dt className="text-sm font-semibold text-[#262522]">
                  Чистий прибуток
                </dt>
                <dd
                  data-testid="trip-net-profit"
                  className={[
                    "text-lg font-bold tabular-nums",
                    finance.netProfitUah < 0
                      ? "text-[#8A4233]"
                      : "text-[#355C56]",
                  ].join(" ")}
                >
                  {finance.netProfitUah < 0
                    ? formatSignedUah(finance.netProfitUah)
                    : formatPlainUah(finance.netProfitUah)}
                </dd>
              </div>
            </dl>
          </section>

          <section className="elev-raised rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#DFD8CC] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#262522]">
                  Витрати рейсу ({trip.expenses.length})
                </h2>
                <p className="text-xs text-[#5C5850]">
                  ПММ, стоянки, проїзд та ремонти в дорозі
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                leftIcon={<Plus className="w-4 h-4" />}
                onClick={() => setExpenseOpen(true)}
              >
                Додати витрату
              </Button>
            </div>
            {trip.expenses.length === 0 ? (
              <EmptyState
                compact
                title="Витрат по рейсу ще немає"
                description="Додайте пальне, стоянку або ремонт у дорозі — маржа перерахується автоматично."
                actionLabel="+ Додати витрату"
                onAction={() => setExpenseOpen(true)}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[720px]">
                  <thead>
                    <tr className="bg-[#E8E2D7]/75 border-b border-[#DFD8CC] text-xs font-semibold text-[#5C5850]">
                      <th className="py-3 px-4">Дата / Категорія</th>
                      <th className="py-3 px-4">Деталі</th>
                      <th className="py-3 px-4">Форма</th>
                      <th className="py-3 px-4 text-right">Сума</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DBD0] text-xs sm:text-sm">
                    {trip.expenses.map((e) => {
                      const maintenance = e.maintenanceRecordId
                        ? (trip.maintenanceRecords.find(
                            (m) => m.id === e.maintenanceRecordId
                          ) ?? null)
                        : null;
                      return (
                        <tr key={e.id} className="hover:bg-[#FAF7F2]/45">
                          <td className="py-3 px-4 align-top">
                            <div className="font-semibold text-[#262522] tabular-nums">
                              {isoToUaDate(e.date)}
                            </div>
                            <div className="mt-0.5">
                              <Badge
                                variant={
                                  e.category === "repair" ? "warning" : "default"
                                }
                              >
                                {EXPENSE_LABELS[e.category]}
                              </Badge>
                            </div>
                          </td>
                          <td className="py-3 px-4 align-top">
                            <div className="font-medium text-[#262522]">
                              {maintenance
                                ? maintenance.description
                                : stripTripSuffix(e.description, trip.tripNumber)}
                            </div>
                            {maintenance ? (
                              <div className="text-xs text-[#7A7469] tabular-nums">
                                Запчастини: {formatPlainUah(maintenance.partsCostUah)} · Роботи:{" "}
                                {formatPlainUah(maintenance.laborCostUah)}
                                {maintenance.serviceStationName
                                  ? ` · ${maintenance.serviceStationName}`
                                  : ""}
                              </div>
                            ) : null}
                            {e.fuelLiters !== null ? (
                              <div className="text-xs text-[#7A7469] tabular-nums">
                                {String(e.fuelLiters).replace(".", ",")} л
                                {e.fuelPricePerLiter !== null
                                  ? ` · ${String(e.fuelPricePerLiter).replace(".", ",")} ₴/л`
                                  : ""}
                              </div>
                            ) : null}
                          </td>
                          <td className="py-3 px-4 align-top">
                            {paymentFormBadge(e.paymentForm)}
                          </td>
                          <td className="py-3 px-4 align-top text-right font-semibold tabular-nums text-[#8A4233]">
                            −{formatPlainUah(e.amountUah)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="elev-raised rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#DFD8CC]">
              <h2 className="text-base font-bold text-[#262522]">
                Нарахування водію ({trip.payouts.length})
              </h2>
              <p className="text-xs text-[#5C5850]">
                Зарплата та добові за рейс
              </p>
            </div>
            {trip.payouts.length === 0 ? (
              <EmptyState
                compact
                title="Нарахувань за рейс немає"
                description="Нарахування з'являться після збереження рейса з водієм."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[560px]">
                  <thead>
                    <tr className="bg-[#E8E2D7]/75 border-b border-[#DFD8CC] text-xs font-semibold text-[#5C5850]">
                      <th className="py-3 px-4">Тип</th>
                      <th className="py-3 px-4">Коментар</th>
                      <th className="py-3 px-4 text-right">Сума</th>
                      <th className="py-3 px-4">Виплата</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DBD0] text-xs sm:text-sm">
                    {trip.payouts.map((p) => (
                      <tr key={p.id} className="hover:bg-[#FAF7F2]/45">
                        <td className="py-3 px-4 align-top">
                          <div className="font-semibold text-[#262522]">
                            {p.payoutType === "salary" ? "Зарплата" : "Добові"}
                          </div>
                          <div className="text-xs text-[#7A7469] tabular-nums">
                            {isoToUaDate(p.date)}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top text-[#5C5850]">
                          {p.comment ?? "—"}
                        </td>
                        <td className="py-3 px-4 align-top text-right font-semibold tabular-nums text-[#262522]">
                          {formatPlainUah(p.amountUah)}
                        </td>
                        <td className="py-3 px-4 align-top">
                          {p.isPaid ? (
                            <Badge variant="success">Виплачено</Badge>
                          ) : (
                            <Badge variant="warning">Очікує</Badge>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {editOpen && options ? (
        <TripFormModal
          onClose={() => setEditOpen(false)}
          options={options}
          editing={toListItem(trip as TripDetail)}
          onSaved={(message) => {
            setEditOpen(false);
            showToast(message, "success");
            void fetchDetail();
          }}
        />
      ) : null}

      {expenseOpen && trip ? (
        <TripExpenseModal
          tripId={trip.id}
          tripNumber={trip.tripNumber}
          vehicleOdometerKm={
            options?.vehicles.find((v) => v.id === trip.vehicleId)
              ?.currentOdometerKm ?? 0
          }
          defaultDate={detail?.today ?? ""}
          onClose={() => setExpenseOpen(false)}
          onSaved={(message) => {
            setExpenseOpen(false);
            showToast(message, "success");
            void fetchDetail();
          }}
        />
      ) : null}

      <Modal
        isOpen={payOpen}
        onClose={() => setPayOpen(false)}
        title="Позначити рейс як оплачений"
        subtitle={`Фрахт ${formatPlainUah(finance?.freightAmountUah ?? 0)} за рейсом ${trip?.tripNumber ?? ""} буде зафіксовано як фактичне надходження`}
      >
        <form onSubmit={handleMarkPaid} className="space-y-4">
          <Input
            label="Дата оплати"
            type="date"
            required
            tabular
            value={paidAt}
            onChange={(e) => setPaidAt(e.target.value)}
            error={paidAtError}
          />
          <div className="flex items-center justify-end gap-3 pt-2">
            <Button variant="ghost" onClick={() => setPayOpen(false)}>
              Скасувати
            </Button>
            <Button
              type="submit"
              variant="primary"
              isLoading={isSaving}
              loadingText="Підтвердження..."
            >
              Підтвердити оплату
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Видалити рейс"
        subtitle={`Рейс ${trip?.tripNumber ?? ""} та пов'язані витрати форми буде видалено без можливості відновлення`}
      >
        <p className="text-sm text-[#5C5850]">
          Транзакція фрахту, витрати форми й невиплачені нарахування будуть
          видалені, пробіг ТЗ — відкочено. Ремонти в дорозі та виплачені
          нарахування збережуться у відповідних картках.
        </p>
        <div className="flex items-center justify-end gap-3 pt-5">
          <Button variant="ghost" onClick={() => setDeleteOpen(false)}>
            Скасувати
          </Button>
          <Button
            variant="danger"
            isLoading={isSaving}
            loadingText="Видалення..."
            onClick={() => void handleDelete()}
          >
            Видалити рейс
          </Button>
        </div>
      </Modal>
    </AppShell>
  );
}
