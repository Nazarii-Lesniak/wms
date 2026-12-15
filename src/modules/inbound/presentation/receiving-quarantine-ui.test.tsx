import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DiscrepancyReviewClient } from "./discrepancy-review-client";
import { DockReceivingClient } from "./dock-receiving-client";
import { QuarantineDispositionClient } from "./quarantine-disposition-client";

const enMessages = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../../../../messages/en.json"), "utf8"),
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

describe("T11: SCR-03 Dock Receiving, SCR-05 Discrepancy Review, SCR-06 Quarantine", () => {
  it("renders SCR-03 dock receiving terminal with 3-way scan and label trigger", () => {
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
            partnerName: "Supplier A",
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
                skuCode: "SKU-001",
                skuName: "Milk 1L",
                barcode: "4820001",
                isBatchTracked: true,
                isExpiryTracked: true,
                skuPackagingId: null,
                expectedQuantity: 10,
                goodQuantity: 0,
                defectQuantity: 0,
                quarantineQuantity: 0,
              },
            ],
            receiptBatches: [],
          }}
          receivingBins={[{ id: "bin-rcv", label: "RCV-01-01-1-A" }]}
          quarantineBins={[{ id: "bin-qrt", label: "QRT-01-01-1-A" }]}
        />
      </NextIntlClientProvider>,
    );
    expect(html).toContain("ASN-2026-01");
    expect(html).toContain("Simulate Scan");
    expect(html).toContain("Print Labels");
  });

  it("renders SCR-05 discrepancy review and SCR-06 quarantine disposition views", () => {
    const discHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <DiscrepancyReviewClient
          warehouseId="wh-1"
          locale="en"
          asn={{
            id: "asn-1",
            warehouseId: "wh-1",
            asnNumber: "ASN-2026-01",
            partnerId: "p-1",
            partnerName: "Supplier A",
            status: "discrepancy",
            expectedArrivalDate: null,
            notes: null,
            discrepancyReasonCode: "supplier_shortage",
            discrepancyReasonExplanation: null,
            closureReasonCode: null,
            closureReasonExplanation: null,
            lines: [],
            receiptBatches: [],
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(discHtml).toContain("Discrepancy Review");

    const qrtHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <QuarantineDispositionClient warehouseId="wh-1" dispositions={[]} quarantineStock={[]} />
      </NextIntlClientProvider>,
    );
    expect(qrtHtml).toContain("Quarantine Dispositions");
  });
});
