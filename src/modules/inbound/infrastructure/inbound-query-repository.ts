import { and, desc, eq, ilike, inArray, lt, or, sql } from "drizzle-orm";
import { getDatabase } from "@/shared/db/client";
import {
  asnLines,
  asns,
  batches,
  bins,
  inboundReceiptBatches,
  partners,
  quarantineDispositions,
  skuPackaging,
  skus,
  zones,
} from "@/shared/db/schema";
import { isValidUuid } from "@/shared/ids";
import type { AsnStatus } from "../domain";
import { clampInboundCursorLimit, type InboundCursorPage } from "./types";

function parseStrictCursor(
  cursor: string,
): { readonly createdAt: Date; readonly id: string } | null {
  const [createdIso, cursorId] = cursor.split("|");
  if (!createdIso || !cursorId || !isValidUuid(cursorId)) {
    return null;
  }
  const parsedDate = new Date(createdIso);
  if (Number.isNaN(parsedDate.getTime())) {
    return null;
  }
  return { createdAt: parsedDate, id: cursorId };
}

export interface AsnDirectoryItem {
  readonly id: string;
  readonly warehouseId: string;
  readonly asnNumber: string;
  readonly partnerId: string;
  readonly partnerName: string;
  readonly status: AsnStatus;
  readonly expectedArrivalDate: string | null;
  readonly lineCount: number;
  readonly totalExpectedQuantity: number;
  readonly createdAt: Date;
}

export interface AsnDetailView {
  readonly id: string;
  readonly warehouseId: string;
  readonly asnNumber: string;
  readonly partnerId: string;
  readonly partnerName: string;
  readonly status: AsnStatus;
  readonly expectedArrivalDate: string | null;
  readonly notes: string | null;
  readonly discrepancyReasonCode: string | null;
  readonly discrepancyReasonExplanation: string | null;
  readonly closureReasonCode: string | null;
  readonly closureReasonExplanation: string | null;
  readonly lines: readonly {
    readonly id: string;
    readonly skuId: string;
    readonly skuCode: string;
    readonly skuName: string;
    readonly barcode: string | null;
    readonly isBatchTracked: boolean;
    readonly isExpiryTracked: boolean;
    readonly skuPackagingId: string | null;
    readonly expectedQuantity: number;
    readonly goodQuantity: number;
    readonly defectQuantity: number;
    readonly quarantineQuantity: number;
  }[];
  readonly receiptBatches: readonly {
    readonly id: string;
    readonly asnLineId: string;
    readonly skuId: string;
    readonly batchId: string | null;
    readonly qualityStatus: string;
    readonly autoQuarantinedReason: string | null;
    readonly targetBinId: string;
    readonly quantity: number;
    readonly reasonCode: string | null;
    readonly createdAt: Date;
  }[];
}

export interface QuarantineDispositionDirectoryItem {
  readonly id: string;
  readonly quarantineBinId: string;
  readonly binAddress: string;
  readonly skuId: string;
  readonly skuCode: string;
  readonly skuName: string;
  readonly batchId: string | null;
  readonly batchNumber: string | null;
  readonly sourceQualityStatus: string;
  readonly action: string;
  readonly quantity: number;
  readonly reasonCode: string;
  readonly reasonExplanation: string | null;
  readonly createdAt: Date;
}

