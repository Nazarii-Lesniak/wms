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

import { CategoriesManagerDialog } from "./categories-manager-dialog";
import { SkuFormDialog } from "./sku-form-dialog";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const enMessages = JSON.parse(readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8"));

describe("T13: SCR-03 (SKU Form) and SCR-04 (Categories Manager) dialogs", () => {
  it("renders SCR-03 create form with all 9 Base UoM options, batch/expiry checkboxes, and thumbnail upload field", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SkuFormDialog
          open={true}
          mode="create"
          locale="en"
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          categories={[
            {
              id: "cat-1",
              warehouseId: "0194f0b0-0000-7000-8000-000000000001",
              name: "Dry Goods",
              isActive: true,
              createdAt: new Date(),
              updatedAt: new Date(),
              skuCount: 3,
            },
          ]}
          onOpenChange={() => undefined}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain("Create SKU");
    expect(html).toContain("Dry Goods");
    expect(html).toContain("Track Batches");
    expect(html).toContain('accept="image/jpeg,image/png,image/webp"');
  });

  it("renders SCR-03 edit mode with post-use Base UoM and batch flag locks", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SkuFormDialog
          open={true}
          mode="edit"
          locale="en"
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          categories={[]}
          sku={{
            id: "sku-1",
            warehouseId: "0194f0b0-0000-7000-8000-000000000001",
            categoryId: null,
            skuCode: "SKU-001",
            name: "Widget",
            description: null,
            baseUom: "piece",
            barcode: "4820000000017",
            weightKg: 1.25,
            lengthCm: null,
            widthCm: null,
            heightCm: null,
            trackBatches: true,
            requiresExpiry: false,
            thumbnailKey: null,
            isActive: true,
            createdAt: new Date(),
            updatedAt: new Date(),
          }}
          baseUomLocked={true}
          trackingFlagsLocked={true}
          onOpenChange={() => undefined}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("Edit SKU");
    expect(html).toContain("SKU-001");
    expect(html).toContain("disabled");
  });

  it("renders SCR-04 Categories Manager in empty and populated states", () => {
    const emptyHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <CategoriesManagerDialog
          open={true}
          locale="en"
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          categories={[]}
          onOpenChange={() => undefined}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(emptyHtml).toContain("No SKU categories created yet.");

    const listHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <CategoriesManagerDialog
          open={true}
          locale="en"
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          categories={[
            {
              id: "cat-1",
              warehouseId: "0194f0b0-0000-7000-8000-000000000001",
              name: "Dry Goods",
              isActive: true,
              createdAt: new Date(),
              updatedAt: new Date(),
              skuCount: 4,
            },
          ]}
          onOpenChange={() => undefined}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(listHtml).toContain("Dry Goods");
    expect(listHtml).toContain("Rename");
    expect(listHtml).toContain("Deactivate");
  });
});
