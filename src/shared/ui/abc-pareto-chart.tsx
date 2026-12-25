import { StatusBadge } from "./status-badge";

export interface AbcParetoChartItem {
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly shippedQuantity: number;
  readonly sharePercent: number;
  readonly cumulativePercent: number;
  readonly abcClass: "A" | "B" | "C";
}

export interface AbcParetoChartProps {
  readonly items: readonly AbcParetoChartItem[];
  readonly emptyLabel: string;
}

export function AbcParetoChart({ items, emptyLabel }: AbcParetoChartProps) {
  if (items.length === 0) {
    return (
      <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 text-sm text-[var(--color-ink-muted)]">
        {emptyLabel}
      </div>
    );
  }

  const topItems = items.slice(0, 12);
  const maxQuantity = Math.max(1, ...topItems.map((item) => item.shippedQuantity));
  const width = 640;
  const height = 220;
  const padX = 36;
  const padY = 20;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;
  const barStep = plotW / topItems.length;
  const barW = Math.max(8, barStep * 0.58);

  const linePoints = topItems
    .map((item, idx) => {
      const cx = padX + idx * barStep + barStep / 2;
      const cy = padY + plotH * (1 - Math.min(100, Math.max(0, item.cumulativePercent)) / 100);
      return `${cx.toFixed(1)},${cy.toFixed(1)}`;
    })
    .join(" ");

  const y80 = (padY + plotH * 0.2).toFixed(1);
  const y95 = (padY + plotH * 0.05).toFixed(1);

  return (
    <div className="space-y-3">
      <div className="w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full"
          role="img"
          aria-label="ABC Pareto Chart"
        >
          <line
            x1={padX}
            y1={y80}
            x2={width - padX}
            y2={y80}
            stroke="var(--color-warning)"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
          <line
            x1={padX}
            y1={y95}
            x2={width - padX}
            y2={y95}
            stroke="var(--color-danger)"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
          {topItems.map((item, idx) => {
            const barH = (item.shippedQuantity / maxQuantity) * plotH;
            const x = padX + idx * barStep + (barStep - barW) / 2;
            const y = padY + plotH - barH;
            return (
              <rect
                key={item.skuId}
                x={x.toFixed(1)}
                y={y.toFixed(1)}
                width={barW.toFixed(1)}
                height={barH.toFixed(1)}
                rx="2"
                fill="var(--color-accent)"
                opacity="0.85"
              />
            );
          })}
          <polyline fill="none" stroke="var(--color-ink)" strokeWidth="2" points={linePoints} />
        </svg>
      </div>

      <div className="sr-only">
        <table>
          <thead>
            <tr>
              <th>SKU</th>
              <th>Class</th>
              <th>Shipped</th>
              <th>Cumulative %</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <tr key={item.skuId}>
                <td>{item.skuCode}</td>
                <td>{item.abcClass}</td>
                <td>{item.shippedQuantity}</td>
                <td>{item.cumulativePercent}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {topItems.map((item) => (
          <div
            key={item.skuId}
            className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--color-border)] px-3 py-2 text-xs"
          >
            <div className="min-w-0">
              <p className="truncate font-mono font-semibold text-[var(--color-ink)]">
                {item.skuCode}
              </p>
              <p className="truncate text-[var(--color-ink-muted)]">{item.skuName}</p>
            </div>
            <div className="flex items-center gap-2 tabular-nums">
              <span className="text-[var(--color-ink)]">{item.shippedQuantity}</span>
              <StatusBadge
                variant={
                  item.abcClass === "A" ? "success" : item.abcClass === "B" ? "info" : "neutral"
                }
              >
                {item.abcClass}
              </StatusBadge>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
