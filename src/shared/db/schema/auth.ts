import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey(),
    email: varchar("email", { length: 255 }).notNull(),
    emailVerified: boolean("email_verified").notNull().default(false),
    username: varchar("username", { length: 30 }).notNull(),
    displayName: varchar("display_name", { length: 80 }).notNull(),
    image: text("image"),
    // FK to warehouses(id) ON DELETE SET NULL is added in migration 0007 once warehouses exists.
    lastVisitedWarehouseId: uuid("last_visited_warehouse_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_users_email_lower").on(sql`lower(${table.email})`),
    uniqueIndex("uq_users_username_lower").on(sql`lower(${table.username})`),
    check("chk_users_email_non_empty", sql`char_length(btrim(${table.email})) >= 3`),
    check("chk_users_username_format", sql`${table.username} ~ '^[A-Za-z0-9_-]{3,30}$'`),
    check(
      "chk_users_display_name_length",
      sql`char_length(btrim(${table.displayName})) BETWEEN 1 AND 80`,
    ),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique("uq_sessions_token"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_sessions_user_id").on(table.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: varchar("provider_id", { length: 64 }).notNull(),
    issuer: text("issuer"),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_accounts_user_id").on(table.userId),
    uniqueIndex("uq_accounts_provider_account").on(table.providerId, table.accountId),
  ],
);

export const verifications = pgTable(
  "verifications",
  {
    id: uuid("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("idx_verifications_identifier").on(table.identifier)],
);

export const authRateLimits = pgTable(
  "auth_rate_limits",
  {
    scope: varchar("scope", { length: 32 }).notNull(),
    keyHash: char("key_hash", { length: 64 }).notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    attemptCount: integer("attempt_count").notNull().default(1),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({
      name: "auth_rate_limits_pkey",
      columns: [table.scope, table.keyHash, table.windowStart],
    }),
    index("idx_auth_rate_limits_expires_at").on(table.expiresAt),
    check(
      "chk_auth_rate_limits_scope",
      sql`${table.scope} IN ('sign_in_pair', 'sign_in_ip', 'sign_up_ip', 'direct_add_user', 'inbound_tasks_write', 'outbound_write', 'sandbox_reset_short', 'sandbox_reset_daily', 'analytics_manual_refresh')`,
    ),
    check("chk_auth_rate_limits_attempt_count", sql`${table.attemptCount} >= 1`),
    check(
      "chk_auth_rate_limits_expires_after_window",
      sql`${table.expiresAt} > ${table.windowStart}`,
    ),
  ],
);

export type UserRecord = typeof users.$inferSelect;
export type NewUserRecord = typeof users.$inferInsert;
export type SessionRecord = typeof sessions.$inferSelect;
export type AccountRecord = typeof accounts.$inferSelect;
export type AuthRateLimitRecord = typeof authRateLimits.$inferSelect;
