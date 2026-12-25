import { generateUuidV7 } from "@/shared/ids";

export interface AnalyticsBenchmarkFixtureSummary {
  readonly warehouseId: string;
  readonly binsCount: number;
  readonly skusCount: number;
  readonly ledgerEntriesCount: number;
}

export function buildAnalyticsBenchmarkShape(warehouseId: string): {
  readonly summary: AnalyticsBenchmarkFixtureSummary;
  readonly binAddresses: readonly string[];
  readonly skuCodes: readonly string[];
  readonly ledgerEntryIds: readonly string[];
} {
  const binAddresses: string[] = [];
  for (let i = 1; i <= 100; i++) {
    const aisle = String(Math.ceil(i / 25)).padStart(2, "0");
    const rack = String(((i - 1) % 25) + 1).padStart(2, "0");
    binAddresses.push(`STG-${aisle}-${rack}-1-A`);
  }

  const skuCodes: string[] = [];
  for (let i = 1; i <= 200; i++) {
    skuCodes.push(`BMK-${String(i).padStart(3, "0")}`);
  }

  const ledgerEntryIds: string[] = [];
  for (let i = 0; i < 10_000; i++) {
    ledgerEntryIds.push(generateUuidV7());
  }

  return {
    summary: {
      warehouseId,
      binsCount: binAddresses.length,
      skusCount: skuCodes.length,
      ledgerEntriesCount: ledgerEntryIds.length,
    },
    binAddresses,
    skuCodes,
    ledgerEntryIds,
  };
}
