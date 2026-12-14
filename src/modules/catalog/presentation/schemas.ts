import { z } from "zod";
import {
  BASE_UOM_VALUES,
  BATCH_HOLD_REASON_CODES,
  BATCH_RELEASE_REASON_CODES,
  PARTNER_ROLE_TYPES,
} from "../domain";

export const categorySaveSchema = z.object({
  name: z.string().trim().min(1).max(80),
});

const skuBaseFormSchema = z.object({
  categoryId: z.string().uuid().nullable().optional(),
  skuCode: z
    .string()
    .trim()
    .transform((value) => value.toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9_-]{1,40}$/)),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  baseUom: z.enum(BASE_UOM_VALUES),
  barcode: z.string().max(64).nullable().optional(),
  weightKg: z.string().nullable().optional(),
  lengthCm: z.string().nullable().optional(),
  widthCm: z.string().nullable().optional(),
  heightCm: z.string().nullable().optional(),
  trackBatches: z.boolean(),
  requiresExpiry: z.boolean(),
});

export const skuFormSchema = skuBaseFormSchema.refine(
  (data) => !data.requiresExpiry || data.trackBatches,
  {
    path: ["requiresExpiry"],
    message: "Expiry tracking requires batch tracking.",
  },
);

export const skuUpdateFormSchema = skuBaseFormSchema
  .omit({ skuCode: true })
  .refine((data) => !data.requiresExpiry || data.trackBatches, {
    path: ["requiresExpiry"],
    message: "Expiry tracking requires batch tracking.",
  });

export const packagingSaveSchema = z.object({
  tierName: z.string().trim().min(1).max(80),
  baseUomMultiplier: z.number().int().min(2),
  barcode: z.string().max(64).nullable().optional(),
  weightKg: z.string().nullable().optional(),
  lengthCm: z.string().nullable().optional(),
  widthCm: z.string().nullable().optional(),
  heightCm: z.string().nullable().optional(),
});

export const batchCreateSchema = z.object({
  batchNumber: z
    .string()
    .trim()
    .transform((value) => value.toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9._/-]{1,64}$/)),
  manufacturedDate: z.string().nullable().optional(),
  expiryDate: z.string().nullable().optional(),
});

export const batchUpdateDatesSchema = z.object({
  manufacturedDate: z.string().nullable().optional(),
  expiryDate: z.string().nullable().optional(),
});

export const batchHoldSchema = z
  .object({
    reasonCode: z.enum(BATCH_HOLD_REASON_CODES),
    note: z.string().max(500).nullable().optional(),
  })
  .refine(
    (data) =>
      data.reasonCode !== "other" ||
      (data.note !== undefined && data.note !== null && data.note.trim().length > 0),
    {
      path: ["note"],
      message: "Explanation is required when Other is selected.",
    },
  );

export const batchReleaseSchema = z
  .object({
    reasonCode: z.enum(BATCH_RELEASE_REASON_CODES),
    note: z.string().max(500).nullable().optional(),
  })
  .refine(
    (data) =>
      data.reasonCode !== "other" ||
      (data.note !== undefined && data.note !== null && data.note.trim().length > 0),
    {
      path: ["note"],
      message: "Explanation is required when Other is selected.",
    },
  );

export const partnerCreateSchema = z.object({
  partnerCode: z
    .string()
    .trim()
    .transform((value) => value.toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9_-]{1,40}$/)),
  name: z.string().trim().min(1).max(120),
  roleType: z.enum(PARTNER_ROLE_TYPES),
  contactName: z.string().trim().max(120).nullable().optional(),
  workEmail: z.string().trim().max(255).nullable().optional(),
  businessPhone: z.string().trim().max(40).nullable().optional(),
});

export const partnerUpdateSchema = partnerCreateSchema.omit({ partnerCode: true });
