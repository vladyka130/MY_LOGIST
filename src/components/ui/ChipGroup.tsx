import React from "react";

export interface ChipGroupItem {
  key: string;
  label: string;
}

export interface ChipGroupProps {
  label: string;
  items: ReadonlyArray<ChipGroupItem>;
  value: string;
  onChange: (key: string) => void;
}

export function ChipGroup({ label, items, value, onChange }: ChipGroupProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className="elev-inset p-1 rounded-full flex flex-wrap items-center gap-1 text-xs"
    >
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-pressed={value === item.key}
          onClick={() => onChange(item.key)}
          className={[
            "px-3 py-1 rounded-full transition cursor-pointer",
            value === item.key
              ? "font-semibold ui-btn-primary"
              : "font-medium text-(--color-text-muted) hover:text-(--color-text)",
          ].join(" ")}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}