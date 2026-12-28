import { isValidUuid } from "@/shared/ids";
import { isStorageMode, isZoneType, type StorageMode, type ZoneType } from "../domain";

export interface TopologyDirectoryFilters {
  readonly zoneId?: string;
  readonly zoneType?: ZoneType;
  readonly search?: string;
  readonly storageMode?: StorageMode;
  readonly isActive?: boolean;
  readonly isFrozen?: boolean;
  readonly after?: string;
}

export function parseTopologyDirectorySearchParams(
  rawParams: Record<string, string | string[] | undefined>,
): {
  readonly invalidQuery: boolean;
  readonly filters: TopologyDirectoryFilters;
  readonly normalizedQueryString: string;
  readonly deletedBinToast: boolean;
  readonly readinessWarningZoneType: ZoneType | null;
} {
  const firstValue = (key: string): string | undefined => {
    const raw = rawParams[key];
    return typeof raw === "string" ? raw : Array.isArray(raw) ? raw[0] : undefined;
  };

  let invalidQuery = false;
  const search = firstValue("search")?.trim() || undefined;
  const rawZoneId = firstValue("zone_id")?.trim();
  const rawZoneType = firstValue("zone_type")?.trim();
  const rawStorageMode = firstValue("storage_mode")?.trim();
  const rawIsActive = firstValue("is_active")?.trim();
  const rawIsFrozen = firstValue("is_frozen")?.trim();
  const rawAfter = firstValue("after")?.trim();
  const deletedBinToast = firstValue("deleted")?.trim() === "1";
  const rawReadinessWarning = firstValue("readiness_warning")?.trim();
  const readinessWarningZoneType =
    rawReadinessWarning && isZoneType(rawReadinessWarning) ? rawReadinessWarning : null;

  let zoneId: string | undefined;
  if (rawZoneId) {
    if (isValidUuid(rawZoneId)) {
      zoneId = rawZoneId;
    } else {
      invalidQuery = true;
    }
  }

  let after: string | undefined;
  if (rawAfter) {
    if (isValidUuid(rawAfter)) {
      after = rawAfter;
    } else {
      invalidQuery = true;
    }
  }

  let zoneType: ZoneType | undefined;
  if (rawZoneType) {
    if (isZoneType(rawZoneType)) {
      zoneType = rawZoneType;
    } else {
      invalidQuery = true;
    }
  }

  let storageMode: StorageMode | undefined;
  if (rawStorageMode) {
    if (isStorageMode(rawStorageMode)) {
      storageMode = rawStorageMode;
    } else {
      invalidQuery = true;
    }
  }

  let isActive: boolean | undefined;
  if (rawIsActive) {
    if (rawIsActive === "true" || rawIsActive === "false") {
      isActive = rawIsActive === "true";
    } else {
      invalidQuery = true;
    }
  }

  let isFrozen: boolean | undefined;
  if (rawIsFrozen) {
    if (rawIsFrozen === "true" || rawIsFrozen === "false") {
      isFrozen = rawIsFrozen === "true";
    } else {
      invalidQuery = true;
    }
  }

  const queryParams = new URLSearchParams();
  if (search) queryParams.set("search", search);
  if (zoneId) queryParams.set("zone_id", zoneId);
  if (zoneType) queryParams.set("zone_type", zoneType);
  if (storageMode) queryParams.set("storage_mode", storageMode);
  if (isActive !== undefined) queryParams.set("is_active", String(isActive));
  if (isFrozen !== undefined) queryParams.set("is_frozen", String(isFrozen));

  return {
    invalidQuery,
    filters: {
      zoneId,
      zoneType,
      search,
      storageMode,
      isActive,
      isFrozen,
      after,
    },
    normalizedQueryString: queryParams.toString(),
    deletedBinToast,
    readinessWarningZoneType,
  };
}
