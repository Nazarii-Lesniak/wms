import { redirect } from "next/navigation";
import { getSession } from "@/modules/auth";
import {
  OnboardingForm,
  resolvePostLoginLanding,
  resolveWorkspaceNoticeKey,
} from "@/modules/warehouses";
import { normalizeLocale } from "@/shared/i18n/routing";

export const dynamic = "force-dynamic";

export default async function OnboardingPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ notice?: string }>;
}) {
  const [{ locale: rawLocale }, query] = await Promise.all([params, searchParams]);
  const locale = normalizeLocale(rawLocale);
  const session = await getSession();
  if (!session) {
    redirect(`/${locale}/sign-in`);
  }

  const landing = await resolvePostLoginLanding(
    session.user.id,
    session.user.lastVisitedWarehouseId,
  );
  if (landing.nextWarehouseId) {
    const noticeSuffix =
      query.notice && resolveWorkspaceNoticeKey(query.notice)
        ? `?notice=${encodeURIComponent(query.notice)}`
        : "";
    redirect(`/${locale}/w/${landing.nextWarehouseId}${noticeSuffix}`);
  }

  return <OnboardingForm locale={locale} notice={query.notice ?? null} />;
}
