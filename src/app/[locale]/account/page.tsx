import { redirect } from "next/navigation";
import { AccountSettingsClient, getCurrentAccount, getSession } from "@/modules/auth";
import {
  countOwnedCustomWarehouses,
  FREE_TIER_QUOTAS,
  resolvePostLoginLanding,
} from "@/modules/warehouses";

export const dynamic = "force-dynamic";

export default async function AccountSettingsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const session = await getSession();
  if (!session) {
    redirect(`/${locale}/sign-in`);
  }

  const [accountOutcome, ownedCount, landing] = await Promise.all([
    getCurrentAccount(session.user.id),
    countOwnedCustomWarehouses(session.user.id),
    resolvePostLoginLanding(session.user.id, session.user.lastVisitedWarehouseId),
  ]);

  if (!accountOutcome.ok) {
    redirect(`/${locale}/sign-in`);
  }

  const backHref = landing.nextWarehouseId
    ? `/${locale}/w/${landing.nextWarehouseId}`
    : `/${locale}/onboarding`;

  return (
    <AccountSettingsClient
      locale={locale}
      email={accountOutcome.value.user.email}
      initialDisplayName={accountOutcome.value.user.displayName}
      initialUsername={accountOutcome.value.user.username}
      hasCredentialProvider={accountOutcome.value.linkedProviders.includes("credential")}
      hasGoogleProvider={accountOutcome.value.linkedProviders.includes("google")}
      ownedWarehousesCount={ownedCount}
      ownedWarehousesLimit={FREE_TIER_QUOTAS.maxOwnedCustomWarehouses}
      backHref={backHref}
    />
  );
}
