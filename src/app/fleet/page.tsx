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
import { formatNumberSpaces } from "@/lib/formatters";
import type { VehicleStatus } from "@/types/models";

interface VehicleListItem {
  id: string;
  plateNumber: string;
  trailerPlateNumber: string | null;
  brand: string;
  model: string;
  year: number;
  vin: string;
  currentOdometerKm: number;
  fuelNormPer100Km: number;
  status: VehicleStatus;
  notes: string | null;
  isArchived: boolean;
  _count: {
    trips: number;
    maintenanceRecords: number;
  };
}

interface VehicleFormState {
  plateNumber: string;
  trailerPlateNumber: string;
  brand: string;
  model: string;
  year: string;
  vin: string;
  currentOdometerKm: string;
  fuelNormPer100Km: string;
  status: VehicleStatus;
  notes: string;
}

const EMPTY_FORM: VehicleFormState = {
  plateNumber: "",
  trailerPlateNumber: "",
  brand: "",
  model: "",
  year: "2020",
  vin: "",
  currentOdometerKm: "0",
  fuelNormPer100Km: "32",
  status: "active",
  notes: "",
};

function vehicleStatusLabel(status: VehicleStatus): string {
  if (status === "in_trip") return "У рейсі";
  if (status === "maintenance") return "На ТО / ремонті";
  return "Готовий до рейсу";
}

function vehicleStatusVariant(status: VehicleStatus): BadgeVariant {
  if (status === "in_trip") return "f1";
  if (status === "maintenance") return "warning";
  return "success";
}

