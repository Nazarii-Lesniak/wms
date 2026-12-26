import type { Metadata, Route } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { getSession } from "@/modules/auth";
import { resolvePostLoginLanding } from "@/modules/warehouses";
import { buildPublicPageMetadata } from "@/shared/seo/metadata";
import { StatusBadge } from "@/shared/ui";
import { PublicFooter } from "@/shared/ui/public-footer";
import { PublicHeader } from "@/shared/ui/public-header";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return buildPublicPageMetadata({
    locale,
    path: "/features",
    title: t("seo.featuresTitle"),
    description: t("seo.featuresDescription"),
  });
}

async function resolveOptionalWorkspaceHref(locale: string): Promise<string | null> {
  const session = await getSession();
  if (!session) {
    return null;
  }
  const landing = await resolvePostLoginLanding(
    session.user.id,
    session.user.lastVisitedWarehouseId,
  );
  return landing.nextWarehouseId
    ? `/${locale}/w/${landing.nextWarehouseId}`
    : `/${locale}/onboarding`;
}

export default async function FeaturesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const [t, workspaceHref] = await Promise.all([
    getTranslations(),
    resolveOptionalWorkspaceHref(locale),
  ]);

  const pillars = [
    {
      title: t("features.pillars.topologyTitle"),
      body: t("features.pillars.topologyBody"),
    },
    {
      title: t("features.pillars.ledgerTitle"),
      body: t("features.pillars.ledgerBody"),
    },
    {
      title: t("features.pillars.loopTitle"),
      body: t("features.pillars.loopBody"),
    },
    {
      title: t("features.pillars.auditTitle"),
      body: t("features.pillars.auditBody"),
    },
    {
      title: t("features.pillars.sandboxTitle"),
      body: t("features.pillars.sandboxBody"),
    },
  ];

  const exclusions = [
    t("features.exclusionsList.billing"),
    t("features.exclusionsList.picking"),
    t("features.exclusionsList.lpn"),
    t("features.exclusionsList.edi"),
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-surface)] text-[var(--color-ink)]">
      <PublicHeader locale={locale} currentPath="/features" workspaceHref={workspaceHref} />

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-12 px-4 py-12 sm:px-6">
        <section className="max-w-3xl space-y-3">
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[var(--color-ink)] sm:text-4xl">
            {t("features.title")}
          </h1>
          <p className="text-base leading-relaxed text-[var(--color-ink-muted)] sm:text-lg">
            {t("features.intro")}
          </p>
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          {pillars.map((pillar) => (
            <article
              key={pillar.title}
              className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-6 shadow-xs"
            >
              <h2 className="font-display text-lg font-semibold text-[var(--color-ink)]">
                {pillar.title}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--color-ink-muted)]">
                {pillar.body}
              </p>
            </article>
          ))}
        </section>

        <section className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] p-6 sm:p-8">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <h2 className="font-display text-xl font-bold text-[var(--color-ink)]">
              {t("features.exclusionsTitle")}
            </h2>
            <StatusBadge variant="neutral">{t("features.exclusionsBadge")}</StatusBadge>
          </div>
          <ul className="space-y-2 text-sm text-[var(--color-ink-muted)]">
            {exclusions.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span aria-hidden="true">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-wrap gap-3">
          <Link
            href={`/${locale}/pricing` as Route}
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-5 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
          >
            {t("features.viewPricingCta")}
          </Link>
          <Link
            href={(workspaceHref ?? `/${locale}/sign-up`) as Route}
            className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-5 text-sm font-medium text-[var(--color-accent-ink)] hover:bg-[var(--color-accent-hover)]"
          >
            {workspaceHref ? t("features.returnWorkspaceCta") : t("features.createAccountCta")}
          </Link>
        </section>
      </main>

      <PublicFooter locale={locale} />
    </div>
  );
}
