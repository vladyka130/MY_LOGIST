"use client";

import { AppShell } from "./AppShell";
import { KpiCardSkeleton, TableRowsSkeleton } from "./ui";

export function AppLoadingState({
  title,
  subtitle = "Завантаження даних…",
  kpis = 4,
  rows = 5,
}: {
  title: string;
  subtitle?: string;
  kpis?: number;
  rows?: number;
}) {
  return (
    <AppShell title={title} subtitle={subtitle}>
      <div className="space-y-5" role="status" aria-label="Завантаження даних">
        {kpis > 0 ? (
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {Array.from({ length: kpis }).map((_, index) => (
              <KpiCardSkeleton key={index} />
            ))}
          </section>
        ) : null}
        {rows > 0 ? <TableRowsSkeleton rows={rows} /> : null}
      </div>
    </AppShell>
  );
}
