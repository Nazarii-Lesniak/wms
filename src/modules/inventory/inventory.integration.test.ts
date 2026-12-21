import "dotenv/config";
import { and, eq } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  createBatch,
  createSku,
  createSkuCategory,
  deactivateSku,
  deactivateSkuCategory,
  placeBatchHold,
  reactivateSkuCategory,
  updateSku,
} from "@/modules/catalog";
import {
  createBin,
  createZone,
  deleteBin,
  softFreezeBin,
  unblockBin,
  updateBin,
} from "@/modules/topology";
import {
  createCustomWarehouse,
  directAddWarehouseMember,
  switchActiveRole,
} from "@/modules/warehouses";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import {
  batches,
  batchHoldEvents,
  binFreezeEvents,
  bins,
  catalogBarcodes,
  expectedCommitments,
  inventoryWriteRateLimitEvents,
  partners,
  putawayRules,
  skuCategories,
  skuPackaging,
  skus,
  stockLedgerEntries,
  stockQuants,
  topologyBulkRateLimitEvents,
  uploadRateLimitEvents,
  users,
  warehouseMemberships,
  warehouses,
  zones,
} from "@/shared/db/schema";
import { withTransaction } from "@/shared/db/transaction";
import { generateUuidV7 } from "@/shared/ids";
import {
  allocateStockFefoFifo,
  allocateStockFefoFifoInTx,
  createLostAndFoundAdjustment,
  createManualStockMove,
  createPutawayRule,
  deletePutawayRule,
  INVENTORY_ERROR_REASONS,
  listPutawayRules,
  listStockLedgerEntries,
  listStockQuants,
  postVirtualLocationTransferInTx,
  registerInventoryCrossModuleProviders,
  releaseExpectedCommitmentInTx,
  releaseStockAllocationInTx,
  setReservationRelocationProvider,
  suggestAndCommitPutawayInTx,
  updatePutawayRule,
} from "./index";

