import type {
  BinFreezeHoldDto,
  BinOccupancySnapshot,
  FreezeAction,
  HoldOrigin,
  StorageMode,
  ZoneType,
} from "../domain";
import type { BinDto, BinFreezeEventDto, TopologyCorePorts } from "./queries";

export interface BinUpdateConstraintSnapshot {
  readonly hasCurrentStock: boolean;
  readonly hasHistoricalMovementsOrRules: boolean;
  readonly currentWeightKg: number;
  readonly hasUnweighedStock: boolean;
  readonly maxUnitLengthCm: number | null;
  readonly maxUnitWidthCm: number | null;
  readonly maxUnitHeightCm: number | null;
}

export interface BinOccupancyPort {
  inspectBinOccupancy(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<BinOccupancySnapshot>;
  inspectBinUpdateConstraintsInTx?(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<BinUpdateConstraintSnapshot>;
  inspectZoneTypeLastBinGuardInTx?(
    transaction: unknown,
    warehouseId: string,
    zoneType: ZoneType,
    remainingActiveUnfrozenCount: number,
  ): Promise<{ readonly blocked: boolean; readonly message?: string }>;
  inspectActiveAuditBlockersInTx?(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<{
    readonly activeRecountTaskId: string | null;
    readonly pendingAdjustmentId: string | null;
  }>;
}

export interface InventoryFreezeRedirectPort {
  redirectExpectedOnSoftFreezeInTx(
    transaction: unknown,
    warehouseId: string,
    frozenBinId: string,
    actorUserId: string,
  ): Promise<{
    readonly redirectedCount: number;
    readonly unplacedCount: number;
    readonly commitments?: readonly {
      readonly id: string;
      readonly binId: string;
      readonly isUnplaced: boolean;
    }[];
  }>;
}

export const noopInventoryFreezeRedirectProvider: InventoryFreezeRedirectPort = {
  async redirectExpectedOnSoftFreezeInTx() {
    return { redirectedCount: 0, unplacedCount: 0 };
  },
};

/**
 * Default Wave 3 occupancy adapter (ADR-0004): reports zero downstream stock or task
 * occupancy until Steps 5-7 (`inventory` and `tasks`) inject live transactional queries.
 */
export const noopBinOccupancyProvider: BinOccupancyPort = {
  async inspectBinOccupancy() {
    return {
      hasCurrentStock: false,
      hasOpenTasks: false,
      hasHistoricalMovementsOrTasks: false,
    };
  },
};

export interface TopologyExtendedPorts extends TopologyCorePorts {
  readonly occupancyProvider: BinOccupancyPort;
  readonly inventoryFreezeRedirectProvider?: InventoryFreezeRedirectPort;
  readonly bulkRateLimit: {
    consumeBulkAttempt(
      userId: string,
      now?: Date,
    ): Promise<{
      readonly allowed: boolean;
      readonly retryAfterSeconds: number;
      readonly remainingAttempts: number;
    }>;
  };
  readonly bins: TopologyCorePorts["bins"] & {
    findConflictingAddressesInTx(
      transaction: unknown,
      warehouseId: string,
      canonicalAddresses: readonly string[],
    ): Promise<readonly string[]>;
    countActiveUnfrozenInZoneTypeInTx(
      transaction: unknown,
      warehouseId: string,
      zoneType: ZoneType,
    ): Promise<number>;
    insertBinsBatch(
      transaction: unknown,
      inputs: readonly {
        readonly id: string;
        readonly warehouseId: string;
        readonly zoneId: string;
        readonly aisle: string;
        readonly rack: string;
        readonly tier: number;
        readonly slot: string;
        readonly canonicalAddress: string;
        readonly tierLevel: number;
        readonly storageMode: StorageMode;
        readonly pickSequence: number | null;
        readonly maxWeightKg: number | null;
        readonly maxLengthCm: number | null;
        readonly maxWidthCm: number | null;
        readonly maxHeightCm: number | null;
      }[],
    ): Promise<readonly BinDto[]>;
    updateActiveState(
      transaction: unknown,
      warehouseId: string,
      binId: string,
      isActive: boolean,
    ): Promise<BinDto | null>;
    updateFrozenState(
      transaction: unknown,
      warehouseId: string,
      binId: string,
      isFrozen: boolean,
    ): Promise<BinDto | null>;
    deleteBin(transaction: unknown, warehouseId: string, binId: string): Promise<boolean>;
  };
  readonly freezeEvents: TopologyCorePorts["freezeEvents"] & {
    hasFreezeHistory(transaction: unknown, warehouseId: string, binId: string): Promise<boolean>;
    insertEvent(
      transaction: unknown,
      input: {
        readonly id: string;
        readonly warehouseId: string;
        readonly binId: string;
        readonly actorUserId: string;
        readonly action: FreezeAction;
        readonly reasonCode: string;
        readonly note: string | null;
      },
    ): Promise<BinFreezeEventDto>;
  };
  readonly freezeHolds?: {
    listByBin(warehouseId: string, binId: string): Promise<readonly BinFreezeHoldDto[]>;
    findActiveByBinInTx(
      transaction: unknown,
      warehouseId: string,
      binId: string,
    ): Promise<readonly BinFreezeHoldDto[]>;
    findByIdInTx(
      transaction: unknown,
      warehouseId: string,
      binId: string,
      holdId: string,
    ): Promise<BinFreezeHoldDto | null>;
    insertHoldInTx(
      transaction: unknown,
      input: {
        readonly id: string;
        readonly warehouseId: string;
        readonly binId: string;
        readonly holdOrigin: HoldOrigin;
        readonly reasonCode: string;
        readonly note: string | null;
        readonly placedByUserId: string;
      },
    ): Promise<BinFreezeHoldDto>;
    releaseHoldInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly binId: string;
        readonly holdId: string;
        readonly releasedByUserId: string;
        readonly releaseReasonCode: string;
        readonly releaseNote: string | null;
      },
    ): Promise<BinFreezeHoldDto | null>;
    releaseByOriginsInTx(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly binId: string;
        readonly origins: readonly HoldOrigin[];
        readonly releasedByUserId: string;
        readonly releaseReasonCode: string;
        readonly releaseNote: string | null;
      },
    ): Promise<readonly BinFreezeHoldDto[]>;
  };
}
