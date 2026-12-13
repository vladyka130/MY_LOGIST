"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Archive,
  Database,
  Download,
  Edit3,
  KeyRound,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Modal,
  SearchInput,
  Select,
  TableRowsSkeleton,
  useToast,
} from "@/components/ui";
import type { OrderSource, PaymentForm } from "@/types/models";

interface SettingsData {
  id: string;
  companyName: string;
  taxRateF1Percent: number;
  taxRateF2Percent: number;
  taxRateF3Percent: number;
  defaultPerDiemUah: number;
  lastBackupAt: string | null;
}

interface CounterpartyItem {
  id: string;
  name: string;
  edrpou: string | null;
  contactPerson: string | null;
  phone: string | null;
  sourceChannel: OrderSource;
  defaultPaymentForm: PaymentForm;
  paymentTermsDays: number;
  isArchived: boolean;
  _count: {
    trips: number;
    financialTransactions: number;
  };
}

interface CounterpartyFormState {
  name: string;
  edrpou: string;
  contactPerson: string;
  phone: string;
  sourceChannel: OrderSource;
  defaultPaymentForm: PaymentForm;
  paymentTermsDays: string;
}

const EMPTY_CP_FORM: CounterpartyFormState = {
  name: "",
  edrpou: "",
  contactPerson: "",
  phone: "",
  sourceChannel: "direct",
  defaultPaymentForm: "F2",
  paymentTermsDays: "10",
};

function sourceLabel(src: OrderSource): string {
  if (src === "lardi") return "Lardi-Trans";
  if (src === "della") return "Della";
  if (src === "forwarder") return "Експедитор";
  if (src === "other") return "Інше";
  return "Прямий";
}

