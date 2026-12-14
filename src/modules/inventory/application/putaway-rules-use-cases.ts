import { type AppError, err, ok, type Result } from "@/shared/errors";
import {
  createInventoryConflictError,
  createInventoryNotFoundError,
  INVENTORY_ERROR_REASONS,
  type PutawayRuleKind,
  validatePutawayRuleInput,
  validationFieldError,
} from "../domain";
import { requireRoleAndRateLimit } from "./guards";
import type { InventoryAppPorts, PutawayRuleRecord } from "./ports";

export interface CreatePutawayRuleInput {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly ruleKind: PutawayRuleKind;
  readonly staticBinId: string | null;
  readonly skuId: string | null;
  readonly skuCategoryId: string | null;
  readonly targetZoneId: string | null;
  readonly minTierLevel: number | null;
  readonly maxTierLevel: number | null;
  readonly allowMixedSku: boolean;
  readonly allowMixedBatch: boolean;
  readonly priorityRank: number;
}

export interface UpdatePutawayRuleInput {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly ruleId: string;
  readonly targetZoneId?: string | null;
  readonly minTierLevel?: number | null;
  readonly maxTierLevel?: number | null;
  readonly allowMixedSku?: boolean;
  readonly allowMixedBatch?: boolean;
  readonly priorityRank?: number;
  readonly isActive?: boolean;
}

export interface DeletePutawayRuleInput {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly ruleId: string;
}

export async function createPutawayRuleUseCase(
  ports: InventoryAppPorts,
  input: CreatePutawayRuleInput,
): Promise<Result<PutawayRuleRecord, AppError>> {
  const validated = validatePutawayRuleInput(input);
  if (!validated.ok) {
    return validated;
  }

  const guard = await requireRoleAndRateLimit({
    ports,
    warehouseId: input.warehouseId,
    actorUserId: input.actorUserId,
    allowedRoles: ["system_administrator"],
    roleErrorMessage: "Only System Administrator can manage putaway rules.",
  });
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createInventoryNotFoundError("Warehouse"));
    }

    if (input.ruleKind === "static_bin" && input.staticBinId && input.skuId) {
      const bin = await ports.topology.findBinByIdInTx(
        transaction,
        input.warehouseId,
        input.staticBinId,
      );
      if (!bin) {
        return err(createInventoryNotFoundError("Static bin"));
      }
      if (!bin.isActive) {
        return err(
          createInventoryConflictError(
            INVENTORY_ERROR_REASONS.LOCATION_INACTIVE,
            "Static bin putaway rule requires an active bin.",
          ),
        );
      }
      if (bin.storageMode !== "static") {
        return validationFieldError(
          "staticBinId",
          "Primary SKU putaway rule can only bind to a static-mode bin.",
          INVENTORY_ERROR_REASONS.PUTAWAY_RULE_BIN_MUST_BE_STATIC,
        );
      }

      const existingStatic = await ports.putawayRules.findActiveStaticRuleForBinInTx(
        transaction,
        input.warehouseId,
        input.staticBinId,
      );
      if (existingStatic) {
        return err(
          createInventoryConflictError(
            INVENTORY_ERROR_REASONS.STATIC_BIN_ALREADY_BOUND,
            "This static bin already has an active primary SKU putaway rule.",
          ),
        );
      }

      const sku = await ports.catalog.findSkuByIdInTx(transaction, input.warehouseId, input.skuId);
      if (!sku) {
        return err(createInventoryNotFoundError("SKU"));
      }
      if (!sku.isActive) {
        return err(
          createInventoryConflictError(
            INVENTORY_ERROR_REASONS.SKU_INACTIVE,
            "Cannot bind putaway rule to an inactive SKU.",
          ),
        );
      }
    } else {
      if (input.skuId) {
        const sku = await ports.catalog.findSkuByIdInTx(
          transaction,
          input.warehouseId,
          input.skuId,
        );
        if (!sku) {
          return err(createInventoryNotFoundError("SKU"));
        }
        if (!sku.isActive) {
          return err(
            createInventoryConflictError(
              INVENTORY_ERROR_REASONS.SKU_INACTIVE,
              "Cannot assign an inactive SKU to a putaway rule.",
            ),
          );
        }
      }
      if (input.skuCategoryId) {
        const category = await ports.catalog.findCategoryByIdInTx(
          transaction,
          input.warehouseId,
          input.skuCategoryId,
        );
        if (!category) {
          return err(createInventoryNotFoundError("SKU Category"));
        }
        if (!category.isActive) {
          return err(
            createInventoryConflictError(
              INVENTORY_ERROR_REASONS.CATEGORY_INACTIVE,
              "Cannot assign an inactive SKU category to a putaway rule.",
            ),
          );
        }
      }
      if (input.targetZoneId) {
        const zone = await ports.topology.findZoneByIdInTx(
          transaction,
          input.warehouseId,
          input.targetZoneId,
        );
        if (!zone) {
          return err(createInventoryNotFoundError("Target zone"));
        }
        if (zone.zoneType !== "storage") {
          return validationFieldError(
            "targetZoneId",
            "Dynamic putaway rule target zone must be a Storage zone.",
            INVENTORY_ERROR_REASONS.PUTAWAY_RULE_TARGET_ZONE_MUST_BE_STORAGE,
          );
        }
      }
    }

    const created = await ports.putawayRules.insertRule(transaction, {
      id: ports.generateId(),
      warehouseId: input.warehouseId,
      ruleKind: input.ruleKind,
      staticBinId: input.staticBinId,
      skuId: input.skuId,
      skuCategoryId: input.skuCategoryId,
      targetZoneId: input.targetZoneId,
      minTierLevel: input.minTierLevel,
      maxTierLevel: input.maxTierLevel,
      allowMixedSku: input.allowMixedSku,
      allowMixedBatch: input.allowMixedBatch,
      priorityRank: input.priorityRank,
    });
    return ok(created);
  });
}

