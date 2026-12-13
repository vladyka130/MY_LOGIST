"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { Archive, Edit3, Plus, Search, Trash2 } from "lucide-react";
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
import { formatPlainUah } from "@/lib/formatters";
import type { DriverStatus, SalaryScheme } from "@/types/models";

interface VehicleOption {
  id: string;
  plateNumber: string;
  brand: string;
  model: string;
}

interface DriverListItem {
  id: string;
  fullName: string;
  phone: string;
  address: string | null;
  defaultVehicleId: string | null;
  defaultVehicle: VehicleOption | null;
  salaryScheme: SalaryScheme;
  salaryRate: number;
  perDiemRateUah: number;
  status: DriverStatus;
  notes: string | null;
  isArchived: boolean;
  _count: {
    trips: number;
    payouts: number;
  };
  balanceDueUah: number;
}

interface DriverFormState {
  fullName: string;
  phone: string;
  address: string;
  defaultVehicleId: string;
  salaryScheme: SalaryScheme;
  salaryRate: string;
  perDiemRateUah: string;
  status: DriverStatus;
  notes: string;
}

const EMPTY_FORM: DriverFormState = {
  fullName: "",
  phone: "",
  address: "",
  defaultVehicleId: "",
  salaryScheme: "percent_freight",
  salaryRate: "12",
  perDiemRateUah: "500",
  status: "available",
  notes: "",
};

function driverStatusLabel(status: DriverStatus): string {
  if (status === "in_trip") return "У рейсі";
  if (status === "vacation") return "Відпустка";
  return "Вільний";
}

function driverStatusVariant(status: DriverStatus): BadgeVariant {
  if (status === "in_trip") return "f1";
  if (status === "vacation") return "warning";
  return "success";
}

function salarySchemeLabel(scheme: SalaryScheme, rate: number): string {
  if (scheme === "per_km") return `${rate} ₴/км`;
  if (scheme === "fixed_trip") return `${formatPlainUah(rate)} / рейс`;
  return `${rate}% від фрахту`;
}

