"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { ConfirmDialog, ErrorAlert } from "@/shared/ui";

export interface SandboxResetDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly warehouseId: string;
  readonly locale: string;
}

interface PreflightPayload {
  readonly activeWorkWarning: {
    readonly hasActiveInProgressTask: boolean;
    readonly cartItemCount: number;
  };
  readonly isResetInProgress: boolean;
  readonly cooldown: {
    readonly canResetNow: boolean;
    readonly retryAfterSeconds: number;
  };
}

export function SandboxResetDialog({
  open,
  onOpenChange,
  warehouseId,
  locale,
}: SandboxResetDialogProps) {
  const t = useTranslations();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [pending, setPending] = useState(false);
  const [preflight, setPreflight] = useState<PreflightPayload | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setErrorMessage(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/w/${warehouseId}/sandbox/reset-preflight`, {
          cache: "no-store",
        });
        if (!cancelled && res.status === 200) {
          const data = (await res.json()) as PreflightPayload;
          setPreflight(data);
          if (!data.cooldown.canResetNow && data.cooldown.retryAfterSeconds > 0) {
            setCooldownSeconds(data.cooldown.retryAfterSeconds);
          } else {
            setCooldownSeconds(0);
          }
        }
      } catch {
        // Preflight is advisory; server enforces all guards on POST reset.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, warehouseId]);

  useEffect(() => {
    if (cooldownSeconds <= 0) {
      return;
    }
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  async function handleConfirmReset() {
    if (cooldownSeconds > 0) {
      return;
    }
    setErrorMessage(null);
    setPending(true);
    try {
      const response = await fetch(`/api/w/${warehouseId}/sandbox/reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale }),
      });
      if (response.status === 200) {
        const data = (await response.json()) as { readonly redirectPath?: string };
        queryClient.clear();
        onOpenChange(false);
        const targetPath = data.redirectPath ?? `/${locale}/w/${warehouseId}?notice=sandbox_reset`;
        router.push(
          targetPath.includes("notice=") ? targetPath : `${targetPath}?notice=sandbox_reset`,
        );
        router.refresh();
        return;
      }
      if (response.status === 429) {
        const retryHeader = Number(response.headers.get("Retry-After") ?? "60");
        const seconds = Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : 60;
        setCooldownSeconds(seconds);
        setErrorMessage(t("errors.reasons.sandbox_reset_cooldown_active"));
        return;
      }
      if (response.status === 409) {
        setErrorMessage(t("errors.reasons.sandbox_reset_in_progress"));
        return;
      }
      if (response.status === 403) {
        const body = (await response.json().catch(() => ({}))) as {
          readonly details?: { readonly reason?: string };
        };
        if (body.details?.reason === "sandbox.not_sandbox_warehouse") {
          setErrorMessage(t("errors.reasons.sandbox_not_sandbox_warehouse"));
        } else {
          setErrorMessage(t("errors.reasons.sandbox_owner_required"));
        }
        return;
      }
      setErrorMessage(t("errors.INTERNAL_ERROR"));
    } catch {
      setErrorMessage(t("errors.INTERNAL_ERROR"));
    } finally {
      setPending(false);
    }
  }

  const hasActiveWork =
    Boolean(preflight?.activeWorkWarning.hasActiveInProgressTask) ||
    (preflight?.activeWorkWarning.cartItemCount ?? 0) > 0;

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      mobileSheet
      hideCancel
      title={t("sandbox.resetDialogTitle")}
      description={t("sandbox.resetDialogDescription")}
      confirmLabel={
        cooldownSeconds > 0
          ? t("sandbox.cooldownCountdown", { seconds: cooldownSeconds })
          : pending
            ? t("sandbox.resetting")
            : t("sandbox.resetConfirm")
      }
      cancelLabel={t("common.cancel")}
      confirmVariant="danger"
      pending={pending}
      confirmDisabled={cooldownSeconds > 0 || Boolean(preflight?.isResetInProgress)}
      onConfirm={handleConfirmReset}
    >
      {hasActiveWork ? (
        <ErrorAlert
          variant="warning"
          message={t("sandbox.resetActiveWorkWarning", {
            count: preflight?.activeWorkWarning.cartItemCount ?? 0,
          })}
        />
      ) : null}
      {cooldownSeconds > 0 ? (
        <ErrorAlert
          variant="warning"
          message={t("sandbox.cooldownCountdown", { seconds: cooldownSeconds })}
        />
      ) : null}
      {errorMessage ? <ErrorAlert variant="error" message={errorMessage} /> : null}
    </ConfirmDialog>
  );
}
