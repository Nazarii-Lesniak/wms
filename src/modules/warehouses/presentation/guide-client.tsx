"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { StatusBadge } from "@/shared/ui";
import {
  getVisibleGuideChapterIds,
  type OperationalRole,
  resolveSystemGuideScope,
} from "../domain";

export interface GuideClientProps {
  readonly locale: string;
  readonly warehouseId: string;
  readonly activeRole: OperationalRole;
}

const STEP_KEYS = ["s1", "s2", "s3"] as const;

export function GuideClient({ locale, warehouseId, activeRole }: GuideClientProps) {
  const t = useTranslations();
  const scope = resolveSystemGuideScope(activeRole);
  const chapterIds = getVisibleGuideChapterIds(activeRole);

  return (
    <div className="max-w-4xl space-y-6">
      <div className="space-y-3">
        <Link
          href={`/${locale}/w/${warehouseId}/glossary`}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-3 text-xs font-medium text-[var(--color-ink)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t("systemGuide.backToGlossary")}</span>
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
              {t("systemGuide.title")}
            </h1>
            <p className="text-sm text-[var(--color-ink-muted)]">{t("systemGuide.subtitle")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge variant="info">
              {scope === "full_a_to_z"
                ? t("systemGuide.scopeFullBadge")
                : t("systemGuide.scopeRoleBadge")}
            </StatusBadge>
            <StatusBadge variant="neutral">
              {t("systemGuide.activeRoleLabel")}: {t(`roles.${activeRole}`)}
            </StatusBadge>
          </div>
        </div>
      </div>

      <div className="space-y-4">
        {chapterIds.map((chapterId) => (
          <section
            key={chapterId}
            className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5"
          >
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-[var(--color-ink)]">
                {t(`systemGuide.chapters.${chapterId}.title`)}
              </h2>
              <p className="text-sm text-[var(--color-ink-muted)]">
                {t(`systemGuide.chapters.${chapterId}.summary`)}
              </p>
            </div>
            <ol className="list-decimal space-y-2 pl-5 text-sm leading-relaxed text-[var(--color-ink)]">
              {STEP_KEYS.map((stepKey) => (
                <li key={stepKey}>{t(`systemGuide.chapters.${chapterId}.steps.${stepKey}`)}</li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </div>
  );
}
