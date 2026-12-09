import { z } from "zod";
import {
  MANUAL_FREEZE_REASON_CODES,
  STORAGE_MODES,
  TOPOLOGY_FREE_TIER_QUOTAS,
  UNBLOCK_REASON_CODES,
  ZONE_TYPES,
} from "../domain";

const ZONE_CODE_REGEX = /^[A-Za-z0-9]{2,8}$/;
const BIN_SEGMENT_REGEX = /^[A-Za-z0-9]{1,4}$/;
const BULK_SLOT_REGEX = /^([A-Za-z]|[1-9][0-9]{0,3})$/;

function optionalMetricSchema(maximum: number) {
  return z
    .number({ error: "topology.validation.metricPositive" })
    .finite("topology.validation.metricPositive")
    .gt(0, "topology.validation.metricPositive")
    .max(maximum, "topology.validation.metricPositive")
    .refine(
      (value) => Math.abs(Math.round(value * 100) - value * 100) < 1e-8,
      "topology.validation.metricPositive",
    )
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? null : value));
}

export const zoneTypeSchema = z.enum(ZONE_TYPES, {
  error: "topology.validation.zoneTypeInvalid",
});

export const storageModeSchema = z.enum(STORAGE_MODES, {
  error: "topology.validation.storageModeInvalid",
});

export const zoneCreateSchema = z.object({
  code: z
    .string({ error: "topology.validation.zoneCodeInvalid" })
    .trim()
    .regex(ZONE_CODE_REGEX, "topology.validation.zoneCodeInvalid")
    .transform((value) => value.toUpperCase()),
  displayName: z
    .string({ error: "topology.validation.zoneDisplayNameInvalid" })
    .trim()
    .min(1, "topology.validation.zoneDisplayNameInvalid")
    .max(80, "topology.validation.zoneDisplayNameInvalid"),
  zoneType: zoneTypeSchema,
});

export const zoneUpdateSchema = z.object({
  code: z
    .string({ error: "topology.validation.zoneCodeInvalid" })
    .trim()
    .regex(ZONE_CODE_REGEX, "topology.validation.zoneCodeInvalid")
    .transform((value) => value.toUpperCase())
    .optional(),
  displayName: z
    .string({ error: "topology.validation.zoneDisplayNameInvalid" })
    .trim()
    .min(1, "topology.validation.zoneDisplayNameInvalid")
    .max(80, "topology.validation.zoneDisplayNameInvalid"),
  zoneType: zoneTypeSchema.optional(),
});

export const binCreateSchema = z.object({
  zoneId: z
    .string({ error: "topology.validation.targetZoneInvalid" })
    .uuid("topology.validation.targetZoneInvalid"),
  aisle: z
    .string({ error: "topology.validation.segmentInvalid" })
    .trim()
    .regex(BIN_SEGMENT_REGEX, "topology.validation.segmentInvalid"),
  rack: z
    .string({ error: "topology.validation.segmentInvalid" })
    .trim()
    .regex(BIN_SEGMENT_REGEX, "topology.validation.segmentInvalid"),
  tier: z
    .number({ error: "topology.validation.tierRange" })
    .int("topology.validation.tierRange")
    .min(1, "topology.validation.tierRange")
    .max(99, "topology.validation.tierRange"),
  slot: z
    .string({ error: "topology.validation.segmentInvalid" })
    .trim()
    .regex(BIN_SEGMENT_REGEX, "topology.validation.segmentInvalid"),
  storageMode: storageModeSchema,
  pickSequence: z
    .number({ error: "topology.validation.pickSequencePositive" })
    .int("topology.validation.pickSequencePositive")
    .min(1, "topology.validation.pickSequencePositive")
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? null : value)),
  maxWeightKg: optionalMetricSchema(99_999_999.99),
  maxLengthCm: optionalMetricSchema(999_999.99),
  maxWidthCm: optionalMetricSchema(999_999.99),
  maxHeightCm: optionalMetricSchema(999_999.99),
});

export const binUpdateSchema = z.object({
  storageMode: storageModeSchema,
  pickSequence: z
    .number({ error: "topology.validation.pickSequencePositive" })
    .int("topology.validation.pickSequencePositive")
    .min(1, "topology.validation.pickSequencePositive")
    .nullable()
    .optional()
    .transform((value) => (value === undefined ? null : value)),
  maxWeightKg: optionalMetricSchema(99_999_999.99),
  maxLengthCm: optionalMetricSchema(999_999.99),
  maxWidthCm: optionalMetricSchema(999_999.99),
  maxHeightCm: optionalMetricSchema(999_999.99),
});

function bulkIntegerBoundSchema(max: number, messageKey: string) {
  return z.number({ error: messageKey }).int(messageKey).min(1, messageKey).max(max, messageKey);
}

