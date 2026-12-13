import React from "react";

export interface KpiCardProps {
  testId?: string;
  label: string;
  value: string;
  hint: string;
  /** Іконка праворуч від мітки: тільки дашборд, реєстри її не показують. */
  icon?: React.ReactNode;
  tone?: string;
}

export function KpiCard({
  testId,
  label,
  value,
  hint,
  icon,
  tone,
}: KpiCardProps) {
  // Два варіанти шапки повторюють чинну розмітку дашборда і реєстрів,
  // тож об'єднання не змінює пікселі на жодному екрані.
  const valueClassName = icon
    ? ["text-xl font-bold tabular-nums", tone ?? "text-[#262522]"].join(" ")
    : [
        "mt-1 text-xl font-bold tabular-nums text-[#262522]",
        tone ?? "",
      ].join(" ");

  return (
    <div className="elev-raised rounded-2xl p-4" data-testid={testId}>
      {icon ? (
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <span className="text-xs font-medium text-[#5C5850]">{label}</span>
          <span className="w-8 h-8 rounded-xl elev-inset text-[#355C56] flex items-center justify-center shrink-0">
            {icon}
          </span>
        </div>
      ) : (
        <div className="text-xs font-medium text-[#5C5850]">{label}</div>
      )}
      <div className={valueClassName}>{value}</div>
      <div className="mt-0.5 text-xs text-[#7A7469] tabular-nums">{hint}</div>
    </div>
  );
}