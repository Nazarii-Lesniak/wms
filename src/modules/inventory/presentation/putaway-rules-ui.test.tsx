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

import { PutawayRuleFormDialog } from "./putaway-rule-form-dialog";
import { PutawayRuleLifecycleDialog } from "./putaway-rule-lifecycle-dialog";
import { PutawayRulesClient } from "./putaway-rules-client";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const enMessages = JSON.parse(readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8"));

const sampleRule = {
  id: "01940000-0000-7000-8000-000000000901",
  warehouseId: "01940000-0000-7000-8000-000000000001",
  ruleKind: "static_bin" as const,
  staticBinId: "01940000-0000-7000-8000-000000000101",
  skuId: "01940000-0000-7000-8000-000000000201",
  skuCategoryId: null,
  targetZoneId: null,
  minTierLevel: null,
  maxTierLevel: null,
  allowMixedSku: false,
  allowMixedBatch: true,
  priorityRank: 1,
  isActive: true,
  createdAt: new Date("2026-12-14T10:00:00Z"),
  updatedAt: new Date("2026-12-14T10:00:00Z"),
  staticBinCanonicalAddress: "STOR-01-01-1-A",
  skuCode: "SKU-001",
  skuName: "Bolt",
  skuCategoryName: null,
  targetZoneCode: null,
  targetZoneName: null,
};

describe("T14: SCR-05, SCR-06, SCR-07 putaway rules directory and dialogs", () => {
  it("renders SCR-05 directory with System Administrator actions and hides mutations for non-admin roles", () => {
    const adminHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <PutawayRulesClient
          locale="en"
          warehouseId="01940000-0000-7000-8000-000000000001"
          rules={[sampleRule]}
          canManageRules={true}
          staticBins={[{ id: "01940000-0000-7000-8000-000000000101", label: "STOR-01-01-1-A" }]}
          skus={[{ id: "01940000-0000-7000-8000-000000000201", label: "SKU-001 — Bolt" }]}
          categories={[]}
          storageZones={[]}
          activeFilters={{}}
          hasNext={true}
          nextCursor="next-r"
          hasPrev={true}
          prevCursor="prev-r"
        />
      </NextIntlClientProvider>,
    );
    expect(adminHtml).toContain("Putaway Rules");
    expect(adminHtml).toContain("New Putaway Rule");
    expect(adminHtml).toContain("STOR-01-01-1-A");
    expect(adminHtml).toContain("Mixing (SKU / Batch)");
    expect(adminHtml).toContain("Previous");
    expect(adminHtml).toContain("Next");
    // Both desktop table and mobile stacked card expose Deactivate action.
    expect(adminHtml.match(/>Deactivate</g)?.length ?? 0).toBeGreaterThanOrEqual(2);

    const emptyAdminHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <PutawayRulesClient
          locale="en"
          warehouseId="01940000-0000-7000-8000-000000000001"
          rules={[]}
          canManageRules={true}
          staticBins={[]}
          skus={[]}
          categories={[]}
          storageZones={[]}
          activeFilters={{}}
          hasNext={false}
          nextCursor={null}
          hasPrev={false}
          prevCursor={null}
        />
      </NextIntlClientProvider>,
    );
    expect(emptyAdminHtml).toContain("No putaway rules configured");
    expect(emptyAdminHtml).toContain("New Putaway Rule");

    const pickerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <PutawayRulesClient
          locale="en"
          warehouseId="01940000-0000-7000-8000-000000000001"
          rules={[sampleRule]}
          canManageRules={false}
          staticBins={[]}
          skus={[]}
          categories={[]}
          storageZones={[]}
          activeFilters={{}}
          hasNext={false}
          nextCursor={null}
          hasPrev={false}
          prevCursor={null}
        />
      </NextIntlClientProvider>,
    );
    expect(pickerHtml).not.toContain("New Putaway Rule");
  });

  it("renders SCR-06 form dialog and SCR-07 409 CONFLICT soft-deactivate fallback", () => {
    const formHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <PutawayRuleFormDialog
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="01940000-0000-7000-8000-000000000001"
          staticBins={[{ id: "01940000-0000-7000-8000-000000000101", label: "STOR-01-01-1-A" }]}
          skus={[{ id: "01940000-0000-7000-8000-000000000201", label: "SKU-001 — Bolt" }]}
          categories={[]}
          storageZones={[]}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(formHtml).toContain("Create Putaway Rule");
    expect(formHtml).toContain("Priority Rank");

    const lifecycleFallbackHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <PutawayRuleLifecycleDialog
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="01940000-0000-7000-8000-000000000001"
          rule={sampleRule}
          mode="delete"
          initialConflictFallback={true}
          onSwitchToDeactivate={() => undefined}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(lifecycleFallbackHtml).toContain("Delete Putaway Rule");
    expect(lifecycleFallbackHtml).toContain("softly deactivate");
    expect(lifecycleFallbackHtml).toContain("Deactivate");

    // SCR-05 Toast success + SCR-06 dynamic/edit/error/validation states + Number() parsing check
    const toastSuccessHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <PutawayRulesClient
          locale="en"
          warehouseId="01940000-0000-7000-8000-000000000001"
          rules={[sampleRule]}
          canManageRules={true}
          staticBins={[]}
          skus={[]}
          categories={[]}
          storageZones={[]}
          activeFilters={{}}
          initialToastMessage="Putaway rule created."
          hasNext={false}
          nextCursor={null}
          hasPrev={false}
          prevCursor={null}
        />
      </NextIntlClientProvider>,
    );
    expect(toastSuccessHtml).toContain("Putaway rule created.");

    const editDynamicHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <PutawayRuleFormDialog
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="01940000-0000-7000-8000-000000000001"
          rule={{
            ...sampleRule,
            ruleKind: "dynamic",
            staticBinId: null,
            skuId: null,
            skuCategoryId: "01940000-0000-7000-8000-000000000401",
            targetZoneId: "01940000-0000-7000-8000-000000000501",
            minTierLevel: 1,
            maxTierLevel: 3,
          }}
          staticBins={[]}
          skus={[{ id: "01940000-0000-7000-8000-000000000201", label: "SKU-001" }]}
          categories={[{ id: "01940000-0000-7000-8000-000000000401", label: "General" }]}
          storageZones={[{ id: "01940000-0000-7000-8000-000000000501", label: "STG" }]}
          initialError="This rule failed validation."
          initialFieldErrors={{
            priorityRank: ["Priority rank must be a positive integer."],
            targetZoneId: ["Dynamic rules require at least one placement criterion."],
          }}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(editDynamicHtml).toContain("Edit Putaway Rule");
    expect(editDynamicHtml).toContain("Target Storage Zone");
    expect(editDynamicHtml).toContain("This rule failed validation.");
    expect(editDynamicHtml).toContain("Priority rank must be a positive integer.");
    expect(editDynamicHtml).toContain("Dynamic rules require at least one placement criterion.");
    expect(editDynamicHtml).not.toContain('value="01940000-0000-7000-8000-000000000201" selected');

    const switchedDeactivateHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" timeZone="Europe/Kyiv" messages={enMessages}>
        <PutawayRuleLifecycleDialog
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="01940000-0000-7000-8000-000000000001"
          rule={sampleRule}
          mode="deactivate"
          initialConflictFallback={true}
          onSwitchToDeactivate={() => undefined}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(switchedDeactivateHtml).not.toContain(
      "This rule is referenced by ledger entries or expected commitments",
    );

    const formDialogSource = readFileSync(
      path.join(import.meta.dirname, "putaway-rule-form-dialog.tsx"),
      "utf8",
    );
    expect(formDialogSource).not.toContain("Number.parseInt");
  });
});
