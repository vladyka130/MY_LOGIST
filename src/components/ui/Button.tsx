import React, { forwardRef } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";
export type ButtonShape = "pill" | "rounded";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  shape?: ButtonShape;
  isLoading?: boolean;
  loadingText?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  /** Навігаційна дія: замість <button> рендеримо <a>, щоб не вкладати посилання в кнопку. */
  href?: string;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: "ui-btn-primary",
  secondary: "ui-btn-secondary",
  danger: "ui-btn-danger",
  ghost: "ui-btn-ghost",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: "px-3.5 py-1.5 text-xs",
  md: "px-4 py-2 text-xs sm:text-sm",
  lg: "px-5 py-2.5 text-sm",
};

const SHAPE_CLASSES: Record<ButtonShape, string> = {
  pill: "rounded-full",
  rounded: "rounded-xl",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = "primary",
      size = "md",
      shape = "pill",
      isLoading = false,
      loadingText = "Збереження...",
      leftIcon,
      rightIcon,
      disabled,
      className = "",
      children,
      type = "button",
      href,
      ...rest
    },
    ref
  ) {
    const isDisabled = Boolean(disabled || isLoading);

    const classNames = [
      "inline-flex items-center justify-center gap-2 font-semibold select-none cursor-pointer",
      "disabled:opacity-60 disabled:cursor-not-allowed disabled:transform-none",
      VARIANT_CLASSES[variant],
      SIZE_CLASSES[size],
      SHAPE_CLASSES[shape],
      isLoading ? "ui-btn-pressed" : "",
      className,
    ]
      .filter(Boolean)
      .join(" ");

    const content = isLoading ? (
      <>
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        <span>{loadingText}</span>
      </>
    ) : (
      <>
        {leftIcon ? <span className="shrink-0">{leftIcon}</span> : null}
        <span>{children}</span>
        {rightIcon ? <span className="shrink-0">{rightIcon}</span> : null}
      </>
    );

    if (href) {
      return (
        <Link
          href={href}
          aria-disabled={isDisabled || undefined}
          className={classNames}
        >
          {content}
        </Link>
      );
    }

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={isLoading || undefined}
        className={classNames}
        {...rest}
      >
        {content}
      </button>
    );
  }
);
