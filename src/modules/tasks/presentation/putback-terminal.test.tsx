import { readFileSync } from "node:fs";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { WarehouseTaskDirectoryItem } from "../application/ports";
import { PutawayQueueClient } from "./putaway-queue-client";
import { PutbackTerminal } from "./putback-terminal";

const ukMessages = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../../../../messages/uk.json"), "utf8"),
) as Record<string, unknown>;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/uk/w/0194f0b0-0000-7000-8000-000000000001/tasks",
}));

const sampleTasks: readonly WarehouseTaskDirectoryItem[] = [
  {
    id: "task-pick-1",
    warehouseId: "0194f0b0-0000-7000-8000-000000000001",
    taskType: "pick",
    status: "in_progress",
    needsTargetBin: false,
    sourceOrigin: "outbound_order",
    outboundOrderId: "order-1",
    outboundOrderNumber: "ORD-2026-0030",
    isVip: true,
    sourceBinId: "bin-1",
    sourceBinAddress: "A-01-01",
    targetBinId: null,
    targetBinAddress: null,
    skuId: "sku-1",
    skuCode: "SKU-001",
    skuName: "Кава",
    batchId: null,
    batchNumber: null,
    quantity: 5,
    assignedToUserId: "user-picker-1",
    assignedToDisplayName: "Picker One",
    pickedUpAt: null,
    createdAt: new Date("2026-12-21T09:00:00Z"),
  },
  {
    id: "task-putback-1",
    warehouseId: "0194f0b0-0000-7000-8000-000000000001",
    taskType: "putback",
    status: "bound_pending",
    needsTargetBin: true,
    sourceOrigin: "outbound_cart_cancel",
    outboundOrderId: "order-2",
    outboundOrderNumber: "ORD-2026-0031",
    isVip: false,
    sourceBinId: "bin-pack",
    sourceBinAddress: "CART",
    targetBinId: null,
    targetBinAddress: null,
    skuId: "sku-1",
    skuCode: "SKU-001",
    skuName: "Кава",
    batchId: null,
    batchNumber: null,
    quantity: 3,
    assignedToUserId: "user-picker-1",
    assignedToDisplayName: "Picker One",
    pickedUpAt: null,
    createdAt: new Date("2026-12-21T09:05:00Z"),
  },
  {
    id: "task-open-putback-2",
    warehouseId: "0194f0b0-0000-7000-8000-000000000001",
    taskType: "putback",
    status: "open",
    needsTargetBin: false,
    sourceOrigin: "outbound_staging_cancel",
    outboundOrderId: "order-3",
    outboundOrderNumber: "ORD-2026-0032",
    isVip: false,
    sourceBinId: "bin-pack",
    sourceBinAddress: "PACK-01",
    targetBinId: "bin-stor-1",
    targetBinAddress: "A-01-02",
    skuId: "sku-1",
    skuCode: "SKU-001",
    skuName: "Кава",
    batchId: null,
    batchNumber: null,
    quantity: 2,
    assignedToUserId: null,
    assignedToDisplayName: null,
    pickedUpAt: null,
    createdAt: new Date("2026-12-21T09:10:00Z"),
  },
];

function renderWithProviders(node: React.ReactNode): string {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider locale="uk" timeZone="Europe/Kyiv" messages={ukMessages}>
        {node}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("SCR-03 PutawayQueueClient & SCR-10 PutbackTerminal", () => {
  it("renders VIP badge, bound_pending status, taskType filter, max-1 active task warning, and pick/putback resume links", () => {
    const html = renderWithProviders(
      <PutawayQueueClient
        warehouseId="0194f0b0-0000-7000-8000-000000000001"
        locale="uk"
        activeRole="picker"
        currentUserId="user-picker-1"
        initialItems={sampleTasks}
        storageBins={[{ id: "bin-stor-1", label: "A-01-02" }]}
      />,
    );

    expect(html).toContain("VIP");
    expect(html).toContain("bound_pending");
    expect(html).toContain('data-testid="single-active-task-warning"');
    expect(html).toContain("/uk/w/0194f0b0-0000-7000-8000-000000000001/outbound/order-1/pick");
  });

  it("renders SCR-10 PutbackTerminal for cart-origin with Abort disabled and manual target override when needsTargetBin", () => {
    const html = renderWithProviders(
      <PutbackTerminal
        warehouseId="0194f0b0-0000-7000-8000-000000000001"
        locale="uk"
        task={sampleTasks[1] as WarehouseTaskDirectoryItem}
        storageBins={[{ id: "bin-stor-1", label: "A-01-02" }]}
      />,
    );

    expect(html).toContain('data-testid="complete-putback-button"');
    expect(html).toContain('data-testid="override-target-bin-section"');
    expect(html).not.toContain('data-testid="abort-putback-button"');
  });

  it("renders SCR-10 PutbackTerminal for staging-origin with Pick Up Cart and Abort enabled", () => {
    const html = renderWithProviders(
      <PutbackTerminal
        warehouseId="0194f0b0-0000-7000-8000-000000000001"
        locale="uk"
        task={sampleTasks[2] as WarehouseTaskDirectoryItem}
        storageBins={[{ id: "bin-stor-1", label: "A-01-02" }]}
      />,
    );

    expect(html).toContain('data-testid="pickup-putback-button"');
    expect(html).toContain('data-testid="abort-putback-button"');
  });
});
