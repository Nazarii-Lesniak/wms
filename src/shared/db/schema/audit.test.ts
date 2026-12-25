import { readFileSync } from "node:fs";
import path from "node:path";
import { getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  auditBalanceViewLogs,
  cycleCountCampaignBins,
  cycleCountCampaigns,
  discrepancyAdjustmentLines,
  discrepancyAdjustments,
  unmatchedFindings,
} from "./audit";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

function normalizeLineEndings(value: string): string {
  return value.replaceAll("\r\n", "\n");
}

describe("T2: audit SQL migrations and Drizzle schema", () => {
  it("promotes staged 03-08 SQL migrations verbatim to live migrations/0045-0050", () => {
    const pairs = [
      [
        "docs/features/cycle-counts-audit/migrations/03_create_cycle_count_campaigns.up.sql",
        "migrations/0045_create_cycle_count_campaigns.up.sql",
      ],
      [
        "docs/features/cycle-counts-audit/migrations/03_create_cycle_count_campaigns.down.sql",
        "migrations/0045_create_cycle_count_campaigns.down.sql",
      ],
      [
        "docs/features/cycle-counts-audit/migrations/04_create_discrepancy_adjustments.up.sql",
        "migrations/0046_create_discrepancy_adjustments.up.sql",
      ],
      [
        "docs/features/cycle-counts-audit/migrations/04_create_discrepancy_adjustments.down.sql",
        "migrations/0046_create_discrepancy_adjustments.down.sql",
      ],
      [
        "docs/features/cycle-counts-audit/migrations/05_create_cycle_count_campaign_bins.up.sql",
        "migrations/0047_create_cycle_count_campaign_bins.up.sql",
      ],
      [
        "docs/features/cycle-counts-audit/migrations/05_create_cycle_count_campaign_bins.down.sql",
        "migrations/0047_create_cycle_count_campaign_bins.down.sql",
      ],
      [
        "docs/features/cycle-counts-audit/migrations/06_create_discrepancy_adjustment_lines.up.sql",
        "migrations/0048_create_discrepancy_adjustment_lines.up.sql",
      ],
      [
        "docs/features/cycle-counts-audit/migrations/06_create_discrepancy_adjustment_lines.down.sql",
        "migrations/0048_create_discrepancy_adjustment_lines.down.sql",
      ],
      [
        "docs/features/cycle-counts-audit/migrations/07_create_unmatched_findings.up.sql",
        "migrations/0049_create_unmatched_findings.up.sql",
      ],
      [
        "docs/features/cycle-counts-audit/migrations/07_create_unmatched_findings.down.sql",
        "migrations/0049_create_unmatched_findings.down.sql",
      ],
      [
        "docs/features/cycle-counts-audit/migrations/08_create_audit_balance_view_logs.up.sql",
        "migrations/0050_create_audit_balance_view_logs.up.sql",
      ],
      [
        "docs/features/cycle-counts-audit/migrations/08_create_audit_balance_view_logs.down.sql",
        "migrations/0050_create_audit_balance_view_logs.down.sql",
      ],
    ] as const;

    for (const [stagedRelativePath, liveRelativePath] of pairs) {
      const stagedSql = normalizeLineEndings(
        readFileSync(path.join(REPO_ROOT, stagedRelativePath), "utf8"),
      );
      const liveSql = normalizeLineEndings(
        readFileSync(path.join(REPO_ROOT, liveRelativePath), "utf8"),
      );
      expect(liveSql).toBe(stagedSql);
    }
  });

  it("exports typed Drizzle tables matching all 6 audit SQL tables and key indexes", () => {
    expect(getTableName(cycleCountCampaigns)).toBe("cycle_count_campaigns");
    expect(getTableName(discrepancyAdjustments)).toBe("discrepancy_adjustments");
    expect(getTableName(cycleCountCampaignBins)).toBe("cycle_count_campaign_bins");
    expect(getTableName(discrepancyAdjustmentLines)).toBe("discrepancy_adjustment_lines");
    expect(getTableName(unmatchedFindings)).toBe("unmatched_findings");
    expect(getTableName(auditBalanceViewLogs)).toBe("audit_balance_view_logs");

    expect(cycleCountCampaigns.targetSkuIds.name).toBe("target_sku_ids");
    expect(cycleCountCampaigns.isSkuScoped.name).toBe("is_sku_scoped");
    expect(discrepancyAdjustments.priorBalanceViewedFlag.name).toBe("prior_balance_viewed_flag");
    expect(discrepancyAdjustments.selfApprovalBadge.name).toBe("self_approval_badge");
    expect(cycleCountCampaignBins.isSharedLink.name).toBe("is_shared_link");
    expect(discrepancyAdjustmentLines.outcomeTag.name).toBe("outcome_tag");
    expect(unmatchedFindings.findingKind.name).toBe("finding_kind");
    expect(auditBalanceViewLogs.lastViewedAt.name).toBe("last_viewed_at");

    const adjustmentIndexes = getTableConfig(discrepancyAdjustments).indexes.map(
      (item) => item.config.name,
    );
    expect(adjustmentIndexes).toContain("uq_discrepancy_adjustments_pending_per_bin");
    expect(adjustmentIndexes).toContain("idx_discrepancy_adjustments_warehouse_status_created");
  });
});
