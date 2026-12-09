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

import { BinFormDialog, computeBinAddressPreview } from "./bin-form-dialog";
import { BulkBinGeneratorDialog, computeBulkGeneratorPreview } from "./bulk-bin-generator-dialog";
import { bulkGenerateBinsSchema } from "./schemas";
import { isPopulatedZoneLocked, ZoneFormDialog } from "./zone-form-dialog";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const enMessages = JSON.parse(
  readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8"),
) as Record<string, unknown>;
const ukMessages = JSON.parse(
  readFileSync(path.join(REPO_ROOT, "messages/uk.json"), "utf8"),
) as Record<string, unknown>;

const sampleEmptyZone = {
  id: "0194f0b0-0000-7000-8000-000000000010",
  warehouseId: "wh-1",
  code: "STG",
  displayName: "Main Storage",
  zoneType: "storage" as const,
  totalBinCount: 0,
  activeBinCount: 0,
  createdAt: new Date("2026-12-09T10:00:00.000Z"),
  updatedAt: new Date("2026-12-09T10:00:00.000Z"),
};

const samplePopulatedZone = {
  ...sampleEmptyZone,
  totalBinCount: 2,
  activeBinCount: 2,
};

const sampleBin = {
  id: "0194f0b0-0000-7000-8000-000000000020",
  warehouseId: "wh-1",
  zoneId: sampleEmptyZone.id,
  zoneCode: "STG",
  zoneDisplayName: "Main Storage",
  zoneType: "storage" as const,
  aisle: "01",
  rack: "02",
  tier: 3,
  slot: "A",
  canonicalAddress: "STG-01-02-3-A",
  tierLevel: 3,
  storageMode: "dynamic" as const,
  pickSequence: 10,
  maxWeightKg: 500,
  maxLengthCm: 120,
  maxWidthCm: 80,
  maxHeightCm: 150,
  isActive: true,
  isFrozen: false,
  currentFreezeReasonCode: null,
  createdAt: new Date("2026-12-09T10:00:00.000Z"),
  updatedAt: new Date("2026-12-09T10:00:00.000Z"),
};

