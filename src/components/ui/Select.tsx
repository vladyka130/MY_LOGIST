import React, { forwardRef, useId } from "react";
import { ChevronDown } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps
  extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options?: ReadonlyArray<SelectOption>;
  placeholder?: string;
  error?: string;
  helperText?: string;
  actionSlot?: React.ReactNode;
  containerClassName?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  function Select(
    {
      label,
      options,
      placeholder,
      error,
      helperText,
      actionSlot,
      containerClassName = "",
      className = "",
      id,
      required,
      children,
      ...rest
    },
    ref
  ) {
    const generatedId = useId();
    const selectId = id ?? generatedId;
    const errorId = `${selectId}-error`;
    const helperId = `${selectId}-helper`;

    return (
      <div className={["w-full", containerClassName].filter(Boolean).join(" ")}>
        {label || actionSlot ? (
          <div className="flex items-center justify-between gap-2 mb-1.5">
            {label ? (
              <label
                htmlFor={selectId}
                className={[
                  "block text-xs font-semibold",
                  error ? "text-[#8A4233]" : "text-[#262522]",
                ].join(" ")}
              >
                {label}
                {required ? (
                  <span className="text-[#A85244] ml-0.5">*</span>
                ) : null}
              </label>
            ) : (
              <span />
            )}
            {actionSlot ? <div>{actionSlot}</div> : null}
          </div>
        ) : null}

        <div className="relative flex items-center">
          <select
            ref={ref}
            id={selectId}
            required={required}
            aria-invalid={error ? true : undefined}
            aria-describedby={
              error ? errorId : helperText ? helperId : undefined
            }
            className={[
              "w-full appearance-none rounded-xl pl-3.5 pr-9 py-2.5 text-xs sm:text-sm cursor-pointer",
              error
                ? "ui-field-error text-[#8A4233]"
                : "ui-field text-[#262522]",
              className,
            ]
              .filter(Boolean)
              .join(" ")}
            {...rest}
          >
            {placeholder ? (
              <option value="" disabled>
                {placeholder}
              </option>
            ) : null}
            {options
              ? options.map((opt) => (
                  <option
                    key={opt.value}
                    value={opt.value}
                    disabled={opt.disabled}
                  >
                    {opt.label}
                  </option>
                ))
              : children}
          </select>

          <ChevronDown className="w-4 h-4 text-[#5C5850] absolute right-3 pointer-events-none" />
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
  }
);
