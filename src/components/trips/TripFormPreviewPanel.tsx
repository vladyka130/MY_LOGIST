"use client";

import React from "react";
import { Badge } from "@/components/ui";
import {
  formatNumberSpaces,
  formatPlainUah,
  formatSignedUah,
  paymentFormLabel,
} from "@/lib/formatters";
import {
  formatDriverSchemeLabel,
  formatTripDecimal,
  type TripFormPreview,
} from "@/lib/trip-form-model";
import type { Currency } from "@/types/models";
import type { TripSelectDriver } from "@/types/trips";

function CalcRow({
  label,
  value,
  muted = false,
}: {
  label: string;
  value: string;
  muted?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={muted ? "text-xs text-(--color-text-faint)" : "text-(--color-text-muted)"}>
        {label}
      </dt>
      <dd className="font-semibold tabular-nums text-right text-(--color-text)">
        {value}
      </dd>
    </div>
  );
}

export interface TripFormPreviewPanelProps {
  currency: Currency;
  tripDays: string;
  hasWeightUnloaded: boolean;
  selectedDriver: TripSelectDriver | null;
  preview: TripFormPreview;
}

export function TripFormPreviewPanel({
  currency,
  tripDays,
  hasWeightUnloaded,
  selectedDriver,
  preview,
}: TripFormPreviewPanelProps) {
  const { finance, paymentForm, weight } = preview;

  return (
    <aside className="lg:sticky lg:top-0 self-start">
      <div className="elev-raised rounded-2xl p-4 space-y-3 text-sm">
        <h3 className="text-xs font-bold uppercase tracking-wide text-(--color-text-muted)">
          Розрахунок рейсу
        </h3>
        <dl className="space-y-1.5">
          <CalcRow
            label={currency === "UAH" ? "Фрахт" : "Фрахт у гривні"}
            value={formatPlainUah(preview.freightUah)}
          />
          {finance && paymentForm ? (
            <>
              <CalcRow
                label={`Податок ${paymentFormLabel(paymentForm)} (${formatTripDecimal(finance.taxRatePercent)}%)`}
                value={formatSignedUah(-finance.taxAmountUah)}
              />
              <CalcRow
                label="Витрати в дорозі"
                value={formatSignedUah(-finance.roadExpensesUah)}
              />
              <CalcRow
                label={
                  selectedDriver
                    ? `ЗП водія (${formatDriverSchemeLabel(selectedDriver.salaryScheme, selectedDriver.salaryRate)})`
                    : "ЗП водія"
                }
                value={formatSignedUah(-finance.driverSalaryUah)}
              />
              <CalcRow
                label={`Добові (${tripDays} дн.)`}
                value={formatSignedUah(-finance.perDiemUah)}
              />
              <CalcRow
                label="Разом витрат"
                value={formatPlainUah(finance.totalExpensesUah)}
              />
            </>
          ) : (
            <p className="text-xs text-(--color-text-faint)">
              Оберіть форму оплати, щоб розрахувати податок і прибуток.
            </p>
          )}
        </dl>
        {finance ? (
          <div
            className={[
              "elev-inset rounded-xl p-3 space-y-1",
              finance.netProfitUah < 0 ? "bg-(--color-badge-danger-bg)/10" : "",
            ].join(" ")}
          >
            <div className="text-xs text-(--color-text-muted)">Чистий прибуток</div>
            <div
              data-testid="trip-preview-net-profit"
              className={[
                "text-xl font-bold tabular-nums",
                finance.netProfitUah < 0 ? "text-(--color-danger-deep)" : "text-(--color-accent)",
              ].join(" ")}
            >
              {finance.netProfitUah < 0
                ? formatSignedUah(finance.netProfitUah)
                : formatPlainUah(finance.netProfitUah)}
            </div>
            {finance.netProfitUah < 0 ? (
              <Badge variant="danger">Збитковий рейс</Badge>
            ) : null}
          </div>
        ) : null}

        <dl className="space-y-1.5 pt-2 border-t border-(--color-border)">
          <CalcRow
            muted
            label="Пробіг"
            value={`${formatNumberSpaces(preview.totalKm)} км`}
          />
          {preview.projectedOdometerKm !== null ? (
            <CalcRow
              muted
              label="Пробіг тягача після рейсу"
              value={`${formatNumberSpaces(preview.projectedOdometerKm)} км`}
            />
          ) : null}
          {preview.fuelConsumptionPer100Km !== null ? (
            <CalcRow
              muted
              label="Витрата пального"
              value={`${formatTripDecimal(preview.fuelConsumptionPer100Km, 1)} л/100 км`}
            />
          ) : null}
          <CalcRow
            muted
            label="Різниця тоннажу"
            value={
              !hasWeightUnloaded
                ? "не враховується"
                : `${formatTripDecimal(weight.weightDiffTons, 3)} т (${formatTripDecimal(weight.weightDiffPercent, 2)}%)`
            }
          />
        </dl>
      </div>
    </aside>
  );
}