export const bulkGenerateBinsSchema = z
  .object({
    zoneId: z
      .string({ error: "topology.validation.targetZoneInvalid" })
      .uuid("topology.validation.targetZoneInvalid"),
    aisleFrom: bulkIntegerBoundSchema(9999, "topology.validation.bulkRangeBound"),
    aisleTo: bulkIntegerBoundSchema(9999, "topology.validation.bulkRangeBound"),
    rackFrom: bulkIntegerBoundSchema(9999, "topology.validation.bulkRangeBound"),
    rackTo: bulkIntegerBoundSchema(9999, "topology.validation.bulkRangeBound"),
    tierFrom: bulkIntegerBoundSchema(99, "topology.validation.tierRange"),
    tierTo: bulkIntegerBoundSchema(99, "topology.validation.tierRange"),
    slotType: z.enum(["numeric", "alpha"], { error: "topology.validation.segmentInvalid" }),
    slotFrom: z
      .string({ error: "topology.validation.segmentInvalid" })
      .trim()
      .regex(BULK_SLOT_REGEX, "topology.validation.segmentInvalid"),
    slotTo: z
      .string({ error: "topology.validation.segmentInvalid" })
      .trim()
      .regex(BULK_SLOT_REGEX, "topology.validation.segmentInvalid"),
    storageMode: storageModeSchema.default("dynamic"),
    maxWeightKg: optionalMetricSchema(99_999_999.99),
    maxLengthCm: optionalMetricSchema(999_999.99),
    maxWidthCm: optionalMetricSchema(999_999.99),
    maxHeightCm: optionalMetricSchema(999_999.99),
  })
  .superRefine((data, context) => {
    if (data.aisleFrom > data.aisleTo) {
      context.addIssue({
        code: "custom",
        path: ["aisleTo"],
        message: "topology.validation.bulkInvertedRange",
      });
    }
    if (data.rackFrom > data.rackTo) {
      context.addIssue({
        code: "custom",
        path: ["rackTo"],
        message: "topology.validation.bulkInvertedRange",
      });
    }
    if (data.tierFrom > data.tierTo) {
      context.addIssue({
        code: "custom",
        path: ["tierTo"],
        message: "topology.validation.bulkInvertedRange",
      });
    }
    let slotCount = 0;
    const fromUpper = data.slotFrom.toUpperCase();
    const toUpper = data.slotTo.toUpperCase();
    if (data.slotType === "alpha") {
      if (!/^[A-Z]$/.test(fromUpper) || !/^[A-Z]$/.test(toUpper)) {
        context.addIssue({
          code: "custom",
          path: ["slotTo"],
          message: "topology.validation.segmentInvalid",
        });
      } else if (fromUpper.charCodeAt(0) > toUpper.charCodeAt(0)) {
        context.addIssue({
          code: "custom",
          path: ["slotTo"],
          message: "topology.validation.bulkInvertedRange",
        });
      } else {
        slotCount = toUpper.charCodeAt(0) - fromUpper.charCodeAt(0) + 1;
      }
    } else if (!/^[1-9][0-9]{0,3}$/.test(fromUpper) || !/^[1-9][0-9]{0,3}$/.test(toUpper)) {
      context.addIssue({
        code: "custom",
        path: ["slotTo"],
        message: "topology.validation.segmentInvalid",
      });
    } else {
      const fromInt = Number.parseInt(fromUpper, 10);
      const toInt = Number.parseInt(toUpper, 10);
      if (fromInt > toInt) {
        context.addIssue({
          code: "custom",
          path: ["slotTo"],
          message: "topology.validation.bulkInvertedRange",
        });
      } else {
        slotCount = toInt - fromInt + 1;
      }
    }

    if (slotCount > 0) {
      const batchSize =
        (data.aisleTo - data.aisleFrom + 1) *
        (data.rackTo - data.rackFrom + 1) *
        (data.tierTo - data.tierFrom + 1) *
        slotCount;
      if (batchSize > TOPOLOGY_FREE_TIER_QUOTAS.bulkMaxBatchSize) {
        context.addIssue({
          code: "custom",
          path: ["slotTo"],
          message: "topology.validation.bulkBatchCap",
        });
      }
    }
  });

const noteSchema = z
  .string({ error: "topology.validation.noteMaxLength" })
  .trim()
  .max(500, "topology.validation.noteMaxLength")
  .nullable()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : null));

export const manualSoftFreezeSchema = z
  .object({
    reasonCode: z.enum(MANUAL_FREEZE_REASON_CODES, {
      error: "topology.validation.reasonRequired",
    }),
    note: noteSchema,
  })
  .superRefine((data, context) => {
    if (data.reasonCode === "other" && !data.note) {
      context.addIssue({
        code: "custom",
        path: ["note"],
        message: "topology.validation.otherNoteRequired",
      });
    }
  });

export const unblockBinSchema = z
  .object({
    reasonCode: z.enum(UNBLOCK_REASON_CODES, {
      error: "topology.validation.reasonRequired",
    }),
    note: noteSchema,
  })
  .superRefine((data, context) => {
    if (data.reasonCode === "other" && !data.note) {
      context.addIssue({
        code: "custom",
        path: ["note"],
        message: "topology.validation.otherNoteRequired",
      });
    }
  });
