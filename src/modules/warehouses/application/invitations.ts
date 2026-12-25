import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { isValidUuid } from "@/shared/ids";
import {
  canReserveSeat,
  createInvitationSchema,
  FREE_TIER_QUOTAS,
  type OperationalRole,
  resolveHighestPriorityRole,
  WAREHOUSE_ERROR_REASONS,
} from "../domain";
import type {
  InvitationEntity,
  InvitationListItem,
  MembershipEntity,
  PageResult,
  WarehousesPorts,
} from "./ports";

export interface InvitationTokenHelpers {
  generateRawToken(): string;
  hashToken(rawToken: string): string;
}

export interface CreatedInvitationResult {
  readonly invitation: InvitationEntity;
  readonly rawToken: string;
}

export interface InspectedInvitationResult {
  readonly invitationId: string;
  readonly warehouseId: string;
  readonly warehouseName: string;
  readonly grantedRoles: readonly OperationalRole[];
  readonly expiresAt: Date;
  readonly alreadyMember: boolean;
}

export function createInvitationUseCases(
  ports: WarehousesPorts,
  tokenHelpers: InvitationTokenHelpers,
) {
  async function requireActiveSystemAdmin(
    callerUserId: string,
    warehouseId: string,
  ): Promise<Result<MembershipEntity, AppError>> {
    if (!isValidUuid(warehouseId)) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const membership = await ports.memberships.findByWarehouseAndUser(warehouseId, callerUserId);
    if (!membership) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    if (membership.activeRole !== "system_administrator") {
      return err(
        createAppError(
          "FORBIDDEN",
          "Active System Administrator role is required to manage invitations.",
        ),
      );
    }
    return ok(membership);
  }

  async function requireActiveSystemAdminInTx(
    transaction: unknown,
    callerUserId: string,
    warehouseId: string,
  ): Promise<Result<MembershipEntity, AppError>> {
    const membership = await ports.memberships.findByWarehouseAndUserInTx(
      transaction,
      warehouseId,
      callerUserId,
    );
    if (!membership) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    if (membership.activeRole !== "system_administrator") {
      return err(
        createAppError(
          "FORBIDDEN",
          "Active System Administrator role is required to manage invitations.",
        ),
      );
    }
    return ok(membership);
  }

  return {
    async listWarehouseInvitations(
      callerUserId: string,
      warehouseId: string,
      pagination: { readonly after?: string; readonly limit?: number } = {},
    ): Promise<Result<PageResult<InvitationListItem>, AppError>> {
      const adminCheck = await requireActiveSystemAdmin(callerUserId, warehouseId);
      if (!adminCheck.ok) {
        return adminCheck;
      }
      const page = await ports.invitations.listWarehouseInvitations(warehouseId, {
        after: pagination.after,
        limit: pagination.limit ?? 50,
      });
      return ok(page);
    },

    async createPendingInvitation(
      callerUserId: string,
      warehouseId: string,
      input: { readonly grantedRoles: readonly OperationalRole[] },
    ): Promise<Result<CreatedInvitationResult, AppError>> {
      const adminCheck = await requireActiveSystemAdmin(callerUserId, warehouseId);
      if (!adminCheck.ok) {
        return adminCheck;
      }

      const parsed = createInvitationSchema.safeParse(input);
      if (!parsed.success) {
        return err(
          createAppError("VALIDATION_ERROR", "Select at least one operational role.", {
            fieldErrors: parsed.error.flatten().fieldErrors,
          }),
        );
      }

      const rawToken = tokenHelpers.generateRawToken();
      const tokenHash = tokenHelpers.hashToken(rawToken);
      const expiresAt = new Date(Date.now() + FREE_TIER_QUOTAS.invitationTtlHours * 60 * 60 * 1000);

      return ports.runInTransaction(async (transaction) => {
        const lockedWarehouse = await ports.warehouses.lockWarehouseRowForUpdate(
          transaction,
          warehouseId,
        );
        if (!lockedWarehouse) {
          return err(createAppError("NOT_FOUND", "Warehouse not found."));
        }
        if (lockedWarehouse.isSandbox) {
          return err(
            createAppError(
              "FORBIDDEN",
              "Sandbox Warehouses are strictly solo; invitations are blocked.",
              { reason: "sandbox.invite_blocked" },
            ),
          );
        }

        const txAdminCheck = await requireActiveSystemAdminInTx(
          transaction,
          callerUserId,
          warehouseId,
        );
        if (!txAdminCheck.ok) {
          return txAdminCheck;
        }

        const [memberCount, pendingInviteCount] = await Promise.all([
          ports.memberships.countWarehouseMembers(transaction, warehouseId),
          ports.invitations.countUnexpiredPending(transaction, warehouseId),
        ]);

        const seatCheck = canReserveSeat(memberCount + pendingInviteCount);
        if (!seatCheck.ok) {
          return seatCheck;
        }

        const invitation = await ports.invitations.insertInvitation(transaction, {
          warehouseId,
          createdByUserId: callerUserId,
          tokenHash,
          grantedRoles: parsed.data.grantedRoles,
          expiresAt,
        });

        return ok({ invitation, rawToken });
      });
    },

    async revokePendingInvitation(
      callerUserId: string,
      warehouseId: string,
      invitationId: string,
    ): Promise<Result<InvitationEntity, AppError>> {
      const adminCheck = await requireActiveSystemAdmin(callerUserId, warehouseId);
      if (!adminCheck.ok) {
        return adminCheck;
      }
      if (!isValidUuid(invitationId)) {
        return err(createAppError("NOT_FOUND", "Invitation not found."));
      }

      return ports.runInTransaction(async (transaction) => {
        const lockedWarehouse = await ports.warehouses.lockWarehouseRowForUpdate(
          transaction,
          warehouseId,
        );
        if (!lockedWarehouse) {
          return err(createAppError("NOT_FOUND", "Warehouse not found."));
        }
        if (lockedWarehouse.isSandbox) {
          return err(
            createAppError(
              "FORBIDDEN",
              "Sandbox Warehouses are strictly solo; invitations are blocked.",
              { reason: "sandbox.invite_blocked" },
            ),
          );
        }

        const txAdminCheck = await requireActiveSystemAdminInTx(
          transaction,
          callerUserId,
          warehouseId,
        );
        if (!txAdminCheck.ok) {
          return txAdminCheck;
        }

        const revoked = await ports.invitations.revokePending(
          transaction,
          warehouseId,
          invitationId,
        );
        if (!revoked) {
          return err(
            createAppError("CONFLICT", "Invitation is no longer pending.", {
              reason: WAREHOUSE_ERROR_REASONS.INVITATION_NOT_PENDING,
            }),
          );
        }
        return ok(revoked);
      });
    },

    /**
     * Strictly read-only inspection (AC-04): never mutates or consumes the invitation on GET.
     */
    async inspectPendingInvitation(
      rawToken: string,
      viewerUserId: string | null,
    ): Promise<Result<InspectedInvitationResult, AppError>> {
      const tokenHash = tokenHelpers.hashToken(rawToken);
      const found = await ports.invitations.findByTokenHash(tokenHash);
      if (
        found?.invitation.status !== "pending" ||
        found.invitation.expiresAt.getTime() <= Date.now()
      ) {
        return err(
          createAppError(
            "NOT_FOUND",
            "This invitation link has expired, been revoked, or already been used.",
            { reason: WAREHOUSE_ERROR_REASONS.INVITATION_INVALID },
          ),
        );
      }

      const existingMembership = viewerUserId
        ? await ports.memberships.findByWarehouseAndUser(found.invitation.warehouseId, viewerUserId)
        : null;

      return ok({
        invitationId: found.invitation.id,
        warehouseId: found.invitation.warehouseId,
        warehouseName: found.warehouseName,
        grantedRoles: found.invitation.grantedRoles as OperationalRole[],
        expiresAt: found.invitation.expiresAt,
        alreadyMember: existingMembership !== null,
      });
    },

    async redeemPendingInvitation(
      callerUserId: string,
      rawToken: string,
    ): Promise<Result<MembershipEntity, AppError>> {
      const tokenHash = tokenHelpers.hashToken(rawToken);
      const preview = await ports.invitations.findByTokenHash(tokenHash);
      if (
        preview?.invitation.status !== "pending" ||
        preview.invitation.expiresAt.getTime() <= Date.now()
      ) {
        return err(
          createAppError(
            "NOT_FOUND",
            "This invitation link has expired, been revoked, or already been used.",
            { reason: WAREHOUSE_ERROR_REASONS.INVITATION_INVALID },
          ),
        );
      }

      const warehouseId = preview.invitation.warehouseId;

      const outcome = await ports.runInTransaction(async (transaction) => {
        const lockedWarehouse = await ports.warehouses.lockWarehouseRowForUpdate(
          transaction,
          warehouseId,
        );
        if (!lockedWarehouse) {
          return err(
            createAppError("NOT_FOUND", "Invitation link is no longer valid.", {
              reason: WAREHOUSE_ERROR_REASONS.INVITATION_INVALID,
            }),
          );
        }

        // Refuse without consuming the token if the caller already holds a Seat (AC-04).
        const existing = await ports.memberships.findByWarehouseAndUserInTx(
          transaction,
          warehouseId,
          callerUserId,
        );
        if (existing) {
          return err(
            createAppError("CONFLICT", "You are already a member of this warehouse.", {
              reason: WAREHOUSE_ERROR_REASONS.ALREADY_MEMBER,
              warehouseId,
            }),
          );
        }

        const redeemed = await ports.invitations.redeemAtomically(
          transaction,
          tokenHash,
          callerUserId,
        );
        if (!redeemed) {
          return err(
            createAppError(
              "NOT_FOUND",
              "This invitation link has expired, been revoked, or already been used.",
              { reason: WAREHOUSE_ERROR_REASONS.INVITATION_INVALID },
            ),
          );
        }

        const grantedRoles = redeemed.grantedRoles as OperationalRole[];
        const initialActiveRole = resolveHighestPriorityRole(grantedRoles);
        const membership = await ports.memberships.insertMembership(transaction, {
          warehouseId,
          userId: callerUserId,
          isOwner: false,
          grantedRoles,
          activeRole: initialActiveRole,
        });

        return ok(membership);
      });

      if (outcome.ok) {
        await ports.auth.updateLastVisitedWarehouse(callerUserId, warehouseId);
      }
      return outcome;
    },
  };
}
