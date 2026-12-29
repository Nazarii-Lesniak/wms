import type { ReactNode } from "react";

export type SettingsSectionCardVariant = "default" | "danger";

export interface SettingsSectionCardProps {
  readonly title: string;
  readonly description?: string;
  readonly children: ReactNode;
  readonly footerGuidance?: ReactNode;
  readonly footerAction?: ReactNode;
  readonly variant?: SettingsSectionCardVariant;
  readonly className?: string;
}

export function SettingsSectionCard({
  title,
  description,
  children,
  footerGuidance,
  footerAction,
  variant = "default",
  className = "",
}: SettingsSectionCardProps) {
  const isDanger = variant === "danger";
  const hasFooter = footerGuidance !== undefined || footerAction !== undefined;

  return (
    <section
      className={`overflow-hidden rounded-[var(--radius-lg)] border ${
        isDanger
          ? "border-[var(--color-danger)]/40 bg-[var(--color-danger-surface)]/30"
          : "border-[var(--color-border)] bg-[var(--color-surface-elevated)]"
      } ${className}`}
    >
      <div className="space-y-4 p-5">
        <div className="space-y-1">
          <h2
            className={`text-base font-semibold ${
              isDanger ? "text-[var(--color-danger)]" : "text-[var(--color-ink)]"
            }`}
          >
            {title}
          </h2>
          {description ? (
            <p className="text-sm leading-relaxed text-[var(--color-ink-muted)]">{description}</p>
          ) : null}
        </div>

        <div className="space-y-4">{children}</div>
      </div>

      {hasFooter ? (
        <div
          className={`flex flex-col gap-3 border-t px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between ${
            isDanger
              ? "border-[var(--color-danger)]/30 bg-[var(--color-danger-surface)]/45"
              : "border-[var(--color-border)] bg-[var(--color-surface-muted)]/60"
          }`}
        >
          <div className="text-xs leading-relaxed text-[var(--color-ink-muted)]">
            {footerGuidance}
          </div>
          {footerAction ? (
            <div className="flex shrink-0 items-center gap-2">{footerAction}</div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
