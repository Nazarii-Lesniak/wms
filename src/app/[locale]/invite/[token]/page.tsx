import type { Metadata } from "next";
import { getSession } from "@/modules/auth";
import { InviteRedemptionClient, inspectPendingInvitation } from "@/modules/warehouses";
import { PRIVATE_ROBOTS } from "@/shared/seo/metadata";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: PRIVATE_ROBOTS };

export default async function InvitePage({
  params,
}: {
  params: Promise<{ locale: string; token: string }>;
}) {
  const { locale, token } = await params;
  const session = await getSession();

  // Strictly read-only inspection: never auto-redeems on GET (AC-04).
  const inspection = await inspectPendingInvitation(token, session?.user.id ?? null);

  if (!inspection.ok) {
    return <InviteRedemptionClient locale={locale} token={token} valid={false} />;
  }

  return (
    <InviteRedemptionClient
      locale={locale}
      token={token}
      valid={true}
      warehouseId={inspection.value.warehouseId}
      warehouseName={inspection.value.warehouseName}
      grantedRoles={inspection.value.grantedRoles}
      expiresAtIso={inspection.value.expiresAt.toISOString()}
      alreadyMember={inspection.value.alreadyMember}
      signedInUserEmail={session?.user.email ?? null}
    />
  );
}