export class InboundQueryRepository {
  async listAsns(
    warehouseId: string,
    filters: {
      readonly status?: AsnStatus;
      readonly partnerId?: string;
      readonly skuId?: string;
      readonly search?: string;
      readonly cursor?: string;
      readonly limit?: number;
    },
  ): Promise<InboundCursorPage<AsnDirectoryItem>> {
    const database = getDatabase();
    const limit = clampInboundCursorLimit(filters.limit);
    const conditions = [eq(asns.warehouseId, warehouseId)];

    if (filters.status) {
      conditions.push(eq(asns.status, filters.status));
    }
    if (filters.partnerId && isValidUuid(filters.partnerId)) {
      conditions.push(eq(asns.partnerId, filters.partnerId));
    }
    if (filters.skuId && isValidUuid(filters.skuId)) {
      conditions.push(
        sql`EXISTS (SELECT 1 FROM asn_lines WHERE asn_lines.warehouse_id = ${asns.warehouseId} AND asn_lines.asn_id = ${asns.id} AND asn_lines.sku_id = ${filters.skuId})`,
      );
    }
    if (filters.search?.trim()) {
      const term = `%${filters.search.trim()}%`;
      const searchCond = or(ilike(asns.asnNumber, term), ilike(partners.name, term));
      if (searchCond) {
        conditions.push(searchCond);
      }
    }
    if (filters.cursor) {
      const parsedCursor = parseStrictCursor(filters.cursor);
      if (parsedCursor) {
        const cursorCondition = or(
          lt(asns.createdAt, parsedCursor.createdAt),
          and(eq(asns.createdAt, parsedCursor.createdAt), lt(asns.id, parsedCursor.id)),
        );
        if (cursorCondition) {
          conditions.push(cursorCondition);
        }
      }
    }

    const rows = await database
      .select({
        id: asns.id,
        warehouseId: asns.warehouseId,
        asnNumber: asns.asnNumber,
        partnerId: asns.partnerId,
        partnerName: partners.name,
        status: asns.status,
        expectedArrivalDate: asns.expectedArrivalDate,
        createdAt: asns.createdAt,
        lineCount: sql<number>`(SELECT COUNT(*)::int FROM asn_lines WHERE asn_lines.warehouse_id = ${asns.warehouseId} AND asn_lines.asn_id = ${asns.id})`,
        totalExpectedQuantity: sql<number>`COALESCE((SELECT SUM(expected_quantity)::int FROM asn_lines WHERE asn_lines.warehouse_id = ${asns.warehouseId} AND asn_lines.asn_id = ${asns.id}), 0)`,
      })
      .from(asns)
      .innerJoin(
        partners,
        and(eq(partners.warehouseId, asns.warehouseId), eq(partners.id, asns.partnerId)),
      )
      .where(and(...conditions))
      .orderBy(desc(asns.createdAt), desc(asns.id))
      .limit(limit + 1);

    const hasNext = rows.length > limit;
    const sliced = hasNext ? rows.slice(0, limit) : rows;
    const last = sliced[sliced.length - 1];

    return {
      items: sliced.map((row) => ({
        ...row,
        status: row.status as AsnStatus,
      })),
      hasNext,
      nextCursor: hasNext && last ? `${last.createdAt.toISOString()}|${last.id}` : null,
    };
  }

  async getAsnDetail(warehouseId: string, asnId: string): Promise<AsnDetailView | null> {
    const database = getDatabase();
    const asnRows = await database
      .select({
        id: asns.id,
        warehouseId: asns.warehouseId,
        asnNumber: asns.asnNumber,
        partnerId: asns.partnerId,
        partnerName: partners.name,
        status: asns.status,
        expectedArrivalDate: asns.expectedArrivalDate,
        notes: asns.notes,
        discrepancyReasonCode: asns.discrepancyReasonCode,
        discrepancyReasonExplanation: asns.discrepancyReasonExplanation,
        closureReasonCode: asns.closureReasonCode,
        closureReasonExplanation: asns.closureReasonExplanation,
      })
      .from(asns)
      .innerJoin(
        partners,
        and(eq(partners.warehouseId, asns.warehouseId), eq(partners.id, asns.partnerId)),
      )
      .where(and(eq(asns.warehouseId, warehouseId), eq(asns.id, asnId)))
      .limit(1);

    const asn = asnRows[0];
    if (!asn) {
      return null;
    }

    const lineRows = await database
      .select({
        id: asnLines.id,
        skuId: asnLines.skuId,
        skuCode: skus.skuCode,
        skuName: skus.name,
        barcode: skus.barcode,
        isBatchTracked: skus.trackBatches,
        isExpiryTracked: skus.requiresExpiry,
        skuPackagingId: asnLines.skuPackagingId,
        expectedQuantity: asnLines.expectedQuantity,
      })
      .from(asnLines)
      .innerJoin(skus, and(eq(skus.warehouseId, asnLines.warehouseId), eq(skus.id, asnLines.skuId)))
      .where(and(eq(asnLines.warehouseId, warehouseId), eq(asnLines.asnId, asnId)));

    const batchRows = await database
      .select({
        id: inboundReceiptBatches.id,
        asnLineId: inboundReceiptBatches.asnLineId,
        skuId: inboundReceiptBatches.skuId,
        batchId: inboundReceiptBatches.batchId,
        qualityStatus: inboundReceiptBatches.qualityStatus,
        autoQuarantinedReason: inboundReceiptBatches.autoQuarantinedReason,
        targetBinId: inboundReceiptBatches.targetBinId,
        quantity: inboundReceiptBatches.quantity,
        reasonCode: inboundReceiptBatches.reasonCode,
        createdAt: inboundReceiptBatches.createdAt,
      })
      .from(inboundReceiptBatches)
      .where(
        and(
          eq(inboundReceiptBatches.warehouseId, warehouseId),
          eq(inboundReceiptBatches.asnId, asnId),
        ),
      )
      .orderBy(desc(inboundReceiptBatches.createdAt), desc(inboundReceiptBatches.id));

    return {
      ...asn,
      status: asn.status as AsnStatus,
      lines: lineRows.map((line) => {
        let goodQuantity = 0;
        let defectQuantity = 0;
        let quarantineQuantity = 0;
        for (const receipt of batchRows) {
          if (receipt.asnLineId !== line.id) {
            continue;
          }
          if (receipt.qualityStatus === "good") {
            goodQuantity += receipt.quantity;
          } else if (receipt.qualityStatus === "defect") {
            defectQuantity += receipt.quantity;
          } else if (receipt.qualityStatus === "quarantine") {
            quarantineQuantity += receipt.quantity;
          }
        }
        return {
          ...line,
          goodQuantity,
          defectQuantity,
          quarantineQuantity,
        };
      }),
      receiptBatches: batchRows,
    };
  }

