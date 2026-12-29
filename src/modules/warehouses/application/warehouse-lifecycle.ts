import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import { isValidUuid } from "@/shared/ids";
import {
  canCreateOwnedWarehouse,
  canLeaveWarehouse,
  createWarehouseSchema,
  deleteWarehouseSchema,
  matchesWarehouseNameVerbatim,
  updateWarehouseSchema,
  WAREHOUSE_ERROR_REASONS,
} from "../domain";
import type {
  AccessibleWarehouseItem,
  PageResult,
  WarehouseEntity,
  WarehousesPorts,
} from "./ports";

export interface PostLoginLandingResult {
  readonly nextWarehouseId: string | null;
}

export function createWarehouseLifecycleUseCases(ports: WarehousesPorts) {
  async function resolveNextWarehouseId(
    userId: string,
    lastVisitedWarehouseId: string | null,
  ): Promise<string | null> {
    const accessible = await ports.warehouses.listAccessibleWarehouses(userId, { limit: 100 });
    if (accessible.items.length === 0) {
      return null;
    }
    if (lastVisitedWarehouseId) {
      const stillAccessible = accessible.items.find(
        (item) => item.warehouse.id === lastVisitedWarehouseId,
      );
      if (stillAccessible) {
        return stillAccessible.warehouse.id;
      }
    }
    const ownedCustom = accessible.items.find(
      (item) => item.membership.isOwner && !item.warehouse.isSandbox,
    );
    if (ownedCustom) {
      return ownedCustom.warehouse.id;
    }
    const firstActiveSeat = accessible.items.find((item) => !item.warehouse.isSandbox);
    if (firstActiveSeat) {
      return firstActiveSeat.warehouse.id;
    }
    const sandbox = accessible.items.find((item) => item.warehouse.isSandbox);
    return sandbox?.warehouse.id ?? null;
  }

  return {
    async listAccessibleWarehouses(
      userId: string,
      pagination: { readonly after?: string; readonly limit?: number } = {},
    ): Promise<Result<PageResult<AccessibleWarehouseItem>, AppError>> {
      const page = await ports.warehouses.listAccessibleWarehouses(userId, {
        after: pagination.after,
        limit: pagination.limit ?? 50,
      });
      return ok(page);
    },

    async countOwnedCustomWarehouses(userId: string): Promise<number> {
      return ports.warehouses.countOwnedCustomWarehousesReadOnly(userId);
    },

    async resolvePostLoginLanding(
      userId: string,
      lastVisitedWarehouseId: string | null,
    ): Promise<PostLoginLandingResult> {
      const nextWarehouseId = await resolveNextWarehouseId(userId, lastVisitedWarehouseId);
      return { nextWarehouseId };
    },

    async createCustomWarehouse(
      userId: string,
      input: {
        readonly name: string;
        readonly address?: string | null;
      },
    ): Promise<Result<WarehouseEntity, AppError>> {
      const parsed = createWarehouseSchema.safeParse(input);
      if (!parsed.success) {
        return err(
          createAppError("VALIDATION_ERROR", "Please check the warehouse details.", {
            fieldErrors: parsed.error.flatten().fieldErrors,
          }),
        );
      }

      const outcome = await ports.runInTransaction(async (transaction) => {
        await ports.warehouses.lockUserRowForUpdate(transaction, userId);
        const ownedCount = await ports.warehouses.countOwnedCustomWarehouses(transaction, userId);
        const quotaCheck = canCreateOwnedWarehouse(ownedCount);
        if (!quotaCheck.ok) {
          return quotaCheck;
        }

        const created = await ports.warehouses.createWarehouseWithOwnerSeat(transaction, {
          ownerId: userId,
          name: parsed.data.name,
          address: parsed.data.address,
        });
        return ok(created.warehouse);
      });

      if (outcome.ok) {
        await ports.auth.updateLastVisitedWarehouse(userId, outcome.value.id);
      }
      return outcome;
    },

    async updateWarehouseMetadata(
      userId: string,
      warehouseId: string,
      input: {
        readonly name: string;
        readonly address?: string | null;
      },
    ): Promise<Result<WarehouseEntity, AppError>> {
      if (!isValidUuid(warehouseId)) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }

      const parsed = updateWarehouseSchema.safeParse(input);
      if (!parsed.success) {
        return err(
          createAppError("VALIDATION_ERROR", "Please check the warehouse details.", {
            fieldErrors: parsed.error.flatten().fieldErrors,
          }),
        );
      }

      const membership = await ports.memberships.findByWarehouseAndUser(warehouseId, userId);
      if (!membership) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }
      if (membership.activeRole !== "system_administrator") {
        return err(createAppError("FORBIDDEN", "Active System Administrator role is required."));
      }

      return ports.runInTransaction(async (transaction) => {
        const locked = await ports.warehouses.lockWarehouseRowForUpdate(transaction, warehouseId);
        if (!locked) {
          return err(createAppError("NOT_FOUND", "Warehouse not found."));
        }
        const txMembership = await ports.memberships.findByWarehouseAndUserInTx(
          transaction,
          warehouseId,
          userId,
        );
        if (!txMembership) {
          return err(createAppError("NOT_FOUND", "Warehouse not found."));
        }
        if (txMembership.activeRole !== "system_administrator") {
          return err(createAppError("FORBIDDEN", "Active System Administrator role is required."));
        }
        const updated = await ports.warehouses.updateWarehouseMetadata(
          transaction,
          warehouseId,
          parsed.data,
        );
        if (!updated) {
          return err(createAppError("NOT_FOUND", "Warehouse not found."));
        }
        return ok(updated);
      });
    },

    async deleteWarehouseInDangerZone(
      userId: string,
      warehouseId: string,
      input: { readonly confirmationName: string },
    ): Promise<Result<PostLoginLandingResult, AppError>> {
      if (!isValidUuid(warehouseId)) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }

      const parsed = deleteWarehouseSchema.safeParse(input);
      if (!parsed.success) {
        return err(
          createAppError("VALIDATION_ERROR", "Confirmation name is required.", {
            reason: WAREHOUSE_ERROR_REASONS.DANGER_ZONE_MISMATCH,
          }),
        );
      }

      const deletedOutcome = await ports.runInTransaction(async (transaction) => {
        const locked = await ports.warehouses.lockWarehouseRowForUpdate(transaction, warehouseId);
        if (!locked) {
          return err(createAppError("NOT_FOUND", "Warehouse not found."));
        }

        const membership = await ports.memberships.findByWarehouseAndUserInTx(
          transaction,
          warehouseId,
          userId,
        );
        if (!membership) {
          return err(createAppError("NOT_FOUND", "Warehouse not found."));
        }
        if (!membership.isOwner) {
          return err(
            createAppError("FORBIDDEN", "Only the Warehouse Owner can delete this warehouse.", {
              reason: WAREHOUSE_ERROR_REASONS.OWNER_REQUIRED,
            }),
          );
        }
        if (membership.activeRole !== "system_administrator") {
          return err(createAppError("FORBIDDEN", "Active System Administrator role is required."));
        }

        if (!matchesWarehouseNameVerbatim(locked.name, parsed.data.confirmationName)) {
          return err(
            createAppError(
              "VALIDATION_ERROR",
              "Confirmation name must match the current warehouse name exactly (case-sensitive).",
              { reason: WAREHOUSE_ERROR_REASONS.DANGER_ZONE_MISMATCH },
            ),
          );
        }

        if (ports.warehouses.acquireSandboxMutationSharedLockInTx) {
          const lockCheck = await ports.warehouses.acquireSandboxMutationSharedLockInTx(
            transaction,
            warehouseId,
            locked.isSandbox,
          );
          if (!lockCheck.ok) {
            return lockCheck;
          }
        }

        await ports.warehouses.deleteWarehouseCascade(transaction, warehouseId);
        return ok(undefined);
      });

      if (!deletedOutcome.ok) {
        return deletedOutcome;
      }

      const nextWarehouseId = await resolveNextWarehouseId(userId, null);
      await ports.auth.updateLastVisitedWarehouse(userId, nextWarehouseId);
      return ok({ nextWarehouseId });
    },

    async leaveWarehouse(
      userId: string,
      warehouseId: string,
    ): Promise<Result<PostLoginLandingResult, AppError>> {
      if (!isValidUuid(warehouseId)) {
        return err(createAppError("NOT_FOUND", "Warehouse not found."));
      }
      const leaveOutcome = await ports.runInTransaction(async (transaction) => {
        const locked = await ports.warehouses.lockWarehouseRowForUpdate(transaction, warehouseId);
        if (!locked) {
          return err(createAppError("NOT_FOUND", "Warehouse not found."));
        }

        const membership = await ports.memberships.findByWarehouseAndUserInTx(
          transaction,
          warehouseId,
          userId,
        );
        if (!membership) {
          return err(createAppError("NOT_FOUND", "Warehouse not found."));
        }

        const leaveCheck = canLeaveWarehouse({ isOwner: membership.isOwner });
        if (!leaveCheck.ok) {
          return leaveCheck;
        }

        if (ports.activeWorkProvider.hasActiveWorkInTx) {
          const hasActive = await ports.activeWorkProvider.hasActiveWorkInTx(
            transaction,
            warehouseId,
            userId,
          );
          if (hasActive) {
            return err(
              createAppError(
                "CONFLICT",
                "Cannot leave warehouse while holding an active task, blind recount, or non-empty cart.",
              ),
            );
          }
        }

        await ports.memberships.deleteMembership(transaction, warehouseId, membership.id);
        return ok(undefined);
      });

      if (!leaveOutcome.ok) {
        return leaveOutcome;
      }

      const nextWarehouseId = await resolveNextWarehouseId(userId, null);
      await ports.auth.updateLastVisitedWarehouse(userId, nextWarehouseId);
      return ok({ nextWarehouseId });
    },
  };
}
