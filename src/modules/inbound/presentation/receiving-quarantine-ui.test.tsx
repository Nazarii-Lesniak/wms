import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DiscrepancyReviewClient } from "./discrepancy-review-client";
import {
  DockReceivingClient,
  resolveDockScanInput,
  shouldCaptureWedgeKeydown,
} from "./dock-receiving-client";
import { QuarantineDispositionClient } from "./quarantine-disposition-client";

const enMessages = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../../../../messages/en.json"), "utf8"),
) as Record<string, unknown>;
const ukMessages = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../../../../messages/uk.json"), "utf8"),
) as Record<string, unknown>;

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
  }),
}));

vi.mock("@radix-ui/react-dialog", () => ({
  Root: ({ open, children }: { readonly open?: boolean; readonly children?: ReactNode }) =>
    open ? <div>{children}</div> : null,
  Portal: ({ children }: { readonly children?: ReactNode }) => <>{children}</>,
  Overlay: () => <div />,
  Content: ({ children }: { readonly children?: ReactNode }) => <div role="dialog">{children}</div>,
  Title: ({ children }: { readonly children?: ReactNode }) => <h2>{children}</h2>,
  Description: ({ children }: { readonly children?: ReactNode }) => <p>{children}</p>,
  Close: ({ children }: { readonly children?: ReactNode }) => <>{children}</>,
  Trigger: ({ children }: { readonly children?: ReactNode }) => <>{children}</>,
}));

