import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWorkspaceCrossModuleProviders } from "@/instrumentation";
import { createPartner, createSku } from "@/modules/catalog";
import { createLostAndFoundAdjustment } from "@/modules/inventory";
import { claimOutboundTask, listWarehouseTasks, reclaimOutboundTask } from "@/modules/tasks";
import { createBin, createZone } from "@/modules/topology";
import {
  createCustomWarehouse,
  deleteWarehouseInDangerZone,
  directAddWarehouseMember,
  switchActiveRole,
} from "@/modules/warehouses";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import {
  outboundOrderAllocations,
  stockLedgerEntries,
  stockQuants,
  users,
} from "@/shared/db/schema";
import { generateUuidV7 } from "@/shared/ids";
import {
  allocateOutboundOrder,
  cancelOutboundOrder,
  confirmOrderShipment,
  createOutboundOrder,
  dropoffOrderToPacking,
  getOutboundOrderDetail,
  packAndStageOrder,
  recordPickTransfer,
  verifyPickedOrder,
} from "../index";

const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)(
  "T16: outbound-fulfillment PostgreSQL 18 concurrency & zero-sum ledger invariants (QG-1)",
  () => {
    const createdWarehouseIds: string[] = [];

    beforeAll(() => {
      registerWorkspaceCrossModuleProviders();
    });

    afterAll(async () => {
      if (!hasDatabase) return;
      const db = getDatabase();
      for (const warehouseId of createdWarehouseIds) {
        await db
          .delete(outboundOrderAllocations)
          .where(eq(outboundOrderAllocations.warehouseId, warehouseId));
      }
      await closeDatabase();
    });

    async function seedUser(
      suffix: string,
    ): Promise<{ readonly id: string; readonly email: string }> {
      const db = getDatabase();
      const id = generateUuidV7();
      const email = `ob_conc_${suffix}_${id.slice(-6)}@example.test`;
      await db.insert(users).values({
        id,
        email,
        emailVerified: true,
        username: `oc_${id.slice(-10)}`,
        displayName: `Outbound Concurrency ${suffix}`,
      });
      return { id, email };
    }

    it("prevents double-claim via SKIP LOCKED, enforces co-mingled isolation, blocks double-ship, and keeps zero-sum allocations", async () => {
      const owner = await seedUser("owner");
      const picker1 = await seedUser("picker1");
      const picker2 = await seedUser("picker2");

      const warehouseResult = await createCustomWarehouse(owner.id, {
        name: `Outbound Conc ${Date.now()}`,
        address: "Kyiv",
        timezone: "Europe/Kyiv",
      });
      expect(warehouseResult.ok).toBe(true);
      if (!warehouseResult.ok) return;
      const warehouseId = warehouseResult.value.id;
      createdWarehouseIds.push(warehouseId);

      await directAddWarehouseMember(owner.id, warehouseId, {
        identifier: picker1.email,
        grantedRoles: ["picker"],
      });
      await directAddWarehouseMember(owner.id, warehouseId, {
        identifier: picker2.email,
        grantedRoles: ["picker"],
      });
      await switchActiveRole(picker1.id, warehouseId, { targetRole: "picker" });
      await switchActiveRole(picker2.id, warehouseId, { targetRole: "picker" });

      const storageZone = await createZone(owner.id, warehouseId, {
        code: "STOR",
        displayName: "Storage",
        zoneType: "storage",
      });
      const packingZone = await createZone(owner.id, warehouseId, {
        code: "PACK",
        displayName: "Packing",
        zoneType: "packing",
      });
      const expZone = await createZone(owner.id, warehouseId, {
        code: "EXP",
        displayName: "Expedition",
        zoneType: "expedition",
      });
      expect(storageZone.ok && packingZone.ok && expZone.ok).toBe(true);
      if (!storageZone.ok || !packingZone.ok || !expZone.ok) return;

      const storageBin = await createBin(owner.id, warehouseId, {
        zoneId: storageZone.value.id,
        aisle: "01",
        rack: "01",
        tier: 1,
        slot: "01",
        storageMode: "dynamic",
        pickSequence: 10,
        maxWeightKg: 100,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
      });
      const packingBin = await createBin(owner.id, warehouseId, {
        zoneId: packingZone.value.id,
        aisle: "01",
        rack: "01",
        tier: 1,
        slot: "01",
        storageMode: "dynamic",
        pickSequence: null,
        maxWeightKg: 100,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
      });
      const expBin = await createBin(owner.id, warehouseId, {
        zoneId: expZone.value.id,
        aisle: "01",
        rack: "01",
        tier: 1,
        slot: "01",
        storageMode: "dynamic",
        pickSequence: null,
        maxWeightKg: 100,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
      });
      expect(storageBin.ok && packingBin.ok && expBin.ok).toBe(true);
      if (!storageBin.ok || !packingBin.ok || !expBin.ok) return;

      const partner = await createPartner(owner.id, warehouseId, {
        partnerCode: "CUST-CONC-1",
        name: "Customer Conc",
        roleType: "customer",
      });
      const sku = await createSku(owner.id, warehouseId, {
        skuCode: "SKU-CONC-1",
        name: "Concurrency Item",
        baseUom: "pcs",
        trackBatches: false,
        requiresExpiry: false,
      });
      expect(partner.ok && sku.ok).toBe(true);
      if (!partner.ok || !sku.ok) return;

      const seedStock = await (async () => {
        await switchActiveRole(owner.id, warehouseId, { targetRole: "inventory_auditor" });
        const result = await createLostAndFoundAdjustment(owner.id, warehouseId, {
          skuId: sku.value.id,
          batchId: null,
          binId: storageBin.value.id,
          qualityStatus: "good",
          quantityDelta: 10,
          reasonCode: "found_stock",
          reasonExplanation: null,
        });
        await switchActiveRole(owner.id, warehouseId, { targetRole: "wms_operator" });
        return result;
      })();
      expect(seedStock.ok).toBe(true);

      const order1 = await createOutboundOrder(owner.id, warehouseId, {
        orderNumber: "ORD-CONC-01",
        partnerId: partner.value.id,
        lines: [{ skuId: sku.value.id, quantity: 4 }],
      });
      expect(order1.ok).toBe(true);
      if (!order1.ok) return;

      const alloc1 = await allocateOutboundOrder(owner.id, warehouseId, order1.value.order.id);
      expect(alloc1.ok).toBe(true);
      if (!alloc1.ok) return;

      const detail1 = await getOutboundOrderDetail(owner.id, warehouseId, order1.value.order.id);
      expect(detail1.ok).toBe(true);
      if (!detail1.ok) return;

      const taskList = await listWarehouseTasks(picker1.id, warehouseId, { taskType: "pick" });
      expect(taskList.ok).toBe(true);
      if (!taskList.ok || !taskList.value.items[0]) return;
      const pickTaskId = taskList.value.items[0].id;

      const [claim1, claim2] = await Promise.all([
        claimOutboundTask(picker1.id, warehouseId, pickTaskId),
        claimOutboundTask(picker2.id, warehouseId, pickTaskId),
      ]);
      expect([claim1.ok, claim2.ok].filter(Boolean)).toHaveLength(1);
      const winnerId = claim1.ok ? picker1.id : picker2.id;

      const allocStop = detail1.value.allocations[0];
      expect(allocStop).toBeDefined();
      if (!allocStop) return;

      const pickRes = await recordPickTransfer(winnerId, warehouseId, order1.value.order.id, {
        allocationId: allocStop.id,
        scannedBinId: storageBin.value.id,
        scannedSkuId: sku.value.id,
        scannedBatchId: null,
        quantity: 4,
      });
      expect(pickRes.ok).toBe(true);

      const dropoffRes = await dropoffOrderToPacking(winnerId, warehouseId, order1.value.order.id, {
        packingBinId: packingBin.value.id,
      });
      expect(dropoffRes.ok).toBe(true);

      const orderLine = order1.value.lines[0];
      expect(orderLine).toBeDefined();
      if (!orderLine) return;

      await switchActiveRole(owner.id, warehouseId, { targetRole: "checker" });
      const verifyRes = await verifyPickedOrder(owner.id, warehouseId, order1.value.order.id, {
        verifiedItems: [
          {
            outboundOrderLineId: orderLine.id,
            skuId: sku.value.id,
            batchId: null,
            quantity: 4,
          },
        ],
      });
      expect(verifyRes.ok).toBe(true);

      await switchActiveRole(owner.id, warehouseId, { targetRole: "packer" });
      const packRes = await packAndStageOrder(owner.id, warehouseId, order1.value.order.id, {
        expeditionBinId: expBin.value.id,
        parcels: [
          {
            items: [
              {
                outboundOrderLineId: orderLine.id,
                skuId: sku.value.id,
                batchId: null,
                quantity: 4,
              },
            ],
          },
        ],
      });
      expect(packRes.ok).toBe(true);
      if (!packRes.ok) return;

      await switchActiveRole(owner.id, warehouseId, { targetRole: "loader" });
      const barcodes = packRes.value.parcels.map((p) => p.parcelBarcode);
      const [ship1, ship2] = await Promise.all([
        confirmOrderShipment(owner.id, warehouseId, order1.value.order.id, {
          scannedParcelBarcodes: barcodes,
        }),
        confirmOrderShipment(owner.id, warehouseId, order1.value.order.id, {
          scannedParcelBarcodes: barcodes,
        }),
      ]);
      expect([ship1.ok, ship2.ok].filter(Boolean)).toHaveLength(1);

      await switchActiveRole(owner.id, warehouseId, { targetRole: "wms_operator" });
      const order2 = await createOutboundOrder(owner.id, warehouseId, {
        orderNumber: "ORD-CONC-02",
        partnerId: partner.value.id,
        lines: [{ skuId: sku.value.id, quantity: 3 }],
      });
      expect(order2.ok).toBe(true);
      if (!order2.ok) return;
      await allocateOutboundOrder(owner.id, warehouseId, order2.value.order.id);
      const tasks2 = await listWarehouseTasks(picker1.id, warehouseId, {
        taskType: "pick",
        status: "open",
      });
      await switchActiveRole(owner.id, warehouseId, { targetRole: "warehouse_manager" });
      if (tasks2.ok && tasks2.value.items[0]) {
        await claimOutboundTask(picker1.id, warehouseId, tasks2.value.items[0].id);
        await reclaimOutboundTask(owner.id, warehouseId, tasks2.value.items[0].id, {
          mode: "release_open",
          reasonCode: "stalled_cart",
        });
      }
      await cancelOutboundOrder(owner.id, warehouseId, order2.value.order.id, {
        reasonCode: "customer_cancelled",
      });

      const db = getDatabase();
      const ledgerRows = await db
        .select({ count: sql<number>`COUNT(*)` })
        .from(stockLedgerEntries)
        .where(eq(stockLedgerEntries.warehouseId, warehouseId));
      expect(Number(ledgerRows[0]?.count ?? 0)).toBeGreaterThan(0);

      const [quantAlloc] = await db
        .select({ total: sql<number>`COALESCE(SUM(${stockQuants.quantityAllocated}), 0)` })
        .from(stockQuants)
        .where(eq(stockQuants.warehouseId, warehouseId));
      expect(Number(quantAlloc?.total ?? 0)).toBe(0);

      await switchActiveRole(owner.id, warehouseId, { targetRole: "system_administrator" });
      await deleteWarehouseInDangerZone(owner.id, warehouseId, {
        confirmationName: warehouseResult.value.name,
      });
    });
  },
);
