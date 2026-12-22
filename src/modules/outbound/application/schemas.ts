import { z } from "zod";
import {
  CHECKER_DISCREPANCY_REASON_CODES,
  OUTBOUND_CANCEL_REASON_CODES,
  OUTBOUND_ORDER_STATUSES,
  SHORT_SHIP_REASON_CODES,
  SUPERVISOR_HOLD_RESOLUTION_REASON_CODES,
} from "../domain";

export const outboundOrderLineInputSchema = z.preprocess(
  (raw) => {
    if (raw && typeof raw === "object" && "requestedQuantity" in raw && !("quantity" in raw)) {
      const record = raw as Record<string, unknown>;
      return { ...record, quantity: record.requestedQuantity };
    }
    return raw;
  },
  z.object({
    skuId: z.string().uuid(),
    skuPackagingId: z.string().uuid().nullable().optional(),
    quantity: z.number().int().positive(),
  }),
);

export const createOutboundOrderSchema = z.object({
  orderNumber: z
    .string()
    .trim()
    .regex(
      /^[A-Z0-9_-]{1,40}$/,
      "Order number must be 1..40 uppercase alphanumeric, _ or - characters.",
    ),
  partnerId: z.string().uuid(),
  notes: z.string().max(1000).nullable().optional(),
  lines: z.array(outboundOrderLineInputSchema).min(1),
});

export const updateNewOutboundOrderSchema = z.object({
  partnerId: z.string().uuid(),
  notes: z.string().max(1000).nullable().optional(),
  lines: z.array(outboundOrderLineInputSchema).min(1),
});

export const setOutboundVipSchema = z.object({
  isVip: z.boolean(),
});

export const cancelOutboundOrderSchema = z.preprocess(
  (raw) => {
    if (raw && typeof raw === "object") {
      const record = raw as Record<string, unknown>;
      return {
        ...record,
        reasonCode: record.reasonCode ?? record.cancelReasonCode ?? undefined,
        reasonExplanation: record.reasonExplanation ?? record.cancelReasonExplanation,
      };
    }
    return raw;
  },
  z.object({
    reasonCode: z
      .enum(OUTBOUND_CANCEL_REASON_CODES)
      .nullable()
      .optional()
      .transform((v) => v ?? undefined),
    reasonExplanation: z.string().nullable().optional(),
  }),
);