const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)(
  "T15: inventory-ledger PostgreSQL 18 concurrency, rate limit, and cross-context lock integration",
  () => {
    const createdUserIds: string[] = [];
    const createdWarehouseIds: string[] = [];

    beforeAll(() => {
      registerInventoryCrossModuleProviders();
    });

    async function seedUser(label: string) {
      const database = getDatabase();
      const id = generateUuidV7();
      const suffix = id.slice(0, 8);
      await database.insert(users).values({
        id,
        email: `${label}-${suffix}@example.test`,
        emailVerified: true,
        username: `${label}_${suffix}`,
        displayName: `${label} ${suffix}`,
      });
      createdUserIds.push(id);
      return id;
    }

    async function seedInventoryWorkspace() {
      const ownerId = await seedUser("inv_owner");
      const operatorId = await seedUser("inv_operator");
      const pickerId = await seedUser("inv_picker");
      const supervisorId = await seedUser("inv_supervisor");
      const outsiderId = await seedUser("inv_outsider");

      const warehouseResult = await createCustomWarehouse(ownerId, {
        name: `Inventory Integration WH ${ownerId.slice(0, 6)}`,
        address: "Kyiv",
        timezone: "Europe/Kyiv",
      });
      if (!warehouseResult.ok) {
        throw new Error(`Failed to seed warehouse: ${warehouseResult.error.message}`);
      }
      const warehouseId = warehouseResult.value.id;
      createdWarehouseIds.push(warehouseId);

      const database = getDatabase();
      const operatorRow = await database
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, operatorId))
        .limit(1);
      const pickerRow = await database
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, pickerId))
        .limit(1);
      const supervisorRow = await database
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, supervisorId))
        .limit(1);

      await directAddWarehouseMember(ownerId, warehouseId, {
        identifier: operatorRow[0]?.email ?? "",
        grantedRoles: ["wms_operator"],
      });
      await switchActiveRole(operatorId, warehouseId, { targetRole: "wms_operator" });

      await directAddWarehouseMember(ownerId, warehouseId, {
        identifier: pickerRow[0]?.email ?? "",
        grantedRoles: ["picker"],
      });
      await switchActiveRole(pickerId, warehouseId, { targetRole: "picker" });

      await directAddWarehouseMember(ownerId, warehouseId, {
        identifier: supervisorRow[0]?.email ?? "",
        grantedRoles: ["warehouse_manager", "system_administrator"],
      });
      await switchActiveRole(supervisorId, warehouseId, { targetRole: "system_administrator" });

      const storageZoneResult = await createZone(supervisorId, warehouseId, {
        code: "STG",
        displayName: "Main Storage",
        zoneType: "storage",
      });
      if (!storageZoneResult.ok) {
        throw new Error("Failed to seed storage zone");
      }

      const quarantineZoneResult = await createZone(supervisorId, warehouseId, {
        code: "QRN",
        displayName: "Quarantine Zone",
        zoneType: "quarantine",
      });
      if (!quarantineZoneResult.ok) {
        throw new Error("Failed to seed quarantine zone");
      }

      const binAResult = await createBin(supervisorId, warehouseId, {
        zoneId: storageZoneResult.value.id,
        aisle: "01",
        rack: "01",
        tier: 1,
        slot: "A",
        storageMode: "dynamic",
        pickSequence: 10,
        maxWeightKg: 100,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
      });
      const binBResult = await createBin(supervisorId, warehouseId, {
        zoneId: storageZoneResult.value.id,
        aisle: "01",
        rack: "01",
        tier: 1,
        slot: "B",
        storageMode: "dynamic",
        pickSequence: 20,
        maxWeightKg: 100,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
      });
      const binStaticResult = await createBin(supervisorId, warehouseId, {
        zoneId: storageZoneResult.value.id,
        aisle: "01",
        rack: "02",
        tier: 1,
        slot: "S",
        storageMode: "static",
        pickSequence: 30,
        maxWeightKg: 100,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
      });
      const binQuarantineResult = await createBin(supervisorId, warehouseId, {
        zoneId: quarantineZoneResult.value.id,
        aisle: "01",
        rack: "01",
        tier: 1,
        slot: "Q",
        storageMode: "dynamic",
        pickSequence: null,
        maxWeightKg: 100,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
      });

      if (!binAResult.ok || !binBResult.ok || !binStaticResult.ok || !binQuarantineResult.ok) {
        throw new Error("Failed to seed bins");
      }

      await switchActiveRole(supervisorId, warehouseId, { targetRole: "warehouse_manager" });

      const categoryResult = await createSkuCategory(operatorId, warehouseId, {
        name: "Ambient Stock",
      });
      if (!categoryResult.ok) {
        throw new Error("Failed to seed SKU category");
      }

      const skuRegularResult = await createSku(operatorId, warehouseId, {
        categoryId: categoryResult.value.id,
        skuCode: "INV-REG-01",
        name: "Regular Test Item",
        baseUom: "piece",
        weightKg: 2.5,
        lengthCm: 20,
        widthCm: 15,
        heightCm: 10,
        trackBatches: false,
        requiresExpiry: false,
      });
      const skuBatchResult = await createSku(operatorId, warehouseId, {
        categoryId: categoryResult.value.id,
        skuCode: "INV-LOT-01",
        name: "Batch Tracked Item",
        baseUom: "piece",
        weightKg: 1,
        lengthCm: 10,
        widthCm: 10,
        heightCm: 10,
        trackBatches: true,
        requiresExpiry: true,
      });
      if (!skuRegularResult.ok || !skuBatchResult.ok) {
        throw new Error("Failed to seed SKUs");
      }

      const batchEarlyResult = await createBatch(operatorId, warehouseId, skuBatchResult.value.id, {
        batchNumber: "LOT-EARLY",
        manufacturedDate: "2026-10-01",
        expiryDate: "2027-01-15",
      });
      const batchLateResult = await createBatch(operatorId, warehouseId, skuBatchResult.value.id, {
        batchNumber: "LOT-LATE",
        manufacturedDate: "2026-11-01",
        expiryDate: "2027-06-30",
      });
      if (!batchEarlyResult.ok || !batchLateResult.ok) {
        throw new Error("Failed to seed batches");
      }

      return {
        ownerId,
        operatorId,
        pickerId,
        supervisorId,
        outsiderId,
        warehouseId,
        storageZoneId: storageZoneResult.value.id,
        quarantineZoneId: quarantineZoneResult.value.id,
        binA: binAResult.value,
        binB: binBResult.value,
        binStatic: binStaticResult.value,
        binQuarantine: binQuarantineResult.value,
        category: categoryResult.value,
        skuRegular: skuRegularResult.value,
        skuBatch: skuBatchResult.value,
        batchEarly: batchEarlyResult.value,
        batchLate: batchLateResult.value,
      };
    }

    afterEach(async () => {
      setReservationRelocationProvider({
        async relocateAllocatedStockInTx() {
          return { ok: true, value: undefined };
        },
      });
      const database = getDatabase();
      for (const warehouseId of createdWarehouseIds.splice(0)) {
        await database
          .delete(inventoryWriteRateLimitEvents)
          .where(eq(inventoryWriteRateLimitEvents.warehouseId, warehouseId));
        await database
          .delete(expectedCommitments)
          .where(eq(expectedCommitments.warehouseId, warehouseId));
        await database
          .delete(stockLedgerEntries)
          .where(eq(stockLedgerEntries.warehouseId, warehouseId));
        await database.delete(stockQuants).where(eq(stockQuants.warehouseId, warehouseId));
        await database.delete(putawayRules).where(eq(putawayRules.warehouseId, warehouseId));
        await database.delete(batchHoldEvents).where(eq(batchHoldEvents.warehouseId, warehouseId));
        await database.delete(batches).where(eq(batches.warehouseId, warehouseId));
        await database.delete(catalogBarcodes).where(eq(catalogBarcodes.warehouseId, warehouseId));
        await database.delete(skuPackaging).where(eq(skuPackaging.warehouseId, warehouseId));
        await database.delete(skus).where(eq(skus.warehouseId, warehouseId));
        await database.delete(skuCategories).where(eq(skuCategories.warehouseId, warehouseId));
        await database.delete(partners).where(eq(partners.warehouseId, warehouseId));
        await database.delete(binFreezeEvents).where(eq(binFreezeEvents.warehouseId, warehouseId));
        await database.delete(bins).where(eq(bins.warehouseId, warehouseId));
        await database.delete(zones).where(eq(zones.warehouseId, warehouseId));
        await database
          .delete(warehouseMemberships)
          .where(eq(warehouseMemberships.warehouseId, warehouseId));
        await database.delete(warehouses).where(eq(warehouses.id, warehouseId));
      }
      for (const userId of createdUserIds.splice(0)) {
        await database
          .delete(uploadRateLimitEvents)
          .where(eq(uploadRateLimitEvents.accountHolderId, userId));
        await database
          .delete(topologyBulkRateLimitEvents)
          .where(eq(topologyBulkRateLimitEvents.userId, userId));
        await database.delete(users).where(eq(users.id, userId));
      }
    });

    afterAll(async () => {
      await closeDatabase();
    });

    it("serializes reciprocal concurrent manual moves without PostgreSQL deadlocks and maintains zero-sum reconciliation (AC-04, AC-09a)", async () => {
      const { supervisorId, pickerId, operatorId, warehouseId, binA, binB, skuRegular } =
        await seedInventoryWorkspace();

      const seedA = await createLostAndFoundAdjustment(supervisorId, warehouseId, {
        binId: binA.id,
        skuId: skuRegular.id,
        batchId: null,
        qualityStatus: "good",
        quantityDelta: 20,
        reasonCode: "opening_balance",
        reasonExplanation: null,
      });
      const seedB = await createLostAndFoundAdjustment(supervisorId, warehouseId, {
        binId: binB.id,
        skuId: skuRegular.id,
        batchId: null,
        qualityStatus: "good",
        quantityDelta: 15,
        reasonCode: "opening_balance",
        reasonExplanation: null,
      });
      expect(seedA.ok).toBe(true);
      expect(seedB.ok).toBe(true);

      const moveResults = await Promise.all([
        ...Array.from({ length: 5 }, () =>
          createManualStockMove(pickerId, warehouseId, {
            sourceBinId: binA.id,
            destinationBinId: binB.id,
            skuId: skuRegular.id,
            batchId: null,
            qualityStatus: "good",
            quantity: 2,
          }),
        ),
        ...Array.from({ length: 5 }, () =>
          createManualStockMove(pickerId, warehouseId, {
            sourceBinId: binB.id,
            destinationBinId: binA.id,
            skuId: skuRegular.id,
            batchId: null,
            qualityStatus: "good",
            quantity: 1,
          }),
        ),
      ]);

      expect(moveResults.every((result) => result.ok)).toBe(true);

      const quantsResult = await listStockQuants(operatorId, warehouseId, { limit: 50 });
      expect(quantsResult.ok).toBe(true);
      if (!quantsResult.ok) return;

      const quantA = quantsResult.value.items.find((item) => item.locationId === binA.id);
      const quantB = quantsResult.value.items.find((item) => item.locationId === binB.id);
      expect(quantA?.quantityOnHand).toBe(15);
      expect(quantB?.quantityOnHand).toBe(20);
      expect(quantsResult.value.reconciliation.discrepancy).toBe(0);
    });

    it("serializes concurrent FEFO all-or-nothing allocations without double-allocation (AC-07, AC-09b)", async () => {
      const { supervisorId, operatorId, warehouseId, binA, binB, skuBatch, batchEarly, batchLate } =
        await seedInventoryWorkspace();

      await createLostAndFoundAdjustment(supervisorId, warehouseId, {
        binId: binA.id,
        skuId: skuBatch.id,
        batchId: batchEarly.id,
        qualityStatus: "good",
        quantityDelta: 6,
        reasonCode: "opening_balance",
        reasonExplanation: null,
      });
      await createLostAndFoundAdjustment(supervisorId, warehouseId, {
        binId: binB.id,
        skuId: skuBatch.id,
        batchId: batchLate.id,
        qualityStatus: "good",
        quantityDelta: 6,
        reasonCode: "opening_balance",
        reasonExplanation: null,
      });

      const allocations = await Promise.all(
        [1, 2, 3].map(() =>
          allocateStockFefoFifo(operatorId, warehouseId, {
            skuId: skuBatch.id,
            quantity: 5,
            mode: "all_or_nothing",
          }),
        ),
      );

      const successes = allocations.filter((attempt) => attempt.ok);
      const shortfalls = allocations.filter(
        (attempt) =>
          !attempt.ok &&
          attempt.error.details?.reason === INVENTORY_ERROR_REASONS.INSUFFICIENT_ELIGIBLE_STOCK,
      );
      expect(successes).toHaveLength(2);
      expect(shortfalls).toHaveLength(1);

      const quantsResult = await listStockQuants(operatorId, warehouseId, {
        skuId: skuBatch.id,
        limit: 50,
      });
      expect(quantsResult.ok).toBe(true);
      if (!quantsResult.ok) return;

      const totalAllocated = quantsResult.value.items.reduce(
        (sum, item) => sum + item.quantityAllocated,
        0,
      );
      expect(totalAllocated).toBe(10);
      for (const quant of quantsResult.value.items) {
        expect(quant.quantityAllocated).toBeLessThanOrEqual(quant.quantityOnHand);
      }
      expect(quantsResult.value.reconciliation.discrepancy).toBe(0);
    });

    it("serializes concurrent putaway capacity commitments and marks expected commitments unplaced on Soft Freeze when no fallback bin exists (AC-06, AC-08, AC-09c)", async () => {
      const { supervisorId, operatorId, warehouseId, storageZoneId, binA, binB, skuRegular } =
        await seedInventoryWorkspace();

      await switchActiveRole(supervisorId, warehouseId, { targetRole: "system_administrator" });
      await updateBin(supervisorId, warehouseId, binA.id, {
        storageMode: "dynamic",
        pickSequence: 10,
        maxWeightKg: 5,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
      });

      const ruleResult = await createPutawayRule(supervisorId, warehouseId, {
        ruleKind: "dynamic",
        staticBinId: null,
        skuId: skuRegular.id,
        skuCategoryId: null,
        targetZoneId: storageZoneId,
        minTierLevel: 1,
        maxTierLevel: 1,
        allowMixedSku: true,
        allowMixedBatch: true,
        priorityRank: 1,
      });
      expect(ruleResult.ok).toBe(true);

      await switchActiveRole(supervisorId, warehouseId, { targetRole: "warehouse_manager" });
      const freezeResultB = await softFreezeBin(supervisorId, warehouseId, binB.id, {
        reasonCode: "blocked_access_maintenance",
      });
      expect(freezeResultB.ok).toBe(true);

      const commits = await Promise.all(
        [1, 2, 3].map((index) =>
          withTransaction((transaction) =>
            suggestAndCommitPutawayInTx(transaction, {
              warehouseId,
              actorUserId: operatorId,
              skuId: skuRegular.id,
              batchId: null,
              qualityStatus: "good",
              quantity: 1,
              commitExpected: true,
              sourceReference: `ASN-RACE-${index}`,
            }),
          ),
        ),
      );

      expect(commits.filter((commit) => commit.ok)).toHaveLength(2);
      expect(
        commits.filter(
          (commit) =>
            !commit.ok &&
            commit.error.details?.reason === INVENTORY_ERROR_REASONS.NO_ELIGIBLE_PUTAWAY_BIN,
        ),
      ).toHaveLength(1);

      await switchActiveRole(supervisorId, warehouseId, { targetRole: "warehouse_manager" });
      const freezeResult = await softFreezeBin(supervisorId, warehouseId, binA.id, {
        reasonCode: "inventory_discrepancy_cycle_count",
      });
      expect(freezeResult.ok).toBe(true);

      const database = getDatabase();
      const unplacedRows = await database
        .select()
        .from(expectedCommitments)
        .where(
          and(
            eq(expectedCommitments.warehouseId, warehouseId),
            eq(expectedCommitments.isUnplaced, true),
          ),
        );
      expect(unplacedRows.length).toBeGreaterThanOrEqual(1);

      const quantsResult = await listStockQuants(operatorId, warehouseId, { limit: 50 });
      expect(quantsResult.ok).toBe(true);
      if (quantsResult.ok) {
        expect(quantsResult.value.unplacedCommitmentsCount).toBeGreaterThanOrEqual(1);
      }
    });

    it("enforces 60/min external write rate limiting while keeping internal *InTx primitives unthrottled (AC-13)", async () => {
      const { supervisorId, operatorId, warehouseId, binA, binB, skuRegular } =
        await seedInventoryWorkspace();

      for (let attempt = 1; attempt <= 60; attempt += 1) {
        const result = await createLostAndFoundAdjustment(supervisorId, warehouseId, {
          binId: binA.id,
          skuId: skuRegular.id,
          batchId: null,
          qualityStatus: "good",
          quantityDelta: 1,
          reasonCode: "found_stock",
          reasonExplanation: null,
        });
        expect(result.ok).toBe(true);
      }

      const throttledResult = await createLostAndFoundAdjustment(supervisorId, warehouseId, {
        binId: binA.id,
        skuId: skuRegular.id,
        batchId: null,
        qualityStatus: "good",
        quantityDelta: 1,
        reasonCode: "found_stock",
        reasonExplanation: null,
      });
      expect(throttledResult.ok).toBe(false);
      if (!throttledResult.ok) {
        expect(throttledResult.error.code).toBe("RATE_LIMITED");
        expect(throttledResult.error.details?.reason).toBe(INVENTORY_ERROR_REASONS.RATE_LIMITED);
      }

      const inTxOutcome = await withTransaction(async (transaction) => {
        const transferResult = await postVirtualLocationTransferInTx(transaction, {
          warehouseId,
          actorUserId: operatorId,
          skuId: skuRegular.id,
          batchId: null,
          qualityStatus: "good",
          quantity: 5,
          fromLocationType: "external_supplier",
          fromLocationId: null,
          toLocationType: "bin",
          toLocationId: binB.id,
          movementKind: "receipt",
          operationReference: "ASN-INTERNAL-1",
        });
        if (!transferResult.ok) return transferResult;

        const allocateResult = await allocateStockFefoFifoInTx(transaction, {
          warehouseId,
          skuId: skuRegular.id,
          quantity: 3,
          mode: "all_or_nothing",
        });
        if (!allocateResult.ok) return allocateResult;

        const releaseResult = await releaseStockAllocationInTx(transaction, {
          warehouseId,
          slices: allocateResult.value.slices,
        });
        if (!releaseResult.ok) return releaseResult;

        const commitResult = await suggestAndCommitPutawayInTx(transaction, {
          warehouseId,
          actorUserId: operatorId,
          skuId: skuRegular.id,
          batchId: null,
          qualityStatus: "good",
          quantity: 1,
          commitExpected: true,
          sourceReference: "ASN-INTERNAL-PUTAWAY",
        });
        if (!commitResult.ok || !commitResult.value.expectedCommitmentId) {
          return commitResult;
        }

        return releaseExpectedCommitmentInTx(transaction, {
          warehouseId,
          commitmentId: commitResult.value.expectedCommitmentId,
        });
      });

      if (!inTxOutcome.ok) {
        throw new Error(`inTxOutcome failed: ${JSON.stringify(inTxOutcome.error)}`);
      }
      expect(inTxOutcome.ok).toBe(true);
    });

    it("enforces Topology/Catalog live occupancy & metric guards, ReservationRelocationPort hooks, and tenant isolation (AC-05, AC-12)", async () => {
      const {
        supervisorId,
        operatorId,
        pickerId,
        outsiderId,
        warehouseId,
        binA,
        binB,
        skuRegular,
        skuBatch,
        batchEarly,
      } = await seedInventoryWorkspace();

      const relocatedCalls: Array<{
        readonly warehouseId: string;
        readonly sourceBinId: string;
        readonly destinationBinId: string;
        readonly quantityMoved: number;
      }> = [];
      setReservationRelocationProvider({
        async relocateAllocatedStockInTx(_transaction, payload) {
          relocatedCalls.push({
            warehouseId: payload.warehouseId,
            sourceBinId: payload.sourceBinId,
            destinationBinId: payload.destinationBinId,
            quantityMoved: payload.relocatedQuantity,
          });
          return { ok: true, value: undefined };
        },
      });

      await createLostAndFoundAdjustment(supervisorId, warehouseId, {
        binId: binA.id,
        skuId: skuRegular.id,
        batchId: null,
        qualityStatus: "good",
        quantityDelta: 5,
        reasonCode: "opening_balance",
        reasonExplanation: null,
      });

      // Cross-context Topology guards while stock exists in binA.
      await switchActiveRole(supervisorId, warehouseId, { targetRole: "system_administrator" });
      const binDeleteBlocked = await deleteBin(supervisorId, warehouseId, binA.id);
      expect(binDeleteBlocked.ok).toBe(false);

      const shrinkWeightBlocked = await updateBin(supervisorId, warehouseId, binA.id, {
        storageMode: "dynamic",
        pickSequence: 10,
        maxWeightKg: 10,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
      });
      expect(shrinkWeightBlocked.ok).toBe(false);

      // Cross-context Catalog guards while stock exists for skuRegular.
      const deactivateSkuBlocked = await deactivateSku(operatorId, warehouseId, skuRegular.id);
      expect(deactivateSkuBlocked.ok).toBe(false);

      const clearWeightBlocked = await updateSku(operatorId, warehouseId, skuRegular.id, {
        categoryId: skuRegular.categoryId,
        name: skuRegular.name,
        baseUom: skuRegular.baseUom,
        weightKg: null,
        lengthCm: skuRegular.lengthCm,
        widthCm: skuRegular.widthCm,
        heightCm: skuRegular.heightCm,
        trackBatches: false,
        requiresExpiry: false,
      });
      expect(clearWeightBlocked.ok).toBe(false);

      // Allocate 2 units on binA and move 4 units so 1 allocated unit spills over and invokes relocation hook.
      const preAllocate = await allocateStockFefoFifo(operatorId, warehouseId, {
        skuId: skuRegular.id,
        quantity: 2,
        mode: "all_or_nothing",
      });
      expect(preAllocate.ok).toBe(true);

      const moveOk = await createManualStockMove(pickerId, warehouseId, {
        sourceBinId: binA.id,
        destinationBinId: binB.id,
        skuId: skuRegular.id,
        batchId: null,
        qualityStatus: "good",
        quantity: 4,
      });
      expect(moveOk.ok).toBe(true);
      expect(relocatedCalls).toHaveLength(1);
      expect(relocatedCalls[0]?.quantityMoved).toBe(1);

      // Batch Hold blocks positive physical allocation/putaway until lifted.
      await switchActiveRole(supervisorId, warehouseId, { targetRole: "warehouse_manager" });
      await createLostAndFoundAdjustment(supervisorId, warehouseId, {
        binId: binA.id,
        skuId: skuBatch.id,
        batchId: batchEarly.id,
        qualityStatus: "good",
        quantityDelta: 3,
        reasonCode: "opening_balance",
        reasonExplanation: null,
      });
      await placeBatchHold(supervisorId, warehouseId, batchEarly.id, {
        reasonCode: "quality_contamination_hold",
        note: "Integration hold check",
      });

      const heldAlloc = await allocateStockFefoFifo(operatorId, warehouseId, {
        skuId: skuBatch.id,
        quantity: 1,
        mode: "all_or_nothing",
      });
      expect(heldAlloc.ok).toBe(false);

      // Hide-existence boundary for non-member user.
      const outsiderRead = await listStockQuants(outsiderId, warehouseId, { limit: 20 });
      expect(outsiderRead.ok).toBe(false);
      if (!outsiderRead.ok) {
        expect(outsiderRead.error.code).toBe("NOT_FOUND");
      }
    });

    it("executes PG 18 Soft Freeze fallback redirect, pick/putback/dispatch virtual transfers, keyset after/before pagination, and AC-12 category/bin mode guards", async () => {
      const {
        supervisorId,
        operatorId,
        pickerId,
        warehouseId,
        storageZoneId,
        binA,
        binB,
        binStatic,
        category,
        skuRegular,
      } = await seedInventoryWorkspace();

      // 1. Static rule creation + AC-12 updateBin mode-flip & duplicate static-bin conflict
      await switchActiveRole(supervisorId, warehouseId, { targetRole: "system_administrator" });
      const staticRule = await createPutawayRule(supervisorId, warehouseId, {
        ruleKind: "static_bin",
        staticBinId: binStatic.id,
        skuId: skuRegular.id,
        skuCategoryId: null,
        targetZoneId: null,
        minTierLevel: null,
        maxTierLevel: null,
        allowMixedSku: false,
        allowMixedBatch: true,
        priorityRank: 1,
      });
      expect(staticRule.ok).toBe(true);

      const dupStaticRule = await createPutawayRule(supervisorId, warehouseId, {
        ruleKind: "static_bin",
        staticBinId: binStatic.id,
        skuId: skuRegular.id,
        skuCategoryId: null,
        targetZoneId: null,
        minTierLevel: null,
        maxTierLevel: null,
        allowMixedSku: false,
        allowMixedBatch: true,
        priorityRank: 2,
      });
      expect(dupStaticRule.ok).toBe(false);

      const modeFlipBlocked = await updateBin(supervisorId, warehouseId, binStatic.id, {
        storageMode: "dynamic",
        pickSequence: 10,
        maxWeightKg: 50,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
      });
      expect(modeFlipBlocked.ok).toBe(false);

      const categoryRule = await createPutawayRule(supervisorId, warehouseId, {
        ruleKind: "dynamic",
        staticBinId: null,
        skuId: null,
        skuCategoryId: category.id,
        targetZoneId: storageZoneId,
        minTierLevel: 1,
        maxTierLevel: 1,
        allowMixedSku: true,
        allowMixedBatch: true,
        priorityRank: 5,
      });
      expect(categoryRule.ok).toBe(true);

      // Category deactivation is blocked while referenced by rule, reactivation stays allowed.
      const catDeactivateBlocked = await deactivateSkuCategory(
        operatorId,
        warehouseId,
        category.id,
      );
      expect(catDeactivateBlocked.ok).toBe(false);
      const catReactivateAllowed = await reactivateSkuCategory(
        operatorId,
        warehouseId,
        category.id,
      );
      expect(catReactivateAllowed.ok).toBe(true);

      // Clean up category rule & deactivate staticRule before testing fallback redirect on dynamic binA -> binB.
      if (categoryRule.ok) {
        const deletedCatRule = await deletePutawayRule(
          supervisorId,
          warehouseId,
          categoryRule.value.id,
        );
        expect(deletedCatRule.ok).toBe(true);
      }
      if (staticRule.ok) {
        const deactivatedStatic = await updatePutawayRule(
          supervisorId,
          warehouseId,
          staticRule.value.id,
          { isActive: false },
        );
        expect(deactivatedStatic.ok).toBe(true);
      }

      // 2. Soft Freeze fallback redirect (binA -> binB)
      await switchActiveRole(supervisorId, warehouseId, { targetRole: "warehouse_manager" });
      const commitRes = await withTransaction((tx) =>
        suggestAndCommitPutawayInTx(tx, {
          warehouseId,
          actorUserId: operatorId,
          skuId: skuRegular.id,
          batchId: null,
          qualityStatus: "good",
          quantity: 3,
          commitExpected: true,
          sourceReference: "ASN-FALLBACK-1",
        }),
      );
      expect(commitRes.ok).toBe(true);
      if (!commitRes.ok) {
        throw new Error("Expected suggestAndCommitPutawayInTx to succeed");
      }
      expect(commitRes.value.targetBinId).toBe(binA.id);

      const freezeA = await softFreezeBin(supervisorId, warehouseId, binA.id, {
        reasonCode: "blocked_access_maintenance",
      });
      expect(freezeA.ok).toBe(true);
      const redirectedRows = await getDatabase()
        .select()
        .from(expectedCommitments)
        .where(eq(expectedCommitments.id, commitRes.value.expectedCommitmentId ?? ""));
      expect(redirectedRows[0]?.binId).toBe(binB.id);
      expect(redirectedRows[0]?.isUnplaced).toBe(false);
      const unblockA = await unblockBin(supervisorId, warehouseId, binA.id, {
        reasonCode: "issue_resolved_repaired",
      });
      expect(unblockA.ok).toBe(true);

      // 3. Pick -> putback -> dispatch virtual transfers + zero-sum reconciliation + locationId/cursor query pagination
      const adj = await createLostAndFoundAdjustment(supervisorId, warehouseId, {
        binId: binB.id,
        skuId: skuRegular.id,
        batchId: null,
        qualityStatus: "good",
        quantityDelta: 10,
        reasonCode: "opening_balance",
        reasonExplanation: null,
      });
      expect(adj.ok).toBe(true);

      const virtualFlow = await withTransaction(async (tx) => {
        const pickRes = await postVirtualLocationTransferInTx(tx, {
          warehouseId,
          actorUserId: pickerId,
          skuId: skuRegular.id,
          batchId: null,
          qualityStatus: "good",
          quantity: 6,
          fromLocationType: "bin",
          fromLocationId: binB.id,
          toLocationType: "cart_user",
          toLocationId: pickerId,
          movementKind: "pick",
          operationReference: "TASK-PICK-1",
        });
        if (!pickRes.ok) return pickRes;

        const putbackRes = await postVirtualLocationTransferInTx(tx, {
          warehouseId,
          actorUserId: pickerId,
          skuId: skuRegular.id,
          batchId: null,
          qualityStatus: "good",
          quantity: 2,
          fromLocationType: "cart_user",
          fromLocationId: pickerId,
          toLocationType: "bin",
          toLocationId: binA.id,
          movementKind: "putback",
          operationReference: "TASK-PUTBACK-1",
        });
        if (!putbackRes.ok) return putbackRes;

        return postVirtualLocationTransferInTx(tx, {
          warehouseId,
          actorUserId: operatorId,
          skuId: skuRegular.id,
          batchId: null,
          qualityStatus: "good",
          quantity: 4,
          fromLocationType: "cart_user",
          fromLocationId: pickerId,
          toLocationType: "shipped",
          toLocationId: null,
          movementKind: "dispatch",
          operationReference: "SHIP-1",
        });
      });
      expect(virtualFlow.ok).toBe(true);

      const stockCheck = await listStockQuants(operatorId, warehouseId, { limit: 50 });
      expect(stockCheck.ok).toBe(true);
      if (stockCheck.ok) {
        expect(stockCheck.value.reconciliation.discrepancy).toBe(0);
      }

      const cartLedger = await listStockLedgerEntries(operatorId, warehouseId, {
        locationId: pickerId,
        locationType: "cart_user",
        limit: 10,
      });
      expect(cartLedger.ok).toBe(true);
      if (cartLedger.ok) {
        expect(cartLedger.value.items.length).toBeGreaterThanOrEqual(3);
      }

      const ledgerPage1 = await listStockLedgerEntries(operatorId, warehouseId, { limit: 2 });
      expect(ledgerPage1.ok).toBe(true);
      if (!ledgerPage1.ok) {
        throw new Error("Expected ledgerPage1 to succeed");
      }
      expect(ledgerPage1.value.nextCursor).toBeTruthy();
      const ledgerPage2 = await listStockLedgerEntries(operatorId, warehouseId, {
        after: ledgerPage1.value.nextCursor ?? undefined,
        limit: 2,
      });
      expect(ledgerPage2.ok).toBe(true);
      if (!ledgerPage2.ok) {
        throw new Error("Expected ledgerPage2 to succeed");
      }
      expect(ledgerPage2.value.prevCursor).toBeTruthy();
      const backToPage1 = await listStockLedgerEntries(operatorId, warehouseId, {
        before: ledgerPage2.value.prevCursor ?? undefined,
        limit: 2,
      });
      expect(backToPage1.ok).toBe(true);
      if (backToPage1.ok) {
        expect(backToPage1.value.items.map((item) => item.id)).toEqual(
          ledgerPage1.value.items.map((item) => item.id),
        );
      }

      // 4. listStockQuants & listPutawayRules filters + keyset cursor pagination
      const filteredQuants = await listStockQuants(operatorId, warehouseId, {
        zoneId: storageZoneId,
        qualityStatus: "good",
        unplacedOnly: false,
        search: skuRegular.skuCode,
        limit: 1,
      });
      expect(filteredQuants.ok).toBe(true);
      if (filteredQuants.ok) {
        expect(filteredQuants.value.items.length).toBeGreaterThanOrEqual(1);
      }

      await switchActiveRole(supervisorId, warehouseId, { targetRole: "system_administrator" });
      const ruleB = await createPutawayRule(supervisorId, warehouseId, {
        ruleKind: "dynamic",
        staticBinId: null,
        skuId: skuRegular.id,
        skuCategoryId: null,
        targetZoneId: storageZoneId,
        minTierLevel: 1,
        maxTierLevel: 2,
        allowMixedSku: true,
        allowMixedBatch: true,
        priorityRank: 20,
      });
      expect(ruleB.ok).toBe(true);

      const rulesPage1 = await listPutawayRules(operatorId, warehouseId, {
        limit: 1,
      });
      expect(rulesPage1.ok).toBe(true);
      if (rulesPage1.ok) {
        expect(rulesPage1.value.items.length).toBe(1);
        expect(rulesPage1.value.nextCursor).toBeTruthy();
        const rulesPage2 = await listPutawayRules(operatorId, warehouseId, {
          after: rulesPage1.value.nextCursor ?? undefined,
          limit: 1,
        });
        expect(rulesPage2.ok).toBe(true);
        if (rulesPage2.ok) {
          expect(rulesPage2.value.items.length).toBe(1);
          expect(rulesPage2.value.prevCursor).toBeTruthy();
          const backToRules1 = await listPutawayRules(operatorId, warehouseId, {
            before: rulesPage2.value.prevCursor ?? undefined,
            limit: 1,
          });
          expect(backToRules1.ok).toBe(true);
          if (backToRules1.ok) {
            expect(backToRules1.value.items[0]?.id).toBe(rulesPage1.value.items[0]?.id);
          }
        }
      }

      // 5. Direct PG 18 DB constraint rejections (CHECK + partial UNIQUE)
      await expect(
        getDatabase().insert(stockQuants).values({
          id: generateUuidV7(),
          warehouseId,
          locationType: "bin",
          locationId: binA.id,
          skuId: skuRegular.id,
          batchId: null,
          qualityStatus: "good",
          quantityOnHand: 2,
          quantityAllocated: 5,
          quantityExpected: 0,
          earliestReceiptAt: new Date(),
        }),
      ).rejects.toThrow();

      await expect(
        getDatabase().insert(stockLedgerEntries).values({
          id: generateUuidV7(),
          warehouseId,
          skuId: skuRegular.id,
          batchId: null,
          qualityStatus: "good",
          quantity: 0,
          fromLocationType: "external_supplier",
          fromLocationId: null,
          toLocationType: "bin",
          toLocationId: binB.id,
          movementKind: "receipt",
          reasonCode: null,
          reasonExplanation: null,
          putawayRuleId: null,
          operationReference: "BAD-ZERO",
          actorUserId: operatorId,
        }),
      ).rejects.toThrow();

      // 6. Promise.all concurrency: softFreezeBin vs suggestAndCommitPutawayInTx & static-bin reactivation race
      await switchActiveRole(supervisorId, warehouseId, { targetRole: "warehouse_manager" });
      const [concurrentFreeze, concurrentPutaway] = await Promise.all([
        softFreezeBin(supervisorId, warehouseId, binB.id, {
          reasonCode: "blocked_access_maintenance",
        }),
        withTransaction((tx) =>
          suggestAndCommitPutawayInTx(tx, {
            warehouseId,
            actorUserId: operatorId,
            skuId: skuRegular.id,
            batchId: null,
            qualityStatus: "good",
            quantity: 2,
            commitExpected: true,
            sourceReference: "ASN-RACE-1",
          }),
        ),
      ]);
      expect(concurrentFreeze.ok).toBe(true);
      expect(concurrentPutaway.ok).toBe(true);
      if (concurrentPutaway.ok) {
        expect(concurrentPutaway.value.targetBinId).toBe(binA.id);
      }

      await switchActiveRole(supervisorId, warehouseId, { targetRole: "system_administrator" });
      const secondStaticRule = await createPutawayRule(supervisorId, warehouseId, {
        ruleKind: "static_bin",
        staticBinId: binStatic.id,
        skuId: skuRegular.id,
        skuCategoryId: null,
        targetZoneId: null,
        minTierLevel: null,
        maxTierLevel: null,
        allowMixedSku: false,
        allowMixedBatch: true,
        priorityRank: 2,
      });
      expect(secondStaticRule.ok).toBe(true);
      if (secondStaticRule.ok) {
        await updatePutawayRule(supervisorId, warehouseId, secondStaticRule.value.id, {
          isActive: false,
        });
      }
      if (staticRule.ok && secondStaticRule.ok) {
        const [reactivateOne, reactivateTwo] = await Promise.all([
          updatePutawayRule(supervisorId, warehouseId, staticRule.value.id, { isActive: true }),
          updatePutawayRule(supervisorId, warehouseId, secondStaticRule.value.id, {
            isActive: true,
          }),
        ]);
        const succeeded = [reactivateOne.ok, reactivateTwo.ok].filter(Boolean);
        expect(succeeded.length).toBe(1);
      }
    });
  },
);
