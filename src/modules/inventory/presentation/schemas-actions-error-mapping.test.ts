import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createAppError } from "@/shared/errors";
import { INVENTORY_ERROR_REASONS } from "../domain";
import {
  createLostAndFoundAdjustmentAction,
  createManualStockMoveAction,
  createPutawayRuleAction,
  deletePutawayRuleAction,
  previewFefoFifoAllocationAction,
  updatePutawayRuleAction,
} from "./actions";
import { mapInventoryZodFieldToTranslationKey, resolveInventoryError } from "./error-mapping";
import {
  fefoPreviewSchema,
  lostAndFoundAdjustmentSchema,
  manualStockMoveSchema,
  putawayRuleCreateSchema,
  putawayRuleUpdateSchema,
} from "./schemas";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");

describe("T11: inventory Zod schemas, error mapping, Server Actions, and uk/en i18n", () => {
  it("validates putaway rule, lost_and_found, manual move, and FEFO preview Zod schemas", () => {
    const validStatic = putawayRuleCreateSchema.safeParse({
      ruleKind: "static_bin",
      staticBinId: "01940000-0000-7000-8000-000000000101",
      skuId: "01940000-0000-7000-8000-000000000201",
      skuCategoryId: null,
      targetZoneId: null,
      minTierLevel: null,
      maxTierLevel: null,
      allowMixedSku: false,
      allowMixedBatch: true,
      priorityRank: 1,
    });
    expect(validStatic.success).toBe(true);

    const invalidTierBounds = putawayRuleUpdateSchema.safeParse({
      minTierLevel: 5,
      maxTierLevel: 2,
    });
    expect(invalidTierBounds.success).toBe(false);

    const whitespaceOther = lostAndFoundAdjustmentSchema.safeParse({
      binId: "01940000-0000-7000-8000-000000000101",
      skuId: "01940000-0000-7000-8000-000000000201",
      batchId: null,
      qualityStatus: "good",
      quantityDelta: 5,
      reasonCode: "other",
      reasonExplanation: "   ",
    });
    expect(whitespaceOther.success).toBe(false);

    const validMove = manualStockMoveSchema.safeParse({
      sourceBinId: "01940000-0000-7000-8000-000000000101",
      destinationBinId: "01940000-0000-7000-8000-000000000102",
      skuId: "01940000-0000-7000-8000-000000000201",
      batchId: null,
      qualityStatus: "good",
      quantity: 3,
      packagingId: null,
    });
    expect(validMove.success).toBe(true);

    const validPreview = fefoPreviewSchema.safeParse({
      skuId: "01940000-0000-7000-8000-000000000201",
      quantity: 10,
      mode: "all_or_nothing",
    });
    expect(validPreview.success).toBe(true);

    // Reject PostgreSQL INT4 overflow values across all schemas.
    expect(
      putawayRuleCreateSchema.safeParse({
        ruleKind: "static_bin",
        staticBinId: "01940000-0000-7000-8000-000000000101",
        skuId: "01940000-0000-7000-8000-000000000201",
        priorityRank: 2_147_483_648,
      }).success,
    ).toBe(false);
    expect(
      lostAndFoundAdjustmentSchema.safeParse({
        binId: "01940000-0000-7000-8000-000000000101",
        skuId: "01940000-0000-7000-8000-000000000201",
        qualityStatus: "good",
        quantityDelta: -2_147_483_648,
        reasonCode: "damage_write_off",
      }).success,
    ).toBe(false);
    expect(
      manualStockMoveSchema.safeParse({
        sourceBinId: "01940000-0000-7000-8000-000000000101",
        destinationBinId: "01940000-0000-7000-8000-000000000102",
        skuId: "01940000-0000-7000-8000-000000000201",
        qualityStatus: "good",
        quantity: 2_147_483_648,
      }).success,
    ).toBe(false);
    expect(
      fefoPreviewSchema.safeParse({
        skuId: "01940000-0000-7000-8000-000000000201",
        quantity: 2_147_483_648,
        mode: "partial",
      }).success,
    ).toBe(false);
  });

  it("maps INVENTORY_ERROR_REASONS and retryAfterSeconds to localized i18n keys", () => {
    const rateLimited = resolveInventoryError(
      createAppError("RATE_LIMITED", "Rate limited", {
        reason: INVENTORY_ERROR_REASONS.RATE_LIMITED,
        retryAfterSeconds: 18,
      }),
    );
    expect(rateLimited.errorKey).toBe("inventory.errors.rateLimited");
    expect(rateLimited.errorParams).toEqual({ seconds: 18 });

    const ruleReferenced = resolveInventoryError(
      createAppError("CONFLICT", "Referenced rule", {
        reason: INVENTORY_ERROR_REASONS.PUTAWAY_RULE_REFERENCED,
      }),
    );
    expect(ruleReferenced.errorKey).toBe("inventory.errors.putawayRuleReferenced");
    expect(mapInventoryZodFieldToTranslationKey("priorityRank")).toBe(
      "inventory.validation.priorityRankInvalid",
    );

    const domainBatchErr = resolveInventoryError(
      createAppError("VALIDATION_ERROR", "Raw English batch message", {
        reason: INVENTORY_ERROR_REASONS.BATCH_REQUIRED,
        field: "batchId",
        fieldErrors: { batchId: "SKU Batch tracking requires selecting a Batch." },
      }),
    );
    expect(domainBatchErr.fieldErrors?.batchId).toEqual(["inventory.errors.batchRequired"]);

    const domainGenericOverflow = resolveInventoryError(
      createAppError("VALIDATION_ERROR", "Raw English overflow", {
        reason: INVENTORY_ERROR_REASONS.VALIDATION_FAILED,
        field: "quantity",
        fieldErrors: { quantity: "quantity exceeds INT4" },
      }),
    );
    expect(domainGenericOverflow.fieldErrors?.quantity).toEqual([
      "inventory.validation.quantityInvalid",
    ]);

    const insufficientFefo = resolveInventoryError(
      createAppError("INSUFFICIENT_STOCK", "Shortfall", {
        reason: INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK,
        shortfall: 4,
        excludedReasons: [
          { binId: "bin-1", batchId: "batch-1", reason: "expired" },
          { binId: "bin-2", batchId: null, reason: "location_frozen" },
        ],
      }),
    );
    expect(insufficientFefo.excludedReasons).toEqual([
      { binId: "bin-1", batchId: "batch-1", reason: "expired" },
      { binId: "bin-2", batchId: null, reason: "location_frozen" },
    ]);
  });

  it("exposes all 6 Server Actions and provides uk/en inventory message catalogs", () => {
    expect(typeof createPutawayRuleAction).toBe("function");
    expect(typeof updatePutawayRuleAction).toBe("function");
    expect(typeof deletePutawayRuleAction).toBe("function");
    expect(typeof createLostAndFoundAdjustmentAction).toBe("function");
    expect(typeof createManualStockMoveAction).toBe("function");
    expect(typeof previewFefoFifoAllocationAction).toBe("function");

    const uk = JSON.parse(readFileSync(path.join(REPO_ROOT, "messages/uk.json"), "utf8")) as {
      inventory?: Record<string, Record<string, unknown>>;
    };
    const en = JSON.parse(readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8")) as {
      inventory?: Record<string, Record<string, unknown>>;
    };
    expect(uk.inventory).toBeDefined();
    expect(en.inventory).toBeDefined();
    expect(uk.inventory?.exclusionReasons?.location_frozen).toBeDefined();
    expect(en.inventory?.exclusionReasons?.location_frozen).toBeDefined();
    expect(uk.inventory?.scan?.simulate).toBeDefined();
    expect(en.inventory?.scan?.simulate).toBeDefined();
    expect(uk.inventory?.flags?.softFreeze).toBeDefined();
    expect(en.inventory?.flags?.softFreeze).toBeDefined();
  });
});
