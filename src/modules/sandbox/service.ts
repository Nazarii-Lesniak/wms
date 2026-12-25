import { and, eq } from "drizzle-orm";
import { updateLastVisitedWarehouse } from "@/modules/auth";
import {
  isSandboxResetLockedInTx,
  tryAcquireSandboxResetExclusiveLockInTx,
} from "@/modules/warehouses";
import { getDatabase } from "@/shared/db/client";
import { warehouseMemberships, warehouses } from "@/shared/db/schema/warehouses";
import { type DatabaseTransaction, withResultTransaction } from "@/shared/db/transaction";
import type { AppError, Result } from "@/shared/errors";
import { generateUuidV7 } from "@/shared/ids";
import type { SandboxPorts } from "./application/ports";
import { createSandboxUseCases } from "./application/sandbox-use-cases";
import {
  SandboxCooldownRepository,
  SandboxPreflightRepository,
  SandboxWipeAndSeedRepository,
} from "./infrastructure";

function withSandboxLog<T>(
  operation: string,
  warehouseId: string | null,
  actorUserId: string,
  fn: () => Promise<Result<T, AppError>>,
): Promise<Result<T, AppError>> {
  const startedAt = Date.now();
  return fn().then((result) => {
    console.info(
      JSON.stringify({
        module: "sandbox",
        operation,
        warehouseId,
        actorUserId,
        durationMs: Date.now() - startedAt,
        outcome: result.ok ? "ok" : result.error.code,
      }),
    );
    return result;
  });
}

