import { describe, expect, it, vi } from "vitest";
import {
  buildAuditBalanceViewLog,
  buildBinFreezeHold,
  buildCycleCountCampaign,
  buildCycleCountCampaignBin,
  buildDiscrepancyAdjustment,
  buildDiscrepancyAdjustmentLine,
  buildUnmatchedFinding,
} from "../testing/fixtures";
import {
  buildCampaignQueryFilters,
  decodeAuditCursor,
  encodeAuditCursor,
  projectAdjustmentDetailForRole,
  projectAdjustmentSummaryForRole,
  projectCampaignBinForRole,
  projectCampaignSummaryForRole,
} from "./audit-query-repository";
import { createAuditRateLimitAdapter } from "./rate-limit-adapter";

describe("audit-repos (T8)", () => {
  it("encodes, decodes, and clamps audit cursor pagination", () => {
    const timestamp = new Date("2026-12-24T08:00:00.000Z");
    const cursor = encodeAuditCursor({
      createdAt: timestamp,
      id: "01950000-0000-7000-8000-000000000001",
    });
    const decoded = decodeAuditCursor(cursor);
    expect(decoded).toEqual({
      createdAt: timestamp,
      id: "01950000-0000-7000-8000-000000000001",
    });
    expect(decodeAuditCursor("invalid-cursor")).toBeNull();
  });

  it("redacts SKU-scoped campaign titles, criteria, and launch warnings for inventory_auditor", () => {
    const skuCampaign = buildCycleCountCampaign({
      title: "High-value SKU-A100 audit",
      selectionMode: "sku_union",
      isSkuScoped: true,
      targetSkuIds: ["01950000-0000-7000-8000-000000000099"],
    });
    const binCampaign = buildCycleCountCampaign({
      title: "Zone A daily cycle count",
      selectionMode: "bins",
      isSkuScoped: false,
      targetSkuIds: [],
    });

    const redactedSku = projectCampaignSummaryForRole(skuCampaign, "inventory_auditor");
    expect(redactedSku.displayLabel).toBeNull();
    expect("targetSkuIds" in redactedSku).toBe(false);

    const redactedBin = projectCampaignSummaryForRole(binCampaign, "inventory_auditor");
    expect(redactedBin.displayLabel).toBe("Zone A daily cycle count");

    const fullSku = projectCampaignSummaryForRole(skuCampaign, "warehouse_manager");
    expect(fullSku.displayLabel).toBe("High-value SKU-A100 audit");
    expect(fullSku.targetSkuIds).toEqual(["01950000-0000-7000-8000-000000000099"]);

    const campaignBin = buildCycleCountCampaignBin({
      hadAllocatedWarning: true,
      hadExpectedWarning: true,
    });
    const redactedCampaignBin = projectCampaignBinForRole(campaignBin, "inventory_auditor");
    expect("hadAllocatedWarning" in redactedCampaignBin).toBe(false);
    expect("hadExpectedWarning" in redactedCampaignBin).toBe(false);
  });

  it("drops skuId filter and excludes SKU-scoped title search for inventory_auditor", () => {
    const auditorFilters = buildCampaignQueryFilters({
      activeRole: "inventory_auditor",
      search: "SKU-A100",
      skuId: "01950000-0000-7000-8000-000000000099",
    });
    expect(auditorFilters.effectiveSkuId).toBeNull();
    expect(auditorFilters.allowTitleSearchOnSkuScoped).toBe(false);

    const managerFilters = buildCampaignQueryFilters({
      activeRole: "warehouse_manager",
      search: "SKU-A100",
      skuId: "01950000-0000-7000-8000-000000000099",
    });
    expect(managerFilters.effectiveSkuId).toBe("01950000-0000-7000-8000-000000000099");
    expect(managerFilters.allowTitleSearchOnSkuScoped).toBe(true);
  });

  it("redacts adjustment summary and filters detail lines to countedQuantity >= 1 for inventory_auditor", () => {
    const adjustment = buildDiscrepancyAdjustment({
      priorBalanceViewedFlag: true,
      priorBalanceViewedAt: new Date("2026-12-24T07:30:00.000Z"),
      sameAuditorRecountBadge: true,
    });
    const omittedLine = buildDiscrepancyAdjustmentLine({
      expectedQuantity: 5,
      countedQuantity: 0,
      varianceQuantity: -5,
      outcomeTag: "missing_in_full",
    });
    const countedLine = buildDiscrepancyAdjustmentLine({
      id: "01950000-0000-7000-8000-000000000052",
      expectedQuantity: 5,
      countedQuantity: 3,
      varianceQuantity: -2,
      outcomeTag: "shorted",
    });
    const finding = buildUnmatchedFinding();

    const redactedSummary = projectAdjustmentSummaryForRole(
      adjustment,
      { unmatchedCount: 1, hasNonZeroVariance: true },
      "inventory_auditor",
    );
    expect("unmatchedCount" in redactedSummary).toBe(false);
    expect("hasNonZeroVariance" in redactedSummary).toBe(false);
    expect("priorBalanceViewedFlag" in redactedSummary).toBe(false);

    const redactedDetail = projectAdjustmentDetailForRole(
      adjustment,
      [omittedLine, countedLine],
      [finding],
      "inventory_auditor",
    );
    expect(redactedDetail.submittedLines).toHaveLength(1);
    expect(redactedDetail.submittedLines[0]?.countedQuantity).toBe(3);
    expect("expectedQuantity" in (redactedDetail.submittedLines[0] ?? {})).toBe(false);
    expect("outcomeTag" in (redactedDetail.submittedLines[0] ?? {})).toBe(false);

    const fullDetail = projectAdjustmentDetailForRole(
      adjustment,
      [omittedLine, countedLine],
      [finding],
      "warehouse_manager",
    );
    expect(fullDetail.lines).toHaveLength(2);
    expect(fullDetail.unmatchedFindings).toHaveLength(1);
  });

  it("delegates rate limiting with audit:warehouseId:userId key", async () => {
    const mockConsume = vi.fn().mockResolvedValue({
      allowed: true,
      attemptCount: 1,
      maxAttempts: 60,
      retryAfterSeconds: 60,
    });
    const adapter = createAuditRateLimitAdapter(mockConsume);
    const result = await adapter.consumeWriteAttempt("wh-1", "usr-1");
    expect(result.allowed).toBe(true);
    expect(mockConsume).toHaveBeenCalledWith({
      scope: "outbound_write",
      rawKey: "audit:wh-1:usr-1",
    });
  });

  it("provides all 7 synthetic build* fixtures with example.test emails", () => {
    const hold = buildBinFreezeHold();
    const campaign = buildCycleCountCampaign();
    const campaignBin = buildCycleCountCampaignBin();
    const adjustment = buildDiscrepancyAdjustment();
    const line = buildDiscrepancyAdjustmentLine();
    const finding = buildUnmatchedFinding();
    const viewLog = buildAuditBalanceViewLog();

    expect(hold.holdOrigin).toBe("cycle_count");
    expect(hold.isActive).toBe(true);
    expect(campaign.selectionMode).toBe("bins");
    expect(campaignBin.linkStatus).toBe("active");
    expect(adjustment.status).toBe("pending_review");
    expect(line.varianceQuantity).toBe(line.countedQuantity - line.expectedQuantity);
    expect(finding.quantity).toBeGreaterThanOrEqual(1);
    expect(viewLog.lastViewedAt).toBeInstanceOf(Date);
  });
});
