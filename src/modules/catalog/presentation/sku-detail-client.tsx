"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorAlert,
  MediaThumbnail,
  StatusBadge,
  Toast,
} from "@/shared/ui";
import type { BatchDto, SkuCategorySummaryDto, SkuDetailDto, SkuPackagingDto } from "../service";
import {
  deactivateSkuAction,
  deactivateSkuPackagingAction,
  deleteBatchAction,
  deleteSkuAction,
  deleteSkuPackagingAction,
  reactivateSkuAction,
  reactivateSkuPackagingAction,
} from "./actions";
import { BatchFormDialog } from "./batch-form-dialog";
import { BatchHoldDialog } from "./batch-hold-dialog";
import { PackagingFormDialog } from "./packaging-form-dialog";
import { SkuFormDialog } from "./sku-form-dialog";

export interface SkuDetailClientProps {
  readonly locale: string;
  readonly warehouseId: string;
  readonly detail: SkuDetailDto;
  readonly categories: readonly SkuCategorySummaryDto[];
}

export function SkuDetailClient({ locale, warehouseId, detail, categories }: SkuDetailClientProps) {
  const t = useTranslations();
  const router = useRouter();
  const { sku, categoryName, thumbnailUrl, packagingTiers, batches, capabilities } = detail;

  const [editSkuOpen, setEditSkuOpen] = useState(false);
  const [packagingDialog, setPackagingDialog] = useState<{
    readonly open: boolean;
    readonly mode: "create" | "edit";
    readonly packaging: SkuPackagingDto | null;
  }>({ open: false, mode: "create", packaging: null });

  const [batchDialog, setBatchDialog] = useState<{
    readonly open: boolean;
    readonly mode: "create" | "edit";
    readonly batch: BatchDto | null;
  }>({ open: false, mode: "create", batch: null });

  const [holdDialog, setHoldDialog] = useState<{
    readonly open: boolean;
    readonly mode: "hold" | "release";
    readonly batch: BatchDto | null;
  }>({ open: false, mode: "hold", batch: null });

  const [confirmState, setConfirmState] = useState<{
    readonly title: string;
    readonly variant: "primary" | "danger";
    readonly onExecute: () => Promise<{
      readonly ok: boolean;
      readonly errorKey?: string;
      readonly errorParams?: Readonly<Record<string, string | number>>;
      readonly noticeKey?: string;
      readonly redirectCatalog?: boolean;
    }>;
  } | null>(null);
  const [confirmPending, setConfirmPending] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [affectedWarning, setAffectedWarning] = useState<string | null>(null);

  async function runConfirm() {
    if (!confirmState) return;
    setConfirmPending(true);
    setConfirmError(null);
    const result = await confirmState.onExecute();
    setConfirmPending(false);
    if (!result.ok) {
      setConfirmError(
        result.errorKey ? t(result.errorKey, result.errorParams) : t("errors.INTERNAL_ERROR"),
      );
      return;
    }
    setConfirmState(null);
    if (result.noticeKey) {
      setToastMessage(t(result.noticeKey));
    }
    if (result.redirectCatalog) {
      router.push(`/${locale}/w/${warehouseId}/catalog`);
    } else {
      router.refresh();
    }
  }

  return (
    <div className="space-y-6">
      {toastMessage && (
        <Toast message={toastMessage} variant="success" onDismiss={() => setToastMessage(null)} />
      )}
      {affectedWarning && <ErrorAlert variant="warning" message={affectedWarning} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/${locale}/w/${warehouseId}/catalog`}
          className="inline-flex min-h-11 items-center text-sm font-medium text-[var(--color-accent)] hover:underline"
        >
          ← {t("catalog.backToCatalog")}
        </Link>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4 rounded-[var(--radius-lg)] border border-slate-200 bg-[var(--color-surface)] p-4 dark:border-slate-700">
        <div className="flex items-start gap-4">
          <MediaThumbnail src={thumbnailUrl} alt={sku.name} size="lg" />
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm text-[var(--color-ink-muted)]">{sku.skuCode}</span>
              <StatusBadge variant={sku.isActive ? "success" : "neutral"}>
                {sku.isActive ? t("catalog.status.active") : t("catalog.status.inactive")}
              </StatusBadge>
              {sku.trackBatches && (
                <StatusBadge variant="info">{t("catalog.status.batchTracked")}</StatusBadge>
              )}
              {sku.requiresExpiry && (
                <StatusBadge variant="warning">{t("catalog.status.expiryRequired")}</StatusBadge>
              )}
            </div>
            <h1 className="text-xl font-semibold text-[var(--color-ink)]">{sku.name}</h1>
            <p className="text-sm text-[var(--color-ink-muted)]">
              {categoryName ?? t("catalog.fields.noCategory")} · {t(`catalog.uoms.${sku.baseUom}`)}
              {sku.barcode ? ` · ${sku.barcode}` : ""}
            </p>
            {sku.description && (
              <p className="text-sm text-[var(--color-ink-muted)]">{sku.description}</p>
            )}
          </div>
        </div>

        {capabilities.canWriteCatalog && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setEditSkuOpen(true)}>
              {t("catalog.editSku")}
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                setConfirmError(null);
                setConfirmState({
                  title: sku.isActive ? t("catalog.deactivate") : t("catalog.reactivate"),
                  variant: "primary",
                  onExecute: async () => {
                    const result = sku.isActive
                      ? await deactivateSkuAction({ locale, warehouseId, skuId: sku.id })
                      : await reactivateSkuAction({ locale, warehouseId, skuId: sku.id });
                    return result.ok
                      ? {
                          ok: true,
                          noticeKey: sku.isActive
                            ? "catalog.notices.skuDeactivated"
                            : "catalog.notices.skuReactivated",
                        }
                      : result;
                  },
                });
              }}
            >
              {sku.isActive ? t("catalog.deactivate") : t("catalog.reactivate")}
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmError(null);
                setConfirmState({
                  title: t("catalog.deletePermanently"),
                  variant: "danger",
                  onExecute: async () => {
                    const result = await deleteSkuAction({ locale, warehouseId, skuId: sku.id });
                    return result.ok
                      ? { ok: true, noticeKey: "catalog.notices.skuDeleted", redirectCatalog: true }
                      : result;
                  },
                });
              }}
            >
              {t("catalog.deletePermanently")}
            </Button>
          </div>
        )}
      </div>

      <section className="space-y-3 rounded-[var(--radius-lg)] border border-slate-200 bg-[var(--color-surface)] p-4 dark:border-slate-700">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-medium text-[var(--color-ink)]">
            {t("catalog.fields.multiplier")}
          </h2>
          {capabilities.canWriteCatalog && sku.isActive && (
            <Button
              onClick={() => setPackagingDialog({ open: true, mode: "create", packaging: null })}
            >
              {t("catalog.addPackaging")}
            </Button>
          )}
        </div>

        {packagingTiers.length === 0 ? (
          <EmptyState
            title={t("catalog.emptyPackaging")}
            description={t("catalog.emptyDescription")}
          />
        ) : (
          <ul className="divide-y divide-slate-200 dark:divide-slate-700">
            {packagingTiers.map((tier) => (
              <li key={tier.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-[var(--color-ink)]">{tier.tierName}</span>
                    <span className="tabular-nums text-sm text-[var(--color-ink-muted)]">
                      ×{tier.baseUomMultiplier} {t(`catalog.uoms.${sku.baseUom}`)}
                    </span>
                    <StatusBadge variant={tier.isActive ? "success" : "neutral"}>
                      {tier.isActive ? t("catalog.status.active") : t("catalog.status.inactive")}
                    </StatusBadge>
                  </div>
                  {tier.barcode && (
                    <p className="font-mono text-xs text-[var(--color-ink-muted)]">
                      {tier.barcode}
                    </p>
                  )}
                </div>

                {capabilities.canWriteCatalog && (
                  <div className="flex flex-wrap gap-1.5">
                    <Button
                      variant="secondary"
                      onClick={() =>
                        setPackagingDialog({ open: true, mode: "edit", packaging: tier })
                      }
                    >
                      {t("catalog.editPackaging")}
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setConfirmError(null);
                        setConfirmState({
                          title: tier.isActive ? t("catalog.deactivate") : t("catalog.reactivate"),
                          variant: "primary",
                          onExecute: async () => {
                            const result = tier.isActive
                              ? await deactivateSkuPackagingAction({
                                  locale,
                                  warehouseId,
                                  skuId: sku.id,
                                  packagingId: tier.id,
                                })
                              : await reactivateSkuPackagingAction({
                                  locale,
                                  warehouseId,
                                  skuId: sku.id,
                                  packagingId: tier.id,
                                });
                            return result.ok
                              ? { ok: true, noticeKey: "catalog.notices.packagingSaved" }
                              : result;
                          },
                        });
                      }}
                    >
                      {tier.isActive ? t("catalog.deactivate") : t("catalog.reactivate")}
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => {
                        setConfirmError(null);
                        setConfirmState({
                          title: t("catalog.deletePermanently"),
                          variant: "danger",
                          onExecute: async () => {
                            const result = await deleteSkuPackagingAction({
                              locale,
                              warehouseId,
                              skuId: sku.id,
                              packagingId: tier.id,
                            });
                            return result.ok
                              ? { ok: true, noticeKey: "catalog.notices.packagingDeleted" }
                              : result;
                          },
                        });
                      }}
                    >
                      {t("catalog.deletePermanently")}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3 rounded-[var(--radius-lg)] border border-slate-200 bg-[var(--color-surface)] p-4 dark:border-slate-700">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-medium text-[var(--color-ink)]">
            {t("catalog.fields.batchNumber")}
          </h2>
          {capabilities.canWriteCatalog && sku.isActive && sku.trackBatches && (
            <Button onClick={() => setBatchDialog({ open: true, mode: "create", batch: null })}>
              {t("catalog.registerBatch")}
            </Button>
          )}
        </div>

        {batches.length === 0 ? (
          <EmptyState
            title={
              sku.trackBatches ? t("catalog.emptyBatches") : t("catalog.batchTrackingDisabled")
            }
            description={t("catalog.emptyDescription")}
          />
        ) : (
          <div className="space-y-3">
            {batches.map(({ batch, holdHistory }) => (
              <div
                key={batch.id}
                className="space-y-2 rounded-[var(--radius-md)] border border-slate-200 p-3 dark:border-slate-700"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-medium text-[var(--color-ink)]">
                      {batch.batchNumber}
                    </span>
                    <StatusBadge variant={batch.isHeld ? "danger" : "success"}>
                      {batch.isHeld ? t("catalog.status.held") : t("catalog.status.unheld")}
                    </StatusBadge>
                    {batch.currentHoldReasonCode && (
                      <span className="text-xs text-rose-700 dark:text-rose-300">
                        {t(`catalog.holdReasons.${batch.currentHoldReasonCode}`)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {capabilities.canWriteCatalog && (
                      <>
                        <Button
                          variant="secondary"
                          onClick={() => setBatchDialog({ open: true, mode: "edit", batch })}
                        >
                          {t("catalog.editBatchDates")}
                        </Button>
                        <Button
                          variant="danger"
                          onClick={() => {
                            setConfirmError(null);
                            setConfirmState({
                              title: t("catalog.deletePermanently"),
                              variant: "danger",
                              onExecute: async () => {
                                const result = await deleteBatchAction({
                                  locale,
                                  warehouseId,
                                  skuId: sku.id,
                                  batchId: batch.id,
                                });
                                return result.ok
                                  ? { ok: true, noticeKey: "catalog.notices.batchDeleted" }
                                  : result;
                              },
                            });
                          }}
                        >
                          {t("catalog.deletePermanently")}
                        </Button>
                      </>
                    )}

                    {capabilities.canManageBatchHold && (
                      <Button
                        variant={batch.isHeld ? "primary" : "danger"}
                        onClick={() =>
                          setHoldDialog({
                            open: true,
                            mode: batch.isHeld ? "release" : "hold",
                            batch,
                          })
                        }
                      >
                        {batch.isHeld ? t("catalog.liftHold") : t("catalog.placeHold")}
                      </Button>
                    )}
                  </div>
                </div>

                <p className="text-xs text-[var(--color-ink-muted)]">
                  {t("catalog.fields.manufacturedDate")}: {batch.manufacturedDate ?? "—"} ·{" "}
                  {t("catalog.fields.expiryDate")}: {batch.expiryDate ?? "—"}
                </p>

                {holdHistory.length > 0 && (
                  <ul className="space-y-1 border-t border-slate-200 pt-2 text-xs text-[var(--color-ink-muted)] dark:border-slate-700">
                    {holdHistory.map((event) => (
                      <li key={event.id} className="flex flex-wrap gap-2">
                        <span className="tabular-nums">
                          {new Date(event.createdAt).toISOString().slice(0, 16).replace("T", " ")}
                        </span>
                        <span className="font-medium text-[var(--color-ink)]">
                          {event.action === "hold"
                            ? t(`catalog.holdReasons.${event.reasonCode}`)
                            : t(`catalog.releaseReasons.${event.reasonCode}`)}
                        </span>
                        {event.actorDisplayName && <span>({event.actorDisplayName})</span>}
                        {event.note && <span>— {event.note}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      <SkuFormDialog
        open={editSkuOpen}
        mode="edit"
        locale={locale}
        warehouseId={warehouseId}
        categories={categories}
        sku={sku}
        thumbnailUrl={thumbnailUrl}
        baseUomLocked={detail.usageFlags.baseUomLocked}
        trackingFlagsLocked={detail.usageFlags.trackingFlagsLocked}
        barcodeLocked={detail.usageFlags.barcodeLocked}
        onOpenChange={setEditSkuOpen}
        onSuccess={() => {
          setToastMessage(t("catalog.notices.skuUpdated"));
          router.refresh();
        }}
      />

      <PackagingFormDialog
        open={packagingDialog.open}
        mode={packagingDialog.mode}
        locale={locale}
        warehouseId={warehouseId}
        skuId={sku.id}
        packaging={packagingDialog.packaging}
        multiplierLocked={
          packagingDialog.packaging
            ? (detail.packagingLocks[packagingDialog.packaging.id]?.multiplierLocked ?? false)
            : false
        }
        barcodeLocked={
          packagingDialog.packaging
            ? (detail.packagingLocks[packagingDialog.packaging.id]?.barcodeLocked ?? false)
            : false
        }
        onOpenChange={(open) => setPackagingDialog((prev) => ({ ...prev, open }))}
        onSuccess={() => {
          setToastMessage(t("catalog.notices.packagingSaved"));
          router.refresh();
        }}
      />

      <BatchFormDialog
        open={batchDialog.open}
        mode={batchDialog.mode}
        locale={locale}
        warehouseId={warehouseId}
        skuId={sku.id}
        requiresExpiry={sku.requiresExpiry}
        batch={batchDialog.batch}
        onOpenChange={(open) => setBatchDialog((prev) => ({ ...prev, open }))}
        onSuccess={() => {
          setToastMessage(t("catalog.notices.batchSaved"));
          router.refresh();
        }}
      />

      <BatchHoldDialog
        open={holdDialog.open}
        mode={holdDialog.mode}
        locale={locale}
        warehouseId={warehouseId}
        skuId={sku.id}
        batch={holdDialog.batch}
        onOpenChange={(open) => setHoldDialog((prev) => ({ ...prev, open }))}
        onSuccess={(result) => {
          setToastMessage(
            result.batch.isHeld
              ? t("catalog.notices.batchHeld")
              : t("catalog.notices.batchReleased"),
          );
          if (result.affectedActiveAllocationsCount > 0 || result.openPickingTasksCount > 0) {
            setAffectedWarning(
              t("catalog.notices.affectedAllocationsWarning", {
                allocations: result.affectedActiveAllocationsCount,
                pickingTasks: result.openPickingTasksCount,
              }),
            );
          } else {
            setAffectedWarning(null);
          }
          router.refresh();
        }}
      />

      <ConfirmDialog
        open={confirmState !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmState(null);
        }}
        title={confirmState?.title ?? ""}
        confirmLabel={confirmState?.title ?? t("common.confirm")}
        cancelLabel={t("common.cancel")}
        confirmVariant={confirmState?.variant ?? "primary"}
        pending={confirmPending}
        onConfirm={runConfirm}
      >
        {confirmError && <ErrorAlert variant="error" message={confirmError} />}
      </ConfirmDialog>
    </div>
  );
}
