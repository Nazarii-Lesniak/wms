import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";

export const OUTBOUND_ORDER_STATUSES = [
  "new",
  "allocated",
  "in_picking",
  "picked",
  "checked",
  "packed",
  "shipped",
  "cancelled",
] as const;
export type OutboundOrderStatus = (typeof OUTBOUND_ORDER_STATUSES)[number];

export const OUTBOUND_HOLD_KINDS = [
  "checker_discrepancy",
  "soft_freeze",
  "batch_hold",
  "expired_batch",
] as const;
export type OutboundHoldKind = (typeof OUTBOUND_HOLD_KINDS)[number];

export const OUTBOUND_HOLD_RESOLUTIONS = [
  "reallocated_resumed",
  "approved_short_ship",
  "cancelled",
] as const;
export type OutboundHoldResolutionAction = (typeof OUTBOUND_HOLD_RESOLUTIONS)[number];

export const OUTBOUND_ALLOCATION_STAGES = [
  "allocated_storage",
  "in_cart",
  "staged_packing",
  "staged_expedition",
  "putback_pending",
  "shipped",
  "quarantined",
  "written_off",
  "released",
] as const;
export type OutboundAllocationStage = (typeof OUTBOUND_ALLOCATION_STAGES)[number];

export function isTerminalOutboundStatus(status: OutboundOrderStatus): boolean {
  return status === "shipped" || status === "cancelled";
}

export function assertOrderCanEditOrDelete(status: OutboundOrderStatus): Result<void, AppError> {
  if (status !== "new") {
    return err(
      createAppError(
        "CONFLICT",
        status === "shipped"
          ? "Shipped outbound orders are terminal and cannot be edited or deleted."
          : `Outbound order in '${status}' status can only be edited or deleted while 'new'.`,
        { status },
      ),
    );
  }
  return ok(undefined);
}

export function assertOrderCanAllocate(status: OutboundOrderStatus): Result<void, AppError> {
  if (status !== "new") {
    return err(
      createAppError(
        "CONFLICT",
        `Only 'new' outbound orders can be allocated (current: '${status}').`,
        {
          status,
        },
      ),
    );
  }
  return ok(undefined);
}

export function assertOrderCanToggleVip(
  status: OutboundOrderStatus,
  holdKind: OutboundHoldKind | null,
): Result<void, AppError> {
  if (holdKind !== null) {
    return err(
      createAppError("CONFLICT", "Cannot change VIP priority while an active hold is open.", {
        status,
        holdKind,
      }),
    );
  }
  if (status !== "new" && status !== "allocated") {
    return err(
      createAppError(
        "CONFLICT",
        `VIP priority can only be changed on 'new' or 'allocated' orders (current: '${status}').`,
        { status },
      ),
    );
  }
  return ok(undefined);
}

export function assertOrderCanCancel(
  status: OutboundOrderStatus,
  hasSupervisorAuthority: boolean,
): Result<void, AppError> {
  if (status === "shipped") {
    return err(
      createAppError("CONFLICT", "Shipped outbound orders are terminal and cannot be cancelled.", {
        status,
      }),
    );
  }
  if (status === "cancelled") {
    return err(createAppError("CONFLICT", "Outbound order is already cancelled.", { status }));
  }
  if (status !== "new" && status !== "allocated" && !hasSupervisorAuthority) {
    return err(
      createAppError(
        "FORBIDDEN",
        "Post-pick cancellation requires Warehouse Owner or Manager / Supervisor authority.",
        { status },
      ),
    );
  }
  return ok(undefined);
}

export function assertOrderCanVerifyByChecker(
  status: OutboundOrderStatus,
  holdKind: OutboundHoldKind | null,
): Result<void, AppError> {
  if (holdKind !== null) {
    return err(
      createAppError(
        "CONFLICT",
        "Order has an active hold that must be resolved by a supervisor.",
        {
          status,
          holdKind,
        },
      ),
    );
  }
  if (status !== "picked") {
    return err(
      createAppError(
        "CONFLICT",
        `Order must be in 'picked' status for Checker verification (current: '${status}').`,
        { status },
      ),
    );
  }
  return ok(undefined);
}

export function assertOrderCanPack(
  status: OutboundOrderStatus,
  holdKind: OutboundHoldKind | null,
): Result<void, AppError> {
  if (holdKind !== null) {
    return err(
      createAppError("CONFLICT", "Order has an active hold and cannot be packed until resolved.", {
        status,
        holdKind,
      }),
    );
  }
  if (status !== "checked") {
    return err(
      createAppError(
        "CONFLICT",
        `Order must be in 'checked' status for packing (current: '${status}').`,
        { status },
      ),
    );
  }
  return ok(undefined);
}

export function assertOrderCanShip(
  status: OutboundOrderStatus,
  holdKind: OutboundHoldKind | null,
): Result<void, AppError> {
  if (holdKind !== null) {
    return err(
      createAppError("CONFLICT", "Order has an active hold and cannot be shipped.", {
        status,
        holdKind,
      }),
    );
  }
  if (status !== "packed") {
    return err(
      createAppError(
        "CONFLICT",
        `Order must be in 'packed' status before shipping (current: '${status}').`,
        { status },
      ),
    );
  }
  return ok(undefined);
}

export function assertOrderHasActiveHold(
  status: OutboundOrderStatus,
  holdKind: OutboundHoldKind | null,
): Result<void, AppError> {
  if (holdKind === null) {
    return err(
      createAppError("CONFLICT", "Order does not have an active supervisor hold to resolve.", {
        status,
      }),
    );
  }
  if (
    status !== "in_picking" &&
    status !== "picked" &&
    status !== "checked" &&
    status !== "packed"
  ) {
    return err(
      createAppError(
        "CONFLICT",
        `Supervisor hold resolution is invalid for order status '${status}'.`,
        { status, holdKind },
      ),
    );
  }
  return ok(undefined);
}
