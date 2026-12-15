import { setInboundTaskCreationProvider } from "@/modules/inbound";
import {
  hasNonEmptyVirtualCartInTx,
  redirectExpectedOnSoftFreezeInTx,
  registerInventoryCrossModuleProviders,
  setStagedPutawayGuardProvider,
} from "@/modules/inventory";
import {
  createPutawayTaskInTx,
  findActiveTaskForWorkerInTx,
  getStagedPutawayQuantityInTx,
  syncTasksAfterSoftFreezeInTx,
} from "@/modules/tasks";
import { setInventoryFreezeRedirectProvider } from "@/modules/topology";
import { setActiveWorkProvider } from "@/modules/warehouses";
import { type DatabaseTransaction, withTransaction } from "@/shared/db/transaction";

let workspaceProvidersRegistered = false;

export function registerWorkspaceCrossModuleProviders(): void {
  if (workspaceProvidersRegistered) {
    return;
  }

  registerInventoryCrossModuleProviders();

  setInboundTaskCreationProvider({
    createPutawayTaskInTx: (transaction, input) => createPutawayTaskInTx(transaction, input),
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
        return { redirectedCount: 0, unplacedCount: 0 };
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