export default function SettingsPage() {
  const { showToast } = useToast();

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Налаштування компанії та податків
  const [companyName, setCompanyName] = useState("");
  const [taxF1, setTaxF1] = useState("20");
  const [taxF2, setTaxF2] = useState("5");
  const [taxF3, setTaxF3] = useState("0");
  const [defaultPerDiem, setDefaultPerDiem] = useState("500");
  const [lastBackupAt, setLastBackupAt] = useState<string | null>(null);
  const [isSavingSettings, setIsSavingSettings] = useState(false);

  // Зміна пароля
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  // Замовники
  const [counterparties, setCounterparties] = useState<CounterpartyItem[]>([]);
  const [cpSearch, setCpSearch] = useState("");
  const [includeArchivedCp, setIncludeArchivedCp] = useState(false);
  const [cpModalOpen, setCpModalOpen] = useState(false);
  const [editingCp, setEditingCp] = useState<CounterpartyItem | null>(null);
  const [cpForm, setCpForm] = useState<CounterpartyFormState>(EMPTY_CP_FORM);
  const [cpErrors, setCpErrors] = useState<Record<string, string>>({});
  const [isSavingCp, setIsSavingCp] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CounterpartyItem | null>(
    null
  );
  const [isDeletingCp, setIsDeletingCp] = useState(false);

  // Backup / Restore
  const [isExporting, setIsExporting] = useState(false);
  const [restoreJson, setRestoreJson] = useState<unknown>(null);
  const [restoreFileName, setRestoreFileName] = useState<string | null>(null);
  const [restorePassword, setRestorePassword] = useState("");
  const [restorePasswordError, setRestorePasswordError] = useState<
    string | null
  >(null);
  const [isRestoring, setIsRestoring] = useState(false);

  const fetchAll = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const cpParams = new URLSearchParams();
      if (includeArchivedCp) cpParams.set("includeArchived", "true");
      const [settingsRes, cpRes] = await Promise.all([
        fetch("/api/settings"),
        fetch(`/api/counterparties?${cpParams.toString()}`),
      ]);
      if (!settingsRes.ok || !cpRes.ok) {
        throw new Error("Помилка завантаження");
      }
      const sData = (await settingsRes.json()) as { settings: SettingsData };
      const cData = (await cpRes.json()) as {
        counterparties: CounterpartyItem[];
      };
      setCompanyName(sData.settings.companyName);
      setTaxF1(String(sData.settings.taxRateF1Percent));
      setTaxF2(String(sData.settings.taxRateF2Percent));
      setTaxF3(String(sData.settings.taxRateF3Percent));
      setDefaultPerDiem(String(sData.settings.defaultPerDiemUah));
      setLastBackupAt(sData.settings.lastBackupAt);
      setCounterparties(cData.counterparties);
    } catch {
      setLoadError("Не вдалося завантажити налаштування. Спробуйте ще раз.");
    } finally {
      setIsLoading(false);
    }
  }, [includeArchivedCp]);

  useEffect(() => {
    void fetchAll();
  }, [fetchAll]);

  async function handleSaveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSavingSettings(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName,
          taxRateF1Percent: Number(taxF1),
          taxRateF2Percent: Number(taxF2),
          taxRateF3Percent: Number(taxF3),
          defaultPerDiemUah: Number(defaultPerDiem),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        settings?: SettingsData;
        error?: string;
      };
      if (!res.ok) {
        showToast(data.error ?? "Не вдалося зберегти налаштування", "error");
        return;
      }
      showToast("Налаштування компанії та ставок Ф1/Ф2/Ф3 збережено", "success");
    } catch {
      showToast("Помилка при збереженні налаштувань", "error");
    } finally {
      setIsSavingSettings(false);
    }
  }

  async function handleChangePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError(null);
    if (newPassword.length < 6) {
      setPasswordError("Новий пароль має містити щонайменше 6 символів");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Новий пароль і підтвердження не збігаються");
      return;
    }

    setIsSavingPassword(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setPasswordError(data.error ?? "Не вдалося змінити пароль");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      showToast("Пароль власника успішно оновлено", "success");
    } catch {
      setPasswordError("Помилка сервера при зміні пароля");
    } finally {
      setIsSavingPassword(false);
    }
  }

  function openCreateCp() {
    setEditingCp(null);
    setCpForm(EMPTY_CP_FORM);
    setCpErrors({});
    setCpModalOpen(true);
  }

  function openEditCp(cp: CounterpartyItem) {
    setEditingCp(cp);
    setCpForm({
      name: cp.name,
      edrpou: cp.edrpou ?? "",
      contactPerson: cp.contactPerson ?? "",
      phone: cp.phone ?? "",
      sourceChannel: cp.sourceChannel,
      defaultPaymentForm: cp.defaultPaymentForm,
      paymentTermsDays: String(cp.paymentTermsDays),
    });
    setCpErrors({});
    setCpModalOpen(true);
  }

  async function handleSaveCounterparty(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setIsSavingCp(true);
    setCpErrors({});
    try {
      const payload = {
        name: cpForm.name,
        edrpou: cpForm.edrpou || null,
        contactPerson: cpForm.contactPerson || null,
        phone: cpForm.phone || null,
        sourceChannel: cpForm.sourceChannel,
        defaultPaymentForm: cpForm.defaultPaymentForm,
        paymentTermsDays: Number(cpForm.paymentTermsDays) || 0,
      };
      const url = editingCp
        ? `/api/counterparties/${editingCp.id}`
        : "/api/counterparties";
      const method = editingCp ? "PATCH" : "POST";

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
        setCpErrors(data.fieldErrors ?? { form: data.error ?? "Помилка" });
        return;
      }
      setCpModalOpen(false);
      showToast(
        editingCp
          ? `Замовника «${cpForm.name}» оновлено`
          : `Замовника «${cpForm.name}» додано`,
        "success"
      );
      await fetchAll();
    } catch {
      showToast("Помилка при збереженні замовника", "error");
    } finally {
      setIsSavingCp(false);
    }
  }

  async function handleDeleteCounterparty() {
    if (!deleteTarget) return;
    setIsDeletingCp(true);
    try {
      const res = await fetch(`/api/counterparties/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = (await res.json().catch(() => ({}))) as {
        archived?: boolean;
        message?: string;
      };
      if (!res.ok) {
        showToast("Не вдалося виконати дію", "error");
        return;
      }
      setDeleteTarget(null);
      showToast(
        data.archived
          ? (data.message ?? "Замовника переведено в архів")
          : `Замовника «${deleteTarget.name}» видалено`,
        data.archived ? "warning" : "success"
      );
      await fetchAll();
    } catch {
      showToast("Помилка при видаленні замовника", "error");
    } finally {
      setIsDeletingCp(false);
    }
  }

  async function handleDownloadBackup() {
    setIsExporting(true);
    try {
      const res = await fetch("/api/backup/export");
      if (!res.ok) {
        throw new Error("Export error");
      }
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename =
        match?.[1] ??
        `my-logist-backup-${new Date().toISOString().slice(0, 10)}.json`;

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      showToast("Резервну копію успішно створено", "success");
      await fetchAll();
    } catch {
      showToast("Не вдалося завантажити резервну копію БД", "error");
    } finally {
      setIsExporting(false);
    }
  }

  function clearRestoreDraft() {
    setRestoreFileName(null);
    setRestoreJson(null);
    setRestorePassword("");
    setRestorePasswordError(null);
  }

  function handleRestoreFileSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as unknown;
        setRestoreJson(parsed);
        setRestoreFileName(file.name);
        setRestorePassword("");
        setRestorePasswordError(null);
      } catch {
        showToast("Обраний файл не є валідним JSON-бекапом", "error");
      }
    };
    reader.readAsText(file);
    event.target.value = "";
  }

  async function handleConfirmRestore() {
    if (!restoreJson) return;
    setIsRestoring(true);
    setRestorePasswordError(null);
    try {
      const res = await fetch("/api/backup/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(restoreJson as Record<string, unknown>),
          confirmPassword: restorePassword,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
        fieldErrors?: { confirmPassword?: string };
      };
      if (!res.ok) {
        setRestorePasswordError(
          data.fieldErrors?.confirmPassword ??
            data.error ??
            "Помилка відновлення БД"
        );
        showToast(data.error ?? "Помилка відновлення БД", "error");
        return;
      }
      clearRestoreDraft();
      showToast(
        data.message ?? "Базу даних успішно відновлено з резервної копії",
        "success"
      );
      await fetchAll();
    } catch {
      showToast("Не вдалося відновити базу даних", "error");
    } finally {
      setIsRestoring(false);
    }
  }

  const hasActiveCpFilters = cpSearch.trim() !== "";

  function resetCpFilters() {
    setCpSearch("");
  }

  const filteredCounterparties = counterparties.filter((c) => {
    const q = cpSearch.trim().toLowerCase();
    if (!q) return true;
    return `${c.name} ${c.edrpou ?? ""} ${c.contactPerson ?? ""}`
      .toLowerCase()
      .includes(q);
  });

  return (
    <AppShell
      title="Налаштування"
      subtitle="Ставки Ф1 / Ф2 / Ф3, довідник замовників, пароль входу та резервне копіювання БД"
    >
      {isLoading ? (
        <section className="elev-raised rounded-2xl p-5">
          <TableRowsSkeleton rows={4} />
        </section>
      ) : loadError ? (
        <section className="elev-raised rounded-2xl">
          <EmptyState
            compact
            title="Помилка завантаження"
            description={loadError}
            actionLabel="Повторити спробу"
            onAction={() => void fetchAll()}
          />
        </section>
      ) : (
        <div className="space-y-5 sm:space-y-6">
          {/* Секція 1: Параметри компанії та ставки Ф1 / Ф2 / Ф3 */}
          <section className="elev-raised rounded-2xl p-5">
            <h2 className="text-base font-bold text-[#262522] mb-1">
              Параметри компанії та податкові ставки (Ф1 / Ф2 / Ф3)
            </h2>
            <p className="text-xs text-[#5C5850] mb-4">
              Ці ставки автоматично підставляються при розрахунку чистого
              прибутку нових рейсів
            </p>

            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                <Input
                  label="Назва автопарку / ФОП"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  containerClassName="lg:col-span-2"
                />
                <Input
                  label="Ставка Ф1 (%)"
                  type="number"
                  step="0.5"
                  min={0}
                  max={100}
                  required
                  tabular
                  value={taxF1}
                  onChange={(e) => setTaxF1(e.target.value)}
                />
                <Input
                  label="Ставка Ф2 (%)"
                  type="number"
                  step="0.5"
                  min={0}
                  max={100}
                  required
                  tabular
                  value={taxF2}
                  onChange={(e) => setTaxF2(e.target.value)}
                />
                <Input
                  label="Ставка Ф3 (%)"
                  type="number"
                  step="0.5"
                  min={0}
                  max={100}
                  required
                  tabular
                  value={taxF3}
                  onChange={(e) => setTaxF3(e.target.value)}
                />
              </div>

              <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="w-full sm:w-56">
                  <Input
                    label="Базові добові по Україні (₴/день)"
                    type="number"
                    min={0}
                    required
                    tabular
                    value={defaultPerDiem}
                    onChange={(e) => setDefaultPerDiem(e.target.value)}
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  isLoading={isSavingSettings}
                >
                  Зберегти налаштування
                </Button>
              </div>
            </form>
          </section>

          {/* Секція 2: Довідник замовників */}
          <section className="elev-raised rounded-2xl overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-[#DFD8CC] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[#262522]">
                  Довідник замовників ({filteredCounterparties.length})
                </h2>
                <p className="text-xs text-[#5C5850]">
                  Клієнти, експедитори та типова форма оплати для швидкого
                  вибору в рейсах
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-xs font-medium text-[#5C5850] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeArchivedCp}
                    onChange={(e) => setIncludeArchivedCp(e.target.checked)}
                    className="rounded border-[#C9C1B4] accent-[#355C56]"
                  />
                  Показувати архівні
                </label>
                <div className="w-full sm:w-56">
                  <SearchInput
                    value={cpSearch}
                    onChange={(e) => setCpSearch(e.target.value)}
                    placeholder="Пошук замовника..."
                    ariaLabel="Пошук замовника"
                  />
                </div>
                <Button
                  variant="primary"
                  size="sm"
                  leftIcon={<Plus className="w-4 h-4" />}
                  onClick={openCreateCp}
                >
                  Додати замовника
                </Button>
              </div>
            </div>

            {filteredCounterparties.length === 0 ? (
              <EmptyState
                compact
                title={
                  hasActiveCpFilters
                    ? "За обраними фільтрами замовників не знайдено"
                    : "Замовників ще немає"
                }
                description={
                  hasActiveCpFilters
                    ? "Змініть пошук або скиньте його, щоб побачити весь довідник замовників."
                    : "Додайте першого замовника — форма оплати та відстрочка підтягуватимуться у рейсах."
                }
                actionLabel={hasActiveCpFilters ? undefined : "Додати замовника"}
                onAction={hasActiveCpFilters ? undefined : openCreateCp}
                secondaryActionLabel={
                  hasActiveCpFilters ? "Скинути фільтри" : undefined
                }
                onSecondaryAction={hasActiveCpFilters ? resetCpFilters : undefined}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[700px]">
                  <thead>
                    <tr className="bg-[#E8E2D7]/75 border-b border-[#DFD8CC] text-xs font-semibold text-[#5C5850]">
                      <th className="py-3 px-4">Назва / ЄДРПОУ</th>
                      <th className="py-3 px-4">Контакт</th>
                      <th className="py-3 px-4">Джерело</th>
                      <th className="py-3 px-4">Форма / Відстрочка</th>
                      <th className="py-3 px-4 text-right">Рейсів</th>
                      <th className="py-3 px-4 text-right">Дії</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2DBD0] text-xs sm:text-sm">
                    {filteredCounterparties.map((c) => (
                      <tr key={c.id} className="hover:bg-[#FAF7F2]/45">
                        <td className="py-3 px-4 align-top">
                          <div className="font-semibold text-[#262522] flex items-center gap-2">
                            <span>{c.name}</span>
                            {c.isArchived ? (
                              <Badge variant="archived">Архів</Badge>
                            ) : null}
                          </div>
                          {c.edrpou ? (
                            <div className="text-xs text-[#7A7469] tabular-nums">
                              ЄДРПОУ: {c.edrpou}
                            </div>
                          ) : null}
                        </td>
                        <td className="py-3 px-4 align-top text-[#5C5850]">
                          <div>{c.contactPerson ?? "—"}</div>
                          <div className="text-xs tabular-nums">
                            {c.phone ?? ""}
                          </div>
                        </td>
                        <td className="py-3 px-4 align-top text-[#5C5850]">
                          {sourceLabel(c.sourceChannel)}
                        </td>
                        <td className="py-3 px-4 align-top tabular-nums">
                          <Badge
                            variant={
                              c.defaultPaymentForm === "F1"
                                ? "f1"
                                : c.defaultPaymentForm === "F2"
                                  ? "f2"
                                  : "f3"
                            }
                          >
                            {c.defaultPaymentForm}
                          </Badge>
                          <span className="ml-2 text-xs text-[#5C5850]">
                            {c.paymentTermsDays} дн.
                          </span>
                        </td>
                        <td className="py-3 px-4 align-top text-right tabular-nums">
                          {c._count.trips}
                        </td>
                        <td className="py-3 px-4 align-top text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditCp(c)}
                              aria-label={`Редагувати ${c.name}`}
                              className="p-1.5 rounded-xl text-[#5C5850] hover:text-[#262522] hover:bg-black/5 transition cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            {!c.isArchived ? (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(c)}
                                aria-label={`Видалити ${c.name}`}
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

          {/* Секція 3 + 4: Пароль доступу та Резервне копіювання */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="elev-raised rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2.5">
                <KeyRound className="w-5 h-5 text-[#355C56]" />
                <div>
                  <h2 className="text-base font-bold text-[#262522]">
                    Зміна пароля входу
                  </h2>
                  <p className="text-xs text-[#5C5850]">
                    Пароль зберігається у вигляді хеша scrypt із сіллю
                  </p>
                </div>
              </div>

              <form onSubmit={handleChangePassword} className="space-y-3.5">
                <Input
                  label="Поточний пароль"
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <Input
                    label="Новий пароль"
                    type="password"
                    required
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <Input
                    label="Підтвердження пароля"
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
                {passwordError ? (
                  <p className="text-xs font-medium text-[#9C5246]">
                    {passwordError}
                  </p>
                ) : null}
                <div className="flex justify-end">
                  <Button
                    type="submit"
                    variant="secondary"
                    isLoading={isSavingPassword}
                  >
                    Оновити пароль
                  </Button>
                </div>
              </form>
            </div>

            <div className="elev-raised rounded-2xl p-5 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2.5">
                  <Database className="w-5 h-5 text-[#355C56]" />
                  <div>
                    <h2 className="text-base font-bold text-[#262522]">
                      Резервне копіювання БД (Backup / Restore)
                    </h2>
                    <p className="text-xs text-[#5C5850]">
                      Експорт усіх 8 таблиць у JSON із шифруванням AES-256-GCM
                      для чутливих полів
                    </p>
                  </div>
                </div>

                <div className="elev-inset rounded-xl p-3.5 text-xs text-[#5C5850]">
                  Останній бекап:{" "}
                  <strong
                    data-testid="last-backup-at"
                    className="text-[#262522] tabular-nums"
                  >
                    {lastBackupAt
                      ? new Date(lastBackupAt).toLocaleString("uk-UA")
                      : "Ще не створювався"}
                  </strong>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Button
                  variant="primary"
                  leftIcon={<Download className="w-4 h-4" />}
                  isLoading={isExporting}
                  onClick={() => void handleDownloadBackup()}
                >
                  Завантажити резервну копію БД
                </Button>

                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs sm:text-sm font-medium ui-btn-secondary cursor-pointer">
                  <Upload className="w-4 h-4" />
                  Відновити з JSON
                  <input
                    type="file"
                    accept="application/json,.json"
                    onChange={handleRestoreFileSelect}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </section>
        </div>
      )}

      <Modal
        isOpen={cpModalOpen}
        onClose={() => setCpModalOpen(false)}
        title={editingCp ? `Редагувати: ${editingCp.name}` : "Додати замовника"}
        maxWidth="lg"
      >
        <form onSubmit={handleSaveCounterparty} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Назва фірми-замовника"
              required
              placeholder="ТОВ «Схід-Транс»"
              value={cpForm.name}
              onChange={(e) =>
                setCpForm((p) => ({ ...p, name: e.target.value }))
              }
              error={cpErrors.name}
            />
            <Input
              label="ЄДРПОУ / ІПН"
              placeholder="41289451"
              value={cpForm.edrpou}
              onChange={(e) =>
                setCpForm((p) => ({ ...p, edrpou: e.target.value }))
              }
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Контактна особа"
              placeholder="Олена Марченко"
              value={cpForm.contactPerson}
              onChange={(e) =>
                setCpForm((p) => ({ ...p, contactPerson: e.target.value }))
              }
            />
            <Input
              label="Телефон"
              placeholder="+380503129940"
              value={cpForm.phone}
              onChange={(e) =>
                setCpForm((p) => ({ ...p, phone: e.target.value }))
              }
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Select
              label="Джерело"
              value={cpForm.sourceChannel}
              onChange={(e) =>
                setCpForm((p) => ({
                  ...p,
                  sourceChannel: e.target.value as OrderSource,
                }))
              }
              options={[
                { value: "direct", label: "Прямий замовник" },
                { value: "lardi", label: "Lardi-Trans" },
                { value: "della", label: "Della" },
                { value: "forwarder", label: "Експедитор" },
                { value: "other", label: "Інше" },
              ]}
            />
            <Select
              label="Типова форма оплати"
              value={cpForm.defaultPaymentForm}
              onChange={(e) =>
                setCpForm((p) => ({
                  ...p,
                  defaultPaymentForm: e.target.value as PaymentForm,
                }))
              }
              options={[
                { value: "F1", label: "Ф1 (ПДВ)" },
                { value: "F2", label: "Ф2 (ФОП)" },
                { value: "F3", label: "Ф3 (Готівка)" },
              ]}
            />
            <Input
              label="Відстрочка оплати (днів)"
              type="number"
              min={0}
              tabular
              value={cpForm.paymentTermsDays}
              onChange={(e) =>
                setCpForm((p) => ({ ...p, paymentTermsDays: e.target.value }))
              }
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button variant="secondary" onClick={() => setCpModalOpen(false)}>
              Скасувати
            </Button>
            <Button type="submit" variant="primary" isLoading={isSavingCp}>
              Зберегти
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Видалення / архівування замовника"
        maxWidth="sm"
      >
        {deleteTarget ? (
          <div className="space-y-4">
            {deleteTarget._count.trips > 0 ||
            deleteTarget._count.financialTransactions > 0 ? (
              <div className="elev-inset rounded-xl p-4 flex items-start gap-3 text-xs text-[#262522]">
                <Archive className="w-5 h-5 text-[#8C6230] shrink-0 mt-0.5" />
                <div>
                  Замовник має{" "}
                  <strong>{deleteTarget._count.trips} рейсів</strong> в історії.
                  Замість видалення його буде переведено в архів.
                </div>
              </div>
            ) : (
              <p className="text-sm text-[#5C5850]">
                Видалити замовника{" "}
                <strong className="text-[#262522]">{deleteTarget.name}</strong>?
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
                  deleteTarget._count.trips > 0 ? "primary" : "danger"
                }
                isLoading={isDeletingCp}
                onClick={() => void handleDeleteCounterparty()}
              >
                {deleteTarget._count.trips > 0
                  ? "Перевести в архів"
                  : "Видалити"}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={Boolean(restoreFileName)}
        onClose={clearRestoreDraft}
        title="Відновлення бази даних із бекапу"
        maxWidth="sm"
      >
        <div className="space-y-4">
          <p className="text-xs sm:text-sm text-[#5C5850]">
            Поточні дані в усіх таблицях буде замінено даними з файлу{" "}
            <strong className="text-[#262522]">{restoreFileName}</strong>.
            Продовжити?
          </p>
          <Input
            type="password"
            label="Поточний пароль власника"
            value={restorePassword}
            onChange={(event) => {
              setRestorePassword(event.target.value);
              if (restorePasswordError) setRestorePasswordError(null);
            }}
            error={restorePasswordError ?? undefined}
            helperText="Відновлення скасуємо, якщо пароль не підходить. База лишиться без змін."
            autoComplete="current-password"
          />
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={clearRestoreDraft}>
              Скасувати
            </Button>
            <Button
              variant="danger"
              isLoading={isRestoring}
              disabled={restorePassword.length === 0}
              onClick={() => void handleConfirmRestore()}
            >
              Підтвердити відновлення
            </Button>
          </div>
        </div>
      </Modal>
    </AppShell>
  );
}
