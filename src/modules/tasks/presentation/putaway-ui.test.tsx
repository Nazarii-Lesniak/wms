import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PutawayExecutionClient } from "./putaway-execution-client";
import { PutawayQueueClient } from "./putaway-queue-client";
import { ReclaimTaskDialog } from "./reclaim-task-dialog";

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

describe("T12: SCR-07 Putaway Queue, SCR-08 Execution, SCR-09 Reclaim Dialog", () => {
  it("renders SCR-07 putaway queue with role-gated actions", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <PutawayQueueClient
          warehouseId="wh-1"
          locale="en"
          activeRole="picker"
          initialItems={[]}
          storageBins={[]}
        />
      </NextIntlClientProvider>,
    );
    expect(html).toContain("Putaway Queue");
    expect(html).toContain("Print Labels");
  });

  it("renders SCR-08 putaway execution and SCR-09 reclaim dialog", () => {
    const execHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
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
            sourceBinAddress: "RCV-01-01-1-A",
            targetBinId: "bin-stg",
            targetBinAddress: "STG-01-01-1-A",
            skuId: "sku-1",
            skuCode: "SKU-001",
            skuName: "Milk 1L",
            batchId: null,
            batchNumber: null,
            quantity: 10,
            assignedToUserId: "user-1",
            assignedToDisplayName: "Picker 1",
            pickedUpAt: null,
            createdAt: new Date("2026-12-15T10:00:00Z"),
          }}
          storageBins={[{ id: "bin-stg", label: "STG-01-01-1-A" }]}
        />
      </NextIntlClientProvider>,
    );
    expect(execHtml).toContain("Confirm Source Pickup");

    const reclaimHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ReclaimTaskDialog
          open={true}
          onOpenChange={() => {}}
          warehouseId="wh-1"
          taskId="task-1"
          onSuccess={() => {}}
        />
      </NextIntlClientProvider>,
    );
    expect(reclaimHtml).toContain("Reclaim");
  });
});