export async function updatePutawayRuleUseCase(
  ports: InventoryAppPorts,
  input: UpdatePutawayRuleInput,
): Promise<Result<PutawayRuleRecord, AppError>> {
  const guard = await requireRoleAndRateLimit({
    ports,
    warehouseId: input.warehouseId,
    actorUserId: input.actorUserId,
    allowedRoles: ["system_administrator"],
    roleErrorMessage: "Only System Administrator can update putaway rules.",
  });
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createInventoryNotFoundError("Warehouse"));
    }

    const existing = await ports.putawayRules.findByIdInTxForUpdate(
      transaction,
      input.warehouseId,
      input.ruleId,
    );
    if (!existing) {
      return err(createInventoryNotFoundError("Putaway rule"));
    }

    const merged = {
      ruleKind: existing.ruleKind,
      staticBinId: existing.staticBinId,
      skuId: existing.skuId,
      skuCategoryId: existing.skuCategoryId,
      targetZoneId: input.targetZoneId !== undefined ? input.targetZoneId : existing.targetZoneId,
      minTierLevel: input.minTierLevel !== undefined ? input.minTierLevel : existing.minTierLevel,
      maxTierLevel: input.maxTierLevel !== undefined ? input.maxTierLevel : existing.maxTierLevel,
      allowMixedSku: input.allowMixedSku ?? existing.allowMixedSku,
      allowMixedBatch: input.allowMixedBatch ?? existing.allowMixedBatch,
      priorityRank: input.priorityRank ?? existing.priorityRank,
    };

    const validated = validatePutawayRuleInput(merged);
    if (!validated.ok) {
      return validated;
    }

    if (merged.ruleKind === "dynamic" && merged.targetZoneId) {
      const zone = await ports.topology.findZoneByIdInTx(
        transaction,
        input.warehouseId,
        merged.targetZoneId,
      );
      if (!zone) {
        return err(createInventoryNotFoundError("Target zone"));
      }
      if (zone.zoneType !== "storage") {
        return validationFieldError(
          "targetZoneId",
          "Dynamic putaway rule target zone must be a Storage zone.",
          INVENTORY_ERROR_REASONS.PUTAWAY_RULE_TARGET_ZONE_MUST_BE_STORAGE,
        );
      }
    }

    if (
      merged.ruleKind === "static_bin" &&
      input.isActive === true &&
      !existing.isActive &&
      existing.staticBinId
    ) {
      const bin = await ports.topology.findBinByIdInTx(
        transaction,
        input.warehouseId,
        existing.staticBinId,
      );
      if (!bin?.isActive || bin.storageMode !== "static") {
        return err(
          createInventoryConflictError(
            INVENTORY_ERROR_REASONS.PUTAWAY_RULE_BIN_MUST_BE_STATIC,
            "Static bin must remain active and in static storage mode to reactivate this rule.",
          ),
        );
      }
      const conflict = await ports.putawayRules.findActiveStaticRuleForBinInTx(
        transaction,
        input.warehouseId,
        existing.staticBinId,
        existing.id,
      );
      if (conflict) {
        return err(
          createInventoryConflictError(
            INVENTORY_ERROR_REASONS.STATIC_BIN_ALREADY_BOUND,
            "Another active primary SKU rule already binds this static bin.",
          ),
        );
      }
    }

    const updated = await ports.putawayRules.updateRule(
      transaction,
      input.warehouseId,
      input.ruleId,
      {
        targetZoneId: input.targetZoneId,
        minTierLevel: input.minTierLevel,
        maxTierLevel: input.maxTierLevel,
        allowMixedSku: input.allowMixedSku,
        allowMixedBatch: input.allowMixedBatch,
        priorityRank: input.priorityRank,
        isActive: input.isActive,
      },
    );
    if (!updated) {
      return err(createInventoryNotFoundError("Putaway rule"));
    }
    return ok(updated);
  });
}

export async function deletePutawayRuleUseCase(
  ports: InventoryAppPorts,
  input: DeletePutawayRuleInput,
): Promise<Result<{ readonly deleted: true; readonly ruleId: string }, AppError>> {
  const guard = await requireRoleAndRateLimit({
    ports,
    warehouseId: input.warehouseId,
    actorUserId: input.actorUserId,
    allowedRoles: ["system_administrator"],
    roleErrorMessage: "Only System Administrator can delete putaway rules.",
  });
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createInventoryNotFoundError("Warehouse"));
    }

    const existing = await ports.putawayRules.findByIdInTxForUpdate(
      transaction,
      input.warehouseId,
      input.ruleId,
    );
    if (!existing) {
      return err(createInventoryNotFoundError("Putaway rule"));
    }

    const referenced = await ports.putawayRules.hasLedgerOrExpectedReferencesInTx(
      transaction,
      input.warehouseId,
      input.ruleId,
    );
    if (referenced) {
      return err(
        createInventoryConflictError(
          INVENTORY_ERROR_REASONS.PUTAWAY_RULE_REFERENCED,
          "Putaway rule is referenced by expected commitments or stock ledger history; deactivate it instead.",
        ),
      );
    }

    await ports.putawayRules.deleteRule(transaction, input.warehouseId, input.ruleId);
    return ok({ deleted: true, ruleId: input.ruleId });
  });
}
