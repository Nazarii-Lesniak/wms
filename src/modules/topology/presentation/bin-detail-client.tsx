"use client";

import { ArrowLeft, Lock, LockOpen, Pencil, Power, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  Button,
  DataTable,
  type DataTableColumn,
  EmptyState,
  ErrorAlert,
  StatusBadge,
  Toast,
} from "@/shared/ui";
import type { TopologyCapabilities, ZoneType } from "../domain";
import type { BinFreezeEventDto, BinSummaryDto } from "../service";
import { BinFormDialog } from "./bin-form-dialog";
import { SoftFreezeDialog, type SoftFreezeTarget } from "./soft-freeze-dialog";
import { TopologyConfirmDialog, type TopologyConfirmTarget } from "./topology-confirm-dialog";

function formatLimitsSummary(
  bin: BinSummaryDto,
  unlimitedLabel: string,
  units: { readonly kg: string; readonly cm: string },
): string {
  const parts: string[] = [];
  if (bin.maxWeightKg !== null) {
    parts.push(`${bin.maxWeightKg} ${units.kg}`);
  }
  const dims = [bin.maxLengthCm, bin.maxWidthCm, bin.maxHeightCm].filter(
    (value): value is number => value !== null,
  );
  if (dims.length > 0) {
    parts.push(
      `${bin.maxLengthCm ?? "—"}×${bin.maxWidthCm ?? "—"}×${bin.maxHeightCm ?? "—"} ${units.cm}`,
    );
  }
  return parts.length > 0 ? parts.join(" · ") : unlimitedLabel;
}

export function buildDeletedBinRedirectHref(
  directoryHref: string,
  readinessWarningZoneType?: ZoneType,
): string {
  const [basePath, existingQuery = ""] = directoryHref.split("?");
  const params = new URLSearchParams(existingQuery);
  params.set("deleted", "1");
  if (readinessWarningZoneType) {
    params.set("readiness_warning", readinessWarningZoneType);
  }
  return `${basePath}?${params.toString()}`;
}

export interface BinActiveHoldBadgeItem {
  readonly id: string;
  readonly holdOrigin: string;
  readonly reasonCode: string;
  readonly isActive: boolean;
}

export interface BinDetailClientProps {
  readonly locale: string;
  readonly warehouseId: string;
  readonly bin: BinSummaryDto;
  readonly freezeHistory: readonly BinFreezeEventDto[];
  readonly activeHolds?: readonly BinActiveHoldBadgeItem[];
  readonly extraActions?: React.ReactNode;
  readonly capabilities: TopologyCapabilities;
  readonly backQueryString: string;
}

