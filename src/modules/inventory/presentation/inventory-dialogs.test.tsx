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

import { FefoPreviewDrawer } from "./fefo-preview-drawer";
import { LostAndFoundDialog } from "./lost-and-found-dialog";
import { ManualMoveDialog } from "./manual-move-dialog";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const enMessages = JSON.parse(readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8"));

const sampleBins = [
  { id: "01940000-0000-7000-8000-000000000101", label: "STOR-01-01-1-A" },
  { id: "01940000-0000-7000-8000-000000000102", label: "STOR-01-01-1-B" },
];

const sampleSkus = [{ id: "01940000-0000-7000-8000-000000000201", label: "SKU-001 — Bolt" }];

describe("T13: SCR-03, SCR-04, SCR-08 stock operation dialogs", () => {
  it("renders SCR-03 Manual Move dialog with source/destination bins and Base UoM quantity", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ManualMoveDialog
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="01940000-0000-7000-8000-000000000001"
          bins={sampleBins}
          skus={sampleSkus}
          batches={[]}
          packagings={[]}
          initialError="Target or source Bin is under Soft Freeze."
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("Manual Bin-to-Bin Move");
    expect(html).toContain("STOR-01-01-1-A");
    expect(html).toContain("SKU-001 — Bolt");
    expect(html).toContain("Soft Freeze");
    expect(html).toContain("Simulate Scan");
    expect(html).toContain("1× Base UoM");
    expect(html).toContain("noValidate");

    const moveValidationHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ManualMoveDialog
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="01940000-0000-7000-8000-000000000001"
          bins={sampleBins}
          skus={sampleSkus}
          batches={[]}
          packagings={[]}
          initialFieldErrors={{
            destinationBinId: ["Destination Bin must differ from Source Bin."],
            quantity: ["Quantity must be a positive integer."],
          }}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(moveValidationHtml).toContain("Destination Bin must differ from Source Bin.");
    expect(moveValidationHtml).toContain("Quantity must be a positive integer.");
  });

  it("renders SCR-04 Lost & Found adjustment dialog with Reason Codes and explanation field", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <LostAndFoundDialog
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="01940000-0000-7000-8000-000000000001"
          bins={sampleBins}
          skus={sampleSkus}
          batches={[]}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("Lost &amp; Found Stock Adjustment");
    expect(html).toContain("Opening Balance");
    expect(html).toContain("Reason Explanation");

    const adjustmentErrorValidationHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <LostAndFoundDialog
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="01940000-0000-7000-8000-000000000001"
          bins={sampleBins}
          skus={sampleSkus}
          batches={[]}
          initialError="Insufficient on-hand stock in the source location."
          initialFieldErrors={{
            quantityDelta: ["Quantity delta must be a non-zero integer."],
            reasonExplanation: ["Explanation is required when reason code is other."],
          }}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(adjustmentErrorValidationHtml).toContain(
      "Insufficient on-hand stock in the source location.",
    );
    expect(adjustmentErrorValidationHtml).toContain("Quantity delta must be a non-zero integer.");
    expect(adjustmentErrorValidationHtml).toContain(
      "Explanation is required when reason code is other.",
    );
  });

  it("renders SCR-08 strictly read-only FEFO Preview with slices, excluded lots, and empty partial state", () => {
    const successHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <FefoPreviewDrawer
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="01940000-0000-7000-8000-000000000001"
          skus={sampleSkus}
          batches={[
            {
              id: "01940000-0000-7000-8000-000000000301",
              label: "LOT-001",
              expiryDate: "2026-12-20",
            },
          ]}
          binLabels={{ "01940000-0000-7000-8000-000000000101": "STOR-01-01-1-A" }}
          initialFieldErrors={{ quantity: ["Quantity must be a positive integer."] }}
          initialOutcome={{
            slices: [
              {
                binId: "01940000-0000-7000-8000-000000000101",
                skuId: "01940000-0000-7000-8000-000000000201",
                batchId: "01940000-0000-7000-8000-000000000301",
                qualityStatus: "good",
                quantity: 7,
              },
            ],
            allocatedQuantity: 7,
            shortfall: 0,
            excludedReasons: [
              {
                binId: "01940000-0000-7000-8000-000000000102",
                batchId: null,
                reason: "location_frozen",
              },
            ],
          }}
        />
      </NextIntlClientProvider>,
    );

    expect(successHtml).toContain("FEFO / FIFO Allocation Preview");
    expect(successHtml).toContain("STOR-01-01-1-A");
    expect(successHtml).toContain("LOT-001");
    expect(successHtml).toContain("2026-12-20");
    expect(successHtml).toContain("Good");
    expect(successHtml).toContain("Quantity must be a positive integer.");
    expect(successHtml).toContain("Soft Freeze");
    expect(successHtml).not.toContain("location_frozen");
    expect(successHtml).not.toContain("Release Allocation");

    const emptyHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <FefoPreviewDrawer
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="01940000-0000-7000-8000-000000000001"
          skus={sampleSkus}
          initialOutcome={{
            slices: [],
            allocatedQuantity: 0,
            shortfall: 5,
            excludedReasons: [],
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(emptyHtml).toContain("No eligible stock available");

    const previewErrorHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <FefoPreviewDrawer
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="01940000-0000-7000-8000-000000000001"
          skus={sampleSkus}
          batches={[
            {
              id: "01940000-0000-7000-8000-000000000301",
              label: "LOT-001",
              expiryDate: "2026-12-20",
            },
          ]}
          binLabels={{
            "01940000-0000-7000-8000-000000000102": "STOR-01-01-1-B",
          }}
          initialError="Insufficient eligible stock for all-or-nothing allocation."
          initialExcludedReasons={[
            {
              binId: "01940000-0000-7000-8000-000000000102",
              batchId: "01940000-0000-7000-8000-000000000301",
              reason: "expired",
            },
          ]}
        />
      </NextIntlClientProvider>,
    );
    expect(previewErrorHtml).toContain('role="alert"');
    expect(previewErrorHtml).toContain(
      "Insufficient eligible stock for all-or-nothing allocation.",
    );
    expect(previewErrorHtml).toContain("STOR-01-01-1-B");
    expect(previewErrorHtml).toContain("LOT-001");
    expect(previewErrorHtml).toContain("Expired");

    const drawerSource = readFileSync(
      path.join(import.meta.dirname, "fefo-preview-drawer.tsx"),
      "utf8",
    );
    expect(drawerSource).toContain('loadingLabel={t("common.loading")}');
  });
});