function buildDefaultSandboxPorts(): SandboxPorts {
  const cooldownRepo = new SandboxCooldownRepository();
  const preflightRepo = new SandboxPreflightRepository();
  const wipeAndSeedRepo = new SandboxWipeAndSeedRepository();

  return {
    now: () => new Date(),
    generateId: generateUuidV7,
    withTransaction: (fn) => withResultTransaction((tx) => fn(tx)),
    async findSandboxByOwner(ownerUserId) {
      const db = getDatabase();
      const rows = await db
        .select({
          id: warehouses.id,
          ownerId: warehouses.ownerId,
          name: warehouses.name,
          timezone: warehouses.timezone,
          isSandbox: warehouses.isSandbox,
          sandboxSeededAt: warehouses.sandboxSeededAt,
          createdAt: warehouses.createdAt,
          updatedAt: warehouses.updatedAt,
        })
        .from(warehouses)
        .where(and(eq(warehouses.ownerId, ownerUserId), eq(warehouses.isSandbox, true)))
        .limit(1);
      return rows[0] ?? null;
    },
    async findWarehouseAndMembershipInTx(tx, warehouseId, userId) {
      const dbTx = tx as DatabaseTransaction;
      const [warehouseRows, memberRows] = await Promise.all([
        dbTx
          .select({
            id: warehouses.id,
            ownerId: warehouses.ownerId,
            name: warehouses.name,
            timezone: warehouses.timezone,
            isSandbox: warehouses.isSandbox,
            sandboxSeededAt: warehouses.sandboxSeededAt,
            createdAt: warehouses.createdAt,
            updatedAt: warehouses.updatedAt,
          })
          .from(warehouses)
          .where(eq(warehouses.id, warehouseId))
          .limit(1),
        dbTx
          .select({
            isOwner: warehouseMemberships.isOwner,
            activeRole: warehouseMemberships.activeRole,
          })
          .from(warehouseMemberships)
          .where(
            and(
              eq(warehouseMemberships.warehouseId, warehouseId),
              eq(warehouseMemberships.userId, userId),
            ),
          )
          .limit(1),
      ]);
      const warehouse = warehouseRows[0];
      const membership = memberRows[0];
      if (!warehouse || !membership) {
        return null;
      }
      return { warehouse, membership };
    },
    async createSandboxWarehouseRowInTx(tx, input) {
      const dbTx = tx as DatabaseTransaction;
      const inserted = await dbTx
        .insert(warehouses)
        .values({
          id: input.warehouseId,
          ownerId: input.ownerId,
          name: input.name,
          timezone: input.timezone,
          isSandbox: true,
          sandboxSeededAt: input.now,
          createdAt: input.now,
          updatedAt: input.now,
        })
        .onConflictDoNothing()
        .returning({
          id: warehouses.id,
          ownerId: warehouses.ownerId,
          name: warehouses.name,
          timezone: warehouses.timezone,
          isSandbox: warehouses.isSandbox,
          sandboxSeededAt: warehouses.sandboxSeededAt,
          createdAt: warehouses.createdAt,
          updatedAt: warehouses.updatedAt,
        });

      const insertedWarehouse = inserted[0];
      if (!insertedWarehouse) {
        const existing = await dbTx
          .select({
            id: warehouses.id,
            ownerId: warehouses.ownerId,
            name: warehouses.name,
            timezone: warehouses.timezone,
            isSandbox: warehouses.isSandbox,
            sandboxSeededAt: warehouses.sandboxSeededAt,
            createdAt: warehouses.createdAt,
            updatedAt: warehouses.updatedAt,
          })
          .from(warehouses)
          .where(and(eq(warehouses.ownerId, input.ownerId), eq(warehouses.isSandbox, true)))
          .limit(1);
        const warehouse = existing[0];
        if (!warehouse) {
          throw new Error("Sandbox warehouse conflict occurred without an existing row.");
        }
        return { created: false, warehouse };
      }

      await dbTx.insert(warehouseMemberships).values({
        id: generateUuidV7(),
        warehouseId: insertedWarehouse.id,
        userId: input.ownerId,
        isOwner: true,
        grantedRoles: [
          "warehouse_manager",
          "system_administrator",
          "wms_operator",
          "receiver",
          "picker",
          "checker",
          "packer",
          "loader",
          "inventory_auditor",
        ],
        activeRole: "warehouse_manager",
        roleClampedNoticePending: false,
      });
      return { created: true, warehouse: insertedWarehouse };
    },
    tryAcquireExclusiveLockInTx: (tx, warehouseId) =>
      tryAcquireSandboxResetExclusiveLockInTx(tx, warehouseId),
    isResetLockedInTx: (tx, warehouseId) => isSandboxResetLockedInTx(tx, warehouseId),
    wipeOperationalDataInTx: (tx, warehouseId) =>
      wipeAndSeedRepo.wipeOperationalDataInTx(tx as DatabaseTransaction, warehouseId),
    seedBaselineInTx: (tx, baseline) =>
      wipeAndSeedRepo.seedBaselineInTx(tx as DatabaseTransaction, baseline),
    inspectOwnerActiveWorkInTx: (tx, warehouseId, ownerUserId) =>
      preflightRepo.inspectOwnerActiveWorkInTx(tx as DatabaseTransaction, warehouseId, ownerUserId),
    checkResetCooldown: (tx, ownerUserId, now) =>
      cooldownRepo.checkResetCooldown(ownerUserId, now, tx as never),
    recordResetCommitInTx: (tx, ownerUserId, now) =>
      cooldownRepo.recordResetCommitInTx(tx as DatabaseTransaction, ownerUserId, now),
    updateLastVisitedWarehouse,
  };
}

export async function getCurrentSandboxStatus(userId: string) {
  return withSandboxLog("getCurrentSandboxStatus", null, userId, () =>
    createSandboxUseCases(buildDefaultSandboxPorts()).getCurrentSandboxStatus(userId),
  );
}

export async function provisionSandboxWarehouse(userId: string, locale = "uk") {
  return withSandboxLog("provisionSandboxWarehouse", null, userId, () =>
    createSandboxUseCases(buildDefaultSandboxPorts()).provisionSandboxWarehouse(userId, locale),
  );
}

export async function getSandboxResetPreflight(userId: string, warehouseId: string) {
  return withSandboxLog("getSandboxResetPreflight", warehouseId, userId, () =>
    createSandboxUseCases(buildDefaultSandboxPorts()).getSandboxResetPreflight(userId, warehouseId),
  );
}

export async function resetSandboxWarehouse(userId: string, warehouseId: string, locale = "uk") {
  return withSandboxLog("resetSandboxWarehouse", warehouseId, userId, () =>
    createSandboxUseCases(buildDefaultSandboxPorts()).resetSandboxWarehouse(
      userId,
      warehouseId,
      locale,
    ),
  );
}

export type {
  ProvisionSandboxResultDto,
  SandboxResetPreflightDto,
  SandboxResetResultDto,
  SandboxStatusDto,
} from "./application/sandbox-use-cases";
