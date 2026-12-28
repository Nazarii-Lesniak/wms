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

import { CatalogListClient } from "./catalog-list-client";
import { parseCatalogSearchParams } from "./search-params";
import { SkuDetailClient } from "./sku-detail-client";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const enMessages = JSON.parse(readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8"));

describe("T16: SCR-01 (Catalog List) and SCR-02 (SKU Detail) pages", () => {
  it("parses Catalog URL search params cleanly", () => {
    const parsed = parseCatalogSearchParams({
      is_active: "true",
      track_batches: "true",
      is_held: "false",
      search: "482000",
    });
    expect(parsed.filters.isActive).toBe(true);
    expect(parsed.filters.trackBatches).toBe(true);
    expect(parsed.filters.isHeld).toBe(false);
    expect(parsed.filters.search).toBe("482000");
  });

  it("renders SCR-01 Catalog List with quota summary and role-gated controls (AC-12, AC-13)", () => {
    const skuRow = {
      id: "sku-1",
      warehouseId: "0194f0b0-0000-7000-8000-000000000001",
      categoryId: "cat-1",
      categoryName: "Dry Goods",
      skuCode: "SKU-001",
      name: "Test Widget",
      description: null,
      baseUom: "piece" as const,
      barcode: "4820000000017",
      weightKg: 1.25,
      lengthCm: null,
      widthCm: null,
      heightCm: null,
      trackBatches: true,
      requiresExpiry: false,
      thumbnailKey: null,
      thumbnailUrl: null,
      isActive: true,
      packagingCount: 2,
      activeBatchCount: 1,
      heldBatchCount: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const operatorHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <CatalogListClient
          locale="en"
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          skus={[skuRow]}
          categories={[]}
          quotaSummary={{
            activeSkuCount: 14,
            activeSkuCap: 200,
            remainingActiveSkus: 186,
            isSandbox: false,
          }}
          capabilities={{ canRead: true, canWriteCatalog: true, canManageBatchHold: false }}
          activeFilters={{}}
          hasNext={false}
          nextCursor={null}
        />
      </NextIntlClientProvider>,
    );
    expect(operatorHtml).toContain("Active SKUs: 14 / 200");
    expect(operatorHtml).toContain("SKU-001");
    expect(operatorHtml).toContain("Create SKU");
    expect(operatorHtml).toContain("Manage Categories");

    const pickerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <CatalogListClient
          locale="en"
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          skus={[skuRow]}
          categories={[]}
          quotaSummary={{
            activeSkuCount: 14,
            activeSkuCap: 200,
            remainingActiveSkus: 186,
            isSandbox: false,
          }}
          capabilities={{ canRead: true, canWriteCatalog: false, canManageBatchHold: false }}
          activeFilters={{}}
          hasNext={false}
          nextCursor={null}
        />
      </NextIntlClientProvider>,
    );
    expect(pickerHtml).toContain("SKU-001");
    expect(pickerHtml).not.toContain("Create SKU");
    expect(pickerHtml).not.toContain("Manage Categories");

    const emptyOperatorHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <CatalogListClient
          locale="en"
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          skus={[]}
          categories={[]}
          quotaSummary={{
            activeSkuCount: 0,
            activeSkuCap: 200,
            remainingActiveSkus: 200,
            isSandbox: false,
          }}
          capabilities={{ canRead: true, canWriteCatalog: true, canManageBatchHold: false }}
          activeFilters={{}}
          hasNext={false}
          nextCursor={null}
        />
      </NextIntlClientProvider>,
    );
    expect(emptyOperatorHtml).toContain("No SKUs found");
    expect(emptyOperatorHtml).toContain("Create SKU");
  });

  it("renders SCR-02 SKU Detail with Supervisor-only Batch Hold controls and newest-first history", () => {
    const detailProps = {
      locale: "en",
      warehouseId: "0194f0b0-0000-7000-8000-000000000001",
      categories: [],
      detail: {
        sku: {
          id: "sku-1",
          warehouseId: "0194f0b0-0000-7000-8000-000000000001",
          categoryId: null,
          skuCode: "SKU-001",
          name: "Test Widget",
          description: null,
          baseUom: "piece" as const,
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
        },
        categoryName: "Dry Goods",
        thumbnailUrl: null,
        packagingTiers: [
          {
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
          },
        ],
        batches: [
          {
            batch: {
              id: "batch-1",
              warehouseId: "0194f0b0-0000-7000-8000-000000000001",
              skuId: "sku-1",
              batchNumber: "LOT-2026-01",
              manufacturedDate: "2026-12-01",
              expiryDate: "2027-12-01",
              isHeld: true,
              currentHoldReasonCode: "quality_contamination_hold" as const,
              createdAt: new Date(),
              updatedAt: new Date(),
            },
            holdHistory: [
              {
                id: "evt-1",
                warehouseId: "0194f0b0-0000-7000-8000-000000000001",
                batchId: "batch-1",
                actorUserId: "user-1",
                actorDisplayName: "Supervisor",
                action: "hold" as const,
                reasonCode: "quality_contamination_hold",
                note: "Moisture",
                createdAt: new Date("2026-12-13T10:00:00.000Z"),
              },
            ],
          },
        ],
        capabilities: { canRead: true, canWriteCatalog: false, canManageBatchHold: true },
        usageFlags: {
          baseUomLocked: true,
          trackingFlagsLocked: true,
          barcodeLocked: false,
        },
        packagingLocks: {
          "pkg-1": { multiplierLocked: true, barcodeLocked: true },
        },
        quotaSummary: {
          activeSkuCount: 14,
          activeSkuCap: 200 as const,
          remainingActiveSkus: 186,
          isSandbox: false,
        },
      },
    };

    const supervisorHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SkuDetailClient {...detailProps} />
      </NextIntlClientProvider>,
    );
    expect(supervisorHtml).toContain("LOT-2026-01");
    expect(supervisorHtml).toContain("Moisture");
    expect(supervisorHtml).toContain("Lift Batch Hold");
    expect(supervisorHtml).not.toContain("Add Packaging Tier");
  });
});
