"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, Plus } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Modal,
  Select,
  TableRowsSkeleton,
  useToast,
  type BadgeVariant,
} from "@/components/ui";
import { isoDateTodayKyiv } from "@/lib/dates";
import { formatPlainUah, isoToUaDate } from "@/lib/formatters";
import type {
  DriverStatus,
  PaymentForm,
  PayoutType,
  SalaryScheme,
} from "@/types/models";

interface DriverPayoutItem {
  id: string;
  date: string;
  payoutType: PayoutType;
  amountUah: number;
  paymentForm: PaymentForm;
  isPaid: boolean;
  comment: string | null;
  trip: { id: string; tripNumber: string } | null;
}

interface DriverTripItem {
  id: string;
  tripNumber: string;
  origin: string;
  destination: string;
  startDate: string;
  freightAmount: number;
  vehicle: { id: string; plateNumber: string; brand: string };
  counterparty: { id: string; name: string };
}

interface DriverDetail {
  id: string;
  fullName: string;
  phone: string;
  address: string | null;
  salaryScheme: SalaryScheme;
  salaryRate: number;
  perDiemRateUah: number;
  status: DriverStatus;
  isArchived: boolean;
  defaultVehicle: {
    id: string;
    plateNumber: string;
    brand: string;
    model: string;
  } | null;
  trips: DriverTripItem[];
  payouts: DriverPayoutItem[];
}

interface BalanceSummary {
  salaryUnpaidUah: number;
  perDiemUnpaidUah: number;
  bonusUnpaidUah: number;
  advancesUah: number;
  deductionsUah: number;
  grossUnpaidUah: number;
  balanceDueUah: number;
}

function payoutTypeLabel(type: PayoutType): string {
  if (type === "per_diem") return "Відрядні";
  if (type === "bonus") return "Премія";
  if (type === "advance") return "Аванс";
  if (type === "deduction") return "Утримання";
  return "Зарплата";
}

function payoutBadgeVariant(type: PayoutType): BadgeVariant {
  if (type === "bonus") return "success";
  if (type === "advance" || type === "deduction") return "warning";
  return "default";
}

