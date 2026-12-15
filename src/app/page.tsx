"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  Coins,
  Plus,
  TrendingUp,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { FinanceOperationModal } from "@/components/finance/FinanceOperationModal";
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  KpiCard,
  KpiCardSkeleton,
  TableRowsSkeleton,
  useToast,
} from "@/components/ui";
import {
  FINANCE_CATEGORY_LABELS,
  paymentFormDescription,
} from "@/lib/finance-labels";
import {
  formatNumberSpaces,
  formatPlainUah,
  formatSignedUah,
  isoToUaDate,
  paymentFormLabel,
} from "@/lib/formatters";
import { isoDateTodayKyiv } from "@/lib/dates";
import type { PaymentForm, TransactionCategory } from "@/types/models";
import type { DashboardResponse } from "@/types/dashboard";

const PAYMENT_FORM_CODES: ReadonlyArray<PaymentForm> = ["F1", "F2", "F3"];

const EXPENSE_BAR_COLORS: ReadonlyArray<string> = [
  "bg-[#3B5E58]",
  "bg-[#A67562]",
  "bg-[#C99B63]",
  "bg-[#4A6B82]",
  "bg-[#8A4233]",
  "bg-[#8C6230]",
  "bg-[#7A7469]",
  "bg-[#5C5850]",
  "bg-[#9A948A]",
];

