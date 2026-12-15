import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AsnDirectoryClient } from "./asn-directory-client";
import { AsnFormDialog } from "./asn-form-dialog";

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

describe("T10: SCR-01 ASN Directory and SCR-02 ASN Form", () => {
  it("renders SCR-01 default and empty states with role-gated actions", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <AsnDirectoryClient
          warehouseId="wh-1"
          locale="en"
          activeRole="wms_operator"
          initialItems={[]}
          initialNextCursor={null}
          partners={[{ id: "p-1", label: "Supplier A" }]}
          skus={[{ id: "s-1", label: "SKU-001 — Milk", code: "SKU-001", barcode: null }]}
        />
      </NextIntlClientProvider>,
    );
    expect(html).toContain("Inbound ASNs");
    expect(html).toContain("Create ASN");
  });

  it("renders SCR-02 ASN Form dialog", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <AsnFormDialog
          open={true}
          onOpenChange={() => {}}
          warehouseId="wh-1"
          partners={[{ id: "p-1", label: "Supplier A" }]}
          skus={[{ id: "s-1", label: "SKU-001 — Milk" }]}
          onSuccess={() => {}}
        />
      </NextIntlClientProvider>,
    );
    expect(html).toContain("ASN");
  });
});
