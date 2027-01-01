import { and, eq } from "drizzle-orm";
import { setAnalyticsBalanceViewLogger } from "@/modules/analytics";
import {
  inspectActiveAuditBlockersInTx,
  recordManagementDashboardBalanceView,
  recordNonRedactedBalanceViewInTx,
} from "@/modules/audit";
import { setCatalogUsageProvider } from "@/modules/catalog";
import {
  hasInboundReferencesForBatchInTx,
  hasInboundReferencesForPackagingInTx,
  hasInboundReferencesForPartnerInTx,
  hasInboundReferencesForSkuInTx,
  setBalanceViewLogger as setInboundBalanceViewLogger,
  setInboundTaskCreationProvider,
} from "@/modules/inbound";
import {
  hasNonEmptyVirtualCartInTx,
  liveBinOccupancyProvider,
  liveCatalogUsageProvider,
  redirectExpectedOnSoftFreezeInTx,
  registerInventoryCrossModuleProviders,
  setBalanceViewLogger as setInventoryBalanceViewLogger,
  setReservationRelocationProvider,
  setStagedPutawayGuardProvider,
} from "@/modules/inventory";
import {
  hasOutboundReferencesForBatchInTx,
  hasOutboundReferencesForPackagingInTx,
  hasOutboundReferencesForPartnerInTx,
  hasOutboundReferencesForSkuInTx,
  inspectOutboundBinOccupancyInTx,
  inspectOutboundZoneTypeLastBinGuardInTx,
  outboundTaskLifecycleProvider,
  relocateOutboundAllocatedStockInTx,
  setBalanceViewLogger as setOutboundBalanceViewLogger,
} from "@/modules/outbound";
import {
  createPutawayTaskInTx,
  findActiveTaskForWorkerInTx,
  findSpawnedTaskByReceiptBatchInTx,
  getStagedPutawayQuantityInTx,
  hasOpenTasksForBinInTx,
  setOutboundTaskLifecycleProvider,
  syncTasksAfterSoftFreezeInTx,
} from "@/modules/tasks";
import { setBinOccupancyProvider, setInventoryFreezeRedirectProvider } from "@/modules/topology";
import { type ActiveWorkItem, setActiveWorkProvider } from "@/modules/warehouses";
import { outboundOrders } from "@/shared/db/schema/outbound";
import { bins } from "@/shared/db/schema/topology";
import { type DatabaseTransaction, withTransaction } from "@/shared/db/transaction";

import {
  CROSS_MODULE_PROVIDER_KEYS,
  hasCrossModuleProvider,
  setCrossModuleProvider,
} from "@/shared/runtime";

