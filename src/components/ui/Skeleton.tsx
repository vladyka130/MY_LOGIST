import React from "react";

export type SkeletonVariant = "line" | "pill" | "block" | "inset";

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: SkeletonVariant;
}

const SKELETON_VARIANTS: Record<SkeletonVariant, string> = {
  line: "rounded-lg bg-[#D6CFC2]",
  pill: "rounded-full bg-[#DFD8CC]",
  block: "rounded-xl bg-[#D6CFC2]",
  inset: "rounded-xl elev-inset",
};

export function Skeleton({
  variant = "line",
  className = "",
  ...rest
}: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={[
        "animate-stone-pulse",
        SKELETON_VARIANTS[variant],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      {...rest}
    />
  );
}

export function KpiCardSkeleton() {
  return (
    <div className="elev-raised rounded-2xl p-5 space-y-3" aria-busy="true">
      <Skeleton variant="pill" className="h-3.5 w-28" />
      <Skeleton variant="block" className="h-8 w-36" />
      <Skeleton variant="pill" className="h-3 w-44" />
    </div>
  );
}

export function TableRowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="elev-raised rounded-2xl p-5 space-y-3.5" aria-busy="true">
      <Skeleton variant="line" className="h-5 w-56" />
      {Array.from({ length: rows }).map((_, idx) => (
        <Skeleton key={idx} variant="inset" className="h-11 w-full" />
      ))}
    </div>
  );
}
