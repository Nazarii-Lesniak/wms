import { describe, expect, it } from "vitest";
import {
  AUDIT_APPROVAL_REASON_CODE,
  AUDIT_WRITE_RATE_LIMIT,
  blindCountSubmitSchema,
  canCancelCampaignBin,
  computeCampaignStatus,
  computeDirectReclassificationSplit,
  computeWholeBinVariance,
  discrepancyAdjustmentApproveSchema,
  discrepancyAdjustmentRejectSchema,
  evaluateApprovalSoD,
  evaluateRecountClaimExclusion,
  isBatchExpiredAtDate,
  isPriorViewWithinLookback,
  launchCycleCountCampaignSchema,
  MAX_AUDIT_NOTE_LENGTH,
  MAX_CAMPAIGN_BINS,
  MAX_SCAN_CODE_LENGTH,
  PRIOR_VIEW_LOOKBACK_HOURS,
  REJECTION_REASON_CODES,
  SELF_APPROVAL_REASON_CODES,
} from "./index";

const USER_A = "01940000-0000-7000-8000-000000000001";
const USER_B = "01940000-0000-7000-8000-000000000002";
const SKU_1 = "01940000-0000-7000-8000-000000000101";
const BATCH_1 = "01940000-0000-7000-8000-000000000201";
const BATCH_2 = "01940000-0000-7000-8000-000000000202";
const BIN_1 = "01940000-0000-7000-8000-000000000301";
const TOKEN_1 = "01940000-0000-7000-8000-000000000901";

