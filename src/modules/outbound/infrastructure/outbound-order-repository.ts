import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { outboundOrderLines, outboundOrders } from "@/shared/db/schema";
import type {
  OutboundHoldKind,
  OutboundHoldResolutionAction,
  OutboundOrderStatus,
} from "../domain";
import {
  type OutboundOrderEntity,
  type OutboundOrderLineEntity,
  toDrizzleTransaction,
} from "./types";

function mapOrder(record: typeof outboundOrders.$inferSelect): OutboundOrderEntity {
  return {
    id: record.id,
    warehouseId: record.warehouseId,
    orderNumber: record.orderNumber,
    partnerId: record.partnerId,
    status: record.status as OutboundOrderStatus,
    isVip: record.isVip,
    isShortShipped: record.isShortShipped,
    notes: record.notes,
    holdKind: (record.holdKind as OutboundHoldKind | null) ?? null,
    holdReasonCode: record.holdReasonCode,
    holdReasonExplanation: record.holdReasonExplanation,
    holdSetByUserId: record.holdSetByUserId,
    holdSetAt: record.holdSetAt,
    holdResolutionAction:
      (record.holdResolutionAction as OutboundHoldResolutionAction | null) ?? null,
    holdResolutionReasonCode: record.holdResolutionReasonCode,
    holdResolutionExplanation: record.holdResolutionExplanation,
    holdResolvedByUserId: record.holdResolvedByUserId,
    holdResolvedAt: record.holdResolvedAt,
    shortShipReasonCode: record.shortShipReasonCode,
    shortShipReasonExplanation: record.shortShipReasonExplanation,
    cancelReasonCode: record.cancelReasonCode,
    cancelReasonExplanation: record.cancelReasonExplanation,
    createdByUserId: record.createdByUserId,
    allocatedByUserId: record.allocatedByUserId,
    allocatedAt: record.allocatedAt,
    pickingStartedAt: record.pickingStartedAt,
    pickedAt: record.pickedAt,
    checkedByUserId: record.checkedByUserId,
    checkedAt: record.checkedAt,
    packedByUserId: record.packedByUserId,
    packedAt: record.packedAt,
    shippedByUserId: record.shippedByUserId,
    shippedAt: record.shippedAt,
    cancelledByUserId: record.cancelledByUserId,
    cancelledAt: record.cancelledAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export class OutboundOrderRepository {
  async insertOrderWithLinesInTx(
    transaction: unknown,
    input: {
      readonly order: {
        readonly id: string;
        readonly warehouseId: string;
        readonly orderNumber: string;
        readonly partnerId: string;
        readonly isVip: boolean;
        readonly notes: string | null;
        readonly createdByUserId: string;
      };
      readonly lines: readonly {
        readonly id: string;
        readonly skuId: string;
        readonly skuPackagingId: string | null;
        readonly requestedQuantity: number;
      }[];
    },
  ): Promise<{
    readonly order: OutboundOrderEntity;
    readonly lines: readonly OutboundOrderLineEntity[];
  }> {
    const tx = toDrizzleTransaction(transaction);
    const [orderRow] = await tx
      .insert(outboundOrders)
      .values({
        id: input.order.id,
        warehouseId: input.order.warehouseId,
        orderNumber: input.order.orderNumber,
        partnerId: input.order.partnerId,
        status: "new",
        isVip: input.order.isVip,
        notes: input.order.notes,
        createdByUserId: input.order.createdByUserId,
      })
      .returning();
    if (!orderRow) {
      throw new Error("OutboundOrder insert returned no row.");
    }

    const lineRows =
      input.lines.length > 0
        ? await tx
            .insert(outboundOrderLines)
            .values(
              input.lines.map((line) => ({
                id: line.id,
                warehouseId: input.order.warehouseId,
                outboundOrderId: input.order.id,
                skuId: line.skuId,
                skuPackagingId: line.skuPackagingId,
                requestedQuantity: line.requestedQuantity,
              })),
            )
            .returning()
        : [];

    return { order: mapOrder(orderRow), lines: lineRows };
  }

  async findByIdInTxForUpdate(
    transaction: unknown,
    warehouseId: string,
    orderId: string,
  ): Promise<OutboundOrderEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .select()
      .from(outboundOrders)
      .where(and(eq(outboundOrders.warehouseId, warehouseId), eq(outboundOrders.id, orderId)))
      .for("update")
      .limit(1);
    return rows[0] ? mapOrder(rows[0]) : null;
  }

  async listLinesByOrderInTxForUpdate(
    transaction: unknown,
    warehouseId: string,
    orderId: string,
  ): Promise<readonly OutboundOrderLineEntity[]> {
    const tx = toDrizzleTransaction(transaction);
    return tx
      .select()
      .from(outboundOrderLines)
      .where(
        and(
          eq(outboundOrderLines.warehouseId, warehouseId),
          eq(outboundOrderLines.outboundOrderId, orderId),
        ),
      )
      .orderBy(asc(outboundOrderLines.createdAt), asc(outboundOrderLines.id))
      .for("update");
  }

  async replaceOrderLinesInTx(
    transaction: unknown,
    warehouseId: string,
    orderId: string,
    patch: { readonly partnerId: string; readonly isVip: boolean; readonly notes: string | null },
    lines: readonly {
      readonly id: string;
      readonly skuId: string;
      readonly skuPackagingId: string | null;
      readonly requestedQuantity: number;
    }[],
  ): Promise<{
    readonly order: OutboundOrderEntity;
    readonly lines: readonly OutboundOrderLineEntity[];
  }> {
    const tx = toDrizzleTransaction(transaction);
    const [orderRow] = await tx
      .update(outboundOrders)
      .set({
        partnerId: patch.partnerId,
        isVip: patch.isVip,
        notes: patch.notes,
        updatedAt: sql`NOW()`,
      })
      .where(and(eq(outboundOrders.warehouseId, warehouseId), eq(outboundOrders.id, orderId)))
      .returning();
    if (!orderRow) {
      throw new Error("OutboundOrder update returned no row.");
    }

    await tx
      .delete(outboundOrderLines)
      .where(
        and(
          eq(outboundOrderLines.warehouseId, warehouseId),
          eq(outboundOrderLines.outboundOrderId, orderId),
        ),
      );

    const lineRows =
      lines.length > 0
        ? await tx
            .insert(outboundOrderLines)
            .values(
              lines.map((line) => ({
                id: line.id,
                warehouseId,
                outboundOrderId: orderId,
                skuId: line.skuId,
                skuPackagingId: line.skuPackagingId,
                requestedQuantity: line.requestedQuantity,
              })),
            )
            .returning()
        : [];

    return { order: mapOrder(orderRow), lines: lineRows };
  }

  async deleteNewOrderInTx(
    transaction: unknown,
    warehouseId: string,
    orderId: string,
  ): Promise<boolean> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .delete(outboundOrders)
      .where(
        and(
          eq(outboundOrders.warehouseId, warehouseId),
          eq(outboundOrders.id, orderId),
          eq(outboundOrders.status, "new"),
        ),
      )
      .returning({ id: outboundOrders.id });
    return rows.length > 0;
  }

  async updateOrderInTx(
    transaction: unknown,
    warehouseId: string,
    orderId: string,
    patch: Partial<{
      readonly status: OutboundOrderStatus;
      readonly isVip: boolean;
      readonly isShortShipped: boolean;
      readonly holdKind: OutboundHoldKind | null;
      readonly holdReasonCode: string | null;
      readonly holdReasonExplanation: string | null;
      readonly holdSetByUserId: string | null;
      readonly holdSetAt: Date | null;
      readonly holdResolutionAction: OutboundHoldResolutionAction | null;
      readonly holdResolutionReasonCode: string | null;
      readonly holdResolutionExplanation: string | null;
      readonly holdResolvedByUserId: string | null;
      readonly holdResolvedAt: Date | null;
      readonly shortShipReasonCode: string | null;
      readonly shortShipReasonExplanation: string | null;
      readonly cancelReasonCode: string | null;
      readonly cancelReasonExplanation: string | null;
      readonly allocatedByUserId: string | null;
      readonly allocatedAt: Date | null;
      readonly pickingStartedAt: Date | null;
      readonly pickedAt: Date | null;
      readonly checkedByUserId: string | null;
      readonly checkedAt: Date | null;
      readonly packedByUserId: string | null;
      readonly packedAt: Date | null;
      readonly shippedByUserId: string | null;
      readonly shippedAt: Date | null;
      readonly cancelledByUserId: string | null;
      readonly cancelledAt: Date | null;
    }>,
  ): Promise<OutboundOrderEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .update(outboundOrders)
      .set({
        ...patch,
        updatedAt: sql`NOW()`,
      })
      .where(and(eq(outboundOrders.warehouseId, warehouseId), eq(outboundOrders.id, orderId)))
      .returning();
    return rows[0] ? mapOrder(rows[0]) : null;
  }

  async transitionPackedToShippedSingleWinnerInTx(
    transaction: unknown,
    warehouseId: string,
    orderId: string,
    actorUserId: string,
    shippedAt: Date,
  ): Promise<OutboundOrderEntity | null> {
    const tx = toDrizzleTransaction(transaction);
    const rows = await tx
      .update(outboundOrders)
      .set({
        status: "shipped",
        shippedByUserId: actorUserId,
        shippedAt,
        updatedAt: sql`NOW()`,
      })
      .where(
        and(
          eq(outboundOrders.warehouseId, warehouseId),
          eq(outboundOrders.id, orderId),
          eq(outboundOrders.status, "packed"),
          isNull(outboundOrders.holdKind),
        ),
      )
      .returning();
    return rows[0] ? mapOrder(rows[0]) : null;
  }
}
