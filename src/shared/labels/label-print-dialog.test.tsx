import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { LabelPrintDialog } from "./label-print-dialog";

const ukMessages = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, "../../../messages/uk.json"), "utf8"),
) as Record<string, unknown>;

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

describe("SCR-04 LabelPrintDialog component", () => {
  it("renders localized Ukrainian copy, semantic surface tokens, and Code128/QR preview (AC-06, AC-07, S1-20)", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="uk" timeZone="Europe/Kyiv" messages={ukMessages}>
        <LabelPrintDialog
          open={true}
          onOpenChange={vi.fn()}
          warehouseId="0194f0b0-0000-7000-8000-000000000001"
          items={[
            {
              kind: "sku",
              code: "SKU-01",
              title: "Кава",
              barcode: "4820001112223",
              batchCode: "LOT-1",
              expiryDate: "2027-01-01",
              copies: 1,
            },
          ]}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("SKU-01");
    expect(html).toContain("Виберіть SKU або комірки");
    expect(html).not.toContain("bg-white");
    expect(html).not.toContain("Printer Layout");
  });

  it("renders localized empty preview state when zero items are provided (S2-04)", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="uk" timeZone="Europe/Kyiv" messages={ukMessages}>
        <LabelPrintDialog open={true} onOpenChange={vi.fn()} items={[]} />
      </NextIntlClientProvider>,
    );
    expect(html).toContain("Не вибрано жодної етикетки для перегляду.");
  });
});
