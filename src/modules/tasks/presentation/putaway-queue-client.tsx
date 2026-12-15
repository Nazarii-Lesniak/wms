"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { type LabelItemInput, LabelPrintDialog } from "@/shared/labels";
import { useIdleVisibilityGate } from "@/shared/polling";
import {
  Button,
  DataTable,
  type DataTableColumn,
  EmptyState,
  ErrorAlert,
  StatusBadge,
  type StatusBadgeVariant,
  Toast,
} from "@/shared/ui";
import type { WarehouseTaskStatus } from "../domain";
import type { WarehouseTaskDirectoryItem } from "../infrastructure";
import { claimPutawayTaskAction } from "./actions";
import { ReclaimTaskDialog } from "./reclaim-task-dialog";

export interface PutawayBinOption {
  readonly id: string;
  readonly label: string;
}

export interface PutawayQueueClientProps {
  readonly warehouseId: string;
  readonly locale: string;
  readonly activeRole: string;
  readonly initialItems: readonly WarehouseTaskDirectoryItem[];
  readonly storageBins: readonly PutawayBinOption[];
}

function badgeVariantForTask(status: WarehouseTaskStatus): StatusBadgeVariant {
  switch (status) {
    case "open":
      return "info";
    case "in_progress":
      return "warning";
    case "completed":
      return "success";
    case "cancelled":
      return "danger";
  }
}

export function PutawayQueueClient({
  warehouseId,
  locale,
  activeRole,
  initialItems,
  storageBins,
}: PutawayQueueClientProps) {
  const t = useTranslations("tasks");
  const router = useRouter();
  const { isPollingActive, refetchInterval } = useIdleVisibilityGate(90_000);

  const [items, setItems] = useState<readonly WarehouseTaskDirectoryItem[]>(initialItems);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [reclaimTaskId, setReclaimTaskId] = useState<string | null>(null);
  const [labelsOpen, setLabelsOpen] = useState(false);

  const isPicker = activeRole === "picker";
  const isSupervisor = activeRole === "warehouse_manager" || activeRole === "system_administrator";
  const canPrintLabels =
    activeRole === "receiver" || activeRole === "wms_operator" || activeRole === "picker";

  async function refreshFromApi(): Promise<void> {
    const response = await fetch(`/api/w/${warehouseId}/tasks?limit=50`);
    if (response.status === 200) {
      const payload = (await response.json()) as {
        items?: readonly WarehouseTaskDirectoryItem[];
      };
      if (Array.isArray(payload.items)) {
        setItems(payload.items);
      }
    }
  }

  useEffect(() => {
    if (!refetchInterval) {
      return;
    }
    const timer = window.setInterval(() => {
      void refreshFromApi();
    }, refetchInterval);
    return () => window.clearInterval(timer);
  });

  const labelItems: LabelItemInput[] = storageBins.slice(0, 10).map((bin) => ({
    kind: "bin",
    code: bin.label,
    title: "Storage Bin",
    barcode: bin.label,
    batchCode: null,
    expiryDate: null,
    copies: 1,
  }));

  async function handleClaim(taskId: string): Promise<void> {
    setErrorMessage(null);
    const result = await claimPutawayTaskAction(warehouseId, taskId);
    if (!result.ok) {
      setErrorMessage(result.errorMessage ?? "Failed to claim task.");
      return;
    }
    setToastMessage("Task claimed.");
    router.push(`/${locale}/w/${warehouseId}/tasks/${taskId}`);
    router.refresh();
  }

  const columns: DataTableColumn<WarehouseTaskDirectoryItem>[] = [
    {
      key: "sku",
      header: "SKU",
      renderCell: (row) => `${row.skuCode} — ${row.skuName}`,
    },
    {
      key: "source",
      header: "Source -> Target",
      renderCell: (row) =>
        `${row.sourceBinAddress} -> ${row.targetBinAddress ?? (row.needsTargetBin ? "Needs Target Bin" : "—")}`,
    },
    {
      key: "status",
      header: "Status",
      renderCell: (row) => (
        <StatusBadge variant={badgeVariantForTask(row.status)}>{row.status}</StatusBadge>
      ),
    },
    {
      key: "quantity",
      header: "Quantity",
      align: "right",
      renderCell: (row) => row.quantity,
    },
    {
      key: "actions",
      header: "Actions",
      align: "right",
      renderCell: (row) => (
        <div className="flex justify-end gap-2">
          {isPicker && row.status === "open" ? (
            <Button type="button" variant="primary" onClick={() => void handleClaim(row.id)}>
              {t("claim")}
            </Button>
          ) : null}
          {isPicker && row.status === "in_progress" ? (
            <Link href={`/${locale}/w/${warehouseId}/tasks/${row.id}`}>
              <Button type="button" variant="secondary">
                {t("openTask")}
              </Button>
            </Link>
          ) : null}
          {isSupervisor && row.status === "in_progress" ? (
            <Button type="button" variant="danger" onClick={() => setReclaimTaskId(row.id)}>
              {t("reclaim")}
            </Button>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--color-ink)]">{t("title")}</h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{t("subtitle")}</p>
        </div>
        {canPrintLabels ? (
          <Button type="button" variant="secondary" onClick={() => setLabelsOpen(true)}>
            {t("printLabels")}
          </Button>
        ) : null}
      </div>

      {!isPollingActive ? <ErrorAlert variant="info" message={t("pollingPaused")} /> : null}
      {errorMessage ? <ErrorAlert variant="error" message={errorMessage} /> : null}

      <DataTable
        rows={items}
        getRowKey={(row) => row.id}
        columns={columns}
        emptyState={<EmptyState title={t("emptyTitle")} description={t("emptyDescription")} />}
        renderMobileCard={(row) => (
          <div className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
            <div className="flex items-center justify-between">
              <span className="font-medium">{row.skuCode}</span>
              <StatusBadge variant={badgeVariantForTask(row.status)}>{row.status}</StatusBadge>
            </div>
            <p className="text-xs text-[var(--color-ink-muted)]">
              {row.sourceBinAddress} -&gt; {row.targetBinAddress ?? "Needs Target Bin"} ·{" "}
              {row.quantity} units
            </p>
          </div>
        )}
      />

      {reclaimTaskId ? (
        <ReclaimTaskDialog
          open={Boolean(reclaimTaskId)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) {
              setReclaimTaskId(null);
            }
          }}
          warehouseId={warehouseId}
          taskId={reclaimTaskId}
          onSuccess={() => {
            setToastMessage("Task reclaimed and re-queued.");
            router.refresh();
            void refreshFromApi();
          }}
        />
      ) : null}

      <LabelPrintDialog open={labelsOpen} onOpenChange={setLabelsOpen} items={labelItems} />
      <Toast message={toastMessage} variant="success" onDismiss={() => setToastMessage(null)} />
    </div>
  );
}
