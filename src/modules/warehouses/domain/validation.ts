import { z } from "zod";
import { OPERATIONAL_ROLES } from "./roles";

export const operationalRoleSchema = z.enum(OPERATIONAL_ROLES);

export const grantedRolesSchema = z
  .array(operationalRoleSchema)
  .min(1, "warehouses.validation.rolesRequired")
  .transform((roles) => Array.from(new Set(roles)));

export const warehouseNameSchema = z
  .string()
  .trim()
  .min(2, "warehouses.validation.nameMinLength")
  .max(80, "warehouses.validation.nameMaxLength");

export const warehouseAddressSchema = z
  .string()
  .trim()
  .max(255, "warehouses.validation.addressMaxLength")
  .nullable()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : null));

export const warehouseTimezoneSchema = z.string().trim().min(1).max(64).default("Europe/Kyiv");

export const createWarehouseSchema = z.object({
  name: warehouseNameSchema,
  address: warehouseAddressSchema,
  timezone: warehouseTimezoneSchema,
});

export const updateWarehouseSchema = z.object({
  name: warehouseNameSchema,
  address: warehouseAddressSchema,
  timezone: warehouseTimezoneSchema,
});

export const createInvitationSchema = z.object({
  grantedRoles: grantedRolesSchema,
});

export const directAddMemberSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, "warehouses.validation.identifierRequired")
    .max(255, "warehouses.validation.identifierMaxLength"),
  grantedRoles: grantedRolesSchema,
});

export const updateMemberRolesSchema = z.object({
  grantedRoles: grantedRolesSchema,
});

export const switchActiveRoleSchema = z.object({
  targetRole: operationalRoleSchema,
});

export const deleteWarehouseSchema = z.object({
  confirmationName: z.string(),
});

export type CreateWarehouseInput = z.infer<typeof createWarehouseSchema>;
export type UpdateWarehouseInput = z.infer<typeof updateWarehouseSchema>;
export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
export type DirectAddMemberInput = z.infer<typeof directAddMemberSchema>;
export type UpdateMemberRolesInput = z.infer<typeof updateMemberRolesSchema>;
export type SwitchActiveRoleInput = z.infer<typeof switchActiveRoleSchema>;
export type DeleteWarehouseInput = z.infer<typeof deleteWarehouseSchema>;
