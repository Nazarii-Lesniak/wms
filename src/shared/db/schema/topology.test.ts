import { readFileSync } from "node:fs";
import path from "node:path";
import { getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  binFreezeEvents,
  binFreezeHolds,
  bins,
  topologyBulkRateLimitEvents,
  zones,
} from "./topology";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

function normalizeLineEndings(value: string): string {
  return value.replaceAll("\r\n", "\n");
}

describe("T1: topology SQL migrations and Drizzle schema", () => {
  it("promotes staged 01-04 SQL migrations verbatim to live migrations/0009-0012", () => {
    const pairs = [
      [
        "docs/features/warehouse-topology/migrations/01_create_zones.up.sql",
        "migrations/0009_create_zones.up.sql",
      ],
      [
        "docs/features/warehouse-topology/migrations/01_create_zones.down.sql",
        "migrations/0009_create_zones.down.sql",
      ],
      [
        "docs/features/warehouse-topology/migrations/02_create_bins.up.sql",
        "migrations/0010_create_bins.up.sql",
      ],
      [
        "docs/features/warehouse-topology/migrations/02_create_bins.down.sql",
        "migrations/0010_create_bins.down.sql",
      ],
      [
        "docs/features/warehouse-topology/migrations/03_create_bin_freeze_events.up.sql",
        "migrations/0011_create_bin_freeze_events.up.sql",
      ],
      [
        "docs/features/warehouse-topology/migrations/03_create_bin_freeze_events.down.sql",
        "migrations/0011_create_bin_freeze_events.down.sql",
      ],
      [
        "docs/features/warehouse-topology/migrations/04_create_topology_bulk_rate_limit_events.up.sql",
        "migrations/0012_create_topology_bulk_rate_limit_events.up.sql",
      ],
      [
        "docs/features/warehouse-topology/migrations/04_create_topology_bulk_rate_limit_events.down.sql",
        "migrations/0012_create_topology_bulk_rate_limit_events.down.sql",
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

  it("exports typed Drizzle tables matching topology SQL tables", () => {
    expect(getTableName(zones)).toBe("zones");
    expect(getTableName(bins)).toBe("bins");
    expect(getTableName(binFreezeEvents)).toBe("bin_freeze_events");
    expect(getTableName(topologyBulkRateLimitEvents)).toBe("topology_bulk_rate_limit_events");

    expect(zones.warehouseId.name).toBe("warehouse_id");
    expect(zones.displayName.name).toBe("display_name");
    expect(zones.zoneType.name).toBe("zone_type");

    expect(bins.canonicalAddress.name).toBe("canonical_address");
    expect(bins.tierLevel.name).toBe("tier_level");
    expect(bins.storageMode.name).toBe("storage_mode");
    expect(bins.pickSequence.name).toBe("pick_sequence");
    expect(bins.isActive.name).toBe("is_active");
    expect(bins.isFrozen.name).toBe("is_frozen");

    expect(binFreezeEvents.actorUserId.name).toBe("actor_user_id");
    expect(binFreezeEvents.reasonCode.name).toBe("reason_code");

    expect(topologyBulkRateLimitEvents.userId.name).toBe("user_id");
    expect(topologyBulkRateLimitEvents.attemptedAt.name).toBe("attempted_at");
  });

  it("promotes staged 01_create_bin_freeze_holds SQL verbatim to live migrations/0043 and mirrors binFreezeHolds", () => {
    const pairs = [
      [
        "docs/features/cycle-counts-audit/migrations/01_create_bin_freeze_holds.up.sql",
        "migrations/0043_create_bin_freeze_holds.up.sql",
      ],
      [
        "docs/features/cycle-counts-audit/migrations/01_create_bin_freeze_holds.down.sql",
        "migrations/0043_create_bin_freeze_holds.down.sql",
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

    expect(getTableName(binFreezeHolds)).toBe("bin_freeze_holds");
    expect(binFreezeHolds.holdOrigin.name).toBe("hold_origin");
    expect(binFreezeHolds.reasonCode.name).toBe("reason_code");
    expect(binFreezeHolds.isActive.name).toBe("is_active");
    expect(binFreezeHolds.placedByUserId.name).toBe("placed_by_user_id");
    expect(binFreezeHolds.releasedByUserId.name).toBe("released_by_user_id");
    expect(binFreezeHolds.releaseReasonCode.name).toBe("release_reason_code");
    expect(binFreezeHolds.releaseNote.name).toBe("release_note");

    const holdsConfig = getTableConfig(binFreezeHolds);
    const holdIndexNames = holdsConfig.indexes.map((item) => item.config.name);
    expect(holdIndexNames).toContain("uq_bin_freeze_holds_active_manual_per_bin");
    expect(holdIndexNames).toContain("idx_bin_freeze_holds_warehouse_bin_active");
  });
});
