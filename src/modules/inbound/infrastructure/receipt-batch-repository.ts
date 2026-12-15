import { and, asc, eq } from "drizzle-orm";
import { inboundReceiptBatches } from "@/shared/db/schema";
import type {
  AutoQuarantinedReason,
  ReceiptExceptionReasonCode,
  ReceivingQualityStatus,
} from "../domain";
import { type InboundReceiptBatchEntity, toDrizzleTransaction } from "./types";

function mapReceiptBatchRecord(
  record: typeof inboundReceiptBatches.$inferSelect,
): InboundReceiptBatchEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    asnId: record.asnId,
    asnLineId: record.asnLineId,
    idempotencyKey: record.idempotencyKey,
    skuId: record.skuId,
    skuPackagingId: record.skuPackagingId,
    batchId: record.batchId,
    qualityStatus: record.qualityStatus as ReceivingQualityStatus,
    autoQuarantinedReason: (record.autoQuarantinedReason as AutoQuarantinedReason | null) ?? null,
    targetBinId: record.targetBinId,
    quantity: record.quantity,
    reasonCode: (record.reasonCode as ReceiptExceptionReasonCode | null) ?? null,
    reasonExplanation: record.reasonExplanation,
    receivedByUserId: record.receivedByUserId,
    createdAt: record.createdAt,
  };
}

export class ReceiptBatchRepository {
  async findByIdempotencyKeyInTx(
    transaction: unknown,
    warehouseId: string,
    idempotencyKey: string,
  ): Promise<InboundReceiptBatchEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(inboundReceiptBatches)
      .where(
        and(
          eq(inboundReceiptBatches.warehouseId, warehouseId),
          eq(inboundReceiptBatches.idempotencyKey, idempotencyKey),
        ),
      )
      .limit(1);
    return rows[0] ? mapReceiptBatchRecord(rows[0]) : null;
  }

  async listByAsnInTx(
    transaction: unknown,
    warehouseId: string,
    asnId: string,
  ): Promise<readonly InboundReceiptBatchEntity[]> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(inboundReceiptBatches)
      .where(
        and(
          eq(inboundReceiptBatches.warehouseId, warehouseId),
          eq(inboundReceiptBatches.asnId, asnId),
        ),
      )
      .orderBy(asc(inboundReceiptBatches.createdAt), asc(inboundReceiptBatches.id));
    return rows.map(mapReceiptBatchRecord);
  }

  async insertReceiptBatchInTx(
    transaction: unknown,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly asnId: string;
      readonly asnLineId: string;
      readonly idempotencyKey: string;
      readonly skuId: string;
      readonly skuPackagingId: string | null;
      readonly batchId: string | null;
      readonly qualityStatus: ReceivingQualityStatus;
      readonly autoQuarantinedReason: AutoQuarantinedReason | null;
      readonly targetBinId: string;
      readonly quantity: number;
      readonly reasonCode: ReceiptExceptionReasonCode | null;
      readonly reasonExplanation: string | null;
      readonly receivedByUserId: string;
    },
  ): Promise<InboundReceiptBatchEntity> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx.insert(inboundReceiptBatches).values(input).returning();
    const created = rows[0];
    if (!created) {
      throw new Error("InboundReceiptBatch insert returned no row.");
    }
    return mapReceiptBatchRecord(created);
  }
}
