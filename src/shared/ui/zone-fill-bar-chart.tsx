import { StatusBadge } from "./status-badge";

export interface ZoneFillBarItem {
  readonly zoneId: string;
  readonly zoneCode: string;
  readonly zoneName: string;
  readonly activeBinsCount: number;
  readonly occupiedBinsCount: number;
  readonly frozenBinsCount: number;
  readonly fillRatePercent: number | null;
}

export interface ZoneFillBarChartProps {
  readonly zones: readonly ZoneFillBarItem[];
  readonly frozenLabel: (count: number) => string;
  readonly noCapacityLabel?: string;
}

export function ZoneFillBarChart({
  zones,
  frozenLabel,
  noCapacityLabel = "—",
}: ZoneFillBarChartProps) {
  return (
    <div className="space-y-3">
      {zones.map((zone) => {
        const widthPercent =
          zone.fillRatePercent === null ? 0 : Math.min(100, Math.max(0, zone.fillRatePercent));

        return (
          <div
            key={zone.zoneId}
            className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3"
          >
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold text-[var(--color-ink)]">
                  {zone.zoneCode}
                </span>
                <span className="text-sm text-[var(--color-ink-muted)]">{zone.zoneName}</span>
                {zone.frozenBinsCount > 0 ? (
                  <StatusBadge variant="warning">{frozenLabel(zone.frozenBinsCount)}</StatusBadge>
                ) : null}
              </div>
              <div className="flex items-center gap-3 text-sm tabular-nums">
                <span className="text-xs text-[var(--color-ink-muted)]">
                  {zone.occupiedBinsCount} / {zone.activeBinsCount}
                </span>
                <span className="font-semibold text-[var(--color-ink)]">
                  {zone.fillRatePercent === null ? noCapacityLabel : `${zone.fillRatePercent}%`}
                </span>
              </div>
            </div>
            <div
              role="progressbar"
              aria-label={`${zone.zoneCode} ${zone.zoneName}`}
              aria-valuenow={zone.fillRatePercent ?? 0}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2 w-full overflow-hidden rounded-full bg-[var(--color-surface-muted)]"
            >
              <div
                className="h-full rounded-full bg-[var(--color-accent)] transition-all"
                style={{ width: `${widthPercent}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
