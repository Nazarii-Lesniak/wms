import { describe, expect, it } from "vitest";
import { createAppError } from "@/shared/errors";
import { CATALOG_ERROR_REASONS } from "../domain";
import * as catalogFacade from "../index";
import { mapCatalogZodFieldToTranslationKey, resolveCatalogError } from "./error-mapping";
import {
  batchCreateSchema,
  batchHoldSchema,
  categorySaveSchema,
  packagingSaveSchema,
  partnerCreateSchema,
  skuFormSchema,
} from "./schemas";

describe("T12: catalog service facade, Zod schemas, Server Actions, and error mapping", () => {
  it("exports all catalog service operations and setCatalogUsageProvider on src/modules/catalog/index.ts", () => {
    expect(typeof catalogFacade.setCatalogUsageProvider).toBe("function");
    expect(typeof catalogFacade.listSkuCategories).toBe("function");
    expect(typeof catalogFacade.createSku).toBe("function");
    expect(typeof catalogFacade.updateSku).toBe("function");
    expect(typeof catalogFacade.createSkuPackaging).toBe("function");
    expect(typeof catalogFacade.createBatch).toBe("function");
    expect(typeof catalogFacade.placeBatchHold).toBe("function");
    expect(typeof catalogFacade.releaseBatchHold).toBe("function");
    expect(typeof catalogFacade.listPartners).toBe("function");
    expect(typeof catalogFacade.createPartner).toBe("function");
  });

  it("validates category, SKU, packaging, batch, hold, and partner Zod schemas", () => {
    expect(categorySaveSchema.safeParse({ name: "Dry Goods" }).success).toBe(true);
    expect(categorySaveSchema.safeParse({ name: "" }).success).toBe(false);

    expect(
      skuFormSchema.safeParse({
        skuCode: "SKU-001",
        name: "Test Widget",
        baseUom: "piece",
        trackBatches: true,
        requiresExpiry: true,
      }).success,
    ).toBe(true);
    expect(
      skuFormSchema.safeParse({
        skuCode: "SKU-001",
        name: "Test Widget",
        baseUom: "piece",
        trackBatches: false,
        requiresExpiry: true,
      }).success,
    ).toBe(false);

    expect(
      packagingSaveSchema.safeParse({
        tierName: "Box",
        baseUomMultiplier: 12,
      }).success,
    ).toBe(true);
    expect(
      packagingSaveSchema.safeParse({
        tierName: "Box",
        baseUomMultiplier: 1,
      }).success,
    ).toBe(false);

    expect(batchCreateSchema.safeParse({ batchNumber: "LOT-01" }).success).toBe(true);
    expect(batchHoldSchema.safeParse({ reasonCode: "other", note: "" }).success).toBe(false);
    expect(
      batchHoldSchema.safeParse({ reasonCode: "other", note: "Moisture damage" }).success,
    ).toBe(true);

    expect(
      partnerCreateSchema.safeParse({
        partnerCode: "SUP-01",
        name: "Acme",
        roleType: "supplier",
      }).success,
    ).toBe(true);
  });

  it("maps catalog domain error reasons and retryAfterSeconds to localized i18n keys", () => {
    const rateLimited = resolveCatalogError(
      createAppError("RATE_LIMITED", "Too many uploads", {
        reason: CATALOG_ERROR_REASONS.UPLOAD_RATE_LIMITED,
        retryAfterSeconds: 24,
      }),
    );
    expect(rateLimited.errorKey).toBe("catalog.errors.uploadRateLimited");
    expect(rateLimited.errorParams).toEqual({ seconds: 24 });

    const roleNarrowing = resolveCatalogError(
      createAppError("CONFLICT", "Cannot narrow role", {
        reason: CATALOG_ERROR_REASONS.PARTNER_ROLE_NARROWING_BLOCKED,
      }),
    );
    expect(roleNarrowing.errorKey).toBe("partners.errors.roleNarrowingBlocked");
    expect(mapCatalogZodFieldToTranslationKey("skuCode", "sku")).toBe(
      "catalog.validation.skuCodeInvalid",
    );
    expect(mapCatalogZodFieldToTranslationKey("name", "category")).toBe(
      "catalog.validation.categoryNameInvalid",
    );
  });
});
