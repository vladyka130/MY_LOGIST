"use client";

import React, { useState } from "react";
import { Eye, EyeOff, Lock, ShieldCheck, Truck } from "lucide-react";
import { Button, Input } from "@/components/ui";

export default function LoginPage() {
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!password.trim()) {
      setError("Введіть пароль для входу");
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        setError(data.error ?? "Невірний пароль. Спробуйте ще раз");
        setPassword("");
        setIsSubmitting(false);
        return;
      }

      window.location.assign("/");
    } catch {
      setError("Не вдалося підключитися до сервера. Спробуйте ще раз");
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md elev-raised rounded-3xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl ui-btn-primary flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#262522]">
              My-LOGIST
            </h1>
            <p className="text-xs text-[#5C5850]">
              Фінансовий аудит автопарку та перевезень
            </p>
          </div>
        </div>

        <div className="elev-inset rounded-2xl p-4 flex items-start gap-3">
          <ShieldCheck className="w-5 h-5 text-[#355C56] shrink-0 mt-0.5" />
          <div className="text-xs text-[#5C5850] leading-relaxed">
            Доступ до фінансів (Ф1 / Ф2 / Ф3), зарплат водіїв та реєстру рейсів
            захищено паролем власника.
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Пароль власника"
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Введіть пароль..."
            autoComplete="current-password"
            autoFocus
            leftIcon={<Lock className="w-4 h-4" />}
            error={error ?? undefined}
            rightSlot={
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={
                  showPassword ? "Приховати пароль" : "Показати пароль"
                }
                className="p-1 text-[#5C5850] hover:text-[#262522] transition cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            }
          />

          <Button
            type="submit"
            variant="primary"
            size="lg"
            isLoading={isSubmitting}
            className="w-full"
          >
            Увійти
          </Button>
        </form>
      </div>
    </div>
  );
}
