import { and, asc, eq } from "drizzle-orm";
import { asnLines, asns } from "@/shared/db/schema";
import type { AsnStatus, ClosureReasonCode, DiscrepancyReasonCode } from "../domain";
import { type AsnEntity, type AsnLineEntity, toDrizzleTransaction } from "./types";

function mapAsnRecord(record: typeof asns.$inferSelect): AsnEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    asnNumber: record.asnNumber,
    partnerId: record.partnerId,
    status: record.status as AsnStatus,
    expectedArrivalDate: record.expectedArrivalDate,
    notes: record.notes,
    discrepancyReasonCode: (record.discrepancyReasonCode as DiscrepancyReasonCode | null) ?? null,
    discrepancyReasonExplanation: record.discrepancyReasonExplanation,
    closureReasonCode: (record.closureReasonCode as ClosureReasonCode | null) ?? null,
    closureReasonExplanation: record.closureReasonExplanation,
    createdByUserId: record.createdByUserId,
    releasedByUserId: record.releasedByUserId,
    releasedAt: record.releasedAt,
    receivingStartedAt: record.receivingStartedAt,
    receivingFinishedAt: record.receivingFinishedAt,
    closedByUserId: record.closedByUserId,
    closedAt: record.closedAt,
    cancelledByUserId: record.cancelledByUserId,
    cancelledAt: record.cancelledAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function mapAsnLineRecord(record: typeof asnLines.$inferSelect): AsnLineEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    asnId: record.asnId,
    skuId: record.skuId,
    skuPackagingId: record.skuPackagingId,
    expectedQuantity: record.expectedQuantity,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export class AsnRepository {
  async findByIdInTxForUpdate(
    transaction: unknown,
    warehouseId: string,
    asnId: string,
  ): Promise<AsnEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(asns)
      .where(and(eq(asns.warehouseId, warehouseId), eq(asns.id, asnId)))
      .for("update");
    return rows[0] ? mapAsnRecord(rows[0]) : null;
  }

  async listLinesByAsnInTx(
    transaction: unknown,
    warehouseId: string,
    asnId: string,
  ): Promise<readonly AsnLineEntity[]> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(asnLines)
      .where(and(eq(asnLines.warehouseId, warehouseId), eq(asnLines.asnId, asnId)))
      .orderBy(asc(asnLines.createdAt), asc(asnLines.id));
    return rows.map(mapAsnLineRecord);
  }

  async insertAsnWithLinesInTx(
    transaction: unknown,
    input: {
      readonly id: string;
      readonly warehouseId: string;
      readonly asnNumber: string;
      readonly partnerId: string;
      readonly expectedArrivalDate: string | null;
      readonly notes: string | null;
      readonly createdByUserId: string;
      readonly lines: readonly {
        readonly id: string;
        readonly skuId: string;
        readonly skuPackagingId: string | null;
        readonly expectedQuantity: number;
      }[];
    },
  ): Promise<{ readonly asn: AsnEntity; readonly lines: readonly AsnLineEntity[] }> {
    const tx = toDrizzleTransaction(transaction);
    const asnRows = await tx
      .insert(asns)
      .values({
        id: input.id,
        warehouseId: input.warehouseId,
        asnNumber: input.asnNumber,
        partnerId: input.partnerId,
        status: "draft",
        expectedArrivalDate: input.expectedArrivalDate,
        notes: input.notes,
        createdByUserId: input.createdByUserId,
      })
      .returning();

    const createdAsn = asnRows[0];
    if (!createdAsn) {
      throw new Error("ASN insert returned no row.");
    }

    const lineRows = await tx
      .insert(asnLines)
      .values(
        input.lines.map((line) => ({
          id: line.id,
          warehouseId: input.warehouseId,
          asnId: createdAsn.id,
          skuId: line.skuId,
          skuPackagingId: line.skuPackagingId,
          expectedQuantity: line.expectedQuantity,
        })),
      )
      .returning();

    return {
      asn: mapAsnRecord(createdAsn),
      lines: lineRows.map(mapAsnLineRecord),
    };
  }

  async updateDraftAsnInTx(
    transaction: unknown,
    warehouseId: string,
    asnId: string,
    input: {
      readonly asnNumber: string;
      readonly partnerId: string;
      readonly expectedArrivalDate: string | null;
      readonly notes: string | null;
      readonly lines: readonly {
        readonly id: string;
        readonly skuId: string;
        readonly skuPackagingId: string | null;
        readonly expectedQuantity: number;
      }[];
    },
  ): Promise<{ readonly asn: AsnEntity; readonly lines: readonly AsnLineEntity[] } | null> {
    const tx = toDrizzleTransaction(transaction);
    const updatedRows = await tx
      .update(asns)
      .set({
        asnNumber: input.asnNumber,
        partnerId: input.partnerId,
        expectedArrivalDate: input.expectedArrivalDate,
        notes: input.notes,
        updatedAt: new Date(),
      })
      .where(and(eq(asns.warehouseId, warehouseId), eq(asns.id, asnId)))
      .returning();

    const updatedAsn = updatedRows[0];
    if (!updatedAsn) {
      return null;
    }

    await tx
      .delete(asnLines)
      .where(and(eq(asnLines.warehouseId, warehouseId), eq(asnLines.asnId, asnId)));

    const insertedLines = await tx
      .insert(asnLines)
      .values(
        input.lines.map((line) => ({
          id: line.id,
          warehouseId,
          asnId,
          skuId: line.skuId,
          skuPackagingId: line.skuPackagingId,
          expectedQuantity: line.expectedQuantity,
        })),
      )
      .returning();

    return {
      asn: mapAsnRecord(updatedAsn),
      lines: insertedLines.map(mapAsnLineRecord),
    };
  }

  async deleteDraftAsnInTx(
    transaction: unknown,
    warehouseId: string,
    asnId: string,
  ): Promise<boolean> {
    const tx = toDrizzleTransaction(transaction);
    const deleted = await tx
      .delete(asns)
      .where(and(eq(asns.warehouseId, warehouseId), eq(asns.id, asnId)))
      .returning({ id: asns.id });
    return deleted.length > 0;
  }

  async updateAsnStatusInTx(
    transaction: unknown,
    warehouseId: string,
    asnId: string,
    patch: {
      readonly status: AsnStatus;
      readonly discrepancyReasonCode?: DiscrepancyReasonCode | null;
      readonly discrepancyReasonExplanation?: string | null;
      readonly closureReasonCode?: ClosureReasonCode | null;
      readonly closureReasonExplanation?: string | null;
      readonly releasedByUserId?: string | null;
      readonly releasedAt?: Date | null;
      readonly receivingStartedAt?: Date | null;
      readonly receivingFinishedAt?: Date | null;
      readonly closedByUserId?: string | null;
      readonly closedAt?: Date | null;
      readonly cancelledByUserId?: string | null;
      readonly cancelledAt?: Date | null;
    },
  ): Promise<AsnEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .update(asns)
      .set({
        ...patch,
        updatedAt: new Date(),
      })
      .where(and(eq(asns.warehouseId, warehouseId), eq(asns.id, asnId)))
      .returning();
    return rows[0] ? mapAsnRecord(rows[0]) : null;
  }
}