  async listQuarantineDispositions(
    warehouseId: string,
    filters: {
      readonly skuId?: string;
      readonly quarantineBinId?: string;
      readonly cursor?: string;
      readonly limit?: number;
    },
  ): Promise<InboundCursorPage<QuarantineDispositionDirectoryItem>> {
    const database = getDatabase();
    const limit = clampInboundCursorLimit(filters.limit);
    const conditions = [eq(quarantineDispositions.warehouseId, warehouseId)];

    if (filters.skuId && isValidUuid(filters.skuId)) {
      conditions.push(eq(quarantineDispositions.skuId, filters.skuId));
    }
    if (filters.quarantineBinId && isValidUuid(filters.quarantineBinId)) {
      conditions.push(eq(quarantineDispositions.quarantineBinId, filters.quarantineBinId));
    }
    if (filters.cursor) {
      const parsedCursor = parseStrictCursor(filters.cursor);
      if (parsedCursor) {
        const cursorCondition = or(
          lt(quarantineDispositions.createdAt, parsedCursor.createdAt),
          and(
            eq(quarantineDispositions.createdAt, parsedCursor.createdAt),
            lt(quarantineDispositions.id, parsedCursor.id),
          ),
        );
        if (cursorCondition) {
          conditions.push(cursorCondition);
        }
      }
    }

    const rows = await database
      .select({
        id: quarantineDispositions.id,
        quarantineBinId: quarantineDispositions.quarantineBinId,
        binAddress: bins.canonicalAddress,
        skuId: quarantineDispositions.skuId,
        skuCode: skus.skuCode,
        skuName: skus.name,
        batchId: quarantineDispositions.batchId,
        batchNumber: batches.batchNumber,
        sourceQualityStatus: quarantineDispositions.sourceQualityStatus,
        action: quarantineDispositions.action,
        quantity: quarantineDispositions.quantity,
        reasonCode: quarantineDispositions.reasonCode,
        reasonExplanation: quarantineDispositions.reasonExplanation,
        createdAt: quarantineDispositions.createdAt,
      })
      .from(quarantineDispositions)
      .innerJoin(
        bins,
        and(
          eq(bins.warehouseId, quarantineDispositions.warehouseId),
          eq(bins.id, quarantineDispositions.quarantineBinId),
        ),
      )
      .innerJoin(
        skus,
        and(
          eq(skus.warehouseId, quarantineDispositions.warehouseId),
          eq(skus.id, quarantineDispositions.skuId),
        ),
      )
      .leftJoin(
        batches,
        and(
          eq(batches.warehouseId, quarantineDispositions.warehouseId),
          eq(batches.id, quarantineDispositions.batchId),
        ),
      )
      .where(and(...conditions))
      .orderBy(desc(quarantineDispositions.createdAt), desc(quarantineDispositions.id))
      .limit(limit + 1);

    const hasNext = rows.length > limit;
    const sliced = hasNext ? rows.slice(0, limit) : rows;
    const last = sliced[sliced.length - 1];

    return {
      items: sliced,
      hasNext,
      nextCursor: hasNext && last ? `${last.createdAt.toISOString()}|${last.id}` : null,
    };
  }

