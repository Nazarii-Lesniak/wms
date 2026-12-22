import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PollingQueryProvider } from "@/shared/polling";
import { PutawayExecutionClient } from "./putaway-execution-client";
import { PutawayQueueClient } from "./putaway-queue-client";
import { ReclaimTaskDialog } from "./reclaim-task-dialog";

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

describe("T12 & RF5: SCR-07 Putaway Queue, SCR-08 Execution, SCR-09 Reclaim Dialog", () => {
  it("renders SCR-07 putaway queue with FilterBar, populated rows, and role-gated actions", () => {
    const taskItem = {
      id: "task-1",
      warehouseId: "wh-1",
      taskType: "putaway" as const,
      status: "in_progress" as const,
      needsTargetBin: false,
      sourceOrigin: "inbound_receipt",
      sourceBinId: "bin-rcv",
      sourceBinAddress: "RCV-01",
      targetBinId: "bin-stg",
      targetBinAddress: "STG-01",
      skuId: "sku-1",
      skuCode: "SKU-1",
      skuName: "Coffee",
      batchId: null,
      batchNumber: null,
      quantity: 10,
      assignedToUserId: "user-1",
      assignedToDisplayName: "Petro",
      pickedUpAt: new Date("2026-12-15T10:02:00Z"),
      createdAt: new Date("2026-12-15T10:00:00Z"),
    };

    const managerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <PollingQueryProvider>
          <PutawayQueueClient
            warehouseId="wh-1"
            locale="en"
            activeRole="warehouse_manager"
            initialItems={[taskItem]}
            storageBins={[{ id: "bin-stg", label: "STG-01" }]}
          />
        </PollingQueryProvider>
      </NextIntlClientProvider>,
    );

    expect(managerHtml).toContain("Warehouse Task Queue");
    expect(managerHtml).toContain("VIP only");
    expect(managerHtml).toContain("Reclaim");
    expect(managerHtml).toContain("Search SKU code or name...");
    expect(managerHtml).toContain("All assignees");
    // warehouse_manager cannot open Print Labels (AC-13, S1-09)
    expect(managerHtml).not.toContain("Print Labels");

    // Non-owning picker does not see Open Task on another picker's in_progress task (S2-03)
    const otherPickerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <PollingQueryProvider>
          <PutawayQueueClient
            warehouseId="wh-1"
            locale="en"
            activeRole="picker"
            currentUserId="user-other"
            initialItems={[taskItem]}
            storageBins={[{ id: "bin-stg", label: "STG-01" }]}
          />
        </PollingQueryProvider>
      </NextIntlClientProvider>,
    );
    expect(otherPickerHtml).toContain("Print Labels");
    expect(otherPickerHtml).not.toContain("Open Task");
  });

  it("renders SCR-08 Step 1 pre-pickup Abort button (AC-09, S1-08) and Step 2 needsTargetBin warning + SCR-09 reclaim alert", () => {
    const prePickupHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <PutawayExecutionClient
          warehouseId="wh-1"
          locale="en"
          task={{
            id: "task-1",
            warehouseId: "wh-1",
            taskType: "putaway",
            status: "in_progress",
            needsTargetBin: false,
            sourceOrigin: "inbound_receipt",
            sourceBinId: "bin-rcv",
            sourceBinAddress: "RCV-01",
            targetBinId: "bin-stg",
            targetBinAddress: "STG-01",
            skuId: "sku-1",
            skuCode: "SKU-1",
            skuName: "Coffee",
            batchId: null,
            batchNumber: null,
            quantity: 10,
            assignedToUserId: "user-1",
            assignedToDisplayName: "Petro",
            pickedUpAt: null,
            createdAt: new Date("2026-12-15T10:00:00Z"),
          }}
          storageBins={[{ id: "bin-stg", label: "STG-01" }]}
        />
      </NextIntlClientProvider>,
    );
    expect(prePickupHtml).toContain("Confirm Source Pickup");
    expect(prePickupHtml).toContain("Abort &amp; Return to Zone");

    const execHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="uk" timeZone="Europe/Kyiv" messages={ukMessages}>
        <PutawayExecutionClient
          warehouseId="wh-1"
          locale="uk"
          task={{
            id: "task-1",
            warehouseId: "wh-1",
            taskType: "putaway",
            status: "in_progress",
            needsTargetBin: true,
            sourceOrigin: "inbound_receipt",
            sourceBinId: "bin-rcv",
            sourceBinAddress: "RCV-01",
            targetBinId: null,
            targetBinAddress: null,
            skuId: "sku-1",
            skuCode: "SKU-1",
            skuName: "Кава",
            batchId: null,
            batchNumber: null,
            quantity: 10,
            assignedToUserId: "user-1",
            assignedToDisplayName: "Петро",
            pickedUpAt: new Date("2026-12-15T10:02:00Z"),
            createdAt: new Date("2026-12-15T10:00:00Z"),
          }}
          storageBins={[{ id: "bin-stg", label: "STG-01" }]}
        />
      </NextIntlClientProvider>,
    );
    expect(execHtml).toContain("Цільову комірку не призначено");
    expect(execHtml).toContain("Підтвердити розміщення");

    const reclaimHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ReclaimTaskDialog
          open={true}
          onOpenChange={vi.fn()}
          warehouseId="wh-1"
          taskId="task-1"
          assignedToName="Petro"
          cartQuantity={10}
        />
      </NextIntlClientProvider>,
    );
    expect(reclaimHtml).toContain("Reclaim Putaway Task");
    expect(reclaimHtml).toContain("Assigned worker: Petro | Quantity in cart: 10");
  });
});
