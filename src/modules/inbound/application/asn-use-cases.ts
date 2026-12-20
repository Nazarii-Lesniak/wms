import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  assertAsnTransition,
  canCancelAsn,
  canDeleteAsn,
  canEditAsn,
  canReleaseAsn,
  isDuplicateAsnNumberError,
  validateAsnLinesInput,
  validateAsnNumber,
} from "../domain";
import type { InboundAppPorts, InboundAsnLineRecord, InboundAsnRecord } from "./ports";

export interface CreateOrUpdateAsnInput {
  readonly warehouseId: string;
  readonly actorUserId: string;
  readonly asnNumber: string;
  readonly partnerId: string;
  readonly expectedArrivalDate: string | null;
  readonly notes: string | null;
  readonly lines: readonly {
    readonly skuId: string;
    readonly skuPackagingId?: string | null;
    readonly expectedQuantity: number;
  }[];
}

const ASN_MANAGER_ROLES = new Set(["wms_operator"]);

async function requireInboundRoleInTx(
  ports: InboundAppPorts,
  warehouseId: string,
  actorUserId: string,
  allowedRoles: ReadonlySet<string>,
  roleError: string,
): Promise<Result<void, AppError>> {
  const memberResult = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!memberResult.ok) {
    return memberResult;
  }
  if (!allowedRoles.has(memberResult.value.activeRole)) {
    return err(createAppError("FORBIDDEN", roleError));
  }
  return ok(undefined);
}

async function requireInboundRoleAndRateLimit(
  ports: InboundAppPorts,
  warehouseId: string,
  actorUserId: string,
  allowedRoles: ReadonlySet<string>,
  roleError: string,
): Promise<Result<void, AppError>> {
  const memberResult = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!memberResult.ok) {
    return memberResult;
  }
  if (!allowedRoles.has(memberResult.value.activeRole)) {
    return err(createAppError("FORBIDDEN", roleError));
  }
  const rate = await ports.consumeWriteRateLimit(warehouseId, actorUserId);
  if (!rate.allowed) {
    return err(
      createAppError("RATE_LIMITED", "Too many inbound write requests. Please retry shortly.", {
        retryAfterSeconds: rate.retryAfterSeconds,
      }),
    );
  }
  return ok(undefined);
}

async function validatePartnerAndLinesInTx(
  ports: InboundAppPorts,
  transaction: unknown,
  input: CreateOrUpdateAsnInput,
): Promise<
  Result<
    {
      readonly asnNumber: string;
      readonly lines: readonly {
        readonly id: string;
        readonly skuId: string;
        readonly skuPackagingId: string | null;
        readonly expectedQuantity: number;
      }[];
    },
    AppError
  >
> {
  const asnNumberResult = validateAsnNumber(input.asnNumber);
  if (!asnNumberResult.ok) {
    return asnNumberResult;
  }

  const linesResult = validateAsnLinesInput(input.lines);
  if (!linesResult.ok) {
    return linesResult;
  }

  const partner = await ports.catalog.findActiveSupplierPartnerInTx(
    transaction,
    input.warehouseId,
    input.partnerId,
  );
  if (!partner?.isActive || (partner.roleType !== "supplier" && partner.roleType !== "both")) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        "ASN partner must be an active supplier or dual-role partner.",
        { field: "partnerId" },
      ),
    );
  }

  const normalizedLines: Array<{
    readonly id: string;
    readonly skuId: string;
    readonly skuPackagingId: string | null;
    readonly expectedQuantity: number;
  }> = [];

  for (let index = 0; index < input.lines.length; index += 1) {
    const line = input.lines[index];
    if (!line) {
      continue;
    }
    const sku = await ports.catalog.findSkuInTx(transaction, input.warehouseId, line.skuId);
    if (!sku?.isActive) {
      return err(
        createAppError("VALIDATION_ERROR", "ASN line references an inactive or missing SKU.", {
          field: `lines.${index}.skuId`,
        }),
      );
    }

    const packagingId = line.skuPackagingId ?? null;
    if (packagingId) {
      const packaging = await ports.catalog.findPackagingInTx(
        transaction,
        input.warehouseId,
        packagingId,
      );
      if (!packaging?.isActive || packaging.skuId !== sku.id) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            "ASN line packaging is inactive or does not belong to the SKU.",
            { field: `lines.${index}.skuPackagingId` },
          ),
        );
      }
      if (line.expectedQuantity % packaging.baseUomMultiplier !== 0) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            `Expected quantity must be a multiple of the selected packaging multiplier (${packaging.baseUomMultiplier}).`,
            { field: `lines.${index}.expectedQuantity` },
          ),
        );
      }
    }

    normalizedLines.push({
      id: ports.generateId(),
      skuId: line.skuId,
      skuPackagingId: packagingId,
      expectedQuantity: line.expectedQuantity,
    });
  }

  return ok({
    asnNumber: asnNumberResult.value,
    lines: normalizedLines,
  });
}

