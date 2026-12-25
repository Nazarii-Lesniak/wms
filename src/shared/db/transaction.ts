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

export class ResultRollbackError<TResult> extends Error {
  readonly result: TResult;

  constructor(result: TResult) {
    super("ROLLBACK_RESULT");
    this.result = result;
  }
}

/**
 * Executes a callback in a PostgreSQL transaction and rolls back whenever the callback
 * resolves to a `Result`-shaped `{ ok: false }` object so partial writes never commit.
 */
export async function withResultTransaction<TResult>(
  callback: (transaction: DatabaseTransaction) => Promise<TResult>,
): Promise<TResult> {
  try {
    return await withTransaction(async (transaction) => {
      const result = await callback(transaction);
      if (
        typeof result === "object" &&
        result !== null &&
        "ok" in result &&
        (result as { readonly ok: unknown }).ok === false
      ) {
        throw new ResultRollbackError(result);
      }
      return result;
    });
  } catch (error) {
    if (error instanceof ResultRollbackError) {
      return error.result as TResult;
    }
    throw error;
  }
}
