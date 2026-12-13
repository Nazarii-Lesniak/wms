import { describe, expect, it } from "vitest";
import {
  BASE_UOM_VALUES,
  BATCH_HOLD_REASON_CODES,
  BATCH_RELEASE_REASON_CODES,
  CATALOG_ERROR_REASONS,
  CUSTOM_WAREHOUSE_ACTIVE_SKU_LIMIT,
  canManageBatchHold,
  canReadCatalog,
  canWriteCatalog,
  createSkuQuotaExceededError,
  matchesBinAddressSyntax,
  normalizeBatchNumber,
  normalizeCatalogBarcode,
  normalizeDisplayName,
  normalizeOptionalMetric,
  normalizeOptionalWorkEmail,
  normalizePartnerCode,
  normalizeSkuCode,
  PARTNER_ROLE_TYPES,
  resolveActiveSkuCap,
  SANDBOX_WAREHOUSE_ACTIVE_SKU_LIMIT,
  validateBaseUom,
  validateBatchDateOrder,
  validateBatchHoldReasonNote,
  validatePackagingMultiplier,
  validatePartnerRoleType,
  validateSkuExpiryPolicy,
} from "./index";

describe("T2: catalog domain normalization, capabilities, invariants, and errors", () => {
  it("normalizes SKU codes, partner codes, batch numbers, and preserves leading-zero barcodes", () => {
    const skuCodeResult = normalizeSkuCode("  sku_001-a ");
    expect(skuCodeResult.ok).toBe(true);
    if (skuCodeResult.ok) {
      expect(skuCodeResult.value).toBe("SKU_001-A");
    }

    expect(normalizeSkuCode("   ").ok).toBe(false);
    expect(normalizeSkuCode("SKU 001").ok).toBe(false);

    const partnerCodeResult = normalizePartnerCode(" sup-01 ");
    expect(partnerCodeResult.ok).toBe(true);
    if (partnerCodeResult.ok) {
      expect(partnerCodeResult.value).toBe("SUP-01");
    }

    const batchResult = normalizeBatchNumber(" lot-2026/01.a ");
    expect(batchResult.ok).toBe(true);
    if (batchResult.ok) {
      expect(batchResult.value).toBe("LOT-2026/01.A");
    }
    expect(normalizeBatchNumber("LOT 01").ok).toBe(false);

    const barcodeResult = normalizeCatalogBarcode(" 004820123a ");
    expect(barcodeResult.ok).toBe(true);
    if (barcodeResult.ok) {
      expect(barcodeResult.value).toBe("004820123A");
    }

    const blankBarcodeResult = normalizeCatalogBarcode("   ");
    expect(blankBarcodeResult.ok).toBe(true);
    if (blankBarcodeResult.ok) {
      expect(blankBarcodeResult.value).toBeNull();
    }

    expect(normalizeCatalogBarcode("482 001").ok).toBe(false);
  });

  it("rejects barcodes matching 5-segment Bin canonical address syntax", () => {
    expect(matchesBinAddressSyntax("STG-01-02-1-A")).toBe(true);
    expect(matchesBinAddressSyntax("4820000000017")).toBe(false);

    const result = normalizeCatalogBarcode(" stg-01-02-1-a ");
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION_ERROR");
      expect(result.error.details?.reason).toBe(CATALOG_ERROR_REASONS.BARCODE_BIN_COLLISION);
    }
  });

  it("validates display names, optional metrics, work emails, and date order", () => {
    const nameResult = normalizeDisplayName("  Dry Goods  ", {
      field: "name",
      maxLength: 80,
      label: "Category name",
    });
    expect(nameResult.ok).toBe(true);
    if (nameResult.ok) {
      expect(nameResult.value).toBe("Dry Goods");
    }

    expect(normalizeOptionalMetric("1.25", "weight_kg", "Weight").ok).toBe(true);
    expect(normalizeOptionalMetric("1.234", "weight_kg", "Weight").ok).toBe(false);
    expect(normalizeOptionalMetric("0", "weight_kg", "Weight").ok).toBe(false);

    const emptyEmail = normalizeOptionalWorkEmail("   ");
    expect(emptyEmail.ok).toBe(true);
    if (emptyEmail.ok) {
      expect(emptyEmail.value).toBeNull();
    }
    expect(normalizeOptionalWorkEmail("not-an-email").ok).toBe(false);
    expect(normalizeOptionalWorkEmail("ops@example.test").ok).toBe(true);

    expect(validateBatchDateOrder("2026-12-01", "2026-12-01").ok).toBe(true);
    expect(validateBatchDateOrder("2026-12-02", "2026-12-01").ok).toBe(false);
  });

  it("enforces closed UoM, Reason Code, multiplier, quota, and dual-role capabilities", () => {
    expect(BASE_UOM_VALUES).toHaveLength(9);
    expect(BATCH_HOLD_REASON_CODES).toHaveLength(5);
    expect(BATCH_RELEASE_REASON_CODES).toHaveLength(4);
    expect(PARTNER_ROLE_TYPES).toEqual(["supplier", "customer", "both"]);

    expect(validateBaseUom("piece").ok).toBe(true);
    expect(validateBaseUom("pallet").ok).toBe(false);

    expect(validatePartnerRoleType("both").ok).toBe(true);
    expect(validatePartnerRoleType("carrier").ok).toBe(false);

    expect(validatePackagingMultiplier(2).ok).toBe(true);
    expect(validatePackagingMultiplier(1).ok).toBe(false);
    expect(validatePackagingMultiplier(2.5).ok).toBe(false);

    expect(validateSkuExpiryPolicy(false, true).ok).toBe(false);
    expect(validateSkuExpiryPolicy(true, true).ok).toBe(true);

    const otherBlank = validateBatchHoldReasonNote("other", "   ");
    expect(otherBlank.ok).toBe(false);
    if (!otherBlank.ok) {
      expect(otherBlank.error.details?.reason).toBe(
        CATALOG_ERROR_REASONS.OTHER_REASON_NOTE_REQUIRED,
      );
    }

    expect(CUSTOM_WAREHOUSE_ACTIVE_SKU_LIMIT).toBe(200);
    expect(SANDBOX_WAREHOUSE_ACTIVE_SKU_LIMIT).toBe(500);
    expect(resolveActiveSkuCap(false)).toBe(200);
    expect(resolveActiveSkuCap(true)).toBe(500);

    const quotaErr = createSkuQuotaExceededError({ isSandbox: false, activeSkuCount: 200 });
    expect(quotaErr.code).toBe("QUOTA_EXCEEDED");
    expect(quotaErr.details?.reason).toBe(CATALOG_ERROR_REASONS.CUSTOM_SKU_QUOTA_EXCEEDED);

    expect(canReadCatalog("picker")).toBe(true);
    expect(canReadCatalog("wms_operator")).toBe(true);
    expect(canWriteCatalog("wms_operator")).toBe(true);
    expect(canWriteCatalog("warehouse_manager")).toBe(false);
    expect(canManageBatchHold("warehouse_manager")).toBe(true);
    expect(canManageBatchHold("wms_operator")).toBe(false);
  });
});
