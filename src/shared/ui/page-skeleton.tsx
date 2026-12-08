export interface PageSkeletonProps {
  readonly lines?: number;
  readonly variant?: "card" | "table" | "shell";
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

export function PageSkeleton({ lines = 4, variant = "card" }: PageSkeletonProps) {
  const slots = SKELETON_SLOTS.slice(0, Math.max(1, Math.min(lines, SKELETON_SLOTS.length)));

  if (variant === "table") {
    return (
      <output className="block space-y-3" aria-busy="true" aria-label="Loading">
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
    <output className="block space-y-4 p-4" aria-busy="true" aria-label="Loading">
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
