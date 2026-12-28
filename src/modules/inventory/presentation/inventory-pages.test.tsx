import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { loadLocaleMessages } from "@/shared/i18n/load-messages";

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

import { ErrorAlert, PageSkeleton } from "@/shared/ui";
import { MOVEMENT_KINDS, REASON_CODES } from "../domain/errors";
import { LedgerListClient } from "./ledger-list-client";
import {
  parseLedgerSearchParams,
  parsePutawayRulesSearchParams,
  parseStockSearchParams,
} from "./search-params";
import { StockListClient } from "./stock-list-client";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const enMessages = loadLocaleMessages("en");
const ukMessages = loadLocaleMessages("uk");

describe("T12: SCR-01 Stock & Reconciliation and SCR-02 Stock Ledger History", () => {
  it("parses stock and ledger URL search params cleanly and ignores invalid UUIDs", () => {
    expect(
      parseStockSearchParams({
        quality_status: "good",
        location_type: "bin",
        zone_id: "not-a-uuid",
        unplaced_only: "true",
        search: "BOLT",
        after: "not-a-uuid",
        before: "01940000-0000-7000-8000-000000000101",
      }),
    ).toEqual({
      qualityStatus: "good",
      locationType: "bin",
      search: "BOLT",
      zoneId: undefined,
      unplacedOnly: true,
      after: undefined,
      before: "01940000-0000-7000-8000-000000000101",
    });

    expect(
      parseLedgerSearchParams({
        location_type: "lost_and_found",
        movement_kind: "adjustment",
        quality_status: "quarantine",
        reason_code: "damage_write_off",
      }),
    ).toEqual({
      locationType: "lost_and_found",
      movementKind: "adjustment",
      qualityStatus: "quarantine",
      reasonCode: "damage_write_off",
      search: undefined,
      after: undefined,
      before: undefined,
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
      hasUnplacedCommitment: true,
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
          hasNext={true}
          nextCursor="next-1"
          hasPrev={true}
          prevCursor="prev-1"
        />
      </NextIntlClientProvider>,
    );

    expect(pickerHtml).toContain("Stock Balances &amp; Reconciliation");
    expect(pickerHtml).toContain("Unplaced Expected Commitments (2)");
    expect(pickerHtml).toContain("Unplaced Only");
    expect(pickerHtml).toContain("Unplaced");
    expect(pickerHtml).toContain("Previous");
    expect(pickerHtml).toContain("Next");
    expect(pickerHtml).toContain("STOR-01-01-1-A");
    expect(pickerHtml).toContain("Manual Move");
    expect(pickerHtml).not.toContain("Lost &amp; Found Adjustment");

    const emptyStockHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <StockListClient
          locale="en"
          warehouseId="wh-1"
          activeRole="picker"
          quants={[]}
          reconciliation={{
            physicalAndCartOnHandTotal: 0,
            netBoundaryLedgerDelta: 0,
            discrepancy: 0,
          }}
          unplacedCommitmentsCount={0}
          bins={[]}
          zones={[]}
          skus={[]}
          batches={[]}
          packagings={[]}
          activeFilters={{}}
          hasNext={false}
          nextCursor={null}
          hasPrev={false}
          prevCursor={null}
        />
      </NextIntlClientProvider>,
    );
    expect(emptyStockHtml).toContain("No stock balances found");
    expect(emptyStockHtml).toContain("Reset");
  });

  it("renders SCR-02 Stock Ledger History with signed boundary offsets, filters, columns, and empty state", () => {
    const entry = {
      id: "l-1",
      warehouseId: "wh-1",
      skuId: "sku-1",
      batchId: "b-1",
      qualityStatus: "good" as const,
      quantity: 12,
      fromLocationType: "lost_and_found" as const,
      fromLocationId: null,
      toLocationType: "bin" as const,
      toLocationId: "bin-1",
      movementKind: "adjustment" as const,
      reasonCode: "opening_balance" as const,
      reasonExplanation: null,
      putawayRuleId: null,
      operationReference: "ASN-01",
      actorUserId: "u-1",
      createdAt: new Date("2026-12-14T10:15:00Z"),
      skuCode: "SKU-001",
      skuName: "Steel Bolt",
      baseUom: "piece",
      batchNumber: "LOT-2026",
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
          hasNext={true}
          nextCursor="next-l"
          hasPrev={true}
          prevCursor="prev-l"
        />
      </NextIntlClientProvider>,
    );
    expect(html).toContain("Stock Ledger History");
    expect(html).toContain("STOR-01-01-1-A");
    expect(html).toContain("+12");
    expect(html).toContain("Receiver One");
    expect(html).toContain("Location Type");
    expect(html).toContain("Reason Code");
    expect(html).toContain("LOT-2026");
    expect(html).toContain("Opening Balance");
    expect(html).toContain("Previous");
    expect(html).toContain("Next");

    const emptyLedgerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <LedgerListClient
          locale="en"
          warehouseId="wh-1"
          entries={[]}
          boundaryTotals={{
            externalSupplierNet: 0,
            lostAndFoundNet: 0,
            shippedNet: 0,
            netBoundaryOffset: 0,
          }}
          activeFilters={{}}
          hasNext={false}
          nextCursor={null}
          hasPrev={false}
          prevCursor={null}
        />
      </NextIntlClientProvider>,
    );
    expect(emptyLedgerHtml).toContain("No stock ledger entries yet");
    expect(emptyLedgerHtml).toContain("Reset");

    const parsedRules = parsePutawayRulesSearchParams({
      rule_kind: "dynamic",
      is_active: "true",
      sku_id: "01940000-0000-7000-8000-000000000201",
      sku_category_id: "bad-uuid",
      search: "Beverage",
    });
    expect(parsedRules).toEqual({
      ruleKind: "dynamic",
      isActive: true,
      skuId: "01940000-0000-7000-8000-000000000201",
      skuCategoryId: undefined,
      staticBinId: undefined,
      search: "Beverage",
      after: undefined,
      before: undefined,
    });

    const loadingHtml = renderToStaticMarkup(
      <PageSkeleton variant="table" loadingLabel="Loading..." />,
    );
    expect(loadingHtml).toContain("Loading...");

    const errorHtml = renderToStaticMarkup(
      <ErrorAlert variant="error" message="Requested inventory resource was not found." />,
    );
    expect(errorHtml).toContain('role="alert"');

    const successToastHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <StockListClient
          locale="en"
          warehouseId="wh-1"
          activeRole="picker"
          quants={[]}
          reconciliation={{
            physicalAndCartOnHandTotal: 0,
            netBoundaryLedgerDelta: 0,
            discrepancy: 0,
          }}
          unplacedCommitmentsCount={0}
          bins={[]}
          zones={[]}
          skus={[]}
          batches={[]}
          packagings={[]}
          activeFilters={{}}
          initialToastMessage="Manual bin-to-bin move recorded."
          hasNext={false}
          nextCursor={null}
          hasPrev={false}
          prevCursor={null}
        />
      </NextIntlClientProvider>,
    );
    expect(successToastHtml).toContain("Manual bin-to-bin move recorded.");

    const parsedLedger = parseLedgerSearchParams({
      location_id: "01940000-0000-7000-8000-000000000101",
      location_type: "cart_user",
      sku_id: "01940000-0000-7000-8000-000000000201",
      batch_id: "01940000-0000-7000-8000-000000000301",
    });
    expect(parsedLedger.locationId).toBe("01940000-0000-7000-8000-000000000101");
    expect(parsedLedger.skuId).toBe("01940000-0000-7000-8000-000000000201");
    expect(parsedLedger.batchId).toBe("01940000-0000-7000-8000-000000000301");

    const ledgerFilteredHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <LedgerListClient
          locale="en"
          warehouseId="wh-1"
          entries={[]}
          boundaryTotals={{
            externalSupplierNet: 0,
            lostAndFoundNet: 0,
            shippedNet: 0,
            netBoundaryOffset: 0,
          }}
          activeFilters={{
            locationId: "01940000-0000-7000-8000-000000000101",
          }}
          hasNext={false}
          nextCursor={null}
          hasPrev={false}
          prevCursor={null}
        />
      </NextIntlClientProvider>,
    );
    expect(ledgerFilteredHtml.match(/>Reset</g) ?? []).toHaveLength(3);

    for (const relPath of [
      "src/app/[locale]/w/[warehouseId]/inventory/loading.tsx",
      "src/app/[locale]/w/[warehouseId]/inventory/ledger/loading.tsx",
      "src/app/[locale]/w/[warehouseId]/inventory/putaway-rules/loading.tsx",
    ]) {
      const loadingSource = readFileSync(path.join(REPO_ROOT, relPath), "utf8");
      expect(loadingSource).toContain('loadingLabel={t("common.loading")}');
    }
  });

  it("localizes every MOVEMENT_KINDS and REASON_CODES value in both uk and en with zero raw keys", () => {
    for (const [localeLabel, messages] of [
      ["en", enMessages],
      ["uk", ukMessages],
    ] as const) {
      const inventoryMessages = messages.inventory as {
        movementKinds?: Record<string, string>;
        reasonCodes?: Record<string, string>;
      };
      for (const movementKind of MOVEMENT_KINDS) {
        const label = inventoryMessages?.movementKinds?.[movementKind];
        expect(
          typeof label === "string" && label.trim().length > 0,
          `Missing ${localeLabel} translation for inventory.movementKinds.${movementKind}`,
        ).toBe(true);
      }
      for (const reasonCode of REASON_CODES) {
        const label = inventoryMessages?.reasonCodes?.[reasonCode];
        expect(
          typeof label === "string" && label.trim().length > 0,
          `Missing ${localeLabel} translation for inventory.reasonCodes.${reasonCode}`,
        ).toBe(true);
      }
    }

    const conversionEntry = {
      id: "l-2",
      warehouseId: "wh-1",
      skuId: "sku-1",
      batchId: null,
      qualityStatus: "good" as const,
      quantity: 4,
      fromLocationType: "bin" as const,
      fromLocationId: "bin-q",
      toLocationType: "bin" as const,
      toLocationId: "bin-s",
      movementKind: "quality_conversion" as const,
      reasonCode: "quarantine_release_to_good" as const,
      reasonExplanation: null,
      putawayRuleId: null,
      operationReference: "QRN-01",
      actorUserId: "u-1",
      createdAt: new Date("2026-12-14T10:15:00Z"),
      skuCode: "SKU-001",
      skuName: "Steel Bolt",
      baseUom: "piece",
      batchNumber: null,
      fromBinCanonicalAddress: "QRN-01-01-1-A",
      toBinCanonicalAddress: "STOR-01-01-1-A",
      actorDisplayName: "Manager One",
    };

    for (const [locale, messages] of [
      ["en", enMessages],
      ["uk", ukMessages],
    ] as const) {
      const html = renderToStaticMarkup(
        <NextIntlClientProvider locale={locale} timeZone="Europe/Kyiv" messages={messages}>
          <LedgerListClient
            locale={locale}
            warehouseId="wh-1"
            entries={[conversionEntry]}
            boundaryTotals={{
              externalSupplierNet: 0,
              lostAndFoundNet: 0,
              shippedNet: 0,
              netBoundaryOffset: 0,
            }}
            activeFilters={{}}
            hasNext={false}
            nextCursor={null}
            hasPrev={false}
            prevCursor={null}
          />
        </NextIntlClientProvider>,
      );
      expect(html).not.toContain("inventory.movementKinds.");
      expect(html).not.toContain("inventory.reasonCodes.");
    }
  });
});
