"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, notFound } from "next/navigation";
import { ArrowLeft, Wrench } from "lucide-react";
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
import {
  formatNumberSpaces,
  formatPlainUah,
  isoToUaDate,
} from "@/lib/formatters";
import {
  vehicleStatusLabel,
  vehicleStatusVariant,
} from "@/lib/vehicle-labels";
import type {
  MaintenanceType,
  PaymentForm,
  VehicleStatus,
} from "@/types/models";

interface MaintenanceItem {
  id: string;
  date: string;
  serviceType: MaintenanceType;
  description: string;
  serviceStationName: string | null;
  odometerKm: number;
  partsCostUah: number;
  laborCostUah: number;
  totalCostUah: number;
  paymentForm: PaymentForm;
}

interface VehicleTripItem {
  id: string;
  tripNumber: string;
  origin: string;
  destination: string;
  startDate: string;
  freightAmount: number;
  paymentForm: PaymentForm;
  driver: { id: string; fullName: string };
  counterparty: { id: string; name: string };
}

interface VehicleDetail {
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
  maintenanceRecords: MaintenanceItem[];
  trips: VehicleTripItem[];
}

function serviceTypeLabel(type: MaintenanceType): string {
  if (type === "planned_to") return "Планове ТО";
  if (type === "parts_purchase") return "Запчастини";
  if (type === "tires") return "Шиномонтаж";
  return "Ремонт";
}

function paymentFormBadgeVariant(form: PaymentForm): BadgeVariant {
  if (form === "F1") return "f1";
  if (form === "F2") return "f2";
  return "f3";
}

