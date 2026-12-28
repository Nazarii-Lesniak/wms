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

import { PartnerFormDialog } from "./partner-form-dialog";
import { PartnersClient } from "./partners-client";
import { parsePartnersSearchParams } from "./search-params";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const enMessages = JSON.parse(readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8"));

describe("T15: SCR-08 (Partners Directory) and SCR-09 (Partner Form)", () => {
  it("parses Partners URL search params cleanly", () => {
    const parsed = parsePartnersSearchParams({
      role_type: "supplier",
      is_active: "true",
      search: "SUP-01",
    });
    expect(parsed.filters.roleType).toBe("supplier");
    expect(parsed.filters.isActive).toBe(true);
    expect(parsed.filters.search).toBe("SUP-01");
  });

  it("renders SCR-08 Partners Directory hiding write controls for read-only roles (AC-12, AC-13)", () => {
    const partnerRow = {
      id: "partner-1",
      warehouseId: "0194f0b0-0000-7000-8000-000000000001",
      partnerCode: "SUP-01",
      name: "Acme Logistics",
      roleType: "supplier" as const,
      contactName: "Jane Doe",
      workEmail: "jane@example.test",
      businessPhone: "+380501234567",
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const operatorHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <PartnersClient
          locale="en"
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          partners={[partnerRow]}
          capabilities={{ canRead: true, canWriteCatalog: true, canManageBatchHold: false }}
          activeFilters={{}}
          hasNext={false}
          nextCursor={null}
        />
      </NextIntlClientProvider>,
    );
    expect(operatorHtml).toContain("Acme Logistics");
    expect(operatorHtml).toContain("Create Partner");

    const pickerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <PartnersClient
          locale="en"
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          partners={[partnerRow]}
          capabilities={{ canRead: true, canWriteCatalog: false, canManageBatchHold: false }}
          activeFilters={{}}
          hasNext={false}
          nextCursor={null}
        />
      </NextIntlClientProvider>,
    );
    expect(pickerHtml).toContain("Acme Logistics");
    expect(pickerHtml).not.toContain("Create Partner");

    const emptyOperatorHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <PartnersClient
          locale="en"
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          partners={[]}
          capabilities={{ canRead: true, canWriteCatalog: true, canManageBatchHold: false }}
          activeFilters={{}}
          hasNext={false}
          nextCursor={null}
        />
      </NextIntlClientProvider>,
    );
    expect(emptyOperatorHtml).toContain("No partners found");
    expect(emptyOperatorHtml).toContain("Create Partner");
  });

  it("renders SCR-09 Partner Form dialog in create mode", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <PartnerFormDialog
          open={true}
          mode="create"
          locale="en"
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          onOpenChange={() => undefined}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(html).toContain("Create Partner");
    expect(html).toContain("Partner Code");
    expect(html).toContain("Supplier &amp; Customer");
  });
});
