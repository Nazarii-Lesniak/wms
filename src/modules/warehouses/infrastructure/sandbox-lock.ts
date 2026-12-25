import { sql } from "drizzle-orm";
import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";

const SANDBOX_ADVISORY_LOCK_NAMESPACE = 0x53425831;

export function deriveSandboxAdvisoryLockKey(warehouseId: string): {
  readonly namespace: number;
  readonly warehouseKey: number;
} {
  let hash = 0x811c9dc5;
  for (let i = 0; i < warehouseId.length; i++) {
    hash ^= warehouseId.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return {
    namespace: SANDBOX_ADVISORY_LOCK_NAMESPACE | 0,
    warehouseKey: hash | 0,
  };
}

interface SqlExecutor {
  execute(query: unknown): Promise<{ readonly rows: readonly { readonly acquired?: boolean }[] }>;
}

export async function tryAcquireSandboxResetExclusiveLockInTx(
  transaction: unknown,
  warehouseId: string,
): Promise<boolean> {
  const { namespace, warehouseKey } = deriveSandboxAdvisoryLockKey(warehouseId);
  const executor = transaction as SqlExecutor;
  const result = await executor.execute(
    sql`SELECT pg_try_advisory_xact_lock(${namespace}, ${warehouseKey}) AS acquired`,
  );
  return Boolean(result.rows[0]?.acquired);
}

export async function isSandboxResetLockedInTx(
  transaction: unknown,
  warehouseId: string,
): Promise<boolean> {
  const { namespace, warehouseKey } = deriveSandboxAdvisoryLockKey(warehouseId);
  const unsignedNamespace = namespace >>> 0;
  const unsignedWarehouseKey = warehouseKey >>> 0;
  const executor = transaction as SqlExecutor;
  const result = await executor.execute(
    sql`SELECT EXISTS (
      SELECT 1 FROM pg_locks
      WHERE locktype = 'advisory'
        AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
        AND classid = ${unsignedNamespace}::oid
        AND objid = ${unsignedWarehouseKey}::oid
        AND objsubid = 2
        AND mode = 'ExclusiveLock'
        AND granted = TRUE
    ) AS acquired`,
  );
  return Boolean(result.rows[0]?.acquired);
}

export async function acquireSandboxMutationSharedLockInTx(
  transaction: unknown,
  warehouseId: string,
  isSandbox: boolean,
): Promise<Result<void, AppError>> {
  if (!isSandbox) {
    return ok(undefined);
  }
  const { namespace, warehouseKey } = deriveSandboxAdvisoryLockKey(warehouseId);
  const executor = transaction as SqlExecutor;
  const result = await executor.execute(
    sql`SELECT pg_try_advisory_xact_lock_shared(${namespace}, ${warehouseKey}) AS acquired`,
  );
  if (!result.rows[0]?.acquired) {
    return err(
      createAppError("CONFLICT", "A Sandbox Reset is already in progress for this warehouse.", {
        reason: "sandbox.reset_in_progress",
      }),
    );
  }
  return ok(undefined);
}