export default function DriverDetailPage() {
  const params = useParams<{ id: string }>();
  const driverId = params.id;
  const { showToast } = useToast();

  const [driver, setDriver] = useState<DriverDetail | null>(null);
  const [balance, setBalance] = useState<BalanceSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isMissing, setIsMissing] = useState(false);

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [payoutType, setPayoutType] = useState<PayoutType>("bonus");
  const [date, setDate] = useState(() => isoDateTodayKyiv());
  const [amountUah, setAmountUah] = useState("2000");
  const [paymentForm, setPaymentForm] = useState<PaymentForm>("F3");
  const [isPaid, setIsPaid] = useState(false);
  const [comment, setComment] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  const [settleModalOpen, setSettleModalOpen] = useState(false);
  const [settleForm, setSettleForm] = useState<PaymentForm>("F3");
  const [isSettling, setIsSettling] = useState(false);

  const fetchDriver = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    if (dateFrom && dateTo && dateFrom > dateTo) {
      setLoadError("Період некоректний: дата «від» пізніша за дату «до»");
      setIsLoading(false);
      return;
    }
    const qs = new URLSearchParams();
    if (dateFrom) qs.set("dateFrom", dateFrom);
    if (dateTo) qs.set("dateTo", dateTo);
    let res: Response;
    try {
      res = await fetch(`/api/drivers/${driverId}?${qs.toString()}`);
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
      setLoadError("Не вдалося завантажити картку водія. Спробуйте ще раз.");
      setIsLoading(false);
      return;
    }
    const data = (await res.json()) as {
      driver: DriverDetail;
      balance: BalanceSummary;
    };
    setDriver(data.driver);
    setBalance(data.balance);
    setIsLoading(false);
  }, [driverId, dateFrom, dateTo]);

  useEffect(() => {
    void fetchDriver();
  }, [fetchDriver]);

  async function handleAddPayout(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setFieldErrors({});
    try {
      const res = await fetch(`/api/drivers/${driverId}/payouts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          payoutType,
          amountUah: Number(amountUah),
          paymentForm,
          isPaid,
          comment: comment || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        fieldErrors?: Record<string, string>;
      };
      if (!res.ok) {
        setFieldErrors(data.fieldErrors ?? { form: data.error ?? "Помилка" });
        return;
      }
      setPayoutModalOpen(false);
      setComment("");
      showToast("Нарахування водію збережено", "success");
      await fetchDriver();
    } catch {
      showToast("Помилка при збереженні нарахування", "error");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleSettleAll() {
    setIsSettling(true);
    try {
      const res = await fetch(`/api/drivers/${driverId}/payouts`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "settle",
          paymentForm: settleForm,
          ...(dateFrom ? { dateFrom } : {}),
          ...(dateTo ? { dateTo } : {}),
        }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(
          data.error ?? "Не вдалося зафіксувати виплату",
          "error"
        );
        return;
      }
      const body = (await res.json().catch(() => null)) as {
        updatedCount?: number;
      } | null;
      setSettleModalOpen(false);
      showToast(
        body?.updatedCount
          ? `Виплату проведено (${settleForm}) — закрито нарахувань: ${body.updatedCount}`
          : "Невиплачених нарахувань за обраний період немає",
        body?.updatedCount ? "success" : "info"
      );
      await fetchDriver();
    } catch {
      showToast("Помилка при проведенні виплати", "error");
    } finally {
      setIsSettling(false);
    }
  }

  // Кнопка «Виплатити залишок» показує борг за фільтром періоду, тому й
  // виплата має закривати нарахування того самого періоду.
  const settleablePayouts =
    driver?.payouts.filter((p) => !p.isPaid && p.payoutType !== "deduction") ??
    [];
  const settleableDeductions =
    driver?.payouts.filter((p) => !p.isPaid && p.payoutType === "deduction") ??
    [];
  const settlePeriodLabel =
    dateFrom || dateTo
      ? `${dateFrom || "найдавнішого"} — ${dateTo || "сьогодні"}`
      : "всього періоду";

  // notFound() має викликатися під час рендеру, а не в async-функції:
  // інакше помилка стає unhandled rejection і 404-сторінка не показується.
  if (isMissing) {
    notFound();
  }

  return (
    <AppShell
      title={driver ? driver.fullName : "Картка водія"}
      subtitle={
        driver
          ? `${driver.phone}${driver.defaultVehicle ? ` • ${driver.defaultVehicle.plateNumber}` : ""} • ${
              driver.status === "in_trip"
                ? "У рейсі (автоматично)"
                : driver.status === "vacation"
                  ? "Відпустка"
                  : "Вільний (автоматично)"
            }`
          : "Деталізація нарахувань та рейсів"
      }
      headerActions={
        <>
          <Link href="/drivers">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ArrowLeft className="w-4 h-4" />}
            >
              До водіїв
            </Button>
          </Link>
          {driver ? (
            <>
              <Button
                variant="secondary"
                leftIcon={<Plus className="w-4 h-4" />}
                onClick={() => {
                  setFieldErrors({});
                  setPayoutModalOpen(true);
                }}
              >
                Премія / Виплата / Утримання
              </Button>
              {balance && balance.balanceDueUah > 0 ? (
                <Button
                  variant="primary"
                  leftIcon={<CheckCircle2 className="w-4 h-4" />}
                  onClick={() => setSettleModalOpen(true)}
                >
                  Виплатити залишок ({formatPlainUah(balance.balanceDueUah)})
                </Button>
              ) : null}
            </>
          ) : null}
        </>
      }
    >
      {isLoading ? (
        <section className="elev-raised rounded-2xl p-5">
          <TableRowsSkeleton rows={4} />
        </section>
      ) : loadError || !driver || !balance ? (
        <section className="elev-raised rounded-2xl">
          <EmptyState
            compact
            title="Картку водія не знайдено"
            description={loadError ?? "Перевірте посилання або поверніться до списку."}
            actionLabel="Повернутися до водіїв"
            onAction={() => {
              window.location.assign("/drivers");
            }}
          />
        </section>
      ) : (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="elev-raised rounded-2xl p-4">
              <div className="text-xs text-[#5C5850]">
                Невиплачені нарахування
              </div>
              <div className="text-xl font-bold text-[#262522] mt-1 tabular-nums">
                {formatPlainUah(balance.grossUnpaidUah)}
              </div>
              <div className="text-xs text-[#7A7469] mt-0.5 tabular-nums">
                ЗП {formatPlainUah(balance.salaryUnpaidUah)} • Добові{" "}
                {formatPlainUah(balance.perDiemUnpaidUah)} • Премії{" "}
                {formatPlainUah(balance.bonusUnpaidUah)}
              </div>
            </div>

            <div className="elev-raised rounded-2xl p-4">
              <div className="text-xs text-[#5C5850]">Утримання</div>
              <div className="text-xl font-bold text-[#8A4233] mt-1 tabular-nums">
                −{formatPlainUah(balance.deductionsUah)}
              </div>
              <div className="text-xs text-[#7A7469] mt-0.5 tabular-nums">
                Зменшують залишок до виплати
              </div>
            </div>

            <div className="elev-raised rounded-2xl p-4">
              <div className="text-xs text-[#5C5850]">Залишок до виплати</div>
              <div
                data-testid="driver-balance-due"
                className={[
                  "text-2xl font-bold mt-1 tabular-nums",
                  balance.balanceDueUah > 0
                    ? "text-[#8C6230]"
                    : "text-[#355C56]",
                ].join(" ")}
              >
                {formatPlainUah(balance.balanceDueUah)}
              </div>
              <div className="text-xs text-[#5C5850] mt-0.5">
                {balance.balanceDueUah === 0
                  ? "Усі нарахування виплачено"
                  : "Очікує підтвердження виплати"}
              </div>
            </div>

            <div className="elev-raised rounded-2xl p-4">
              <div className="text-xs text-[#5C5850]">Фільтр за періодом</div>
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="date"
                  aria-label="Період від"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="ui-field rounded-xl px-2 py-1 text-xs w-full"
                />
                <input
                  type="date"
                  aria-label="Період до"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="ui-field rounded-xl px-2 py-1 text-xs w-full"
                />
              </div>
            </div>
          </section>

          <section className="elev-raised rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#DFD8CC]">
              <h2 className="text-base font-bold text-[#262522]">
                Деталізація нарахувань та виплат ({driver.payouts.length})
              </h2>
            </div>

            {driver.payouts.length === 0 ? (
              <EmptyState
                compact
                title="Нарахувань за обраний період немає"
                description="Додайте премію або проведіть рейс для нарахування зарплати."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[680px]">
                  <thead>
                    <tr className="bg-[#E8E2D7]/75 border-b border-[#DFD8CC] text-xs font-semibold text-[#5C5850]">
                      <th className="py-3 px-4">Дата</th>
                      <th className="py-3 px-4">Тип</th>
                      <th className="py-3 px-4">Коментар / Рейс</th>
                      <th className="py-3 px-4">Форма</th>
                      <th className="py-3 px-4">Статус</th>
                      <th className="py-3 px-4 text-right">Сума</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DBD0] text-xs sm:text-sm">
                    {driver.payouts.map((p) => (
                      <tr key={p.id} className="hover:bg-[#FAF7F2]/45">
                        <td className="py-3 px-4 tabular-nums">
                          {isoToUaDate(p.date)}
                        </td>
                        <td className="py-3 px-4">
                          <Badge variant={payoutBadgeVariant(p.payoutType)}>
                            {payoutTypeLabel(p.payoutType)}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-[#5C5850]">
                          <div>{p.comment ?? "—"}</div>
                          {p.trip ? (
                            <div className="text-xs text-[#7A7469] tabular-nums">
                              Рейс: {p.trip.tripNumber}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-3 px-4">{p.paymentForm}</td>
                        <td className="py-3 px-4">
                          <Badge
                            variant={
                              p.isPaid && p.payoutType !== "deduction"
                                ? "success"
                                : "warning"
                            }
                            dot
                          >
                            {p.isPaid
                              ? p.payoutType === "deduction"
                                ? "Зараховано"
                                : "Виплачено"
                              : "Очікує"}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-right font-bold tabular-nums">
                          {p.payoutType === "advance" ||
                          p.payoutType === "deduction"
                            ? `−${formatPlainUah(p.amountUah)}`
                            : formatPlainUah(p.amountUah)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="elev-raised rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#DFD8CC]">
              <h2 className="text-base font-bold text-[#262522]">
                Виконані рейси ({driver.trips.length})
              </h2>
            </div>

            {driver.trips.length === 0 ? (
              <EmptyState
                compact
                title="Рейсів водія не знайдено"
                description="Рейси з’являться тут після призначення водія в модулі «Рейси»."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[640px]">
                  <thead>
                    <tr className="bg-[#E8E2D7]/75 border-b border-[#DFD8CC] text-xs font-semibold text-[#5C5850]">
                      <th className="py-3 px-4">Рейс / Дата</th>
                      <th className="py-3 px-4">Маршрут</th>
                      <th className="py-3 px-4">Тягач</th>
                      <th className="py-3 px-4">Замовник</th>
                      <th className="py-3 px-4 text-right">Фрахт</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DBD0] text-xs sm:text-sm">
                    {driver.trips.map((t) => (
                      <tr key={t.id} className="hover:bg-[#FAF7F2]/45">
                        <td className="py-3 px-4">
                          <div className="font-bold text-[#262522] tabular-nums">
                            {t.tripNumber}
                          </div>
                          <div className="text-xs text-[#7A7469] tabular-nums">
                            {isoToUaDate(t.startDate)}
                          </div>
                        </td>
                        <td className="py-3 px-4 font-medium text-[#262522]">
                          {t.origin} → {t.destination}
                        </td>
                        <td className="py-3 px-4 text-[#5C5850]">
                          {t.vehicle.brand} • {t.vehicle.plateNumber}
                        </td>
                        <td className="py-3 px-4 text-[#5C5850]">
                          {t.counterparty.name}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold tabular-nums">
                          {formatPlainUah(t.freightAmount)}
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

      <Modal
        isOpen={payoutModalOpen}
        onClose={() => setPayoutModalOpen(false)}
        title="Премія / Виплата / Утримання"
        subtitle="Додайте нарахування або зафіксуйте виплату"
        maxWidth="md"
      >
        <form onSubmit={handleAddPayout} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Select
              label="Тип операції"
              value={payoutType}
              onChange={(e) => {
                setPayoutType(e.target.value as PayoutType);
              }}
              options={[
                { value: "bonus", label: "Премія" },
                { value: "salary", label: "Зарплата" },
                { value: "per_diem", label: "Відрядні" },
                { value: "deduction", label: "Утримання" },
              ]}
            />
            <Input
              label="Дата"
              type="date"
              required
              tabular
              value={date}
              onChange={(e) => setDate(e.target.value)}
              error={fieldErrors.date}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Сума (₴)"
              type="number"
              required
              tabular
              value={amountUah}
              onChange={(e) => setAmountUah(e.target.value)}
              error={fieldErrors.amountUah}
            />
            <Select
              label="Форма оплати"
              value={paymentForm}
              onChange={(e) => setPaymentForm(e.target.value as PaymentForm)}
              options={[
                { value: "F3", label: "Ф3 (Готівка)" },
                { value: "F2", label: "Ф2 (ФОП)" },
                { value: "F1", label: "Ф1 (Безготівка)" },
              ]}
            />
          </div>

          <Input
            label="Коментар"
            placeholder="За економію пального"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            error={fieldErrors.comment}
          />

          {payoutType !== "deduction" ? (
            <label className="flex items-center gap-2 text-xs font-medium text-[#262522] cursor-pointer">
              <input
                type="checkbox"
                checked={isPaid}
                onChange={(e) => setIsPaid(e.target.checked)}
                className="rounded border-[#C9C1B4] accent-[#355C56]"
              />
              Кошти вже виплачено на руки (відобразити у «Фінансах»)
            </label>
          ) : null}

          <div className="flex justify-end gap-3 pt-2">
            <Button
              variant="secondary"
              onClick={() => setPayoutModalOpen(false)}
            >
              Скасувати
            </Button>
            <Button type="submit" variant="primary" isLoading={isSaving}>
              Зберегти
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={settleModalOpen}
        onClose={() => setSettleModalOpen(false)}
        title="Підтвердити виплату залишку"
        subtitle={`Усі невиплачені нарахування за ${settlePeriodLabel} буде позначено як виплачені та записано у «Фінанси»`}
        maxWidth="sm"
      >
        <div className="space-y-4">
          <div className="elev-inset rounded-xl p-4 text-sm font-bold flex justify-between tabular-nums">
            <span className="text-[#5C5850]">До виплати:</span>
            <span className="text-[#355C56]">
              {balance ? formatPlainUah(balance.balanceDueUah) : "0 ₴"}
            </span>
          </div>

          <p className="text-xs text-[#7A7469] tabular-nums">
            {settleablePayouts.length > 0
              ? `Буде закрито нарахувань: ${settleablePayouts.length}${
                  settleableDeductions.length > 0
                    ? `, застосовано утримань: ${settleableDeductions.length}`
                    : ""
                }. Інші періоди залишаться боргом.`
              : "У обраному періоді невиплачених нарахувань немає."}
          </p>

          <Select
            label="Форма виплати"
            value={settleForm}
            onChange={(e) => setSettleForm(e.target.value as PaymentForm)}
            options={[
              { value: "F3", label: "Ф3 (Готівка)" },
              { value: "F2", label: "Ф2 (ФОП)" },
              { value: "F1", label: "Ф1 (Безготівка)" },
            ]}
          />

          <div className="flex justify-end gap-3">
            <Button
              variant="secondary"
              onClick={() => setSettleModalOpen(false)}
            >
              Скасувати
            </Button>
            <Button
              variant="primary"
              isLoading={isSettling}
              onClick={() => void handleSettleAll()}
            >
              Підтвердити виплату
            </Button>
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}