export function registerWorkspaceCrossModuleProviders(): void {
  if (hasCrossModuleProvider(CROSS_MODULE_PROVIDER_KEYS.WORKSPACE_REGISTERED)) {
    return;
  }

  registerInventoryCrossModuleProviders();

  setBinOccupancyProvider({
    async inspectBinOccupancy(transaction, warehouseId, binId) {
      const [base, hasOpenTasks, hasOutboundRefs, auditBlockers] = await Promise.all([
        liveBinOccupancyProvider.inspectBinOccupancy(transaction, warehouseId, binId),
        hasOpenTasksForBinInTx(transaction, warehouseId, binId),
        inspectOutboundBinOccupancyInTx(transaction, warehouseId, binId),
        inspectActiveAuditBlockersInTx(transaction as DatabaseTransaction, warehouseId, binId),
      ]);
      const hasAuditBlockers = Boolean(
        auditBlockers.activeRecountTaskId || auditBlockers.pendingAdjustmentId,
      );
      return {
        hasCurrentStock: base.hasCurrentStock,
        hasOpenTasks: base.hasOpenTasks || hasOpenTasks || hasOutboundRefs || hasAuditBlockers,
        hasHistoricalMovementsOrTasks:
          base.hasHistoricalMovementsOrTasks || hasOpenTasks || hasOutboundRefs || hasAuditBlockers,
      };
    },
    async inspectActiveAuditBlockersInTx(transaction, warehouseId, binId) {
      return inspectActiveAuditBlockersInTx(transaction as DatabaseTransaction, warehouseId, binId);
    },
    async inspectBinUpdateConstraintsInTx(transaction, warehouseId, binId) {
      return liveBinOccupancyProvider.inspectBinUpdateConstraintsInTx(
        transaction,
        warehouseId,
        binId,
      );
    },
    async inspectZoneTypeLastBinGuardInTx(
      transaction,
      warehouseId,
      zoneType,
      remainingActiveUnfrozenCount,
    ) {
      return inspectOutboundZoneTypeLastBinGuardInTx(
        transaction,
        warehouseId,
        zoneType,
        remainingActiveUnfrozenCount,
      );
    },
  });

  setReservationRelocationProvider({
    relocateAllocatedStockInTx: (transaction, input) =>
      relocateOutboundAllocatedStockInTx(transaction, input),
  });

  setOutboundTaskLifecycleProvider(outboundTaskLifecycleProvider);

  setCatalogUsageProvider({
    ...liveCatalogUsageProvider,
    async inspectSkuUsage(transaction, warehouseId, skuId) {
      const [base, inboundUsage, outboundUsage] = await Promise.all([
        liveCatalogUsageProvider.inspectSkuUsage(transaction, warehouseId, skuId),
        hasInboundReferencesForSkuInTx(transaction, warehouseId, skuId),
        hasOutboundReferencesForSkuInTx(transaction, warehouseId, skuId),
      ]);
      return {
        ...base,
        hasOpenDocuments:
          base.hasOpenDocuments || inboundUsage.hasOpenDocuments || outboundUsage.hasOpenDocuments,
        hasDocumentReferences:
          base.hasDocumentReferences ||
          inboundUsage.hasDocumentReferences ||
          outboundUsage.hasDocumentReferences,
      };
    },
    async inspectPackagingUsage(transaction, warehouseId, packagingId) {
      const [base, hasInbound, hasOutbound] = await Promise.all([
        liveCatalogUsageProvider.inspectPackagingUsage(transaction, warehouseId, packagingId),
        hasInboundReferencesForPackagingInTx(transaction, warehouseId, packagingId),
        hasOutboundReferencesForPackagingInTx(transaction, warehouseId, packagingId),
      ]);
      return {
        ...base,
        hasDocumentReferences: base.hasDocumentReferences || hasInbound || hasOutbound,
      };
    },
    async inspectBatchUsage(transaction, warehouseId, batchId) {
      const [base, hasInbound, hasOutbound] = await Promise.all([
        liveCatalogUsageProvider.inspectBatchUsage(transaction, warehouseId, batchId),
        hasInboundReferencesForBatchInTx(transaction, warehouseId, batchId),
        hasOutboundReferencesForBatchInTx(transaction, warehouseId, batchId),
      ]);
      return {
        ...base,
        hasDocumentReferences: base.hasDocumentReferences || hasInbound || hasOutbound,
      };
    },
    async inspectPartnerUsage(transaction, warehouseId, partnerId) {
      const [base, hasInboundAsnReferences, hasOutboundRefs] = await Promise.all([
        liveCatalogUsageProvider.inspectPartnerUsage(transaction, warehouseId, partnerId),
        hasInboundReferencesForPartnerInTx(transaction, warehouseId, partnerId),
        hasOutboundReferencesForPartnerInTx(transaction, warehouseId, partnerId),
      ]);
      return {
        ...base,
        hasInboundAsnReferences: base.hasInboundAsnReferences || hasInboundAsnReferences,
        hasOutboundOrderReferences: hasOutboundRefs,
      };
    },
  });

  setInboundTaskCreationProvider({
    createPutawayTaskInTx: (transaction, input) => createPutawayTaskInTx(transaction, input),
    findSpawnedTaskByReceiptBatchInTx: (transaction, warehouseId, receiptBatchId) =>
      findSpawnedTaskByReceiptBatchInTx(transaction, warehouseId, receiptBatchId),
  });

  setStagedPutawayGuardProvider({
    getStagedPutawayQuantityInTx: (transaction, warehouseId, sourceBinId, skuId, batchId) =>
      getStagedPutawayQuantityInTx(transaction, warehouseId, sourceBinId, skuId, batchId),
  });

  setInventoryFreezeRedirectProvider({
    redirectExpectedOnSoftFreezeInTx: async (
      transaction,
      warehouseId,
      frozenBinId,
      actorUserId,
    ) => {
      const result = await redirectExpectedOnSoftFreezeInTx(transaction as DatabaseTransaction, {
        warehouseId,
        frozenBinId,
        actorUserId,
      });
      if (!result.ok) {
        throw result.error;
      }
      await syncTasksAfterSoftFreezeInTx(
        transaction,
        warehouseId,
        frozenBinId,
        result.value.commitments,
      );
      return {
        redirectedCount: result.value.redirectedCount,
        unplacedCount: result.value.unplacedCount,
        commitments: result.value.commitments,
      };
    },
  });

  setActiveWorkProvider({
    getActiveWorkForMember: async (userId, warehouseId) => {
      return withTransaction(async (tx) => {
        const [activeTask, hasCart] = await Promise.all([
          findActiveTaskForWorkerInTx(tx, warehouseId, userId),
          hasNonEmptyVirtualCartInTx(tx, warehouseId, userId),
        ]);

        const items: ActiveWorkItem[] = [];

        if (activeTask) {
          const shortId = activeTask.id.slice(0, 8);
          if (activeTask.taskType === "pick" && activeTask.outboundOrderId) {
            const [orderRow] = await tx
              .select({ orderNumber: outboundOrders.orderNumber })
              .from(outboundOrders)
              .where(
                and(
                  eq(outboundOrders.warehouseId, warehouseId),
                  eq(outboundOrders.id, activeTask.outboundOrderId),
                ),
              )
              .limit(1);
            items.push({
              kind: "pick_task",
              owningRole: "picker",
              taskId: activeTask.id,
              orderNumber: orderRow?.orderNumber ?? null,
              shortId,
              resumePath: `/w/${warehouseId}/outbound/${activeTask.outboundOrderId}/pick`,
            });
          } else if (activeTask.taskType === "putback") {
            const targetBinId = activeTask.targetBinId ?? activeTask.sourceBinId;
            const binRow = targetBinId
              ? (
                  await tx
                    .select({ canonicalAddress: bins.canonicalAddress })
                    .from(bins)
                    .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, targetBinId)))
                    .limit(1)
                )[0]
              : undefined;
            items.push({
              kind: "putback_task",
              owningRole: "picker",
              taskId: activeTask.id,
              binAddress: binRow?.canonicalAddress ?? null,
              quantity: activeTask.quantity,
              shortId,
              resumePath: `/w/${warehouseId}/tasks/${activeTask.id}/putback`,
            });
          } else if (activeTask.taskType === "blind_recount") {
            const recountBinId = activeTask.sourceBinId ?? activeTask.targetBinId;
            const binRow = recountBinId
              ? (
                  await tx
                    .select({ canonicalAddress: bins.canonicalAddress })
                    .from(bins)
                    .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, recountBinId)))
                    .limit(1)
                )[0]
              : undefined;
            items.push({
              kind: "recount_task",
              owningRole: "inventory_auditor",
              taskId: activeTask.id,
              binAddress: binRow?.canonicalAddress ?? null,
              shortId,
              resumePath: `/w/${warehouseId}/audit/recounts/${activeTask.id}`,
            });
          } else {
            const putawayBinId = activeTask.targetBinId ?? activeTask.sourceBinId;
            const binRow = putawayBinId
              ? (
                  await tx
                    .select({ canonicalAddress: bins.canonicalAddress })
                    .from(bins)
                    .where(and(eq(bins.warehouseId, warehouseId), eq(bins.id, putawayBinId)))
                    .limit(1)
                )[0]
              : undefined;
            items.push({
              kind: "putaway_task",
              owningRole: "picker",
              taskId: activeTask.id,
              binAddress: binRow?.canonicalAddress ?? null,
              quantity: activeTask.quantity,
              shortId,
              resumePath: `/w/${warehouseId}/tasks/${activeTask.id}`,
            });
          }
        }

        if (hasCart && !items.some((item) => item.owningRole === "picker")) {
          items.push({
            kind: "virtual_cart",
            owningRole: "picker",
            resumePath: `/w/${warehouseId}/tasks`,
          });
        }

        return items;
      });
    },
    hasActiveWorkInTx: async (transaction, warehouseId, userId) => {
      const activeTask = await findActiveTaskForWorkerInTx(transaction, warehouseId, userId);
      if (activeTask) {
        return true;
      }
      return hasNonEmptyVirtualCartInTx(transaction as DatabaseTransaction, warehouseId, userId);
    },
  });

  setInventoryBalanceViewLogger((input) => recordNonRedactedBalanceViewInTx(input as never));
  setInboundBalanceViewLogger((input) => recordNonRedactedBalanceViewInTx(input as never));
  setOutboundBalanceViewLogger((input) => recordNonRedactedBalanceViewInTx(input as never));
  setAnalyticsBalanceViewLogger((input) => recordManagementDashboardBalanceView(input));

  setCrossModuleProvider(CROSS_MODULE_PROVIDER_KEYS.WORKSPACE_REGISTERED, true);
}

export async function register(): Promise<void> {
  registerWorkspaceCrossModuleProviders();
}
