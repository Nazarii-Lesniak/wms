import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { OutboundOrderDetailDto } from "../application/types";
import { PickingTerminal } from "./picking-terminal";

const ukMessages = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../../../../messages/uk.json"), "utf8"),
) as Record<string, unknown>;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/uk/w/0194f0b0-0000-7000-8000-000000000001/outbound/order-1/pick",
}));

function buildDetail(
  status: OutboundOrderDetailDto["order"]["status"],
  stage: "allocated_storage" | "in_cart",
): OutboundOrderDetailDto {
  return {
    order: {
      id: "0194f0b0-0000-7000-8000-000000000101",
      warehouseId: "0194f0b0-0000-7000-8000-000000000001",
      orderNumber: "ORD-2026-0010",
      partnerId: "0194f0b0-0000-7000-8000-000000000201",
      status,
      isVip: true,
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
      pickedAt: null,
      checkedByUserId: null,
      checkedAt: null,
      packedByUserId: null,
      packedAt: null,
      shippedByUserId: null,
      shippedAt: null,
      cancelledByUserId: null,
      cancelledAt: null,
      createdAt: new Date("2026-12-21T07:00:00Z"),
      updatedAt: new Date("2026-12-21T08:10:00Z"),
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
        id: "alloc-2",
        outboundOrderLineId: "line-1",
        skuId: "sku-1",
        skuCode: "SKU-001",
        batchId: null,
        batchNumber: null,
        expiryDate: null,
        isBatchHeld: false,
        stage,
        locationType: stage === "in_cart" ? "cart_user" : "bin",
        locationId: stage === "in_cart" ? "u1" : "bin-b",
        canonicalAddress: "A-02-01",
        pickSequence: 20,
        isBinFrozen: false,
        quantity: 4,
      },
      {
        id: "alloc-1",
        outboundOrderLineId: "line-1",
        skuId: "sku-1",
        skuCode: "SKU-001",
        batchId: null,
        batchNumber: null,
        expiryDate: null,
        isBatchHeld: false,
        stage,
        locationType: stage === "in_cart" ? "cart_user" : "bin",
        locationId: stage === "in_cart" ? "u1" : "bin-a",
        canonicalAddress: "A-01-01",
        pickSequence: 10,
        isBinFrozen: false,
        quantity: 6,
      },
    ],
    parcels: [],
    discrepancies: [],
  };
}

describe("SCR-04 PickingTerminal", () => {
  it("renders snake-route stops ordered by pickSequence, BarcodeScanInput, and auto-preselected sole packing bin", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="uk" timeZone="Europe/Kyiv" messages={ukMessages}>
        <PickingTerminal
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          locale="uk"
          initialDetail={buildDetail("in_picking", "allocated_storage")}
          packingBins={[{ id: "pack-bin-1", code: "PACK-01" }]}
        />
      </NextIntlClientProvider>,
    );

    const firstIndex = html.indexOf("A-01-01");
    const secondIndex = html.indexOf("A-02-01");
    expect(firstIndex).toBeGreaterThan(-1);
    expect(secondIndex).toBeGreaterThan(firstIndex);
    expect(html).toContain("ORD-2026-0010");
    expect(html).toContain("Симулювати скан");
    expect(html).toContain("min-h-11");
  });

  it("renders auto-preselected sole packing bin when all stops are picked to cart", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="uk" timeZone="Europe/Kyiv" messages={ukMessages}>
        <PickingTerminal
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          locale="uk"
          initialDetail={buildDetail("in_picking", "in_cart")}
          packingBins={[{ id: "pack-bin-1", code: "PACK-01" }]}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("PACK-01");
    expect(html).toContain('value="pack-bin-1" selected=""');
  });

  it("renders Order Cancelled banner and return-to-queue CTA when order is cancelled mid-pick", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="uk" timeZone="Europe/Kyiv" messages={ukMessages}>
        <PickingTerminal
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          locale="uk"
          initialDetail={buildDetail("cancelled", "in_cart")}
          packingBins={[{ id: "pack-bin-1", code: "PACK-01" }]}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain('data-testid="order-cancelled-banner"');
    expect(html).toContain("/uk/w/0194f0b0-0000-7000-8000-000000000001/tasks");
  });
});
