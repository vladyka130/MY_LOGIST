import React from "react";

export type BadgeVariant =
  | "default"
  | "success"
  | "warning"
  | "danger"
  | "archived"
  | "f1"
  | "f2"
  | "f3";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  dot?: boolean;
}

const BADGE_VARIANTS: Record<BadgeVariant, string> = {
  default: "bg-(--color-surface-inset) text-(--color-text)",
  success: "bg-(--color-accent)/15 text-(--color-accent-deep)",
  warning: "bg-(--color-warning)/28 text-(--color-warning-text)",
  danger: "bg-(--color-badge-danger-bg)/22 text-(--color-danger-deep)",
  archived: "bg-(--color-badge-archived-bg) text-(--color-text-muted)",
  f1: "bg-(--color-info)/15 text-(--color-info-deep)",
  f2: "bg-(--color-warning)/25 text-(--color-warning-deep)",
  f3: "bg-(--color-accent)/15 text-(--color-accent-deep)",
};

export function Badge({
  variant = "default",
  dot = false,
  className = "",
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap",
        BADGE_VARIANTS[variant],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    >
      {dot ? (
        <span
          aria-hidden="true"
          className="w-1.5 h-1.5 rounded-full bg-current shrink-0"
        />
      ) : null}
      {children}
    </span>
  );
}
