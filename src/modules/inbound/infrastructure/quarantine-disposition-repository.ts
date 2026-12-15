import { quarantineDispositions } from "@/shared/db/schema";
import type { QuarantineDispositionAction, QuarantineDispositionReasonCode } from "../domain";
import { type QuarantineDispositionEntity, toDrizzleTransaction } from "./types";

function mapDispositionRecord(
  record: typeof quarantineDispositions.$inferSelect,
): QuarantineDispositionEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    quarantineBinId: record.quarantineBinId,
    skuId: record.skuId,
    batchId: record.batchId,
    sourceQualityStatus: record.sourceQualityStatus as "defect" | "quarantine",
    action: record.action as QuarantineDispositionAction,
    quantity: record.quantity,
    reasonCode: record.reasonCode as QuarantineDispositionReasonCode,
    reasonExplanation: record.reasonExplanation,
    actorUserId: record.actorUserId,
    createdAt: record.createdAt,
  };
}

export class QuarantineDispositionRepository {
  async insertDispositionInTx(
    transaction: unknown,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly quarantineBinId: string;
      readonly skuId: string;
      readonly batchId: string | null;
      readonly sourceQualityStatus: "defect" | "quarantine";
      readonly action: QuarantineDispositionAction;
      readonly quantity: number;
      readonly reasonCode: QuarantineDispositionReasonCode;
      readonly reasonExplanation: string | null;
      readonly actorUserId: string;
    },
  ): Promise<QuarantineDispositionEntity> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx.insert(quarantineDispositions).values(input).returning();
    const created = rows[0];
    if (!created) {
      throw new Error("QuarantineDisposition insert returned no row.");
    }
    return mapDispositionRecord(created);
  }
}
