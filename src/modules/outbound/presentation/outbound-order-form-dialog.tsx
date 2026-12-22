"use client";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import {
  Button,
  CheckboxField,
  FormDialog,
  SelectField,
  TextAreaField,
  TextField,
} from "@/shared/ui";
import type { OutboundOrderDetailDto, OutboundOrderDirectoryItem } from "../application/types";

export interface OutboundPartnerOption {
  readonly id: string;
  readonly name: string;
  readonly roleType: string;
}

export interface OutboundSkuOption {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly baseUom: string;
}

interface LineDraft {
  readonly key: string;
  readonly skuId: string;
  readonly quantity: string;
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
  const [isVip, setIsVip] = useState(false);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<readonly LineDraft[]>([
    { key: "line-1", skuId: skus[0]?.id ?? "", quantity: "1" },
  ]);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMessage(null);
    if (editingOrder) {
      setOrderNumber(editingOrder.orderNumber);
      setPartnerId(editingOrder.partnerId);
      setIsVip(editingOrder.isVip);
      setNotes(editingDetail?.order.notes ?? "");
      if (editingDetail && editingDetail.lines.length > 0) {
        setLines(
          editingDetail.lines.map((line, index) => ({
            key: line.id || `line-${index + 1}`,
            skuId: line.skuId,
            quantity: String(line.requestedQuantity),
          })),
        );
      } else {
        setLines([{ key: "line-1", skuId: skus[0]?.id ?? "", quantity: "1" }]);
      }
    } else {
      setOrderNumber("");
      setPartnerId(partners[0]?.id ?? "");
      setIsVip(false);
      setNotes("");
      setLines([{ key: "line-1", skuId: skus[0]?.id ?? "", quantity: "1" }]);
    }
  }, [open, editingOrder, editingDetail, partners, skus]);

  function handleAddLine() {
    setLines((prev) => [
      ...prev,
      {
        key: `line-${Date.now()}-${prev.length + 1}`,
        skuId: skus[0]?.id ?? "",
        quantity: "1",
      },
    ]);
  }

  function handleRemoveLine(key: string) {
    setLines((prev) => (prev.length > 1 ? prev.filter((item) => item.key !== key) : prev));
  }

  function handleLineChange(key: string, field: "skuId" | "quantity", value: string) {
    setLines((prev) => prev.map((item) => (item.key === key ? { ...item, [field]: value } : item)));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setErrorMessage(null);

    try {
      const payload = editingOrder
        ? {
            partnerId,
            isVip,
            notes: notes.trim() || null,
            lines: lines.map((line) => ({
              skuId: line.skuId,
              quantity: Number.parseInt(line.quantity, 10) || 1,
            })),
          }
        : {
            orderNumber: orderNumber.trim().toUpperCase(),
            partnerId,
            isVip,
            notes: notes.trim() || null,
            lines: lines.map((line) => ({
              skuId: line.skuId,
              quantity: Number.parseInt(line.quantity, 10) || 1,
            })),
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
          readonly error?: { readonly message?: string };
        } | null;
        setErrorMessage(body?.error?.message ?? `Request failed (${response.status})`);
        return;
      }

      onOpenChange(false);
      onSaved();
    } catch {
      setErrorMessage("Network error while saving outbound order.");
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
      submitLabel={isEdit ? t("form.saveSubmit") : t("form.createSubmit")}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <div className="space-y-3" data-testid="outbound-order-form">
        <TextField
          label={t("form.orderNumberLabel")}
          value={orderNumber}
          onChange={(event) => setOrderNumber(event.target.value)}
          placeholder="ORD-2026-0001"
          disabled={isEdit}
          className="min-h-11"
        />

        <SelectField
          label={t("form.partnerLabel")}
          value={partnerId}
          onChange={(event) => setPartnerId(event.target.value)}
          options={partners.map((partner) => ({
            value: partner.id,
            label: `${partner.name} (${partner.roleType})`,
          }))}
          className="min-h-11"
        />

        <CheckboxField label={t("form.vipLabel")} checked={isVip} onCheckedChange={setIsVip} />

        <TextAreaField
          label={t("supervisor.notesLabel")}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={2}
        />

        <div className="space-y-2 border-t border-[var(--color-border)] pt-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-[var(--color-ink)]">
              {t("form.linesHeading")}
            </h3>
            <Button type="button" variant="secondary" className="min-h-11" onClick={handleAddLine}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{t("form.addLine")}</span>
            </Button>
          </div>

          {lines.map((line) => (
            <div
              key={line.key}
              className="grid grid-cols-1 gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] p-2 sm:grid-cols-[1fr_7rem_auto] sm:items-end"
            >
              <SelectField
                label={t("form.skuLabel")}
                value={line.skuId}
                onChange={(event) => handleLineChange(line.key, "skuId", event.target.value)}
                options={skus.map((sku) => ({
                  value: sku.id,
                  label: `${sku.code} — ${sku.name} (${sku.baseUom})`,
                }))}
                className="min-h-11"
              />
              <TextField
                label={t("form.quantityLabel")}
                type="number"
                min={1}
                value={line.quantity}
                onChange={(event) => handleLineChange(line.key, "quantity", event.target.value)}
                className="min-h-11"
              />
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
          ))}
        </div>
      </div>
    </FormDialog>
  );
}
