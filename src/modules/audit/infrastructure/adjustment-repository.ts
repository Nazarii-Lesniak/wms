import { and, asc, eq } from "drizzle-orm";
import {
  type DiscrepancyAdjustmentLineRecord,
  type DiscrepancyAdjustmentRecord,
  discrepancyAdjustmentLines,
  discrepancyAdjustments,
  type NewDiscrepancyAdjustmentLineRecord,
  type NewDiscrepancyAdjustmentRecord,
  type NewUnmatchedFindingRecord,
  type UnmatchedFindingRecord,
  unmatchedFindings,
} from "@/shared/db/schema";
import type { DatabaseTransaction } from "@/shared/db/transaction";
import type { RejectionReasonCode, SelfApprovalBadge, SelfApprovalReasonCode } from "../domain";

export class AdjustmentRepository {
  async insertAdjustmentInTx(
    transaction: DatabaseTransaction,
    record: NewDiscrepancyAdjustmentRecord,
  ): Promise<DiscrepancyAdjustmentRecord> {
    const rows = await transaction.insert(discrepancyAdjustments).values(record).returning();
    if (!rows[0]) {
      throw new Error("Failed to insert discrepancy_adjustments row.");
    }
    return rows[0];
  }

  async insertLinesInTx(
    transaction: DatabaseTransaction,
    records: readonly NewDiscrepancyAdjustmentLineRecord[],
  ): Promise<DiscrepancyAdjustmentLineRecord[]> {
    if (records.length === 0) {
      return [];
    }
    return transaction
      .insert(discrepancyAdjustmentLines)
      .values([...records])
      .returning();
  }

  async insertUnmatchedFindingsInTx(
    transaction: DatabaseTransaction,
    records: readonly NewUnmatchedFindingRecord[],
  ): Promise<UnmatchedFindingRecord[]> {
    if (records.length === 0) {
      return [];
    }
    return transaction
      .insert(unmatchedFindings)
      .values([...records])
      .returning();
  }

