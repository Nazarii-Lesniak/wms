export interface PageSkeletonProps {
  readonly lines?: number;
  readonly variant?: "card" | "table" | "shell";
  readonly loadingLabel?: string;
}

const SKELETON_SLOTS = [
  "slot-a",
  "slot-b",
  "slot-c",
  "slot-d",
  "slot-e",
  "slot-f",
  "slot-g",
  "slot-h",
] as const;

export function PageSkeleton({
  lines = 4,
  variant = "card",
  loadingLabel = "Loading",
}: PageSkeletonProps) {
  const slots = SKELETON_SLOTS.slice(0, Math.max(1, Math.min(lines, SKELETON_SLOTS.length)));

  if (variant === "shell") {
    return (
      <output
        className="flex min-h-screen w-full bg-[var(--color-surface)]"
        aria-busy="true"
        aria-label={loadingLabel}
      >
        <div className="hidden w-64 shrink-0 border-r border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4 lg:block">
          <div className="h-9 w-40 animate-pulse rounded-[var(--radius-md)] bg-[var(--color-surface-muted)]" />
          <div className="mt-6 space-y-2.5">
            {slots.map((slot) => (
              <div
                key={slot}
                className="h-9 w-full animate-pulse rounded-[var(--radius-md)] bg-[var(--color-surface-muted)]"
              />
            ))}
          </div>
        </div>
        <div className="flex-1 space-y-4 p-4 sm:p-6">
          <div className="h-12 w-full animate-pulse rounded-[var(--radius-md)] bg-[var(--color-surface-muted)]" />
          <div className="space-y-3">
            {slots.map((slot) => (
              <div
                key={slot}
                className="h-14 w-full animate-pulse rounded-[var(--radius-md)] bg-[var(--color-surface-muted)]"
              />
            ))}
          </div>
        </div>
      </output>
    );
  }

  if (variant === "table") {
    return (
      <output className="block space-y-3" aria-busy="true" aria-label={loadingLabel}>
        <div className="h-10 w-full animate-pulse rounded-[var(--radius-md)] bg-[var(--color-surface-muted)]" />
        {slots.map((slot) => (
          <div
            key={slot}
            className="h-14 w-full animate-pulse rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)]"
          />
        ))}
      </output>
    );
  }

  return (
    <output className="block space-y-4 p-4" aria-busy="true" aria-label={loadingLabel}>
      <div className="h-7 w-48 animate-pulse rounded-[var(--radius-md)] bg-[var(--color-surface-muted)]" />
      <div className="space-y-2.5">
        {slots.map((slot) => (
          <div
            key={slot}
            className="h-11 w-full animate-pulse rounded-[var(--radius-md)] bg-[var(--color-surface-muted)]"
          />
        ))}
      </div>
    </output>
  );
}
