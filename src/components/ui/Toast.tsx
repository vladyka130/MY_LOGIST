"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useState,
} from "react";
import { AlertTriangle, Check, Info, X } from "lucide-react";

export type ToastVariant = "success" | "error" | "warning" | "info";

export interface ToastMessage {
  id: string;
  message: string;
  variant: ToastVariant;
}

export interface ToastItemProps {
  message: string;
  variant?: ToastVariant;
  onDismiss?: () => void;
}

const VARIANT_META: Record<
  ToastVariant,
  { label: string; labelClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  success: {
    label: "Успішно:",
    labelClass: "text-[#2E4F49]",
    Icon: Check,
  },
  error: {
    label: "Помилка:",
    labelClass: "text-[#9C5246]",
    Icon: X,
  },
  warning: {
    label: "Увага:",
    labelClass: "text-[#8C6230]",
    Icon: AlertTriangle,
  },
  info: {
    label: "Інфо:",
    labelClass: "text-[#5C5850]",
    Icon: Info,
  },
};

export function ToastItem({
  message,
  variant = "success",
  onDismiss,
}: ToastItemProps) {
  const meta = VARIANT_META[variant];
  const Icon = meta.Icon;

  return (
    <div
      role="status"
      aria-live="polite"
      className="elev-modal pointer-events-auto px-4 py-3 rounded-xl text-xs text-[#262522] flex items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2 min-w-0">
        <Icon className={["w-4 h-4 shrink-0 mt-0.5", meta.labelClass].join(" ")} />
        <span className="leading-relaxed">
          <strong className={meta.labelClass}>{meta.label}</strong> {message}
        </span>
      </div>
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Закрити сповіщення"
          className="shrink-0 text-[#7A7469] hover:text-[#262522] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      ) : null}
    </div>
  );
}

interface ToastContextValue {
  showToast: (message: string, variant?: ToastVariant) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, variant: ToastVariant = "success") => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      setToasts((prev) => [...prev, { id, message, variant }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 3600);
    },
    [dismissToast]
  );

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        aria-label="Сповіщення системи"
        className="fixed bottom-5 right-5 z-50 space-y-2.5 max-w-sm w-80 pointer-events-none"
      >
        {toasts.map((item) => (
          <ToastItem
            key={item.id}
            message={item.message}
            variant={item.variant}
            onDismiss={() => dismissToast(item.id)}
          />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast має викликатися всередині <ToastProvider>");
  }
  return ctx;
}
