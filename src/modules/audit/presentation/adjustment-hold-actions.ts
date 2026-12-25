"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/modules/auth";
import { createAppError, err } from "@/shared/errors";
import {
  approveDiscrepancyAdjustment,
  layerManualFreezeHoldService,
  rejectDiscrepancyAdjustment,
  releaseManualFreezeHoldService,
  relinkUnmatchedFinding,
} from "../service";

export async function relinkUnmatchedFindingAction(
  warehouseId: string,
  adjustmentId: string,
  findingId: string,
  input: unknown,
) {
  const session = await getSession();
  if (!session) {
    return err(createAppError("UNAUTHORIZED", "Authentication required."));
  }
  const result = await relinkUnmatchedFinding({
    warehouseId,
    callerUserId: session.user.id,
    adjustmentId,
    findingId,
    input,
  });
  if (result.ok) {
    revalidatePath(`/w/${warehouseId}/audit`);
  }
  return result;
}

export async function approveDiscrepancyAdjustmentAction(
  warehouseId: string,
  adjustmentId: string,
  input: unknown,
) {
  const session = await getSession();
  if (!session) {
    return err(createAppError("UNAUTHORIZED", "Authentication required."));
  }
  const result = await approveDiscrepancyAdjustment({
    warehouseId,
    callerUserId: session.user.id,
    adjustmentId,
    input,
  });
  if (result.ok) {
    revalidatePath(`/w/${warehouseId}/audit`);
  }
  return result;
}

export async function rejectDiscrepancyAdjustmentAction(
  warehouseId: string,
  adjustmentId: string,
  input: unknown,
) {
  const session = await getSession();
  if (!session) {
    return err(createAppError("UNAUTHORIZED", "Authentication required."));
  }
  const result = await rejectDiscrepancyAdjustment({
    warehouseId,
    callerUserId: session.user.id,
    adjustmentId,
    input,
  });
  if (result.ok) {
    revalidatePath(`/w/${warehouseId}/audit`);
  }
  return result;
}

export async function layerManualFreezeHoldAction(
  warehouseId: string,
  binId: string,
  input: unknown,
) {
  const session = await getSession();
  if (!session) {
    return err(createAppError("UNAUTHORIZED", "Authentication required."));
  }
  const result = await layerManualFreezeHoldService({
    warehouseId,
    callerUserId: session.user.id,
    binId,
    input,
  });
  if (result.ok) {
    revalidatePath(`/w/${warehouseId}/audit`);
    revalidatePath(`/w/${warehouseId}/topology`);
  }
  return result;
}

export async function releaseManualFreezeHoldAction(
  warehouseId: string,
  binId: string,
  holdId: string,
  input: unknown,
) {
  const session = await getSession();
  if (!session) {
    return err(createAppError("UNAUTHORIZED", "Authentication required."));
  }
  const result = await releaseManualFreezeHoldService({
    warehouseId,
    callerUserId: session.user.id,
    binId,
    holdId,
    input,
  });
  if (result.ok) {
    revalidatePath(`/w/${warehouseId}/audit`);
    revalidatePath(`/w/${warehouseId}/topology`);
  }
  return result;
}