export default function VehicleDetailPage() {
  const params = useParams<{ id: string }>();
  const vehicleId = params.id;
  const { showToast } = useToast();

  const [vehicle, setVehicle] = useState<VehicleDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isMissing, setIsMissing] = useState(false);

  const [maintModalOpen, setMaintModalOpen] = useState(false);
  const [date, setDate] = useState(() => isoDateTodayKyiv());
  const [serviceType, setServiceType] = useState<MaintenanceType>("planned_to");
  const [description, setDescription] = useState("");
  const [serviceStationName, setServiceStationName] = useState("");
  const [odometerKm, setOdometerKm] = useState("0");
  const [partsCostUah, setPartsCostUah] = useState("0");
  const [laborCostUah, setLaborCostUah] = useState("0");
  const [paymentForm, setPaymentForm] = useState<PaymentForm>("F3");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);

  const fetchVehicle = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    let res: Response;
    try {
      res = await fetch(`/api/vehicles/${vehicleId}`);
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
      setLoadError(
        "Не вдалося завантажити картку транспортного засобу. Спробуйте ще раз.",
      );
      setIsLoading(false);
      return;
    }
    const data = (await res.json()) as { vehicle: VehicleDetail };
    setVehicle(data.vehicle);
    setOdometerKm(String(data.vehicle.currentOdometerKm));
    setIsLoading(false);
  }, [vehicleId]);

  useEffect(() => {
    void fetchVehicle();
  }, [fetchVehicle]);

  const totalPreview =
    (Number(partsCostUah) || 0) + (Number(laborCostUah) || 0);

  async function handleSaveMaintenance(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setFieldErrors({});

    try {
      const res = await fetch(`/api/vehicles/${vehicleId}/maintenance`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          serviceType,
          description,
          serviceStationName: serviceStationName || null,
          odometerKm: Number(odometerKm),
          partsCostUah: Number(partsCostUah),
          laborCostUah: Number(laborCostUah),
          paymentForm,
        }),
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

      setMaintModalOpen(false);
      setDescription("");
      setServiceStationName("");
      setPartsCostUah("0");
      setLaborCostUah("0");
      showToast(
        `Ремонт / ТО (${formatPlainUah(totalPreview)}) збережено та відображено у фінансах`,
        "success"
      );
      await fetchVehicle();
    } catch {
      showToast("Помилка при збереженні запису ремонту", "error");
    } finally {
      setIsSaving(false);
    }
  }

  // notFound() має викликатися під час рендеру, а не в async-функції:
  // інакше помилка стає unhandled rejection і 404-сторінка не показується.
  if (isMissing) {
    notFound();
  }

  return (
    <AppShell
      title={
        vehicle
          ? `${vehicle.brand} ${vehicle.model} • ${vehicle.plateNumber}`
          : "Картка транспортного засобу"
      }
      subtitle="Технічний паспорт, журнал ремонтів / ТО та історія рейсів"
      headerActions={
        <>
          <Link href="/fleet">
            <Button
              variant="secondary"
              size="sm"
              leftIcon={<ArrowLeft className="w-4 h-4" />}
            >
              До парку
            </Button>
          </Link>
          {vehicle ? (
            <Button
              variant="primary"
              leftIcon={<Wrench className="w-4 h-4" />}
              onClick={() => {
                setFieldErrors({});
                setMaintModalOpen(true);
              }}
            >
              Додати ремонт / ТО
            </Button>
          ) : null}
        </>
      }
    >
      {isLoading ? (
        <section className="elev-raised rounded-2xl p-5">
          <TableRowsSkeleton rows={4} />
        </section>
      ) : loadError || !vehicle ? (
        <section className="elev-raised rounded-2xl">
          <EmptyState
            compact
            title="Картку ТЗ не знайдено"
            description={loadError ?? "Перевірте посилання або поверніться до списку."}
            actionLabel="Повернутися до парку"
            onAction={() => {
              window.location.assign("/fleet");
            }}
          />
        </section>
      ) : (
        <>
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="elev-raised rounded-2xl p-4">
              <div className="text-xs text-[#5C5850]">Держномер / Причіп</div>
              <div className="text-lg font-bold text-[#262522] mt-1 tabular-nums">
                {vehicle.plateNumber}
              </div>
              <div className="text-xs text-[#7A7469] mt-0.5 tabular-nums">
                {vehicle.trailerPlateNumber ?? "Без причепа"}
              </div>
            </div>

            <div className="elev-raised rounded-2xl p-4">
              <div className="text-xs text-[#5C5850]">VIN-код / Рік</div>
              <div className="text-sm font-mono font-bold text-[#262522] mt-1">
                {vehicle.vin}
              </div>
              <div className="text-xs text-[#7A7469] mt-0.5 tabular-nums">
                {vehicle.year} р.в.
              </div>
            </div>

            <div className="elev-raised rounded-2xl p-4">
              <div className="text-xs text-[#5C5850]">Поточний одометр</div>
              <div className="text-lg font-bold text-[#262522] mt-1 tabular-nums">
                {formatNumberSpaces(vehicle.currentOdometerKm)} км
              </div>
              <div className="text-xs text-[#7A7469] mt-0.5 tabular-nums">
                Норма ПММ: {vehicle.fuelNormPer100Km} л / 100 км
              </div>
            </div>

            <div className="elev-raised rounded-2xl p-4">
              <div className="text-xs text-[#5C5850]">Статус та примітки</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Badge variant={vehicleStatusVariant(vehicle.status)} dot>
                  {vehicleStatusLabel(vehicle.status)}
                </Badge>
                {vehicle.isArchived ? (
                  <Badge variant="archived">Архів</Badge>
                ) : null}
              </div>
              <div className="text-xs text-[#5C5850] mt-1.5 truncate">
                {vehicle.notes ?? "Примітки відсутні"}
              </div>
            </div>
          </section>

          <section className="elev-raised rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#DFD8CC] flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#262522]">
                  Журнал ремонтів та ТО
                </h2>
                <p className="text-xs text-[#5C5850]">
                  Кожен запис автоматично формує витрату в модулі «Фінанси»
                </p>
              </div>
            </div>

            {vehicle.maintenanceRecords.length === 0 ? (
              <EmptyState
                compact
                title="Записів ремонтів або ТО ще немає"
                description="Додайте перше обслуговування, щоб контролювати витрати на авто."
                actionLabel="+ Додати ремонт / ТО"
                onAction={() => setMaintModalOpen(true)}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[700px]">
                  <thead>
                    <tr className="bg-[#E8E2D7]/75 border-b border-[#DFD8CC] text-xs font-semibold text-[#5C5850]">
                      <th className="py-3 px-4">Дата / Тип</th>
                      <th className="py-3 px-4">Опис та СТО</th>
                      <th className="py-3 px-4 text-right">Пробіг</th>
                      <th className="py-3 px-4 text-right">Запчастини</th>
                      <th className="py-3 px-4 text-right">Роботи</th>
                      <th className="py-3 px-4 text-right">Разом</th>
                      <th className="py-3 px-4">Форма</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DBD0] text-xs sm:text-sm">
                    {vehicle.maintenanceRecords.map((m) => (
                      <tr key={m.id} className="hover:bg-[#FAF7F2]/45">
                        <td className="py-3 px-4 align-top">
                          <div className="font-semibold text-[#262522] tabular-nums">
                            {isoToUaDate(m.date)}
                          </div>
                          <div className="text-xs text-[#5C5850]">
                            {serviceTypeLabel(m.serviceType)}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top">
                          <div className="font-medium text-[#262522]">
                            {m.description}
                          </div>
                          {m.serviceStationName ? (
                            <div className="text-xs text-[#7A7469]">
                              {m.serviceStationName}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-3 px-4 align-top text-right tabular-nums">
                          {formatNumberSpaces(m.odometerKm)} км
                        </td>
                        <td className="py-3 px-4 align-top text-right tabular-nums">
                          {formatPlainUah(m.partsCostUah)}
                        </td>
                        <td className="py-3 px-4 align-top text-right tabular-nums">
                          {formatPlainUah(m.laborCostUah)}
                        </td>
                        <td className="py-3 px-4 align-top text-right font-bold text-[#8A4233] tabular-nums">
                          {formatPlainUah(m.totalCostUah)}
                        </td>
                        <td className="py-3 px-4 align-top">
                          <Badge variant={paymentFormBadgeVariant(m.paymentForm)}>
                            {m.paymentForm}
                          </Badge>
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
                Історія рейсів ТЗ ({vehicle.trips.length})
              </h2>
            </div>
            {vehicle.trips.length === 0 ? (
              <EmptyState
                compact
                title="Рейсів для цього ТЗ ще не зафіксовано"
                description="Після створення рейсу у модулі «Рейси» він з’явиться тут."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[640px]">
                  <thead>
                    <tr className="bg-[#E8E2D7]/75 border-b border-[#DFD8CC] text-xs font-semibold text-[#5C5850]">
                      <th className="py-3 px-4">Рейс / Дата</th>
                      <th className="py-3 px-4">Маршрут</th>
                      <th className="py-3 px-4">Водій</th>
                      <th className="py-3 px-4">Замовник</th>
                      <th className="py-3 px-4 text-right">Фрахт</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DBD0] text-xs sm:text-sm">
                    {vehicle.trips.map((t) => (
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
                          {t.driver.fullName}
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
        isOpen={maintModalOpen}
        onClose={() => setMaintModalOpen(false)}
        title="Додати ремонт / ТО"
        subtitle="Сума автоматично сформує витратну транзакцію в модулі «Фінанси»"
        maxWidth="lg"
      >
        <form onSubmit={handleSaveMaintenance} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Select
              label="Тип робіт"
              required
              value={serviceType}
              onChange={(e) =>
                setServiceType(e.target.value as MaintenanceType)
              }
              options={[
                { value: "planned_to", label: "Планове ТО" },
                { value: "repair", label: "Ремонт" },
                { value: "parts_purchase", label: "Купівля запчастин" },
                { value: "tires", label: "Шиномонтаж" },
              ]}
            />
            <Input
              label="Дата робіт"
              type="date"
              required
              tabular
              value={date}
              onChange={(e) => setDate(e.target.value)}
              error={fieldErrors.date}
            />
            <Input
              label="Пробіг (км)"
              type="number"
              required
              tabular
              value={odometerKm}
              onChange={(e) => setOdometerKm(e.target.value)}
              error={fieldErrors.odometerKm}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Опис робіт"
              required
              placeholder="Заміна мастила і фільтрів"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              error={fieldErrors.description}
            />
            <Input
              label="Назва СТО / постачальника"
              placeholder="СТО «Дизель-Сервіс»"
              value={serviceStationName}
              onChange={(e) => setServiceStationName(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Input
              label="Запчастини (₴)"
              type="number"
              required
              tabular
              value={partsCostUah}
              onChange={(e) => setPartsCostUah(e.target.value)}
              error={fieldErrors.partsCostUah}
            />
            <Input
              label="Роботи СТО (₴)"
              type="number"
              required
              tabular
              value={laborCostUah}
              onChange={(e) => setLaborCostUah(e.target.value)}
              error={fieldErrors.laborCostUah}
            />
            <Select
              label="Форма оплати"
              required
              value={paymentForm}
              onChange={(e) => setPaymentForm(e.target.value as PaymentForm)}
              options={[
                { value: "F1", label: "Ф1 (Безготівка ПДВ)" },
                { value: "F2", label: "Ф2 (ФОП)" },
                { value: "F3", label: "Ф3 (Готівка)" },
              ]}
            />
          </div>

          <div className="elev-inset rounded-xl p-3.5 flex items-center justify-between text-sm font-bold tabular-nums">
            <span className="text-[#5C5850]">Загальна сума ремонту:</span>
            <span className="text-[#8A4233]">
              {formatPlainUah(totalPreview)}
            </span>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button
              variant="secondary"
              onClick={() => setMaintModalOpen(false)}
            >
              Скасувати
            </Button>
            <Button type="submit" variant="primary" isLoading={isSaving}>
              Зберегти
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
