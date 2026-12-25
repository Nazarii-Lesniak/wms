export interface DailyFlowChartPoint {
  readonly day: string;
  readonly inboundQuantity: number;
  readonly outboundQuantity: number;
  readonly returnToSupplierQuantity: number;
  readonly isPartialToday: boolean;
}

export interface DailyFlowChartProps {
  readonly days: readonly DailyFlowChartPoint[];
  readonly inboundLabel: string;
  readonly outboundLabel: string;
  readonly returnToSupplierLabel: string;
  readonly partialTodayLabel?: string;
}

function buildPolylinePoints(
  days: readonly DailyFlowChartPoint[],
  accessor: (point: DailyFlowChartPoint) => number,
  maxVal: number,
  padX: number,
  padY: number,
  stepX: number,
  plotH: number,
): string {
  if (days.length === 0) {
    return "";
  }
  return days
    .map((point, idx) => {
      const x = padX + idx * stepX;
      const y = padY + plotH * (1 - accessor(point) / maxVal);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export function DailyFlowChart({
  days,
  inboundLabel,
  outboundLabel,
  returnToSupplierLabel,
  partialTodayLabel = "Partial today",
}: DailyFlowChartProps) {
  const width = 640;
  const height = 220;
  const padX = 32;
  const padY = 20;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const maxVal = Math.max(
    1,
    ...days.flatMap((d) => [d.inboundQuantity, d.outboundQuantity, d.returnToSupplierQuantity]),
  );

  const hasPartialToday = days.some((d) => d.isPartialToday);
  const solidDays = hasPartialToday && days.length > 1 ? days.slice(0, -1) : days;
  const partialSegmentDays = hasPartialToday && days.length >= 2 ? days.slice(-2) : [];

  const stepX = days.length <= 1 ? 0 : plotW / (days.length - 1);
  const partialX = padX + (days.length - 1) * stepX;

  const inboundPoints = buildPolylinePoints(
    solidDays,
    (d) => d.inboundQuantity,
    maxVal,
    padX,
    padY,
    stepX,
    plotH,
  );
  const outboundPoints = buildPolylinePoints(
    solidDays,
    (d) => d.outboundQuantity,
    maxVal,
    padX,
    padY,
    stepX,
    plotH,
  );
  const returnPoints = buildPolylinePoints(
    solidDays,
    (d) => d.returnToSupplierQuantity,
    maxVal,
    padX,
    padY,
    stepX,
    plotH,
  );

  const buildPartialSegment = (accessor: (point: DailyFlowChartPoint) => number): string => {
    if (partialSegmentDays.length < 2 || days.length < 2) {
      return "";
    }
    const startIdx = days.length - 2;
    return partialSegmentDays
      .map((point, offset) => {
        const x = padX + (startIdx + offset) * stepX;
        const y = padY + plotH * (1 - accessor(point) / maxVal);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-4 text-xs text-[var(--color-ink-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-4 rounded bg-[var(--color-success)]" />
          {inboundLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-4 rounded bg-[var(--color-accent)]" />
          {outboundLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2 w-4 rounded bg-[var(--color-warning)]" />
          {returnToSupplierLabel}
        </span>
        {hasPartialToday ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-[var(--color-ink-muted)]" />
            {partialTodayLabel}
          </span>
        ) : null}
      </div>

      <div className="w-full overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full"
          role="img"
          aria-label="Daily Boundary Flows Chart"
        >
          {days.length > 0 ? (
            <>
              <polyline
                fill="none"
                stroke="var(--color-success)"
                strokeWidth="2"
                points={inboundPoints}
              />
              <polyline
                fill="none"
                stroke="var(--color-accent)"
                strokeWidth="2"
                points={outboundPoints}
              />
              <polyline
                fill="none"
                stroke="var(--color-warning)"
                strokeDasharray="2 3"
                strokeWidth="2"
                points={returnPoints}
              />
              {partialSegmentDays.length === 2 ? (
                <>
                  <polyline
                    fill="none"
                    stroke="var(--color-success)"
                    strokeDasharray="6 4"
                    strokeWidth="2"
                    points={buildPartialSegment((d) => d.inboundQuantity)}
                  />
                  <polyline
                    fill="none"
                    stroke="var(--color-accent)"
                    strokeDasharray="6 4"
                    strokeWidth="2"
                    points={buildPartialSegment((d) => d.outboundQuantity)}
                  />
                  <polyline
                    fill="none"
                    stroke="var(--color-warning)"
                    strokeDasharray="6 4"
                    strokeWidth="2"
                    points={buildPartialSegment((d) => d.returnToSupplierQuantity)}
                  />
                  <line
                    x1={partialX.toFixed(1)}
                    y1={padY}
                    x2={partialX.toFixed(1)}
                    y2={padY + plotH}
                    stroke="var(--color-border)"
                    strokeDasharray="3 3"
                    strokeWidth="1"
                  />
                </>
              ) : null}
            </>
          ) : null}
        </svg>
      </div>

      <div className="sr-only">
        <table>
          <thead>
            <tr>
              <th>Day</th>
              <th>{inboundLabel}</th>
              <th>{outboundLabel}</th>
              <th>{returnToSupplierLabel}</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.day}>
                <td>{d.isPartialToday ? `${d.day} (${partialTodayLabel})` : d.day}</td>
                <td>{d.inboundQuantity}</td>
                <td>{d.outboundQuantity}</td>
                <td>{d.returnToSupplierQuantity}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
