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
    skuId: z.string().min(1),
    skuPackagingId: z.string().min(1).nullable().optional(),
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
  partnerId: z.string().min(1),
  notes: z.string().max(1000).nullable().optional(),
  lines: z.array(outboundOrderLineInputSchema).min(1),
});

export const updateNewOutboundOrderSchema = z.object({
  partnerId: z.string().min(1),
  notes: z.string().max(1000).nullable().optional(),
  lines: z.array(outboundOrderLineInputSchema).min(1),
});

export const setOutboundVipSchema = z.object({
  isVip: z.boolean(),
});

export const cancelOutboundOrderSchema = z.object({
  reasonCode: z.enum(OUTBOUND_CANCEL_REASON_CODES).optional(),
  reasonExplanation: z.string().nullable().optional(),
});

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

export const confirmPickStopSchema = z.object({
  allocationId: z.string().min(1),
  scannedBinId: z.string().min(1),
  scannedSkuId: z.string().min(1),
  scannedBatchId: z.string().nullable().optional(),
  quantity: z.number().int().positive(),
});

export const reportShortPickSchema = z.object({
  allocationId: z.string().min(1),
  foundQuantity: z.number().int().min(0),
});

export const finalizeShortPickSchema = z.object({
  reasonCode: z.enum(SHORT_SHIP_REASON_CODES),
  reasonExplanation: z.string().nullable().optional(),
});

export const dropOffPickToPackingSchema = z.object({
  packingBinId: z.string().min(1),
});

export const checkerVerifySchema = z.object({
  verifiedItems: z
    .array(
      z.object({
        outboundOrderLineId: z.string().min(1),
        skuId: z.string().min(1),
        batchId: z.string().nullable(),
        quantity: z.number().int().positive(),
      }),
    )
    .min(1),
});

export const checkerFlagDiscrepancySchema = z.object({
  outboundOrderLineId: z.string().min(1),
  skuId: z.string().min(1),
  batchId: z.string().nullable(),
  discrepancyKind: z.enum(["shortage", "damaged"]),
  quantity: z.number().int().positive(),
  reasonCode: z.enum(CHECKER_DISCREPANCY_REASON_CODES),
  reasonExplanation: z.string().nullable().optional(),
});

export const supervisorResolveHoldSchema = z.object({
  action: z.enum(["reallocated_resumed", "approved_short_ship", "cancelled"]),
  reasonCode: z.enum(SUPERVISOR_HOLD_RESOLUTION_REASON_CODES),
  reasonExplanation: z.string().nullable().optional(),
  quarantineBinId: z.string().nullable().optional(),
  shortShipReasonCode: z.enum(SHORT_SHIP_REASON_CODES).nullable().optional(),
  cancelReasonCode: z.enum(OUTBOUND_CANCEL_REASON_CODES).nullable().optional(),
});

export const packAndStageOrderSchema = z.object({
  expeditionBinId: z.string().min(1),
  parcels: z
    .array(
      z.object({
        items: z
          .array(
            z.object({
              outboundOrderLineId: z.string().min(1),
              skuId: z.string().min(1),
              batchId: z.string().nullable(),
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
