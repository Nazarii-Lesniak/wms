import { and, asc, eq, sql } from "drizzle-orm";
import { outboundDiscrepancies } from "@/shared/db/schema";
import { type OutboundDiscrepancyEntity, toDrizzleTransaction } from "./types";

function mapDiscrepancy(
  record: typeof outboundDiscrepancies.$inferSelect,
): OutboundDiscrepancyEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    outboundOrderId: record.outboundOrderId,
    outboundOrderLineId: record.outboundOrderLineId,
    skuId: record.skuId,
    batchId: record.batchId,
    sourcePackingBinId: record.sourcePackingBinId,
    discrepancyKind: record.discrepancyKind as "shortage" | "damaged",
    quantity: record.quantity,
    reasonCode: record.reasonCode,
    reasonExplanation: record.reasonExplanation,
    reportedByUserId: record.reportedByUserId,
    reportedAt: record.reportedAt,
    resolutionStatus: record.resolutionStatus as
      | "open"
      | "resolved_short_ship"
      | "resolved_cancelled",
    targetQuarantineBinId: record.targetQuarantineBinId,
    resolvedByUserId: record.resolvedByUserId,
    resolvedAt: record.resolvedAt,
    resolutionReasonCode: record.resolutionReasonCode,
    resolutionReasonExplanation: record.resolutionReasonExplanation,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export class OutboundDiscrepancyRepository {
  async insertDiscrepancyInTx(
    transaction: unknown,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly outboundOrderId: string;
      readonly outboundOrderLineId: string;
      readonly skuId: string;
      readonly batchId: string | null;
      readonly sourcePackingBinId: string;
      readonly discrepancyKind: "shortage" | "damaged";
      readonly quantity: number;
      readonly reasonCode: string;
      readonly reasonExplanation: string | null;
      readonly reportedByUserId: string;
    },
  ): Promise<OutboundDiscrepancyEntity> {
    const tx = toDrizzleTransaction(transaction);
    const [row] = await tx
      .insert(outboundDiscrepancies)
      .values({
        ...input,
        resolutionStatus: "open",
      })
      .returning();
    if (!row) {
      throw new Error("OutboundDiscrepancy insert returned no row.");
    }
    return mapDiscrepancy(row);
  }

  async listOpenByOrderInTxForUpdate(
    transaction: unknown,
    warehouseId: string,
    orderId: string,
  ): Promise<readonly OutboundDiscrepancyEntity[]> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(outboundDiscrepancies)
      .where(
        and(
          eq(outboundDiscrepancies.warehouseId, warehouseId),
          eq(outboundDiscrepancies.outboundOrderId, orderId),
          eq(outboundDiscrepancies.resolutionStatus, "open"),
        ),
      )
      .orderBy(asc(outboundDiscrepancies.createdAt), asc(outboundDiscrepancies.id))
      .for("update");
    return rows.map(mapDiscrepancy);
  }

  async resolveOpenByOrderInTx(
    transaction: unknown,
    warehouseId: string,
    orderId: string,
    patch: {
      readonly resolutionStatus: "resolved_short_ship" | "resolved_cancelled";
      readonly targetQuarantineBinId: string | null;
      readonly resolvedByUserId: string;
      readonly resolvedAt: Date;
      readonly resolutionReasonCode: string;
      readonly resolutionReasonExplanation: string | null;
    },
  ): Promise<number> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .update(outboundDiscrepancies)
      .set({
        resolutionStatus: patch.resolutionStatus,
        targetQuarantineBinId: sql`CASE WHEN ${outboundDiscrepancies.discrepancyKind} = 'damaged' THEN ${patch.targetQuarantineBinId} ELSE NULL END`,
        resolvedByUserId: patch.resolvedByUserId,
        resolvedAt: patch.resolvedAt,
        resolutionReasonCode: patch.resolutionReasonCode,
        resolutionReasonExplanation: patch.resolutionReasonExplanation,
        updatedAt: sql`NOW()`,
      })
      .where(
        and(
          eq(outboundDiscrepancies.warehouseId, warehouseId),
          eq(outboundDiscrepancies.outboundOrderId, orderId),
          eq(outboundDiscrepancies.resolutionStatus, "open"),
        ),
      )
      .returning({ id: outboundDiscrepancies.id });
    return rows.length;
  }

  async countOpenDiscrepanciesInWarehouseInTx(
    transaction: unknown,
    warehouseId: string,
  ): Promise<number> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(outboundDiscrepancies)
      .where(
        and(
          eq(outboundDiscrepancies.warehouseId, warehouseId),
          eq(outboundDiscrepancies.resolutionStatus, "open"),
        ),
      );
    return rows[0]?.count ?? 0;
  }
}
