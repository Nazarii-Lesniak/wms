import type { Metadata, Route } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getSession } from "@/modules/auth";
import { resolvePostLoginLanding } from "@/modules/warehouses";
import { buildPublicPageMetadata } from "@/shared/seo/metadata";
import { StatusBadge } from "@/shared/ui";
import { PublicFooter } from "@/shared/ui/public-footer";
import { PublicHeader } from "@/shared/ui/public-header";
import { RackLoopLogo } from "@/shared/ui/rackloop-logo";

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
    path: "",
    title: t("seo.landingTitle"),
    description: t("seo.landingDescription"),
  });
}

export default async function LocaleHomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const session = await getSession();

  if (session) {
    const landing = await resolvePostLoginLanding(
      session.user.id,
      session.user.lastVisitedWarehouseId,
    );
    if (landing.nextWarehouseId) {
      redirect(`/${locale}/w/${landing.nextWarehouseId}`);
    }
    redirect(`/${locale}/onboarding`);
  }

  const t = await getTranslations();

  const workflowSteps = [
    {
      title: t("landing.steps.receivingTitle"),
      body: t("landing.steps.receivingBody"),
    },
    {
      title: t("landing.steps.putawayTitle"),
      body: t("landing.steps.putawayBody"),
    },
    {
      title: t("landing.steps.pickingTitle"),
      body: t("landing.steps.pickingBody"),
    },
    {
      title: t("landing.steps.auditTitle"),
      body: t("landing.steps.auditBody"),
    },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-surface)] text-[var(--color-ink)]">
      <PublicHeader locale={locale} currentPath="" />

      <main className="flex-1">
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.2fr_auto] md:py-20">
          <div className="space-y-5">
            <StatusBadge variant="info">{t("landing.heroBadge")}</StatusBadge>
            <h1 className="font-display text-4xl font-extrabold tracking-tight text-[var(--color-ink)] sm:text-5xl">
              {t("landing.heroTitle")}
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-[var(--color-ink-muted)] sm:text-lg">
              {t("landing.heroLead")}
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                href={`/${locale}/sign-up` as Route}
                className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-5 text-sm font-medium text-[var(--color-accent-ink)] hover:bg-[var(--color-accent-hover)]"
              >
                {t("landing.startFreeCta")}
              </Link>
              <Link
                href={`/${locale}/sign-up` as Route}
                className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-5 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
              >
                {t("landing.trySandboxCta")}
              </Link>
            </div>
          </div>

          <div className="flex justify-center md:justify-end">
            <RackLoopLogo variant="hero" size="hero" />
          </div>
        </section>

        <section className="border-y border-[var(--color-border)] bg-[var(--color-surface-muted)]">
          <div className="mx-auto max-w-6xl space-y-8 px-4 py-14 sm:px-6">
            <div className="max-w-2xl space-y-2">
              <h2 className="font-display text-2xl font-bold tracking-tight text-[var(--color-ink)] sm:text-3xl">
                {t("landing.workflowHeading")}
              </h2>
              <p className="text-sm text-[var(--color-ink-muted)] sm:text-base">
                {t("landing.workflowSubheading")}
              </p>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {workflowSteps.map((step) => (
                <article
                  key={step.title}
                  className="rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-6 shadow-xs"
                >
                  <h3 className="font-display text-lg font-semibold text-[var(--color-ink)]">
                    {step.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--color-ink-muted)]">
                    {step.body}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="flex flex-col justify-between gap-6 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-6 sm:p-8 md:flex-row md:items-center">
            <div className="max-w-2xl space-y-2">
              <h2 className="font-display text-xl font-bold text-[var(--color-ink)] sm:text-2xl">
                {t("landing.sandboxBandTitle")}
              </h2>
              <p className="text-sm text-[var(--color-ink-muted)]">
                {t("landing.sandboxBandBody")}
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                href={`/${locale}/features` as Route}
                className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-4 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
              >
                {t("landing.exploreFeaturesCta")}
              </Link>
              <Link
                href={`/${locale}/pricing` as Route}
                className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-4 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
              >
                {t("landing.viewPricingCta")}
              </Link>
              <Link
                href={`/${locale}/sign-up` as Route}
                className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-5 text-sm font-medium text-[var(--color-accent-ink)] hover:bg-[var(--color-accent-hover)]"
              >
                {t("landing.startFreeCta")}
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter locale={locale} />
    </div>
  );
}
