import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import type { OperationalRole } from "./roles";

export const FREE_TIER_QUOTAS = {
  maxOwnedCustomWarehouses: 1,
  maxWarehouseSeats: 5,
  invitationTtlHours: 168,
} as const;

export const WAREHOUSE_ERROR_REASONS = {
  OWNED_WAREHOUSE_LIMIT_REACHED: "warehouses.owned_warehouse_limit_reached",
  SEAT_LIMIT_REACHED: "warehouses.seat_limit_reached",
  CANNOT_EDIT_OWNER: "warehouses.cannot_edit_owner",
  CANNOT_REMOVE_OWNER: "warehouses.cannot_remove_owner",
  ZERO_ROLES_FORBIDDEN: "warehouses.zero_roles_forbidden",
  LAST_ADMIN_PROTECTED: "warehouses.last_admin_protected",
  OWNER_CANNOT_LEAVE: "warehouses.owner_cannot_leave",
  DANGER_ZONE_MISMATCH: "warehouses.danger_zone_name_mismatch",
  INVITATION_INVALID: "warehouses.invitation_invalid",
  INVITATION_NOT_PENDING: "warehouses.invitation_not_pending",
  ALREADY_MEMBER: "warehouses.already_member",
  UNGRANTED_ROLE: "warehouses.ungranted_role",
  DIRECT_ADD_UNAVAILABLE: "warehouses.direct_add_unavailable",
  OWNER_REQUIRED: "warehouses.owner_required",
} as const;

export function canCreateOwnedWarehouse(ownedCustomWarehouseCount: number): Result<void, AppError> {
  if (ownedCustomWarehouseCount >= FREE_TIER_QUOTAS.maxOwnedCustomWarehouses) {
    return err(
      createAppError(
        "QUOTA_EXCEEDED",
        "Free plan limit reached: you can own 1 Custom Warehouse at a time.",
        {
          reason: WAREHOUSE_ERROR_REASONS.OWNED_WAREHOUSE_LIMIT_REACHED,
          limit: FREE_TIER_QUOTAS.maxOwnedCustomWarehouses,
        },
      ),
    );
  }
  return ok(undefined);
}

export function canReserveSeat(occupiedSeatCount: number): Result<void, AppError> {
  if (occupiedSeatCount >= FREE_TIER_QUOTAS.maxWarehouseSeats) {
    return err(
      createAppError(
        "QUOTA_EXCEEDED",
        "Free plan limit reached: 5/5 Seats are in use (active members + pending invitations).",
        {
          reason: WAREHOUSE_ERROR_REASONS.SEAT_LIMIT_REACHED,
          limit: FREE_TIER_QUOTAS.maxWarehouseSeats,
        },
      ),
    );
  }
  return ok(undefined);
}

export function canModifyMemberRoles(params: {
  readonly targetIsOwner: boolean;
  readonly nextGrantedRoles: readonly OperationalRole[];
  readonly remainingAdminCountAfterChange: number;
}): Result<void, AppError> {
  if (params.targetIsOwner) {
    return err(
      createAppError("FORBIDDEN", "Warehouse Owner role grants cannot be modified.", {
        reason: WAREHOUSE_ERROR_REASONS.CANNOT_EDIT_OWNER,
      }),
    );
  }
  if (params.nextGrantedRoles.length === 0) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        "An active member must hold at least one operational role. Use Remove Member to free the Seat.",
        { reason: WAREHOUSE_ERROR_REASONS.ZERO_ROLES_FORBIDDEN },
      ),
    );
  }
  if (params.remainingAdminCountAfterChange < 1) {
    return err(
      createAppError("CONFLICT", "A warehouse must retain at least one System Administrator.", {
        reason: WAREHOUSE_ERROR_REASONS.LAST_ADMIN_PROTECTED,
      }),
    );
  }
  return ok(undefined);
}

export function canRemoveMember(params: {
  readonly targetIsOwner: boolean;
  readonly remainingAdminCountAfterRemoval: number;
}): Result<void, AppError> {
  if (params.targetIsOwner) {
    return err(
      createAppError("FORBIDDEN", "The Warehouse Owner cannot be removed from the warehouse.", {
        reason: WAREHOUSE_ERROR_REASONS.CANNOT_REMOVE_OWNER,
      }),
    );
  }
  if (params.remainingAdminCountAfterRemoval < 1) {
    return err(
      createAppError("CONFLICT", "A warehouse must retain at least one System Administrator.", {
        reason: WAREHOUSE_ERROR_REASONS.LAST_ADMIN_PROTECTED,
      }),
    );
  }
  return ok(undefined);
}

export function canLeaveWarehouse(params: { readonly isOwner: boolean }): Result<void, AppError> {
  if (params.isOwner) {
    return err(
      createAppError(
        "FORBIDDEN",
        "The Warehouse Owner cannot leave their own warehouse. Use Danger Zone deletion instead.",
        { reason: WAREHOUSE_ERROR_REASONS.OWNER_CANNOT_LEAVE },
      ),
    );
  }
  return ok(undefined);
}

/**
 * Verbatim, case-sensitive comparison without trimming so Danger Zone deletion
 * requires exact confirmation of the warehouse name (AC-13).
 */
export function matchesWarehouseNameVerbatim(
  warehouseName: string,
  confirmationName: string,
): boolean {
  return warehouseName === confirmationName;
}
