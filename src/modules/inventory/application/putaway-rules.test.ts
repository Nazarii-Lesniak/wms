import { describe, expect, it } from "vitest";
import { ok } from "@/shared/errors";
import { INVENTORY_ERROR_REASONS } from "../domain";
import type { InventoryAppPorts, PutawayRuleRecord } from "./ports";
import {
  createPutawayRuleUseCase,
  deletePutawayRuleUseCase,
  updatePutawayRuleUseCase,
} from "./putaway-rules-use-cases";

function makeTestPorts(overrides?: {
  activeRole?: string;
  rateAllowed?: boolean;
  binStorageMode?: "static" | "dynamic";
  binActive?: boolean;
  zoneType?: "storage" | "receiving" | "quarantine";
  existingStaticRule?: PutawayRuleRecord | null;
  hasRefs?: boolean;
}): { ports: InventoryAppPorts; rules: PutawayRuleRecord[] } {
  const rules: PutawayRuleRecord[] = [];
  const existingRule: PutawayRuleRecord = {
    id: "rule-1",
    warehouseId: "wh-1",
    ruleKind: "static_bin",
    staticBinId: "bin-1",
    skuId: "sku-1",
    skuCategoryId: null,
    targetZoneId: null,
    minTierLevel: null,
    maxTierLevel: null,
    allowMixedSku: false,
    allowMixedBatch: true,
    priorityRank: 1,
    isActive: true,
    createdAt: new Date("2026-12-14T00:00:00Z"),
    updatedAt: new Date("2026-12-14T00:00:00Z"),
  };
  rules.push(existingRule);

  const ports: InventoryAppPorts = {
    generateId: () => "rule-new",
    now: () => new Date("2026-12-14T12:00:00Z"),
    runInTransaction: async (work) => work({}),
    requireWarehouseMember: async () =>
      ok({
        warehouseId: "wh-1",
        activeRole: overrides?.activeRole ?? "system_administrator",
        isSandbox: false,
        timezone: "Europe/Kyiv",
      }),
    lockWarehouseForUpdate: async () => ({
      id: "wh-1",
      timezone: "Europe/Kyiv",
      isSandbox: false,
    }),
    writeRateLimit: {
      consumeWriteAttempt: async () => ({
        allowed: overrides?.rateAllowed ?? true,
        retryAfterSeconds: overrides?.rateAllowed === false ? 15 : 0,
        remainingAttempts: 59,
      }),
    },
    topology: {
      findZoneByIdInTx: async (_tx, _wh, zoneId) => ({
        id: zoneId,
        warehouseId: "wh-1",
        code: "Z1",
        displayName: "Zone 1",
        zoneType: overrides?.zoneType ?? "storage",
      }),
      findBinByIdInTx: async (_tx, _wh, binId) => ({
        id: binId,
        warehouseId: "wh-1",
        zoneId: "zone-1",
        zoneType: "storage",
        canonicalAddress: "STOR-01-01-1-A",
        tierLevel: 1,
        storageMode: overrides?.binStorageMode ?? "static",
        pickSequence: 1,
        maxWeightKg: 100,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
        isActive: overrides?.binActive ?? true,
        isFrozen: false,
      }),
      findBinByIdInTxForUpdate: async () => null,
    },
    catalog: {
      findSkuByIdInTx: async (_tx, _wh, skuId) => ({
        id: skuId,
        warehouseId: "wh-1",
        categoryId: "cat-1",
        skuCode: "SKU-1",
        name: "SKU 1",
        baseUom: "piece",
        weightKg: 1,
        lengthCm: 10,
        widthCm: 10,
        heightCm: 10,
        trackBatches: false,
        requiresExpiry: false,
        isActive: true,
      }),
      findCategoryByIdInTx: async (_tx, _wh, categoryId) => ({
        id: categoryId,
        warehouseId: "wh-1",
        name: "Cat 1",
        isActive: true,
      }),
      findPackagingByIdInTx: async () => null,
      findBatchByIdInTx: async () => null,
    },
    putawayRules: {
      findByIdInTxForUpdate: async (_tx, _wh, ruleId) => rules.find((r) => r.id === ruleId) ?? null,
      findActiveStaticRuleForBinInTx: async () => overrides?.existingStaticRule ?? null,
      hasActiveStaticRuleForBinAndSkuInTx: async () => false,
      listActiveForCascadeInTx: async () => rules,
      hasLedgerOrExpectedReferencesInTx: async () => overrides?.hasRefs ?? false,
      insertRule: async (_tx, input) => {
        const created: PutawayRuleRecord = {
          ...input,
          isActive: true,
          createdAt: new Date("2026-12-14T12:00:00Z"),
          updatedAt: new Date("2026-12-14T12:00:00Z"),
        };
        rules.push(created);
        return created;
      },
      updateRule: async (_tx, _wh, ruleId, patch) => {
        const idx = rules.findIndex((r) => r.id === ruleId);
        const current = rules[idx];
        if (!current) return null;
        const updated: PutawayRuleRecord = {
          ...current,
          ...patch,
          updatedAt: new Date("2026-12-14T12:05:00Z"),
        };
        rules[idx] = updated;
        return updated;
      },
      deleteRule: async (_tx, _wh, ruleId) => {
        const idx = rules.findIndex((r) => r.id === ruleId);
        if (idx === -1) return false;
        rules.splice(idx, 1);
        return true;
      },
    },
    stockQuants: {
      ensureAndLockQuantsInTx: async () => [],
      lockQuantByNaturalKeyIfExistsInTx: async () => null,
      updateQuantBalancesInTx: async () => {
        throw new Error("unused");
      },
      listFefoCandidatesInTxForUpdate: async () => [],
      listFefoCandidatesReadOnly: async () => [],
      listPutawayCandidateBinsInTx: async () => [],
      getBinLoadTotalsInTx: async () => ({ existingWeightKg: 0, hasUnweighedStock: false }),
    },
    stockLedger: {
      insertEntryInTx: async () => {
        throw new Error("unused");
      },
    },
    expectedCommitments: {
      insertCommitmentInTx: async () => {
        throw new Error("unused");
      },
      findByIdInTxForUpdate: async () => null,
      listActiveByBinInTxForUpdate: async () => [],
      updateCommitmentStatusInTx: async () => null,
      redirectCommitmentBinInTx: async () => null,
    },
    reservationRelocation: {
      relocateAllocatedStockInTx: async () => ({ ok: true, value: undefined }),
    },
  };

  return { ports, rules };
}

