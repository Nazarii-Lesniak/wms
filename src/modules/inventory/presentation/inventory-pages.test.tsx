import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
}));

vi.mock("@radix-ui/react-dialog", () => ({
  Root: ({ open, children }: { readonly open?: boolean; readonly children?: ReactNode }) =>
    open ? <div data-testid="dialog-root">{children}</div> : null,
  Portal: ({ children }: { readonly children?: ReactNode }) => <>{children}</>,
  Trigger: ({ children }: { readonly children?: ReactNode }) => <>{children}</>,
  Overlay: ({ className }: { readonly className?: string }) => <div className={className} />,
  Content: ({
    children,
    className,
  }: {
    readonly children?: ReactNode;
    readonly className?: string;
  }) => (
    <div role="dialog" className={className}>
      {children}
    </div>
  ),
  Title: ({
    children,
    className,
  }: {
    readonly children?: ReactNode;
    readonly className?: string;
  }) => <h2 className={className}>{children}</h2>,
  Description: ({
    children,
    className,
  }: {
    readonly children?: ReactNode;
    readonly className?: string;
  }) => <p className={className}>{children}</p>,
  Close: ({ children }: { readonly children?: ReactNode }) => <>{children}</>,
}));

import { LedgerListClient, parseLedgerSearchParams } from "./ledger-list-client";
import { parseStockSearchParams, StockListClient } from "./stock-list-client";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const enMessages = JSON.parse(readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8"));

describe("T12: SCR-01 Stock & Reconciliation and SCR-02 Stock Ledger History", () => {
  it("parses stock and ledger URL search params cleanly", () => {
    expect(
      parseStockSearchParams({
        quality_status: "good",
        location_type: "bin",
        search: "BOLT",
      }),
    ).toEqual({
      qualityStatus: "good",
      locationType: "bin",
      search: "BOLT",
      zoneId: undefined,
      after: undefined,
    });

    expect(
      parseLedgerSearchParams({
        movement_kind: "adjustment",
        quality_status: "quarantine",
      }),
    ).toEqual({
      movementKind: "adjustment",
      qualityStatus: "quarantine",
      search: undefined,
      after: undefined,
    });
  });

  it("renders SCR-01 with zero-sum reconciliation, unplaced-alert banner, and role-gated actions", () => {
    const sampleQuant = {
      id: "q-1",
      warehouseId: "wh-1",
      locationType: "bin" as const,
      locationId: "bin-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good" as const,
      quantityOnHand: 25,
      quantityAllocated: 5,
      quantityAvailable: 20,
      quantityExpected: 10,
      earliestReceiptAt: new Date("2026-12-10T00:00:00Z"),
      createdAt: new Date("2026-12-10T00:00:00Z"),
      updatedAt: new Date("2026-12-10T00:00:00Z"),
      skuCode: "SKU-001",
      skuName: "Steel Bolt",
      baseUom: "piece",
      batchNumber: null,
      batchExpiryDate: null,
      isBatchHeld: false,
      binCanonicalAddress: "STOR-01-01-1-A",
      zoneId: "zone-1",
      zoneCode: "STOR",
      zoneType: "storage",
      isBinFrozen: false,
      hasUnplacedCommitment: false,
    };

    const pickerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <StockListClient
          locale="en"
          warehouseId="wh-1"
          activeRole="picker"
          quants={[sampleQuant]}
          reconciliation={{
            physicalAndCartOnHandTotal: 25,
            netBoundaryLedgerDelta: 25,
            discrepancy: 0,
          }}
          unplacedCommitmentsCount={2}
          bins={[]}
          zones={[]}
          skus={[]}
          batches={[]}
          packagings={[]}
          activeFilters={{}}
          hasNext={false}
          nextCursor={null}
        />
      </NextIntlClientProvider>,
    );

    expect(pickerHtml).toContain("Stock Balances &amp; Reconciliation");
    expect(pickerHtml).toContain("Unplaced Expected Commitments (2)");
    expect(pickerHtml).toContain("STOR-01-01-1-A");
    expect(pickerHtml).toContain("Manual Move");
    expect(pickerHtml).not.toContain("Lost &amp; Found Adjustment");
  });

  it("renders SCR-02 Stock Ledger History with signed boundary offsets and empty state", () => {
    const entry = {
      id: "l-1",
      warehouseId: "wh-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good" as const,
      quantity: 12,
      fromLocationType: "external_supplier" as const,
      fromLocationId: null,
      toLocationType: "bin" as const,
      toLocationId: "bin-1",
      movementKind: "receipt" as const,
      reasonCode: null,
      reasonExplanation: null,
      putawayRuleId: null,
      operationReference: "ASN-01",
      actorUserId: "u-1",
      createdAt: new Date("2026-12-14T10:00:00Z"),
      skuCode: "SKU-001",
      skuName: "Steel Bolt",
      baseUom: "piece",
      batchNumber: null,
      fromBinCanonicalAddress: null,
      toBinCanonicalAddress: "STOR-01-01-1-A",
      actorDisplayName: "Receiver One",
    };

    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <LedgerListClient
          locale="en"
          warehouseId="wh-1"
          entries={[entry]}
          boundaryTotals={{
            externalSupplierNet: 12,
            lostAndFoundNet: 0,
            shippedNet: 0,
            netBoundaryOffset: 12,
          }}
          activeFilters={{}}
          hasNext={false}
          nextCursor={null}
        />
      </NextIntlClientProvider>,
    );
    expect(html).toContain("Stock Ledger History");
    expect(html).toContain("STOR-01-01-1-A");
    expect(html).toContain("+12");
    expect(html).toContain("Receiver One");
  });
});