describe("T9: SCR-02 ZoneFormDialog, SCR-04 BinFormDialog, SCR-05 BulkBinGeneratorDialog", () => {
  it("detects populated Zone immutability and renders open SCR-02 create & populated-edit states", () => {
    expect(isPopulatedZoneLocked(sampleEmptyZone)).toBe(false);
    expect(isPopulatedZoneLocked(samplePopulatedZone)).toBe(true);

    const createHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <ZoneFormDialog
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="wh-1"
          zone={null}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(createHtml).toContain("Create Zone");
    expect(createHtml).toContain("Zone code (2–8 ASCII alphanumeric)");
    expect(createHtml).toContain('placeholder="Main Storage"');

    const ukCreateHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="uk" messages={ukMessages} timeZone="Europe/Kyiv">
        <ZoneFormDialog
          open={true}
          onOpenChange={() => undefined}
          locale="uk"
          warehouseId="wh-1"
          zone={null}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(ukCreateHtml).toContain('placeholder="Основне сховище"');

    const populatedEditHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <ZoneFormDialog
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="wh-1"
          zone={samplePopulatedZone}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(populatedEditHtml).toContain("Edit Zone");
    expect(populatedEditHtml).toContain(
      "Code and operational type are locked while this Zone contains Bins.",
    );
    expect(populatedEditHtml).toMatch(/disabled=""[^>]*value="STG"/);
    expect(populatedEditHtml).toMatch(/<select[^>]*disabled=""/);

    const errorParamHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <ZoneFormDialog
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="wh-1"
          zone={null}
          onSuccess={() => undefined}
          initialActionResult={{
            ok: false,
            errorKey: "errors.reasons.topology_custom_bin_quota_exceeded",
            errorParams: { remaining: 0 },
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(errorParamHtml).toContain("Remaining slots: 0.");
  });

  it("renders open SCR-04 BinFormDialog in create and edit modes with immutable address lock", () => {
    expect(
      computeBinAddressPreview({
        zoneCode: "STG",
        aisle: "1",
        rack: "2",
        tier: "3",
        slot: "a",
      }),
    ).toEqual({ canonicalAddress: "STG-01-02-3-A", tierLevel: 3 });

    const createHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <BinFormDialog
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="wh-1"
          zones={[sampleEmptyZone]}
          bin={null}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(createHtml).toContain("Create 5-level Bin");
    expect(createHtml).toContain("Target Zone");
    expect(createHtml).toContain("Aisle");
    expect(createHtml).toContain("Max Weight (kg)");

    const editHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <BinFormDialog
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="wh-1"
          zones={[sampleEmptyZone]}
          bin={sampleBin}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(editHtml).toContain("Edit Bin");
    expect(editHtml).toMatch(/disabled=""[^>]*value="STG-01-02-3-A"/);
    expect(editHtml).toMatch(/disabled=""[^>]*value="3"/);
  });

  it("renders open SCR-05 BulkBinGeneratorDialog with default 8-Bin preview and metric fields", () => {
    expect(
      computeBulkGeneratorPreview({
        aisleFrom: "1",
        aisleTo: "2",
        rackFrom: "1",
        rackTo: "3",
        tierFrom: "1",
        tierTo: "2",
        slotType: "alpha",
        slotFrom: "A",
        slotTo: "B",
        activeBinCount: 24,
        activeBinCap: 100,
      }),
    ).toEqual({
      valid: true,
      batchCount: 24,
      quotaAfter: 48,
      exceedsBatchCap: false,
      exceedsWarehouseQuota: false,
    });

    expect(
      computeBulkGeneratorPreview({
        aisleFrom: "1",
        aisleTo: "10",
        rackFrom: "1",
        rackTo: "11",
        tierFrom: "1",
        tierTo: "1",
        slotType: "numeric",
        slotFrom: "1",
        slotTo: "1",
        activeBinCount: 0,
        activeBinCap: 100,
      }),
    ).toMatchObject({
      valid: true,
      batchCount: 110,
      exceedsBatchCap: true,
      exceedsWarehouseQuota: true,
    });

    const openHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <BulkBinGeneratorDialog
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="wh-1"
          zones={[sampleEmptyZone]}
          quotaSummary={{
            activeBinCount: 0,
            activeBinCap: 100,
            remainingActiveBins: 100,
            isSandbox: false,
          }}
          onSuccess={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(openHtml).toContain("Bulk Bin Generator (Snake-Route)");
    expect(openHtml).toContain("Batch size: 8 Bins · Quota after: 8 / 100");
    expect(openHtml).toContain("Max Weight (kg)");
    expect(openHtml).toContain("Max Length (cm)");
    expect(openHtml).toContain("Max Width (cm)");
    expect(openHtml).toContain("Max Height (cm)");

    const metricErrorHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <BulkBinGeneratorDialog
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="wh-1"
          zones={[sampleEmptyZone]}
          quotaSummary={{
            activeBinCount: 0,
            activeBinCap: 100,
            remainingActiveBins: 100,
            isSandbox: false,
          }}
          onSuccess={() => undefined}
          initialActionResult={{
            ok: false,
            errorKey: "errors.reasons.topology_bulk_rate_limit_exceeded",
            errorParams: { seconds: 42 },
            fieldErrors: {
              maxWeightKg: ["topology.validation.metricPositive"],
              maxLengthCm: ["topology.validation.metricPositive"],
              maxWidthCm: ["topology.validation.metricPositive"],
              maxHeightCm: ["topology.validation.metricPositive"],
            },
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(metricErrorHtml).toContain("Wait 42s before retrying.");
    expect(metricErrorHtml.match(/Capacity limit must be greater than zero/g)?.length).toBe(4);

    // F-16: real Zod issues from empty/out-of-range integer bounds render localized inline errors without crashing next-intl
    const parsedOutOfBounds = bulkGenerateBinsSchema.safeParse({
      zoneId: sampleEmptyZone.id,
      aisleFrom: 0,
      aisleTo: 10000,
      rackFrom: 1,
      rackTo: 2,
      tierFrom: 0,
      tierTo: 100,
      slotType: "alpha",
      slotFrom: "A",
      slotTo: "B",
      storageMode: "dynamic",
      maxWeightKg: null,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });
    expect(parsedOutOfBounds.success).toBe(false);
    const zodFieldErrors: Record<string, string[]> = {};
    if (!parsedOutOfBounds.success) {
      for (const issue of parsedOutOfBounds.error.issues) {
        const field = String(issue.path[0] ?? "_form");
        const list = zodFieldErrors[field] ?? [];
        list.push(issue.message);
        zodFieldErrors[field] = list;
      }
    }

    const boundErrorHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="Europe/Kyiv">
        <BulkBinGeneratorDialog
          open={true}
          onOpenChange={() => undefined}
          locale="en"
          warehouseId="wh-1"
          zones={[sampleEmptyZone]}
          quotaSummary={{
            activeBinCount: 0,
            activeBinCap: 100,
            remainingActiveBins: 100,
            isSandbox: false,
          }}
          onSuccess={() => undefined}
          initialActionResult={{
            ok: false,
            errorKey: "errors.reasons.topology_validation_failed",
            fieldErrors: zodFieldErrors,
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(boundErrorHtml).toContain("Range bound must be a whole number between 1 and 9999.");
    expect(boundErrorHtml).toContain("Tier must be a whole number between 1 and 99.");
  });
});
