import Link from "next/link";

export type MetricCardTone = "neutral" | "info" | "success" | "warning" | "danger";

export interface MetricCardProps {
  readonly label: string;
  readonly value: string | number;
  readonly hint?: string;
  readonly tone?: MetricCardTone;
  readonly href?: string;
}

const TONE_DOT_CLASSES: Readonly<Record<MetricCardTone, string>> = {
  neutral: "bg-[var(--color-ink-muted)]",
  info: "bg-[var(--color-accent)]",
  success: "bg-[var(--color-success)]",
  warning: "bg-[var(--color-warning)]",
  danger: "bg-[var(--color-danger)]",
};

export function MetricCard({ label, value, hint, tone = "neutral", href }: MetricCardProps) {
  const inner = (
    <div className="flex h-full flex-col justify-between gap-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-[var(--color-ink-muted)]">{label}</span>
        <span
          aria-hidden="true"
          className={`inline-block h-2 w-2 shrink-0 rounded-full ${TONE_DOT_CLASSES[tone]}`}
        />
      </div>
      <div className="text-2xl font-semibold tracking-tight text-[var(--color-ink)] tabular-nums">
        {value}
      </div>
      {hint ? <p className="text-xs text-[var(--color-ink-muted)]">{hint}</p> : null}
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="block min-h-11 rounded-[var(--radius-lg)] transition hover:border-[var(--color-accent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
      >
        {inner}
      </Link>
    );
  }

  return inner;
}
