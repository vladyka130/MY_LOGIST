"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { Edit3, Plus } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { TripFormModal } from "@/components/trips/TripFormModal";
import {
  Badge,
  Button,
  ChipGroup,
  EmptyState,
  ErrorState,
  Input,
  KpiCard,
  SearchInput,
  Select,
  TableRowsSkeleton,
  useToast,
  type SelectOption,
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
  TripListItem,
  TripListSummary,
  TripOptions,
  TripsListResponse,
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

const STATUS_FILTER_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: "ALL", label: "Усі статуси" },
  { value: "completed", label: "Завершено" },
  { value: "in_progress", label: "У дорозі" },
  { value: "planned", label: "Заплановано" },
  { value: "cancelled", label: "Скасовано" },
];

const NO_FILTERS = {
  search: "",
  dateFrom: "",
  dateTo: "",
  vehicleId: "",
  driverId: "",
  counterpartyId: "",
  status: "ALL",
  paymentForm: "ALL",
  paymentStatus: "ALL",
} as const;

interface TripFilters {
  search: string;
  dateFrom: string;
  dateTo: string;
  vehicleId: string;
  driverId: string;
  counterpartyId: string;
  status: "ALL" | TripStatus;
  paymentForm: "ALL" | PaymentForm;
  paymentStatus: "ALL" | "pending" | "overdue" | "paid";
}

const PAYMENT_STATUS_FILTER: ReadonlyArray<{
  key: TripFilters["paymentStatus"];
  label: string;
}> = [
  { key: "ALL", label: "Усі" },
  { key: "pending", label: "Очікує" },
  { key: "overdue", label: "Прострочено" },
  { key: "paid", label: "Оплачено" },
];

const PAYMENT_FORM_FILTER: ReadonlyArray<{
  key: TripFilters["paymentForm"];
  label: string;
}> = [
  { key: "ALL", label: "Усі" },
  { key: "F1", label: "Ф1" },
  { key: "F2", label: "Ф2" },
  { key: "F3", label: "Ф3" },
];

function referenceOptions<T extends { id: string; isArchived: boolean }>(
  items: ReadonlyArray<T>,
  placeholder: string,
  labelOf: (item: T) => string,
): ReadonlyArray<SelectOption> {
  return [
    { value: "", label: placeholder },
    ...items
      .filter((item) => !item.isArchived)
      .map((item) => ({ value: item.id, label: labelOf(item) })),
  ];
}

