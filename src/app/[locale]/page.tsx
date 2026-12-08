import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getSession } from "@/modules/auth";
import { resolvePostLoginLanding } from "@/modules/warehouses";
import { StatusBadge } from "@/shared/ui";

export const dynamic = "force-dynamic";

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

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-6 px-6 py-16">
      <div className="flex items-center justify-between gap-4">
        <StatusBadge variant="success">{t("app.status")}</StatusBadge>
        <Link
          href={locale === "uk" ? "/en" : "/uk"}
          className="inline-flex min-h-10 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-3 text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          {locale === "uk" ? "EN" : "UK"}
        </Link>
      </div>
      <h1 className="text-3xl font-semibold tracking-tight text-[var(--color-ink)]">
        {t("app.title")}
      </h1>
      <p className="text-base text-[var(--color-ink-muted)]">{t("app.subtitle")}</p>
      <div className="flex flex-wrap gap-3">
        <Link
          href={`/${locale}/sign-in`}
          className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-accent)] px-5 text-sm font-medium text-[var(--color-accent-ink)] hover:bg-[var(--color-accent-hover)]"
        >
          {t("auth.signInSubmit")}
        </Link>
        <Link
          href={`/${locale}/sign-up`}
          className="inline-flex min-h-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-5 text-sm font-medium text-[var(--color-ink)] hover:bg-[var(--color-surface-muted)]"
        >
          {t("auth.createAccountLink")}
        </Link>
      </div>
    </main>
  );
}
