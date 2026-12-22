import { readFileSync } from "node:fs";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { OutboundOrderDirectoryItem } from "../application/types";
import { OutboundOrderFormDialog } from "./outbound-order-form-dialog";
import { OutboundOrdersDirectory } from "./outbound-orders-directory";
import { SupervisorExceptionDialog } from "./supervisor-exception-dialog";

const ukMessages = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../../../../messages/uk.json"), "utf8"),
) as Record<string, unknown>;

const enMessages = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../../../../messages/en.json"), "utf8"),
) as Record<string, unknown>;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/uk/w/0194f0b0-0000-7000-8000-000000000001/outbound",
}));

vi.mock("@radix-ui/react-dialog", () => ({
  Root: ({ open, children }: { readonly open?: boolean; readonly children?: React.ReactNode }) =>
    open ? <div data-testid="dialog-root">{children}</div> : null,
  Portal: ({ children }: { readonly children?: React.ReactNode }) => <>{children}</>,
  Overlay: ({ className }: { readonly className?: string }) => <div className={className} />,
  Content: ({
    children,
    className,
  }: {
    readonly children?: React.ReactNode;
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
    readonly children?: React.ReactNode;
    readonly className?: string;
  }) => <h2 className={className}>{children}</h2>,
  Description: ({
    children,
    className,
  }: {
    readonly children?: React.ReactNode;
    readonly className?: string;
  }) => <p className={className}>{children}</p>,
  Close: ({ children }: { readonly children?: React.ReactNode }) => <>{children}</>,
  Trigger: ({ children }: { readonly children?: React.ReactNode }) => <>{children}</>,
}));

const sampleOrders: readonly OutboundOrderDirectoryItem[] = [
  {
    id: "0194f0b0-0000-7000-8000-000000000101",
    warehouseId: "0194f0b0-0000-7000-8000-000000000001",
    orderNumber: "ORD-2026-0001",
    partnerId: "0194f0b0-0000-7000-8000-000000000201",
    partnerName: "ТОВ Нова Логістика",
    status: "new",
    isVip: true,
    isShortShipped: false,
    holdKind: null,
    lineCount: 2,
    parcelCount: 0,
    totalRequestedQuantity: 24,
    createdAt: new Date("2026-12-21T09:00:00Z"),
    updatedAt: new Date("2026-12-21T09:30:00Z"),
  },
  {
    id: "0194f0b0-0000-7000-8000-000000000102",
    warehouseId: "0194f0b0-0000-7000-8000-000000000001",
    orderNumber: "ORD-2026-0002",
    partnerId: "0194f0b0-0000-7000-8000-000000000201",
    partnerName: "ТОВ Нова Логістика",
    status: "in_picking",
    isVip: false,
    isShortShipped: false,
    holdKind: "soft_freeze",
    lineCount: 1,
    parcelCount: 0,
    totalRequestedQuantity: 5,
    createdAt: new Date("2026-12-21T07:00:00Z"),
    updatedAt: new Date("2026-12-21T08:30:00Z"),
  },
];

function renderWithIntl(locale: "uk" | "en", node: React.ReactNode): string {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <NextIntlClientProvider
        locale={locale}
        timeZone="Europe/Kyiv"
        messages={locale === "uk" ? ukMessages : enMessages}
      >
        {node}
      </NextIntlClientProvider>
    </QueryClientProvider>,
  );
}

describe("SCR-01 OutboundOrdersDirectory, SCR-02 OutboundOrderFormDialog, SCR-09 SupervisorExceptionDialog", () => {
  it("renders SCR-01 directory with VIP badge, status badges, and role-gated write/supervisor actions", () => {
    const html = renderWithIntl(
      "uk",
      <OutboundOrdersDirectory
        warehouseId="0194f0b0-0000-7000-8000-000000000001"
        locale="uk"
        initialOrders={sampleOrders}
        partners={[
          {
            id: "0194f0b0-0000-7000-8000-000000000201",
            name: "ТОВ Нова Логістика",
            roleType: "customer",
          },
        ]}
        skus={[
          {
            id: "0194f0b0-0000-7000-8000-000000000301",
            code: "SKU-001",
            name: "Кава зернова",
            baseUom: "pcs",
          },
        ]}
        canWrite={true}
        canSupervisor={true}
      />,
    );

    expect(html).toContain("ORD-2026-0001");
    expect(html).toContain("ORD-2026-0002");
    expect(html).toContain("VIP");
    expect(html).toContain("min-h-11");
    expect(html).toContain("soft_freeze");
  });

  it("hides write and supervisor controls when viewer lacks permissions", () => {
    const html = renderWithIntl(
      "en",
      <OutboundOrdersDirectory
        warehouseId="0194f0b0-0000-7000-8000-000000000001"
        locale="en"
        initialOrders={sampleOrders}
        partners={[]}
        skus={[]}
        canWrite={false}
        canSupervisor={false}
      />,
    );

    expect(html).toContain("ORD-2026-0001");
    expect(html).not.toContain('data-testid="create-outbound-order-button"');
    expect(html).not.toContain('data-testid="supervisor-resolve-hold-button"');
  });

  it("renders SCR-02 OutboundOrderFormDialog in create mode with uk copy", () => {
    const htmlUk = renderWithIntl(
      "uk",
      <OutboundOrderFormDialog
        open={true}
        onOpenChange={vi.fn()}
        warehouseId="0194f0b0-0000-7000-8000-000000000001"
        partners={[
          {
            id: "0194f0b0-0000-7000-8000-000000000201",
            name: "ТОВ Нова Логістика",
            roleType: "customer",
          },
        ]}
        skus={[
          {
            id: "0194f0b0-0000-7000-8000-000000000301",
            code: "SKU-001",
            name: "Кава зернова",
            baseUom: "pcs",
          },
        ]}
        onSaved={vi.fn()}
      />,
    );

    expect(htmlUk).toContain('data-testid="outbound-order-form"');
    expect(htmlUk).toContain("SKU-001");
    expect(htmlUk).toContain("min-h-11");
  });

  it("renders SCR-09 SupervisorExceptionDialog with 5 modes and mandatory checkbox guard on reassign_cart_putback", () => {
    const html = renderWithIntl(
      "en",
      <SupervisorExceptionDialog
        open={true}
        onOpenChange={vi.fn()}
        warehouseId="0194f0b0-0000-7000-8000-000000000001"
        order={sampleOrders[1] ?? null}
        initialMode="reassign_cart_putback"
        onResolved={vi.fn()}
      />,
    );

    expect(html).toContain("reallocated_resumed");
    expect(html).toContain("approved_short_ship");
    expect(html).toContain("cancelled");
    expect(html).toContain("reclaim_pick_task");
    expect(html).toContain("reassign_cart_putback");
    expect(html).toContain("I confirm physical cart handoff");
    expect(html).toContain('role="checkbox"');
    expect(html).toContain('disabled=""');
  });
});