describe("T3: audit domain rules, reason codes, and Zod schemas", () => {
  it("exports canonical constants and reason code catalogs", () => {
    expect(MAX_CAMPAIGN_BINS).toBe(100);
    expect(PRIOR_VIEW_LOOKBACK_HOURS).toBe(24);
    expect(MAX_SCAN_CODE_LENGTH).toBe(120);
    expect(MAX_AUDIT_NOTE_LENGTH).toBe(500);
    expect(AUDIT_APPROVAL_REASON_CODE).toBe("cycle_count_variance");
    expect(AUDIT_WRITE_RATE_LIMIT).toBe(60);
    expect(REJECTION_REASON_CODES).toEqual([
      "count_suspected_error",
      "unmatched_finding_typo",
      "bin_condition_changed",
      "partial_shelf_missed",
      "other",
    ]);
    expect(SELF_APPROVAL_REASON_CODES).toEqual([
      "sole_active_supervisor_override",
      "emergency_stock_release",
      "other",
    ]);
  });

  it("computes campaign status and open campaign-origin cancel eligibility", () => {
    expect(
      computeCampaignStatus({ totalBinsCount: 3, completedBinsCount: 1, cancelledBinsCount: 1 }),
    ).toBe("in_progress");
    expect(
      computeCampaignStatus({ totalBinsCount: 3, completedBinsCount: 0, cancelledBinsCount: 3 }),
    ).toBe("cancelled");
    expect(
      computeCampaignStatus({ totalBinsCount: 3, completedBinsCount: 2, cancelledBinsCount: 1 }),
    ).toBe("completed");

    expect(
      canCancelCampaignBin({
        linkStatus: "active",
        taskStatus: "open",
        taskSourceOrigin: "cycle_count_campaign",
        isSharedLink: false,
      }).allowed,
    ).toBe(true);
    expect(
      canCancelCampaignBin({
        linkStatus: "active",
        taskStatus: "open",
        taskSourceOrigin: "short_pick_freeze",
        isSharedLink: true,
      }).allowed,
    ).toBe(true);
    expect(
      canCancelCampaignBin({
        linkStatus: "active",
        taskStatus: "in_progress",
        taskSourceOrigin: "cycle_count_campaign",
        isSharedLink: false,
      }).allowed,
    ).toBe(false);
    expect(
      canCancelCampaignBin({
        linkStatus: "active",
        taskStatus: "open",
        taskSourceOrigin: "recount_rejection",
        isSharedLink: false,
      }).allowed,
    ).toBe(false);
  });

  it("computes whole-Bin variance treating omitted expected tuples as 0 and splits direct reclassifications", () => {
    const result = computeWholeBinVariance({
      expectedTuples: [
        { skuId: SKU_1, batchId: BATCH_1, qualityStatus: "good", expectedQuantity: 5 },
        { skuId: SKU_1, batchId: BATCH_2, qualityStatus: "good", expectedQuantity: 3 },
      ],
      countedLines: [{ skuId: SKU_1, batchId: BATCH_1, qualityStatus: "good", countedQuantity: 4 }],
    });

    expect(result.hasVariance).toBe(true);
    expect(result.lines).toHaveLength(2);
    expect(result.lines.find((l) => l.batchId === BATCH_1)).toMatchObject({
      expectedQuantity: 5,
      countedQuantity: 4,
      varianceQuantity: -1,
      outcomeTag: "shorted",
    });
    expect(result.lines.find((l) => l.batchId === BATCH_2)).toMatchObject({
      expectedQuantity: 3,
      countedQuantity: 0,
      varianceQuantity: -3,
      outcomeTag: "missing_in_full",
    });

    expect(
      computeDirectReclassificationSplit({ expectedGoodQuantity: 2, foundDamagedQuantity: 5 }),
    ).toEqual({
      directReclassQuantity: 2,
      excessFromLostAndFoundQuantity: 3,
    });
  });

  it("evaluates approval-time expiry, SoD, recount exclusion, and 24h prior-view lookback", () => {
    expect(isBatchExpiredAtDate("2026-12-23", "2026-12-23")).toBe(true);
    expect(isBatchExpiredAtDate("2026-12-24", "2026-12-23")).toBe(false);
    expect(isBatchExpiredAtDate(null, "2026-12-23")).toBe(false);

    expect(
      evaluateApprovalSoD({
        isSandbox: false,
        countedByUserId: USER_A,
        approverUserId: USER_B,
        otherActiveSupervisorOrOwnerCount: 1,
      }),
    ).toEqual({ allowed: true, selfApprovalBadge: null });

    expect(
      evaluateApprovalSoD({
        isSandbox: false,
        countedByUserId: USER_A,
        approverUserId: USER_A,
        otherActiveSupervisorOrOwnerCount: 1,
      }),
    ).toEqual({ allowed: false, reason: "segregation_of_duties_violation" });

    expect(
      evaluateApprovalSoD({
        isSandbox: false,
        countedByUserId: USER_A,
        approverUserId: USER_A,
        otherActiveSupervisorOrOwnerCount: 0,
        selfApprovalReasonCode: "sole_active_supervisor_override",
        selfApprovalExplanation: "Solo shift",
      }),
    ).toEqual({
      allowed: true,
      selfApprovalBadge: "sole_supervisor_self_approved",
    });

    expect(
      evaluateApprovalSoD({
        isSandbox: true,
        countedByUserId: USER_A,
        approverUserId: USER_A,
        otherActiveSupervisorOrOwnerCount: 1,
      }),
    ).toEqual({
      allowed: true,
      selfApprovalBadge: "sandbox_self_approved",
    });

    expect(
      evaluateRecountClaimExclusion({
        isSandbox: false,
        priorAuditorUserId: USER_A,
        claimingUserId: USER_A,
        otherActiveAuditorOrOwnerCount: 1,
      }),
    ).toEqual({ allowed: false, reason: "prior_auditor_excluded" });

    const now = new Date("2026-12-23T12:00:00Z");
    expect(isPriorViewWithinLookback(new Date("2026-12-23T00:00:00Z"), now)).toBe(true);
    expect(isPriorViewWithinLookback(new Date("2026-12-22T11:59:59Z"), now)).toBe(false);
  });

  it("enforces strict Zod schemas matching OpenAPI constraints", () => {
    expect(
      blindCountSubmitSchema.safeParse({
        claimToken: TOKEN_1,
        confirmedEmptyBin: false,
        countedLines: [],
        unmatchedFindings: [],
      }).success,
    ).toBe(false);

    expect(
      blindCountSubmitSchema.safeParse({
        claimToken: TOKEN_1,
        confirmedEmptyBin: true,
        countedLines: [],
        unmatchedFindings: [],
      }).success,
    ).toBe(true);

    expect(
      discrepancyAdjustmentApproveSchema.safeParse({
        defaultQuarantineBinId: BIN_1,
        lineIds: ["partial-forbidden"],
      }).success,
    ).toBe(false);

    expect(
      discrepancyAdjustmentRejectSchema.safeParse({
        rejectionReasonCode: "other",
        rejectionReasonExplanation: "   ",
      }).success,
    ).toBe(false);

    expect(
      launchCycleCountCampaignSchema.safeParse({
        title: "Empty bins",
        selectionMode: "bins",
        binIds: [],
        targetSkuIds: [],
      }).success,
    ).toBe(false);

    const oversizedLines = Array.from({ length: 501 }, () => ({
      skuId: SKU_1,
      qualityStatus: "good" as const,
      quantity: 1,
    }));
    expect(
      blindCountSubmitSchema.safeParse({
        claimToken: TOKEN_1,
        confirmedEmptyBin: false,
        countedLines: oversizedLines,
        unmatchedFindings: [],
      }).success,
    ).toBe(false);

    const oversizedFindings = Array.from({ length: 201 }, () => ({
      findingKind: "defect_in_storage" as const,
      scannedSkuCode: "SKU-001",
      quantity: 1,
    }));
    expect(
      blindCountSubmitSchema.safeParse({
        claimToken: TOKEN_1,
        confirmedEmptyBin: false,
        countedLines: [],
        unmatchedFindings: oversizedFindings,
      }).success,
    ).toBe(false);
  });
});
