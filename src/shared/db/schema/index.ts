import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const schemaMigrations = pgTable("_schema_migrations", {
  version: text("version").primaryKey(),
  appliedAt: timestamp("applied_at", { withTimezone: true }).notNull().defaultNow(),
});

export const systemFoundationMarkers = pgTable("system_foundation_markers", {
  markerKey: text("marker_key").primaryKey(),
  markerValue: text("marker_value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export * from "./audit";
export * from "./auth";
export * from "./catalog";
export * from "./inbound";
export * from "./inventory";
export * from "./outbound";
export * from "./tasks";
export * from "./topology";
export * from "./warehouses";
