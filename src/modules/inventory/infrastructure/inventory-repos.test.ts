import { readFileSync } from "node:fs";
import path from "node:path";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import {
  buildBoundaryTotalsFromRows,
  buildCanonicalStockQuantLockSql,
  ExpectedCommitmentRepository,
  PutawayRuleRepository,
  StockLedgerRepository,
  StockQuantRepository,
} from "./index";

describe("T3: inventory Drizzle repositories", () => {
  it("exports core repositories with required transactional methods and append-only ledger", () => {
    const putawayMethods = Object.getOwnPropertyNames(PutawayRuleRepository.prototype);
    expect(putawayMethods).toContain("findByIdInTxForUpdate");
    expect(putawayMethods).toContain("hasLedgerOrExpectedReferencesInTx");
    expect(putawayMethods).toContain("listActiveForCascadeInTx");
    expect(putawayMethods).toContain("insertRule");
    expect(putawayMethods).toContain("updateRule");
    expect(putawayMethods).toContain("deleteRule");

    const quantMethods = Object.getOwnPropertyNames(StockQuantRepository.prototype);
    expect(quantMethods).toContain("ensureAndLockQuantsInTx");
    expect(quantMethods).toContain("listFefoCandidatesInTxForUpdate");
    expect(quantMethods).toContain("listBinOccupancySummariesInTx");
    expect(quantMethods).toContain("updateQuantBalancesInTx");

    const ledgerMethods = Object.getOwnPropertyNames(StockLedgerRepository.prototype);
    expect(ledgerMethods).toContain("insertEntryInTx");
    expect(ledgerMethods).toContain("computeBoundaryTotalsInTx");
    expect(ledgerMethods).not.toContain("updateEntry");
    expect(ledgerMethods).not.toContain("deleteEntry");

    const expectedMethods = Object.getOwnPropertyNames(ExpectedCommitmentRepository.prototype);
    expect(expectedMethods).toContain("insertCommitmentInTx");
    expect(expectedMethods).toContain("findByIdInTxForUpdate");
    expect(expectedMethods).toContain("listActiveByBinInTxForUpdate");
    expect(expectedMethods).toContain("updateCommitmentStatusInTx");
    expect(expectedMethods).toContain("redirectCommitmentBinInTx");
  });

  it("compiles canonical stock_quants FOR UPDATE SQL in ascending lock-key order with NULLS FIRST", () => {
    const dialect = new PgDialect();
    const query = buildCanonicalStockQuantLockSql({
      warehouseId: "01940000-0000-7000-8000-000000000001",
      keys: [
        {
          locationId: "01940000-0000-7000-8000-000000000202",
          locationType: "bin",
          skuId: "01940000-0000-7000-8000-000000000301",
          batchId: "01940000-0000-7000-8000-000000000401",
          qualityStatus: "good",
        },
        {
          locationId: "01940000-0000-7000-8000-000000000201",
          locationType: "bin",
          skuId: "01940000-0000-7000-8000-000000000301",
          batchId: null,
          qualityStatus: "good",
        },
      ],
    });
    const compiled = dialect.sqlToQuery(query);
    expect(compiled.sql).toContain(
      "ORDER BY location_id ASC, location_type ASC, sku_id ASC, batch_id ASC NULLS FIRST, quality_status ASC FOR UPDATE",
    );
    expect(compiled.params[0]).toBe("01940000-0000-7000-8000-000000000001");
  });

  it("computes signed zero-sum boundary totals across external_supplier, shipped, and lost_and_found", () => {
    const totals = buildBoundaryTotalsFromRows([
      {
        fromLocationType: "external_supplier",
        toLocationType: "bin",
        totalQuantity: 25,
      },
      {
        fromLocationType: "bin",
        toLocationType: "lost_and_found",
        totalQuantity: 3,
      },
      {
        fromLocationType: "lost_and_found",
        toLocationType: "bin",
        totalQuantity: 5,
      },
      {
        fromLocationType: "cart_user",
        toLocationType: "shipped",
        totalQuantity: 10,
      },
    ]);

    expect(totals).toEqual({
      externalSupplierNet: 25,
      lostAndFoundNet: 2,
      shippedNet: -10,
      netBoundaryOffset: 17,
    });
  });

  it("checks expected_commitments in inspectBinOccupancy and inspectBatchUsage", async () => {
    const adapterSource = readFileSync(
      path.join(import.meta.dirname, "cross-module-adapters.ts"),
      "utf8",
    );
    expect(adapterSource).toContain("expectedCommitments.binId");
    expect(adapterSource).toContain("expectedCommitments.batchId");
  });
});