describe("T11 & RF5: SCR-03 Dock Receiving, SCR-05 Discrepancy Review, SCR-06 Quarantine", () => {
  it("renders SCR-03 dock receiving terminal with packaging selector, Remain column, and locked banner when not in_receiving", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <DockReceivingClient
          warehouseId="wh-1"
          locale="en"
          asn={{
            id: "asn-1",
            warehouseId: "wh-1",
            asnNumber: "ASN-2026-01",
            partnerId: "p-1",
            partnerName: "Acme Supply",
            status: "in_receiving",
            expectedArrivalDate: null,
            notes: null,
            discrepancyReasonCode: null,
            discrepancyReasonExplanation: null,
            closureReasonCode: null,
            closureReasonExplanation: null,
            lines: [
              {
                id: "line-1",
                skuId: "sku-1",
                skuCode: "SKU-1",
                skuName: "Coffee",
                barcode: "482000111",
                isBatchTracked: true,
                isExpiryTracked: true,
                skuPackagingId: null,
                expectedQuantity: 10,
                goodQuantity: 4,
                defectQuantity: 0,
                quarantineQuantity: 0,
              },
            ],
            receiptBatches: [],
          }}
          receivingBins={[{ id: "bin-rcv", label: "RCV-01" }]}
          quarantineBins={[{ id: "bin-qrt", label: "QRT-01" }]}
          packagingOptions={[
            {
              id: "pkg-1",
              skuId: "sku-1",
              label: "Case 5",
              barcode: "482000999",
              baseUomMultiplier: 5,
            },
          ]}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("Dock Receiving");
    expect(html).toContain("Remain");
    expect(html).toContain("Case 5 (x5)");
    expect(html).toContain("Confirm Receipt Batch");

    const lockedHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="uk" messages={ukMessages}>
        <DockReceivingClient
          warehouseId="wh-1"
          locale="uk"
          asn={{
            id: "asn-1",
            warehouseId: "wh-1",
            asnNumber: "ASN-2026-01",
            partnerId: "p-1",
            partnerName: "Acme Supply",
            status: "closed",
            expectedArrivalDate: null,
            notes: null,
            discrepancyReasonCode: null,
            discrepancyReasonExplanation: null,
            closureReasonCode: null,
            closureReasonExplanation: null,
            lines: [],
            receiptBatches: [],
          }}
          receivingBins={[]}
          quarantineBins={[]}
        />
      </NextIntlClientProvider>,
    );
    expect(lockedHtml).toContain("заблоковано");
  });

  it("renders SCR-05 discrepancy review with variance breakdown, receipt audit, spawned tasks, and SCR-06 quarantine quants", () => {
    const discHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <DiscrepancyReviewClient
          warehouseId="wh-1"
          locale="en"
          asn={{
            id: "asn-1",
            warehouseId: "wh-1",
            asnNumber: "ASN-2026-02",
            partnerId: "p-1",
            partnerName: "Acme Supply",
            status: "discrepancy",
            expectedArrivalDate: null,
            notes: null,
            discrepancyReasonCode: "supplier_shortage",
            discrepancyReasonExplanation: null,
            closureReasonCode: null,
            closureReasonExplanation: null,
            lines: [
              {
                id: "line-1",
                skuId: "sku-1",
                skuCode: "SKU-1",
                skuName: "Coffee",
                barcode: null,
                isBatchTracked: false,
                isExpiryTracked: false,
                skuPackagingId: null,
                expectedQuantity: 10,
                goodQuantity: 7,
                defectQuantity: 1,
                quarantineQuantity: 0,
              },
            ],
            receiptBatches: [
              {
                id: "rb-1",
                asnLineId: "line-1",
                skuId: "sku-1",
                batchId: null,
                qualityStatus: "defect",
                autoQuarantinedReason: null,
                targetBinId: "bin-qrt",
                quantity: 1,
                reasonCode: "damaged_in_transit",
                createdAt: new Date("2026-12-15T10:00:00Z"),
              },
            ],
          }}
          spawnedTasks={[
            {
              id: "task-1",
              skuCode: "SKU-1",
              sourceBinAddress: "RCV-01",
              targetBinAddress: "STG-01",
              quantity: 7,
              status: "open",
            },
          ]}
        />
      </NextIntlClientProvider>,
    );
    expect(discHtml).toContain("Discrepancy Review");
    expect(discHtml).toContain("Supplier shortage");
    expect(discHtml).toContain("Receipt Batches Audit");
    expect(discHtml).toContain("Spawned Putaway Tasks");
    expect(discHtml).toContain("STG-01");

    const quarHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <QuarantineDispositionClient
          warehouseId="wh-1"
          dispositions={[]}
          quarantineStock={[
            {
              key: "q-1",
              binId: "bin-qrt",
              binAddress: "QRT-01",
              skuId: "sku-1",
              skuCode: "SKU-1",
              skuName: "Coffee",
              batchId: "b-1",
              batchNumber: "LOT-HOLD",
              batchExpiryDate: "2020-01-01",
              isBatchHeld: true,
              isBinFrozen: true,
              qualityStatus: "quarantine",
              quantityAvailable: 4,
            },
          ]}
        />
      </NextIntlClientProvider>,
    );
    expect(quarHtml).toContain("Quarantine Dispositions");
    expect(quarHtml).toContain("Batch Hold");
    expect(quarHtml).toContain("Expired");
    expect(quarHtml).toContain("Soft Freeze");
  });

  it("shows discrepancy reason selector on SCR-03 when offsetting per-line variances sum to zero (AC-04, S1-07)", () => {
    const offsettingHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <DockReceivingClient
          warehouseId="wh-1"
          locale="en"
          warehouseLocalDate="2026-12-21"
          asn={{
            id: "asn-offset",
            warehouseId: "wh-1",
            asnNumber: "ASN-OFFSET",
            partnerId: "p-1",
            partnerName: "Acme",
            status: "in_receiving",
            expectedArrivalDate: "2026-12-21",
            notes: null,
            discrepancyReasonCode: null,
            discrepancyReasonExplanation: null,
            closureReasonCode: null,
            closureReasonExplanation: null,
            lines: [
              {
                id: "line-1",
                skuId: "sku-1",
                skuCode: "SKU-1",
                skuName: "Coffee",
                barcode: "4820001",
                isBatchTracked: false,
                isExpiryTracked: false,
                skuPackagingId: null,
                expectedQuantity: 10,
                goodQuantity: 12,
                defectQuantity: 0,
                quarantineQuantity: 0,
              },
              {
                id: "line-2",
                skuId: "sku-2",
                skuCode: "SKU-2",
                skuName: "Tea",
                barcode: "4820002",
                isBatchTracked: false,
                isExpiryTracked: false,
                skuPackagingId: null,
                expectedQuantity: 10,
                goodQuantity: 8,
                defectQuantity: 0,
                quarantineQuantity: 0,
              },
            ],
            receiptBatches: [],
          }}
          receivingBins={[{ id: "bin-rcv", label: "RCV-01" }]}
          quarantineBins={[{ id: "bin-qrt", label: "QRT-01" }]}
        />
      </NextIntlClientProvider>,
    );
    expect(offsettingHtml).toContain("Discrepancy Reason (if variance)");
  });

  it("enforces USB keyboard-wedge focus guard and resolves structured batch QR & packaging barcodes (AC-05, AC-06)", () => {
    expect(shouldCaptureWedgeKeydown("INPUT")).toBe(false);
    expect(shouldCaptureWedgeKeydown("textarea")).toBe(false);
    expect(shouldCaptureWedgeKeydown("SELECT")).toBe(false);
    expect(shouldCaptureWedgeKeydown("BODY")).toBe(true);
    expect(shouldCaptureWedgeKeydown("DIV")).toBe(true);

    const lines = [
      {
        id: "line-1",
        skuId: "sku-1",
        skuCode: "SKU-1",
        skuName: "Coffee",
        barcode: "4820001",
        isBatchTracked: true,
        isExpiryTracked: true,
        skuPackagingId: null,
        expectedQuantity: 24,
        goodQuantity: 0,
        defectQuantity: 0,
        quarantineQuantity: 0,
      },
    ];
    const packagings = [
      {
        id: "pkg-box-12",
        skuId: "sku-1",
        label: "Box 12",
        barcode: "4829999000123",
        baseUomMultiplier: 12,
      },
    ];

    const qrResolved = resolveDockScanInput(
      JSON.stringify({ v: 1, sku: "SKU-1", batch: "LOT-2027-A", expiry: "2027-08-15" }),
      lines,
      packagings,
    );
    expect(qrResolved).toEqual({
      kind: "line",
      lineId: "line-1",
      packagingId: "",
      batchCode: "LOT-2027-A",
      expiryDate: "2027-08-15",
    });

    const pkgResolved = resolveDockScanInput("4829999000123", lines, packagings);
    expect(pkgResolved).toEqual({
      kind: "packaging",
      lineId: "line-1",
      packagingId: "pkg-box-12",
      baseUomMultiplier: 12,
    });

    expect(resolveDockScanInput("UNKNOWN-999", lines, packagings)).toBeNull();
  });
});