export async function createAsnUseCase(
  ports: InboundAppPorts,
  input: CreateOrUpdateAsnInput,
): Promise<
  Result<
    { readonly asn: InboundAsnRecord; readonly lines: readonly InboundAsnLineRecord[] },
    AppError
  >
> {
  const guard = await requireInboundRoleAndRateLimit(
    ports,
    input.warehouseId,
    input.actorUserId,
    ASN_MANAGER_ROLES,
    "Only Owner, Manager, or Dispatcher can create ASNs.",
  );
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireInboundRoleInTx(
      ports,
      input.warehouseId,
      input.actorUserId,
      ASN_MANAGER_ROLES,
      "Only Dispatcher (wms_operator) can create ASNs.",
    );
    if (!inTxRole.ok) {
      return inTxRole;
    }

    const validated = await validatePartnerAndLinesInTx(ports, transaction, input);
    if (!validated.ok) {
      return validated;
    }

    try {
      const created = await ports.asns.insertAsnWithLinesInTx(transaction, {
        id: ports.generateId(),
        warehouseId: input.warehouseId,
        asnNumber: validated.value.asnNumber,
        partnerId: input.partnerId,
        expectedArrivalDate: input.expectedArrivalDate,
        notes: input.notes?.trim() ? input.notes.trim() : null,
        createdByUserId: input.actorUserId,
        lines: validated.value.lines,
      });

      return ok(created);
    } catch (error) {
      if (isDuplicateAsnNumberError(error)) {
        return err(
          createAppError("CONFLICT", "An ASN with this number already exists in this warehouse.", {
            field: "asnNumber",
          }),
        );
      }
      throw error;
    }
  });
}

export async function updateDraftAsnUseCase(
  ports: InboundAppPorts,
  asnId: string,
  input: CreateOrUpdateAsnInput,
): Promise<
  Result<
    { readonly asn: InboundAsnRecord; readonly lines: readonly InboundAsnLineRecord[] },
    AppError
  >
> {
  const guard = await requireInboundRoleAndRateLimit(
    ports,
    input.warehouseId,
    input.actorUserId,
    ASN_MANAGER_ROLES,
    "Only Owner, Manager, or Dispatcher can update ASNs.",
  );
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireInboundRoleInTx(
      ports,
      input.warehouseId,
      input.actorUserId,
      ASN_MANAGER_ROLES,
      "Only Dispatcher (wms_operator) can update ASNs.",
    );
    if (!inTxRole.ok) {
      return inTxRole;
    }

    const existing = await ports.asns.findByIdInTxForUpdate(transaction, input.warehouseId, asnId);
    if (!existing) {
      return err(createAppError("NOT_FOUND", "ASN not found."));
    }
    if (!canEditAsn(existing.status)) {
      return err(
        createAppError(
          "CONFLICT",
          `ASN '${existing.asnNumber}' cannot be edited in '${existing.status}' status.`,
        ),
      );
    }

    const validated = await validatePartnerAndLinesInTx(ports, transaction, input);
    if (!validated.ok) {
      return validated;
    }

    try {
      const updated = await ports.asns.updateDraftAsnInTx(transaction, input.warehouseId, asnId, {
        asnNumber: validated.value.asnNumber,
        partnerId: input.partnerId,
        expectedArrivalDate: input.expectedArrivalDate,
        notes: input.notes?.trim() ? input.notes.trim() : null,
        lines: validated.value.lines,
      });
      if (!updated) {
        return err(createAppError("NOT_FOUND", "ASN not found."));
      }
      return ok(updated);
    } catch (error) {
      if (isDuplicateAsnNumberError(error)) {
        return err(
          createAppError("CONFLICT", "An ASN with this number already exists in this warehouse.", {
            field: "asnNumber",
          }),
        );
      }
      throw error;
    }
  });
}

