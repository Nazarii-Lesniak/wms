import type { ReactNode } from "react";

export interface DataTableColumn<TRow> {
  readonly key: string;
  readonly header: string;
  readonly align?: "left" | "right";
  readonly renderCell: (row: TRow) => ReactNode;
}

export interface DataTableProps<TRow> {
  readonly rows: readonly TRow[];
  readonly getRowKey: (row: TRow) => string;
  readonly columns: readonly DataTableColumn<TRow>[];
  readonly renderMobileCard: (row: TRow) => ReactNode;
  readonly emptyState?: ReactNode;
}

export function DataTable<TRow>({
  rows,
  getRowKey,
  columns,
  renderMobileCard,
  emptyState,
}: DataTableProps<TRow>) {
  if (rows.length === 0) {
    return <>{emptyState ?? null}</>;
  }

  return (
    <div className="w-full">
      {/* Desktop high-density table (>= 768px) */}
      <div className="hidden overflow-x-auto rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="sticky top-0 bg-[var(--color-surface-muted)] text-xs font-semibold uppercase tracking-wide text-[var(--color-ink-muted)]">
            <tr>
              {columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  className={`border-b border-[var(--color-border)] px-4 py-3 ${
                    column.align === "right" ? "text-right tabular-nums" : "text-left"
                  }`}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--color-border)]">
            {rows.map((row) => (
              <tr key={getRowKey(row)} className="hover:bg-[var(--color-surface-muted)]/60">
                {columns.map((column) => (
                  <td
                    key={column.key}
                    className={`px-4 py-3 align-middle text-[var(--color-ink)] ${
                      column.align === "right" ? "text-right tabular-nums" : "text-left"
                    }`}
                  >
                    {column.renderCell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked operational cards (< 768px) */}
      <div className="space-y-3 md:hidden">
        {rows.map((row) => (
          <div
            key={getRowKey(row)}
            className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4"
          >
            {renderMobileCard(row)}
          </div>
        ))}
      </div>
    </div>
  );
}
