"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import { Button, ErrorAlert, FormDialog, SelectField, TextAreaField, TextField } from "@/shared/ui";
import { createAsnAction, updateDraftAsnAction } from "./actions";

export interface AsnPackagingOption {
  readonly id: string;
  readonly skuId: string;
  readonly label: string;
  readonly barcode: string | null;
  readonly baseUomMultiplier: number;
}

export interface EditingAsnData {
  readonly id: string;
  readonly asnNumber: string;
  readonly partnerId: string;
  readonly expectedArrivalDate: string | null;
  readonly notes: string | null;
  readonly lines: readonly {
    readonly skuId: string;
    readonly skuPackagingId: string | null;
    readonly expectedQuantity: number;
  }[];
}

export interface AsnFormDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly warehouseId: string;
  readonly partners: readonly { readonly id: string; readonly label: string }[];
  readonly skus: readonly { readonly id: string; readonly label: string }[];
  readonly packagingOptions?: readonly AsnPackagingOption[];
  readonly editingAsn?: EditingAsnData | null;
  readonly onSaved?: () => void;
}

interface LineRow {
  keyId: string;
  skuId: string;
  skuPackagingId: string;
  expectedQuantity: string;
}

function createEmptyLine(defaultSkuId: string): LineRow {
  return {
    keyId: crypto.randomUUID(),
    skuId: defaultSkuId,
    skuPackagingId: "",
    expectedQuantity: "1",
  };
}