export async function deleteDraftAsnUseCase(
  ports: InboundAppPorts,
  input: { readonly warehouseId: string; readonly actorUserId: string; readonly asnId: string },
): Promise<Result<{ readonly deleted: true }, AppError>> {
  const guard = await requireInboundRoleAndRateLimit(
    ports,
    input.warehouseId,
    input.actorUserId,
    ASN_MANAGER_ROLES,
    "Only Owner, Manager, or Dispatcher can delete Draft ASNs.",
  );
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireInboundRoleInTx(
      ports,
      input.warehouseId,
      input.actorUserId,
      ASN_MANAGER_ROLES,
      "Only Dispatcher (wms_operator) can delete Draft ASNs.",
    );
    if (!inTxRole.ok) {
      return inTxRole;
    }
    const existing = await ports.asns.findByIdInTxForUpdate(
      transaction,
      input.warehouseId,
      input.asnId,
    );
    if (!existing) {
      return err(createAppError("NOT_FOUND", "ASN not found."));
    }
    if (!canDeleteAsn(existing.status)) {
      return err(
        createAppError("CONFLICT", `ASN '${existing.asnNumber}' cannot be deleted once released.`),
      );
    }
    await ports.asns.deleteDraftAsnInTx(transaction, input.warehouseId, input.asnId);
    return ok({ deleted: true });
  });
}

export async function releaseAsnUseCase(
  ports: InboundAppPorts,
  input: { readonly warehouseId: string; readonly actorUserId: string; readonly asnId: string },
): Promise<Result<InboundAsnRecord, AppError>> {
  const guard = await requireInboundRoleAndRateLimit(
    ports,
    input.warehouseId,
    input.actorUserId,
    ASN_MANAGER_ROLES,
    "Only Owner, Manager, or Dispatcher can release ASNs.",
  );
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireInboundRoleInTx(
      ports,
      input.warehouseId,
      input.actorUserId,
      ASN_MANAGER_ROLES,
      "Only Dispatcher (wms_operator) can release ASNs.",
    );
    if (!inTxRole.ok) {
      return inTxRole;
    }
    const existing = await ports.asns.findByIdInTxForUpdate(
      transaction,
      input.warehouseId,
      input.asnId,
    );
    if (!existing) {
      return err(createAppError("NOT_FOUND", "ASN not found."));
    }
    if (!canReleaseAsn(existing.status)) {
      return assertAsnTransition(existing.status, "expected") as Result<InboundAsnRecord, AppError>;
    }

    const lines = await ports.asns.listLinesByAsnInTx(transaction, input.warehouseId, input.asnId);
    if (lines.length === 0) {
      return err(createAppError("VALIDATION_ERROR", "Cannot release an ASN with zero lines."));
    }

    const updated = await ports.asns.updateAsnStatusInTx(
      transaction,
      input.warehouseId,
      input.asnId,
      {
        status: "expected",
        releasedByUserId: input.actorUserId,
        releasedAt: ports.now(),
      },
    );
    if (!updated) {
      return err(createAppError("NOT_FOUND", "ASN not found."));
    }
    return ok(updated);
  });
}

export async function cancelAsnUseCase(
  ports: InboundAppPorts,
  input: { readonly warehouseId: string; readonly actorUserId: string; readonly asnId: string },
): Promise<Result<InboundAsnRecord, AppError>> {
  const guard = await requireInboundRoleAndRateLimit(
    ports,
    input.warehouseId,
    input.actorUserId,
    ASN_MANAGER_ROLES,
    "Only Owner, Manager, or Dispatcher can cancel Expected ASNs.",
  );
  if (!guard.ok) {
    return guard;
  }

  return ports.runInTransaction(async (transaction) => {
    const warehouse = await ports.lockWarehouseForUpdate(transaction, input.warehouseId);
    if (!warehouse) {
      return err(createAppError("NOT_FOUND", "Warehouse not found."));
    }
    const inTxRole = await requireInboundRoleInTx(
      ports,
      input.warehouseId,
      input.actorUserId,
      ASN_MANAGER_ROLES,
      "Only Dispatcher (wms_operator) can cancel Expected ASNs.",
    );
    if (!inTxRole.ok) {
      return inTxRole;
    }
    const existing = await ports.asns.findByIdInTxForUpdate(
      transaction,
      input.warehouseId,
      input.asnId,
    );
    if (!existing) {
      return err(createAppError("NOT_FOUND", "ASN not found."));
    }
    if (!canCancelAsn(existing.status)) {
      return assertAsnTransition(existing.status, "cancelled") as Result<
        InboundAsnRecord,
        AppError
      >;
    }

    const updated = await ports.asns.updateAsnStatusInTx(
      transaction,
      input.warehouseId,
      input.asnId,
      {
        status: "cancelled",
        cancelledByUserId: input.actorUserId,
        cancelledAt: ports.now(),
      },
    );
    if (!updated) {
      return err(createAppError("NOT_FOUND", "ASN not found."));
    }
    return ok(updated);
  });
}
