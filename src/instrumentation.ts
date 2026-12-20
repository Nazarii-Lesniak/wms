import { setCatalogUsageProvider } from "@/modules/catalog";
import {
  hasInboundReferencesForBatchInTx,
  hasInboundReferencesForPackagingInTx,
  hasInboundReferencesForPartnerInTx,
  hasInboundReferencesForSkuInTx,
  setInboundTaskCreationProvider,
} from "@/modules/inbound";
import {
  hasNonEmptyVirtualCartInTx,
  liveBinOccupancyProvider,
  liveCatalogUsageProvider,
  redirectExpectedOnSoftFreezeInTx,
  registerInventoryCrossModuleProviders,
  setStagedPutawayGuardProvider,
} from "@/modules/inventory";
import {
  createPutawayTaskInTx,
  findActiveTaskForWorkerInTx,
  findSpawnedTaskByReceiptBatchInTx,
  getStagedPutawayQuantityInTx,
  hasOpenTasksForBinInTx,
  syncTasksAfterSoftFreezeInTx,
} from "@/modules/tasks";
import { setBinOccupancyProvider, setInventoryFreezeRedirectProvider } from "@/modules/topology";
import { setActiveWorkProvider } from "@/modules/warehouses";
import { type DatabaseTransaction, withTransaction } from "@/shared/db/transaction";

let workspaceProvidersRegistered = false;

export function registerWorkspaceCrossModuleProviders(): void {
  if (workspaceProvidersRegistered) {
    return;
  }

  registerInventoryCrossModuleProviders();

  setBinOccupancyProvider({
    async inspectBinOccupancy(transaction, warehouseId, binId) {
      const [base, hasOpenTasks] = await Promise.all([
        liveBinOccupancyProvider.inspectBinOccupancy(transaction, warehouseId, binId),
        hasOpenTasksForBinInTx(transaction, warehouseId, binId),
      ]);
      return {
        hasCurrentStock: base.hasCurrentStock,
        hasOpenTasks: base.hasOpenTasks || hasOpenTasks,
        hasHistoricalMovementsOrTasks: base.hasHistoricalMovementsOrTasks || hasOpenTasks,
      };
    },
    async inspectBinUpdateConstraintsInTx(transaction, warehouseId, binId) {
      return liveBinOccupancyProvider.inspectBinUpdateConstraintsInTx(
        transaction,
        warehouseId,
        binId,
      );
    },
  });

  setCatalogUsageProvider({
    ...liveCatalogUsageProvider,
    async inspectSkuUsage(transaction, warehouseId, skuId) {
      const [base, inboundUsage] = await Promise.all([
        liveCatalogUsageProvider.inspectSkuUsage(transaction, warehouseId, skuId),
        hasInboundReferencesForSkuInTx(transaction, warehouseId, skuId),
      ]);
      return {
        ...base,
        hasOpenDocuments: base.hasOpenDocuments || inboundUsage.hasOpenDocuments,
        hasDocumentReferences: base.hasDocumentReferences || inboundUsage.hasDocumentReferences,
      };
    },
    async inspectPackagingUsage(transaction, warehouseId, packagingId) {
      const [base, hasInbound] = await Promise.all([
        liveCatalogUsageProvider.inspectPackagingUsage(transaction, warehouseId, packagingId),
        hasInboundReferencesForPackagingInTx(transaction, warehouseId, packagingId),
      ]);
      return {
        ...base,
        hasDocumentReferences: base.hasDocumentReferences || hasInbound,
      };
    },
    async inspectBatchUsage(transaction, warehouseId, batchId) {
      const [base, hasInbound] = await Promise.all([
        liveCatalogUsageProvider.inspectBatchUsage(transaction, warehouseId, batchId),
        hasInboundReferencesForBatchInTx(transaction, warehouseId, batchId),
      ]);
      return {
        ...base,
        hasDocumentReferences: base.hasDocumentReferences || hasInbound,
      };
    },
    async inspectPartnerUsage(transaction, warehouseId, partnerId) {
      const [base, hasInboundAsnReferences] = await Promise.all([
        liveCatalogUsageProvider.inspectPartnerUsage(transaction, warehouseId, partnerId),
        hasInboundReferencesForPartnerInTx(transaction, warehouseId, partnerId),
      ]);
      return {
        ...base,
        hasInboundAsnReferences: base.hasInboundAsnReferences || hasInboundAsnReferences,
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
        const activeTask = await findActiveTaskForWorkerInTx(tx, warehouseId, userId);
        if (activeTask) {
          return {
            kind: "task",
            owningRole: "picker",
            summary: `Putaway task ${activeTask.id.slice(0, 8)} (${activeTask.quantity} units)`,
            resumePath: `/w/${warehouseId}/tasks/${activeTask.id}`,
          };
        }
        const hasCart = await hasNonEmptyVirtualCartInTx(tx, warehouseId, userId);
        if (hasCart) {
          return {
            kind: "cart",
            owningRole: "picker",
            summary: "Active stock in virtual cart",
            resumePath: `/w/${warehouseId}/tasks`,
          };
        }
        return null;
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

  workspaceProvidersRegistered = true;
}

export async function register(): Promise<void> {
  registerWorkspaceCrossModuleProviders();
}
