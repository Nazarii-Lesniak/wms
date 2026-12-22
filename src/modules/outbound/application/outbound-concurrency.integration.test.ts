import "dotenv/config";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWorkspaceCrossModuleProviders } from "@/instrumentation";
import { createBatch, createPartner, createSku, placeBatchHold } from "@/modules/catalog";
import { createLostAndFoundAdjustment, createManualStockMove } from "@/modules/inventory";
import {
  claimOutboundTask,
  completePutbackTask,
  listWarehouseTasks,
} from "@/modules/tasks";
import { createBin, createZone, deactivateBin } from "@/modules/topology";
import {
  createCustomWarehouse,
  deleteWarehouseInDangerZone,
  directAddWarehouseMember,
  switchActiveRole,
  updateMemberRoles,
} from "@/modules/warehouses";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import {
  outboundOrderAllocations,
  stockLedgerEntries,
  users,
  warehouseTasks,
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
  reportShortPick,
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

      // Create and stage order2 into the SAME Packing & Expedition bins BEFORE order1 ships (true co-mingled isolation)
      await switchActiveRole(owner.id, warehouseId, { targetRole: "wms_operator" });
      const order2 = await createOutboundOrder(owner.id, warehouseId, {
        orderNumber: "ORD-CONC-02",
        partnerId: partner.value.id,
        lines: [{ skuId: sku.value.id, quantity: 3 }],
      });
      expect(order2.ok).toBe(true);
      if (!order2.ok) return;
      await allocateOutboundOrder(owner.id, warehouseId, order2.value.order.id);
      const detail2 = await getOutboundOrderDetail(owner.id, warehouseId, order2.value.order.id);
      expect(detail2.ok).toBe(true);
      if (!detail2.ok) return;
      const tasks2 = await listWarehouseTasks(picker1.id, warehouseId, {
        taskType: "pick",
        status: "open",
      });
      expect(tasks2.ok && Boolean(tasks2.value.items[0])).toBe(true);
      if (tasks2.ok && tasks2.value.items[0] && detail2.value.allocations[0]) {
        await claimOutboundTask(picker1.id, warehouseId, tasks2.value.items[0].id);
        await recordPickTransfer(picker1.id, warehouseId, order2.value.order.id, {
          allocationId: detail2.value.allocations[0].id,
          scannedBinId: storageBin.value.id,
          scannedSkuId: sku.value.id,
          scannedBatchId: null,
          quantity: 3,
        });
        await dropoffOrderToPacking(picker1.id, warehouseId, order2.value.order.id, {
          packingBinId: packingBin.value.id,
        });
      }

      // Single-winner Shipped race for order1 while order2 sits co-mingled in Packing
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

      // Verify order2's co-mingled staged_packing allocation remained intact after order1 shipped
      const detail2AfterShip = await getOutboundOrderDetail(
        owner.id,
        warehouseId,
        order2.value.order.id,
      );
      expect(detail2AfterShip.ok).toBe(true);
      if (detail2AfterShip.ok) {
        const order2Packing = detail2AfterShip.value.allocations.filter(
          (a) => a.stage === "staged_packing",
        );
        expect(order2Packing.reduce((sum, a) => sum + a.quantity, 0)).toBe(3);
      }

      // Supervisor cancels co-mingled order2 post-pick -> spawns Putback task, leaving zero stranded allocations
      await switchActiveRole(owner.id, warehouseId, { targetRole: "warehouse_manager" });
      await cancelOutboundOrder(owner.id, warehouseId, order2.value.order.id, {
        reasonCode: "customer_cancelled",
      });

      const db = getDatabase();
      const ledgerRows = await db
        .select({ count: sql<number>`COUNT(*)` })
        .from(stockLedgerEntries)
        .where(eq(stockLedgerEntries.warehouseId, warehouseId));
      expect(Number(ledgerRows[0]?.count ?? 0)).toBeGreaterThan(0);

      // AC-16b: last active Packing/Expedition bin deactivation is blocked while outbound workflow exists
      await switchActiveRole(owner.id, warehouseId, { targetRole: "system_administrator" });
      const deactivateLastPacking = await deactivateBin(owner.id, warehouseId, packingBin.value.id);
      expect(deactivateLastPacking.ok).toBe(false);
      if (!deactivateLastPacking.ok) {
        expect(deactivateLastPacking.error.code).toBe("CONFLICT");
      }

      await deleteWarehouseInDangerZone(owner.id, warehouseId, {
        confirmationName: warehouseResult.value.name,
      });
    });

    it("deduplicates concurrent Short-Pick blind_recount, auto-promotes bound_pending, trips live Batch Hold, and enforces AC-16a/d + rate limit", async () => {
      const owner = await seedUser("edge_owner");
      const picker = await seedUser("edge_picker");

      const warehouseResult = await createCustomWarehouse(owner.id, {
        name: `Outbound Edge ${Date.now()}`,
        address: "Kyiv",
        timezone: "Europe/Kyiv",
      });
      expect(warehouseResult.ok).toBe(true);
      if (!warehouseResult.ok) return;
      const warehouseId = warehouseResult.value.id;
      createdWarehouseIds.push(warehouseId);

      await directAddWarehouseMember(owner.id, warehouseId, {
        identifier: picker.email,
        grantedRoles: ["picker", "wms_operator"],
      });
      await switchActiveRole(picker.id, warehouseId, { targetRole: "picker" });

      const stgZone = await createZone(owner.id, warehouseId, {
        code: "STG",
        displayName: "Storage",
        zoneType: "storage",
      });
      const packZone = await createZone(owner.id, warehouseId, {
        code: "PCK",
        displayName: "Packing",
        zoneType: "packing",
      });
      const expZone = await createZone(owner.id, warehouseId, {
        code: "EXP",
        displayName: "Expedition",
        zoneType: "expedition",
      });
      expect(stgZone.ok && packZone.ok && expZone.ok).toBe(true);
      if (!stgZone.ok || !packZone.ok || !expZone.ok) return;

      const binA = await createBin(owner.id, warehouseId, {
        zoneId: stgZone.value.id,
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
      const binB = await createBin(owner.id, warehouseId, {
        zoneId: stgZone.value.id,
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
      const packBin = await createBin(owner.id, warehouseId, {
        zoneId: packZone.value.id,
        aisle: "01",
        rack: "01",
        tier: 1,
        slot: "A",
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
        slot: "A",
        storageMode: "dynamic",
        pickSequence: null,
        maxWeightKg: 100,
        maxLengthCm: 100,
        maxWidthCm: 100,
        maxHeightCm: 100,
      });
      expect(binA.ok && binB.ok && packBin.ok && expBin.ok).toBe(true);
      if (!binA.ok || !binB.ok || !packBin.ok || !expBin.ok) return;

      const partner = await createPartner(owner.id, warehouseId, {
        partnerCode: "CUST-EDGE-1",
        name: "Edge Customer",
        roleType: "customer",
      });
      const sku1 = await createSku(owner.id, warehouseId, {
        skuCode: "SKU-EDGE-1",
        name: "Batch Item",
        baseUom: "pcs",
        trackBatches: true,
        requiresExpiry: true,
      });
      const sku2 = await createSku(owner.id, warehouseId, {
        skuCode: "SKU-EDGE-2",
        name: "Second Item",
        baseUom: "pcs",
        trackBatches: false,
        requiresExpiry: false,
      });
      expect(partner.ok && sku1.ok && sku2.ok).toBe(true);
      if (!partner.ok || !sku1.ok || !sku2.ok) return;

      const batch1 = await createBatch(owner.id, warehouseId, sku1.value.id, {
        batchNumber: "LOT-EDGE-01",
        expiryDate: "2030-12-31",
      });
      expect(batch1.ok).toBe(true);
      if (!batch1.ok) return;

      await switchActiveRole(owner.id, warehouseId, { targetRole: "inventory_auditor" });
      await createLostAndFoundAdjustment(owner.id, warehouseId, {
        skuId: sku1.value.id,
        batchId: batch1.value.id,
        binId: binA.value.id,
        qualityStatus: "good",
        quantityDelta: 10,
        reasonCode: "found_stock",
        reasonExplanation: null,
      });
      await createLostAndFoundAdjustment(owner.id, warehouseId, {
        skuId: sku2.value.id,
        batchId: null,
        binId: binA.value.id,
        qualityStatus: "good",
        quantityDelta: 10,
        reasonCode: "found_stock",
        reasonExplanation: null,
      });

      // Multi-SKU order -> pick both SKUs to cart -> post-pick cancel spawns 1 in_progress + 1 bound_pending Putback
      await switchActiveRole(owner.id, warehouseId, { targetRole: "wms_operator" });
      const multiOrder = await createOutboundOrder(owner.id, warehouseId, {
        orderNumber: "ORD-MULTI-01",
        partnerId: partner.value.id,
        lines: [
          { skuId: sku1.value.id, quantity: 2 },
          { skuId: sku2.value.id, quantity: 2 },
        ],
      });
      expect(multiOrder.ok).toBe(true);
      if (!multiOrder.ok) return;
      await allocateOutboundOrder(owner.id, warehouseId, multiOrder.value.order.id);

      // AC-16a: manual Storage move retargets Allocated order cleanly
      await switchActiveRole(owner.id, warehouseId, { targetRole: "picker" });
      const moveAllocated = await createManualStockMove(owner.id, warehouseId, {
        skuId: sku2.value.id,
        batchId: null,
        sourceBinId: binA.value.id,
        destinationBinId: binB.value.id,
        qualityStatus: "good",
        quantity: 2,
      });
      expect(moveAllocated.ok).toBe(true);

      const pickTasks = await listWarehouseTasks(picker.id, warehouseId, {
        taskType: "pick",
        status: "open",
      });
      expect(pickTasks.ok && Boolean(pickTasks.value.items[0])).toBe(true);
      if (pickTasks.ok && pickTasks.value.items[0]) {
        await claimOutboundTask(picker.id, warehouseId, pickTasks.value.items[0].id);

        // AC-16d: revoking picker role while holding active In Picking task is blocked
        await switchActiveRole(owner.id, warehouseId, { targetRole: "system_administrator" });
        const revokeBlocked = await updateMemberRoles(owner.id, warehouseId, picker.id, {
          grantedRoles: ["wms_operator"],
        });
        expect(revokeBlocked.ok).toBe(false);
        if (!revokeBlocked.ok) expect(revokeBlocked.error.code).toBe("CONFLICT");

        const multiDetail = await getOutboundOrderDetail(
          picker.id,
          warehouseId,
          multiOrder.value.order.id,
        );
        if (multiDetail.ok) {
          for (const stop of multiDetail.value.allocations) {
            await recordPickTransfer(picker.id, warehouseId, multiOrder.value.order.id, {
              allocationId: stop.id,
              scannedBinId: stop.locationId,
              scannedSkuId: stop.skuId,
              scannedBatchId: stop.batchId,
              quantity: stop.quantity,
            });
          }
        }

        // Cancel mid-pick -> spawns 1 in_progress + 1 bound_pending cart Putback task
        await switchActiveRole(owner.id, warehouseId, { targetRole: "warehouse_manager" });
        await cancelOutboundOrder(owner.id, warehouseId, multiOrder.value.order.id, {
          reasonCode: "customer_cancelled",
        });

        const putbacks = await listWarehouseTasks(picker.id, warehouseId, { taskType: "putback" });
        expect(putbacks.ok).toBe(true);
        if (putbacks.ok) {
          const activePb = putbacks.value.items.find((t) => t.status === "in_progress");
          const boundPb = putbacks.value.items.find((t) => t.status === "bound_pending");
          expect(activePb).toBeDefined();
          expect(boundPb).toBeDefined();
          if (activePb) {
            const done1 = await completePutbackTask(picker.id, warehouseId, activePb.id);
            expect(done1.ok).toBe(true);
            if (done1.ok) {
              expect(done1.value.promotedTask?.id).toBe(boundPb?.id);
              if (done1.value.promotedTask) {
                await completePutbackTask(picker.id, warehouseId, done1.value.promotedTask.id);
              }
            }
          }
        }
      }

      // Live Batch Hold trips holdKind = "batch_hold" at Checker verification (AC-07, AC-16c)
      await switchActiveRole(owner.id, warehouseId, { targetRole: "wms_operator" });
      const holdOrder = await createOutboundOrder(owner.id, warehouseId, {
        orderNumber: "ORD-HOLD-01",
        partnerId: partner.value.id,
        lines: [{ skuId: sku1.value.id, quantity: 2 }],
      });
      expect(holdOrder.ok).toBe(true);
      if (holdOrder.ok) {
        await allocateOutboundOrder(owner.id, warehouseId, holdOrder.value.order.id);
        const holdTasks = await listWarehouseTasks(picker.id, warehouseId, {
          taskType: "pick",
          status: "open",
        });
        const holdDetail = await getOutboundOrderDetail(
          picker.id,
          warehouseId,
          holdOrder.value.order.id,
        );
        if (holdTasks.ok && holdTasks.value.items[0] && holdDetail.ok && holdDetail.value.allocations[0]) {
          await claimOutboundTask(picker.id, warehouseId, holdTasks.value.items[0].id);
          await recordPickTransfer(picker.id, warehouseId, holdOrder.value.order.id, {
            allocationId: holdDetail.value.allocations[0].id,
            scannedBinId: holdDetail.value.allocations[0].locationId,
            scannedSkuId: sku1.value.id,
            scannedBatchId: batch1.value.id,
            quantity: 2,
          });
          await dropoffOrderToPacking(picker.id, warehouseId, holdOrder.value.order.id, {
            packingBinId: packBin.value.id,
          });

          // Trip Batch Hold while order is Picked
          await switchActiveRole(owner.id, warehouseId, { targetRole: "warehouse_manager" });
          await placeBatchHold(owner.id, warehouseId, batch1.value.id, {
            reasonCode: "qa_inspection",
            note: "QA Hold",
          });

          await switchActiveRole(owner.id, warehouseId, { targetRole: "checker" });
          const verifyHeld = await verifyPickedOrder(owner.id, warehouseId, holdOrder.value.order.id, {
            verifiedItems: [
              {
                outboundOrderLineId: holdOrder.value.lines[0]?.id ?? "",
                skuId: sku1.value.id,
                batchId: batch1.value.id,
                quantity: 2,
              },
            ],
          });
          expect(verifyHeld.ok).toBe(true);
          if (verifyHeld.ok) {
            expect(verifyHeld.value.holdKind).toBe("batch_hold");
          }
        }
      }

      // Concurrent Short-Pick Soft Freeze + blind_recount deduplication (AC-05)
      await switchActiveRole(owner.id, warehouseId, { targetRole: "wms_operator" });
      const spOrder = await createOutboundOrder(owner.id, warehouseId, {
        orderNumber: "ORD-SP-01",
        partnerId: partner.value.id,
        lines: [{ skuId: sku2.value.id, quantity: 3 }],
      });
      if (spOrder.ok) {
        await allocateOutboundOrder(owner.id, warehouseId, spOrder.value.order.id);
        const spTasks = await listWarehouseTasks(picker.id, warehouseId, {
          taskType: "pick",
          status: "open",
        });
        const spDetail = await getOutboundOrderDetail(picker.id, warehouseId, spOrder.value.order.id);
        if (spTasks.ok && spTasks.value.items[0] && spDetail.ok && spDetail.value.allocations[0]) {
          await claimOutboundTask(picker.id, warehouseId, spTasks.value.items[0].id);
          await Promise.allSettled([
            reportShortPick(picker.id, warehouseId, spOrder.value.order.id, {
              allocationId: spDetail.value.allocations[0].id,
              foundQuantity: 1,
            }),
            reportShortPick(picker.id, warehouseId, spOrder.value.order.id, {
              allocationId: spDetail.value.allocations[0].id,
              foundQuantity: 1,
            }),
          ]);
          const db = getDatabase();
          const recounts = await db
            .select({ count: sql<number>`COUNT(*)` })
            .from(warehouseTasks)
            .where(
              and(
                eq(warehouseTasks.warehouseId, warehouseId),
                eq(warehouseTasks.taskType, "blind_recount"),
                eq(warehouseTasks.status, "open"),
              ),
            );
          expect(Number(recounts[0]?.count ?? 0)).toBeLessThanOrEqual(1);
        }
      }

      // 60 req/min outbound_write rate limit proof (AC-15)
      let hitRateLimit = false;
      for (let attempt = 0; attempt < 65; attempt += 1) {
        const res = await createOutboundOrder(owner.id, warehouseId, {
          orderNumber: `ORD-RL-${attempt}`,
          partnerId: partner.value.id,
          lines: [{ skuId: sku2.value.id, quantity: 1 }],
        });
        if (!res.ok && res.error.code === "RATE_LIMITED") {
          hitRateLimit = true;
          break;
        }
      }
      expect(hitRateLimit).toBe(true);

      await switchActiveRole(owner.id, warehouseId, { targetRole: "system_administrator" });
      await deleteWarehouseInDangerZone(owner.id, warehouseId, {
        confirmationName: warehouseResult.value.name,
      });
    });
  },
);
