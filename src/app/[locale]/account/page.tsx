import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  AccountSettingsClient,
  getCurrentAccount,
  getSession,
  resolveAccountOAuthErrorKey,
  sanitizeCanonicalAccountError,
} from "@/modules/auth";
import {
  countOwnedCustomWarehouses,
  FREE_TIER_QUOTAS,
  resolvePostLoginLanding,
} from "@/modules/warehouses";
import { PRIVATE_ROBOTS } from "@/shared/seo/metadata";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: PRIVATE_ROBOTS };

export default async function AccountSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const session = await getSession();
  if (!session) {
    redirect(`/${locale}/sign-in`);
  }

  const landing = await resolvePostLoginLanding(
    session.user.id,
    session.user.lastVisitedWarehouseId,
  );
  const canonicalError = sanitizeCanonicalAccountError(query.error);

  if (landing.nextWarehouseId) {
    const errorSuffix = canonicalError ? `?error=${encodeURIComponent(canonicalError)}` : "";
    redirect(`/${locale}/w/${landing.nextWarehouseId}/account${errorSuffix}`);
  }

  const [accountOutcome, ownedCount] = await Promise.all([
    getCurrentAccount(session.user.id),
    countOwnedCustomWarehouses(session.user.id),
  ]);

  if (!accountOutcome.ok) {
    redirect(`/${locale}/sign-in`);
  }

  return (
    <AccountSettingsClient
      locale={locale}
      mode="standalone"
      email={accountOutcome.value.user.email}
      initialDisplayName={accountOutcome.value.user.displayName}
      initialUsername={accountOutcome.value.user.username}
      hasCredentialProvider={accountOutcome.value.linkedProviders.includes("credential")}
      hasGoogleProvider={accountOutcome.value.linkedProviders.includes("google")}
      ownedWarehousesCount={ownedCount}
      ownedWarehousesLimit={FREE_TIER_QUOTAS.maxOwnedCustomWarehouses}
      backHref={`/${locale}/onboarding`}
      initialOAuthErrorKey={resolveAccountOAuthErrorKey(canonicalError)}
    />
  );
}
