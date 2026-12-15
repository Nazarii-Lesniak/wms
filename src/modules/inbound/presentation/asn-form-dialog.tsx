"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useState } from "react";
import { Button, FormDialog, SelectField, TextAreaField, TextField } from "@/shared/ui";
import { createAsnAction } from "./actions";

export interface AsnSelectOption {
  readonly id: string;
  readonly label: string;
}

export interface AsnFormDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly warehouseId: string;
  readonly partners: readonly AsnSelectOption[];
  readonly skus: readonly AsnSelectOption[];
  readonly onSuccess: () => void;
}

export function AsnFormDialog({
  open,
  onOpenChange,
  warehouseId,
  partners,
  skus,
  onSuccess,
}: AsnFormDialogProps) {
  const t = useTranslations("inbound");
  const [asnNumber, setAsnNumber] = useState("");
  const [partnerId, setPartnerId] = useState(partners[0]?.id ?? "");
  const [expectedArrivalDate, setExpectedArrivalDate] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<
    Array<{ keyId: string; skuId: string; expectedQuantity: string }>
  >([{ keyId: "line-1", skuId: skus[0]?.id ?? "", expectedQuantity: "1" }]);
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setErrorMessage(null);
    setPending(true);
    try {
      const result = await createAsnAction({
        warehouseId,
        asnNumber,
        partnerId,
        expectedArrivalDate: expectedArrivalDate.trim() ? expectedArrivalDate.trim() : null,
        notes: notes.trim() ? notes.trim() : null,
        lines: lines.map((line) => ({
          skuId: line.skuId,
          expectedQuantity: Number(line.expectedQuantity),
        })),
      });
      if (!result.ok) {
        setErrorMessage(result.errorMessage ?? "Failed to save ASN.");
        return;
      }
      setAsnNumber("");
      setNotes("");
      onOpenChange(false);
      onSuccess();
    } finally {
      setPending(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t("createAsn")}
      errorMessage={errorMessage}
      cancelLabel={t("cancel")}
      submitLabel={t("save")}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <div className="space-y-4">
        <TextField
          label={t("asnNumber")}
          value={asnNumber}
          onChange={(event) => setAsnNumber(event.target.value)}
          placeholder="ASN-2026-001"
          required
        />

        <SelectField
          label={t("supplier")}
          value={partnerId}
          onChange={(event) => setPartnerId(event.target.value)}
          options={partners.map((partner) => ({ value: partner.id, label: partner.label }))}
        />

        <TextField
          label={t("expectedDate")}
          type="date"
          value={expectedArrivalDate}
          onChange={(event) => setExpectedArrivalDate(event.target.value)}
        />

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[var(--color-ink)]">{t("lines")}</span>
            <Button
              type="button"
              variant="secondary"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  {
                    keyId: `line-${prev.length + 1}`,
                    skuId: skus[0]?.id ?? "",
                    expectedQuantity: "1",
                  },
                ])
              }
            >
              {t("addLine")}
            </Button>
          </div>
          {lines.map((line, index) => (
            <div key={line.keyId} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <SelectField
                  label={`SKU #${index + 1}`}
                  value={line.skuId}
                  onChange={(event) =>
                    setLines((prev) =>
                      prev.map((item, idx) =>
                        idx === index ? { ...item, skuId: event.target.value } : item,
                      ),
                    )
                  }
                  options={skus.map((sku) => ({ value: sku.id, label: sku.label }))}
                />
              </div>
              <TextField
                label={t("quantity")}
                type="number"
                min={1}
                value={line.expectedQuantity}
                onChange={(event) =>
                  setLines((prev) =>
                    prev.map((item, idx) =>
                      idx === index ? { ...item, expectedQuantity: event.target.value } : item,
                    ),
                  )
                }
              />
            </div>
          ))}
        </div>

        <TextAreaField
          label={t("notes")}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={2}
        />
      </div>
    </FormDialog>
  );
}