export default function DashboardPage() {
  const router = useRouter();
  const { showToast } = useToast();

  const today = isoDateTodayKyiv();
  const [periodFrom, setPeriodFrom] = useState(`${today.slice(0, 8)}01`);
  const [periodTo, setPeriodTo] = useState(today);

  const [data, setData] = useState<DashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);

  const requestIdRef = useRef(0);

  const fetchDashboardJson = useCallback(async (): Promise<DashboardResponse> => {
    const params = new URLSearchParams();
    if (periodFrom) params.set("from", periodFrom);
    if (periodTo) params.set("to", periodTo);
    const res = await fetch(`/api/dashboard?${params.toString()}`);
    if (!res.ok) {
      throw new Error("Помилка завантаження");
    }
    return (await res.json()) as DashboardResponse;
  }, [periodFrom, periodTo]);

  const fetchDashboard = useCallback(async () => {
    requestIdRef.current += 1;
    const requestId = requestIdRef.current;
    setIsLoading(true);
    try {
      const next = await fetchDashboardJson();
      if (requestId === requestIdRef.current) {
        setData(next);
        setLoadError(null);
      }
    } catch {
      if (requestId === requestIdRef.current) {
        setLoadError(
          "Не вдалося завантажити дані головної панелі. Спробуйте ще раз.",
        );
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [fetchDashboardJson]);

  // ?simulate=slow|error|empty — тільки у dev-режимі (docs/FEATURE_LIST.md §2):
  // у продакшн-збірці process.env.NODE_ENV === "production" і гілка не виконується.
  const simulateConsumedRef = useRef(false);

  useEffect(() => {
    if (simulateConsumedRef.current) {
      void fetchDashboard();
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
        await fetchDashboard();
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
          const next = await fetchDashboardJson();
          setData({
            ...next,
            trips: { count: 0, totalKm: 0 },
            totals: {
              ...next.totals,
              incomeCompletedUah: 0,
              receivablesUah: 0,
              expensesUah: 0,
              balanceUah: 0,
              incomeCompletedCount: 0,
              receivablesCount: 0,
              expensesCount: 0,
            },
            byPaymentForm: {
              F1: { incomeCompletedUah: 0, receivablesUah: 0, expensesUah: 0 },
              F2: { incomeCompletedUah: 0, receivablesUah: 0, expensesUah: 0 },
              F3: { incomeCompletedUah: 0, receivablesUah: 0, expensesUah: 0 },
            },
            expensesByCategory: Object.fromEntries(
              Object.keys(FINANCE_CATEGORY_LABELS).map((category) => [
                category,
                0,
              ]),
            ) as Record<TransactionCategory, number>,
            recentTrips: [],
          });
        } catch {
          setLoadError(
            "Не вдалося завантажити дані головної панелі. Спробуйте ще раз.",
          );
        } finally {
          setIsLoading(false);
        }
        return;
      }
      await fetchDashboard();
    })();
  }, [fetchDashboard, fetchDashboardJson]);

  const hasPeriod =
    data !== null && (data.period.from !== null || data.period.to !== null);
  const hasAnyData =
    data !== null &&
    (data.trips.count > 0 ||
      data.totals.incomeCompletedCount > 0 ||
      data.totals.receivablesCount > 0 ||
      data.totals.expensesCount > 0);

  const expenseCategories = data
    ? (Object.entries(data.expensesByCategory) as ReadonlyArray<
        [TransactionCategory, number]
      >)
        .filter(([, amount]) => amount > 0)
        .sort(([, a], [, b]) => b - a)
    : [];

  function handleSaved(message: string) {
    setExpenseModalOpen(false);
    showToast(message, "success");
    void fetchDashboard();
  }

  return (
    <AppShell
      title="Головна панель"
      subtitle="Зведений аудит рейсів, форм оплати Ф1 • Ф2 • Ф3 та дебіторки за обраний період"
      headerActions={
        <>
          <div className="elev-pill-bar inline-flex flex-wrap items-center gap-2 rounded-full px-3 py-1.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#5C5850] pl-1">
              <CalendarDays className="w-4 h-4 text-[#355C56]" />
              Період:
            </span>
            <label className="inline-flex items-center gap-1.5 text-[#5C5850]">
              <span>від</span>
              <input
                type="date"
                aria-label="Період на головній: від"
                value={periodFrom}
                onChange={(e) => setPeriodFrom(e.target.value)}
                className="ui-field rounded-full px-3 py-1 text-xs font-medium text-[#262522] tabular-nums"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-[#5C5850]">
              <span>до</span>
              <input
                type="date"
                aria-label="Період на головній: до"
                value={periodTo}
                onChange={(e) => setPeriodTo(e.target.value)}
                className="ui-field rounded-full px-3 py-1 text-xs font-medium text-[#262522] tabular-nums"
              />
            </label>
            {(periodFrom || periodTo) && (
              <button
                type="button"
                onClick={() => {
                  setPeriodFrom("");
                  setPeriodTo("");
                }}
                className="px-2.5 py-1 rounded-full text-xs font-medium text-[#5C5850] hover:text-[#262522] hover:bg-black/5 transition cursor-pointer"
              >
                Скинути період
              </button>
            )}
          </div>
          <Button
            variant="primary"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => router.push("/trips?create=1")}
          >
            Додати рейс
          </Button>
          <Button
            variant="secondary"
            leftIcon={<Plus className="w-4 h-4" />}
            onClick={() => setExpenseModalOpen(true)}
            disabled={!data}
          >
            Додати витрату
          </Button>
        </>
      }
    >
      {isLoading && !data ? (
        <div className="space-y-5" role="status" aria-label="Завантаження даних">
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiCardSkeleton />
            <KpiCardSkeleton />
            <KpiCardSkeleton />
            <KpiCardSkeleton />
          </section>
          <TableRowsSkeleton rows={5} />
        </div>
      ) : null}

      {!isLoading && (loadError || !data) ? (
        <ErrorState
          title="Помилка завантаження"
          description={
            loadError ?? "Не вдалося завантажити дані головної панелі."
          }
          onAction={() => void fetchDashboard()}
        />
      ) : null}

      {data && !loadError ? (
        <div className="space-y-5">
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiCard
              testId="dashboard-kpi-trips"
              label="Рейси за період"
              value={`${data.trips.count} рейсів`}
              hint={`Загальний пробіг: ${formatNumberSpaces(data.trips.totalKm)} км`}
              icon={<TrendingUp className="w-4 h-4" />}
            />
            <KpiCard
              testId="dashboard-kpi-income"
              label="Фактичні надходження"
              value={formatPlainUah(data.totals.incomeCompletedUah)}
              hint={`Проведено доходів: ${data.totals.incomeCompletedCount}`}
              icon={<CheckCircle2 className="w-4 h-4" />}
              tone="text-[#355C56]"
            />
            <KpiCard
              testId="dashboard-kpi-receivables"
              label="Дебіторка (очікує оплати)"
              value={formatPlainUah(data.totals.receivablesUah)}
              hint={`Очікує операцій: ${data.totals.receivablesCount}`}
              icon={<Clock className="w-4 h-4" />}
              tone={
                data.totals.receivablesUah > 0 ? "text-[#7D5628]" : undefined
              }
            />
            <KpiCard
              testId="dashboard-kpi-balance"
              label="Чистий баланс"
              value={
                data.totals.balanceUah < 0
                  ? formatSignedUah(data.totals.balanceUah)
                  : formatPlainUah(data.totals.balanceUah)
              }
              hint="Фактичні надходження мінус витрати"
              icon={<Coins className="w-4 h-4" />}
              tone={
                data.totals.balanceUah < 0 ? "text-[#8A4233]" : "text-[#355C56]"
              }
            />
          </section>

          {!hasAnyData ? (
            <EmptyState
              title="За обраний період даних ще немає"
              description={
                hasPeriod
                  ? "У вибраному діапазоні немає рейсів та фінансових операцій. Змініть період або додайте перший запис."
                  : "У базі ще немає рейсів та операцій. Додайте перший рейс або зафіксуйте першу витрату, щоб бачити KPI-показники."
              }
              actionLabel="+ Додати рейс"
              onAction={() => router.push("/trips?create=1")}
              secondaryActionLabel="+ Додати витрату"
              onSecondaryAction={() => setExpenseModalOpen(true)}
            />
          ) : (
            <>
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 elev-raised rounded-2xl p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <div>
                      <h2 className="text-base font-bold text-[#262522]">
                        Баланс за формами оплати (Ф1 • Ф2 • Ф3)
                      </h2>
                      <p className="text-xs text-[#5C5850]">
                        Фактичні надходження, дебіторка та витрати за обраний
                        період
                      </p>
                    </div>
                    <Link
                      href="/finance"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#355C56] hover:underline"
                    >
                      Фінансовий журнал
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  <div className="space-y-2.5">
                    {PAYMENT_FORM_CODES.map((code) => {
                      const breakdown = data.byPaymentForm[code];
                      return (
                        <div
                          key={code}
                          className="p-3 rounded-xl elev-base flex items-center justify-between gap-2"
                          data-testid={`dashboard-form-${code.toLowerCase()}`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Badge variant={code.toLowerCase() as "f1" | "f2" | "f3"}>
                              {paymentFormLabel(code)}
                            </Badge>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#262522] truncate">
                                {paymentFormDescription(
                                  code,
                                  data.options.taxRates,
                                )}
                              </div>
                              <div className="text-xs text-[#5C5850] tabular-nums">
                                Отримано:{" "}
                                {formatPlainUah(breakdown.incomeCompletedUah)} •
                                Дебіторка:{" "}
                                {formatPlainUah(breakdown.receivablesUah)} •
                                Витрати: {formatPlainUah(breakdown.expensesUah)}
                              </div>
                            </div>
                          </div>
                          <span className="text-sm font-bold tabular-nums text-[#262522] whitespace-nowrap">
                            {formatPlainUah(
                              breakdown.incomeCompletedUah -
                                breakdown.expensesUah,
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="lg:col-span-5 elev-raised rounded-2xl p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between mb-3.5">
                    <div>
                      <h2 className="text-base font-bold text-[#262522]">
                        Витрати по категоріях
                      </h2>
                      <p className="text-xs text-[#5C5850]">
                        Операційні витрати:{" "}
                        <span className="font-semibold text-[#262522] tabular-nums">
                          {formatPlainUah(data.totals.expensesUah)}
                        </span>
                      </p>
                    </div>
                  </div>

                  {expenseCategories.length === 0 ? (
                    <p className="text-xs text-[#7A7469] py-2">
                      Витрат за обраний період не зафіксовано.
                    </p>
                  ) : (
                    <div className="space-y-3.5">
                      {expenseCategories.map(([category, amount], index) => {
                        const pct =
                          data.totals.expensesUah > 0
                            ? Math.round((amount / data.totals.expensesUah) * 100)
                            : 0;
                        return (
                          <div key={category}>
                            <div className="flex justify-between text-xs mb-1">
                              <span className="font-medium text-[#262522]">
                                {FINANCE_CATEGORY_LABELS[category]}
                              </span>
                              <span className="tabular-nums font-semibold text-[#262522]">
                                {formatPlainUah(amount)}{" "}
                                <span className="text-[#7A7469] font-normal">
                                  ({pct}%)
                                </span>
                              </span>
                            </div>
                            <div className="h-2.5 rounded-full elev-inset overflow-hidden p-0.5">
                              <div
                                className={[
                                  "h-full rounded-full",
                                  EXPENSE_BAR_COLORS[
                                    index % EXPENSE_BAR_COLORS.length
                                  ],
                                ].join(" ")}
                                style={{ width: `${Math.max(pct, 4)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>

              <section className="elev-raised rounded-2xl overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-[#DFD8CC] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-[#262522]">
                      Останні рейси
                    </h2>
                    <p className="text-xs text-[#5C5850]">
                      До 5 останніх перевезень за обраний період
                    </p>
                  </div>
                  <Button variant="secondary" size="sm" href="/trips">
                    Усі рейси →
                  </Button>
                </div>

                {data.recentTrips.length === 0 ? (
                  <EmptyState
                    compact
                    title="Рейсів за обраний період ще немає"
                    description="Додайте перший рейс через кнопку «Додати рейс» або розширте діапазон дат."
                    actionLabel="+ Додати рейс"
                    onAction={() => router.push("/trips?create=1")}
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[900px] text-sm">
                      <thead className="bg-[#E8E2D7]/75">
                        <tr className="text-left text-xs text-[#5C5850]">
                          <th scope="col" className="px-3 py-3 font-semibold">
                            Рейс / Дата
                          </th>
                          <th scope="col" className="px-3 py-3 font-semibold">
                            Маршрут і замовник
                          </th>
                          <th scope="col" className="px-3 py-3 font-semibold">
                            ТЗ та водій
                          </th>
                          <th
                            scope="col"
                            className="px-3 py-3 font-semibold text-right"
                          >
                            Фрахт / Форма
                          </th>
                          <th scope="col" className="px-3 py-3 font-semibold">
                            Статус оплати
                          </th>
                          <th
                            scope="col"
                            className="px-3 py-3 font-semibold text-right"
                          >
                            Чистий прибуток
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.recentTrips.map((trip) => (
                          <tr
                            key={trip.id}
                            className="border-t border-[#DFD8CC] align-top"
                          >
                            <td className="px-3 py-3">
                              <Link
                                href={`/trips/${trip.id}`}
                                className="font-semibold text-[#262522] tabular-nums underline-offset-2 hover:underline"
                              >
                                {trip.tripNumber}
                              </Link>
                              <div className="text-xs text-[#7A7469] tabular-nums mt-0.5">
                                {isoToUaDate(trip.startDate)}
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <div className="font-medium text-[#262522]">
                                {trip.origin} → {trip.destination}
                              </div>
                              <div className="text-xs text-[#5C5850] mt-0.5">
                                {trip.counterparty?.name ?? "—"}
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <div className="font-medium text-[#262522]">
                                {trip.vehicle?.plateNumber ?? "—"}
                              </div>
                              <div className="text-xs text-[#5C5850] mt-0.5">
                                {trip.driver?.fullName ?? "—"}
                              </div>
                            </td>
                            <td className="px-3 py-3 text-right">
                              <div className="font-semibold text-[#262522] tabular-nums whitespace-nowrap">
                                {formatPlainUah(trip.freightAmount)}
                              </div>
                              <div className="mt-1">
                                <Badge
                                  variant={
                                    trip.paymentForm.toLowerCase() as
                                      | "f1"
                                      | "f2"
                                      | "f3"
                                  }
                                >
                                  {paymentFormLabel(trip.paymentForm)}
                                </Badge>
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              {trip.paymentStatus === "paid" ? (
                                <Badge variant="success" dot>
                                  Оплачено
                                </Badge>
                              ) : (
                                <Badge variant="warning" dot>
                                  Очікує оплати
                                </Badge>
                              )}
                            </td>
                            <td
                              className={[
                                "px-3 py-3 text-right tabular-nums font-bold whitespace-nowrap",
                                trip.netProfitUah < 0
                                  ? "text-[#A85244]"
                                  : "text-[#2E4F49]",
                              ].join(" ")}
                            >
                              {formatSignedUah(trip.netProfitUah)}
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
        </div>
      ) : null}

      {expenseModalOpen && data ? (
        <FinanceOperationModal
          onClose={() => setExpenseModalOpen(false)}
          options={data.options}
          editing={null}
          today={data.today}
          onSaved={handleSaved}
        />
      ) : null}
    </AppShell>
  );
}
