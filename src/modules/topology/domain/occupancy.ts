import type { OperationalRole } from "@/modules/warehouses";
import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { TOPOLOGY_ERROR_REASONS } from "./errors";

export const TOPOLOGY_WRITE_ROLES: readonly OperationalRole[] = ["system_administrator"];
export const TOPOLOGY_FREEZE_ROLES: readonly OperationalRole[] = ["warehouse_manager"];
// Listed locally so Client Components importing topology/domain never pull server warehouses/service into browser bundles.
export const TOPOLOGY_READ_ROLES: readonly OperationalRole[] = [
  "system_administrator",
  "warehouse_manager",
  "wms_operator",
  "receiver",
  "picker",
  "checker",
  "packer",
  "loader",
  "inventory_auditor",
];

export interface TopologyCapabilities {
  readonly canConfigureTopology: boolean;
  readonly canManageSoftFreeze: boolean;
}

export function resolveTopologyCapabilities(activeRole: OperationalRole): TopologyCapabilities {
  return {
    canConfigureTopology: TOPOLOGY_WRITE_ROLES.includes(activeRole),
    canManageSoftFreeze: TOPOLOGY_FREEZE_ROLES.includes(activeRole),
  };
}

export interface BinOccupancySnapshot {
  readonly hasCurrentStock: boolean;
  readonly hasOpenTasks: boolean;
  readonly hasHistoricalMovementsOrTasks: boolean;
}

export function isBinEligibleForDeactivation(
  snapshot: BinOccupancySnapshot,
): Result<void, AppError> {
  if (snapshot.hasCurrentStock) {
    return err(
      createAppError(
        "CONFLICT",
        "Cannot deactivate Bin while it holds on-hand, allocated, or expected stock.",
        { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_ACTIVE_STOCK },
      ),
    );
  }
  if (snapshot.hasOpenTasks) {
    return err(
      createAppError(
        "CONFLICT",
        "Cannot deactivate Bin while it is referenced by an open warehouse task.",
        { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_OPEN_TASKS },
      ),
    );
  }
  return ok(undefined);
}

export function isBinEligibleForHardDelete(
  snapshot: BinOccupancySnapshot,
  freezeEventCount: number,
): Result<void, AppError> {
  if (
    snapshot.hasCurrentStock ||
    snapshot.hasOpenTasks ||
    snapshot.hasHistoricalMovementsOrTasks ||
    freezeEventCount > 0
  ) {
    return err(
      createAppError(
        "CONFLICT",
        "This Bin has operational or Soft Freeze history. Softly deactivate it instead to preserve audit history.",
        { reason: TOPOLOGY_ERROR_REASONS.BIN_HAS_HISTORY_USE_DEACTIVATE },
      ),
    );
  }
  return ok(undefined);
}
