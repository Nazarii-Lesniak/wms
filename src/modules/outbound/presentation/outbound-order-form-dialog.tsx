"use client";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import { Button, FormDialog, SelectField, TextAreaField, TextField } from "@/shared/ui";
import type { OutboundOrderDetailDto, OutboundOrderDirectoryItem } from "../application/types";
import { mapOutboundActionError } from "./outbound-error-mapper";

export interface OutboundPartnerOption {
  readonly id: string;
  readonly name: string;
  readonly roleType: string;
}

export interface OutboundSkuPackagingOption {
  readonly id: string;
  readonly name: string;
  readonly baseUomMultiplier: number;
}

export interface OutboundSkuOption {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly baseUom: string;
  readonly packagings?: readonly OutboundSkuPackagingOption[];
}

export interface OutboundOrderFormDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly warehouseId: string;
  readonly editingOrder?: OutboundOrderDirectoryItem | null;
  readonly editingDetail?: OutboundOrderDetailDto | null;
  readonly partners: readonly OutboundPartnerOption[];
  readonly skus: readonly OutboundSkuOption[];
  readonly onSaved: () => void;
}

interface LineDraft {
  readonly key: string;
  readonly skuId: string;
  readonly skuPackagingId: string;
  readonly quantity: string;
}

export function OutboundOrderFormDialog({
  open,
  onOpenChange,
  warehouseId,
  editingOrder,
  editingDetail,
  partners,
  skus,
  onSaved,
}: OutboundOrderFormDialogProps) {
  const t = useTranslations("outbound");
  const isEdit = Boolean(editingOrder);

  const [orderNumber, setOrderNumber] = useState("");
  const [partnerId, setPartnerId] = useState(partners[0]?.id ?? "");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<readonly LineDraft[]>([
    { key: "line-1", skuId: skus[0]?.id ?? "", skuPackagingId: "", quantity: "1" },
  ]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);

    if (!editingOrder) {
      setOrderNumber("");
      setPartnerId(partners[0]?.id ?? "");
      setNotes("");
      setLines([{ key: "line-1", skuId: skus[0]?.id ?? "", skuPackagingId: "", quantity: "1" }]);
      setLoadingDetail(false);
      return;
    }

    setOrderNumber(editingOrder.orderNumber);
    setPartnerId(editingOrder.partnerId);

    if (editingDetail && editingDetail.order.id === editingOrder.id) {
      setNotes(editingDetail.order.notes ?? "");
      setLines(
        editingDetail.lines.length > 0
          ? editingDetail.lines.map((line, index) => ({
              key: line.id || `line-${index + 1}`,
              skuId: line.skuId,
              skuPackagingId: line.skuPackagingId ?? "",
              quantity: String(line.requestedQuantity),
            }))
          : [{ key: "line-1", skuId: skus[0]?.id ?? "", skuPackagingId: "", quantity: "1" }],
      );
      setLoadingDetail(false);
      return;
    }

    // Fetch existing lines and notes before allowing edit save so existing lines are never overwritten.
    let cancelled = false;
    setLoadingDetail(true);
    fetch(`/api/w/${warehouseId}/outbound/orders/${editingOrder.id}`, { cache: "no-store" })
      .then(async (response) => {
        if (response.status < 200 || response.status >= 300) {
          throw new Error(`HTTP ${response.status}`);
        }
        return (await response.json()) as OutboundOrderDetailDto;
      })
      .then((detail) => {
        if (cancelled) return;
        setNotes(detail.order.notes ?? "");
        setLines(
          detail.lines.length > 0
            ? detail.lines.map((line, index) => ({
                key: line.id || `line-${index + 1}`,
                skuId: line.skuId,
                skuPackagingId: line.skuPackagingId ?? "",
                quantity: String(line.requestedQuantity),
              }))
            : [{ key: "line-1", skuId: skus[0]?.id ?? "", skuPackagingId: "", quantity: "1" }],
        );
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMessage(t("errors.loadFailed"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, editingOrder, editingDetail, partners, skus, warehouseId, t]);

  function handleAddLine() {
    setLines((prev) => [
      ...prev,
      {
        key: `line-${Date.now()}-${prev.length + 1}`,
        skuId: skus[0]?.id ?? "",
        skuPackagingId: "",
        quantity: "1",
      },
    ]);
  }

  function handleRemoveLine(key: string) {
    setLines((prev) => (prev.length > 1 ? prev.filter((item) => item.key !== key) : prev));
  }

  function handleLineChange(
    key: string,
    field: "skuId" | "skuPackagingId" | "quantity",
    value: string,
  ) {
    setLines((prev) =>
      prev.map((item) => {
        if (item.key !== key) return item;
        if (field === "skuId") {
          return { ...item, skuId: value, skuPackagingId: "" };
        }
        return { ...item, [field]: value };
      }),
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);

    if (!isEdit && !/^[A-Z0-9_-]{1,40}$/.test(orderNumber.trim().toUpperCase())) {
      setErrorMessage(t("errors.invalidOrderNumber"));
      return;
    }

    const parsedLines: Array<{
      skuId: string;
      skuPackagingId: string | null;
      requestedQuantity: number;
    }> = [];
    const seenSkuIds = new Set<string>();
    for (const line of lines) {
      const trimmed = line.quantity.trim();
      const parsedQuantity = Number(trimmed);
      if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1) {
        setErrorMessage(t("errors.invalidQuantity"));
        return;
      }
      if (!line.skuId || seenSkuIds.has(line.skuId)) {
        setErrorMessage(t("errors.duplicateSku"));
        return;
      }
      seenSkuIds.add(line.skuId);
      parsedLines.push({
        skuId: line.skuId,
        skuPackagingId: line.skuPackagingId || null,
        requestedQuantity: parsedQuantity,
      });
    }

    setPending(true);
    try {
      const payload = editingOrder
        ? {
            partnerId,
            notes: notes.trim() || null,
            lines: parsedLines,
          }
        : {
            orderNumber: orderNumber.trim().toUpperCase(),
            partnerId,
            notes: notes.trim() || null,
            lines: parsedLines,
          };

      const url = editingOrder
        ? `/api/w/${warehouseId}/outbound/orders/${editingOrder.id}`
        : `/api/w/${warehouseId}/outbound/orders`;

      const response = await fetch(url, {
        method: editingOrder ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (response.status < 200 || response.status >= 300) {
        const body = (await response.json().catch(() => null)) as {
          readonly code?: string;
          readonly details?: {
            readonly reason?: string;
            readonly requestedQuantity?: number;
            readonly availableQuantity?: number;
            readonly shortfall?: number;
            readonly nonStorageAvailableQuantity?: number;
          };
        } | null;
        setErrorMessage(
          body?.code
            ? mapOutboundActionError(t as never, {
                errorCode: body.code,
                errorReason: body.details?.reason,
                errorDetails: body.details,
              })
            : t("errors.saveFailed"),
        );
        return;
      }

      onOpenChange(false);
      onSaved();
    } catch {
      setErrorMessage(t("errors.networkError"));
    } finally {
      setPending(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={isEdit ? t("editOrder") : t("createOrder")}
      description={isEdit ? t("form.editDescription") : t("form.createDescription")}
      errorMessage={errorMessage}
      cancelLabel={t("form.cancel")}
      submitLabel={isEdit ? t("form.saveChanges") : t("form.createSubmit")}
      pending={pending || loadingDetail}
      submitDisabled={pending || loadingDetail || !partnerId || lines.length === 0}
      onSubmit={handleSubmit}
    >
      <div className="space-y-4" data-testid="outbound-order-form">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextField
            label={t("form.orderNumberLabel")}
            value={orderNumber}
            onChange={(event) => setOrderNumber(event.target.value)}
            disabled={isEdit}
            placeholder="OUT-2026-0001"
            required
          />
          <SelectField
            label={t("form.partnerLabel")}
            value={partnerId}
            onChange={(event) => setPartnerId(event.target.value)}
            options={partners.map((partner) => ({
              value: partner.id,
              label: partner.name,
            }))}
            required
          />
        </div>

        <TextAreaField
          label={t("form.notesLabel")}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          maxLength={1000}
          rows={2}
        />

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[var(--color-ink)]">
              {t("form.linesTitle")}
            </span>
            <Button type="button" variant="secondary" className="min-h-11" onClick={handleAddLine}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t("form.addLine")}</span>
            </Button>
          </div>

          <div className="space-y-2">
            {lines.map((line) => {
              const selectedSku = skus.find((sku) => sku.id === line.skuId);
              const packagingOptions = selectedSku?.packagings ?? [];
              return (
                <div
                  key={line.key}
                  className="grid grid-cols-1 gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-3 sm:grid-cols-[1fr_180px_120px_auto]"
                >
                  <SelectField
                    label={t("form.skuLabel")}
                    value={line.skuId}
                    onChange={(event) => handleLineChange(line.key, "skuId", event.target.value)}
                    options={skus.map((sku) => ({
                      value: sku.id,
                      label: `${sku.code} — ${sku.name} (${sku.baseUom})`,
                    }))}
                  />
                  <SelectField
                    label={t("form.packagingLabel")}
                    value={line.skuPackagingId}
                    onChange={(event) =>
                      handleLineChange(line.key, "skuPackagingId", event.target.value)
                    }
                    options={[
                      { value: "", label: t("form.baseUnitOption") },
                      ...packagingOptions.map((pkg) => ({
                        value: pkg.id,
                        label: `${pkg.name} (${pkg.baseUomMultiplier}x)`,
                      })),
                    ]}
                  />
                  <TextField
                    label={t("form.quantityLabel")}
                    type="number"
                    min={1}
                    step={1}
                    value={line.quantity}
                    onChange={(event) => handleLineChange(line.key, "quantity", event.target.value)}
                  />
                  <div className="flex items-end">
                    <Button
                      type="button"
                      variant="secondary"
                      className="min-h-11"
                      disabled={lines.length <= 1}
                      onClick={() => handleRemoveLine(line.key)}
                      aria-label={t("form.removeLine")}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </FormDialog>
  );
}