export default function FleetPage() {
  const { showToast } = useToast();

  const [vehicles, setVehicles] = useState<VehicleListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | VehicleStatus>("ALL");
  const [includeArchived, setIncludeArchived] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<VehicleListItem | null>(
    null
  );
  const [form, setForm] = useState<VehicleFormState>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<VehicleListItem | null>(
    null
  );
  const [isDeleting, setIsDeleting] = useState(false);

  const requestIdRef = useRef(0);

  // Відповіді на два запити можуть дійти не в порядку видання (перерахунок
  // після архівації та перемикання «Показувати архівні»), тому список
  // приймає лише відповідь найсвіжшого запиту.
  const fetchVehicles = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams();
      if (includeArchived) params.set("includeArchived", "true");
      const res = await fetch(`/api/vehicles?${params.toString()}`);
      if (!res.ok) {
        throw new Error("Помилка завантаження списку ТЗ");
      }
      const data = (await res.json()) as { vehicles: VehicleListItem[] };
      if (requestId === requestIdRef.current) setVehicles(data.vehicles);
    } catch {
      if (requestId === requestIdRef.current) {
        setLoadError("Не вдалося завантажити дані автопарку. Спробуйте ще раз.");
      }
    } finally {
      if (requestId === requestIdRef.current) setIsLoading(false);
    }
  }, [includeArchived]);

  useEffect(() => {
    void fetchVehicles();
  }, [fetchVehicles]);

  const filteredVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (statusFilter !== "ALL" && v.status !== statusFilter) return false;
      if (
        q &&
        !`${v.plateNumber} ${v.trailerPlateNumber ?? ""} ${v.brand} ${v.model} ${v.vin}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [vehicles, statusFilter, searchQuery]);

  function openCreateModal() {
    setEditingVehicle(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setModalOpen(true);
  }

  function openEditModal(vehicle: VehicleListItem) {
    setEditingVehicle(vehicle);
    setForm({
      plateNumber: vehicle.plateNumber,
      trailerPlateNumber: vehicle.trailerPlateNumber ?? "",
      brand: vehicle.brand,
      model: vehicle.model,
      year: String(vehicle.year),
      vin: vehicle.vin,
      currentOdometerKm: String(vehicle.currentOdometerKm),
      fuelNormPer100Km: String(vehicle.fuelNormPer100Km),
      status: vehicle.status,
      notes: vehicle.notes ?? "",
    });
    setFieldErrors({});
    setModalOpen(true);
  }

  async function handleSaveVehicle(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clientErrors: Record<string, string> = {};
    const vinClean = form.vin.trim().toUpperCase();
    if (vinClean.length !== 17) {
      clientErrors.vin = "VIN-код має складатися рівно з 17 символів";
    }
    if (!form.plateNumber.trim()) {
      clientErrors.plateNumber = "Вкажіть державний номер ТЗ";
    }
    if (!form.brand.trim()) {
      clientErrors.brand = "Вкажіть марку ТЗ";
    }
    if (!form.model.trim()) {
      clientErrors.model = "Вкажіть модель ТЗ";
    }

    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setIsSaving(true);
    setFieldErrors({});

    try {
      const payload = {
        plateNumber: form.plateNumber,
        trailerPlateNumber: form.trailerPlateNumber || null,
        brand: form.brand,
        model: form.model,
        year: Number(form.year),
        vin: vinClean,
        currentOdometerKm: Number(form.currentOdometerKm),
        fuelNormPer100Km: Number(form.fuelNormPer100Km),
        status: form.status,
        notes: form.notes || null,
      };

      const url = editingVehicle
        ? `/api/vehicles/${editingVehicle.id}`
        : "/api/vehicles";
      const method = editingVehicle ? "PATCH" : "POST";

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
        editingVehicle
          ? `Дані ТЗ ${payload.plateNumber.toUpperCase()} оновлено`
          : `Транспортний засіб ${payload.plateNumber.toUpperCase()} додано`,
        "success"
      );
      await fetchVehicles();
    } catch {
      showToast("Не вдалося зберегти транспортний засіб", "error");
    } finally {
      setIsSaving(false);
    }
  }

  async function handleConfirmDeleteOrArchive() {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const res = await fetch(`/api/vehicles/${deleteTarget.id}`, {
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
          ? (data.message ?? "ТЗ переведено в архів")
          : `ТЗ ${deleteTarget.plateNumber} видалено`,
        data.archived ? "warning" : "success"
      );
      await fetchVehicles();
    } catch {
      showToast("Помилка при видаленні / архівуванні ТЗ", "error");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <AppShell
      title="Модуль «Парк»"
      subtitle="Облік тягачів, пробігів, норм пального та історії ремонтів"
      headerActions={
        <Button
          variant="primary"
          leftIcon={<Plus className="w-4 h-4" />}
          onClick={openCreateModal}
        >
          Додати ТЗ
        </Button>
      }
    >
      <section className="elev-raised rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="elev-inset p-1 rounded-full flex flex-wrap items-center gap-1 text-xs">
          {(
            [
              { key: "ALL", label: "Усі" },
              { key: "active", label: "Готові" },
              { key: "in_trip", label: "У рейсі" },
              { key: "maintenance", label: "На ТО / ремонті" },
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
              placeholder="Пошук номера, марки, VIN..."
              aria-label="Пошук ТЗ"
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
            onAction={() => void fetchVehicles()}
          />
        ) : filteredVehicles.length === 0 ? (
          <EmptyState
            compact
            title="Транспортних засобів не знайдено"
            description="Змініть параметри пошуку або додайте перший тягач до автопарку."
            actionLabel={
              searchQuery || statusFilter !== "ALL"
                ? "Скинути фільтри"
                : "+ Додати ТЗ"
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
                  <th className="py-3 px-4">Держномер</th>
                  <th className="py-3 px-4">Марка / Модель</th>
                  <th className="py-3 px-4">VIN-код</th>
                  <th className="py-3 px-4 text-right">Одометр / Норма</th>
                  <th className="py-3 px-4">Стан</th>
                  <th className="py-3 px-4 text-right">Рейсів</th>
                  <th className="py-3 px-4 text-right">Дії</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2DBD0] text-xs sm:text-sm">
                {filteredVehicles.map((v) => (
                  <tr key={v.id} className="hover:bg-[#FAF7F2]/45 transition">
                    <td className="py-3.5 px-4 align-top">
                      <Link
                        href={`/fleet/${v.id}`}
                        className="font-bold text-[#355C56] hover:underline tabular-nums"
                      >
                        {v.plateNumber}
                      </Link>
                      {v.trailerPlateNumber ? (
                        <div className="text-xs text-[#7A7469] tabular-nums">
                          Причіп: {v.trailerPlateNumber}
                        </div>
                      ) : null}
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <div className="font-semibold text-[#262522]">
                        {v.brand} {v.model}
                      </div>
                      <div className="text-xs text-[#5C5850] tabular-nums">
                        {v.year} р.в.
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top font-mono text-xs text-[#5C5850]">
                      {v.vin}
                    </td>
                    <td className="py-3.5 px-4 align-top text-right tabular-nums">
                      <div className="font-semibold text-[#262522]">
                        {formatNumberSpaces(v.currentOdometerKm)} км
                      </div>
                      <div className="text-xs text-[#5C5850]">
                        {v.fuelNormPer100Km} л / 100 км
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top">
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant={vehicleStatusVariant(v.status)} dot>
                          {vehicleStatusLabel(v.status)}
                        </Badge>
                        {v.isArchived ? (
                          <Badge variant="archived">Архів</Badge>
                        ) : null}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 align-top text-right tabular-nums font-medium text-[#262522]">
                      {v._count.trips}
                    </td>
                    <td className="py-3.5 px-4 align-top text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          href={`/fleet/${v.id}`}
                          className="px-2.5 py-1 rounded-xl text-xs font-medium text-[#355C56] hover:bg-black/5 transition"
                        >
                          Картка
                        </Link>
                        <button
                          type="button"
                          onClick={() => openEditModal(v)}
                          aria-label={`Редагувати ${v.plateNumber}`}
                          className="p-1.5 rounded-xl text-[#5C5850] hover:text-[#262522] hover:bg-black/5 transition cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {!v.isArchived ? (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(v)}
                            aria-label={`Видалити ${v.plateNumber}`}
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
          editingVehicle
            ? `Редагувати ТЗ ${editingVehicle.plateNumber}`
            : "Додати транспортний засіб"
        }
        subtitle="Держномер та 17-символьний VIN-код мають бути унікальними"
        maxWidth="lg"
      >
        <form onSubmit={handleSaveVehicle} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Держномер тягача"
              required
              placeholder="AA 4821 KO"
              value={form.plateNumber}
              onChange={(e) =>
                setForm((p) => ({ ...p, plateNumber: e.target.value }))
              }
              error={fieldErrors.plateNumber}
            />
            <Input
              label="Держномер причепа"
              placeholder="AA 9104 XT"
              value={form.trailerPlateNumber}
              onChange={(e) =>
                setForm((p) => ({ ...p, trailerPlateNumber: e.target.value }))
              }
              error={fieldErrors.trailerPlateNumber}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Input
              label="Марка"
              required
              placeholder="DAF"
              value={form.brand}
              onChange={(e) =>
                setForm((p) => ({ ...p, brand: e.target.value }))
              }
              error={fieldErrors.brand}
            />
            <Input
              label="Модель"
              required
              placeholder="XF 105.460"
              value={form.model}
              onChange={(e) =>
                setForm((p) => ({ ...p, model: e.target.value }))
              }
              error={fieldErrors.model}
            />
            <Input
              label="Рік випуску"
              type="number"
              required
              tabular
              value={form.year}
              onChange={(e) =>
                setForm((p) => ({ ...p, year: e.target.value }))
              }
              error={fieldErrors.year}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Input
              label="VIN-код (17 символів)"
              required
              placeholder="XLRTE47MS0E948215"
              value={form.vin}
              onChange={(e) =>
                setForm((p) => ({ ...p, vin: e.target.value }))
              }
              error={fieldErrors.vin}
            />
            <Input
              label="Поточний пробіг (км)"
              type="number"
              required
              tabular
              value={form.currentOdometerKm}
              onChange={(e) =>
                setForm((p) => ({ ...p, currentOdometerKm: e.target.value }))
              }
              error={fieldErrors.currentOdometerKm}
            />
            <Input
              label="Норма ПММ (л / 100 км)"
              type="number"
              step="0.1"
              required
              tabular
              value={form.fuelNormPer100Km}
              onChange={(e) =>
                setForm((p) => ({ ...p, fuelNormPer100Km: e.target.value }))
              }
              error={fieldErrors.fuelNormPer100Km}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Select
              label="Статус ТЗ"
              value={form.status}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  status: e.target.value as VehicleStatus,
                }))
              }
              options={[
                { value: "active", label: "Готовий до рейсу" },
                { value: "in_trip", label: "У рейсі" },
                { value: "maintenance", label: "На ТО / ремонті" },
              ]}
            />
            <Input
              label="Примітки"
              placeholder="Планове ТО, страховка..."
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
              Зберегти ТЗ
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={
          deleteTarget &&
          (deleteTarget._count.trips > 0 ||
            deleteTarget._count.maintenanceRecords > 0)
            ? "Переведення ТЗ в архів"
            : "Видалення транспортного засобу"
        }
        maxWidth="sm"
      >
        {deleteTarget ? (
          <div className="space-y-4">
            {deleteTarget._count.trips > 0 ||
            deleteTarget._count.maintenanceRecords > 0 ? (
              <div className="elev-inset rounded-xl p-4 flex items-start gap-3 text-xs text-[#262522] leading-relaxed">
                <Archive className="w-5 h-5 text-[#8C6230] shrink-0 mt-0.5" />
                <div>
                  Автомобіль має{" "}
                  <strong>{deleteTarget._count.trips} рейсів</strong> в історії.
                  Замість видалення його буде переведено в архів, щоб зберегти
                  фінансову історію.
                </div>
              </div>
            ) : (
              <p className="text-sm text-[#5C5850]">
                Видалити транспортний засіб{" "}
                <strong className="text-[#262522]">
                  {deleteTarget.plateNumber}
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
                  deleteTarget._count.maintenanceRecords > 0
                    ? "primary"
                    : "danger"
                }
                isLoading={isDeleting}
                onClick={() => void handleConfirmDeleteOrArchive()}
              >
                {deleteTarget._count.trips > 0 ||
                deleteTarget._count.maintenanceRecords > 0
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
