import { describe, expect, it } from "vitest";
import { attachPackagingsToSimulateScanCatalog } from "./audit-query-repository";

describe("audit-query-repository", () => {
  it("attaches active skuPackagings to simulate-scan-catalog SKU rows (F-14)", () => {
    const result = attachPackagingsToSimulateScanCatalog(
      [
        {
          id: "sku-1",
          skuCode: "SKU-001",
          name: "Widget",
          baseUom: "piece",
          barcode: null,
          trackBatches: false,
          requiresExpiry: false,
        },
        {
          id: "sku-2",
          skuCode: "SKU-002",
          name: "Bolt",
          baseUom: "piece",
          barcode: null,
          trackBatches: false,
          requiresExpiry: false,
        },
      ],
      [{ id: "pkg-1", skuId: "sku-1", name: "Case", baseUomMultiplier: 12 }],
    );

    expect(result[0]?.packagings).toEqual([{ id: "pkg-1", name: "Case", baseUomMultiplier: 12 }]);
    expect(result[1]?.packagings).toEqual([]);
  });
});
