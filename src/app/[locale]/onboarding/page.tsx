import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/modules/auth";
import { getCurrentSandboxStatus, SandboxLaunchCard } from "@/modules/sandbox";
import {
  OnboardingForm,
  resolvePostLoginLanding,
  resolveWorkspaceNoticeKey,
} from "@/modules/warehouses";
import { normalizeLocale } from "@/shared/i18n/routing";
import { PRIVATE_ROBOTS } from "@/shared/seo/metadata";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: PRIVATE_ROBOTS };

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

  const sandboxStatus = await getCurrentSandboxStatus(session.user.id);
  const existingSandboxWarehouseId =
    sandboxStatus.ok && sandboxStatus.value.warehouse ? sandboxStatus.value.warehouse.id : null;

  return (
    <OnboardingForm
      locale={locale}
      notice={query.notice ?? null}
      sandboxSlot={
        <SandboxLaunchCard
          locale={locale}
          existingSandboxWarehouseId={existingSandboxWarehouseId}
        />
      }
    />
  );
}
