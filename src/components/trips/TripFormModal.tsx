"use client";

import React, {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Button, Modal } from "@/components/ui";
import {
  QuickCreateModal,
  type QuickCreateKind,
  type QuickCreatedItem,
} from "@/components/trips/QuickCreateModal";
import { TripFormExpensesSection } from "@/components/trips/TripFormExpensesSection";
import { TripFormFields } from "@/components/trips/TripFormFields";
import { TripFormPreviewPanel } from "@/components/trips/TripFormPreviewPanel";
import { paymentFormOptions as buildPaymentFormOptions } from "@/lib/finance-labels";
import {
  clearTripDraft,
  CONNECTION_ERROR_MESSAGE,
  generateClientRequestId,
  loadTripDraft,
  persistTripDraft,
  type TripDraft,
} from "@/lib/trip-draft-storage";
import {
  buildCounterpartySelectOptions,
  buildDriverSelectOptions,
  buildTripPayload,
  buildVehicleSelectOptions,
  computeTripFormPreview,
  emptyTripForm,
  fieldElementId,
  formFromTrip,
  newExpenseLine,
  type ExpenseLineState,
  type TripFormState,
} from "@/lib/trip-form-model";
import { collectZodFieldErrors, tripInputSchema } from "@/lib/validators";
import type {
  TripListItem,
  TripOptions,
  TripSelectCounterparty,
  TripSelectDriver,
  TripSelectVehicle,
} from "@/types/trips";

export interface TripFormModalProps {
  onClose: () => void;
  options: TripOptions;
  editing: TripListItem | null;
  onSaved: (message: string) => void;
}

