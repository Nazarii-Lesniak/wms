import { and, eq, ne } from "drizzle-orm";
import {
  reconcileSandboxInventoryInTx,
  type SandboxInventoryExpectedCommitmentInput,
  type SandboxInventoryLedgerEntryInput,
  type SandboxInventoryPutawayRuleInput,
  type SandboxInventoryQuantInput,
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
      return "quality_conversion";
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
    .filter((task) => task.taskType === "putaway" && task.targetBinId !== null)
    .map((task) => ({
      id: generateUuidV7(),
      binId: task.targetBinId as string,
      skuId: task.skuId,
      batchId: task.batchId,
      qualityStatus: "good",
      quantity: task.quantity,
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
      .delete(unmatchedFindings)
      .where(eq(unmatchedFindings.warehouseId, warehouseId));
    await transaction
      .delete(discrepancyAdjustmentLines)
      .where(eq(discrepancyAdjustmentLines.warehouseId, warehouseId));
    await transaction
      .delete(discrepancyAdjustments)
      .where(eq(discrepancyAdjustments.warehouseId, warehouseId));
    await transaction
      .delete(cycleCountCampaignBins)
      .where(eq(cycleCountCampaignBins.warehouseId, warehouseId));
    await transaction
      .delete(cycleCountCampaigns)
      .where(eq(cycleCountCampaigns.warehouseId, warehouseId));

    // 2. Outbound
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

    // 3. Tasks
    await transaction.delete(warehouseTasks).where(eq(warehouseTasks.warehouseId, warehouseId));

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
  ): Promise<{ readonly ledgerDiscrepancyCount: number }> {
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
          holdOrigin: hold.holdOrigin === "short_pick" ? "short_pick" : "cycle_count_campaign",
          reasonCode: hold.holdOrigin === "short_pick" ? "short_pick_recount" : "cycle_count",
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
    }

    if (baseline.tasks.length > 0) {
      await transaction.insert(warehouseTasks).values(
        baseline.tasks.map((task) => ({
          id: task.id,
          warehouseId,
          taskType: task.taskType,
          sourceOrigin:
            task.taskType === "blind_recount" ? "cycle_count_campaign" : "asn_receiving",
          status: task.status,
          assignedToUserId: task.assignedToUserId,
          sourceBinId: task.sourceBinId,
          targetBinId: task.targetBinId,
          skuId: task.skuId,
          batchId: task.batchId,
          quantity: task.quantity,
          createdByUserId: ownerUserId,
          createdAt: task.createdAt,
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
