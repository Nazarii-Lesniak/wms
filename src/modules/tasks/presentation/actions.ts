"use server";

import { revalidatePath } from "next/cache";
import { requireAuth } from "@/modules/auth";
import type { AppError } from "@/shared/errors";
import {
  abortPutawayTask,
  claimPutawayTask,
  completePutawayTask,
  overridePutawayTarget,
  pickupPutawayTask,
  reclaimPutawayTask,
} from "../service";

function toFailure(error: AppError) {
  return {
    ok: false as const,
    errorCode: error.code,
    errorMessage: error.message,
  };
}

export async function claimPutawayTaskAction(warehouseId: string, taskId: string) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const result = await claimPutawayTask({
    warehouseId,
    actorUserId: auth.value.user.id,
    taskId,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${warehouseId}/tasks`);
  return { ok: true as const, data: result.value };
}

export async function pickupPutawayTaskAction(warehouseId: string, taskId: string) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const result = await pickupPutawayTask({
    warehouseId,
    actorUserId: auth.value.user.id,
    taskId,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${warehouseId}/tasks`);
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
  const result = await overridePutawayTarget({
    ...input,
    actorUserId: auth.value.user.id,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${input.warehouseId}/tasks`);
  return { ok: true as const, data: result.value };
}

export async function completePutawayTaskAction(warehouseId: string, taskId: string) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const result = await completePutawayTask({
    warehouseId,
    actorUserId: auth.value.user.id,
    taskId,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${warehouseId}/tasks`);
  return { ok: true as const, data: result.value };
}

export async function abortPutawayTaskAction(warehouseId: string, taskId: string) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const result = await abortPutawayTask({
    warehouseId,
    actorUserId: auth.value.user.id,
    taskId,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${warehouseId}/tasks`);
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
  const result = await reclaimPutawayTask({
    ...input,
    actorUserId: auth.value.user.id,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${input.warehouseId}/tasks`);
  return { ok: true as const, data: result.value };
}
