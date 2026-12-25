import { and, eq } from "drizzle-orm";
import { inspectSandboxOwnerCartCountInTx } from "@/modules/inventory";
import { warehouseTasks } from "@/shared/db/schema/tasks";
import type { DatabaseTransaction } from "@/shared/db/transaction";

export interface SandboxOwnerActiveWorkSummary {
  readonly hasActiveTask: boolean;
  readonly activeCartItemCount: number;
}

export class SandboxPreflightRepository {
  async inspectOwnerActiveWorkInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    ownerUserId: string,
  ): Promise<SandboxOwnerActiveWorkSummary> {
    const [activeTasks, activeCartItemCount] = await Promise.all([
      transaction
        .select({ id: warehouseTasks.id })
        .from(warehouseTasks)
        .where(
          and(
            eq(warehouseTasks.warehouseId, warehouseId),
            eq(warehouseTasks.assignedToUserId, ownerUserId),
            eq(warehouseTasks.status, "in_progress"),
          ),
        )
        .limit(1),
      inspectSandboxOwnerCartCountInTx(transaction, warehouseId, ownerUserId),
    ]);

    return {
      hasActiveTask: activeTasks.length > 0,
      activeCartItemCount,
    };
  }
}
