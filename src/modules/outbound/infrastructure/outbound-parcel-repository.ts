import { and, asc, eq, sql } from "drizzle-orm";
import { outboundShippingParcelItems, outboundShippingParcels } from "@/shared/db/schema";
import {
  type OutboundShippingParcelEntity,
  type OutboundShippingParcelItemEntity,
  toDrizzleTransaction,
} from "./types";

function mapParcel(
  record: typeof outboundShippingParcels.$inferSelect,
): OutboundShippingParcelEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    outboundOrderId: record.outboundOrderId,
    parcelSequence: record.parcelSequence,
    totalParcels: record.totalParcels,
    parcelBarcode: record.parcelBarcode,
    expeditionBinId: record.expeditionBinId,
    status: record.status as "active" | "shipped" | "voided",
    packedByUserId: record.packedByUserId,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export class OutboundParcelRepository {
  async insertParcelsBatchInTx(
    transaction: unknown,
    parcels: readonly {
      readonly id: string;
      readonly warehouseId: string;
      readonly outboundOrderId: string;
      readonly parcelSequence: number;
      readonly totalParcels: number;
      readonly parcelBarcode: string;
      readonly expeditionBinId: string;
      readonly packedByUserId: string;
    }[],
    items: readonly {
      readonly id: string;
      readonly warehouseId: string;
      readonly parcelId: string;
      readonly outboundOrderLineId: string;
      readonly skuId: string;
      readonly batchId: string | null;
      readonly quantity: number;
    }[],
  ): Promise<{
    readonly parcels: readonly OutboundShippingParcelEntity[];
    readonly items: readonly OutboundShippingParcelItemEntity[];
  }> {
    const tx = toDrizzleTransaction(transaction);
    const parcelRows =
      parcels.length > 0
        ? await tx
            .insert(outboundShippingParcels)
            .values([...parcels])
            .returning()
        : [];
    const itemRows =
      items.length > 0
        ? await tx
            .insert(outboundShippingParcelItems)
            .values([...items])
            .returning()
        : [];

    return {
      parcels: parcelRows.map(mapParcel),
      items: itemRows,
    };
  }

  async listParcelsByOrderInTxForUpdate(
    transaction: unknown,
    warehouseId: string,
    orderId: string,
  ): Promise<readonly OutboundShippingParcelEntity[]> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(outboundShippingParcels)
      .where(
        and(
          eq(outboundShippingParcels.warehouseId, warehouseId),
          eq(outboundShippingParcels.outboundOrderId, orderId),
        ),
      )
      .orderBy(asc(outboundShippingParcels.parcelSequence))
      .for("update");
    return rows.map(mapParcel);
  }

  async updateParcelsStatusByOrderInTx(
    transaction: unknown,
    warehouseId: string,
    orderId: string,
    status: "shipped" | "voided",
  ): Promise<number> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .update(outboundShippingParcels)
      .set({
        status,
        updatedAt: sql`NOW()`,
      })
      .where(
        and(
          eq(outboundShippingParcels.warehouseId, warehouseId),
          eq(outboundShippingParcels.outboundOrderId, orderId),
          eq(outboundShippingParcels.status, "active"),
        ),
      )
      .returning({ id: outboundShippingParcels.id });
    return rows.length;
  }
}
