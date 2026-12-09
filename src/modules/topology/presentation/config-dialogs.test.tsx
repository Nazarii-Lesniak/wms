import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BinFormDialog, computeBinAddressPreview } from "./bin-form-dialog";
import { BulkBinGeneratorDialog, computeBulkGeneratorPreview } from "./bulk-bin-generator-dialog";
import { isPopulatedZoneLocked, ZoneFormDialog } from "./zone-form-dialog";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const enMessages = JSON.parse(
  readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8"),
) as Record<string, unknown>;

describe("T9: SCR-02 ZoneFormDialog, SCR-04 BinFormDialog, SCR-05 BulkBinGeneratorDialog", () => {
  it("detects populated Zone immutability and renders ZoneFormDialog (SCR-02)", () => {
    expect(
      isPopulatedZoneLocked({
        id: "z-1",
        warehouseId: "wh-1",
        code: "STG",
        displayName: "Storage",
        zoneType: "storage",
        totalBinCount: 0,
        activeBinCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    ).toBe(false);

    expect(
      isPopulatedZoneLocked({
        id: "z-1",
        warehouseId: "wh-1",
        code: "STG",
        displayName: "Storage",
        zoneType: "storage",
        totalBinCount: 2,
        activeBinCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    ).toBe(true);

    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ZoneFormDialog
          open={false}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="wh-1"
          zone={null}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(typeof html).toBe("string");
  });

  it("computes live canonical barcode and Tier Level preview for BinFormDialog (SCR-04)", () => {
    expect(
      computeBinAddressPreview({
        zoneCode: "STG",
        aisle: "1",
        rack: "2",
        tier: "3",
        slot: "a",
      }),
    ).toEqual({ canonicalAddress: "STG-01-02-3-A", tierLevel: 3 });

    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <BinFormDialog
          open={false}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="wh-1"
          zones={[]}
          bin={null}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(typeof html).toBe("string");
  });

  it("computes live bulk batch count and quota delta preview for BulkBinGeneratorDialog (SCR-05)", () => {
    expect(
      computeBulkGeneratorPreview({
        aisleFrom: "1",
        aisleTo: "2",
        rackFrom: "1",
        rackTo: "3",
        tierFrom: "1",
        tierTo: "2",
        slotType: "alpha",
        slotFrom: "A",
        slotTo: "B",
        activeBinCount: 24,
        activeBinCap: 100,
      }),
    ).toEqual({
      valid: true,
      batchCount: 24,
      quotaAfter: 48,
      exceedsBatchCap: false,
      exceedsWarehouseQuota: false,
    });

    expect(
      computeBulkGeneratorPreview({
        aisleFrom: "1",
        aisleTo: "10",
        rackFrom: "1",
        rackTo: "11",
        tierFrom: "1",
        tierTo: "1",
        slotType: "numeric",
        slotFrom: "1",
        slotTo: "1",
        activeBinCount: 0,
        activeBinCap: 100,
      }),
    ).toMatchObject({
      valid: true,
      batchCount: 110,
      exceedsBatchCap: true,
      exceedsWarehouseQuota: true,
    });

    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <BulkBinGeneratorDialog
          open={false}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="wh-1"
          zones={[]}
          quotaSummary={{
            activeBinCount: 0,
            activeBinCap: 100,
            remainingActiveBins: 100,
            isSandbox: false,
          }}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(typeof html).toBe("string");
  });
});
