import type { StorageMode, ZoneType } from "../domain";

export interface ZoneEntity {
  readonly id: string;
  readonly warehouseId: string;
  readonly code: string;
  readonly displayName: string;
  readonly zoneType: ZoneType;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ZoneSummaryEntity extends ZoneEntity {
  readonly totalBinCount: number;
  readonly activeBinCount: number;
}

export interface BinEntity {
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

export interface BinSummaryEntity extends BinEntity {
  readonly zoneCode: string;
  readonly zoneDisplayName: string;
  readonly zoneType: ZoneType;
  readonly currentFreezeReasonCode: string | null;
}

export interface BinFreezeEventEntity {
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

export interface DirectoryCursorPage<TItem> {
  readonly items: readonly TItem[];
  readonly hasNext: boolean;
  readonly nextCursor: string | null;
}

export interface BinDirectoryFilters {
  readonly zoneId?: string;
  readonly zoneType?: ZoneType;
  readonly search?: string;
  readonly storageMode?: StorageMode;
  readonly isActive?: boolean;
  readonly isFrozen?: boolean;
  readonly after?: string;
  readonly limit: number;
}
