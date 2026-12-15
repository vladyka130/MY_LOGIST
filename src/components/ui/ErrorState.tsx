import React from "react";
import { TriangleAlert } from "lucide-react";
import { EmptyState } from "./EmptyState";

export interface ErrorStateProps {
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
}

export function ErrorState({
  icon,
  title,
  description,
  actionLabel = "Спробувати ще раз",
  onAction,
  compact = false,
}: ErrorStateProps) {
  return (
    <div role="alert">
      <EmptyState
        icon={icon ?? <TriangleAlert className="w-7 h-7" />}
        iconTone="text-(--color-danger)"
        title={title}
        description={description}
        actionLabel={actionLabel}
        onAction={onAction}
        compact={compact}
      />
    </div>
  );
}
