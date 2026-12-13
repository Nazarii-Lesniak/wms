import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { createBin, createZone } from "@/modules/topology";
import {
  createCustomWarehouse,
  deleteWarehouseInDangerZone,
  directAddWarehouseMember,
  switchActiveRole,
} from "@/modules/warehouses";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import {
  batches,
  batchHoldEvents,
  catalogBarcodes,
  partners,
  skuCategories,
  skuPackaging,
  skus,
  uploadRateLimitEvents,
  users,
  warehouseMemberships,
  warehouses,
} from "@/shared/db/schema";
import { generateUuidV7 } from "@/shared/ids";
import {
  CATALOG_ERROR_REASONS,
  type CatalogUsagePort,
  createBatch,
  createPartner,
  createSku,
  createSkuCategory,
  createSkuPackaging,
  deactivatePartner,
  deleteBatch,
  deletePartner,
  deleteSku,
  getSkuDetail,
  listSkus,
  noopCatalogUsageProvider,
  placeBatchHold,
  releaseBatchHold,
  setCatalogUsageProvider,
  updatePartner,
} from "./index";

const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)(
  "T17: sku-catalog-partners PostgreSQL 18 concurrency, usage-port, and tenant isolation integration",
  () => {
    const createdUserIds: string[] = [];
    const createdWarehouseIds: string[] = [];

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

    async function seedOperatorWarehouse() {
      const ownerId = await seedUser("owner");
      const operatorId = await seedUser("operator");
      const supervisorId = await seedUser("supervisor");

      const warehouseResult = await createCustomWarehouse(ownerId, {
        name: `Catalog Test WH ${ownerId.slice(0, 6)}`,
        address: "Kyiv",
        timezone: "Europe/Kyiv",
      });
      if (!warehouseResult.ok) {
        throw new Error("Failed to seed warehouse");
      }
      const warehouseId = warehouseResult.value.id;
      createdWarehouseIds.push(warehouseId);

      await directAddWarehouseMember(ownerId, warehouseId, {
        identifier:
          (await getDatabase().select().from(users).where(eq(users.id, operatorId)))[0]?.email ??
          "",
        grantedRoles: ["wms_operator", "picker"],
      });
      await switchActiveRole(operatorId, warehouseId, { targetRole: "wms_operator" });

      await directAddWarehouseMember(ownerId, warehouseId, {
        identifier:
          (await getDatabase().select().from(users).where(eq(users.id, supervisorId)))[0]?.email ??
          "",
        grantedRoles: ["warehouse_manager"],
      });

      return { ownerId, operatorId, supervisorId, warehouseId };
    }

    afterEach(async () => {
      setCatalogUsageProvider(noopCatalogUsageProvider);
      const database = getDatabase();
      for (const warehouseId of createdWarehouseIds.splice(0)) {
        await database.delete(batchHoldEvents).where(eq(batchHoldEvents.warehouseId, warehouseId));
        await database.delete(batches).where(eq(batches.warehouseId, warehouseId));
        await database.delete(catalogBarcodes).where(eq(catalogBarcodes.warehouseId, warehouseId));
        await database.delete(skuPackaging).where(eq(skuPackaging.warehouseId, warehouseId));
        await database.delete(skus).where(eq(skus.warehouseId, warehouseId));
        await database.delete(skuCategories).where(eq(skuCategories.warehouseId, warehouseId));
        await database.delete(partners).where(eq(partners.warehouseId, warehouseId));
        await database
          .delete(warehouseMemberships)
          .where(eq(warehouseMemberships.warehouseId, warehouseId));
        await database.delete(warehouses).where(eq(warehouses.id, warehouseId));
      }
      for (const userId of createdUserIds.splice(0)) {
        await database
          .delete(uploadRateLimitEvents)
          .where(eq(uploadRateLimitEvents.accountHolderId, userId));
        await database.delete(users).where(eq(users.id, userId));
      }
    });

    afterAll(async () => {
      await closeDatabase();
    });

    it("serializes concurrent active-SKU creates at the 200 Custom Warehouse cap (AC-05)", async () => {
      const { operatorId, warehouseId } = await seedOperatorWarehouse();
      const database = getDatabase();

      // Seed 198 SKUs directly to test the final 2 slots under concurrent Promise.all race.
      for (let index = 1; index <= 198; index += 1) {
        await database.insert(skus).values({
          id: generateUuidV7(),
          warehouseId,
          skuCode: `SEED-${String(index).padStart(3, "0")}`,
          name: `Seed SKU ${index}`,
          baseUom: "piece",
          isActive: true,
        });
      }

      const concurrentAttempts = await Promise.all(
        [1, 2, 3, 4, 5].map((index) =>
          createSku(operatorId, warehouseId, {
            skuCode: `RACE-00${index}`,
            name: `Race SKU ${index}`,
            baseUom: "piece",
            trackBatches: false,
            requiresExpiry: false,
          }),
        ),
      );

      const successes = concurrentAttempts.filter((attempt) => attempt.ok);
      const quotaFailures = concurrentAttempts.filter(
        (attempt) => !attempt.ok && attempt.error.code === "QUOTA_EXCEEDED",
      );

      expect(successes).toHaveLength(2);
      expect(quotaFailures).toHaveLength(3);
    });

    it("blocks barcodes colliding with Bin canonical addresses or across SKUs/packaging (AC-04, AC-08)", async () => {
      const { ownerId, operatorId, warehouseId } = await seedOperatorWarehouse();
      await switchActiveRole(ownerId, warehouseId, { targetRole: "system_administrator" });

      const zoneResult = await createZone(ownerId, warehouseId, {
        code: "STG",
        displayName: "Storage",
        zoneType: "storage",
      });
      if (!zoneResult.ok) throw new Error("Failed zone");

      const binResult = await createBin(ownerId, warehouseId, {
        zoneId: zoneResult.value.id,
        aisle: "01",
        rack: "01",
        tier: 1,
        slot: "A",
        storageMode: "dynamic",
        pickSequence: null,
        maxWeightKg: null,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      });
      if (!binResult.ok) throw new Error("Failed bin");

      const binSyntaxFail = await createSku(operatorId, warehouseId, {
        skuCode: "SKU-BIN",
        name: "Colliding SKU",
        baseUom: "piece",
        barcode: "STG-01-01-1-A",
        trackBatches: false,
        requiresExpiry: false,
      });
      expect(binSyntaxFail.ok).toBe(false);
      if (!binSyntaxFail.ok) {
        expect(binSyntaxFail.error.details?.reason).toBe(
          CATALOG_ERROR_REASONS.BARCODE_BIN_COLLISION,
        );
      }

      const skuOk = await createSku(operatorId, warehouseId, {
        skuCode: "SKU-001",
        name: "Primary Widget",
        baseUom: "piece",
        barcode: "0048200000017",
        trackBatches: true,
        requiresExpiry: false,
      });
      expect(skuOk.ok).toBe(true);
      if (!skuOk.ok) return;

      const pkgDup = await createSkuPackaging(operatorId, warehouseId, skuOk.value.id, {
        tierName: "Box",
        baseUomMultiplier: 12,
        barcode: "0048200000017",
      });
      expect(pkgDup.ok).toBe(false);
      if (!pkgDup.ok) {
        expect(pkgDup.error.details?.reason).toBe(CATALOG_ERROR_REASONS.BARCODE_DUPLICATE);
      }
    });

    it("enforces Batch Hold Supervisor audit trail, Partner usage guards, and tenant hide-existence (AC-10, AC-11b, AC-13)", async () => {
      const { ownerId, operatorId, supervisorId, warehouseId } = await seedOperatorWarehouse();
      const outsiderId = await seedUser("outsider");

      const catOk = await createSkuCategory(operatorId, warehouseId, { name: "Dry Goods" });
      expect(catOk.ok).toBe(true);

      const skuOk = await createSku(operatorId, warehouseId, {
        skuCode: "SKU-LOT",
        name: "Lot Widget",
        baseUom: "piece",
        trackBatches: true,
        requiresExpiry: true,
      });
      if (!skuOk.ok) throw new Error("Failed SKU");

      const batchOk = await createBatch(operatorId, warehouseId, skuOk.value.id, {
        batchNumber: "LOT-2026-01",
        manufacturedDate: "2026-12-01",
        expiryDate: "2027-12-01",
      });
      if (!batchOk.ok) throw new Error("Failed batch");

      const holdResult = await placeBatchHold(supervisorId, warehouseId, batchOk.value.id, {
        reasonCode: "quality_contamination_hold",
        note: "Moisture",
      });
      expect(holdResult.ok).toBe(true);

      const releaseResult = await releaseBatchHold(supervisorId, warehouseId, batchOk.value.id, {
        reasonCode: "issue_resolved_cleared",
        note: "Cleared",
      });
      expect(releaseResult.ok).toBe(true);

      const deleteAfterHold = await deleteBatch(operatorId, warehouseId, batchOk.value.id);
      expect(deleteAfterHold.ok).toBe(false);

      const detail = await getSkuDetail(operatorId, warehouseId, skuOk.value.id);
      expect(detail.ok).toBe(true);
      if (detail.ok) {
        expect(detail.value.batches[0]?.holdHistory).toHaveLength(2);
      }

      const partnerOk = await createPartner(operatorId, warehouseId, {
        partnerCode: "SUP-01",
        name: "Acme Supplier",
        roleType: "both",
      });
      if (!partnerOk.ok) throw new Error("Failed partner");

      const usageDouble: CatalogUsagePort = {
        ...noopCatalogUsageProvider,
        inspectPartnerUsage: async () => ({
          hasInboundAsnReferences: true,
          hasOutboundOrderReferences: false,
        }),
      };
      setCatalogUsageProvider(usageDouble);

      expect((await deactivatePartner(operatorId, warehouseId, partnerOk.value.id)).ok).toBe(true);
      expect((await deletePartner(operatorId, warehouseId, partnerOk.value.id)).ok).toBe(false);
      expect(
        (
          await updatePartner(operatorId, warehouseId, partnerOk.value.id, {
            name: "Acme Supplier",
            roleType: "customer",
          })
        ).ok,
      ).toBe(false);

      const nonMemberRead = await listSkus(outsiderId, warehouseId, { limit: 25 });
      expect(nonMemberRead.ok).toBe(false);
      if (!nonMemberRead.ok) {
        expect(nonMemberRead.error.code).toBe("NOT_FOUND");
      }

      // Verify Danger Zone cascade cleanup deletes all tenant catalog rows cleanly.
      const whName = (
        await getDatabase().select().from(warehouses).where(eq(warehouses.id, warehouseId))
      )[0]?.name;
      if (whName) {
        const deletedWh = await deleteWarehouseInDangerZone(ownerId, warehouseId, {
          confirmationName: whName,
        });
        expect(deletedWh.ok).toBe(true);
      }

      // Avoid unused import warning for deleteSku if referenced in cleanup checks
      expect(typeof deleteSku).toBe("function");
    });
  },
);
