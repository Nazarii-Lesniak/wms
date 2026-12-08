import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { isValidUuid } from "@/shared/ids";
import {
  type ActiveWorkBannerPayload,
  canActivateRole,
  clampActiveRole,
  FREE_TIER_QUOTAS,
  type OperationalRole,
  resolveActiveWorkBanner,
  resolveSwitchableRoles,
  switchActiveRoleSchema,
  WAREHOUSE_ERROR_REASONS,
} from "../domain";
import type { AccessibleWarehouseItem, WarehouseEntity, WarehousesPorts } from "./ports";

export interface WarehouseShellContext {
  readonly warehouse: WarehouseEntity;
  readonly membershipId: string;
  readonly isOwner: boolean;
  readonly grantedRoles: readonly OperationalRole[];
  readonly switchableRoles: readonly OperationalRole[];
  readonly activeRole: OperationalRole;
  readonly roleClamped: boolean;
  readonly activeWorkBanner: ActiveWorkBannerPayload | null;
  readonly seatsUsed: number;
  readonly seatsLimit: number;
  readonly accessibleWarehouses: readonly AccessibleWarehouseItem[];
  readonly ownedCustomWarehouseCount: number;
}

export function createShellContextUseCases(ports: WarehousesPorts) {
  return {
    async getWarehouseShellContext(
      userId: string,
      warehouseId: string,
      options: { readonly consumeClampedNotice?: boolean } = {},
    ): Promise<Result<WarehouseShellContext, AppError>> {
      if (!isValidUuid(warehouseId)) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }

      const [warehouse, membership] = await Promise.all([
        ports.warehouses.findById(warehouseId),
        ports.memberships.findByWarehouseAndUser(warehouseId, userId),
      ]);

      if (!warehouse || !membership) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }

      const grantedRoles = membership.grantedRoles as OperationalRole[];
      const clamped = clampActiveRole({
        isOwner: membership.isOwner,
        grantedRoles,
        currentActiveRole: membership.activeRole as OperationalRole,
      });

      const consumeClampedNotice = options.consumeClampedNotice ?? true;
      let roleClamped = clamped.clamped || Boolean(membership.roleClampedNoticePending);
      if (consumeClampedNotice) {
        if (clamped.clamped) {
          await ports.memberships.updateActiveRole(warehouseId, userId, clamped.activeRole);
        } else if (membership.roleClampedNoticePending) {
          roleClamped = await ports.memberships.clearRoleClampedNotice(warehouseId, userId);
        }
      }

      const [activeWork, memberCount, pendingInviteCount, accessiblePage, ownedCount] =
        await Promise.all([
          ports.activeWorkProvider.getActiveWorkForMember(userId, warehouseId),
          ports.memberships.countWarehouseMembersReadOnly(warehouseId),
          ports.invitations.countUnexpiredPendingReadOnly(warehouseId),
          ports.warehouses.listAccessibleWarehouses(userId, { limit: 100 }),
          ports.warehouses.countOwnedCustomWarehousesReadOnly(userId),
        ]);

      await ports.auth.updateLastVisitedWarehouse(userId, warehouseId);

      return ok({
        warehouse,
        membershipId: membership.id,
        isOwner: membership.isOwner,
        grantedRoles,
        switchableRoles: resolveSwitchableRoles({
          isOwner: membership.isOwner,
          grantedRoles,
        }),
        activeRole: clamped.activeRole,
        roleClamped,
        activeWorkBanner: resolveActiveWorkBanner(clamped.activeRole, activeWork),
        seatsUsed: memberCount + pendingInviteCount,
        seatsLimit: FREE_TIER_QUOTAS.maxWarehouseSeats,
        accessibleWarehouses: accessiblePage.items,
        ownedCustomWarehouseCount: ownedCount,
      });
    },

    async switchActiveRole(
      userId: string,
      warehouseId: string,
      input: { readonly targetRole: OperationalRole },
    ): Promise<Result<WarehouseShellContext, AppError>> {
      if (!isValidUuid(warehouseId)) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }
      const parsed = switchActiveRoleSchema.safeParse(input);
      if (!parsed.success) {
        return err(createAppError("VALIDATION_ERROR", "Invalid operational role."));
      }

      const switchOutcome = await ports.runInTransaction(async (transaction) => {
        const warehouse = await ports.warehouses.lockWarehouseRowForUpdate(
          transaction,
          warehouseId,
        );
        if (!warehouse) {
          return err(createAppError("NOT_FOUND", "Warehouse not found."));
        }

        const membership = await ports.memberships.findByWarehouseAndUserInTx(
          transaction,
          warehouseId,
          userId,
        );
        if (!membership) {
          return err(createAppError("NOT_FOUND", "Warehouse not found."));
        }

        const grantedRoles = membership.grantedRoles as OperationalRole[];
        if (
          !canActivateRole({
            isOwner: membership.isOwner,
            grantedRoles,
            targetRole: parsed.data.targetRole,
          })
        ) {
          return err(
            createAppError("FORBIDDEN", "You do not have permission to activate that role.", {
              reason: WAREHOUSE_ERROR_REASONS.UNGRANTED_ROLE,
            }),
          );
        }

        const updated = await ports.memberships.updateActiveRoleInTx(
          transaction,
          warehouseId,
          userId,
          parsed.data.targetRole,
        );
        if (!updated) {
          return err(
            createAppError("FORBIDDEN", "You do not have permission to activate that role.", {
              reason: WAREHOUSE_ERROR_REASONS.UNGRANTED_ROLE,
            }),
          );
        }

        return ok(undefined);
      });

      if (!switchOutcome.ok) {
        return switchOutcome;
      }

      return this.getWarehouseShellContext(userId, warehouseId, { consumeClampedNotice: false });
    },

    assertRole(
      context: WarehouseShellContext,
      allowedRoles: readonly OperationalRole[],
    ): Result<void, AppError> {
      if (!allowedRoles.includes(context.activeRole)) {
        return err(
          createAppError("FORBIDDEN", "Active operational role lacks permission for this action."),
        );
      }
      return ok(undefined);
    },
  };
}
