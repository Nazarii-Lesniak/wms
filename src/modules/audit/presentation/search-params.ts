function firstTrimmedValue(
  raw: Record<string, string | string[] | undefined>,
  key: string,
): string | undefined {
  const value = raw[key];
  const candidate = typeof value === "string" ? value : Array.isArray(value) ? value[0] : undefined;
  const trimmed = candidate?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : undefined;
}

export function parseAdjustmentsSearchParams(raw: Record<string, string | string[] | undefined>) {
  return {
    status: firstTrimmedValue(raw, "status"),
    binId: firstTrimmedValue(raw, "binId"),
    after: firstTrimmedValue(raw, "after"),
  };
}

export function parseCampaignsSearchParams(
  raw: Record<string, string | string[] | undefined>,
  activeRole: string,
) {
  return {
    status: firstTrimmedValue(raw, "status"),
    skuId: activeRole === "inventory_auditor" ? undefined : firstTrimmedValue(raw, "skuId"),
    search: firstTrimmedValue(raw, "search"),
    after: firstTrimmedValue(raw, "after"),
  };
}
