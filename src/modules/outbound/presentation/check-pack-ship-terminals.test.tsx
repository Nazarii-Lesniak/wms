import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { OutboundOrderDetailDto } from "../application/types";
import { CheckerTerminal } from "./checker-terminal";
import { LoaderTerminal } from "./loader-terminal";
import { PackerTerminal } from "./packer-terminal";

const ukMessages = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../../../../messages/uk.json"), "utf8"),
) as Record<string, unknown>;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/uk/w/0194f0b0-0000-7000-8000-000000000001/outbound/order-1",
}));

function buildDetail(status: OutboundOrderDetailDto["order"]["status"]): OutboundOrderDetailDto {
  return {
    order: {
      id: "0194f0b0-0000-7000-8000-000000000101",
      warehouseId: "0194f0b0-0000-7000-8000-000000000001",
      orderNumber: "ORD-2026-0020",
      partnerId: "0194f0b0-0000-7000-8000-000000000201",
      status,
      isVip: false,
      isShortShipped: false,
      notes: null,
      holdKind: null,
      holdReasonCode: null,
      holdReasonExplanation: null,
      holdSetByUserId: null,
      holdSetAt: null,
      holdResolutionAction: null,
      holdResolutionReasonCode: null,
      holdResolutionExplanation: null,
      holdResolvedByUserId: null,
      holdResolvedAt: null,
      shortShipReasonCode: null,
      shortShipReasonExplanation: null,
      cancelReasonCode: null,
      cancelReasonExplanation: null,
      createdByUserId: "u1",
      allocatedByUserId: "u1",
      allocatedAt: new Date("2026-12-21T08:00:00Z"),
      pickingStartedAt: new Date("2026-12-21T08:10:00Z"),
      pickedAt: new Date("2026-12-21T08:20:00Z"),
      checkedByUserId: status === "checked" || status === "packed" ? "u2" : null,
      checkedAt:
        status === "checked" || status === "packed" ? new Date("2026-12-21T08:30:00Z") : null,
      packedByUserId: status === "packed" ? "u3" : null,
      packedAt: status === "packed" ? new Date("2026-12-21T08:40:00Z") : null,
      shippedByUserId: null,
      shippedAt: null,
      cancelledByUserId: null,
      cancelledAt: null,
      createdAt: new Date("2026-12-21T07:00:00Z"),
      updatedAt: new Date("2026-12-21T08:40:00Z"),
    },
    partnerName: "ТОВ Нова Логістика",
    lines: [
      {
        id: "line-1",
        skuId: "sku-1",
        skuCode: "SKU-001",
        skuName: "Кава зернова",
        baseUom: "pcs",
        trackBatches: false,
        skuPackagingId: null,
        requestedQuantity: 10,
      },
    ],
    allocations: [
      {
        id: "alloc-1",
        outboundOrderLineId: "line-1",
        skuId: "sku-1",
        skuCode: "SKU-001",
        batchId: null,
        batchNumber: null,
        expiryDate: null,
        isBatchHeld: false,
        stage: status === "packed" ? "staged_expedition" : "staged_packing",
        locationType: "bin",
        locationId: "bin-1",
        canonicalAddress: "PACK-01",
        pickSequence: null,
        isBinFrozen: false,
        quantity: 10,
      },
    ],
    parcels:
      status === "packed"
        ? [
            {
              id: "parcel-1",
              parcelSequence: 1,
              totalParcels: 2,
              parcelBarcode: "ORD-2026-0020-P01",
              expeditionBinId: "exp-1",
              expeditionBinCode: "EXP-01",
              status: "active",
              items: [
                {
                  id: "pi-1",
                  outboundOrderLineId: "line-1",
                  skuId: "sku-1",
                  skuCode: "SKU-001",
                  batchId: null,
                  batchNumber: null,
                  quantity: 5,
                },
              ],
            },
            {
              id: "parcel-2",
              parcelSequence: 2,
              totalParcels: 2,
              parcelBarcode: "ORD-2026-0020-P02",
              expeditionBinId: "exp-1",
              expeditionBinCode: "EXP-01",
              status: "active",
              items: [
                {
                  id: "pi-2",
                  outboundOrderLineId: "line-1",
                  skuId: "sku-1",
                  skuCode: "SKU-001",
                  batchId: null,
                  batchNumber: null,
                  quantity: 5,
                },
              ],
            },
          ]
        : [],
    discrepancies: [],
  };
}

describe("SCR-05 CheckerTerminal, SCR-06/07 PackerTerminal, SCR-08 LoaderTerminal", () => {
  it("renders SCR-05 CheckerTerminal with line verification and discrepancy controls", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="uk" timeZone="Europe/Kyiv" messages={ukMessages}>
        <CheckerTerminal
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          locale="uk"
          initialDetail={buildDetail("picked")}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("ORD-2026-0020");
    expect(html).toContain("SKU-001");
    expect(html).toContain('data-testid="checker-verify-button"');
    expect(html).toContain('data-testid="checker-flag-discrepancy-button"');
  });

  it("renders SCR-06/07 PackerTerminal with expedition bin selector and shipping parcel label trigger", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="uk" timeZone="Europe/Kyiv" messages={ukMessages}>
        <PackerTerminal
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          locale="uk"
          initialDetail={buildDetail("checked")}
          expeditionBins={[{ id: "exp-1", code: "EXP-01" }]}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("ORD-2026-0020");
    expect(html).toContain("EXP-01");
    expect(html).toContain('data-testid="pack-and-stage-button"');
  });

  it("renders SCR-08 LoaderTerminal with 1/N..N/N parcels and disables confirm shipment until all parcels scanned", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="uk" timeZone="Europe/Kyiv" messages={ukMessages}>
        <LoaderTerminal
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          locale="uk"
          initialDetail={buildDetail("packed")}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("ORD-2026-0020-P01");
    expect(html).toContain("ORD-2026-0020-P02");
    expect(html).toContain("1/2");
    expect(html).toContain("2/2");
    expect(html).toContain('data-testid="confirm-shipment-button"');
    expect(html).toContain('disabled=""');
  });
});
