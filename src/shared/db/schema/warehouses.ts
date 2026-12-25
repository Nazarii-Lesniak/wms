import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { users } from "./auth";

export const warehouses = pgTable(
  "warehouses",
  {
    id: uuid("id").primaryKey(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    name: varchar("name", { length: 80 }).notNull(),
    address: varchar("address", { length: 255 }),
    timezone: varchar("timezone", { length: 64 }).notNull().default("Europe/Kyiv"),
    isSandbox: boolean("is_sandbox").notNull().default(false),
    sandboxSeededAt: timestamp("sandbox_seeded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_warehouses_owner_id").on(table.ownerId, table.isSandbox),
    uniqueIndex("uq_warehouses_one_sandbox_per_owner")
      .on(table.ownerId)
      .where(sql`${table.isSandbox} = TRUE`),
    check(
      "chk_warehouses_name_trimmed_length",
      sql`char_length(btrim(${table.name})) BETWEEN 2 AND 80`,
    ),
    check(
      "chk_warehouses_sandbox_seeded_at",
      sql`${table.isSandbox} = TRUE OR ${table.sandboxSeededAt} IS NULL`,
    ),
  ],
);

export const warehouseMemberships = pgTable(
  "warehouse_memberships",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    isOwner: boolean("is_owner").notNull().default(false),
    grantedRoles: text("granted_roles").array().notNull(),
    activeRole: varchar("active_role", { length: 32 }).notNull(),
    roleClampedNoticePending: boolean("role_clamped_notice_pending").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uq_warehouse_memberships_warehouse_user").on(table.warehouseId, table.userId),
    index("idx_warehouse_memberships_user_id").on(table.userId, table.createdAt),
    check(
      "chk_warehouse_memberships_granted_non_empty",
      sql`cardinality(${table.grantedRoles}) >= 1`,
    ),
    check(
      "chk_warehouse_memberships_active_within_grants",
      sql`${table.isOwner} OR ${table.activeRole} = ANY(${table.grantedRoles})`,
    ),
  ],
);

export const warehouseInvitations = pgTable(
  "warehouse_invitations",
  {
    id: uuid("id").primaryKey(),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "cascade" }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    tokenHash: char("token_hash", { length: 64 })
      .notNull()
      .unique("uq_warehouse_invitations_token_hash"),
    grantedRoles: text("granted_roles").array().notNull(),
    status: varchar("status", { length: 16 }).notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    redeemedByUserId: uuid("redeemed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    redeemedAt: timestamp("redeemed_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_warehouse_invitations_warehouse_status_expires").on(
      table.warehouseId,
      table.status,
      table.expiresAt,
    ),
    check(
      "chk_warehouse_invitations_granted_non_empty",
      sql`cardinality(${table.grantedRoles}) >= 1`,
    ),
    check(
      "chk_warehouse_invitations_status",
      sql`${table.status} IN ('pending', 'redeemed', 'revoked')`,
    ),
    check(
      "chk_warehouse_invitations_expires_after_created",
      sql`${table.expiresAt} > ${table.createdAt}`,
    ),
  ],
);

export type WarehouseRecord = typeof warehouses.$inferSelect;
export type NewWarehouseRecord = typeof warehouses.$inferInsert;
export type WarehouseMembershipRecord = typeof warehouseMemberships.$inferSelect;
export type NewWarehouseMembershipRecord = typeof warehouseMemberships.$inferInsert;
export type WarehouseInvitationRecord = typeof warehouseInvitations.$inferSelect;
export type NewWarehouseInvitationRecord = typeof warehouseInvitations.$inferInsert;
