import { and, eq, ne } from "drizzle-orm";
import {
  reconcileSandboxInventoryInTx,
  type SandboxInventoryExpectedCommitmentInput,
  type SandboxInventoryLedgerEntryInput,
  type SandboxInventoryPutawayRuleInput,
  type SandboxInventoryQuantInput,
  type SandboxReconciliationSummary,
  type SeedSandboxInventoryInput,
  seedSandboxInventoryInTx,
  wipeWarehouseInventoryInTx,
} from "@/modules/inventory";
import {
  cycleCountCampaignBins,
  cycleCountCampaigns,
  discrepancyAdjustmentLines,
  discrepancyAdjustments,
  unmatchedFindings,
} from "@/shared/db/schema/audit";
import {
  batches,
  batchHoldEvents,
  catalogBarcodes,
  partners,
  skuCategories,
  skuPackaging,
  skus,
} from "@/shared/db/schema/catalog";
import {
  asnLines,
  asns,
  inboundReceiptBatches,
  quarantineDispositions,
} from "@/shared/db/schema/inbound";
import {
  outboundDiscrepancies,
  outboundOrderAllocations,
  outboundOrderLines,
  outboundOrders,
  outboundShippingParcelItems,
  outboundShippingParcels,
} from "@/shared/db/schema/outbound";
import { warehouseTasks } from "@/shared/db/schema/tasks";
import { binFreezeEvents, binFreezeHolds, bins, zones } from "@/shared/db/schema/topology";
import {
  warehouseInvitations,
  warehouseMemberships,
  warehouses,
} from "@/shared/db/schema/warehouses";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import { generateUuidV7 } from "@/shared/ids";
import type { SandboxBaselinePlan, SandboxStockLedgerEntrySeed } from "../domain";

function mapMovementKind(
  kind: SandboxStockLedgerEntrySeed["movementKind"],
): SandboxInventoryLedgerEntryInput["movementKind"] {
  switch (kind) {
    case "inbound_receipt":
      return "receipt";
    case "putaway":
      return "manual_move";
    case "outbound_pick":
      return "pick";
    case "outbound_ship":
      return "dispatch";
    case "quarantine_transfer":
      return "manual_move";
    case "opening_balance":
    case "quarantine_scrap":
    case "return_to_supplier":
    case "audit_adjustment":
      return "adjustment";
  }
}

function mapReasonCode(entry: SandboxStockLedgerEntrySeed): string | null {
  switch (entry.reasonCode) {
    case "opening_balance":
      return "opening_balance";
    case "write_off_scrap":
      return "quarantine_scrap";
    case "return_to_supplier":
      return "quarantine_return_to_supplier";
    case "cycle_count_loss":
      return "missing_write_off";
    case "cycle_count_surplus":
      return "found_stock";
    default:
      return mapMovementKind(entry.movementKind) === "adjustment" ? "other" : null;
  }
}

function mapVirtualType(
  entry: SandboxStockLedgerEntrySeed,
  side: "from" | "to",
): "external_supplier" | "shipped" | "lost_and_found" {
  if (entry.movementKind === "inbound_receipt" && side === "from") {
    return "external_supplier";
  }
  if (entry.movementKind === "return_to_supplier" && side === "to") {
    return "external_supplier";
  }
  if (entry.movementKind === "outbound_ship" && side === "to") {
    return "shipped";
  }
  return "lost_and_found";
}

