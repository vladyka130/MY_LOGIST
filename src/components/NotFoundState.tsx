"use client";

import { useRouter } from "next/navigation";
import { SearchX } from "lucide-react";
import { AppShell } from "./AppShell";
import { EmptyState } from "./ui";

export function NotFoundState({
  title,
  description,
  backLabel,
  backHref,
}: {
  title: string;
  description: string;
  backLabel: string;
  backHref: string;
}) {
  const router = useRouter();
  return (
    <AppShell title="404 — Сторінку не знайдено">
      <EmptyState
        icon={<SearchX className="w-7 h-7" />}
        title={title}
        description={description}
        actionLabel={backLabel}
        onAction={() => router.push(backHref)}
        secondaryActionLabel="На головну панель"
        onSecondaryAction={() => router.push("/")}
      />
    </AppShell>
  );
}
