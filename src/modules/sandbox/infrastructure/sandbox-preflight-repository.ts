import { and, eq } from "drizzle-orm";
import { inspectSandboxOwnerCartCountInTx } from "@/modules/inventory";
import { warehouseTasks } from "@/shared/db/schema/tasks";
import type { DatabaseTransaction } from "@/shared/db/transaction";

export interface SandboxOwnerActiveWorkSummary {
  readonly hasActiveInProgressTask: boolean;
  readonly activeTaskId: string | null;
  readonly activeTaskType: "putaway" | "pick" | "putback" | "blind_recount" | null;
  readonly hasNonEmptyCart: boolean;
  readonly cartItemCount: number;
}

export class SandboxPreflightRepository {
  async inspectOwnerActiveWorkInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    ownerUserId: string,
  ): Promise<SandboxOwnerActiveWorkSummary> {
    const [activeTasks, cartItemCount] = await Promise.all([
      transaction
        .select({ id: warehouseTasks.id, taskType: warehouseTasks.taskType })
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

    const activeTask = activeTasks[0] ?? null;
    return {
      hasActiveInProgressTask: activeTask !== null,
      activeTaskId: activeTask?.id ?? null,
      activeTaskType:
        (activeTask?.taskType as SandboxOwnerActiveWorkSummary["activeTaskType"]) ?? null,
      hasNonEmptyCart: cartItemCount > 0,
      cartItemCount,
    };
  }
}
