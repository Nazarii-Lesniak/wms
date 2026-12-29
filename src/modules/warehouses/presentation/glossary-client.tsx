"use client";

import { BookOpen, Search, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Button, EmptyState } from "@/shared/ui";
import {
  filterGlossaryEntries,
  GLOSSARY_TERM_ACRONYMS,
  GLOSSARY_TERM_IDS,
  type SearchableGlossaryEntry,
} from "../domain";

export interface GlossaryClientProps {
  readonly locale: string;
  readonly warehouseId: string;
}

export function GlossaryClient({ locale, warehouseId }: GlossaryClientProps) {
  const t = useTranslations();
  const [query, setQuery] = useState("");

  const allEntries: readonly SearchableGlossaryEntry[] = useMemo(
    () =>
      GLOSSARY_TERM_IDS.map((id) => ({
        id,
        term: t(`glossary.terms.${id}.term`),
        definition: t(`glossary.terms.${id}.definition`),
        acronyms: GLOSSARY_TERM_ACRONYMS[id],
      })),
    [t],
  );

  const filteredEntries = useMemo(
    () => filterGlossaryEntries(allEntries, query),
    [allEntries, query],
  );

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
            {t("glossary.title")}
          </h1>
          <p className="text-sm text-[var(--color-ink-muted)]">{t("glossary.subtitle")}</p>
        </div>

        <Link
          href={`/${locale}/w/${warehouseId}/glossary/guide`}
          className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-accent)] px-4 text-sm font-medium text-[var(--color-accent-ink)] transition-colors motion-reduce:transition-none hover:bg-[var(--color-accent-hover)]"
        >
          <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t("glossary.guideCta")}</span>
        </Link>
      </div>

      <div className="space-y-2">
        <div className="relative flex items-center">
          <Search
            className="pointer-events-none absolute left-3.5 h-4 w-4 text-[var(--color-ink-muted)]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("glossary.searchPlaceholder")}
            aria-label={t("glossary.searchPlaceholder")}
            className="min-h-11 w-full rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] py-2 pr-11 pl-10 text-sm text-[var(--color-ink)] placeholder:text-[var(--color-ink-muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--color-accent)]"
          />
          {query.length > 0 ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={t("glossary.resetSearch")}
              className="absolute right-0 inline-flex min-h-11 min-w-11 items-center justify-center rounded-[var(--radius-sm)] text-[var(--color-ink-muted)] hover:bg-[var(--color-surface-muted)] hover:text-[var(--color-ink)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <p className="text-xs text-[var(--color-ink-muted)] tabular-nums">
          {t("glossary.countLabel", {
            shown: filteredEntries.length,
            total: allEntries.length,
          })}
        </p>
      </div>

      {filteredEntries.length === 0 ? (
        <EmptyState
          title={t("glossary.emptyTitle")}
          description={t("glossary.emptyDescription")}
          action={
            <Button type="button" variant="secondary" onClick={() => setQuery("")}>
              {t("glossary.resetSearch")}
            </Button>
          }
        />
      ) : (
        <div className="overflow-hidden rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
          <div className="hidden border-b border-[var(--color-border)] bg-[var(--color-surface-muted)] px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-[var(--color-ink-muted)] md:grid md:grid-cols-[minmax(14rem,1fr)_2fr] md:gap-6">
            <span>{t("glossary.termColumn")}</span>
            <span>{t("glossary.definitionColumn")}</span>
          </div>
          <dl className="divide-y divide-[var(--color-border)]">
            {filteredEntries.map((entry) => (
              <div
                key={entry.id}
                className="grid grid-cols-1 gap-1.5 px-5 py-4 transition-colors motion-reduce:transition-none hover:bg-[var(--color-surface-muted)]/40 md:grid-cols-[minmax(14rem,1fr)_2fr] md:gap-6"
              >
                <dt className="text-sm font-semibold text-[var(--color-ink)]">{entry.term}</dt>
                <dd className="text-sm leading-relaxed text-[var(--color-ink-muted)]">
                  {entry.definition}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}