export function BinDetailClient({
  locale,
  warehouseId,
  bin,
  freezeHistory,
  activeHolds = [],
  extraActions,
  capabilities,
  backQueryString,
}: BinDetailClientProps) {
  const t = useTranslations();
  const router = useRouter();

  const [editOpen, setEditOpen] = useState(false);
  const [confirmTarget, setConfirmTarget] = useState<TopologyConfirmTarget | null>(null);
  const [freezeTarget, setFreezeTarget] = useState<SoftFreezeTarget | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [readinessWarningZoneType, setReadinessWarningZoneType] = useState<ZoneType | null>(null);

  const directoryHref = `/${locale}/w/${warehouseId}/topology${backQueryString ? `?${backQueryString}` : ""}`;

  const pseudoZoneSummary = [
    {
      id: bin.zoneId,
      warehouseId: bin.warehouseId,
      code: bin.zoneCode,
      displayName: bin.zoneDisplayName,
      zoneType: bin.zoneType,
      totalBinCount: 1,
      activeBinCount: bin.isActive ? 1 : 0,
      createdAt: bin.createdAt,
      updatedAt: bin.updatedAt,
    },
  ];

  const columns: DataTableColumn<BinFreezeEventDto>[] = [
    {
      key: "timestamp",
      header: t("topology.fields.timestamp"),
      renderCell: (row) => (
        <span className="tabular-nums text-xs text-[var(--color-ink-muted)]">
          {new Date(row.createdAt).toLocaleString(locale === "uk" ? "uk-UA" : "en-US")}
        </span>
      ),
    },
    {
      key: "action",
      header: t("topology.fields.action"),
      renderCell: (row) => (
        <StatusBadge variant={row.action === "freeze" ? "warning" : "success"}>
          {t(
            row.action === "freeze"
              ? "topology.badges.freezeAction"
              : "topology.badges.unblockAction",
          )}
        </StatusBadge>
      ),
    },
    {
      key: "reason",
      header: t("topology.fields.reasonCode"),
      renderCell: (row) =>
        t(
          row.action === "freeze"
            ? `topology.freezeReasons.${row.reasonCode}`
            : `topology.unblockReasons.${row.reasonCode}`,
        ),
    },
    {
      key: "note",
      header: t("topology.fields.note"),
      renderCell: (row) => (
        <span className="text-sm text-[var(--color-ink)]">{row.note ?? "—"}</span>
      ),
    },
    {
      key: "actor",
      header: t("topology.fields.actor"),
      renderCell: (row) => row.actorDisplayName ?? t("topology.badges.deletedActor"),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={directoryHref}
          className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{t("topology.backToDirectory")}</span>
        </Link>
      </div>

      <div className="flex flex-col gap-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-mono text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
              {bin.canonicalAddress}
            </h1>
            <StatusBadge variant={bin.isActive ? "success" : "neutral"}>
              {t(bin.isActive ? "topology.badges.active" : "topology.badges.inactive")}
            </StatusBadge>
            {bin.isFrozen ? (
              <StatusBadge variant="warning">
                {bin.currentFreezeReasonCode
                  ? t(`topology.freezeReasons.${bin.currentFreezeReasonCode}`)
                  : t("topology.badges.frozen")}
              </StatusBadge>
            ) : null}
            {activeHolds
              .filter((hold) => hold.isActive)
              .map((hold) => (
                <StatusBadge
                  key={hold.id}
                  variant={hold.holdOrigin === "manual" ? "danger" : "info"}
                >
                  {t(`audit.freezeHolds.origins.${hold.holdOrigin}`)}
                </StatusBadge>
              ))}
          </div>
          <p className="text-sm text-[var(--color-ink-muted)]">
            {bin.zoneCode} — {bin.zoneDisplayName} ({t(`topology.zoneTypes.${bin.zoneType}`)})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {capabilities.canConfigureTopology ? (
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={!bin.isActive || bin.isFrozen}
                onClick={() => setEditOpen(true)}
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
                <span>{t("topology.editBinCta")}</span>
              </Button>
              {bin.isActive ? (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={bin.isFrozen}
                  onClick={() =>
                    setConfirmTarget({
                      kind: "deactivateBin",
                      binId: bin.id,
                      canonicalAddress: bin.canonicalAddress,
                    })
                  }
                >
                  <Power className="h-4 w-4" aria-hidden="true" />
                  <span>{t("topology.deactivateCta")}</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="primary"
                  onClick={() =>
                    setConfirmTarget({
                      kind: "reactivateBin",
                      binId: bin.id,
                      canonicalAddress: bin.canonicalAddress,
                    })
                  }
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>{t("topology.reactivateCta")}</span>
                </Button>
              )}
              <Button
                type="button"
                variant="danger"
                disabled={bin.isFrozen}
                onClick={() =>
                  setConfirmTarget({
                    kind: "deleteBin",
                    binId: bin.id,
                    canonicalAddress: bin.canonicalAddress,
                  })
                }
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>{t("topology.deleteBinCta")}</span>
              </Button>
            </>
          ) : null}

          {capabilities.canManageSoftFreeze && bin.isActive ? (
            bin.isFrozen ? (
              <Button
                type="button"
                variant="primary"
                onClick={() =>
                  setFreezeTarget({
                    mode: "unblock",
                    binId: bin.id,
                    canonicalAddress: bin.canonicalAddress,
                  })
                }
              >
                <LockOpen className="h-4 w-4" aria-hidden="true" />
                <span>{t("topology.unblockCta")}</span>
              </Button>
            ) : (
              <Button
                type="button"
                variant="secondary"
                onClick={() =>
                  setFreezeTarget({
                    mode: "freeze",
                    binId: bin.id,
                    canonicalAddress: bin.canonicalAddress,
                  })
                }
              >
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>{t("topology.freezeCta")}</span>
              </Button>
            )
          ) : null}
          {extraActions}
        </div>
      </div>

      {readinessWarningZoneType ? (
        <ErrorAlert
          variant="warning"
          message={t("topology.readinessWarning", {
            zoneType: t(`topology.zoneTypes.${readinessWarningZoneType}`),
          })}
        />
      ) : null}

      <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
        <h2 className="mb-4 text-base font-semibold text-[var(--color-ink)]">
          {t("topology.detail.metadataTitle")}
        </h2>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-[var(--color-ink-muted)]">
              {t("topology.fields.tierLevel")}
            </dt>
            <dd className="mt-1 text-base font-semibold tabular-nums text-[var(--color-ink)]">
              {bin.tierLevel}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-[var(--color-ink-muted)]">
              {t("topology.fields.storageMode")}
            </dt>
            <dd className="mt-1 text-base font-semibold text-[var(--color-ink)]">
              {t(`topology.storageModes.${bin.storageMode}`)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-[var(--color-ink-muted)]">
              {t("topology.fields.pickSequence")}
            </dt>
            <dd className="mt-1 text-base font-semibold tabular-nums text-[var(--color-ink)]">
              {bin.pickSequence ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-[var(--color-ink-muted)]">
              {t("topology.fields.maxWeightKg")}
            </dt>
            <dd className="mt-1 text-base font-semibold tabular-nums text-[var(--color-ink)]">
              {formatLimitsSummary(bin, t("topology.fields.unlimited"), {
                kg: t("topology.units.kg"),
                cm: t("topology.units.cm"),
              })}
            </dd>
          </div>
        </dl>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[var(--color-ink)]">
          {t("topology.detail.historyTitle")}
        </h2>
        <DataTable
          rows={freezeHistory}
          getRowKey={(row) => row.id}
          columns={columns}
          emptyState={
            <EmptyState
              title={t("topology.detail.emptyHistoryTitle")}
              description={t("topology.detail.emptyHistoryDescription")}
            />
          }
          renderMobileCard={(row) => (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <StatusBadge variant={row.action === "freeze" ? "warning" : "success"}>
                  {t(
                    row.action === "freeze"
                      ? "topology.badges.freezeAction"
                      : "topology.badges.unblockAction",
                  )}
                </StatusBadge>
                <span className="text-xs tabular-nums text-[var(--color-ink-muted)]">
                  {new Date(row.createdAt).toLocaleString(locale === "uk" ? "uk-UA" : "en-US")}
                </span>
              </div>
              <p className="text-sm font-medium text-[var(--color-ink)]">
                {t(
                  row.action === "freeze"
                    ? `topology.freezeReasons.${row.reasonCode}`
                    : `topology.unblockReasons.${row.reasonCode}`,
                )}
              </p>
              {row.note ? (
                <p className="text-sm text-[var(--color-ink-muted)]">{row.note}</p>
              ) : null}
              <p className="text-xs text-[var(--color-ink-muted)]">
                {row.actorDisplayName ?? t("topology.badges.deletedActor")}
              </p>
            </div>
          )}
        />
      </section>

      <BinFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        locale={locale}
        warehouseId={warehouseId}
        zones={pseudoZoneSummary}
        bin={bin}
        onSuccess={(message) => {
          setToastMessage(message);
          router.refresh();
        }}
      />

      <TopologyConfirmDialog
        target={confirmTarget}
        onClose={() => setConfirmTarget(null)}
        locale={locale}
        warehouseId={warehouseId}
        onSuccess={({ toastMessage: message, readinessWarningZoneType: warningType }) => {
          if (confirmTarget?.kind === "deleteBin") {
            router.push(buildDeletedBinRedirectHref(directoryHref, warningType));
            return;
          }
          setToastMessage(message);
          setReadinessWarningZoneType(warningType ?? null);
          router.refresh();
        }}
      />

      <SoftFreezeDialog
        target={freezeTarget}
        onClose={() => setFreezeTarget(null)}
        locale={locale}
        warehouseId={warehouseId}
        onSuccess={({ toastMessage: message, readinessWarningZoneType: warningType }) => {
          setToastMessage(message);
          setReadinessWarningZoneType(warningType ?? null);
          router.refresh();
        }}
      />

      <Toast
        message={toastMessage}
        onDismiss={() => setToastMessage(null)}
        closeLabel={t("common.close")}
      />
    </div>
  );
}