export default function DriversPage() {
  const { showToast } = useToast();

  const [drivers, setDrivers] = useState<DriverListItem[]>([]);
  const [vehicles, setVehicles] = useState<VehicleOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | DriverStatus>("ALL");
  const [includeArchived, setIncludeArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingDriver, setEditingDriver] = useState<DriverListItem | null>(
    null
  );
  const [form, setForm] = useState<DriverFormState>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<DriverListItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const requestIdRef = useRef(0);

  // Відповіді можуть дійти не в порядку видання (перерахунок після архівації та
  // перемикання «Показувати архівних»), тому список приймає лише найсвіжіший запит.
  const fetchDrivers = useCallback(async () => {
    requestIdRef.current += 1;
    const requestId = requestIdRef.current;
    setIsLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams();
      if (includeArchived) params.set("includeArchived", "true");
      const res = await fetch(`/api/drivers?${params.toString()}`);
      if (!res.ok) {
        throw new Error("Помилка завантаження");
      }
      const data = (await res.json()) as {
        drivers: DriverListItem[];
        vehicles: VehicleOption[];
      };
      if (requestId === requestIdRef.current) {
        setDrivers(data.drivers);
        setVehicles(data.vehicles);
      }
    } catch {
      if (requestId === requestIdRef.current) {
        setLoadError("Не вдалося завантажити список водіїв. Спробуйте ще раз.");
      }
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  }, [includeArchived]);

  useEffect(() => {
    void fetchDrivers();
  }, [fetchDrivers]);

  const filteredDrivers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return drivers.filter((d) => {
      if (statusFilter !== "ALL" && d.status !== statusFilter) return false;
      if (
        q &&
        !`${d.fullName} ${d.phone} ${d.defaultVehicle?.plateNumber ?? ""}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [drivers, statusFilter, searchQuery]);

  function openCreateModal() {
    setEditingDriver(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setModalOpen(true);
  }

  function openEditModal(driver: DriverListItem) {
    setEditingDriver(driver);
    setForm({
      fullName: driver.fullName,
      phone: driver.phone,
      address: driver.address ?? "",
      defaultVehicleId: driver.defaultVehicleId ?? "",
      salaryScheme: driver.salaryScheme,
      salaryRate: String(driver.salaryRate),
      perDiemRateUah: String(driver.perDiemRateUah),
      status: driver.status,
      notes: driver.notes ?? "",
    });
    setFieldErrors({});
    setModalOpen(true);
  }

  async function handleSaveDriver(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setFieldErrors({});

    try {
      const payload = {
        fullName: form.fullName,
        phone: form.phone,
        address: form.address || null,
        defaultVehicleId: form.defaultVehicleId || null,
        salaryScheme: form.salaryScheme,
        salaryRate: Number(form.salaryRate),
        perDiemRateUah: Number(form.perDiemRateUah),
        status: form.status,
        notes: form.notes || null,
      };

      const url = editingDriver
        ? `/api/drivers/${editingDriver.id}`
        : "/api/drivers";
      const method = editingDriver ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        fieldErrors?: Record<string, string>;
      };

      if (!res.ok) {
        setFieldErrors(data.fieldErrors ?? { form: data.error ?? "Помилка" });
        if (data.error && !data.fieldErrors) {
          showToast(data.error, "error");
        }
        return;
      }

      setModalOpen(false);
      showToast(
        editingDriver
          ? `Дані водія ${form.fullName} оновлено`
          : `Водія ${form.fullName} додано`,
        "success"
      );
      await fetchDrivers();
    } catch {
      showToast("Не вдалося зберегти водія", "error");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleConfirmDeleteOrArchive() {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/drivers/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as {
        archived?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        showToast(data.error ?? "Не вдалося виконати дію", "error");
        return;
      }
      setDeleteTarget(null);
      showToast(
        data.archived
          ? (data.message ?? "Водія переведено в архів")
          : `Водія ${deleteTarget.fullName} видалено`,
        data.archived ? "warning" : "success"
      );
      await fetchDrivers();
    } catch {
      showToast("Помилка при видаленні / архівуванні водія", "error");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <AppShell
      title="Модуль «Водії»"
      subtitle="База водіїв, схеми нарахування ЗП, відрядні та баланс до виплати"
      headerActions={
        <Button
          variant="primary"
          leftIcon={<Plus className="w-4 h-4" />}
          onClick={openCreateModal}
        >
          Додати водія
        </Button>
      }
    >
      <section className="elev-raised rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="elev-inset p-1 rounded-full flex flex-wrap items-center gap-1 text-xs">
          {(
            [
              { key: "ALL", label: "Усі" },
              { key: "available", label: "Вільні" },
              { key: "in_trip", label: "У рейсі" },
              { key: "vacation", label: "Відпустка" },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setStatusFilter(item.key)}
              className={[
                "px-3 py-1 rounded-full transition cursor-pointer",
                statusFilter === item.key
                  ? "font-semibold ui-btn-primary"
                  : "font-medium text-[#5C5850] hover:text-[#262522]",
              ].join(" ")}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          <label className="flex items-center gap-2 text-xs font-medium text-[#5C5850] cursor-pointer">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="rounded border-[#C9C1B4] accent-[#355C56]"
            />
            Показувати архівні
          </label>

          <div className="w-full sm:w-64">
            <Input
              pill
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Пошук ПІБ, телефону, тягача..."
              aria-label="Пошук водіїв"
              leftIcon={<Search className="w-4 h-4" />}
            />
          </div>
        </div>
      </section>

      <section className="elev-raised rounded-2xl overflow-hidden">
        {isLoading ? (
          <div className="p-5">
            <TableRowsSkeleton rows={4} />
          </div>
        ) : loadError ? (
          <EmptyState
            compact
            title="Помилка завантаження"
            description={loadError}
            actionLabel="Повторити спробу"
            onAction={() => void fetchDrivers()}
          />
        ) : filteredDrivers.length === 0 ? (
          <EmptyState
            compact
            title="Водіїв не знайдено"
            description="Змініть фільтри пошуку або додайте нового водія до автопарку."
            actionLabel={
              searchQuery || statusFilter !== "ALL"
                ? "Скинути фільтри"
                : "+ Додати водія"
            }
            onAction={() => {
              if (searchQuery || statusFilter !== "ALL") {
                setSearchQuery("");
                setStatusFilter("ALL");
              } else {
                openCreateModal();
              }
            }}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-[#E8E2D7]/75 border-b border-[#DFD8CC] text-xs font-semibold text-[#5C5850]">
                  <th className="py-3 px-4">Водій / Телефон</th>
                  <th className="py-3 px-4">Закріплене ТЗ</th>
                  <th className="py-3 px-4">Схема ЗП / Добові</th>
                  <th className="py-3 px-4">Стан</th>
                  <th className="py-3 px-4 text-right">Рейсів</th>
                  <th className="py-3 px-4 text-right">До виплати</th>
                  <th className="py-3 px-4 text-right">Дії</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DBD0] text-xs sm:text-sm">
                {filteredDrivers.map((d) => (
                  <tr key={d.id} className="hover:bg-[#FAF7F2]/45 transition">
                    <td className="py-3.5 px-4 align-top">
                      <Link
                        href={`/drivers/${d.id}`}
                        className="font-bold text-[#355C56] hover:underline"
                      >
                        {d.fullName}
                      </Link>
                      <div className="text-xs text-[#5C5850] tabular-nums">
                        {d.phone}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      {d.defaultVehicle ? (
                        <div>
                          <div className="font-medium text-[#262522] tabular-nums">
                            {d.defaultVehicle.plateNumber}
                          </div>
                          <div className="text-xs text-[#7A7469]">
                            {d.defaultVehicle.brand} {d.defaultVehicle.model}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-[#7A7469]">
                          Не закріплено
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 align-top tabular-nums">
                      <div className="font-medium text-[#262522]">
                        {salarySchemeLabel(d.salaryScheme, d.salaryRate)}
                      </div>
                      <div className="text-xs text-[#5C5850]">
                        Добові: {formatPlainUah(d.perDiemRateUah)}/день
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant={driverStatusVariant(d.status)} dot>
                          {driverStatusLabel(d.status)}
                        </Badge>
                        {d.isArchived ? (
                          <Badge variant="archived">Архів</Badge>
                        ) : null}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top text-right tabular-nums font-medium">
                      {d._count.trips}
                    </td>
                    <td
                      className={[
                        "py-3.5 px-4 align-top text-right font-bold tabular-nums",
                        d.balanceDueUah > 0
                          ? "text-[#8C6230]"
                          : "text-[#355C56]",
                      ].join(" ")}
                    >
                      {formatPlainUah(d.balanceDueUah)}
                    </td>
                    <td className="py-3.5 px-4 align-top text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/drivers/${d.id}`}
                          className="px-2.5 py-1 rounded-xl text-xs font-medium text-[#355C56] hover:bg-black/5 transition"
                        >
                          Картка
                        </Link>
                        <button
                          type="button"
                          onClick={() => openEditModal(d)}
                          aria-label={`Редагувати ${d.fullName}`}
                          className="p-1.5 rounded-xl text-[#5C5850] hover:text-[#262522] hover:bg-black/5 transition cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {!d.isArchived ? (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(d)}
                            aria-label={`Видалити ${d.fullName}`}
                            className="p-1.5 rounded-xl text-[#8A4233] hover:bg-[#A67562]/15 transition cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingDriver
            ? `Редагувати водія: ${editingDriver.fullName}`
            : "Додати водія"
        }
        subtitle="Вкажіть контакти, схему нарахування зарплати та добових"
        maxWidth="lg"
      >
        <form onSubmit={handleSaveDriver} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="ПІБ водія"
              required
              placeholder="Коваленко Сергій Петрович"
              value={form.fullName}
              onChange={(e) =>
                setForm((p) => ({ ...p, fullName: e.target.value }))
              }
              error={fieldErrors.fullName}
            />
            <Input
              label="Телефон"
              required
              placeholder="+380674512289"
              value={form.phone}
              onChange={(e) =>
                setForm((p) => ({ ...p, phone: e.target.value }))
              }
              error={fieldErrors.phone}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Адреса проживання"
              placeholder="м. Вінниця, вул. Келецька, 45"
              value={form.address}
              onChange={(e) =>
                setForm((p) => ({ ...p, address: e.target.value }))
              }
              error={fieldErrors.address}
            />
            <Select
              label="Закріплений тягач"
              value={form.defaultVehicleId}
              onChange={(e) =>
                setForm((p) => ({ ...p, defaultVehicleId: e.target.value }))
              }
              options={[
                { value: "", label: "Без закріпленого авто" },
                ...vehicles.map((v) => ({
                  value: v.id,
                  label: `${v.plateNumber} (${v.brand} ${v.model})`,
                })),
              ]}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Select
              label="Схема ЗП"
              value={form.salaryScheme}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  salaryScheme: e.target.value as SalaryScheme,
                }))
              }
              options={[
                { value: "percent_freight", label: "% від фрахту" },
                { value: "per_km", label: "За кілометр (₴/км)" },
                { value: "fixed_trip", label: "Фіксована ставка / рейс" },
              ]}
            />
            <Input
              label={
                form.salaryScheme === "percent_freight"
                  ? "Ставка ЗП (% від фрахту)"
                  : form.salaryScheme === "per_km"
                    ? "Ставка ЗП (₴ / км)"
                    : "Фіксована ставка (₴ / рейс)"
              }
              type="number"
              step={form.salaryScheme === "fixed_trip" ? "50" : "0.5"}
              min={0}
              max={form.salaryScheme === "percent_freight" ? 100 : undefined}
              required
              tabular
              value={form.salaryRate}
              onChange={(e) =>
                setForm((p) => ({ ...p, salaryRate: e.target.value }))
              }
              helperText={
                form.salaryScheme === "percent_freight"
                  ? "За замовчуванням підставляється у нові рейси"
                  : form.salaryScheme === "per_km"
                    ? "Нарахування за кілометр пробігу"
                    : "Фіксована сума у гривнях за рейс"
              }
              error={fieldErrors.salaryRate}
            />
            <Input
              label="Добові (₴ / день)"
              type="number"
              required
              tabular
              value={form.perDiemRateUah}
              onChange={(e) =>
                setForm((p) => ({ ...p, perDiemRateUah: e.target.value }))
              }
              error={fieldErrors.perDiemRateUah}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
            <div className="elev-inset rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#262522]">
                  Статус водія
                </span>
                <Badge
                  variant={driverStatusVariant(
                    editingDriver?.status === "in_trip"
                      ? "in_trip"
                      : form.status === "vacation"
                        ? "vacation"
                        : "available"
                  )}
                  dot
                >
                  {driverStatusLabel(
                    editingDriver?.status === "in_trip"
                      ? "in_trip"
                      : form.status === "vacation"
                        ? "vacation"
                        : "available"
                  )}
                </Badge>
              </div>
              <p className="text-[11px] text-[#5C5850]">
                Статус «У рейсі» / «Вільний» визначається автоматично за
                активними рейсами.
              </p>
              <label className="flex items-center gap-2 text-xs font-medium text-[#262522] cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={form.status === "vacation"}
                  disabled={editingDriver?.status === "in_trip"}
                  onChange={(e) =>
                    setForm((p) => ({
                      ...p,
                      status: e.target.checked ? "vacation" : "available",
                    }))
                  }
                  className="rounded border-[#C9C1B4] accent-[#355C56]"
                />
                Водій у відпустці
              </label>
            </div>

            <Input
              label="Примітки"
              placeholder="Категорії C, CE, ADR"
              value={form.notes}
              onChange={(e) =>
                setForm((p) => ({ ...p, notes: e.target.value }))
              }
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Скасувати
            </Button>
            <Button type="submit" variant="primary" isLoading={isSaving}>
              Зберегти водія
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={
          deleteTarget &&
          (deleteTarget._count.trips > 0 || deleteTarget._count.payouts > 0)
            ? "Переведення водія в архів"
            : "Видалення водія"
        }
        maxWidth="sm"
      >
        {deleteTarget ? (
          <div className="space-y-4">
            {deleteTarget._count.trips > 0 ||
            deleteTarget._count.payouts > 0 ? (
              <div className="elev-inset rounded-xl p-4 flex items-start gap-3 text-xs text-[#262522] leading-relaxed">
                <Archive className="w-5 h-5 text-[#8C6230] shrink-0 mt-0.5" />
                <div>
                  Водій має{" "}
                  <strong>{deleteTarget._count.trips} рейсів</strong> в історії.
                  Замість видалення його буде переведено в архів.
                </div>
              </div>
            ) : (
              <p className="text-sm text-[#5C5850]">
                Видалити водія{" "}
                <strong className="text-[#262522]">
                  {deleteTarget.fullName}
                </strong>{" "}
                остаточно?
              </p>
            )}

            <div className="flex justify-end gap-3">
              <Button
                variant="secondary"
                onClick={() => setDeleteTarget(null)}
              >
                Скасувати
              </Button>
              <Button
                variant={
                  deleteTarget._count.trips > 0 ||
                  deleteTarget._count.payouts > 0
                    ? "primary"
                    : "danger"
                }
                isLoading={isDeleting}
                onClick={() => void handleConfirmDeleteOrArchive()}
              >
                {deleteTarget._count.trips > 0 ||
                deleteTarget._count.payouts > 0
                  ? "Перевести в архів"
                  : "Видалити"}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </AppShell>
  );
}
