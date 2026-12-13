"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import { FormDialog, SelectField, TextField } from "@/shared/ui";
import { PARTNER_ROLE_TYPES } from "../domain";
import type { PartnerDto } from "../service";
import { createPartnerAction, updatePartnerAction } from "./actions";

export interface PartnerFormDialogProps {
  readonly open: boolean;
  readonly mode: "create" | "edit";
  readonly locale: string;
  readonly warehouseId: string;
  readonly partner?: PartnerDto | null;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSuccess: (partner: PartnerDto) => void;
}

export function PartnerFormDialog({
  open,
  mode,
  locale,
  warehouseId,
  partner = null,
  onOpenChange,
  onSuccess,
}: PartnerFormDialogProps) {
  const t = useTranslations();

  const [partnerCode, setPartnerCode] = useState(partner?.partnerCode ?? "");
  const [name, setName] = useState(partner?.name ?? "");
  const [roleType, setRoleType] = useState<string>(partner?.roleType ?? "supplier");
  const [contactName, setContactName] = useState(partner?.contactName ?? "");
  const [workEmail, setWorkEmail] = useState(partner?.workEmail ?? "");
  const [businessPhone, setBusinessPhone] = useState(partner?.businessPhone ?? "");

  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Readonly<Record<string, readonly string[]>>>({});

  useEffect(() => {
    if (!open) {
      return;
    }
    setPartnerCode(partner?.partnerCode ?? "");
    setName(partner?.name ?? "");
    setRoleType(partner?.roleType ?? "supplier");
    setContactName(partner?.contactName ?? "");
    setWorkEmail(partner?.workEmail ?? "");
    setBusinessPhone(partner?.businessPhone ?? "");
    setErrorMessage(null);
    setFieldErrors({});
  }, [open, partner]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setErrorMessage(null);
    setFieldErrors({});

    const result =
      mode === "create"
        ? await createPartnerAction({
            locale,
            warehouseId,
            partnerCode,
            name,
            roleType,
            contactName: contactName || null,
            workEmail: workEmail || null,
            businessPhone: businessPhone || null,
          })
        : await updatePartnerAction({
            locale,
            warehouseId,
            partnerId: partner?.id ?? "",
            name,
            roleType,
            contactName: contactName || null,
            workEmail: workEmail || null,
            businessPhone: businessPhone || null,
          });

    setPending(false);
    if (!result.ok || !result.data) {
      if (result.errorKey) {
        setErrorMessage(t(result.errorKey, result.errorParams));
      }
      if (result.fieldErrors) {
        setFieldErrors(result.fieldErrors);
      }
      return;
    }

    onSuccess(result.data);
    onOpenChange(false);
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={mode === "create" ? t("partners.createPartner") : t("partners.editPartner")}
      errorMessage={errorMessage}
      cancelLabel={t("common.cancel")}
      submitLabel={t("common.save")}
      pendingLabel={t("common.saving")}
      pending={pending}
      onSubmit={handleSubmit}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label={t("partners.fields.partnerCode")}
            value={partnerCode}
            disabled={mode === "edit" || pending}
            error={fieldErrors.partnerCode?.[0] ?? fieldErrors.partner_code?.[0]}
            onChange={(event) => setPartnerCode(event.target.value)}
          />
          <SelectField
            label={t("partners.fields.roleType")}
            value={roleType}
            disabled={pending}
            options={PARTNER_ROLE_TYPES.map((role) => ({
              value: role,
              label: t(`partners.roles.${role}`),
            }))}
            error={fieldErrors.roleType?.[0] ?? fieldErrors.role_type?.[0]}
            onChange={(event) => setRoleType(event.target.value)}
          />
        </div>

        <TextField
          label={t("partners.fields.name")}
          value={name}
          disabled={pending}
          error={fieldErrors.name?.[0]}
          onChange={(event) => setName(event.target.value)}
        />

        <TextField
          label={t("partners.fields.contactName")}
          value={contactName}
          disabled={pending}
          error={fieldErrors.contact_name?.[0]}
          onChange={(event) => setContactName(event.target.value)}
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label={t("partners.fields.workEmail")}
            type="email"
            value={workEmail}
            disabled={pending}
            error={fieldErrors.work_email?.[0]}
            onChange={(event) => setWorkEmail(event.target.value)}
          />
          <TextField
            label={t("partners.fields.businessPhone")}
            value={businessPhone}
            disabled={pending}
            error={fieldErrors.business_phone?.[0]}
            onChange={(event) => setBusinessPhone(event.target.value)}
          />
        </div>
      </div>
    </FormDialog>
  );
}
