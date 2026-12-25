import { z } from "zod";
import {
  AUDIT_FREEZE_RELEASE_REASON_CODES,
  AUDIT_TASK_RECLAIM_REASON_CODES,
  CYCLE_COUNT_SELECTION_MODES,
  MANUAL_FREEZE_REASON_CODES,
  MAX_AUDIT_NOTE_LENGTH,
  MAX_BLIND_COUNT_LINES,
  MAX_CAMPAIGN_BINS,
  MAX_SCAN_CODE_LENGTH,
  MAX_UNMATCHED_FINDINGS,
  REJECTION_REASON_CODES,
  SELF_APPROVAL_REASON_CODES,
  UNMATCHED_FINDING_KINDS,
} from "./constants";

const aisleCodeSchema = z
  .string()
  .trim()
  .regex(/^[A-Z0-9]{1,4}$/);

export const launchCycleCountCampaignSchema = z
  .object({
    title: z.string().trim().min(1).max(MAX_SCAN_CODE_LENGTH),
    selectionMode: z.enum(CYCLE_COUNT_SELECTION_MODES),
    targetZoneId: z.string().uuid().nullable().optional(),
    targetAisleFrom: aisleCodeSchema.nullable().optional(),
    targetAisleTo: aisleCodeSchema.nullable().optional(),
    binIds: z.array(z.string().uuid()).max(MAX_CAMPAIGN_BINS).default([]),
    targetSkuIds: z.array(z.string().uuid()).max(200).default([]),
  })
  .superRefine((value, ctx) => {
    if (value.selectionMode === "bins" && value.binIds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["binIds"],
        message: "Select at least one active Storage Bin.",
      });
    }
    if (value.selectionMode === "zone_range" && !value.targetZoneId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetZoneId"],
        message: "Select a Storage Zone for zone-range campaigns.",
      });
    }
    if (value.selectionMode === "sku_union" && value.targetSkuIds.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetSkuIds"],
        message: "Select at least one SKU for SKU-union campaigns.",
      });
    }
  });

export const blindCountLineInputSchema = z.object({
  skuId: z.string().uuid(),
  skuPackagingId: z.string().uuid().nullable().optional(),
  batchId: z.string().uuid().nullable().optional(),
  qualityStatus: z.literal("good"),
  quantity: z.number().int().min(1),
});

export const unmatchedFindingInputSchema = z
  .object({
    findingKind: z.enum(UNMATCHED_FINDING_KINDS),
    scannedSkuCode: z.string().trim().min(1).max(MAX_SCAN_CODE_LENGTH).nullable().optional(),
    scannedBatchCode: z.string().trim().min(1).max(MAX_SCAN_CODE_LENGTH).nullable().optional(),
    linkedSkuId: z.string().uuid().nullable().optional(),
    linkedBatchId: z.string().uuid().nullable().optional(),
    quantity: z.number().int().min(1),
    note: z.string().trim().max(MAX_AUDIT_NOTE_LENGTH).nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.scannedSkuCode && !value.linkedSkuId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["scannedSkuCode"],
        message: "Either scannedSkuCode or linkedSkuId must be provided.",
      });
    }
  });

export const blindCountSubmitSchema = z
  .object({
    claimToken: z.string().uuid(),
    confirmedEmptyBin: z.boolean(),
    countedLines: z.array(blindCountLineInputSchema).max(MAX_BLIND_COUNT_LINES),
    unmatchedFindings: z.array(unmatchedFindingInputSchema).max(MAX_UNMATCHED_FINDINGS),
  })
  .superRefine((value, ctx) => {
    if (
      value.countedLines.length === 0 &&
      value.unmatchedFindings.length === 0 &&
      !value.confirmedEmptyBin
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["confirmedEmptyBin"],
        message: "Confirm the empty-Bin declaration before submitting zero scanned lines.",
      });
    }
  });

export const blindRecountReclaimSchema = z
  .object({
    reasonCode: z.enum(AUDIT_TASK_RECLAIM_REASON_CODES),
    reasonExplanation: z.string().trim().max(MAX_AUDIT_NOTE_LENGTH).nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.reasonCode === "other" && !value.reasonExplanation) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reasonExplanation"],
        message: "Explanation is required when reasonCode is other.",
      });
    }
  });

export const relinkUnmatchedFindingSchema = z.object({
  linkedSkuId: z.string().uuid(),
  linkedBatchId: z.string().uuid().nullable().optional(),
});

export const discrepancyAdjustmentApproveSchema = z
  .strictObject({
    defaultQuarantineBinId: z.string().uuid().nullable().optional(),
    lineQuarantineBinOverrides: z
      .array(
        z.strictObject({
          lineId: z.string().uuid(),
          targetQuarantineBinId: z.string().uuid(),
        }),
      )
      .default([]),
    findingQuarantineBinOverrides: z
      .array(
        z.strictObject({
          findingId: z.string().uuid(),
          targetQuarantineBinId: z.string().uuid(),
        }),
      )
      .default([]),
    selfApprovalReasonCode: z.enum(SELF_APPROVAL_REASON_CODES).nullable().optional(),
    selfApprovalExplanation: z.string().trim().max(MAX_AUDIT_NOTE_LENGTH).nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.selfApprovalReasonCode && !value.selfApprovalExplanation) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["selfApprovalExplanation"],
        message: "Non-empty explanation is required for sole-supervisor self-approval.",
      });
    }
  });

export const discrepancyAdjustmentRejectSchema = z
  .object({
    rejectionReasonCode: z.enum(REJECTION_REASON_CODES),
    rejectionReasonExplanation: z.string().trim().max(MAX_AUDIT_NOTE_LENGTH).nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.rejectionReasonCode === "other" && !value.rejectionReasonExplanation) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rejectionReasonExplanation"],
        message: "Explanation is required when rejectionReasonCode is other.",
      });
    }
  });

export const manualFreezeHoldCreateSchema = z
  .object({
    reasonCode: z.enum(MANUAL_FREEZE_REASON_CODES),
    note: z.string().trim().max(MAX_AUDIT_NOTE_LENGTH).nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.reasonCode === "other" && !value.note) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["note"],
        message: "Note is required when reasonCode is other.",
      });
    }
  });

export const freezeHoldReleaseSchema = z
  .object({
    mode: z.enum(["manual_only", "full_unblock"]),
    releaseReasonCode: z.enum(AUDIT_FREEZE_RELEASE_REASON_CODES),
    releaseNote: z.string().trim().max(MAX_AUDIT_NOTE_LENGTH).nullable().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.releaseReasonCode === "other" && !value.releaseNote) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["releaseNote"],
        message: "Release note is required when releaseReasonCode is other.",
      });
    }
  });
