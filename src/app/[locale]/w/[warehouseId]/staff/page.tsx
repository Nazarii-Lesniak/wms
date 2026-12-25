import Link from "next/link";
import { getTranslations } from "next-intl/server";
import {
  listWarehouseInvitations,
  listWarehouseMembers,
  RoleClampedSync,
  StaffManagementClient,
} from "@/modules/warehouses";
import { ErrorAlert } from "@/shared/ui";
import { requireWorkspacePageContext } from "../workspace-guard";

export const dynamic = "force-dynamic";

export default async function WarehouseStaffPage({
  params,
}: {
  params: Promise<{ locale: string; warehouseId: string }>;
}) {
  const { locale: rawLocale, warehouseId } = await params;
  const { locale, session, context } = await requireWorkspacePageContext(rawLocale, warehouseId, {
    consumeClampedNotice: false,
  });
  const t = await getTranslations();

  if (context.activeRole !== "system_administrator") {
    return (
      <div className="max-w-xl space-y-4">
        <RoleClampedSync pending={context.roleClamped} />
        <ErrorAlert variant="warning" message={t("errors.FORBIDDEN")} />
        <Link
          href={`/${locale}/w/${warehouseId}`}
          className="inline-flex min-h-11 items-center rounded-[var(--radius-md)] border border-[var(--color-border)] px-4 text-sm font-medium text-[var(--color-ink)]"
        >
          {t("shell.nav.items.overview")}
        </Link>
      </div>
    );
  }

  const [membersOutcome, invitationsOutcome] = await Promise.all([
    listWarehouseMembers(session.user.id, warehouseId),
    listWarehouseInvitations(session.user.id, warehouseId),
  ]);

  const members = membersOutcome.ok ? membersOutcome.value.items : [];
  const invitations = invitationsOutcome.ok ? invitationsOutcome.value.items : [];

  return (
    <>
      <RoleClampedSync pending={context.roleClamped} />
      <StaffManagementClient
        locale={locale}
        warehouseId={warehouseId}
        isSandbox={context.warehouse.isSandbox}
        seatsUsed={context.seatsUsed}
        seatsLimit={context.seatsLimit}
        members={members.map((member) => ({
          id: member.id,
          displayName: member.displayName,
          username: member.username,
          email: member.email,
          isOwner: member.isOwner,
          grantedRoles: member.grantedRoles,
          activeRole: member.activeRole,
        }))}
        invitations={invitations.map((invitation) => ({
          id: invitation.id,
          grantedRoles: invitation.grantedRoles,
          displayStatus: invitation.displayStatus,
          expiresAtIso: invitation.expiresAt.toISOString(),
        }))}
      />
    </>
  );
}