  async lockAdjustmentInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    adjustmentId: string,
  ): Promise<DiscrepancyAdjustmentRecord | null> {
    const rows = await transaction
      .select()
      .from(discrepancyAdjustments)
      .where(
        and(
          eq(discrepancyAdjustments.warehouseId, warehouseId),
          eq(discrepancyAdjustments.id, adjustmentId),
        ),
      )
      .for("update")
      .limit(1);
    return rows[0] ?? null;
  }

  async findPendingAdjustmentForBinInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    binId: string,
  ): Promise<DiscrepancyAdjustmentRecord | null> {
    const rows = await transaction
      .select()
      .from(discrepancyAdjustments)
      .where(
        and(
          eq(discrepancyAdjustments.warehouseId, warehouseId),
          eq(discrepancyAdjustments.binId, binId),
          eq(discrepancyAdjustments.status, "pending_review"),
        ),
      )
      .for("update")
      .limit(1);
    return rows[0] ?? null;
  }

  async listLinesInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    adjustmentId: string,
  ): Promise<DiscrepancyAdjustmentLineRecord[]> {
    return transaction
      .select()
      .from(discrepancyAdjustmentLines)
      .where(
        and(
          eq(discrepancyAdjustmentLines.warehouseId, warehouseId),
          eq(discrepancyAdjustmentLines.discrepancyAdjustmentId, adjustmentId),
        ),
      )
      .orderBy(asc(discrepancyAdjustmentLines.createdAt), asc(discrepancyAdjustmentLines.id));
  }

  async listFindingsInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    adjustmentId: string,
  ): Promise<UnmatchedFindingRecord[]> {
    return transaction
      .select()
      .from(unmatchedFindings)
      .where(
        and(
          eq(unmatchedFindings.warehouseId, warehouseId),
          eq(unmatchedFindings.discrepancyAdjustmentId, adjustmentId),
        ),
      )
      .orderBy(asc(unmatchedFindings.createdAt), asc(unmatchedFindings.id));
  }

  async lockUnmatchedFindingInTx(
    transaction: DatabaseTransaction,
    warehouseId: string,
    adjustmentId: string,
    findingId: string,
  ): Promise<UnmatchedFindingRecord | null> {
    const rows = await transaction
      .select()
      .from(unmatchedFindings)
      .where(
        and(
          eq(unmatchedFindings.warehouseId, warehouseId),
          eq(unmatchedFindings.discrepancyAdjustmentId, adjustmentId),
          eq(unmatchedFindings.id, findingId),
        ),
      )
      .for("update")
      .limit(1);
    return rows[0] ?? null;
  }

  async relinkUnmatchedFindingInTx(
    transaction: DatabaseTransaction,
    input: {
      readonly warehouseId: string;
      readonly findingId: string;
      readonly linkedSkuId: string;
      readonly linkedBatchId: string | null;
      readonly relinkedByUserId: string;
      readonly now: Date;
    },
  ): Promise<UnmatchedFindingRecord | null> {
    const rows = await transaction
      .update(unmatchedFindings)
      .set({
        linkedSkuId: input.linkedSkuId,
        linkedBatchId: input.linkedBatchId,
        relinkedByUserId: input.relinkedByUserId,
        relinkedAt: input.now,
        updatedAt: input.now,
      })
      .where(
        and(
          eq(unmatchedFindings.warehouseId, input.warehouseId),
          eq(unmatchedFindings.id, input.findingId),
        ),
      )
      .returning();
    return rows[0] ?? null;
  }

  async approvePendingAdjustmentInTx(
    transaction: DatabaseTransaction,
    input: {
      readonly warehouseId: string;
      readonly adjustmentId: string;
      readonly resolvedByUserId: string;
      readonly defaultQuarantineBinId: string | null;
      readonly selfApprovalBadge: SelfApprovalBadge | null;
      readonly selfApprovalReasonCode: SelfApprovalReasonCode | null;
      readonly selfApprovalExplanation: string | null;
      readonly now: Date;
    },
  ): Promise<DiscrepancyAdjustmentRecord | null> {
    const rows = await transaction
      .update(discrepancyAdjustments)
      .set({
        status: "approved",
        resolvedByUserId: input.resolvedByUserId,
        resolvedAt: input.now,
        approvalReasonCode: "cycle_count_variance",
        defaultQuarantineBinId: input.defaultQuarantineBinId,
        selfApprovalBadge: input.selfApprovalBadge,
        selfApprovalReasonCode: input.selfApprovalReasonCode,
        selfApprovalExplanation: input.selfApprovalExplanation,
        updatedAt: input.now,
      })
      .where(
        and(
          eq(discrepancyAdjustments.warehouseId, input.warehouseId),
          eq(discrepancyAdjustments.id, input.adjustmentId),
          eq(discrepancyAdjustments.status, "pending_review"),
        ),
      )
      .returning();
    return rows[0] ?? null;
  }

  async rejectPendingAdjustmentInTx(
    transaction: DatabaseTransaction,
    input: {
      readonly warehouseId: string;
      readonly adjustmentId: string;
      readonly resolvedByUserId: string;
      readonly rejectionReasonCode: RejectionReasonCode;
      readonly rejectionReasonExplanation: string | null;
      readonly nextRecountTaskId: string;
      readonly now: Date;
    },
  ): Promise<DiscrepancyAdjustmentRecord | null> {
    const rows = await transaction
      .update(discrepancyAdjustments)
      .set({
        status: "rejected",
        resolvedByUserId: input.resolvedByUserId,
        resolvedAt: input.now,
        rejectionReasonCode: input.rejectionReasonCode,
        rejectionReasonExplanation: input.rejectionReasonExplanation,
        nextRecountTaskId: input.nextRecountTaskId,
        updatedAt: input.now,
      })
      .where(
        and(
          eq(discrepancyAdjustments.warehouseId, input.warehouseId),
          eq(discrepancyAdjustments.id, input.adjustmentId),
          eq(discrepancyAdjustments.status, "pending_review"),
        ),
      )
      .returning();
    return rows[0] ?? null;
  }
}
