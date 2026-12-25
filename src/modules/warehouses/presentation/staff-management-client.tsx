"use client";

import { Copy, Trash2, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import {
  Button,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorAlert,
  RoleCheckboxGroup,
  StatusBadge,
  TextField,
  Toast,
} from "@/shared/ui";
import { OPERATIONAL_ROLES, type OperationalRole } from "../domain";
import {
  createPendingInvitationAction,
  directAddWarehouseMemberAction,
  removeWarehouseMemberAction,
  revokePendingInvitationAction,
  updateMemberRolesAction,
} from "./staff-actions";

export interface StaffMemberRow {
  readonly id: string;
  readonly displayName: string;
  readonly username: string;
  readonly email: string;
  readonly isOwner: boolean;
  readonly grantedRoles: readonly OperationalRole[];
  readonly activeRole: OperationalRole;
}

export interface StaffInvitationRow {
  readonly id: string;
  readonly grantedRoles: readonly OperationalRole[];
  readonly displayStatus: "pending" | "redeemed" | "revoked" | "expired";
  readonly expiresAtIso: string;
}

export interface StaffManagementClientProps {
  readonly locale: string;
  readonly warehouseId: string;
  readonly isSandbox?: boolean;
  readonly seatsUsed: number;
  readonly seatsLimit: number;
  readonly members: readonly StaffMemberRow[];
  readonly invitations: readonly StaffInvitationRow[];
}

export function StaffManagementClient({
  locale,
  warehouseId,
  isSandbox = false,
  seatsUsed,
  seatsLimit,
  members,
  invitations,
}: StaffManagementClientProps) {
  const t = useTranslations();
  const router = useRouter();
  const [inviteRoles, setInviteRoles] = useState<string[]>(["picker"]);
  const [directIdentifier, setDirectIdentifier] = useState("");
  const [directRoles, setDirectRoles] = useState<string[]>(["picker"]);
  const [directFieldErrors, setDirectFieldErrors] = useState<
    Readonly<Record<string, readonly string[]>>
  >({});
  const [createdInviteUrl, setCreatedInviteUrl] = useState<string | null>(null);
  const [inviteRolesErrorKey, setInviteRolesErrorKey] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [editRolesErrorKey, setEditRolesErrorKey] = useState<string | null>(null);
  const [removeMemberErrorKey, setRemoveMemberErrorKey] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [editingMember, setEditingMember] = useState<StaffMemberRow | null>(null);
  const [editingRoles, setEditingRoles] = useState<string[]>([]);
  const [removingMember, setRemovingMember] = useState<StaffMemberRow | null>(null);
  const [isPending, startTransition] = useTransition();

  const quotaFull = !isSandbox && seatsUsed >= seatsLimit;
  const inviteControlsDisabled = isSandbox || quotaFull;
  const roleOptions = OPERATIONAL_ROLES.map((role) => ({
    value: role,
    label: t(`roles.${role}`),
  }));

  function handleCreateInvite() {
    if (inviteRoles.length === 0) {
      setInviteRolesErrorKey("warehouses.validation.rolesRequired");
      return;
    }
    setInviteRolesErrorKey(null);
    setErrorKey(null);
    startTransition(async () => {
      const result = await createPendingInvitationAction({
        locale,
        warehouseId,
        grantedRoles: inviteRoles as OperationalRole[],
      });
      if (!result.ok && result.errorKey) {
        setErrorKey(result.errorKey);
        return;
      }
      if (result.invitePath) {
        const origin = typeof window !== "undefined" ? window.location.origin : "";
        setCreatedInviteUrl(`${origin}${result.invitePath}`);
      }
      setToastMessage(t("staff.inviteCreatedNotice"));
      router.refresh();
    });
  }

  function handleDirectAdd(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (directRoles.length === 0) {
      setDirectFieldErrors({ grantedRoles: ["warehouses.validation.rolesRequired"] });
      setErrorKey("errors.reasons.warehouses_zero_roles_forbidden");
      return;
    }
    setErrorKey(null);
    setDirectFieldErrors({});
    startTransition(async () => {
      const result = await directAddWarehouseMemberAction({
        locale,
        warehouseId,
        identifier: directIdentifier,
        grantedRoles: directRoles as OperationalRole[],
      });
      if (!result.ok) {
        if (result.errorKey) {
          setErrorKey(result.errorKey);
        }
        setDirectFieldErrors(result.fieldErrors ?? {});
        return;
      }
      setDirectIdentifier("");
      setDirectFieldErrors({});
      setToastMessage(t("common.save"));
      router.refresh();
    });
  }

  function handleSaveMemberRoles() {
    if (!editingMember) return;
    if (editingRoles.length === 0) {
      setEditRolesErrorKey("errors.reasons.warehouses_zero_roles_forbidden");
      return;
    }
    setEditRolesErrorKey(null);
    startTransition(async () => {
      const result = await updateMemberRolesAction({
        locale,
        warehouseId,
        membershipId: editingMember.id,
        grantedRoles: editingRoles as OperationalRole[],
      });
      if (!result.ok && result.errorKey) {
        setEditRolesErrorKey(result.errorKey);
        return;
      }
      setEditingMember(null);
      setEditRolesErrorKey(null);
      setToastMessage(t("common.save"));
      router.refresh();
    });
  }

  function handleRemoveMember() {
    if (!removingMember) return;
    setRemoveMemberErrorKey(null);
    startTransition(async () => {
      const result = await removeWarehouseMemberAction({
        locale,
        warehouseId,
        membershipId: removingMember.id,
      });
      if (!result.ok && result.errorKey) {
        setRemoveMemberErrorKey(result.errorKey);
        return;
      }
      setRemovingMember(null);
      setRemoveMemberErrorKey(null);
      router.refresh();
    });
  }

  function handleRevokeInvitation(invitationId: string) {
    setErrorKey(null);
    startTransition(async () => {
      const result = await revokePendingInvitationAction({
        locale,
        warehouseId,
        invitationId,
      });
      if (!result.ok && result.errorKey) {
        setErrorKey(result.errorKey);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-ink)]">
          {t("staff.title")}
        </h1>
        {isSandbox ? (
          <StatusBadge variant="info">{t("sandbox.soloBadge")}</StatusBadge>
        ) : (
          <StatusBadge variant={quotaFull ? "warning" : "info"}>
            <span className="tabular-nums">
              {t("staff.seatsUsage", { used: seatsUsed, limit: seatsLimit })}
            </span>
          </StatusBadge>
        )}
      </div>

      {isSandbox ? (
        <ErrorAlert variant="info" message={t("sandbox.invitesDisabledNotice")} />
      ) : null}
      {isSandbox && members.length > 1 ? (
        <ErrorAlert variant="info" message={t("sandbox.legacyExtraMembersNotice")} />
      ) : null}

      {quotaFull ? (
        <ErrorAlert variant="warning" message={t("errors.reasons.warehouses_seat_quota_reached")} />
      ) : null}

      {errorKey ? <ErrorAlert variant="error" message={t(errorKey)} /> : null}

      {createdInviteUrl ? (
        <div className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--color-info)]/40 bg-[var(--color-info-surface)] p-4">
          <p className="text-sm font-medium text-[var(--color-info)]">
            {t("staff.inviteCreatedNotice")}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              readOnly
              value={createdInviteUrl}
              aria-label={t("staff.copyInviteLink")}
              className="min-h-11 flex-1 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 text-xs text-[var(--color-ink)]"
            />
            <Button
              variant="secondary"
              onClick={() => {
                void navigator.clipboard?.writeText(createdInviteUrl);
                setToastMessage(t("common.copied"));
              }}
            >
              <Copy className="h-4 w-4" />
              <span>{t("staff.copyInviteLink")}</span>
            </Button>
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
          <h2 className="text-base font-semibold text-[var(--color-ink)]">
            {t("staff.createInviteCta")}
          </h2>
          <RoleCheckboxGroup
            label={t("staff.selectRolesLabel")}
            options={roleOptions}
            selected={inviteRoles}
            disabled={inviteControlsDisabled || isPending}
            onChange={(nextRoles) => {
              setInviteRoles(nextRoles);
              if (nextRoles.length > 0) {
                setInviteRolesErrorKey(null);
              }
            }}
            error={inviteRolesErrorKey ? t(inviteRolesErrorKey) : undefined}
          />
          <Button
            onClick={handleCreateInvite}
            disabled={inviteControlsDisabled}
            pending={isPending}
            pendingLabel={t("common.loading")}
          >
            {t("staff.createInviteCta")}
          </Button>
        </section>

        <section className="space-y-4 rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-5">
          <h2 className="text-base font-semibold text-[var(--color-ink)]">
            {t("staff.directAddTitle")}
          </h2>
          <form onSubmit={handleDirectAdd} className="space-y-4" noValidate>
            <TextField
              label={t("staff.directAddIdentifier")}
              value={directIdentifier}
              disabled={inviteControlsDisabled || isPending}
              onChange={(event) => setDirectIdentifier(event.target.value)}
              error={
                directFieldErrors.identifier?.[0] ? t(directFieldErrors.identifier[0]) : undefined
              }
            />
            <RoleCheckboxGroup
              label={t("staff.selectRolesLabel")}
              options={roleOptions}
              selected={directRoles}
              disabled={inviteControlsDisabled || isPending}
              onChange={setDirectRoles}
              error={
                directFieldErrors.grantedRoles?.[0]
                  ? t(directFieldErrors.grantedRoles[0])
                  : undefined
              }
            />
            <Button
              type="submit"
              disabled={inviteControlsDisabled}
              pending={isPending}
              pendingLabel={t("common.loading")}
            >
              <UserPlus className="h-4 w-4" />
              <span>{t("staff.directAddCta")}</span>
            </Button>
          </form>
        </section>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-[var(--color-ink)]">{t("staff.membersTab")}</h2>
        <DataTable
          rows={members}
          getRowKey={(row) => row.id}
          columns={[
            {
              key: "member",
              header: t("staff.membersTab"),
              renderCell: (row) => (
                <div>
                  <p className="font-medium text-[var(--color-ink)]">{row.displayName}</p>
                  <p className="text-xs text-[var(--color-ink-muted)]">
                    @{row.username} · {row.email}
                  </p>
                </div>
              ),
            },
            {
              key: "roles",
              header: t("invite.grantedRolesLabel"),
              renderCell: (row) => (
                <div className="flex flex-wrap gap-1">
                  {row.isOwner ? (
                    <StatusBadge variant="info">{t("common.ownerBadge")}</StatusBadge>
                  ) : null}
                  {row.grantedRoles.map((role) => (
                    <StatusBadge key={role} variant="neutral">
                      {t(`roles.${role}`)}
                    </StatusBadge>
                  ))}
                </div>
              ),
            },
            {
              key: "actions",
              header: "",
              align: "right",
              renderCell: (row) =>
                row.isOwner ? null : (
                  <div className="flex justify-end gap-2">
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setEditRolesErrorKey(null);
                        setEditingMember(row);
                        setEditingRoles([...row.grantedRoles]);
                      }}
                    >
                      {t("staff.editRoles")}
                    </Button>
                    <Button
                      variant="danger"
                      aria-label={t("staff.removeMember")}
                      onClick={() => {
                        setRemoveMemberErrorKey(null);
                        setRemovingMember(row);
                      }}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                ),
            },
          ]}
          renderMobileCard={(row) => (
            <div className="space-y-3">
              <div>
                <p className="font-semibold text-[var(--color-ink)]">{row.displayName}</p>
                <p className="text-xs text-[var(--color-ink-muted)]">
                  @{row.username} · {row.email}
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                {row.isOwner ? (
                  <StatusBadge variant="info">{t("common.ownerBadge")}</StatusBadge>
                ) : null}
                {row.grantedRoles.map((role) => (
                  <StatusBadge key={role} variant="neutral">
                    {t(`roles.${role}`)}
                  </StatusBadge>
                ))}
              </div>
              {row.isOwner ? null : (
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setEditingMember(row);
                      setEditingRoles([...row.grantedRoles]);
                    }}
                  >
                    {t("staff.editRoles")}
                  </Button>
                  <Button variant="danger" onClick={() => setRemovingMember(row)}>
                    {t("staff.removeMember")}
                  </Button>
                </div>
              )}
            </div>
          )}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-[var(--color-ink)]">
          {t("staff.invitationsTab")}
        </h2>
        <DataTable
          rows={invitations}
          getRowKey={(row) => row.id}
          emptyState={
            <EmptyState title={t("staff.invitationsTab")} description={t("staff.noInvitations")} />
          }
          columns={[
            {
              key: "roles",
              header: t("invite.grantedRolesLabel"),
              renderCell: (row) => (
                <div className="flex flex-wrap gap-1">
                  {row.grantedRoles.map((role) => (
                    <StatusBadge key={role} variant="neutral">
                      {t(`roles.${role}`)}
                    </StatusBadge>
                  ))}
                </div>
              ),
            },
            {
              key: "status",
              header: t("staff.statusColumn"),
              renderCell: (row) => (
                <StatusBadge
                  variant={
                    row.displayStatus === "pending"
                      ? "info"
                      : row.displayStatus === "redeemed"
                        ? "success"
                        : "neutral"
                  }
                >
                  {t(
                    row.displayStatus === "pending"
                      ? "staff.statusPending"
                      : row.displayStatus === "redeemed"
                        ? "staff.statusRedeemed"
                        : row.displayStatus === "revoked"
                          ? "staff.statusRevoked"
                          : "staff.statusExpired",
                  )}
                </StatusBadge>
              ),
            },
            {
              key: "expires",
              header: t("invite.expiresLabel"),
              renderCell: (row) => new Date(row.expiresAtIso).toLocaleDateString(locale),
            },
            {
              key: "actions",
              header: "",
              align: "right",
              renderCell: (row) =>
                row.displayStatus === "pending" ? (
                  <Button
                    variant="secondary"
                    disabled={isPending}
                    onClick={() => handleRevokeInvitation(row.id)}
                  >
                    {t("staff.revokeInvite")}
                  </Button>
                ) : null,
            },
          ]}
          renderMobileCard={(row) => (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StatusBadge
                  variant={
                    row.displayStatus === "pending"
                      ? "info"
                      : row.displayStatus === "redeemed"
                        ? "success"
                        : "neutral"
                  }
                >
                  {t(
                    row.displayStatus === "pending"
                      ? "staff.statusPending"
                      : row.displayStatus === "redeemed"
                        ? "staff.statusRedeemed"
                        : row.displayStatus === "revoked"
                          ? "staff.statusRevoked"
                          : "staff.statusExpired",
                  )}
                </StatusBadge>
                <span className="text-xs text-[var(--color-ink-muted)]">
                  {new Date(row.expiresAtIso).toLocaleDateString(locale)}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {row.grantedRoles.map((role) => (
                  <StatusBadge key={role} variant="neutral">
                    {t(`roles.${role}`)}
                  </StatusBadge>
                ))}
              </div>
              {row.displayStatus === "pending" ? (
                <Button
                  variant="secondary"
                  disabled={isPending}
                  onClick={() => handleRevokeInvitation(row.id)}
                >
                  {t("staff.revokeInvite")}
                </Button>
              ) : null}
            </div>
          )}
        />
      </section>

      <ConfirmDialog
        open={editingMember !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditingMember(null);
            setEditRolesErrorKey(null);
          }
        }}
        title={t("staff.editRoles")}
        confirmLabel={t("common.save")}
        cancelLabel={t("common.cancel")}
        pending={isPending}
        onConfirm={handleSaveMemberRoles}
      >
        <div className="space-y-3">
          {editRolesErrorKey ? <ErrorAlert variant="error" message={t(editRolesErrorKey)} /> : null}
          <RoleCheckboxGroup
            label={t("staff.selectRolesLabel")}
            options={roleOptions}
            selected={editingRoles}
            onChange={setEditingRoles}
            error={
              editRolesErrorKey === "errors.reasons.warehouses_zero_roles_forbidden"
                ? t(editRolesErrorKey)
                : undefined
            }
          />
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={removingMember !== null}
        onOpenChange={(open) => {
          if (!open) {
            setRemovingMember(null);
            setRemoveMemberErrorKey(null);
          }
        }}
        title={t("staff.removeMember")}
        description={
          removingMember
            ? t("staff.removeMemberConfirm", { name: removingMember.displayName })
            : undefined
        }
        confirmLabel={t("staff.removeMember")}
        cancelLabel={t("common.cancel")}
        confirmVariant="danger"
        pending={isPending}
        onConfirm={handleRemoveMember}
      >
        {removeMemberErrorKey ? (
          <ErrorAlert variant="error" message={t(removeMemberErrorKey)} />
        ) : null}
      </ConfirmDialog>

      <Toast
        message={toastMessage}
        onDismiss={() => setToastMessage(null)}
        closeLabel={t("common.close")}
      />
    </div>
  );
}
