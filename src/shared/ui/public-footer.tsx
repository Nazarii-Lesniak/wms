import type { Route } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { RackLoopLogo } from "./rackloop-logo";

export interface PublicFooterProps {
  readonly locale: string;
}

export async function PublicFooter({ locale }: PublicFooterProps) {
  const t = await getTranslations();

  return (
    <footer className="border-t border-[var(--color-border)] bg-[var(--color-surface-muted)]">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-3">
        <div className="space-y-3">
          <RackLoopLogo variant="static" size="sm" showWordmark />
          <p className="max-w-xs text-sm text-[var(--color-ink-muted)]">{t("footer.tagline")}</p>
        </div>

        <div className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-ink)]">
            {t("footer.productHeading")}
          </h2>
          <ul className="space-y-1 text-sm">
            <li>
              <Link
                href={`/${locale}/features` as Route}
                className="inline-flex min-h-11 items-center text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
              >
                {t("footer.overview")}
              </Link>
            </li>
            <li>
              <Link
                href={`/${locale}/pricing` as Route}
                className="inline-flex min-h-11 items-center text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
              >
                {t("footer.pricing")}
              </Link>
            </li>
          </ul>
        </div>

        <div className="space-y-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-[var(--color-ink)]">
            {t("footer.linksHeading")}
          </h2>
          <ul className="space-y-1 text-sm">
            <li>
              <Link
                href={`/${locale}/sign-in` as Route}
                className="inline-flex min-h-11 items-center text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
              >
                {t("footer.signIn")}
              </Link>
            </li>
            <li>
              <Link
                href={`/${locale}/sign-up` as Route}
                className="inline-flex min-h-11 items-center text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
              >
                {t("footer.startFree")}
              </Link>
            </li>
            <li>
              <a
                href="https://github.com/Nazarii-Lesniak/wms"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center text-[var(--color-ink-muted)] hover:text-[var(--color-ink)]"
              >
                {t("footer.github")}
              </a>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-[var(--color-border)] px-4 py-4 text-center text-xs text-[var(--color-ink-muted)] sm:px-6">
        {t("footer.copyright")}
      </div>
    </footer>
  );
}
