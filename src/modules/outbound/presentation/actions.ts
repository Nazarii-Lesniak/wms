"use server";

import { revalidatePath } from "next/cache";
import { requireAuth } from "@/modules/auth";
import {
  reassignCartPutbackTaskAction as delegateReassignCartPutbackTaskAction,
  reclaimOutboundTaskAction as delegateReclaimOutboundTaskAction,
} from "@/modules/tasks";
import type { AppError } from "@/shared/errors";
import {
  cancelOutboundOrderSchema,
  checkerFlagDiscrepancySchema,
  checkerVerifySchema,
  confirmPickStopSchema,
  confirmShipmentSchema,
  dropOffPickToPackingSchema,
  finalizeShortPickSchema,
  packAndStageOrderSchema,
  reportShortPickSchema,
  setOutboundVipSchema,
  supervisorResolveHoldSchema,
} from "../application";
import {
  allocateOutboundOrder,
  cancelOutboundOrder,
  confirmOrderShipment,
  confirmPickShortShip,
  dropoffOrderToPacking,
  packAndStageOrder,
  recordPickTransfer,
  reportCheckerDiscrepancy,
  reportShortPick,
  resolveOutboundSupervisorHold,
  setOutboundOrderVip,
  verifyPickedOrder,
} from "../service";

function toFailure(error: AppError) {
  const details = error.details as
    | {
        readonly reason?: string;
        readonly field?: string;
        readonly fieldErrors?: Readonly<Record<string, string>>;
        readonly requestedQuantity?: number;
        readonly availableQuantity?: number;
        readonly shortfall?: number;
        readonly nonStorageAvailableQuantity?: number;
      }
    | undefined;
  const errorDetails =
    details &&
    (typeof details.requestedQuantity === "number" ||
      typeof details.availableQuantity === "number" ||
      typeof details.shortfall === "number" ||
      typeof details.nonStorageAvailableQuantity === "number")
      ? {
          ...(typeof details.requestedQuantity === "number"
            ? { requestedQuantity: details.requestedQuantity }
            : {}),
          ...(typeof details.availableQuantity === "number"
            ? { availableQuantity: details.availableQuantity }
            : {}),
          ...(typeof details.shortfall === "number" ? { shortfall: details.shortfall } : {}),
          ...(typeof details.nonStorageAvailableQuantity === "number"
            ? { nonStorageAvailableQuantity: details.nonStorageAvailableQuantity }
            : {}),
        }
      : undefined;
  return {
    ok: false as const,
    errorCode: error.code,
    errorMessage: error.message,
    ...(details?.reason ? { errorReason: details.reason } : {}),
    ...(errorDetails ? { errorDetails } : {}),
    ...(details?.fieldErrors ? { fieldErrors: details.fieldErrors } : {}),
  };
}

function revalidateOutboundPaths(): void {
  revalidatePath("/[locale]/w/[warehouseId]/outbound", "page");
  revalidatePath("/[locale]/w/[warehouseId]/outbound/[orderId]/pick", "page");
  revalidatePath("/[locale]/w/[warehouseId]/outbound/[orderId]/verify", "page");
  revalidatePath("/[locale]/w/[warehouseId]/outbound/[orderId]/pack", "page");
  revalidatePath("/[locale]/w/[warehouseId]/outbound/[orderId]/ship", "page");
  revalidatePath("/[locale]/w/[warehouseId]/tasks", "page");
}

export async function allocateOutboundOrderAction(warehouseId: string, orderId: string) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const result = await allocateOutboundOrder(auth.value.user.id, warehouseId, orderId);
  if (!result.ok) return toFailure(result.error);
  revalidateOutboundPaths();
  return { ok: true as const, data: result.value };
}

export async function setOutboundOrderVipAction(
  warehouseId: string,
  orderId: string,
  input: unknown,
) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const parsed = setOutboundVipSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid VIP input.",
    };
  }
  const result = await setOutboundOrderVip(auth.value.user.id, warehouseId, orderId, parsed.data);
  if (!result.ok) return toFailure(result.error);
  revalidateOutboundPaths();
  return { ok: true as const, data: result.value };
}

export async function cancelOutboundOrderAction(
  warehouseId: string,
  orderId: string,
  input: unknown,
) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const parsed = cancelOutboundOrderSchema.safeParse(input ?? {});
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid cancel payload.",
    };
  }
  const result = await cancelOutboundOrder(auth.value.user.id, warehouseId, orderId, parsed.data);
  if (!result.ok) return toFailure(result.error);
  revalidateOutboundPaths();
  return { ok: true as const, data: result.value };
}

