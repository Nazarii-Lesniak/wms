import { z } from "zod";
import {
  ALLOCATION_MODES,
  MAX_POSTGRES_INT4,
  PUTAWAY_RULE_KINDS,
  QUALITY_STATUSES,
  REASON_CODES,
} from "../domain";

const uuidSchema = z.string().uuid();
const nullableUuidSchema = uuidSchema.nullable().optional().default(null);

export const putawayRuleCreateSchema = z
  .object({
    ruleKind: z.enum(PUTAWAY_RULE_KINDS),
    staticBinId: nullableUuidSchema,
    skuId: nullableUuidSchema,
    skuCategoryId: nullableUuidSchema,
    targetZoneId: nullableUuidSchema,
    minTierLevel: z.number().int().min(1).max(99).nullable().optional().default(null),
    maxTierLevel: z.number().int().min(1).max(99).nullable().optional().default(null),
    allowMixedSku: z.boolean().optional().default(true),
    allowMixedBatch: z.boolean().optional().default(true),
    priorityRank: z.number().int().min(1).max(MAX_POSTGRES_INT4),
  })
  .superRefine((value, context) => {
    if (
      value.minTierLevel !== null &&
      value.maxTierLevel !== null &&
      value.minTierLevel > value.maxTierLevel
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["minTierLevel"],
        message: "Minimum tier level cannot exceed maximum tier level.",
      });
    }
    if (value.ruleKind === "static_bin") {
      if (!value.staticBinId) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["staticBinId"],
          message: "Static bin is required.",
        });
      }
      if (!value.skuId) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["skuId"],
          message: "Primary SKU is required.",
        });
      }
      return;
    }
    if (!value.skuId && !value.skuCategoryId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["skuId"],
        message: "Dynamic rule requires SKU or SKU Category.",
      });
    }
    const hasConstraint =
      value.targetZoneId !== null ||
      value.minTierLevel !== null ||
      value.maxTierLevel !== null ||
      !value.allowMixedSku ||
      !value.allowMixedBatch;
    if (!hasConstraint) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetZoneId"],
        message: "Dynamic rule requires at least one placement criterion.",
      });
    }
  });

export const putawayRuleUpdateSchema = z
  .object({
    targetZoneId: uuidSchema.nullable().optional(),
    minTierLevel: z.number().int().min(1).max(99).nullable().optional(),
    maxTierLevel: z.number().int().min(1).max(99).nullable().optional(),
    allowMixedSku: z.boolean().optional(),
    allowMixedBatch: z.boolean().optional(),
    priorityRank: z.number().int().min(1).max(MAX_POSTGRES_INT4).optional(),
    isActive: z.boolean().optional(),
  })
  .superRefine((value, context) => {
    if (
      value.minTierLevel !== undefined &&
      value.minTierLevel !== null &&
      value.maxTierLevel !== undefined &&
      value.maxTierLevel !== null &&
      value.minTierLevel > value.maxTierLevel
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["minTierLevel"],
        message: "Minimum tier level cannot exceed maximum tier level.",
      });
    }
  });

export const lostAndFoundAdjustmentSchema = z
  .object({
    binId: uuidSchema,
    skuId: uuidSchema,
    batchId: nullableUuidSchema,
    qualityStatus: z.enum(QUALITY_STATUSES),
    quantityDelta: z
      .number()
      .int()
      .min(-MAX_POSTGRES_INT4)
      .max(MAX_POSTGRES_INT4)
      .refine((n) => n !== 0, "Quantity delta must be non-zero."),
    reasonCode: z.enum(REASON_CODES),
    reasonExplanation: z.string().max(1000).nullable().optional().default(null),
  })
  .superRefine((value, context) => {
    if (
      value.reasonCode === "other" &&
      (!value.reasonExplanation || value.reasonExplanation.trim().length === 0)
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reasonExplanation"],
        message: "Explanation is required when reason code is other.",
      });
    }
  });

export const manualStockMoveSchema = z
  .object({
    sourceBinId: uuidSchema,
    destinationBinId: uuidSchema,
    skuId: uuidSchema,
    batchId: nullableUuidSchema,
    qualityStatus: z.enum(QUALITY_STATUSES),
    quantity: z.number().int().min(1).max(MAX_POSTGRES_INT4),
    packagingId: nullableUuidSchema,
  })
  .superRefine((value, context) => {
    if (value.sourceBinId === value.destinationBinId) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["destinationBinId"],
        message: "Source and destination bins must differ.",
      });
    }
  });

export const fefoPreviewSchema = z.object({
  skuId: uuidSchema,
  quantity: z.number().int().min(1).max(MAX_POSTGRES_INT4),
  mode: z.enum(ALLOCATION_MODES).default("all_or_nothing"),
});
