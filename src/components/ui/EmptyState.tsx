import React from "react";
import { Truck } from "lucide-react";
import { Button } from "./Button";

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  compact?: boolean;
  iconTone?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  compact = false,
  iconTone = "text-(--color-accent)",
}: EmptyStateProps) {
  return (
    <div
      className={[
        compact
          ? "p-8 text-center"
          : "elev-raised rounded-2xl p-8 sm:p-10 text-center max-w-xl mx-auto my-4",
      ].join(" ")}
    >
      <div
        className={[
          "w-14 h-14 rounded-2xl elev-inset flex items-center justify-center mx-auto mb-4",
          iconTone,
        ].join(" ")}
      >
        {icon ?? <Truck className="w-7 h-7" />}
      </div>

      <h3 className="text-base sm:text-lg font-bold text-(--color-text)">{title}</h3>
      <p className="text-xs sm:text-sm text-(--color-text-muted) mt-1.5 leading-relaxed max-w-md mx-auto">
        {description}
      </p>

      {actionLabel || secondaryActionLabel ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {actionLabel && onAction ? (
            <Button variant="primary" onClick={onAction}>
              {actionLabel}
            </Button>
          ) : null}
          {secondaryActionLabel && onSecondaryAction ? (
            <Button variant="secondary" onClick={onSecondaryAction}>
              {secondaryActionLabel}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