export function mapBaselineToInventorySeedInput(
  baseline: SandboxBaselinePlan,
): SeedSandboxInventoryInput {
  const putawayRules: SandboxInventoryPutawayRuleInput[] = baseline.putawayRules.map((rule) => ({
    id: rule.id,
    ruleKind: rule.ruleKind,
    staticBinId: rule.staticBinId,
    skuId: rule.skuId,
    skuCategoryId: rule.skuCategoryId,
    targetZoneId: rule.targetZoneId,
    minTierLevel: rule.minTierLevel,
    maxTierLevel: rule.maxTierLevel,
    allowMixedSku: rule.allowMixedSku,
    allowMixedBatch: rule.allowMixedBatch,
    priorityRank: rule.priorityRank,
  }));

  const stockLedgerEntries: SandboxInventoryLedgerEntryInput[] = baseline.stockLedgerEntries.map(
    (entry) => {
      const fromLocationType =
        entry.fromLocationType === "bin" ? "bin" : mapVirtualType(entry, "from");
      const toLocationType = entry.toLocationType === "bin" ? "bin" : mapVirtualType(entry, "to");
      const mappedReason = mapReasonCode(entry);

      return {
        id: entry.id,
        skuId: entry.skuId,
        batchId: entry.batchId,
        qualityStatus: entry.qualityStatus,
        sourceQualityStatus: null,
        quantity: entry.quantity,
        fromLocationType,
        fromLocationId: fromLocationType === "bin" ? entry.fromLocationId : null,
        toLocationType,
        toLocationId: toLocationType === "bin" ? entry.toLocationId : null,
        movementKind: mapMovementKind(entry.movementKind),
        reasonCode: mappedReason,
        reasonExplanation: mappedReason === "other" ? "Sandbox baseline adjustment" : null,
        putawayRuleId: null,
        operationReference: `SBX-${entry.movementKind}`,
        actorUserId: baseline.ownerUserId,
        createdAt: entry.createdAt,
      };
    },
  );

  const stockQuants: SandboxInventoryQuantInput[] = baseline.stockQuants
    .filter((quant) => quant.locationType === "bin")
    .map((quant) => ({
      id: quant.id,
      locationType: "bin",
      locationId: quant.locationId,
      skuId: quant.skuId,
      batchId: quant.batchId,
      qualityStatus: quant.qualityStatus,
      quantityOnHand: quant.quantityOnHand,
      quantityAllocated: quant.quantityAllocated,
      quantityExpected: quant.quantityExpected,
      earliestReceiptAt:
        quant.quantityOnHand > 0 ? (quant.earliestReceiptAt ?? baseline.generatedAt) : null,
    }));

  const expectedCommitments: SandboxInventoryExpectedCommitmentInput[] = baseline.tasks
    .filter(
      (task) =>
        task.taskType === "putaway" &&
        task.targetBinId !== null &&
        task.skuId !== null &&
        task.quantity !== null,
    )
    .map((task) => ({
      id: generateUuidV7(),
      binId: task.targetBinId as string,
      skuId: task.skuId as string,
      batchId: task.batchId,
      qualityStatus: "good",
      quantity: task.quantity as number,
      putawayRuleId: null,
      sourceReference: `SBX-TASK-${task.id.slice(0, 8)}`,
      createdByUserId: baseline.ownerUserId,
      createdAt: task.createdAt,
    }));

  return {
    warehouseId: baseline.warehouseId,
    putawayRules,
    stockLedgerEntries,
    stockQuants,
    expectedCommitments,
  };
}

export class SandboxWipeAndSeedRepository {
  async findSandboxByOwner(
    transaction: DatabaseTransaction,
    ownerUserId: string,
  ): Promise<{
    readonly id: string;
    readonly name: string;
    readonly timezone: string;
    readonly sandboxSeededAt: Date | null;
    readonly createdAt: Date;
  } | null> {
    const rows = await transaction
      .select({
        id: warehouses.id,
        name: warehouses.name,
        timezone: warehouses.timezone,
        sandboxSeededAt: warehouses.sandboxSeededAt,
        createdAt: warehouses.createdAt,
      })
      .from(warehouses)
      .where(and(eq(warehouses.ownerId, ownerUserId), eq(warehouses.isSandbox, true)))
      .limit(1);
    return rows[0] ?? null;
  }

