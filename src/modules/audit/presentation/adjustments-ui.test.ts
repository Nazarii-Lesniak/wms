import { readFileSync } from "node:fs";
import path from "node:path";
import { NextIntlClientProvider } from "next-intl";
import { type ComponentProps, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined, refresh: () => undefined }),
}));

import { parseAdjustmentsSearchParams as facadeParseAdjustmentsSearchParams } from "../index";
import {
  buildApproveAdjustmentPayload,
  buildRejectAdjustmentPayload,
} from "./adjustment-review-client";
import { AdjustmentsQueueClient, isAdjustmentRedactedForRole } from "./adjustments-queue-client";
import { parseAdjustmentsSearchParams } from "./search-params";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const enMessages = JSON.parse(readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8"));

describe("adjustments-ui (T17)", () => {
  it("parses adjustment queue search params with string[] and trimming, and exports from facade", () => {
    expect(facadeParseAdjustmentsSearchParams).toBe(parseAdjustmentsSearchParams);
    expect(
      parseAdjustmentsSearchParams({
        status: [" pending_review ", "approved"],
        binId: "   ",
        after: ["  cursor-1  "],
      }),
    ).toEqual({
      status: "pending_review",
      binId: undefined,
      after: "cursor-1",
    });
    expect(parseAdjustmentsSearchParams({ status: "pending_review", binId: "bin-1" })).toEqual({
      status: "pending_review",
      binId: "bin-1",
      after: undefined,
    });
    expect(isAdjustmentRedactedForRole("inventory_auditor")).toBe(true);
    expect(isAdjustmentRedactedForRole("warehouse_manager")).toBe(false);
  });

  it("renders countedAt deterministically in UTC without locale-dependent hydration drift", () => {
    const html = renderToStaticMarkup(
      createElement(
        NextIntlClientProvider,
        {
          locale: "en",
          timeZone: "Europe/Kyiv",
          messages: enMessages,
        } as ComponentProps<typeof NextIntlClientProvider>,
        createElement(AdjustmentsQueueClient, {
          warehouseId: "wh-1",
          locale: "en",
          activeRole: "warehouse_manager",
          initialItems: [
            {
              id: "12345678-0000-7000-8000-000000000001",
              binId: "bin-1",
              attemptNumber: 1,
              status: "pending_review",
              countedAt: "2026-12-14T10:15:30.000Z",
              resolvedAt: null,
            },
          ],
        }),
      ),
    );
    expect(html).toContain("2026-12-14 10:15");
  });

  it("builds strict whole-Bin approve payload with zero partial-line keys", () => {
    const payload = buildApproveAdjustmentPayload({
      defaultQuarantineBinId: "q-bin-1",
      lineQuarantineBinOverrides: [{ lineId: "line-1", targetQuarantineBinId: "q-bin-2" }],
      findingQuarantineBinOverrides: [],
      selfApprovalReasonCode: "sole_active_supervisor_override",
      selfApprovalExplanation: "Only active supervisor on shift",
    });
    expect("selectedLineIds" in payload).toBe(false);
    expect(payload.defaultQuarantineBinId).toBe("q-bin-1");
    expect(payload.lineQuarantineBinOverrides).toHaveLength(1);
    expect(payload.selfApprovalReasonCode).toBe("sole_active_supervisor_override");
  });

  it("validates reject payload requiring explanation when rejectionReasonCode is other", () => {
    expect(
      buildRejectAdjustmentPayload({
        rejectionReasonCode: "other",
        rejectionReasonExplanation: " ",
      }).ok,
    ).toBe(false);

    expect(
      buildRejectAdjustmentPayload({
        rejectionReasonCode: "count_suspected_error",
        rejectionReasonExplanation: "",
      }),
    ).toEqual({
      ok: true,
      payload: {
        rejectionReasonCode: "count_suspected_error",
        rejectionReasonExplanation: null,
      },
    });
  });
});