describe("T5: putaway rule CRUD and lifecycle use cases", () => {
  it("enforces System Administrator role and static-bin uniqueness", async () => {
    const denied = makeTestPorts({ activeRole: "picker" });
    const forbiddenResult = await createPutawayRuleUseCase(denied.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      ruleKind: "static_bin",
      staticBinId: "bin-2",
      skuId: "sku-1",
      skuCategoryId: null,
      targetZoneId: null,
      minTierLevel: null,
      maxTierLevel: null,
      allowMixedSku: false,
      allowMixedBatch: true,
      priorityRank: 1,
    });
    expect(forbiddenResult.ok).toBe(false);
    if (!forbiddenResult.ok) {
      expect(forbiddenResult.error.code).toBe("FORBIDDEN");
    }

    const dup = makeTestPorts({
      existingStaticRule: {
        id: "rule-existing",
        warehouseId: "wh-1",
        ruleKind: "static_bin",
        staticBinId: "bin-2",
        skuId: "sku-9",
        skuCategoryId: null,
        targetZoneId: null,
        minTierLevel: null,
        maxTierLevel: null,
        allowMixedSku: false,
        allowMixedBatch: true,
        priorityRank: 1,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    });
    const dupResult = await createPutawayRuleUseCase(dup.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      ruleKind: "static_bin",
      staticBinId: "bin-2",
      skuId: "sku-1",
      skuCategoryId: null,
      targetZoneId: null,
      minTierLevel: null,
      maxTierLevel: null,
      allowMixedSku: false,
      allowMixedBatch: true,
      priorityRank: 1,
    });
    expect(dupResult.ok).toBe(false);
    if (!dupResult.ok) {
      expect(dupResult.error.code).toBe("CONFLICT");
      expect(dupResult.error.details?.reason).toBe(
        INVENTORY_ERROR_REASONS.STATIC_BIN_ALREADY_BOUND,
      );
    }
  });

  it("blocks non-Storage target zone on dynamic rule and blocks hard delete of referenced rule", async () => {
    const badZone = makeTestPorts({ zoneType: "receiving" });
    const zoneResult = await createPutawayRuleUseCase(badZone.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      ruleKind: "dynamic",
      staticBinId: null,
      skuId: null,
      skuCategoryId: "cat-1",
      targetZoneId: "zone-rec",
      minTierLevel: 1,
      maxTierLevel: 2,
      allowMixedSku: true,
      allowMixedBatch: true,
      priorityRank: 5,
    });
    expect(zoneResult.ok).toBe(false);
    if (!zoneResult.ok) {
      expect(zoneResult.error.code).toBe("VALIDATION_ERROR");
      expect(zoneResult.error.details?.reason).toBe(
        INVENTORY_ERROR_REASONS.PUTAWAY_RULE_TARGET_ZONE_MUST_BE_STORAGE,
      );
    }

    const referenced = makeTestPorts({ hasRefs: true });
    const deleteResult = await deletePutawayRuleUseCase(referenced.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      ruleId: "rule-1",
    });
    expect(deleteResult.ok).toBe(false);
    if (!deleteResult.ok) {
      expect(deleteResult.error.code).toBe("CONFLICT");
      expect(deleteResult.error.details?.reason).toBe(
        INVENTORY_ERROR_REASONS.PUTAWAY_RULE_REFERENCED,
      );
    }

    // Soft deactivation succeeds even when referenced
    const callOrder: string[] = [];
    const origLockWarehouse = referenced.ports.lockWarehouseForUpdate;
    const origFindById = referenced.ports.putawayRules.findByIdInTxForUpdate;
    referenced.ports.lockWarehouseForUpdate = async (tx, whId) => {
      callOrder.push(`warehouse:${whId}`);
      return origLockWarehouse(tx, whId);
    };
    referenced.ports.putawayRules.findByIdInTxForUpdate = async (tx, whId, rId) => {
      callOrder.push(`rule:${rId}`);
      return origFindById(tx, whId, rId);
    };

    const deactivateResult = await updatePutawayRuleUseCase(referenced.ports, {
      warehouseId: "wh-1",
      actorUserId: "user-1",
      ruleId: "rule-1",
      isActive: false,
    });
    expect(deactivateResult.ok).toBe(true);
    expect(callOrder).toEqual(["warehouse:wh-1", "rule:rule-1"]);
    if (deactivateResult.ok) {
      expect(deactivateResult.value.isActive).toBe(false);
    }
  });
});
