"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuth } from "@/modules/auth";
import type { AppError } from "@/shared/errors";
import {
  abortPutawayTask,
  abortPutbackTask,
  claimOutboundTask,
  claimPutawayTask,
  completePutawayTask,
  completePutbackTask,
  overridePutawayTarget,
  pickupPutawayTask,
  pickupPutbackTask,
  reassignCartPutbackTask,
  reclaimOutboundTask,
  reclaimPutawayTask,
} from "../service";

function toFailure(error: AppError) {
  const details = error.details as
    | {
        readonly reason?: string;
        readonly field?: string;
        readonly fieldErrors?: Readonly<Record<string, string>>;
      }
    | undefined;
  const fieldErrors =
    details?.fieldErrors ?? (details?.field ? { [details.field]: error.code } : undefined);
  return {
    ok: false as const,
    errorCode: error.code,
    errorMessage: error.message,
    ...(details?.reason ? { errorReason: details.reason } : {}),
    ...(fieldErrors ? { fieldErrors } : {}),
  };
}

function revalidateTasksPaths(): void {
  revalidatePath("/[locale]/w/[warehouseId]/tasks", "page");
  revalidatePath("/[locale]/w/[warehouseId]/tasks/[taskId]", "page");
}

const taskUuidPairSchema = z.object({
  warehouseId: z.string().uuid(),
  taskId: z.string().uuid(),
});

const overridePutawayTargetSchema = z.object({
  warehouseId: z.string().uuid(),
  taskId: z.string().uuid(),
  targetBinId: z.string().uuid(),
  reasonCode: z.string().min(1),
  reasonExplanation: z.string().nullable().optional(),
});

const reclaimPutawayTaskSchema = z.object({
  warehouseId: z.string().uuid(),
  taskId: z.string().uuid(),
  reasonCode: z.string().min(1),
  reasonExplanation: z.string().nullable().optional(),
});

export async function claimPutawayTaskAction(warehouseId: string, taskId: string) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const parsed = taskUuidPairSchema.safeParse({ warehouseId, taskId });
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid task identifier.",
    };
  }
  const result = await claimPutawayTask({
    warehouseId: parsed.data.warehouseId,
    actorUserId: auth.value.user.id,
    taskId: parsed.data.taskId,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidateTasksPaths();
  return { ok: true as const, data: result.value };
}

export async function pickupPutawayTaskAction(
  warehouseId: string,
  taskId: string,
  scannedSourceBinId?: string | null,
) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const parsed = taskUuidPairSchema
    .extend({ scannedSourceBinId: z.string().uuid().nullable().optional() })
    .safeParse({ warehouseId, taskId, scannedSourceBinId });
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid pickup input.",
    };
  }
  const result = await pickupPutawayTask({
    warehouseId: parsed.data.warehouseId,
    actorUserId: auth.value.user.id,
    taskId: parsed.data.taskId,
    ...(parsed.data.scannedSourceBinId !== undefined
      ? { scannedSourceBinId: parsed.data.scannedSourceBinId }
      : {}),
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidateTasksPaths();
  return { ok: true as const, data: result.value };
}

export async function overridePutawayTargetAction(input: {
  readonly warehouseId: string;
  readonly taskId: string;
  readonly targetBinId: string;
  readonly reasonCode: string;
  readonly reasonExplanation?: string | null;
}) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const parsed = overridePutawayTargetSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid override input.",
    };
  }
  const result = await overridePutawayTarget({
    ...parsed.data,
    actorUserId: auth.value.user.id,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidateTasksPaths();
  return { ok: true as const, data: result.value };
}

export async function completePutawayTaskAction(
  warehouseId: string,
  taskId: string,
  scannedTargetBinId?: string | null,
) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const parsed = taskUuidPairSchema
    .extend({ scannedTargetBinId: z.string().uuid().nullable().optional() })
    .safeParse({ warehouseId, taskId, scannedTargetBinId });
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid completion input.",
    };
  }
  const result = await completePutawayTask({
    warehouseId: parsed.data.warehouseId,
    actorUserId: auth.value.user.id,
    taskId: parsed.data.taskId,
    ...(parsed.data.scannedTargetBinId !== undefined
      ? { scannedTargetBinId: parsed.data.scannedTargetBinId }
      : {}),
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidateTasksPaths();
  return { ok: true as const, data: result.value };
}

export async function abortPutawayTaskAction(warehouseId: string, taskId: string) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const parsed = taskUuidPairSchema.safeParse({ warehouseId, taskId });
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid task identifier.",
    };
  }
  const result = await abortPutawayTask({
    warehouseId: parsed.data.warehouseId,
    actorUserId: auth.value.user.id,
    taskId: parsed.data.taskId,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidateTasksPaths();
  return { ok: true as const, data: result.value };
}

export async function reclaimPutawayTaskAction(input: {
  readonly warehouseId: string;
  readonly taskId: string;
  readonly reasonCode: string;
  readonly reasonExplanation?: string | null;
}) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const parsed = reclaimPutawayTaskSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid reclaim input.",
    };
  }
  const result = await reclaimPutawayTask({
    ...parsed.data,
    actorUserId: auth.value.user.id,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidateTasksPaths();
  return { ok: true as const, data: result.value };
}

export async function claimOutboundTaskAction(warehouseId: string, taskId: string) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const result = await claimOutboundTask(auth.value.user.id, warehouseId, taskId);
  if (!result.ok) return toFailure(result.error);
  revalidateTasksPaths();
  return { ok: true as const, data: result.value };
}

export async function reclaimOutboundTaskAction(
  warehouseId: string,
  taskId: string,
  input: {
    readonly mode: "release_open" | "cart_recovery" | "post_pick_cancel";
    readonly reasonCode: string;
    readonly reasonExplanation?: string | null;
  },
) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const result = await reclaimOutboundTask(auth.value.user.id, warehouseId, taskId, input);
  if (!result.ok) return toFailure(result.error);
  revalidateTasksPaths();
  return { ok: true as const, data: result.value };
}

export async function pickupPutbackTaskAction(warehouseId: string, taskId: string) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const result = await pickupPutbackTask(auth.value.user.id, warehouseId, taskId);
  if (!result.ok) return toFailure(result.error);
  revalidateTasksPaths();
  return { ok: true as const, data: result.value };
}

export async function completePutbackTaskAction(warehouseId: string, taskId: string) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const result = await completePutbackTask(auth.value.user.id, warehouseId, taskId);
  if (!result.ok) return toFailure(result.error);
  revalidateTasksPaths();
  return { ok: true as const, data: result.value };
}

export async function abortPutbackTaskAction(warehouseId: string, taskId: string) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const result = await abortPutbackTask(auth.value.user.id, warehouseId, taskId);
  if (!result.ok) return toFailure(result.error);
  revalidateTasksPaths();
  return { ok: true as const, data: result.value };
}

export async function reassignCartPutbackTaskAction(
  warehouseId: string,
  taskId: string,
  targetWorkerUserId: string,
) {
  const auth = await requireAuth();
  if (!auth.ok) return toFailure(auth.error);
  const result = await reassignCartPutbackTask(auth.value.user.id, warehouseId, taskId, {
    targetWorkerUserId,
  });
  if (!result.ok) return toFailure(result.error);
  revalidateTasksPaths();
  return { ok: true as const, data: result.value };
}
