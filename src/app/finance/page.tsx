"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Edit3, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { FinanceOperationModal } from "@/components/finance/FinanceOperationModal";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Modal,
  Select,
  TableRowsSkeleton,
  useToast,
  type SelectOption,
} from "@/components/ui";
import {
  FINANCE_CATEGORY_LABELS,
  FINANCE_STATUS_LABELS,
  FINANCE_TYPE_LABELS,
} from "@/lib/finance-labels";
import {
  formatPlainUah,
  formatSignedUah,
  isoToUaDate,
  paymentFormLabel,
} from "@/lib/formatters";
import type {
  PaymentForm,
  TransactionCategory,
  TransactionType,
} from "@/types/models";
import type {
  FinanceListResponse,
  FinanceOptions,
  FinanceTransactionRow,
} from "@/types/finance";

interface FinanceFilters {
  dateFrom: string;
  dateTo: string;
  type: "ALL" | TransactionType;
  category: "ALL" | TransactionCategory;
  paymentForm: "ALL" | PaymentForm;
  vehicleId: string;
  driverId: string;
  counterpartyId: string;
  status: "ALL" | "pending" | "completed";
}

const NO_FILTERS: FinanceFilters = {
  dateFrom: "",
  dateTo: "",
  type: "ALL",
  category: "ALL",
  paymentForm: "ALL",
  vehicleId: "",
  driverId: "",
  counterpartyId: "",
  status: "ALL",
};

const TYPE_FILTER: ReadonlyArray<{ key: FinanceFilters["type"]; label: string }> = [
  { key: "ALL", label: "Усі" },
  { key: "income", label: "Доходи" },
  { key: "expense", label: "Витрати" },
];

const PAYMENT_FORM_FILTER: ReadonlyArray<{
  key: FinanceFilters["paymentForm"];
  label: string;
}> = [
  { key: "ALL", label: "Усі" },
  { key: "F1", label: "Ф1" },
  { key: "F2", label: "Ф2" },
  { key: "F3", label: "Ф3" },
];

const STATUS_FILTER: ReadonlyArray<{
  key: FinanceFilters["status"];
  label: string;
}> = [
  { key: "ALL", label: "Усі" },
  { key: "completed", label: "Проведено" },
  { key: "pending", label: "Очікує" },
];

const CATEGORY_FILTER: ReadonlyArray<SelectOption> = [
  { value: "ALL", label: "Усі категорії" },
  ...(Object.entries(FINANCE_CATEGORY_LABELS) as ReadonlyArray<
    [TransactionCategory, string]
  >).map(([value, label]) => ({ value, label })),
];