export async function recordPickTransferAction(
  warehouseId: string,
  orderId: string,
  input: unknown,
) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const parsed = confirmPickStopSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid pick transfer payload.",
    };
  }
  const result = await recordPickTransfer(auth.value.user.id, warehouseId, orderId, parsed.data);
  if (!result.ok) return toFailure(result.error);
  revalidateOutboundPaths();
  return { ok: true as const, data: result.value };
}

export async function reportShortPickAction(warehouseId: string, orderId: string, input: unknown) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const parsed = reportShortPickSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid short-pick payload.",
    };
  }
  const result = await reportShortPick(auth.value.user.id, warehouseId, orderId, parsed.data);
  if (!result.ok) return toFailure(result.error);
  revalidateOutboundPaths();
  return { ok: true as const, data: result.value };
}

export async function confirmPickShortShipAction(
  warehouseId: string,
  orderId: string,
  input: unknown,
) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const parsed = finalizeShortPickSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid short-ship payload.",
    };
  }
  const result = await confirmPickShortShip(auth.value.user.id, warehouseId, orderId, parsed.data);
  if (!result.ok) return toFailure(result.error);
  revalidateOutboundPaths();
  return { ok: true as const, data: result.value };
}

export async function dropoffOrderToPackingAction(
  warehouseId: string,
  orderId: string,
  input: unknown,
) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const parsed = dropOffPickToPackingSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid drop-off payload.",
    };
  }
  const result = await dropoffOrderToPacking(auth.value.user.id, warehouseId, orderId, parsed.data);
  if (!result.ok) return toFailure(result.error);
  revalidateOutboundPaths();
  return { ok: true as const, data: result.value };
}

export async function verifyPickedOrderAction(
  warehouseId: string,
  orderId: string,
  input: unknown,
) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const parsed = checkerVerifySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid verification payload.",
    };
  }
  const result = await verifyPickedOrder(auth.value.user.id, warehouseId, orderId, parsed.data);
  if (!result.ok) return toFailure(result.error);
  revalidateOutboundPaths();
  return { ok: true as const, data: result.value };
}

export async function reportCheckerDiscrepancyAction(
  warehouseId: string,
  orderId: string,
  input: unknown,
) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const parsed = checkerFlagDiscrepancySchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid discrepancy payload.",
    };
  }
  const result = await reportCheckerDiscrepancy(
    auth.value.user.id,
    warehouseId,
    orderId,
    parsed.data,
  );
  if (!result.ok) return toFailure(result.error);
  revalidateOutboundPaths();
  return { ok: true as const, data: result.value };
}

export async function resolveOutboundSupervisorHoldAction(
  warehouseId: string,
  orderId: string,
  input: unknown,
) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const parsed = supervisorResolveHoldSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid hold resolution payload.",
    };
  }
  const result = await resolveOutboundSupervisorHold(
    auth.value.user.id,
    warehouseId,
    orderId,
    parsed.data,
  );
  if (!result.ok) return toFailure(result.error);
  revalidateOutboundPaths();
  return { ok: true as const, data: result.value };
}

export async function packAndStageOrderAction(
  warehouseId: string,
  orderId: string,
  input: unknown,
) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const parsed = packAndStageOrderSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid packing payload.",
    };
  }
  const result = await packAndStageOrder(auth.value.user.id, warehouseId, orderId, parsed.data);
  if (!result.ok) return toFailure(result.error);
  revalidateOutboundPaths();
  return { ok: true as const, data: result.value };
}

export async function confirmOrderShipmentAction(
  warehouseId: string,
  orderId: string,
  input: unknown,
) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const parsed = confirmShipmentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid shipment payload.",
    };
  }
  const result = await confirmOrderShipment(auth.value.user.id, warehouseId, orderId, parsed.data);
  if (!result.ok) return toFailure(result.error);
  revalidateOutboundPaths();
  return { ok: true as const, data: result.value };
}

export async function reclaimOutboundTaskAction(
  warehouseId: string,
  taskId: string,
  input: Parameters<typeof delegateReclaimOutboundTaskAction>[2],
) {
  return delegateReclaimOutboundTaskAction(warehouseId, taskId, input);
}

export async function reassignCartPutbackTaskAction(
  warehouseId: string,
  taskId: string,
  targetWorkerUserId: string,
  physicalHandoffConfirmed: boolean,
) {
  return delegateReassignCartPutbackTaskAction(
    warehouseId,
    taskId,
    targetWorkerUserId,
    physicalHandoffConfirmed,
  );
}