export const listOutboundOrdersFilterSchema = z.object({
  status: z.enum(OUTBOUND_ORDER_STATUSES).optional(),
  partnerId: z.string().optional(),
  skuId: z.string().optional(),
  isVip: z.boolean().optional(),
  isShortShipped: z.boolean().optional(),
  hasHold: z.boolean().optional(),
  search: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export const confirmPickStopSchema = z.preprocess(
  (raw) => {
    if (raw && typeof raw === "object") {
      const record = raw as Record<string, unknown>;
      return {
        ...record,
        scannedBatchId: record.scannedBatchId ?? record.confirmedBatchId,
      };
    }
    return raw;
  },
  z
    .object({
      allocationId: z.string().uuid(),
      scannedBinId: z.string().uuid().optional(),
      scannedBinBarcode: z.string().trim().min(1).optional(),
      scannedSkuId: z.string().uuid().optional(),
      scannedItemBarcode: z.string().trim().min(1).optional(),
      scannedBatchId: z.string().uuid().nullable().optional(),
      quantity: z.number().int().positive(),
    })
    .refine(
      (data) => Boolean(data.scannedBinId || data.scannedBinBarcode),
      "Either scannedBinId or scannedBinBarcode is required.",
    )
    .refine(
      (data) => Boolean(data.scannedSkuId || data.scannedItemBarcode),
      "Either scannedSkuId or scannedItemBarcode is required.",
    ),
);

export const reportShortPickSchema = z.object({
  allocationId: z.string().uuid(),
  foundQuantity: z.number().int().min(0),
  shortShipReasonCode: z.enum(SHORT_SHIP_REASON_CODES).nullable().optional(),
  shortShipReasonExplanation: z.string().nullable().optional(),
});

export const finalizeShortPickSchema = z.preprocess(
  (raw) => {
    if (raw && typeof raw === "object") {
      const record = raw as Record<string, unknown>;
      return {
        ...record,
        reasonCode: record.reasonCode ?? record.shortShipReasonCode,
        reasonExplanation: record.reasonExplanation ?? record.shortShipReasonExplanation,
      };
    }
    return raw;
  },
  z.object({
    reasonCode: z.enum(SHORT_SHIP_REASON_CODES),
    reasonExplanation: z.string().nullable().optional(),
  }),
);

export const dropOffPickToPackingSchema = z.object({
  packingBinId: z.string().uuid(),
});

export const checkerVerifySchema = z.object({
  verifiedItems: z
    .array(
      z.preprocess(
        (raw) => {
          if (raw && typeof raw === "object") {
            const record = raw as Record<string, unknown>;
            return { ...record, quantity: record.quantity ?? record.verifiedQuantity };
          }
          return raw;
        },
        z.object({
          outboundOrderLineId: z.string().uuid(),
          skuId: z.string().uuid(),
          batchId: z.string().uuid().nullable(),
          quantity: z.number().int().positive(),
        }),
      ),
    )
    .min(1),
});

export const checkerDiscrepancyItemSchema = z.object({
  outboundOrderLineId: z.string().uuid(),
  skuId: z.string().uuid(),
  batchId: z.string().uuid().nullable(),
  sourcePackingBinId: z.string().uuid().nullable().optional(),
  discrepancyKind: z.enum(["shortage", "damaged"]),
  quantity: z.number().int().positive(),
  reasonCode: z.enum(CHECKER_DISCREPANCY_REASON_CODES),
  reasonExplanation: z.string().nullable().optional(),
});

export const checkerFlagDiscrepancySchema = z.union([
  z.object({
    items: z.array(checkerDiscrepancyItemSchema).min(1),
  }),
  checkerDiscrepancyItemSchema,
]);

export const supervisorResolveHoldSchema = z.preprocess(
  (raw) => {
    if (raw && typeof raw === "object") {
      const record = raw as Record<string, unknown>;
      return {
        ...record,
        reasonCode: record.reasonCode ?? record.resolutionReasonCode,
        quarantineBinId: record.quarantineBinId ?? record.targetQuarantineBinId,
        reasonExplanation:
          record.reasonExplanation ??
          record.resolutionExplanation ??
          record.shortShipReasonExplanation ??
          record.cancelReasonExplanation,
      };
    }
    return raw;
  },
  z.object({
    action: z.enum(["reallocated_resumed", "approved_short_ship", "cancelled"]),
    reasonCode: z.enum(SUPERVISOR_HOLD_RESOLUTION_REASON_CODES),
    reasonExplanation: z.string().nullable().optional(),
    quarantineBinId: z.string().uuid().nullable().optional(),
    shortShipReasonCode: z.enum(SHORT_SHIP_REASON_CODES).nullable().optional(),
    cancelReasonCode: z.enum(OUTBOUND_CANCEL_REASON_CODES).nullable().optional(),
  }),
);

export const packAndStageOrderSchema = z.object({
  expeditionBinId: z.string().uuid(),
  parcels: z
    .array(
      z.object({
        parcelSequence: z.number().int().positive().optional(),
        items: z
          .array(
            z.object({
              outboundOrderLineId: z.string().uuid(),
              skuId: z.string().uuid(),
              batchId: z.string().uuid().nullable(),
              quantity: z.number().int().positive(),
            }),
          )
          .min(1),
      }),
    )
    .min(1)
    .max(50),
});

export const confirmShipmentSchema = z.object({
  scannedParcelBarcodes: z
    .array(
      z
        .string()
        .trim()
        .regex(/^[A-Z0-9_-]{1,64}$/, "Parcel barcode must match ^[A-Z0-9_-]{1,64}$."),
    )
    .min(1)
    .refine(
      (barcodes) => new Set(barcodes).size === barcodes.length,
      "Duplicate parcel barcodes are not permitted.",
    ),
});
