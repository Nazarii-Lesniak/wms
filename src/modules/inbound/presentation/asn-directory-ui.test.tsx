import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PollingQueryProvider } from "@/shared/polling";
import { AsnDirectoryClient, parseAsnDetailToEditingData } from "./asn-directory-client";
import { AsnFormDialog } from "./asn-form-dialog";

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
  Trigger: ({ children }: { readonly children?: ReactNode }) => <>{children}</>,
}));

describe("T10 & RF5: SCR-01 ASN Directory and SCR-02 ASN Form", () => {
  it("renders populated SCR-01 rows, Edit Draft ASN, Partner/SKU filters, pagination, and hides operator actions from receiver", () => {
    const draftRow = {
      id: "asn-1",
      warehouseId: "wh-1",
      asnNumber: "ASN-2026-01",
      partnerId: "p-1",
      partnerName: "Acme Supply",
      status: "draft" as const,
      expectedArrivalDate: "2026-12-20",
      createdAt: new Date("2026-12-15T10:00:00Z"),
      lineCount: 2,
      totalExpectedQuantity: 50,
    };

    const operatorHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <PollingQueryProvider>
          <AsnDirectoryClient
            warehouseId="wh-1"
            locale="en"
            activeRole="wms_operator"
            initialItems={[draftRow]}
            initialNextCursor="2026-12-15T10:00:00.000Z|asn-1"
            partners={[{ id: "p-1", label: "Acme Supply" }]}
            skus={[{ id: "sku-1", label: "SKU-1", code: "SKU-1", barcode: null }]}
          />
        </PollingQueryProvider>
      </NextIntlClientProvider>,
    );

    expect(operatorHtml).toContain("Inbound ASNs");
    expect(operatorHtml).toContain("ASN-2026-01");
    expect(operatorHtml).toContain("Edit ASN");
    expect(operatorHtml).toContain("Release");
    expect(operatorHtml).toContain("Delete");
    expect(operatorHtml).toContain("Load more");

    const receiverHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="uk" messages={ukMessages}>
        <PollingQueryProvider>
          <AsnDirectoryClient
            warehouseId="wh-1"
            locale="uk"
            activeRole="receiver"
            initialItems={[draftRow]}
            initialNextCursor={null}
            partners={[]}
            skus={[]}
          />
        </PollingQueryProvider>
      </NextIntlClientProvider>,
    );

    expect(receiverHtml).toContain("Вхідні ASN");
    expect(receiverHtml).toContain("Друк етикеток");
    expect(receiverHtml).not.toContain("Створити ASN");
    expect(receiverHtml).not.toContain("Редагувати ASN");

    // Unauthorized role (checker) does not see Print Labels button (AC-13, S1-09)
    const checkerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <PollingQueryProvider>
          <AsnDirectoryClient
            warehouseId="wh-1"
            locale="en"
            activeRole="checker"
            initialItems={[draftRow]}
            initialNextCursor={null}
            partners={[]}
            skus={[]}
          />
        </PollingQueryProvider>
      </NextIntlClientProvider>,
    );
    expect(checkerHtml).not.toContain("Print Labels");
  });

  it("renders SCR-02 create/edit ASN form dialog with packaging selector, line remove, and maxLength=1000", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <AsnFormDialog
          open={true}
          onOpenChange={vi.fn()}
          warehouseId="wh-1"
          partners={[{ id: "p-1", label: "Acme Supply" }]}
          skus={[{ id: "sku-1", label: "SKU-1 — Coffee" }]}
          packagingOptions={[
            {
              id: "pkg-1",
              skuId: "sku-1",
              label: "Box 12",
              barcode: "482000",
              baseUomMultiplier: 12,
            },
          ]}
          editingAsn={{
            id: "asn-1",
            asnNumber: "ASN-2026-01",
            partnerId: "p-1",
            expectedArrivalDate: "2026-12-20",
            notes: "Note",
            lines: [{ skuId: "sku-1", skuPackagingId: "pkg-1", expectedQuantity: 24 }],
          }}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("Edit ASN");
    expect(html).toContain("Box 12 (x12)");
    expect(html).toContain('maxLength="1000"');
    expect(html).toContain("Expected Quantity (Base UoM)");
  });

  it("unwraps OpenAPI AsnDetail { asn, lines, receiptBatches } envelope into EditingAsnData (AC-01, S1-02)", () => {
    const parsed = parseAsnDetailToEditingData({
      asn: {
        id: "asn-99",
        asnNumber: "ASN-2026-99",
        partnerId: "partner-99",
        expectedArrivalDate: "2026-12-30",
        notes: "Wrapped envelope",
      },
      lines: [{ skuId: "sku-99", skuPackagingId: null, expectedQuantity: 15 }],
      receiptBatches: [],
    });
    expect(parsed).toEqual({
      id: "asn-99",
      asnNumber: "ASN-2026-99",
      partnerId: "partner-99",
      expectedArrivalDate: "2026-12-30",
      notes: "Wrapped envelope",
      lines: [{ skuId: "sku-99", skuPackagingId: null, expectedQuantity: 15 }],
    });
  });
});
