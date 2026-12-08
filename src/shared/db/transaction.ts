import type { ExtractTablesWithRelations } from "drizzle-orm";
import type { NeonQueryResultHKT } from "drizzle-orm/neon-serverless";
import type { NodePgQueryResultHKT } from "drizzle-orm/node-postgres";
import type { PgTransaction } from "drizzle-orm/pg-core";
import { getDatabase } from "./client";
import type * as schema from "./schema";

type SchemaTables = ExtractTablesWithRelations<typeof schema>;

export type DatabaseTransaction =
  | PgTransaction<NodePgQueryResultHKT, typeof schema, SchemaTables>
  | PgTransaction<NeonQueryResultHKT, typeof schema, SchemaTables>;

/**
 * Executes a callback inside an interactive PostgreSQL transaction.
 * Never perform external HTTP requests (OAuth, UploadThing) inside this callback (ADR-0003).
 */
export async function withTransaction<TResult>(
  callback: (transaction: DatabaseTransaction) => Promise<TResult>,
): Promise<TResult> {
  const database = getDatabase();
  return database.transaction((transaction) => callback(transaction));
}
