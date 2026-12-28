import { PARTNER_ROLE_TYPES, type PartnerRoleType } from "../domain";

export interface CatalogFiltersState {
  readonly categoryId?: string;
  readonly isActive?: boolean;
  readonly trackBatches?: boolean;
  readonly isHeld?: boolean;
  readonly search?: string;
  readonly after?: string;
}

export function parseCatalogSearchParams(raw: Record<string, string | string[] | undefined>): {
  readonly filters: CatalogFiltersState;
  readonly normalizedQueryString: string;
} {
  const firstValue = (key: string): string | undefined => {
    const val = raw[key];
    return typeof val === "string" ? val : Array.isArray(val) ? val[0] : undefined;
  };

  const categoryId = firstValue("category_id")?.trim() || undefined;
  const rawActive = firstValue("is_active");
  const isActive = rawActive === "true" ? true : rawActive === "false" ? false : undefined;
  const rawTrack = firstValue("track_batches");
  const trackBatches = rawTrack === "true" ? true : rawTrack === "false" ? false : undefined;
  const rawHeld = firstValue("is_held");
  const isHeld = rawHeld === "true" ? true : rawHeld === "false" ? false : undefined;
  const search = firstValue("search")?.trim() || undefined;
  const after = firstValue("after")?.trim() || undefined;

  const params = new URLSearchParams();
  if (categoryId) params.set("category_id", categoryId);
  if (isActive !== undefined) params.set("is_active", String(isActive));
  if (trackBatches !== undefined) params.set("track_batches", String(trackBatches));
  if (isHeld !== undefined) params.set("is_held", String(isHeld));
  if (search) params.set("search", search);
  if (after) params.set("after", after);

  return {
    filters: { categoryId, isActive, trackBatches, isHeld, search, after },
    normalizedQueryString: params.toString(),
  };
}

export interface PartnersFiltersState {
  readonly roleType?: PartnerRoleType;
  readonly isActive?: boolean;
  readonly search?: string;
  readonly after?: string;
}

export function parsePartnersSearchParams(raw: Record<string, string | string[] | undefined>): {
  readonly filters: PartnersFiltersState;
} {
  const firstValue = (key: string): string | undefined => {
    const val = raw[key];
    return typeof val === "string" ? val : Array.isArray(val) ? val[0] : undefined;
  };

  const rawRole = firstValue("role_type");
  const roleType = (PARTNER_ROLE_TYPES as readonly string[]).includes(rawRole ?? "")
    ? (rawRole as PartnerRoleType)
    : undefined;

  const rawActive = firstValue("is_active");
  const isActive = rawActive === "true" ? true : rawActive === "false" ? false : undefined;

  const search = firstValue("search")?.trim() || undefined;
  const after = firstValue("after")?.trim() || undefined;

  return {
    filters: { roleType, isActive, search, after },
  };
}
