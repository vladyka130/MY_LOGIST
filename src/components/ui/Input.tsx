import React, { forwardRef, useId } from "react";

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  helperText?: string;
  leftIcon?: React.ReactNode;
  rightSlot?: React.ReactNode;
  tabular?: boolean;
  pill?: boolean;
  containerClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    label,
    error,
    helperText,
    leftIcon,
    rightSlot,
    tabular = false,
    pill = false,
    containerClassName = "",
    className = "",
    id,
    required,
    ...rest
  },
  ref
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const errorId = `${inputId}-error`;
  const helperId = `${inputId}-helper`;

  return (
    <div className={["w-full", containerClassName].filter(Boolean).join(" ")}>
      {label ? (
        <label
          htmlFor={inputId}
          className={[
            "block text-xs font-semibold mb-1.5",
            error ? "text-[#8A4233]" : "text-[#262522]",
          ].join(" ")}
        >
          {label}
          {required ? <span className="text-[#A85244] ml-0.5">*</span> : null}
        </label>
      ) : null}

      <div className="relative flex items-center">
        {leftIcon ? (
          <span className="absolute left-3.5 text-[#7A7469] pointer-events-none flex items-center">
            {leftIcon}
          </span>
        ) : null}

        <input
          ref={ref}
          id={inputId}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={
            error ? errorId : helperText ? helperId : undefined
          }
          className={[
            "w-full text-xs sm:text-sm placeholder-[#7A7469]",
            error ? "ui-field-error text-[#8A4233]" : "ui-field text-[#262522]",
            pill ? "rounded-full py-2" : "rounded-xl py-2.5",
            leftIcon ? "pl-9" : "px-3.5",
            rightSlot ? "pr-10" : "pr-3.5",
            tabular ? "tabular-nums" : "",
            className,
          ]
            .filter(Boolean)
            .join(" ")}
          {...rest}
        />

        {rightSlot ? (
          <span className="absolute right-3 flex items-center text-[#5C5850]">
            {rightSlot}
          </span>
        ) : null}
      </div>

      {error ? (
        <p
          id={errorId}
          role="alert"
          className="text-xs font-medium text-[#9C5246] mt-1"
        >
          {error}
        </p>
      ) : helperText ? (
        <p id={helperId} className="text-xs text-[#7A7469] mt-1">
          {helperText}
        </p>
      ) : null}
    </div>
  );
});
