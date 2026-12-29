import type { Metadata } from "next";
import { redirect } from "next/navigation";
import {
  AccountSettingsClient,
  getCurrentAccount,
  resolveAccountOAuthErrorKey,
} from "@/modules/auth";
import {
  countOwnedCustomWarehouses,
  FREE_TIER_QUOTAS,
  RoleClampedSync,
} from "@/modules/warehouses";
import { PRIVATE_ROBOTS } from "@/shared/seo/metadata";
import { requireWorkspacePageContext } from "../workspace-guard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: PRIVATE_ROBOTS };

export default async function EmbeddedWorkspaceAccountPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ locale: rawLocale, warehouseId }, query] = await Promise.all([params, searchParams]);
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });

  const [accountOutcome, ownedCount] = await Promise.all([
    getCurrentAccount(session.user.id),
    countOwnedCustomWarehouses(session.user.id),
  ]);

  if (!accountOutcome.ok) {
    redirect(`/${locale}/sign-in`);
  }

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <AccountSettingsClient
        locale={locale}
        mode="embedded"
        warehouseId={context.warehouse.id}
        email={accountOutcome.value.user.email}
        initialDisplayName={accountOutcome.value.user.displayName}
        initialUsername={accountOutcome.value.user.username}
        hasCredentialProvider={accountOutcome.value.linkedProviders.includes("credential")}
        hasGoogleProvider={accountOutcome.value.linkedProviders.includes("google")}
        ownedWarehousesCount={ownedCount}
        ownedWarehousesLimit={FREE_TIER_QUOTAS.maxOwnedCustomWarehouses}
        initialOAuthErrorKey={resolveAccountOAuthErrorKey(query.error)}
      />
    </>
  );
}
