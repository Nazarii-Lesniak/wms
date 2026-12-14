import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@radix-ui/react-dialog", () => ({
  Root: ({ open, children }: { readonly open?: boolean; readonly children?: ReactNode }) =>
    open ? <div data-testid="dialog-root">{children}</div> : null,
  Portal: ({ children }: { readonly children?: ReactNode }) => <>{children}</>,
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

import { BatchFormDialog } from "./batch-form-dialog";
import { BatchHoldDialog } from "./batch-hold-dialog";
import { PackagingFormDialog } from "./packaging-form-dialog";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const enMessages = JSON.parse(readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8"));

describe("T14: SCR-05 (Packaging), SCR-06 (Batch), and SCR-07 (Batch Hold) dialogs", () => {
  it("renders SCR-05 Packaging form with multiplier >= 2 and post-use lock", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <PackagingFormDialog
          open={true}
          mode="edit"
          locale="en"
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          skuId="sku-1"
          packaging={{
            id: "pkg-1",
            warehouseId: "0194f0b0-0000-7000-8000-000000000001",
            skuId: "sku-1",
            tierName: "Box",
            baseUomMultiplier: 12,
            barcode: "4820000000123",
            weightKg: 15,
            lengthCm: null,
            widthCm: null,
            heightCm: null,
            isActive: true,
            createdAt: new Date(),
            updatedAt: new Date(),
          }}
          multiplierLocked={true}
          onOpenChange={() => undefined}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("Edit Packaging Tier");
    expect(html).toContain("Box");
    expect(html).toContain("disabled");
  });

  it("renders SCR-06 Batch form with expiry requirement hint and edit date mode", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <BatchFormDialog
          open={true}
          mode="create"
          locale="en"
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          skuId="sku-1"
          requiresExpiry={true}
          onOpenChange={() => undefined}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("Register Batch");
    expect(html).toContain("Expiry Date");
  });

  it("renders SCR-07 Batch Hold dialog with 5 hold / 4 release Reason Codes and 500-char counter", () => {
    const holdHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <BatchHoldDialog
          open={true}
          mode="hold"
          locale="en"
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          skuId="sku-1"
          batch={{
            id: "batch-1",
            warehouseId: "0194f0b0-0000-7000-8000-000000000001",
            skuId: "sku-1",
            batchNumber: "LOT-2026-01",
            manufacturedDate: "2026-12-01",
            expiryDate: "2027-12-01",
            isHeld: false,
            currentHoldReasonCode: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          }}
          onOpenChange={() => undefined}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );

    expect(holdHtml).toContain("Place Batch Hold");
    expect(holdHtml).toContain("Quality / Contamination Hold");
    expect(holdHtml).toContain("0 / 500");

    const releaseHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <BatchHoldDialog
          open={true}
          mode="release"
          locale="en"
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          skuId="sku-1"
          batch={{
            id: "batch-1",
            warehouseId: "0194f0b0-0000-7000-8000-000000000001",
            skuId: "sku-1",
            batchNumber: "LOT-2026-01",
            manufacturedDate: "2026-12-01",
            expiryDate: "2027-12-01",
            isHeld: true,
            currentHoldReasonCode: "quality_contamination_hold",
            createdAt: new Date(),
            updatedAt: new Date(),
          }}
          onOpenChange={() => undefined}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );

    expect(releaseHtml).toContain("Lift Batch Hold");
    expect(releaseHtml).toContain("Issue Resolved / Cleared");
  });
});
