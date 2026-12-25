"use client";

import { Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button, ErrorAlert, StatusBadge } from "@/shared/ui";

export interface SandboxLaunchCardProps {
  readonly locale: string;
  readonly existingSandboxWarehouseId: string | null;
}

export function SandboxLaunchCard({ locale, existingSandboxWarehouseId }: SandboxLaunchCardProps) {
  const t = useTranslations();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleLaunch() {
    setErrorMessage(null);
    setPending(true);
    try {
      const response = await fetch("/api/sandbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale }),
      });
      if (response.status === 200 || response.status === 201) {
        const data = (await response.json()) as { readonly redirectPath?: string };
        router.push(data.redirectPath ?? `/${locale}`);
        router.refresh();
        return;
      }
      setErrorMessage(t("errors.INTERNAL_ERROR"));
    } catch {
      setErrorMessage(t("errors.INTERNAL_ERROR"));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mb-6 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--color-accent)]" />
          <span className="text-sm font-semibold text-[var(--color-ink)]">
            {t("sandbox.soloBadge")}
          </span>
        </div>
        <StatusBadge variant="info">{t("common.freeTier")}</StatusBadge>
      </div>
      <p className="mb-3 text-xs leading-relaxed text-[var(--color-ink-muted)]">
        {t("sandbox.soloDescription")}
      </p>
      {errorMessage ? (
        <div className="mb-3">
          <ErrorAlert variant="error" message={errorMessage} />
        </div>
      ) : null}
      {existingSandboxWarehouseId ? (
        <Link
          href={`/${locale}/w/${existingSandboxWarehouseId}`}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-white hover:opacity-90"
        >
          {t("sandbox.openExisting")}
        </Link>
      ) : (
        <Button variant="primary" pending={pending} onClick={handleLaunch} className="w-full">
          {pending ? t("sandbox.launching") : t("sandbox.launchCta")}
        </Button>
      )}
    </div>
  );
}
