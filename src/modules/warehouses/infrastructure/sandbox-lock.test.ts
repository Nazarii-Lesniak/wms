import { describe, expect, it, vi } from "vitest";
import {
  auditBalanceViewLogs,
  bins,
  cycleCountCampaignBins,
  discrepancyAdjustments,
  outboundOrders,
  skus,
  stockLedgerEntries,
  warehouses,
  warehouseTasks,
} from "@/shared/db/schema";
import { ResultRollbackError } from "@/shared/db/transaction";
import { createAppError } from "@/shared/errors";
import {
  acquireSandboxMutationSharedLockInTx,
  deriveSandboxAdvisoryLockKey,
  isSandboxResetLockedInTx,
  lockWarehouseForUpdate,
  tryAcquireSandboxResetExclusiveLockInTx,
} from "../index";
import { resolveWarehouseErrorKey } from "../presentation/error-mapping";

import { WarehouseRepository } from "./warehouse-repository";

describe("T9: warehouses solo-sandbox guards and shared advisory-lock helper", () => {
  const warehouseId = "01950000-0000-7000-8000-000000000001";

  it("derives deterministic 32-bit advisory lock key from warehouseId", () => {
    const first = deriveSandboxAdvisoryLockKey(warehouseId);
    const second = deriveSandboxAdvisoryLockKey(warehouseId);
    expect(first).toEqual(second);
    expect(Number.isInteger(first.namespace)).toBe(true);
    expect(Number.isInteger(first.warehouseKey)).toBe(true);
  });

  it("skips advisory lock SQL on Custom Warehouse (isSandbox=false)", async () => {
    const execute = vi.fn();
    const result = await acquireSandboxMutationSharedLockInTx(
      { execute } as never,
      warehouseId,
      false,
    );
    expect(result.ok).toBe(true);
    expect(execute).not.toHaveBeenCalled();
  });

  it("returns CONFLICT sandbox.reset_in_progress when shared lock is contended on Sandbox Warehouse", async () => {
    const executeGranted = vi.fn().mockResolvedValue({ rows: [{ acquired: true }] });
    const granted = await acquireSandboxMutationSharedLockInTx(
      { execute: executeGranted } as never,
      warehouseId,
      true,
    );
    expect(granted.ok).toBe(true);
    expect(executeGranted).toHaveBeenCalledTimes(1);

    const executeContended = vi.fn().mockResolvedValue({ rows: [{ acquired: false }] });
    const contended = await acquireSandboxMutationSharedLockInTx(
      { execute: executeContended } as never,
      warehouseId,
      true,
    );
    expect(contended.ok).toBe(false);
    if (!contended.ok) {
      expect(contended.error.code).toBe("CONFLICT");
      expect(contended.error.details?.reason).toBe("sandbox.reset_in_progress");
    }
  });

  it("acquires or reports contention for exclusive Sandbox Reset advisory lock", async () => {
    const executeOk = vi.fn().mockResolvedValue({ rows: [{ acquired: true }] });
    expect(
      await tryAcquireSandboxResetExclusiveLockInTx({ execute: executeOk } as never, warehouseId),
    ).toBe(true);

    const executeBusy = vi.fn().mockResolvedValue({ rows: [{ acquired: false }] });
    expect(
      await tryAcquireSandboxResetExclusiveLockInTx({ execute: executeBusy } as never, warehouseId),
    ).toBe(false);
  });

  it("maps all sandbox.* error reasons in resolveWarehouseErrorKey", () => {
    for (const reason of [
      "sandbox.invite_blocked",
      "sandbox.reset_in_progress",
      "sandbox.owner_required",
      "sandbox.not_sandbox_warehouse",
      "sandbox.reset_cooldown_active",
    ]) {
      const key = resolveWarehouseErrorKey(createAppError("FORBIDDEN", "msg", { reason }));
      expect(key).toContain("sandbox_");
    }
  });

  it("deletes operational RESTRICT child tables before deleting warehouses row in deleteWarehouseCascade", async () => {
    const deletedTables: unknown[] = [];
    const tx = {
      delete: vi.fn((table: unknown) => {
        deletedTables.push(table);
        return {
          where: vi.fn(() => ({
            returning: vi.fn().mockResolvedValue([{ id: warehouseId }]),
          })),
        };
      }),
    };

    const repo = new WarehouseRepository();
    const deleted = await repo.deleteWarehouseCascade(tx as never, warehouseId);
    expect(deleted).toBe(true);
    expect(deletedTables.length).toBeGreaterThanOrEqual(20);
    const warehouseDeleteIndex = deletedTables.indexOf(warehouses);
    expect(warehouseDeleteIndex).toBe(deletedTables.length - 1);
    for (const childTable of [
      auditBalanceViewLogs,
      stockLedgerEntries,
      warehouseTasks,
      bins,
      skus,
    ]) {
      const childIndex = deletedTables.indexOf(childTable);
      expect(childIndex).toBeGreaterThanOrEqual(0);
      expect(childIndex).toBeLessThan(warehouseDeleteIndex);
    }
    expect(deletedTables.indexOf(cycleCountCampaignBins)).toBeLessThan(
      deletedTables.indexOf(discrepancyAdjustments),
    );
    expect(deletedTables.indexOf(warehouseTasks)).toBeLessThan(
      deletedTables.indexOf(outboundOrders),
    );
  });

  it("lockWarehouseForUpdate throws ResultRollbackError when Sandbox shared lock is contended and skips advisory lock on Custom Warehouse", async () => {
    const executeContended = vi.fn().mockResolvedValue({ rows: [{ acquired: false }] });
    const sandboxTx = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue([{ id: warehouseId, isSandbox: true }]),
          })),
        })),
      })),
      execute: executeContended,
    };
    await expect(lockWarehouseForUpdate(sandboxTx as never, warehouseId)).rejects.toBeInstanceOf(
      ResultRollbackError,
    );
    expect(executeContended).toHaveBeenCalledTimes(1);

    const executeCustom = vi.fn();
    const customTx = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi.fn().mockResolvedValue([{ id: warehouseId, isSandbox: false }]),
            for: vi.fn().mockResolvedValue([{ id: warehouseId, isSandbox: false }]),
          })),
        })),
      })),
      execute: executeCustom,
    };
    const customLocked = await lockWarehouseForUpdate(customTx as never, warehouseId);
    expect(customLocked).toEqual({ id: warehouseId, isSandbox: false });
    expect(executeCustom).not.toHaveBeenCalled();
  });

  it("isSandboxResetLockedInTx queries pg_locks with unsigned 32-bit oid keys, objsubid = 2, and current_database() even when warehouseKey is negative", async () => {
    let negativeWarehouseId: string | null = null;
    for (let suffix = 1; suffix <= 50; suffix += 1) {
      const candidate = `01950000-0000-7000-8000-${String(suffix).padStart(12, "0")}`;
      if (deriveSandboxAdvisoryLockKey(candidate).warehouseKey < 0) {
        negativeWarehouseId = candidate;
        break;
      }
    }
    expect(negativeWarehouseId).not.toBeNull();
    const targetWarehouseId = negativeWarehouseId as string;
    const lockKey = deriveSandboxAdvisoryLockKey(targetWarehouseId);
    expect(lockKey.warehouseKey).toBeLessThan(0);

    const executeLocked = vi.fn().mockResolvedValue({ rows: [{ acquired: true }] });
    expect(
      await isSandboxResetLockedInTx({ execute: executeLocked } as never, targetWarehouseId),
    ).toBe(true);
    expect(executeLocked).toHaveBeenCalledTimes(1);

    const sqlQuery = executeLocked.mock.calls[0]?.[0] as { queryChunks?: unknown[] };
    const chunks = sqlQuery.queryChunks ?? [];
    const sqlText = chunks
      .map((chunk) =>
        typeof chunk === "object" &&
        chunk !== null &&
        "value" in chunk &&
        Array.isArray(chunk.value)
          ? chunk.value.join("")
          : "",
      )
      .join("");
    const boundNumbers = chunks.filter((chunk): chunk is number => typeof chunk === "number");

    expect(sqlText).toContain("::oid");
    expect(sqlText).toContain("objsubid = 2");
    expect(sqlText).toContain("current_database()");
    expect(boundNumbers).toContain(lockKey.namespace >>> 0);
    expect(boundNumbers).toContain(lockKey.warehouseKey >>> 0);
    for (const boundValue of boundNumbers) {
      expect(boundValue).toBeGreaterThanOrEqual(0);
    }

    const executeUnlocked = vi.fn().mockResolvedValue({ rows: [{ acquired: false }] });
    expect(
      await isSandboxResetLockedInTx({ execute: executeUnlocked } as never, targetWarehouseId),
    ).toBe(false);
  });
});
