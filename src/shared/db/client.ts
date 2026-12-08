import { Pool as NeonPool, neonConfig } from "@neondatabase/serverless";
import { drizzle as drizzleNeon, type NeonDatabase } from "drizzle-orm/neon-serverless";
import { drizzle as drizzleNodePostgres, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool as NodePgPool } from "pg";
import ws from "ws";
import * as schema from "./schema";

export type DatabaseDriver = "pg" | "neon";
export type DatabaseClient = NodePgDatabase<typeof schema> | NeonDatabase<typeof schema>;

export interface SqlQueryResult<TRow = Record<string, unknown>> {
  readonly rows: TRow[];
}

export interface SqlPoolClient {
  query<TRow = Record<string, unknown>>(
    text: string,
    values?: readonly unknown[],
  ): Promise<SqlQueryResult<TRow>>;
  release(): void;
}

export interface SqlPool {
  query<TRow = Record<string, unknown>>(
    text: string,
    values?: readonly unknown[],
  ): Promise<SqlQueryResult<TRow>>;
  connect(): Promise<SqlPoolClient>;
  end(): Promise<void>;
}

let cachedPool: SqlPool | null = null;
let cachedDatabase: DatabaseClient | null = null;

function resolveConnectionString(): string {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is required to initialize PostgreSQL.");
  }
  return connectionString;
}

export function resolveDatabaseDriver(
  connectionString: string = resolveConnectionString(),
): DatabaseDriver {
  const explicitDriver = process.env.DATABASE_DRIVER?.toLowerCase();
  if (explicitDriver === "neon") {
    return "neon";
  }
  if (explicitDriver === "pg") {
    return "pg";
  }
  return connectionString.includes(".neon.tech") ? "neon" : "pg";
}

function initializeDatabase(): { pool: SqlPool; database: DatabaseClient } {
  if (cachedPool && cachedDatabase) {
    return { pool: cachedPool, database: cachedDatabase };
  }

  const connectionString = resolveConnectionString();
  const driver = resolveDatabaseDriver(connectionString);

  if (driver === "neon") {
    // WebSocket Pool is mandatory on Neon so interactive SELECT ... FOR UPDATE transactions work (ADR-0003).
    neonConfig.webSocketConstructor = ws;
    const pool = new NeonPool({ connectionString });
    const database = drizzleNeon(pool, { schema });
    cachedPool = pool;
    cachedDatabase = database;
    return { pool, database };
  }

  const pool = new NodePgPool({ connectionString });
  const database = drizzleNodePostgres(pool, { schema });
  cachedPool = pool;
  cachedDatabase = database;
  return { pool, database };
}

export function getDatabase(): DatabaseClient {
  return initializeDatabase().database;
}

export function getSqlPool(): SqlPool {
  return initializeDatabase().pool;
}

export async function closeDatabase(): Promise<void> {
  if (cachedPool) {
    await cachedPool.end();
    cachedPool = null;
    cachedDatabase = null;
  }
}
