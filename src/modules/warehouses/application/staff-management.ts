import { AUTH_ERROR_REASONS } from "@/modules/auth";
import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { isValidUuid } from "@/shared/ids";
import {
  canModifyMemberRoles,
  canRemoveMember,
  canReserveSeat,
  clampActiveRole,
  directAddMemberSchema,
  type OperationalRole,
  resolveHighestPriorityRole,
  updateMemberRolesSchema,
  WAREHOUSE_ERROR_REASONS,
} from "../domain";
import type { MemberListItem, MembershipEntity, PageResult, WarehousesPorts } from "./ports";

export interface OperationalMemberDirectoryItem {
  readonly userId: string;
  readonly displayName: string;
  readonly email: string;
  readonly grantedRoles: readonly OperationalRole[];
}

export function createStaffManagementUseCases(ports: WarehousesPorts) {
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
          "Active System Administrator role is required to manage staff.",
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
          "Active System Administrator role is required to manage staff.",
        ),
      );
    }
    return ok(membership);
  }

  return {
    async listWarehouseMembers(
      callerUserId: string,
      warehouseId: string,
      pagination: { readonly after?: string; readonly limit?: number } = {},
    ): Promise<Result<PageResult<MemberListItem>, AppError>> {
      const adminCheck = await requireActiveSystemAdmin(callerUserId, warehouseId);
      if (!adminCheck.ok) {
        return adminCheck;
      }
      const page = await ports.memberships.listWarehouseMembers(warehouseId, {
        after: pagination.after,
        limit: pagination.limit ?? 50,
      });
      return ok(page);
    },

    async listWarehouseOperationalMembers(
      callerUserId: string,
      warehouseId: string,
      options: { readonly role?: OperationalRole; readonly limit?: number } = {},
    ): Promise<Result<readonly OperationalMemberDirectoryItem[], AppError>> {
      if (!isValidUuid(warehouseId)) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }
      const membership = await ports.memberships.findByWarehouseAndUser(warehouseId, callerUserId);
      if (!membership) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }
      const page = await ports.memberships.listWarehouseMembers(warehouseId, {
        limit: options.limit ?? 100,
      });
      const filtered = options.role
        ? page.items.filter(
            (member) =>
              member.isOwner || member.grantedRoles.includes(options.role as OperationalRole),
          )
        : page.items;
      return ok(
        filtered.map((member) => ({
          userId: member.userId,
          displayName: member.displayName,
          email: member.email,
          grantedRoles: member.grantedRoles as readonly OperationalRole[],
        })),
      );
    },

    async directAddWarehouseMember(
      callerUserId: string,
      warehouseId: string,
      input: { readonly identifier: string; readonly grantedRoles: readonly OperationalRole[] },
    ): Promise<Result<MembershipEntity, AppError>> {
      const adminCheck = await requireActiveSystemAdmin(callerUserId, warehouseId);
      if (!adminCheck.ok) {
        return adminCheck;
      }

      const parsed = directAddMemberSchema.safeParse(input);
      if (!parsed.success) {
        return err(
          createAppError("VALIDATION_ERROR", "Please check the identifier and selected roles.", {
            fieldErrors: parsed.error.flatten().fieldErrors,
          }),
        );
      }

      const rateLimit = await ports.auth.consumeRateLimit({
        scope: "direct_add_user",
        rawKey: callerUserId,
      });
      if (!rateLimit.allowed) {
        return err(
          createAppError("RATE_LIMITED", "Too many direct-add attempts. Please wait a minute.", {
            reason: AUTH_ERROR_REASONS.RATE_LIMITED,
            retryAfterSeconds: rateLimit.retryAfterSeconds,
          }),
        );
      }

      const targetAccount = await ports.auth.findAccountByEmailOrUsername(parsed.data.identifier);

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
              "Sandbox Warehouses are strictly solo; direct member additions are blocked.",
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

        // Uniform non-enumerating error for missing, ineligible, or self identifier (AC-07).
        if (!targetAccount || targetAccount.id === callerUserId) {
          return err(
            createAppError(
              "NOT_FOUND",
              "Unable to add this account directly. Check the identifier or send a Pending Invitation link.",
              { reason: WAREHOUSE_ERROR_REASONS.DIRECT_ADD_UNAVAILABLE },
            ),
          );
        }

        const existing = await ports.memberships.findByWarehouseAndUserInTx(
          transaction,
          warehouseId,
          targetAccount.id,
        );
        if (existing) {
          return err(
            createAppError("CONFLICT", "This account already holds a Seat in this warehouse.", {
              reason: WAREHOUSE_ERROR_REASONS.ALREADY_MEMBER,
            }),
          );
        }

        const initialActiveRole = resolveHighestPriorityRole(parsed.data.grantedRoles);
        const inserted = await ports.memberships.insertMembership(transaction, {
          warehouseId,
          userId: targetAccount.id,
          isOwner: false,
          grantedRoles: parsed.data.grantedRoles,
          activeRole: initialActiveRole,
        });
        return ok(inserted);
      });
    },

    async updateMemberRoles(
      callerUserId: string,
      warehouseId: string,
      membershipId: string,
      input: { readonly grantedRoles: readonly OperationalRole[] },
    ): Promise<Result<MembershipEntity, AppError>> {
      const adminCheck = await requireActiveSystemAdmin(callerUserId, warehouseId);
      if (!adminCheck.ok) {
        return adminCheck;
      }
      if (!isValidUuid(membershipId)) {
        return err(createAppError("NOT_FOUND", "Warehouse member not found."));
      }

      if (!Array.isArray(input.grantedRoles) || input.grantedRoles.length === 0) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            "An active member must hold at least one role. Use Remove Member to free the Seat.",
            { reason: WAREHOUSE_ERROR_REASONS.ZERO_ROLES_FORBIDDEN },
          ),
        );
      }

      const parsed = updateMemberRolesSchema.safeParse(input);
      if (!parsed.success) {
        return err(
          createAppError("VALIDATION_ERROR", "Select at least one valid operational role."),
        );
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
              "Sandbox Warehouses are strictly solo; direct member additions are blocked.",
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

        const target = await ports.memberships.findByIdInTx(transaction, warehouseId, membershipId);
        if (!target) {
          return err(createAppError("NOT_FOUND", "Warehouse member not found."));
        }

        const currentAdminCount = await ports.memberships.countSystemAdministrators(
          transaction,
          warehouseId,
        );
        const wasAdmin = target.isOwner || target.grantedRoles.includes("system_administrator");
        const willBeAdmin =
          target.isOwner || parsed.data.grantedRoles.includes("system_administrator");
        const remainingAdminCountAfterChange =
          currentAdminCount - (wasAdmin && !willBeAdmin ? 1 : 0);

        const guard = canModifyMemberRoles({
          targetIsOwner: target.isOwner,
          nextGrantedRoles: parsed.data.grantedRoles,
          remainingAdminCountAfterChange,
        });
        if (!guard.ok) {
          return guard;
        }

        const hadPicker = target.isOwner || target.grantedRoles.includes("picker");
        const willHavePicker = target.isOwner || parsed.data.grantedRoles.includes("picker");
        const hadAuditor = target.isOwner || target.grantedRoles.includes("inventory_auditor");
        const willHaveAuditor =
          target.isOwner || parsed.data.grantedRoles.includes("inventory_auditor");
        if (
          ((hadPicker && !willHavePicker) || (hadAuditor && !willHaveAuditor)) &&
          ports.activeWorkProvider.hasActiveWorkInTx
        ) {
          const hasActive = await ports.activeWorkProvider.hasActiveWorkInTx(
            transaction,
            warehouseId,
            target.userId,
          );
          if (hasActive) {
            return err(
              createAppError(
                "CONFLICT",
                "Cannot revoke floor role while this member holds an active task, blind recount, or non-empty cart.",
              ),
            );
          }
        }

        const clamped = clampActiveRole({
          isOwner: target.isOwner,
          grantedRoles: parsed.data.grantedRoles,
          currentActiveRole: target.activeRole as OperationalRole,
        });

        const updated = await ports.memberships.updateGrantedRoles(
          transaction,
          warehouseId,
          membershipId,
          parsed.data.grantedRoles,
          clamped.activeRole,
          clamped.clamped || Boolean(target.roleClampedNoticePending),
        );
        if (!updated) {
          return err(createAppError("NOT_FOUND", "Warehouse member not found."));
        }
        return ok(updated);
      });
    },

    async removeWarehouseMember(
      callerUserId: string,
      warehouseId: string,
      membershipId: string,
    ): Promise<Result<void, AppError>> {
      const adminCheck = await requireActiveSystemAdmin(callerUserId, warehouseId);
      if (!adminCheck.ok) {
        return adminCheck;
      }
      if (!isValidUuid(membershipId)) {
        return err(createAppError("NOT_FOUND", "Warehouse member not found."));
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
              "Sandbox Warehouses are strictly solo; direct member additions are blocked.",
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

        const target = await ports.memberships.findByIdInTx(transaction, warehouseId, membershipId);
        if (!target) {
          return err(createAppError("NOT_FOUND", "Warehouse member not found."));
        }

        const currentAdminCount = await ports.memberships.countSystemAdministrators(
          transaction,
          warehouseId,
        );
        const wasAdmin = target.isOwner || target.grantedRoles.includes("system_administrator");
        const remainingAdminCountAfterRemoval = currentAdminCount - (wasAdmin ? 1 : 0);

        const guard = canRemoveMember({
          targetIsOwner: target.isOwner,
          remainingAdminCountAfterRemoval,
        });
        if (!guard.ok) {
          return guard;
        }

        if (ports.activeWorkProvider.hasActiveWorkInTx) {
          const hasActive = await ports.activeWorkProvider.hasActiveWorkInTx(
            transaction,
            warehouseId,
            target.userId,
          );
          if (hasActive) {
            return err(
              createAppError(
                "CONFLICT",
                "Cannot remove member while they hold an active task, blind recount, or non-empty cart.",
              ),
            );
          }
        }

        await ports.memberships.deleteMembership(transaction, warehouseId, membershipId);
        return ok(undefined);
      });
    },
  };
}