export default function TripsPage() {
  const { showToast } = useToast();

  const [data, setData] = useState<TripsListResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [filters, setFilters] = useState<TripFilters>({ ...NO_FILTERS });
  const [debouncedSearch, setDebouncedSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTrip, setEditingTrip] = useState<TripListItem | null>(null);

  const requestIdRef = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(
      () => setDebouncedSearch(filters.search),
      300,
    );
    return () => window.clearTimeout(timer);
  }, [filters.search]);

  const fetchTripsJson = useCallback(async (): Promise<TripsListResponse> => {
    const params = new URLSearchParams();
    if (debouncedSearch.trim()) params.set("search", debouncedSearch.trim());
    if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
    if (filters.dateTo) params.set("dateTo", filters.dateTo);
    if (filters.vehicleId) params.set("vehicleId", filters.vehicleId);
    if (filters.driverId) params.set("driverId", filters.driverId);
    if (filters.counterpartyId)
      params.set("counterpartyId", filters.counterpartyId);
    if (filters.status !== "ALL") params.set("status", filters.status);
    if (filters.paymentForm !== "ALL")
      params.set("paymentForm", filters.paymentForm);
    if (filters.paymentStatus !== "ALL")
      params.set("paymentStatus", filters.paymentStatus);

    const res = await fetch(`/api/trips?${params.toString()}`);
    if (!res.ok) {
      throw new Error("Помилка завантаження");
    }
    return (await res.json()) as TripsListResponse;
  }, [debouncedSearch, filters]);

  const fetchTrips = useCallback(async () => {
    requestIdRef.current += 1;
    const requestId = requestIdRef.current;
    try {
      const next = await fetchTripsJson();
      if (requestId === requestIdRef.current) {
        setData(next);
        setLoadError(null);
      }
    } catch {
      if (requestId === requestIdRef.current) {
        setLoadError("Не вдалося завантажити реєстр рейсів. Спробуйте ще раз.");
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [fetchTripsJson]);

  // ?simulate=slow|error|empty — тільки у dev-режимі (docs/FEATURE_LIST.md §2):
  // у продакшн-збірці process.env.NODE_ENV === "production" і гілка не виконується.
  const simulateConsumedRef = useRef(false);

  useEffect(() => {
    if (simulateConsumedRef.current) {
      void fetchTrips();
      return;
    }
    simulateConsumedRef.current = true;
    const mode =
      process.env.NODE_ENV === "production"
        ? null
        : new URLSearchParams(window.location.search).get("simulate");
    void (async () => {
      if (mode === "slow") {
        await new Promise((resolve) => setTimeout(resolve, 2000));
        await fetchTrips();
        return;
      }
      if (mode === "error") {
        setIsLoading(false);
        setLoadError(
          "Імітація збою завантаження (?simulate=error, лише в dev-режимі).",
        );
        return;
      }
      if (mode === "empty") {
        try {
          const next = await fetchTripsJson();
          setData({
            ...next,
            trips: [],
            summary: {
              ...next.summary,
              tripCount: 0,
              totalKm: 0,
              pendingUah: 0,
              pendingCount: 0,
              overdueCount: 0,
              paidUah: 0,
              netProfitUah: 0,
              lossCount: 0,
            },
          });
        } catch {
          setLoadError(
            "Не вдалося завантажити реєстр рейсів. Спробуйте ще раз.",
          );
        } finally {
          setIsLoading(false);
        }
        return;
      }
      await fetchTrips();
    })();
  }, [fetchTrips, fetchTripsJson]);

  // Глибоке посилання з головної панелі «+ Додати рейс»: /trips?create=1
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("create") === "1") {
      window.history.replaceState(null, "", "/trips");
      setModalOpen(true);
    }
  }, []);

  const hasActiveFilters = useMemo(
    () =>
      (Object.keys(NO_FILTERS) as ReadonlyArray<keyof TripFilters>).some(
        (key) => filters[key] !== NO_FILTERS[key],
      ),
    [filters],
  );

  function setFilter<K extends keyof TripFilters>(
    key: K,
    value: TripFilters[K],
  ) {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }

  function resetFilters() {
    setFilters({ ...NO_FILTERS });
  }

  function openModal(trip: TripListItem | null) {
    setEditingTrip(trip);
    setModalOpen(true);
  }

  function handleSaved(message: string) {
    setModalOpen(false);
    showToast(message, "success");
    void fetchTrips();
  }

  function paymentBadge(trip: TripListItem) {
    if (trip.paymentStatus === "paid") {
      return <Badge variant="success">Оплачено</Badge>;
    }
    if (
      trip.paymentDueDate !== null &&
      trip.paymentDueDate < (data?.today ?? "")
    ) {
      return <Badge variant="danger">Прострочено</Badge>;
    }
    return <Badge variant="warning">Очікує</Badge>;
  }

  const trips = data?.trips ?? [];
  const summary: TripListSummary | null = data?.summary ?? null;
  const options: TripOptions | null = data?.options ?? null;

  return (
    <AppShell
      title="Модуль «Рейси»"
      subtitle="Облік рейсів, авторозрахунок податків, ЗП, добових і чистого прибутку"
      headerActions={
        <Button
          variant="primary"
          leftIcon={<Plus className="w-4 h-4" />}
          onClick={() => openModal(null)}
          disabled={!options}
        >
          Додати рейс
        </Button>
      }
    >
      {summary ? (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard
            label="Рейси"
            value={String(summary.tripCount)}
            hint={`${formatNumberSpaces(summary.totalKm)} км пробігу`}
          />
          <KpiCard
            label="Дебіторка"
            value={formatPlainUah(summary.pendingUah)}
            hint={
              summary.overdueCount > 0
                ? `Прострочено оплату: ${summary.overdueCount}`
                : `Очікує оплати: ${summary.pendingCount}`
            }
            tone={summary.overdueCount > 0 ? "text-[#8A4233]" : undefined}
          />
          <KpiCard
            label="Отримано"
            value={formatPlainUah(summary.paidUah)}
            hint="Фактичні надходження"
          />
          <KpiCard
            label="Чистий прибуток"
            value={
              summary.netProfitUah < 0
                ? formatSignedUah(summary.netProfitUah)
                : formatPlainUah(summary.netProfitUah)
            }
            hint={
              summary.lossCount > 0
                ? `Збиткових рейсів: ${summary.lossCount}`
                : "За рейсами у вибірці"
            }
            tone={
              summary.netProfitUah < 0 ? "text-[#8A4233]" : "text-[#355C56]"
            }
          />
        </section>
      ) : null}

      <section className="elev-raised rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <ChipGroup
            label="Форма оплати"
            items={PAYMENT_FORM_FILTER}
            value={filters.paymentForm}
            onChange={(key) =>
              setFilter("paymentForm", key as TripFilters["paymentForm"])
            }
          />
          <ChipGroup
            label="Статус оплати"
            items={PAYMENT_STATUS_FILTER}
            value={filters.paymentStatus}
            onChange={(key) =>
              setFilter("paymentStatus", key as TripFilters["paymentStatus"])
            }
          />
          {hasActiveFilters ? (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              Скинути фільтри
            </Button>
          ) : null}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="col-span-2">
            <SearchInput
              value={filters.search}
              onChange={(e) => setFilter("search", e.target.value)}
              placeholder="Пошук: номер, маршрут, вантаж, тягач, водій..."
              ariaLabel="Пошук рейсів"
            />
          </div>
          <Input
            aria-label="Фільтр дати виїзду: від"
            type="date"
            value={filters.dateFrom}
            onChange={(e) => setFilter("dateFrom", e.target.value)}
          />
          <Input
            aria-label="Фільтр дати виїзду: до"
            type="date"
            value={filters.dateTo}
            onChange={(e) => setFilter("dateTo", e.target.value)}
          />
          <Select
            aria-label="Фільтр тягача"
            options={referenceOptions(
              options?.vehicles ?? [],
              "Усі тягачі",
              (item) => item.plateNumber,
            )}
            value={filters.vehicleId}
            onChange={(e) => setFilter("vehicleId", e.target.value)}
          />
          <Select
            aria-label="Фільтр водія"
            options={referenceOptions(
              options?.drivers ?? [],
              "Усі водії",
              (item) => item.fullName,
            )}
            value={filters.driverId}
            onChange={(e) => setFilter("driverId", e.target.value)}
          />
          <Select
            aria-label="Фільтр замовника"
            options={referenceOptions(
              options?.counterparties ?? [],
              "Усі замовники",
              (item) => item.name,
            )}
            value={filters.counterpartyId}
            onChange={(e) => setFilter("counterpartyId", e.target.value)}
          />
          <Select
            aria-label="Фільтр статусу рейсу"
            options={STATUS_FILTER_OPTIONS}
            value={filters.status}
            onChange={(e) =>
              setFilter("status", e.target.value as TripFilters["status"])
            }
          />
          <div className="hidden lg:block" />
        </div>
      </section>

      <section className="elev-raised rounded-2xl overflow-hidden">
        {isLoading ? (
          <div className="p-5">
            <TableRowsSkeleton rows={5} />
          </div>
        ) : loadError || !data ? (
          <ErrorState
            compact
            title="Помилка завантаження"
            description={loadError ?? "Не вдалося завантажити реєстр рейсів."}
            onAction={() => void fetchTrips()}
          />
        ) : trips.length === 0 ? (
          <EmptyState
            compact
            title={
              hasActiveFilters
                ? "За обраними фільтрами рейсів не знайдено"
                : "Рейсів ще немає"
            }
            description={
              hasActiveFilters
                ? "Змініть фільтри або скиньте їх, щоб побачити всі рейси."
                : "Додайте перший рейс — податки, зарплата, добові та чистий прибуток розрахуються автоматично."
            }
            actionLabel={hasActiveFilters ? undefined : "Додати рейс"}
            onAction={hasActiveFilters ? undefined : () => openModal(null)}
            secondaryActionLabel={
              hasActiveFilters ? "Скинути фільтри" : undefined
            }
            onSecondaryAction={hasActiveFilters ? resetFilters : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] text-sm">
              <thead className="bg-[#E8E2D7]/75">
                <tr className="text-left text-xs text-[#5C5850]">
                  <th scope="col" className="px-3 py-3 font-semibold">
                    № / дата
                  </th>
                  <th scope="col" className="px-3 py-3 font-semibold">
                    Маршрут
                  </th>
                  <th scope="col" className="px-3 py-3 font-semibold">
                    Тягач / водій
                  </th>
                  <th scope="col" className="px-3 py-3 font-semibold">
                    Замовник
                  </th>
                  <th scope="col" className="px-3 py-3 font-semibold">
                    Вантаж
                  </th>
                  <th scope="col" className="px-3 py-3 font-semibold">
                    Форма
                  </th>
                  <th scope="col" className="px-3 py-3 font-semibold">
                    Статус рейсу
                  </th>
                  <th scope="col" className="px-3 py-3 font-semibold">
                    Оплата
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3 font-semibold text-right"
                  >
                    Прибуток
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3 font-semibold text-right"
                  >
                    Дії
                  </th>
                </tr>
              </thead>
              <tbody>
                {trips.map((trip) => {
                  const totalKm = trip.distanceLoadedKm + trip.distanceEmptyKm;
                  const fuelExpense = trip.expenses.find(
                    (e) => e.category === "fuel",
                  );
                  return (
                    <tr
                      key={trip.id}
                      className="border-t border-[#DFD8CC] align-top"
                    >
                      <td className="px-3 py-3">
                        <Link
                          href={`/trips/${trip.id}`}
                          className="font-semibold text-[#262522] tabular-nums whitespace-nowrap underline-offset-2 hover:underline"
                        >
                          {trip.tripNumber}
                        </Link>
                        <div className="text-xs text-[#7A7469] tabular-nums mt-0.5">
                          {isoToUaDate(trip.startDate)}
                          {trip.endDate
                            ? ` — ${isoToUaDate(trip.endDate)}`
                            : ""}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-[#262522]">
                          {trip.origin} → {trip.destination}
                        </div>
                        <div className="text-xs text-[#7A7469] tabular-nums mt-0.5">
                          {formatNumberSpaces(totalKm)} км · {trip.tripDays} дн.
                          {trip.distanceEmptyKm > 0
                            ? ` · порожняком ${formatNumberSpaces(trip.distanceEmptyKm)} км`
                            : ""}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        {trip.vehicle ? (
                          <Link
                            href={`/fleet/${trip.vehicle.id}`}
                            className="font-medium text-[#262522] underline-offset-2 hover:underline"
                          >
                            {trip.vehicle.plateNumber}
                          </Link>
                        ) : (
                          <span className="text-[#262522]">—</span>
                        )}
                        <div className="text-xs text-[#7A7469] mt-0.5">
                          {trip.driver ? (
                            <Link
                              href={`/drivers/${trip.driver.id}`}
                              className="underline-offset-2 hover:underline"
                            >
                              {trip.driver.fullName}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-[#262522]">
                        {trip.counterparty?.name ?? "—"}
                      </td>
                      <td className="px-3 py-3">
                        <div className="text-[#262522]">
                          {trip.cargoDescription}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className="text-xs text-[#7A7469] tabular-nums">
                            {String(trip.weightLoadedTons).replace(".", ",")} т
                          </span>
                          {trip.weightDiffTons < 0 ? (
                            <Badge variant="warning">
                              Нестача{" "}
                              {String(trip.weightDiffTons).replace(".", ",")} т
                            </Badge>
                          ) : null}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <Badge
                          variant={
                            trip.paymentForm.toLowerCase() as "f1" | "f2" | "f3"
                          }
                        >
                          {paymentFormLabel(trip.paymentForm)}
                        </Badge>
                      </td>
                      <td className="px-3 py-3">
                        <Badge variant={TRIP_STATUS_BADGE[trip.status]} dot>
                          {TRIP_STATUS_LABELS[trip.status]}
                        </Badge>
                      </td>
                      <td className="px-3 py-3">
                        {paymentBadge(trip)}
                        {trip.paymentStatus !== "paid" &&
                        trip.paymentDueDate ? (
                          <div className="text-xs text-[#7A7469] tabular-nums mt-1">
                            до {isoToUaDate(trip.paymentDueDate)}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <div
                          className={[
                            "font-semibold tabular-nums",
                            trip.netProfitUah < 0
                              ? "text-[#8A4233]"
                              : "text-[#355C56]",
                          ].join(" ")}
                        >
                          {trip.netProfitUah < 0
                            ? formatSignedUah(trip.netProfitUah)
                            : formatPlainUah(trip.netProfitUah)}
                        </div>
                        {trip.netProfitUah < 0 ? (
                          <Badge variant="danger">Збитковий рейс</Badge>
                        ) : null}
                        {fuelExpense && fuelExpense.fuelLiters !== null ? (
                          <div className="text-xs text-[#7A7469] tabular-nums mt-1">
                            Пальне:{" "}
                            {String(fuelExpense.fuelLiters).replace(".", ",")} л
                          </div>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <Button
                          variant="ghost"
                          size="sm"
                          leftIcon={<Edit3 className="w-3.5 h-3.5" />}
                          aria-label={`Редагувати рейс ${trip.tripNumber}`}
                          onClick={() => openModal(trip)}
                        >
                          Редагувати
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalOpen && options ? (
        <TripFormModal
          onClose={() => setModalOpen(false)}
          options={options}
          editing={editingTrip}
          onSaved={handleSaved}
        />
      ) : null}
    </AppShell>
  );
}
