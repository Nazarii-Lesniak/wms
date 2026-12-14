import { readFileSync } from "node:fs";
import path from "node:path";
import { getTableName } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
  batches,
  batchHoldEvents,
  catalogBarcodes,
  partners,
  skuCategories,
  skuPackaging,
  skus,
  uploadRateLimitEvents,
} from "./catalog";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

function normalizeLineEndings(value: string): string {
  return value.replaceAll("\r\n", "\n");
}

describe("T1: catalog SQL migrations and Drizzle schema", () => {
  it("promotes staged 01-08 SQL migrations verbatim to live migrations/0013-0020", () => {
    const pairs = [
      [
        "docs/features/sku-catalog-partners/migrations/01_create_sku_categories.up.sql",
        "migrations/0013_create_sku_categories.up.sql",
      ],
      [
        "docs/features/sku-catalog-partners/migrations/01_create_sku_categories.down.sql",
        "migrations/0013_create_sku_categories.down.sql",
      ],
      [
        "docs/features/sku-catalog-partners/migrations/02_create_skus.up.sql",
        "migrations/0014_create_skus.up.sql",
      ],
      [
        "docs/features/sku-catalog-partners/migrations/02_create_skus.down.sql",
        "migrations/0014_create_skus.down.sql",
      ],
      [
        "docs/features/sku-catalog-partners/migrations/03_create_sku_packaging.up.sql",
        "migrations/0015_create_sku_packaging.up.sql",
      ],
      [
        "docs/features/sku-catalog-partners/migrations/03_create_sku_packaging.down.sql",
        "migrations/0015_create_sku_packaging.down.sql",
      ],
      [
        "docs/features/sku-catalog-partners/migrations/04_create_catalog_barcodes.up.sql",
        "migrations/0016_create_catalog_barcodes.up.sql",
      ],
      [
        "docs/features/sku-catalog-partners/migrations/04_create_catalog_barcodes.down.sql",
        "migrations/0016_create_catalog_barcodes.down.sql",
      ],
      [
        "docs/features/sku-catalog-partners/migrations/05_create_batches.up.sql",
        "migrations/0017_create_batches.up.sql",
      ],
      [
        "docs/features/sku-catalog-partners/migrations/05_create_batches.down.sql",
        "migrations/0017_create_batches.down.sql",
      ],
      [
        "docs/features/sku-catalog-partners/migrations/06_create_batch_hold_events.up.sql",
        "migrations/0018_create_batch_hold_events.up.sql",
      ],
      [
        "docs/features/sku-catalog-partners/migrations/06_create_batch_hold_events.down.sql",
        "migrations/0018_create_batch_hold_events.down.sql",
      ],
      [
        "docs/features/sku-catalog-partners/migrations/07_create_partners.up.sql",
        "migrations/0019_create_partners.up.sql",
      ],
      [
        "docs/features/sku-catalog-partners/migrations/07_create_partners.down.sql",
        "migrations/0019_create_partners.down.sql",
      ],
      [
        "docs/features/sku-catalog-partners/migrations/08_create_upload_rate_limit_events.up.sql",
        "migrations/0020_create_upload_rate_limit_events.up.sql",
      ],
      [
        "docs/features/sku-catalog-partners/migrations/08_create_upload_rate_limit_events.down.sql",
        "migrations/0020_create_upload_rate_limit_events.down.sql",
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

  it("exports typed Drizzle tables matching catalog SQL tables", () => {
    expect(getTableName(skuCategories)).toBe("sku_categories");
    expect(getTableName(skus)).toBe("skus");
    expect(getTableName(skuPackaging)).toBe("sku_packaging");
    expect(getTableName(catalogBarcodes)).toBe("catalog_barcodes");
    expect(getTableName(batches)).toBe("batches");
    expect(getTableName(batchHoldEvents)).toBe("batch_hold_events");
    expect(getTableName(partners)).toBe("partners");
    expect(getTableName(uploadRateLimitEvents)).toBe("upload_rate_limit_events");

    expect(skuCategories.warehouseId.name).toBe("warehouse_id");
    expect(skuCategories.isActive.name).toBe("is_active");

    expect(skus.skuCode.name).toBe("sku_code");
    expect(skus.baseUom.name).toBe("base_uom");
    expect(skus.trackBatches.name).toBe("track_batches");
    expect(skus.requiresExpiry.name).toBe("requires_expiry");
    expect(skus.thumbnailKey.name).toBe("thumbnail_key");

    expect(skuPackaging.baseUomMultiplier.name).toBe("base_uom_multiplier");
    expect(catalogBarcodes.normalizedBarcode.name).toBe("normalized_barcode");

    expect(batches.batchNumber.name).toBe("batch_number");
    expect(batches.isHeld.name).toBe("is_held");
    expect(batches.currentHoldReasonCode.name).toBe("current_hold_reason_code");

    expect(batchHoldEvents.actorUserId.name).toBe("actor_user_id");
    expect(batchHoldEvents.reasonCode.name).toBe("reason_code");

    expect(partners.partnerCode.name).toBe("partner_code");
    expect(partners.roleType.name).toBe("role_type");

    expect(uploadRateLimitEvents.accountHolderId.name).toBe("account_holder_id");
  });
});