export function AsnFormDialog({
  open,
  onOpenChange,
  warehouseId,
  partners,
  skus,
  packagingOptions = [],
  editingAsn = null,
  onSaved,
}: AsnFormDialogProps) {
  const t = useTranslations("inbound");

  const [asnNumber, setAsnNumber] = useState("");
  const [partnerId, setPartnerId] = useState(partners[0]?.id ?? "");
  const [expectedArrivalDate, setExpectedArrivalDate] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<LineRow[]>(() => [createEmptyLine(skus[0]?.id ?? "")]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, string>>>({});
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }
    setErrorMessage(null);
    setFieldErrors({});
    if (editingAsn) {
      setAsnNumber(editingAsn.asnNumber);
      setPartnerId(editingAsn.partnerId);
      setExpectedArrivalDate(editingAsn.expectedArrivalDate ?? "");
      setNotes(editingAsn.notes ?? "");
      setLines(
        editingAsn.lines.length > 0
          ? editingAsn.lines.map((line) => ({
              keyId: crypto.randomUUID(),
              skuId: line.skuId,
              skuPackagingId: line.skuPackagingId ?? "",
              expectedQuantity: String(line.expectedQuantity),
            }))
          : [createEmptyLine(skus[0]?.id ?? "")],
      );
    } else {
      setAsnNumber("");
      setPartnerId(partners[0]?.id ?? "");
      setExpectedArrivalDate("");
      setNotes("");
      setLines([createEmptyLine(skus[0]?.id ?? "")]);
    }
  }, [open, editingAsn, partners, skus]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});
    setPending(true);
    try {
      const payload = {
        warehouseId,
        asnNumber,
        partnerId,
        expectedArrivalDate: expectedArrivalDate.trim() ? expectedArrivalDate.trim() : null,
        notes: notes.trim() ? notes.trim() : null,
        lines: lines.map((line) => ({
          skuId: line.skuId,
          skuPackagingId: line.skuPackagingId ? line.skuPackagingId : null,
          expectedQuantity: Number(line.expectedQuantity),
        })),
      };

      const result = editingAsn
        ? await updateDraftAsnAction(editingAsn.id, payload)
        : await createAsnAction(payload);

      if (!result.ok) {
        if ("fieldErrors" in result && result.fieldErrors) {
          const localized: Record<string, string> = {};
          for (const [key] of Object.entries(result.fieldErrors)) {
            localized[key] = t("errors.VALIDATION_ERROR");
          }
          setFieldErrors(localized);
        }
        const errorKey =
          result.errorCode &&
          [
            "UNAUTHORIZED",
            "FORBIDDEN",
            "NOT_FOUND",
            "CONFLICT",
            "RATE_LIMITED",
            "VALIDATION_ERROR",
          ].includes(result.errorCode)
            ? `errors.${result.errorCode}`
            : "errors.GENERIC";
        setErrorMessage(t(errorKey as "errors.GENERIC"));
        return;
      }

      onOpenChange(false);
      onSaved?.();
    } finally {
      setPending(false);
    }
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={editingAsn ? t("editAsn") : t("createAsn")}
      onSubmit={handleSubmit}
      submitLabel={t("save")}
      pendingLabel={t("saving")}
      cancelLabel={t("close")}
      pending={pending}
    >
      <div className="space-y-4">
        {errorMessage ? <ErrorAlert title={t("validationTitle")} message={errorMessage} /> : null}

        <TextField
          label={t("asnNumber")}
          value={asnNumber}
          error={fieldErrors.asnNumber}
          onChange={(event) => setAsnNumber(event.target.value)}
          required
        />

        <SelectField
          label={t("supplier")}
          value={partnerId}
          placeholderOption={t("selectSupplier")}
          error={fieldErrors.partnerId}
          onChange={(event) => setPartnerId(event.target.value)}
          options={partners.map((partner) => ({ value: partner.id, label: partner.label }))}
        />

        <TextField
          label={t("expectedDate")}
          type="date"
          value={expectedArrivalDate}
          error={fieldErrors.expectedArrivalDate}
          onChange={(event) => setExpectedArrivalDate(event.target.value)}
        />

        <TextAreaField
          label={t("notes")}
          value={notes}
          maxLength={1000}
          error={fieldErrors.notes}
          onChange={(event) => setNotes(event.target.value)}
        />

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-[var(--color-ink)]">{t("lines")}</span>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setLines((prev) => [...prev, createEmptyLine(skus[0]?.id ?? "")])}
            >
              {t("addLine")}
            </Button>
          </div>
          {lines.map((line, index) => {
            const skuPackagings = packagingOptions.filter((pkg) => pkg.skuId === line.skuId);
            return (
              <div
                key={line.keyId}
                className="grid grid-cols-1 gap-2 rounded-[var(--radius-md)] border border-[var(--color-border)] p-2 sm:grid-cols-12"
              >
                <div className="sm:col-span-5">
                  <SelectField
                    label={t("skuLabel")}
                    value={line.skuId}
                    placeholderOption={t("selectSku")}
                    error={fieldErrors[`lines.${index}.skuId`]}
                    onChange={(event) =>
                      setLines((prev) =>
                        prev.map((item, idx) =>
                          idx === index
                            ? { ...item, skuId: event.target.value, skuPackagingId: "" }
                            : item,
                        ),
                      )
                    }
                    options={skus.map((sku) => ({ value: sku.id, label: sku.label }))}
                  />
                </div>
                <div className="sm:col-span-3">
                  <SelectField
                    label={t("packagingLabel")}
                    value={line.skuPackagingId}
                    error={fieldErrors[`lines.${index}.skuPackagingId`]}
                    onChange={(event) =>
                      setLines((prev) =>
                        prev.map((item, idx) =>
                          idx === index ? { ...item, skuPackagingId: event.target.value } : item,
                        ),
                      )
                    }
                    options={[
                      { value: "", label: t("baseUomOption") },
                      ...skuPackagings.map((pkg) => ({
                        value: pkg.id,
                        label: `${pkg.label} (x${pkg.baseUomMultiplier})`,
                      })),
                    ]}
                  />
                </div>
                <div className="sm:col-span-3">
                  <TextField
                    label={t("quantity")}
                    type="number"
                    min={1}
                    value={line.expectedQuantity}
                    error={fieldErrors[`lines.${index}.expectedQuantity`]}
                    onChange={(event) =>
                      setLines((prev) =>
                        prev.map((item, idx) =>
                          idx === index ? { ...item, expectedQuantity: event.target.value } : item,
                        ),
                      )
                    }
                  />
                </div>
                <div className="flex items-end sm:col-span-1">
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={lines.length <= 1}
                    aria-label={t("removeLine")}
                    onClick={() =>
                      setLines((prev) =>
                        prev.length > 1 ? prev.filter((_, idx) => idx !== index) : prev,
                      )
                    }
                  >
                    ×
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </FormDialog>
  );
}