  async wipeOperationalDataInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
  ): Promise<void> {
    // 1. Audit (preserving audit_balance_view_logs per AC-04)
    await transaction
      .delete(cycleCountCampaignBins)
      .where(eq(cycleCountCampaignBins.warehouseId, warehouseId));
    await transaction
      .delete(unmatchedFindings)
      .where(eq(unmatchedFindings.warehouseId, warehouseId));
    await transaction
      .delete(discrepancyAdjustmentLines)
      .where(eq(discrepancyAdjustmentLines.warehouseId, warehouseId));
    await transaction
      .delete(discrepancyAdjustments)
      .where(eq(discrepancyAdjustments.warehouseId, warehouseId));
    await transaction
      .delete(cycleCountCampaigns)
      .where(eq(cycleCountCampaigns.warehouseId, warehouseId));

    // 2. Tasks (before outbound/inbound/inventory rows referenced via RESTRICT FKs)
    await transaction.delete(warehouseTasks).where(eq(warehouseTasks.warehouseId, warehouseId));

    // 3. Outbound
    await transaction
      .delete(outboundDiscrepancies)
      .where(eq(outboundDiscrepancies.warehouseId, warehouseId));
    await transaction
      .delete(outboundShippingParcelItems)
      .where(eq(outboundShippingParcelItems.warehouseId, warehouseId));
    await transaction
      .delete(outboundShippingParcels)
      .where(eq(outboundShippingParcels.warehouseId, warehouseId));
    await transaction
      .delete(outboundOrderAllocations)
      .where(eq(outboundOrderAllocations.warehouseId, warehouseId));
    await transaction
      .delete(outboundOrderLines)
      .where(eq(outboundOrderLines.warehouseId, warehouseId));
    await transaction.delete(outboundOrders).where(eq(outboundOrders.warehouseId, warehouseId));

    // 4. Inbound
    await transaction
      .delete(quarantineDispositions)
      .where(eq(quarantineDispositions.warehouseId, warehouseId));
    await transaction
      .delete(inboundReceiptBatches)
      .where(eq(inboundReceiptBatches.warehouseId, warehouseId));
    await transaction.delete(asnLines).where(eq(asnLines.warehouseId, warehouseId));
    await transaction.delete(asns).where(eq(asns.warehouseId, warehouseId));

    // 5. Inventory (via single-owner facade)
    await wipeWarehouseInventoryInTx(transaction, warehouseId);

    // 6. Catalog
    await transaction.delete(batchHoldEvents).where(eq(batchHoldEvents.warehouseId, warehouseId));
    await transaction.delete(batches).where(eq(batches.warehouseId, warehouseId));
    await transaction.delete(catalogBarcodes).where(eq(catalogBarcodes.warehouseId, warehouseId));
    await transaction.delete(skuPackaging).where(eq(skuPackaging.warehouseId, warehouseId));
    await transaction.delete(skus).where(eq(skus.warehouseId, warehouseId));
    await transaction.delete(skuCategories).where(eq(skuCategories.warehouseId, warehouseId));
    await transaction.delete(partners).where(eq(partners.warehouseId, warehouseId));

    // 7. Topology
    await transaction.delete(binFreezeHolds).where(eq(binFreezeHolds.warehouseId, warehouseId));
    await transaction.delete(binFreezeEvents).where(eq(binFreezeEvents.warehouseId, warehouseId));
    await transaction.delete(bins).where(eq(bins.warehouseId, warehouseId));
    await transaction.delete(zones).where(eq(zones.warehouseId, warehouseId));

    // 8. Non-owner memberships & invitations (preserving warehouse + owner membership)
    await transaction
      .delete(warehouseInvitations)
      .where(eq(warehouseInvitations.warehouseId, warehouseId));
    await transaction
      .delete(warehouseMemberships)
      .where(
        and(
          eq(warehouseMemberships.warehouseId, warehouseId),
          ne(warehouseMemberships.isOwner, true),
        ),
      );
  }

  async seedBaselineInTx(
    transaction: DatabaseTransaction,
    baseline: SandboxBaselinePlan,
  ): Promise<SandboxReconciliationSummary> {
    const { warehouseId, ownerUserId, generatedAt } = baseline;

    await transaction.insert(zones).values(
      baseline.zones.map((zone) => ({
        id: zone.id,
        warehouseId,
        code: zone.code,
        displayName: zone.displayName,
        zoneType: zone.zoneType,
      })),
    );

    await transaction.insert(bins).values(
      baseline.bins.map((bin) => ({
        id: bin.id,
        warehouseId,
        zoneId: bin.zoneId,
        aisle: bin.aisle,
        rack: bin.rack,
        tier: bin.tier,
        slot: bin.slot,
        canonicalAddress: bin.canonicalAddress,
        tierLevel: bin.tierLevel,
        storageMode: bin.storageMode,
        pickSequence: bin.pickSequence,
        isActive: bin.isActive,
        isFrozen: bin.isFrozen,
      })),
    );

    if (baseline.binFreezeHolds.length > 0) {
      await transaction.insert(binFreezeHolds).values(
        baseline.binFreezeHolds.map((hold) => ({
          id: hold.id,
          warehouseId,
          binId: hold.binId,
          holdOrigin: hold.holdOrigin === "short_pick" ? "short_pick" : "cycle_count",
          reasonCode:
            hold.holdOrigin === "short_pick"
              ? "short_pick_discrepancy"
              : "inventory_discrepancy_cycle_count",
          note: hold.reason,
          placedByUserId: ownerUserId,
          placedAt: hold.placedAt,
          releasedAt: hold.releasedAt,
        })),
      );
    }

    await transaction.insert(skuCategories).values(
      baseline.categories.map((category) => ({
        id: category.id,
        warehouseId,
        name: category.name,
        isActive: true,
      })),
    );

    await transaction.insert(skus).values(
      baseline.skus.map((sku) => ({
        id: sku.id,
        warehouseId,
        categoryId: sku.categoryId,
        skuCode: sku.skuCode,
        name: sku.name,
        baseUom: sku.baseUom,
        barcode: sku.barcode,
        trackBatches: sku.trackBatches,
        requiresExpiry: sku.requiresExpiry,
        thumbnailKey: null,
        isActive: true,
      })),
    );

    if (baseline.skuPackaging.length > 0) {
      await transaction.insert(skuPackaging).values(
        baseline.skuPackaging.map((pkg) => ({
          id: pkg.id,
          warehouseId,
          skuId: pkg.skuId,
          tierName: pkg.tierName,
          baseUomMultiplier: pkg.baseUomMultiplier,
          barcode: pkg.barcode,
          isActive: true,
        })),
      );
    }

    if (baseline.batches.length > 0) {
      await transaction.insert(batches).values(
        baseline.batches.map((batch) => ({
          id: batch.id,
          warehouseId,
          skuId: batch.skuId,
          batchNumber: batch.batchCode,
          expiryDate: batch.expiryDate,
          isHeld: batch.isHold,
          currentHoldReasonCode: batch.isHold ? "quality_contamination_hold" : null,
        })),
      );
    }

    await transaction.insert(partners).values(
      baseline.partners.map((partner, index) => ({
        id: partner.id,
        warehouseId,
        partnerCode: `PRT-SBX-${String(index + 1).padStart(3, "0")}`,
        name: partner.name,
        roleType: partner.partnerType === "client" ? "customer" : "supplier",
        workEmail: partner.email,
        businessPhone: partner.phone,
        isActive: true,
      })),
    );

    const inventorySeed = mapBaselineToInventorySeedInput(baseline);
    await seedSandboxInventoryInTx(transaction, inventorySeed);
    const commitmentIdByReference = new Map(
      inventorySeed.expectedCommitments.map((commitment) => [
        commitment.sourceReference,
        commitment.id,
      ]),
    );

    const receiptBatchByAsnId = new Map<string, string>();
    if (baseline.asns.length > 0) {
      await transaction.insert(asns).values(
        baseline.asns.map((asn) => ({
          id: asn.id,
          warehouseId,
          asnNumber: asn.asnNumber,
          partnerId: asn.supplierId,
          status: asn.status,
          expectedArrivalDate: asn.expectedArrivalAt.toISOString().slice(0, 10),
          discrepancyReasonCode: asn.status === "discrepancy" ? "supplier_shortage" : null,
          createdByUserId: ownerUserId,
          createdAt: asn.createdAt,
        })),
      );

      const lineRows = baseline.asns.flatMap((asn) =>
        asn.lines.map((line) => ({
          id: line.id,
          warehouseId,
          asnId: asn.id,
          skuId: line.skuId,
          expectedQuantity: line.quantityExpected,
        })),
      );
      if (lineRows.length > 0) {
        await transaction.insert(asnLines).values(lineRows);
      }

      const receivingBin =
        baseline.bins.find((bin) =>
          baseline.zones.some((zone) => zone.id === bin.zoneId && zone.zoneType === "receiving"),
        ) ?? baseline.bins[0];
      if (receivingBin) {
        const receiptBatchRows = baseline.asns.flatMap((asn) =>
          asn.lines
            .filter((line) => line.quantityReceived > 0)
            .map((line) => {
              const receiptBatchId = generateUuidV7();
              if (!receiptBatchByAsnId.has(asn.id)) {
                receiptBatchByAsnId.set(asn.id, receiptBatchId);
              }
              return {
                id: receiptBatchId,
                warehouseId,
                asnId: asn.id,
                asnLineId: line.id,
                idempotencyKey: generateUuidV7(),
                skuId: line.skuId,
                qualityStatus: "good" as const,
                targetBinId: receivingBin.id,
                quantity: line.quantityReceived,
                receivedByUserId: ownerUserId,
                createdAt: asn.createdAt,
              };
            }),
        );
        if (receiptBatchRows.length > 0) {
          await transaction.insert(inboundReceiptBatches).values(receiptBatchRows);
        }
      }
    }

    if (baseline.outboundOrders.length > 0) {
      await transaction.insert(outboundOrders).values(
        baseline.outboundOrders.map((order) => ({
          id: order.id,
          warehouseId,
          orderNumber: order.orderNumber,
          partnerId: order.clientId,
          status: order.status,
          isVip: order.isVip,
          createdByUserId: ownerUserId,
          shippedByUserId: order.status === "shipped" ? ownerUserId : null,
          shippedAt: order.status === "shipped" ? order.createdAt : null,
          createdAt: order.createdAt,
        })),
      );

      const orderLineRows = baseline.outboundOrders.flatMap((order) =>
        order.lines.map((line) => ({
          id: line.id,
          warehouseId,
          outboundOrderId: order.id,
          skuId: line.skuId,
          requestedQuantity: line.quantityOrdered,
        })),
      );
      if (orderLineRows.length > 0) {
        await transaction.insert(outboundOrderLines).values(orderLineRows);
      }

      const storageBin =
        baseline.bins.find((bin) =>
          baseline.zones.some((zone) => zone.id === bin.zoneId && zone.zoneType === "storage"),
        ) ?? baseline.bins[0];
      if (storageBin) {
        const allocationRows = baseline.outboundOrders.flatMap((order) =>
          order.lines
            .filter((line) => line.quantityAllocated > 0)
            .map((line) => ({
              id: generateUuidV7(),
              warehouseId,
              outboundOrderId: order.id,
              outboundOrderLineId: line.id,
              skuId: line.skuId,
              batchId: null,
              stage:
                order.status === "shipped"
                  ? ("shipped" as const)
                  : order.status === "packed"
                    ? ("staged_expedition" as const)
                    : order.status === "checked"
                      ? ("staged_packing" as const)
                      : ("allocated_storage" as const),
              locationType: "bin" as const,
              locationId: storageBin.id,
              quantity: line.quantityAllocated,
              createdAt: order.createdAt,
            })),
        );
        if (allocationRows.length > 0) {
          await transaction.insert(outboundOrderAllocations).values(allocationRows);
        }
      }
    }

    if (baseline.checkerDiscrepancies.length > 0) {
      const packingBin =
        baseline.bins.find((bin) =>
          baseline.zones.some((zone) => zone.id === bin.zoneId && zone.zoneType === "packing"),
        ) ?? baseline.bins[0];
      const quarantineBin = baseline.bins.find((bin) =>
        baseline.zones.some((zone) => zone.id === bin.zoneId && zone.zoneType === "quarantine"),
      );
      if (packingBin) {
        const discrepancyRows = baseline.checkerDiscrepancies
          .map((item) => {
            const order = baseline.outboundOrders.find((o) => o.id === item.outboundOrderId);
            const line = order?.lines[0];
            if (!order || !line) {
              return null;
            }
            return {
              id: item.id,
              warehouseId,
              outboundOrderId: item.outboundOrderId,
              outboundOrderLineId: line.id,
              discrepancyKind: "damaged" as const,
              skuId: item.skuId,
              batchId: null,
              quantity: item.quantityDiscrepancy,
              reasonCode: "damaged_during_picking" as const,
              sourcePackingBinId: packingBin.id,
              targetQuarantineBinId: quarantineBin?.id ?? null,
              resolutionStatus: "open" as const,
              reportedByUserId: ownerUserId,
              createdAt: item.createdAt,
            };
          })
          .filter((row): row is NonNullable<typeof row> => row !== null);
        if (discrepancyRows.length > 0) {
          await transaction.insert(outboundDiscrepancies).values(discrepancyRows);
        }
      }
    }

    const defaultReceiptBatchId = Array.from(receiptBatchByAsnId.values())[0] ?? null;
    const recountTaskByRecordId = new Map<string, string>();
    const rejectionNextTaskIds = new Map<string, string>();
    const generatedRecountTasks = baseline.recountRecords.flatMap((record) => {
      const taskId = generateUuidV7();
      recountTaskByRecordId.set(record.id, taskId);
      const rows = [
        {
          id: taskId,
          warehouseId,
          taskType: "blind_recount" as const,
          sourceOrigin: "cycle_count_campaign" as const,
          status: "completed" as const,
          assignedToUserId: ownerUserId,
          sourceBinId: record.binId,
          targetBinId: null,
          expectedCommitmentId: null,
          sourceReceiptBatchId: null,
          skuId: null,
          batchId: null,
          quantity: null,
          claimToken: generateUuidV7(),
          completedAt: record.createdAt,
          createdByUserId: ownerUserId,
          createdAt: record.createdAt,
        },
      ];
      if (record.status === "rejected_superseded") {
        const nextTaskId = generateUuidV7();
        rejectionNextTaskIds.set(record.id, nextTaskId);
        rows.push({
          id: nextTaskId,
          warehouseId,
          taskType: "blind_recount" as const,
          sourceOrigin: "cycle_count_campaign" as const,
          status: "completed" as const,
          assignedToUserId: ownerUserId,
          sourceBinId: record.binId,
          targetBinId: null,
          expectedCommitmentId: null,
          sourceReceiptBatchId: null,
          skuId: null,
          batchId: null,
          quantity: null,
          claimToken: generateUuidV7(),
          completedAt: record.createdAt,
          createdByUserId: ownerUserId,
          createdAt: record.createdAt,
        });
      }
      return rows;
    });

    const baseTaskRows = baseline.tasks.map((task) => {
      if (task.taskType === "blind_recount") {
        return {
          id: task.id,
          warehouseId,
          taskType: "blind_recount" as const,
          sourceOrigin: "cycle_count_campaign" as const,
          status: task.status,
          assignedToUserId: task.assignedToUserId,
          sourceBinId: task.sourceBinId,
          targetBinId: null,
          expectedCommitmentId: null,
          sourceReceiptBatchId: null,
          skuId: null,
          batchId: null,
          quantity: null,
          claimToken: task.status === "in_progress" ? (task.claimToken ?? generateUuidV7()) : null,
          completedAt: task.status === "completed" ? task.createdAt : null,
          createdByUserId: ownerUserId,
          createdAt: task.createdAt,
        };
      }
      return {
        id: task.id,
        warehouseId,
        taskType: task.taskType,
        sourceOrigin: "inbound_receipt" as const,
        status: task.status,
        assignedToUserId: task.assignedToUserId,
        sourceBinId: task.sourceBinId,
        targetBinId: task.targetBinId,
        expectedCommitmentId:
          commitmentIdByReference.get(`SBX-TASK-${task.id.slice(0, 8)}`) ?? null,
        sourceReceiptBatchId: defaultReceiptBatchId,
        skuId: task.skuId,
        batchId: task.batchId,
        quantity: task.quantity,
        claimToken: null,
        completedAt: task.status === "completed" ? task.createdAt : null,
        createdByUserId: ownerUserId,
        createdAt: task.createdAt,
      };
    });

    const allTasksToInsert = [...baseTaskRows, ...generatedRecountTasks];
    if (allTasksToInsert.length > 0) {
      await transaction.insert(warehouseTasks).values(allTasksToInsert);
    }

    if (baseline.cycleCountCampaigns.length > 0) {
      await transaction.insert(cycleCountCampaigns).values(
        baseline.cycleCountCampaigns.map((campaign) => ({
          id: campaign.id,
          warehouseId,
          title: campaign.name,
          selectionMode: "bins" as const,
          isSkuScoped: false,
          status:
            campaign.status === "completed" ? ("completed" as const) : ("in_progress" as const),
          totalBinsCount: Math.max(1, baseline.recountRecords.length),
          completedBinsCount: baseline.recountRecords.filter((r) => r.status !== "pending_review")
            .length,
          cancelledBinsCount: 0,
          createdByUserId: ownerUserId,
          completedAt: campaign.status === "completed" ? generatedAt : null,
          createdAt: campaign.createdAt,
        })),
      );
    }

    const adjustmentIdsByRecordId = new Map<string, string>();
    const adjustmentRows = baseline.recountRecords
      .filter((record) => record.status !== "accurate")
      .map((record) => {
        const adjustmentId = generateUuidV7();
        adjustmentIdsByRecordId.set(record.id, adjustmentId);
        const taskId = recountTaskByRecordId.get(record.id) ?? generateUuidV7();
        if (record.status === "variance") {
          return {
            id: adjustmentId,
            warehouseId,
            binId: record.binId,
            warehouseTaskId: taskId,
            attemptNumber: 1,
            status: "approved" as const,
            countedByUserId: ownerUserId,
            countedAt: record.createdAt,
            resolvedByUserId: ownerUserId,
            resolvedAt: record.createdAt,
            approvalReasonCode: "cycle_count_variance" as const,
            selfApprovalBadge: record.isSelfApproved ? ("sandbox_self_approved" as const) : null,
            createdAt: record.createdAt,
          };
        }
        if (record.status === "rejected_superseded") {
          return {
            id: adjustmentId,
            warehouseId,
            binId: record.binId,
            warehouseTaskId: taskId,
            attemptNumber: 1,
            status: "rejected" as const,
            countedByUserId: ownerUserId,
            countedAt: record.createdAt,
            resolvedByUserId: ownerUserId,
            resolvedAt: record.createdAt,
            rejectionReasonCode: "count_suspected_error" as const,
            nextRecountTaskId: rejectionNextTaskIds.get(record.id) ?? null,
            createdAt: record.createdAt,
          };
        }
        return {
          id: adjustmentId,
          warehouseId,
          binId: record.binId,
          warehouseTaskId: taskId,
          attemptNumber: 1,
          status: "pending_review" as const,
          countedByUserId: ownerUserId,
          countedAt: record.createdAt,
          createdAt: record.createdAt,
        };
      });

    if (adjustmentRows.length > 0) {
      await transaction.insert(discrepancyAdjustments).values(adjustmentRows);
      const firstSku = baseline.skus[0];
      if (firstSku) {
        await transaction.insert(discrepancyAdjustmentLines).values(
          adjustmentRows.map((adjustment) => ({
            id: generateUuidV7(),
            warehouseId,
            discrepancyAdjustmentId: adjustment.id,
            skuId: firstSku.id,
            batchId: null,
            qualityStatus: "good" as const,
            expectedQuantity: 10,
            countedQuantity: adjustment.status === "approved" ? 8 : 9,
            varianceQuantity: adjustment.status === "approved" ? -2 : -1,
            outcomeTag: "shorted" as const,
            createdAt: adjustment.createdAt,
          })),
        );
      }

      const firstRejected = adjustmentRows.find((row) => row.status === "rejected");
      if (firstRejected && firstSku) {
        await transaction.insert(unmatchedFindings).values([
          {
            id: generateUuidV7(),
            warehouseId,
            discrepancyAdjustmentId: firstRejected.id,
            findingKind: "unknown_batch" as const,
            scannedSkuCode: firstSku.skuCode,
            quantity: 1,
            note: "Sandbox unmatched batch sample",
            createdAt: firstRejected.createdAt,
          },
        ]);
      }
    }

    if (baseline.recountRecords.length > 0) {
      await transaction.insert(cycleCountCampaignBins).values(
        baseline.recountRecords.map((record) => ({
          id: generateUuidV7(),
          warehouseId,
          campaignId: record.campaignId,
          binId: record.binId,
          linkStatus:
            record.status === "pending_review" ? ("active" as const) : ("completed" as const),
          warehouseTaskId: recountTaskByRecordId.get(record.id) ?? null,
          discrepancyAdjustmentId: adjustmentIdsByRecordId.get(record.id) ?? null,
          settledAt: record.status === "pending_review" ? null : record.createdAt,
          createdAt: record.createdAt,
        })),
      );
    }

    await transaction
      .update(warehouses)
      .set({ sandboxSeededAt: generatedAt, updatedAt: generatedAt })
      .where(eq(warehouses.id, warehouseId));

    await transaction
      .update(warehouseMemberships)
      .set({ activeRole: "warehouse_manager", updatedAt: generatedAt })
      .where(
        and(
          eq(warehouseMemberships.warehouseId, warehouseId),
          eq(warehouseMemberships.userId, ownerUserId),
        ),
      );

    return reconcileSandboxInventoryInTx(transaction, warehouseId);
  }
}
