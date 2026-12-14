import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  buildSkuDirectoryCursorCondition,
  CategoryRepository,
  escapeLikePattern,
  PackagingRepository,
  parseNullableMetricNumber,
  SkuRepository,
} from "./index";

describe("T6: catalog category, SKU, barcode registry, and packaging repositories", () => {
  it("exports CategoryRepository, SkuRepository, and PackagingRepository with expected transactional methods", () => {
    expect(CategoryRepository).toBeDefined();
    expect(SkuRepository).toBeDefined();
    expect(PackagingRepository).toBeDefined();

    const categoryMethods = Object.getOwnPropertyNames(CategoryRepository.prototype);
    expect(categoryMethods).toContain("findByIdInTxForUpdate");
    expect(categoryMethods).toContain("countSkusInCategoryInTx");

    const skuMethods = Object.getOwnPropertyNames(SkuRepository.prototype);
    expect(skuMethods).toContain("findByIdInTxForUpdate");
    expect(skuMethods).toContain("countActiveSkusInTx");
    expect(skuMethods).toContain("syncSkuBarcodeInTx");

    const packagingMethods = Object.getOwnPropertyNames(PackagingRepository.prototype);
    expect(packagingMethods).toContain("findByIdInTxForUpdate");
    expect(packagingMethods).toContain("syncPackagingBarcodeInTx");
  });

  it("escapes LIKE wildcards and parses nullable numeric metrics safely", () => {
    expect(escapeLikePattern("100%_test\\sku")).toBe("100\\%\\_test\\\\sku");
    expect(parseNullableMetricNumber("12.50")).toBe(12.5);
    expect(parseNullableMetricNumber(null)).toBeNull();
    expect(parseNullableMetricNumber(undefined)).toBeNull();
  });

  it("compiles deterministic keyset cursor SQL for SKU directory pagination", () => {
    const dialect = new PgDialect();
    const condition = buildSkuDirectoryCursorCondition({
      skuCode: "SKU-001",
      id: "0194f0b0-0000-7000-8000-000000000001",
    });
    const compiled = dialect.sqlToQuery(condition);
    expect(compiled.sql).toContain("sku_code");
    expect(compiled.params).toEqual(["SKU-001", "SKU-001", "0194f0b0-0000-7000-8000-000000000001"]);
  });
});
