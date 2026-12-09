import { type AppError, ok, type Result } from "@/shared/errors";
import { validationFieldError } from "./errors";

export const ZONE_TYPES = ["receiving", "storage", "quarantine", "packing", "expedition"] as const;

export type ZoneType = (typeof ZONE_TYPES)[number];

const ZONE_CODE_REGEX = /^[A-Z0-9]{2,8}$/;
const MAX_ZONE_DISPLAY_NAME_LENGTH = 80;

export function isZoneType(candidate: string): candidate is ZoneType {
  return (ZONE_TYPES as readonly string[]).includes(candidate);
}

export function normalizeZoneCode(rawCode: string): Result<string, AppError> {
  const normalized = rawCode.trim().toUpperCase();
  if (!ZONE_CODE_REGEX.test(normalized)) {
    return validationFieldError(
      "code",
      "Zone code must be 2–8 ASCII alphanumeric characters (A–Z, 0–9) with no spaces or hyphens.",
    );
  }
  return ok(normalized);
}

export function validateZoneDisplayName(rawDisplayName: string): Result<string, AppError> {
  const trimmed = rawDisplayName.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_ZONE_DISPLAY_NAME_LENGTH) {
    return validationFieldError(
      "displayName",
      `Zone display name must be between 1 and ${MAX_ZONE_DISPLAY_NAME_LENGTH} characters.`,
    );
  }
  return ok(trimmed);
}

export function validateZoneType(rawZoneType: string): Result<ZoneType, AppError> {
  if (!isZoneType(rawZoneType)) {
    return validationFieldError(
      "zoneType",
      "Operational zone type must be Receiving, Storage, Quarantine, Packing, or Expedition.",
    );
  }
  return ok(rawZoneType);
}
