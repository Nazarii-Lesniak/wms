import type { OperationalRole } from "@/modules/warehouses";
import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  resolveActiveBinCap,
  resolveTopologyCapabilities,
  type StorageMode,
  TOPOLOGY_ERROR_REASONS,
  type TopologyCapabilities,
  type ZoneType,
} from "../domain";

export interface ZoneDto {
  readonly id: string;
  readonly warehouseId: string;
  readonly code: string;
  readonly displayName: string;
  readonly zoneType: ZoneType;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ZoneSummaryDto extends ZoneDto {
  readonly totalBinCount: number;
  readonly activeBinCount: number;
}

export interface BinDto {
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
  readonly isActive: boolean;
  readonly isFrozen: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface BinSummaryDto extends BinDto {
  readonly zoneCode: string;
  readonly zoneDisplayName: string;
  readonly zoneType: ZoneType;
  readonly currentFreezeReasonCode: string | null;
}

export interface BinFreezeEventDto {
  readonly id: string;
  readonly warehouseId: string;
  readonly binId: string;
  readonly actorUserId: string | null;
  readonly actorDisplayName: string | null;
  readonly action: "freeze" | "unblock";
  readonly reasonCode: string;
  readonly note: string | null;
  readonly createdAt: Date;
}

export interface ActiveBinQuotaSummary {
  readonly activeBinCount: number;
  readonly activeBinCap: 100 | 200;
  readonly remainingActiveBins: number;
  readonly isSandbox: boolean;
}

export interface ZonePageDto {
  readonly items: readonly ZoneSummaryDto[];
  readonly hasNext: boolean;
  readonly hasPrev: boolean;
  readonly nextCursor: string | null;
}

export interface BinDirectoryPageDto {
  readonly items: readonly BinSummaryDto[];
  readonly hasNext: boolean;
  readonly hasPrev: boolean;
  readonly nextCursor: string | null;
  readonly quotaSummary: ActiveBinQuotaSummary;
  readonly capabilities: TopologyCapabilities;
}

export interface BinDetailDto {
  readonly bin: BinSummaryDto;
  readonly freezeHistory: readonly BinFreezeEventDto[];
  readonly capabilities: TopologyCapabilities;
}

export interface WarehouseMemberContext {
  readonly warehouseId: string;
  readonly activeRole: OperationalRole;
  readonly isSandbox: boolean;
}

export interface TopologyCorePorts {
  generateId(): string;
  runInTransaction<TResult>(work: (transaction: unknown) => Promise<TResult>): Promise<TResult>;
  requireWarehouseMember(
    userId: string,
    warehouseId: string,
  ): Promise<Result<WarehouseMemberContext, AppError>>;
  lockWarehouseForUpdate(
    transaction: unknown,
    warehouseId: string,
  ): Promise<{ readonly id: string; readonly isSandbox: boolean } | null>;
  readonly zones: {
    listByWarehouse(
      warehouseId: string,
      options: { readonly zoneType?: ZoneType; readonly after?: string; readonly limit: number },
    ): Promise<{
      readonly items: readonly ZoneSummaryDto[];
      readonly hasNext: boolean;
      readonly nextCursor: string | null;
    }>;
    findById(warehouseId: string, zoneId: string): Promise<ZoneDto | null>;
    findByIdInTx(
      transaction: unknown,
      warehouseId: string,
      zoneId: string,
    ): Promise<ZoneDto | null>;
    lockZoneForUpdate(
      transaction: unknown,
      warehouseId: string,
      zoneId: string,
    ): Promise<ZoneDto | null>;
    findByCodeInTx(
      transaction: unknown,
      warehouseId: string,
      normalizedCode: string,
    ): Promise<ZoneDto | null>;
    countBinsInZoneInTx(
      transaction: unknown,
      warehouseId: string,
      zoneId: string,
    ): Promise<{ readonly totalCount: number; readonly activeCount: number }>;
    insertZone(
      transaction: unknown,
      input: {
        readonly id: string;
        readonly warehouseId: string;
        readonly code: string;
        readonly displayName: string;
        readonly zoneType: ZoneType;
      },
    ): Promise<ZoneDto>;
    updateZone(
      transaction: unknown,
      warehouseId: string,
      zoneId: string,
      input: {
        readonly code: string;
        readonly displayName: string;
        readonly zoneType: ZoneType;
      },
    ): Promise<ZoneDto | null>;
    deleteZone(transaction: unknown, warehouseId: string, zoneId: string): Promise<boolean>;
  };
  readonly bins: {
    listDirectory(
      warehouseId: string,
      filters: {
        readonly zoneId?: string;
        readonly zoneType?: ZoneType;
        readonly search?: string;
        readonly storageMode?: StorageMode;
        readonly isActive?: boolean;
        readonly isFrozen?: boolean;
        readonly after?: string;
        readonly limit: number;
      },
    ): Promise<{
      readonly items: readonly BinSummaryDto[];
      readonly hasNext: boolean;
      readonly nextCursor: string | null;
    }>;
    findSummaryById(warehouseId: string, binId: string): Promise<BinSummaryDto | null>;
    lockBinForUpdate(
      transaction: unknown,
      warehouseId: string,
      binId: string,
    ): Promise<BinDto | null>;
    findByCanonicalAddressInTx(
      transaction: unknown,
      warehouseId: string,
      canonicalAddress: string,
    ): Promise<BinDto | null>;
    countActiveBinsInTx(transaction: unknown, warehouseId: string): Promise<number>;
    countActiveBinsReadOnly(warehouseId: string): Promise<number>;
    getMaxPickSequenceInTx(transaction: unknown, warehouseId: string): Promise<number | null>;
    insertBin(
      transaction: unknown,
      input: {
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
      },
    ): Promise<BinDto>;
    updateMutableAttributes(
      transaction: unknown,
      warehouseId: string,
      binId: string,
      input: {
        readonly storageMode: StorageMode;
        readonly pickSequence: number | null;
        readonly maxWeightKg: number | null;
        readonly maxLengthCm: number | null;
        readonly maxWidthCm: number | null;
        readonly maxHeightCm: number | null;
      },
    ): Promise<BinDto | null>;
  };
  readonly freezeEvents: {
    listByBin(warehouseId: string, binId: string): Promise<readonly BinFreezeEventDto[]>;
  };
}

export function buildQuotaSummary(params: {
  readonly activeBinCount: number;
  readonly isSandbox: boolean;
}): ActiveBinQuotaSummary {
  const activeBinCap = resolveActiveBinCap(params.isSandbox);
  return {
    activeBinCount: params.activeBinCount,
    activeBinCap,
    remainingActiveBins: Math.max(0, activeBinCap - params.activeBinCount),
    isSandbox: params.isSandbox,
  };
}

export function createResourceNotFoundError(): AppError {
  return createAppError("NOT_FOUND", "The requested warehouse topology resource was not found.", {
    reason: TOPOLOGY_ERROR_REASONS.RESOURCE_NOT_FOUND,
  });
}

export function assertSystemAdministrator(activeRole: OperationalRole): Result<void, AppError> {
  if (activeRole !== "system_administrator") {
    return err(
      createAppError(
        "FORBIDDEN",
        "Active role System Administrator is required to configure warehouse topology.",
        { reason: TOPOLOGY_ERROR_REASONS.SYSTEM_ADMIN_REQUIRED },
      ),
    );
  }
  return ok(undefined);
}

export function createTopologyQueriesUseCases(ports: TopologyCorePorts) {
  return {
    async listZones(
      userId: string,
      warehouseId: string,
      options?: { readonly zoneType?: ZoneType; readonly after?: string; readonly limit?: number },
    ): Promise<Result<ZonePageDto, AppError>> {
      const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
      if (!memberResult.ok) return memberResult;

      const page = await ports.zones.listByWarehouse(warehouseId, {
        zoneType: options?.zoneType,
        after: options?.after,
        limit: options?.limit ?? 100,
      });

      return ok({
        items: page.items,
        hasNext: page.hasNext,
        hasPrev: Boolean(options?.after),
        nextCursor: page.nextCursor,
      });
    },

    async listBins(
      userId: string,
      warehouseId: string,
      filters?: {
        readonly zoneId?: string;
        readonly zoneType?: ZoneType;
        readonly search?: string;
        readonly storageMode?: StorageMode;
        readonly isActive?: boolean;
        readonly isFrozen?: boolean;
        readonly after?: string;
        readonly limit?: number;
      },
    ): Promise<Result<BinDirectoryPageDto, AppError>> {
      const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
      if (!memberResult.ok) return memberResult;

      const [page, activeBinCount] = await Promise.all([
        ports.bins.listDirectory(warehouseId, {
          zoneId: filters?.zoneId,
          zoneType: filters?.zoneType,
          search: filters?.search,
          storageMode: filters?.storageMode,
          isActive: filters?.isActive,
          isFrozen: filters?.isFrozen,
          after: filters?.after,
          limit: filters?.limit ?? 20,
        }),
        ports.bins.countActiveBinsReadOnly(warehouseId),
      ]);

      return ok({
        items: page.items,
        hasNext: page.hasNext,
        hasPrev: Boolean(filters?.after),
        nextCursor: page.nextCursor,
        quotaSummary: buildQuotaSummary({
          activeBinCount,
          isSandbox: memberResult.value.isSandbox,
        }),
        capabilities: resolveTopologyCapabilities(memberResult.value.activeRole),
      });
    },

    async getBinDetail(
      userId: string,
      warehouseId: string,
      binId: string,
    ): Promise<Result<BinDetailDto, AppError>> {
      const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
      if (!memberResult.ok) return memberResult;

      const bin = await ports.bins.findSummaryById(warehouseId, binId);
      if (!bin) {
        return err(createResourceNotFoundError());
      }

      const freezeHistory = await ports.freezeEvents.listByBin(warehouseId, binId);
      return ok({
        bin,
        freezeHistory,
        capabilities: resolveTopologyCapabilities(memberResult.value.activeRole),
      });
    },
  };
}