export function TripFormModal({
  onClose,
  options,
  editing,
  onSaved,
}: TripFormModalProps) {
  const [draft] = useState<TripDraft | null>(() =>
    editing ? null : loadTripDraft(),
  );
  const [form, setForm] = useState<TripFormState>(() =>
    editing ? formFromTrip(editing) : (draft?.form ?? emptyTripForm()),
  );
  const clientRequestIdRef = useRef(
    draft?.clientRequestId ?? generateClientRequestId(),
  );
  const draftFailedRef = useRef(draft?.failed === true);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(() =>
    draft?.failed === true ? CONNECTION_ERROR_MESSAGE : null,
  );
  const [canRetry, setCanRetry] = useState(() => draft?.failed === true);
  const [isSaving, setIsSaving] = useState(false);
  const [localOptions, setLocalOptions] = useState<TripOptions>(options);
  const [quickCreate, setQuickCreate] = useState<QuickCreateKind | null>(null);
  const paymentFormChoices = buildPaymentFormOptions(options.taxRates);

  useEffect(() => {
    if (editing) return;
    persistTripDraft(form, clientRequestIdRef.current, draftFailedRef.current);
  }, [form, editing]);

  const selectedDriver =
    localOptions.drivers.find((d) => d.id === form.driverId) ?? null;
  const selectedVehicle =
    localOptions.vehicles.find((v) => v.id === form.vehicleId) ?? null;

  const vehicleOptions = useMemo(
    () => buildVehicleSelectOptions(localOptions.vehicles, editing?.vehicleId),
    [localOptions.vehicles, editing?.vehicleId],
  );
  const driverOptions = useMemo(
    () => buildDriverSelectOptions(localOptions.drivers, editing?.driverId),
    [localOptions.drivers, editing?.driverId],
  );
  const counterpartyOptions = useMemo(
    () =>
      buildCounterpartySelectOptions(
        localOptions.counterparties,
        editing?.counterpartyId,
      ),
    [localOptions.counterparties, editing?.counterpartyId],
  );

  const preview = useMemo(
    () =>
      computeTripFormPreview({
        form,
        taxRates: options.taxRates,
        selectedDriver,
        selectedVehicle,
        editing,
      }),
    [form, options.taxRates, selectedDriver, selectedVehicle, editing],
  );

  function setField<K extends keyof TripFormState>(
    key: K,
    value: TripFormState[K],
  ) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function handleCounterpartyChange(counterpartyId: string) {
    setForm((prev) => {
      const next = { ...prev, counterpartyId };
      if (prev.paymentForm === "") {
        const counterparty = localOptions.counterparties.find(
          (c) => c.id === counterpartyId,
        );
        if (counterparty) next.paymentForm = counterparty.defaultPaymentForm;
      }
      return next;
    });
    clearError("counterpartyId");
  }

  function addExpenseLine() {
    setForm((prev) => ({
      ...prev,
      expenses: [...prev.expenses, newExpenseLine()],
    }));
  }

  function removeExpenseLine(index: number) {
    setForm((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((_, i) => i !== index),
    }));
    setFieldErrors({});
  }

  function updateExpenseLine(index: number, patch: Partial<ExpenseLineState>) {
    setForm((prev) => ({
      ...prev,
      expenses: prev.expenses.map((line, i) =>
        i === index ? { ...line, ...patch } : line,
      ),
    }));
    setFieldErrors((prev) => {
      const prefix = `expenses.${index}.`;
      if (!Object.keys(prev).some((key) => key.startsWith(prefix))) return prev;
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        if (key.startsWith(prefix)) delete next[key];
      }
      return next;
    });
  }

  function clearError(key: string) {
    setFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function focusFirstInvalid(errors: Record<string, string>) {
    const firstKey = Object.keys(errors)[0];
    if (!firstKey) return;
    const element = document.getElementById(fieldElementId(firstKey));
    if (element) {
      element.focus();
      element.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }

  async function submitTrip() {
    const payload = buildTripPayload(form);
    const parsed = tripInputSchema.safeParse(payload);
    if (!parsed.success) {
      const errors = collectZodFieldErrors(parsed.error.issues);
      setFieldErrors(errors);
      setSubmitError("Перевірте коректність заповнення рейсу");
      focusFirstInvalid(errors);
      return;
    }

    setIsSaving(true);
    setSubmitError(null);
    setCanRetry(false);
    setFieldErrors({});
    try {
      const response = await fetch(
        editing ? `/api/trips/${editing.id}` : "/api/trips",
        {
          method: editing ? "PATCH" : "POST",
          headers: {
            "content-type": "application/json",
            ...(editing ? {} : { "idempotency-key": clientRequestIdRef.current }),
          },
          body: JSON.stringify(payload),
        },
      );
      const body = (await response.json().catch(() => null)) as {
        error?: string;
        fieldErrors?: Record<string, string>;
      } | null;

      if (response.ok) {
        if (!editing) {
          draftFailedRef.current = false;
          clearTripDraft();
        }
        onSaved(editing ? "Зміни рейсу збережено" : "Рейс успішно збережено");
        return;
      }
      if (response.status >= 500) {
        draftFailedRef.current = true;
        persistTripDraft(form, clientRequestIdRef.current, true);
        setSubmitError(CONNECTION_ERROR_MESSAGE);
        setCanRetry(true);
        return;
      }
      if (response.status === 400 && body?.fieldErrors) {
        setFieldErrors(body.fieldErrors);
        setSubmitError(body.error ?? "Перевірте коректність заповнення рейсу");
        focusFirstInvalid(body.fieldErrors);
        return;
      }
      setSubmitError(body?.error ?? "Не вдалося зберегти рейс. Спробуйте ще раз.");
    } catch {
      draftFailedRef.current = true;
      persistTripDraft(form, clientRequestIdRef.current, true);
      setSubmitError(CONNECTION_ERROR_MESSAGE);
      setCanRetry(true);
    } finally {
      setIsSaving(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitTrip();
  }

  function handleQuickCreated(item: QuickCreatedItem, kind: QuickCreateKind) {
    setLocalOptions((prev) => {
      if (kind === "vehicle") {
        return {
          ...prev,
          vehicles: [...prev.vehicles, item as TripSelectVehicle],
        };
      }
      if (kind === "driver") {
        return {
          ...prev,
          drivers: [...prev.drivers, item as TripSelectDriver],
        };
      }
      return {
        ...prev,
        counterparties: [
          ...prev.counterparties,
          item as TripSelectCounterparty,
        ],
      };
    });

    if (kind === "vehicle") {
      setField("vehicleId", item.id);
    } else if (kind === "driver") {
      setField("driverId", item.id);
    } else {
      setForm((prev) => {
        const next = { ...prev, counterpartyId: item.id };
        if (prev.paymentForm === "") {
          next.paymentForm = (item as TripSelectCounterparty).defaultPaymentForm;
        }
        return next;
      });
      clearError("counterpartyId");
    }
    setQuickCreate(null);
  }

  function handleOuterClose() {
    if (quickCreate) return;
    onClose();
  }

  const error = (key: string) => fieldErrors[key];
  const expenseError = (index: number, field: string) =>
    fieldErrors[`expenses.${index}.${field}`];
  const hasPaidAccruals = Boolean(editing?.salaryPaid || editing?.perDiemPaid);

  return (
    <>
      <Modal
        isOpen
        onClose={handleOuterClose}
        title={editing ? `Редагувати рейс ${editing.tripNumber}` : "Додати рейс"}
        subtitle="Всі фінансові показники рахуються автоматично під час заповнення"
        maxWidth="xl"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={handleOuterClose}
              disabled={isSaving}
            >
              Скасувати
            </Button>
            <Button
              type="submit"
              form="trip-form"
              isLoading={isSaving}
              loadingText="Збереження..."
            >
              {editing ? "Зберегти зміни" : "Зберегти рейс"}
            </Button>
          </>
        }
      >
        <form
          id="trip-form"
          onSubmit={handleSubmit}
          noValidate
          className="space-y-5"
        >
          {submitError ? (
            <div
              role="alert"
              className="elev-inset rounded-xl p-3 text-sm font-medium text-(--color-danger-deep)"
            >
              <div className="flex items-start gap-2">
                <span aria-hidden="true">!</span>
                <span>{submitError}</span>
              </div>
              {canRetry ? (
                <div className="mt-2.5 flex justify-end">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void submitTrip()}
                    disabled={isSaving}
                  >
                    Повторити спробу
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          {hasPaidAccruals ? (
            <p
              role="note"
              className="elev-inset rounded-xl p-3 text-xs text-(--color-text-muted) leading-relaxed"
            >
              Зарплата або добові за цей рейс вже виплачені. Зміни, які інакше
              обчислюють виплачену суму (фрахт, курс, водій, кілометраж, дні у
              відрядженні), не можна зберегти.
            </p>
          ) : null}

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_272px] gap-5">
            <div className="space-y-6 min-w-0">
              <TripFormFields
                form={form}
                vehicleOptions={vehicleOptions}
                driverOptions={driverOptions}
                counterpartyOptions={counterpartyOptions}
                paymentFormChoices={paymentFormChoices}
                hasWeightShortage={preview.weight.weightDiffTons < 0}
                error={error}
                onFieldChange={setField}
                onCounterpartyChange={handleCounterpartyChange}
                onQuickCreate={setQuickCreate}
              />
              <TripFormExpensesSection
                expenses={form.expenses}
                expenseError={expenseError}
                onAdd={addExpenseLine}
                onRemove={removeExpenseLine}
                onUpdate={updateExpenseLine}
              />
            </div>

            <TripFormPreviewPanel
              currency={form.currency}
              tripDays={form.tripDays}
              hasWeightUnloaded={form.weightUnloadedTons.trim() !== ""}
              selectedDriver={selectedDriver}
              preview={preview}
            />
          </div>
        </form>
      </Modal>
      {quickCreate ? (
        <QuickCreateModal
          kind={quickCreate}
          taxRates={options.taxRates}
          onClose={() => setQuickCreate(null)}
          onCreated={(item) => handleQuickCreated(item, quickCreate)}
        />
      ) : null}
    </>
  );
}
