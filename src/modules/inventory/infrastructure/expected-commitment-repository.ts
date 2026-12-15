import { and, asc, eq, sql } from "drizzle-orm";
import { expectedCommitments } from "@/shared/db/schema";
import type { ExpectedCommitmentStatus, QualityStatus } from "../domain";
import { type ExpectedCommitmentEntity, toDrizzleTransaction } from "./types";

function mapExpectedCommitmentRecord(
  record: typeof expectedCommitments.$inferSelect,
): ExpectedCommitmentEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    binId: record.binId,
    skuId: record.skuId,
    batchId: record.batchId,
    qualityStatus: record.qualityStatus as QualityStatus,
    quantity: record.quantity,
    putawayRuleId: record.putawayRuleId,
    sourceReference: record.sourceReference,
    status: record.status as ExpectedCommitmentStatus,
    isUnplaced: record.isUnplaced,
    createdByUserId: record.createdByUserId,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export class ExpectedCommitmentRepository {
  async insertCommitmentInTx(
    transaction: unknown,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly binId: string;
      readonly skuId: string;
      readonly batchId: string | null;
      readonly qualityStatus: QualityStatus;
      readonly quantity: number;
      readonly putawayRuleId: string | null;
      readonly sourceReference: string;
      readonly createdByUserId: string;
    },
  ): Promise<ExpectedCommitmentEntity> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .insert(expectedCommitments)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        binId: input.binId,
        skuId: input.skuId,
        batchId: input.batchId,
        qualityStatus: input.qualityStatus,
        quantity: input.quantity,
        putawayRuleId: input.putawayRuleId,
        sourceReference: input.sourceReference,
        status: "active",
        isUnplaced: false,
        createdByUserId: input.createdByUserId,
      })
      .returning();
    const created = rows[0];
    if (!created) {
      throw new Error("ExpectedCommitment insert returned no row.");
    }
    return mapExpectedCommitmentRecord(created);
  }

  async findByIdInTxForUpdate(
    transaction: unknown,
    warehouseId: string,
    commitmentId: string,
  ): Promise<ExpectedCommitmentEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(expectedCommitments)
      .where(
        and(
          eq(expectedCommitments.warehouseId, warehouseId),
          eq(expectedCommitments.id, commitmentId),
        ),
      )
      .for("update");
    const row = rows[0];
    return row ? mapExpectedCommitmentRecord(row) : null;
  }

  async listActiveByBinInTxForUpdate(
    transaction: unknown,
    warehouseId: string,
    binId: string,
  ): Promise<readonly ExpectedCommitmentEntity[]> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(expectedCommitments)
      .where(
        and(
          eq(expectedCommitments.warehouseId, warehouseId),
          eq(expectedCommitments.binId, binId),
          eq(expectedCommitments.status, "active"),
        ),
      )
      .orderBy(asc(expectedCommitments.createdAt), asc(expectedCommitments.id))
      .for("update");
    return rows.map(mapExpectedCommitmentRecord);
  }

  async updateCommitmentStatusInTx(
    transaction: unknown,
    warehouseId: string,
    commitmentId: string,
    status: ExpectedCommitmentStatus,
    isUnplaced = false,
  ): Promise<ExpectedCommitmentEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .update(expectedCommitments)
      .set({
        status,
        isUnplaced: status === "active" ? isUnplaced : false,
        updatedAt: sql`NOW()`,
      })
      .where(
        and(
          eq(expectedCommitments.warehouseId, warehouseId),
          eq(expectedCommitments.id, commitmentId),
        ),
      )
      .returning();
    const updated = rows[0];
    return updated ? mapExpectedCommitmentRecord(updated) : null;
  }

  async redirectCommitmentBinInTx(
    transaction: unknown,
    warehouseId: string,
    commitmentId: string,
    patch: {
      readonly binId: string;
      readonly putawayRuleId: string | null;
      readonly isUnplaced: boolean;
    },
  ): Promise<ExpectedCommitmentEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .update(expectedCommitments)
      .set({
        binId: patch.binId,
        putawayRuleId: patch.putawayRuleId,
        isUnplaced: patch.isUnplaced,
        updatedAt: sql`NOW()`,
      })
      .where(
        and(
          eq(expectedCommitments.warehouseId, warehouseId),
          eq(expectedCommitments.id, commitmentId),
        ),
      )
      .returning();
    const updated = rows[0];
    return updated ? mapExpectedCommitmentRecord(updated) : null;
  }
}
