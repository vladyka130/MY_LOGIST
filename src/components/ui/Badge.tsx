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
  default: "bg-[#E5DFD4] text-[#262522]",
  success: "bg-[#355C56]/15 text-[#2E4F49]",
  warning: "bg-[#C99B63]/28 text-[#7A5220]",
  danger: "bg-[#A67562]/22 text-[#8A4233]",
  archived: "bg-[#DDD6C9] text-[#5C5850]",
  f1: "bg-[#4A6B82]/15 text-[#355266]",
  f2: "bg-[#C99B63]/25 text-[#7D5628]",
  f3: "bg-[#355C56]/15 text-[#2E4F49]",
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
