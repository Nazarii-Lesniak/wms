import { Check } from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { getSession } from "@/modules/auth";
import { CUSTOM_WAREHOUSE_ACTIVE_SKU_LIMIT } from "@/modules/catalog";
import { TOPOLOGY_FREE_TIER_QUOTAS } from "@/modules/topology";
import { FREE_TIER_QUOTAS, resolvePostLoginLanding } from "@/modules/warehouses";
import { buildPublicPageMetadata } from "@/shared/seo/metadata";
import { StatusBadge } from "@/shared/ui";
import { PublicFooter } from "@/shared/ui/public-footer";
import { PublicHeader } from "@/shared/ui/public-header";
import { PricingUpgradeTrigger } from "./pricing-upgrade-trigger";

export const dynamic = "force-dynamic";

export interface PricingMatrixRow {
  readonly id: string;
  readonly label: string;
  readonly freeValue: string;
  readonly paidValue: string;
  readonly freeLimit?: number;
  readonly includedCheck?: boolean;
}

export function buildPricingMatrixRows(t: (key: string) => string): readonly PricingMatrixRow[] {
  return [
    {
      id: "warehouses",
      label: t("pricing.rows.warehousesLabel"),
      freeValue: t("pricing.rows.warehousesFree"),
      paidValue: t("pricing.rows.warehousesPaid"),
      freeLimit: FREE_TIER_QUOTAS.maxOwnedCustomWarehouses,
    },
    {
      id: "sandbox",
      label: t("pricing.rows.sandboxLabel"),
      freeValue: t("pricing.rows.sandboxFree"),
      paidValue: t("pricing.rows.sandboxPaid"),
      freeLimit: 1,
    },
    {
      id: "seats",
      label: t("pricing.rows.seatsLabel"),
      freeValue: t("pricing.rows.seatsFree"),
      paidValue: t("pricing.rows.seatsPaid"),
      freeLimit: FREE_TIER_QUOTAS.maxWarehouseSeats,
    },
    {
      id: "bins",
      label: t("pricing.rows.binsLabel"),
      freeValue: t("pricing.rows.binsFree"),
      paidValue: t("pricing.rows.binsPaid"),
      freeLimit: TOPOLOGY_FREE_TIER_QUOTAS.customActiveBinCap,
    },
    {
      id: "skus",
      label: t("pricing.rows.skusLabel"),
      freeValue: t("pricing.rows.skusFree"),
      paidValue: t("pricing.rows.skusPaid"),
      freeLimit: CUSTOM_WAREHOUSE_ACTIVE_SKU_LIMIT,
    },
    {
      id: "roles",
      label: t("pricing.rows.rolesLabel"),
      freeValue: t("pricing.rows.rolesFree"),
      paidValue: t("pricing.rows.rolesPaid"),
      includedCheck: true,
    },
    {
      id: "i18nTheme",
      label: t("pricing.rows.i18nThemeLabel"),
      freeValue: t("pricing.rows.i18nThemeFree"),
      paidValue: t("pricing.rows.i18nThemePaid"),
      includedCheck: true,
    },
    {
      id: "scan",
      label: t("pricing.rows.scanLabel"),
      freeValue: t("pricing.rows.scanFree"),
      paidValue: t("pricing.rows.scanPaid"),
      includedCheck: true,
    },
    {
      id: "labels",
      label: t("pricing.rows.labelsLabel"),
      freeValue: t("pricing.rows.labelsFree"),
      paidValue: t("pricing.rows.labelsPaid"),
    },
    {
      id: "analytics",
      label: t("pricing.rows.analyticsLabel"),
      freeValue: t("pricing.rows.analyticsFree"),
      paidValue: t("pricing.rows.analyticsPaid"),
    },
  ];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return buildPublicPageMetadata({
    locale,
    path: "/pricing",
    title: t("seo.pricingTitle"),
    description: t("seo.pricingDescription"),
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

export default async function PricingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const [t, workspaceHref] = await Promise.all([
    getTranslations(),
    resolveOptionalWorkspaceHref(locale),
  ]);

  const rows = buildPricingMatrixRows(t);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--color-surface)] text-[var(--color-ink)]">
      <PublicHeader locale={locale} currentPath="/pricing" workspaceHref={workspaceHref} />

      <main className="mx-auto w-full max-w-6xl flex-1 space-y-10 px-4 py-12 sm:px-6">
        <section className="max-w-3xl space-y-3">
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-[var(--color-ink)] sm:text-4xl">
            {t("pricing.title")}
          </h1>
          <p className="text-base leading-relaxed text-[var(--color-ink-muted)] sm:text-lg">
            {t("pricing.subtitle")}
          </p>
        </section>

        <section className="grid gap-6 md:grid-cols-2">
          <article className="flex flex-col justify-between rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-6 shadow-xs">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xl font-bold text-[var(--color-ink)]">
                  {t("pricing.freeName")}
                </h2>
                {workspaceHref ? (
                  <StatusBadge variant="neutral">{t("pricing.freeCurrentBadge")}</StatusBadge>
                ) : null}
              </div>
              <p className="font-display text-3xl font-extrabold tabular-nums text-[var(--color-ink)]">
                {t("pricing.freePrice")}
              </p>
              <p className="text-sm text-[var(--color-ink-muted)]">{t("pricing.freeDesc")}</p>
            </div>

            <div className="mt-6">
              <Link
                href={(workspaceHref ?? `/${locale}/sign-up`) as Route}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface-muted)] px-4 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface)]"
              >
                {workspaceHref ? t("header.returnToWorkspace") : t("pricing.freeCta")}
              </Link>
            </div>
          </article>

          <article className="flex flex-col justify-between rounded-[var(--radius-lg)] border border-[var(--color-accent)] bg-[var(--color-surface-elevated)] p-6 shadow-xs">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-xl font-bold text-[var(--color-ink)]">
                  {t("pricing.paidName")}
                </h2>
                <StatusBadge variant="info">{t("pricing.paidBadge")}</StatusBadge>
              </div>
              <p className="font-display text-3xl font-extrabold tabular-nums text-[var(--color-ink)]">
                {t("pricing.paidPrice")}
              </p>
              <p className="text-sm text-[var(--color-ink-muted)]">{t("pricing.paidDesc")}</p>
            </div>

            <div className="mt-6">
              <PricingUpgradeTrigger
                label={t("pricing.paidCta")}
                locale={locale}
                workspaceHref={workspaceHref}
              />
            </div>
          </article>
        </section>

        <section className="space-y-3">
          <div className="overflow-x-auto rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <caption className="sr-only">{t("pricing.matrixCaption")}</caption>
              <thead>
                <tr className="border-b border-[var(--color-border)] bg-[var(--color-surface-muted)]">
                  <th scope="col" className="px-4 py-3 font-semibold text-[var(--color-ink)]">
                    {t("pricing.colCapability")}
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold text-[var(--color-ink)]">
                    {t("pricing.colFree")}
                  </th>
                  <th scope="col" className="px-4 py-3 font-semibold text-[var(--color-ink)]">
                    {t("pricing.colPaid")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--color-border)] tabular-nums">
                {rows.map((row) => (
                  <tr key={row.id}>
                    <th
                      scope="row"
                      className="sticky left-0 bg-[var(--color-surface-elevated)] px-4 py-3 font-medium text-[var(--color-ink)]"
                    >
                      {row.label}
                    </th>
                    <td className="px-4 py-3 text-[var(--color-ink-muted)]">
                      <span className="inline-flex items-center gap-1.5">
                        {row.includedCheck ? (
                          <Check
                            className="h-4 w-4 text-[var(--color-success)]"
                            aria-hidden="true"
                          />
                        ) : null}
                        <span>{row.freeValue}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 text-[var(--color-ink-muted)]">
                      <span className="inline-flex items-center gap-1.5">
                        {row.includedCheck ? (
                          <Check
                            className="h-4 w-4 text-[var(--color-success)]"
                            aria-hidden="true"
                          />
                        ) : null}
                        <span>{row.paidValue}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-[var(--color-ink-muted)]">{t("pricing.footnote")}</p>
        </section>
      </main>

      <PublicFooter locale={locale} />
    </div>
  );
}