  async listLabelMetadata(
    warehouseId: string,
    input: {
      readonly kind?: "sku" | "bin";
      readonly entityType?: "sku" | "bin" | "batch";
      readonly entityIds?: readonly string[];
      readonly batchId?: string;
      readonly search?: string;
      readonly limit?: number;
    },
  ) {
    const database = getDatabase();
    const limit = Math.min(50, clampInboundCursorLimit(input.limit));
    const searchPattern = input.search?.trim() ? `%${input.search.trim()}%` : null;
    const effectiveKind =
      input.entityType === "bin"
        ? "bin"
        : (input.kind ?? (input.entityType === "sku" ? "sku" : "sku"));
    const validEntityIds = (input.entityIds ?? []).filter((id) => isValidUuid(id));

    if (effectiveKind === "bin") {
      const conditions = [eq(bins.warehouseId, warehouseId), eq(bins.isActive, true)];
      if (validEntityIds.length > 0) {
        conditions.push(inArray(bins.id, validEntityIds));
      }
      if (searchPattern) {
        conditions.push(ilike(bins.canonicalAddress, searchPattern));
      }
      const rows = await database
        .select({
          id: bins.id,
          code: bins.canonicalAddress,
          title: zones.displayName,
          zoneType: zones.zoneType,
        })
        .from(bins)
        .innerJoin(zones, and(eq(zones.warehouseId, bins.warehouseId), eq(zones.id, bins.zoneId)))
        .where(and(...conditions))
        .limit(limit);
      return rows.map((row) => ({
        kind: "bin" as const,
        id: row.id,
        code: row.code,
        title: row.title,
        barcode: row.code,
        batchCode: null,
        expiryDate: null,
      }));
    }

    const conditions = [eq(skus.warehouseId, warehouseId), eq(skus.isActive, true)];
    if (validEntityIds.length > 0) {
      conditions.push(inArray(skus.id, validEntityIds));
    }
    if (searchPattern) {
      const searchCond = or(ilike(skus.skuCode, searchPattern), ilike(skus.name, searchPattern));
      if (searchCond) {
        conditions.push(searchCond);
      }
    }
    const rows = await database
      .select({
        id: skus.id,
        code: skus.skuCode,
        title: skus.name,
        barcode: skus.barcode,
      })
      .from(skus)
      .where(and(...conditions))
      .limit(limit);

    let resolvedBatch: { batchNumber: string; expiryDate: string | null } | null = null;
    if (input.batchId && isValidUuid(input.batchId)) {
      const batchRows = await database
        .select({ batchNumber: batches.batchNumber, expiryDate: batches.expiryDate })
        .from(batches)
        .where(and(eq(batches.warehouseId, warehouseId), eq(batches.id, input.batchId)))
        .limit(1);
      resolvedBatch = batchRows[0] ?? null;
    }

    // Keep skuPackaging import referenced for receiving packaging lookups.
    void skuPackaging;

    return rows.map((row) => ({
      kind: "sku" as const,
      id: row.id,
      code: row.code,
      title: row.title,
      barcode: row.barcode,
      batchCode: resolvedBatch?.batchNumber ?? null,
      expiryDate: resolvedBatch?.expiryDate ?? null,
    }));
  }

  async listActiveSkuPackaging(warehouseId: string): Promise<
    readonly {
      readonly id: string;
      readonly skuId: string;
      readonly label: string;
      readonly barcode: string | null;
      readonly baseUomMultiplier: number;
    }[]
  > {
    const database = getDatabase();
    return database
      .select({
        id: skuPackaging.id,
        skuId: skuPackaging.skuId,
        label: skuPackaging.tierName,
        barcode: skuPackaging.barcode,
        baseUomMultiplier: skuPackaging.baseUomMultiplier,
      })
      .from(skuPackaging)
      .where(and(eq(skuPackaging.warehouseId, warehouseId), eq(skuPackaging.isActive, true)));
  }
}