function ChipGroup({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: ReadonlyArray<{ key: string; label: string }>;
  value: string;
  onChange: (key: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="elev-inset p-1 rounded-full flex flex-wrap items-center gap-1 text-xs"
    >
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-pressed={value === item.key}
          onClick={() => onChange(item.key)}
          className={[
            "px-3 py-1 rounded-full transition cursor-pointer",
            value === item.key
              ? "font-semibold ui-btn-primary"
              : "font-medium text-[#5C5850] hover:text-[#262522]",
          ].join(" ")}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

function KpiCard({
  testId,
  label,
  value,
  hint,
  tone,
}: {
  testId: string;
  label: string;
  value: string;
  hint: string;
  tone?: string;
}) {
  return (
    <div className="elev-raised rounded-2xl p-4" data-testid={testId}>
      <div className="text-xs font-medium text-[#5C5850]">{label}</div>
      <div
        className={[
          "mt-1 text-xl font-bold tabular-nums text-[#262522]",
          tone ?? "",
        ].join(" ")}
      >
        {value}
      </div>
      <div className="mt-0.5 text-xs text-[#7A7469] tabular-nums">{hint}</div>
    </div>
  );
}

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

function formatDecimalUa(value: number): string {
  return Number.isInteger(value) ? String(value) : String(value).replace(".", ",");
}

export default function FinancePage() {
  const { showToast } = useToast();

  const [data, setData] = useState<FinanceListResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [filters, setFilters] = useState<FinanceFilters>({ ...NO_FILTERS });

  const [modalOpen, setModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<FinanceTransactionRow | null>(null);
  const [deletingTx, setDeletingTx] = useState<FinanceTransactionRow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const requestIdRef = useRef(0);

  const fetchFinance = useCallback(async () => {
    requestIdRef.current += 1;
    const requestId = requestIdRef.current;
    try {
      const params = new URLSearchParams();
      if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
      if (filters.dateTo) params.set("dateTo", filters.dateTo);
      if (filters.type !== "ALL") params.set("type", filters.type);
      if (filters.category !== "ALL") params.set("category", filters.category);
      if (filters.paymentForm !== "ALL")
        params.set("paymentForm", filters.paymentForm);
      if (filters.vehicleId) params.set("vehicleId", filters.vehicleId);
      if (filters.driverId) params.set("driverId", filters.driverId);
      if (filters.counterpartyId)
        params.set("counterpartyId", filters.counterpartyId);
      if (filters.status !== "ALL") params.set("status", filters.status);

      const res = await fetch(`/api/finance?${params.toString()}`);
      if (!res.ok) {
        throw new Error("Помилка завантаження");
      }
      const next = (await res.json()) as FinanceListResponse;
      if (requestId === requestIdRef.current) {
        setData(next);
        setLoadError(null);
      }
    } catch {
      if (requestId === requestIdRef.current) {
        setLoadError(
          "Не вдалося завантажити фінансовий журнал. Спробуйте ще раз.",
        );
      }
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [filters]);

  useEffect(() => {
    void fetchFinance();
  }, [fetchFinance]);

  const hasActiveFilters = useMemo(
    () =>
      (Object.keys(NO_FILTERS) as ReadonlyArray<keyof FinanceFilters>).some(
        (key) => filters[key] !== NO_FILTERS[key],
      ),
    [filters],
  );

  function setFilter<K extends keyof FinanceFilters>(
    key: K,
    value: FinanceFilters[K],
  ) {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }

  function resetFilters() {
    setFilters({ ...NO_FILTERS });
  }

  function openModal(tx: FinanceTransactionRow | null) {
    setEditingTx(tx);
    setModalOpen(true);
  }

  function handleSaved(message: string) {
    setModalOpen(false);
    setEditingTx(null);
    showToast(message, "success");
    void fetchFinance();
  }

  async function confirmDelete() {
    if (!deletingTx) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/finance/${deletingTx.id}`, {
        method: "DELETE",
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (res.ok) {
        setDeletingTx(null);
        showToast("Операцію видалено з фінансового журналу", "success");
        void fetchFinance();
      } else {
        setDeletingTx(null);
        showToast(
          body?.error ?? "Не вдалося видалити операцію. Спробуйте ще раз.",
          "error",
        );
        void fetchFinance();
      }
    } catch {
      setDeletingTx(null);
      showToast("Помилка з'єднання. Спробуйте ще раз.", "error");
    } finally {
      setIsDeleting(false);
    }
  }

  const transactions = data?.transactions ?? [];
  const totals = data?.totals ?? null;
  const options: FinanceOptions | null = data?.options ?? null;

  function typeBadge(tx: FinanceTransactionRow) {
    return tx.type === "income" ? (
      <Badge variant="success">{FINANCE_TYPE_LABELS.income}</Badge>
    ) : (
      <Badge variant="danger">{FINANCE_TYPE_LABELS.expense}</Badge>
    );
  }

  function statusBadge(tx: FinanceTransactionRow) {
    return tx.status === "completed" ? (
      <Badge variant="success" dot>
        {FINANCE_STATUS_LABELS.completed}
      </Badge>
    ) : (
      <Badge variant="warning" dot>
        {FINANCE_STATUS_LABELS.pending}
      </Badge>
    );
  }

  return (
    <AppShell
      title="Модуль «Фінанси»"
      subtitle="Єдиний журнал доходів і витрат: Ф1/Ф2/Ф3, дебіторка та фактичні надходження"
      headerActions={
        <Button
          variant="primary"
          leftIcon={<Plus className="w-4 h-4" />}
          onClick={() => openModal(null)}
          disabled={!data}
        >
          Додати операцію
        </Button>
      }
    >
      {totals ? (
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <KpiCard
            testId="finance-kpi-income"
            label="Фактичні надходження"
            value={formatPlainUah(totals.incomeCompletedUah)}
            hint={`Проведено доходів: ${totals.incomeCompletedCount}`}
            tone="text-[#355C56]"
          />
          <KpiCard
            testId="finance-kpi-receivables"
            label="Дебіторка (очікує оплати)"
            value={formatPlainUah(totals.receivablesUah)}
            hint={`Очікує операцій: ${totals.receivablesCount}`}
            tone={totals.receivablesUah > 0 ? "text-[#7D5628]" : undefined}
          />
          <KpiCard
            testId="finance-kpi-expenses"
            label="Витрати"
            value={formatPlainUah(totals.expensesUah)}
            hint={`Витратних операцій: ${totals.expensesCount}`}
            tone="text-[#8A4233]"
          />
          <KpiCard
            testId="finance-kpi-balance"
            label="Чистий баланс"
            value={
              totals.balanceUah < 0
                ? formatSignedUah(totals.balanceUah)
                : formatPlainUah(totals.balanceUah)
            }
            hint="Фактичні надходження мінус витрати"
            tone={
              totals.balanceUah < 0 ? "text-[#8A4233]" : "text-[#355C56]"
            }
          />
        </section>
      ) : null}

      <section className="elev-raised rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <ChipGroup
            label="Тип операції"
            items={TYPE_FILTER}
            value={filters.type}
            onChange={(key) => setFilter("type", key as FinanceFilters["type"])}
          />
          <ChipGroup
            label="Форма оплати"
            items={PAYMENT_FORM_FILTER}
            value={filters.paymentForm}
            onChange={(key) =>
              setFilter("paymentForm", key as FinanceFilters["paymentForm"])
            }
          />
          <ChipGroup
            label="Статус"
            items={STATUS_FILTER}
            value={filters.status}
            onChange={(key) =>
              setFilter("status", key as FinanceFilters["status"])
            }
          />
          {hasActiveFilters ? (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              Скинути фільтри
            </Button>
          ) : null}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <Input
            aria-label="Фільтр дати операції: від"
            type="date"
            value={filters.dateFrom}
            onChange={(e) => setFilter("dateFrom", e.target.value)}
          />
          <Input
            aria-label="Фільтр дати операції: до"
            type="date"
            value={filters.dateTo}
            onChange={(e) => setFilter("dateTo", e.target.value)}
          />
          <Select
            aria-label="Фільтр категорії"
            options={CATEGORY_FILTER}
            value={filters.category}
            onChange={(e) =>
              setFilter("category", e.target.value as FinanceFilters["category"])
            }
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
        </div>
      </section>

      <section className="elev-raised rounded-2xl overflow-hidden">
        {isLoading ? (
          <div className="p-5">
            <TableRowsSkeleton rows={5} />
          </div>
        ) : loadError || !data ? (
          <EmptyState
            compact
            title="Помилка завантаження"
            description={
              loadError ?? "Не вдалося завантажити фінансовий журнал."
            }
            actionLabel="Повторити спробу"
            onAction={() => void fetchFinance()}
          />
        ) : transactions.length === 0 ? (
          <EmptyState
            compact
            title={
              hasActiveFilters
                ? "За обраними фільтрами операцій не знайдено"
                : "Операцій ще немає"
            }
            description={
              hasActiveFilters
                ? "Змініть фільтри або скиньте їх, щоб побачити всі операції."
                : "Додайте першу позарейсову операцію — дохід або витрату: ПММ, стоянку, проїзд чи інші надходження."
            }
            actionLabel={hasActiveFilters ? undefined : "Додати операцію"}
            onAction={hasActiveFilters ? undefined : () => openModal(null)}
            secondaryActionLabel={
              hasActiveFilters ? "Скинути фільтри" : undefined
            }
            onSecondaryAction={hasActiveFilters ? resetFilters : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1150px] text-sm">
              <thead className="bg-[#E8E2D7]/75">
                <tr className="text-left text-xs text-[#5C5850]">
                  <th scope="col" className="px-3 py-3 font-semibold">
                    Дата
                  </th>
                  <th scope="col" className="px-3 py-3 font-semibold">
                    Операція
                  </th>
                  <th scope="col" className="px-3 py-3 font-semibold">
                    Опис
                  </th>
                  <th scope="col" className="px-3 py-3 font-semibold">
                    Рейс
                  </th>
                  <th scope="col" className="px-3 py-3 font-semibold">
                    Тягач / водій
                  </th>
                  <th scope="col" className="px-3 py-3 font-semibold">
                    Замовник
                  </th>
                  <th scope="col" className="px-3 py-3 font-semibold">
                    Форма
                  </th>
                  <th scope="col" className="px-3 py-3 font-semibold">
                    Статус
                  </th>
                  <th
                    scope="col"
                    className="px-3 py-3 font-semibold text-right"
                  >
                    Сума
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
                {transactions.map((tx) => (
                  <tr
                    key={tx.id}
                    className="border-t border-[#DFD8CC] align-top"
                  >
                    <td className="px-3 py-3 text-[#262522] tabular-nums whitespace-nowrap">
                      {isoToUaDate(tx.date)}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-1.5">
                        {typeBadge(tx)}
                        <span className="text-xs text-[#5C5850] font-medium">
                          {FINANCE_CATEGORY_LABELS[tx.category]}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 max-w-[260px]">
                      <div className="text-[#262522]">{tx.description}</div>
                      {tx.fuelLiters !== null ? (
                        <div className="text-xs text-[#7A7469] tabular-nums mt-0.5">
                          {formatDecimalUa(tx.fuelLiters)} л
                          {tx.fuelPricePerLiter !== null
                            ? ` · ${formatDecimalUa(tx.fuelPricePerLiter)} грн/л`
                            : ""}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-3 py-3">
                      {tx.trip ? (
                        <>
                          <Link
                            href={`/trips/${tx.trip.id}`}
                            className="font-semibold text-[#262522] tabular-nums whitespace-nowrap underline-offset-2 hover:underline"
                          >
                            {tx.trip.tripNumber}
                          </Link>
                          <div className="text-xs text-[#7A7469] mt-0.5 whitespace-nowrap">
                            {tx.trip.origin} → {tx.trip.destination}
                          </div>
                        </>
                      ) : (
                        <span className="text-[#262522]">—</span>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {tx.vehicle ? (
                        <Link
                          href={`/fleet/${tx.vehicle.id}`}
                          className="font-medium text-[#262522] underline-offset-2 hover:underline"
                        >
                          {tx.vehicle.plateNumber}
                        </Link>
                      ) : (
                        <span className="text-[#262522]">—</span>
                      )}
                      <div className="text-xs text-[#7A7469] mt-0.5">
                        {tx.driver ? (
                          <Link
                            href={`/drivers/${tx.driver.id}`}
                            className="underline-offset-2 hover:underline"
                          >
                            {tx.driver.fullName}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-[#262522]">
                      {tx.counterparty?.name ?? "—"}
                    </td>
                    <td className="px-3 py-3">
                      <Badge
                        variant={
                          tx.paymentForm.toLowerCase() as "f1" | "f2" | "f3"
                        }
                      >
                        {paymentFormLabel(tx.paymentForm)}
                      </Badge>
                    </td>
                    <td className="px-3 py-3">{statusBadge(tx)}</td>
                    <td className="px-3 py-3 text-right">
                      <div
                        className={[
                          "font-semibold tabular-nums whitespace-nowrap",
                          tx.type === "income"
                            ? tx.status === "completed"
                              ? "text-[#355C56]"
                              : "text-[#7D5628]"
                            : "text-[#8A4233]",
                        ].join(" ")}
                      >
                        {tx.type === "income"
                          ? `+${formatPlainUah(tx.amountUah)}`
                          : formatSignedUah(-tx.amountUah)}
                      </div>
                    </td>
                    <td className="px-3 py-3 text-right whitespace-nowrap">
                      {tx.isManual ? (
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            leftIcon={<Edit3 className="w-3.5 h-3.5" />}
                            aria-label={`Редагувати операцію ${tx.description}`}
                            onClick={() => openModal(tx)}
                          >
                            Редагувати
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                            aria-label={`Видалити операцію ${tx.description}`}
                            onClick={() => setDeletingTx(tx)}
                            className="text-[#8A4233]"
                          >
                            Видалити
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-[#9A948A]">Системна</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalOpen && options ? (
        <FinanceOperationModal
          onClose={() => {
            setModalOpen(false);
            setEditingTx(null);
          }}
          options={options}
          editing={editingTx}
          today={data?.today ?? new Date().toISOString().slice(0, 10)}
          onSaved={handleSaved}
        />
      ) : null}

      <Modal
        isOpen={Boolean(deletingTx)}
        onClose={() => {
          if (!isDeleting) setDeletingTx(null);
        }}
        title="Видалити операцію"
        maxWidth="sm"
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => setDeletingTx(null)}
              disabled={isDeleting}
            >
              Скасувати
            </Button>
            <Button
              variant="danger"
              onClick={() => void confirmDelete()}
              disabled={isDeleting}
            >
              {isDeleting ? "Видалення…" : "Видалити"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[#262522]">
          Операцію{" "}
          <span className="font-semibold">
            «{deletingTx?.description ?? "без опису"}»
          </span>{" "}
          на суму{" "}
          <span className="font-semibold tabular-nums">
            {deletingTx ? formatPlainUah(deletingTx.amountUah) : ""}
          </span>{" "}
          буде остаточно видалено з фінансового журналу. Цю дію неможливо
          скасувати.
        </p>
      </Modal>
    </AppShell>
  );
}
