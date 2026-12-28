export function parseAdjustmentsSearchParams(raw: {
  readonly status?: string;
  readonly binId?: string;
  readonly after?: string;
}) {
  return {
    status: raw.status || undefined,
    binId: raw.binId || undefined,
    after: raw.after || undefined,
  };
}

export function parseCampaignsSearchParams(
  raw: {
    readonly status?: string;
    readonly skuId?: string;
    readonly search?: string;
    readonly after?: string;
  },
  activeRole: string,
) {
  return {
    status: raw.status || undefined,
    skuId: activeRole === "inventory_auditor" ? undefined : raw.skuId || undefined,
    search: raw.search || undefined,
    after: raw.after || undefined,
  };
}
