"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/modules/auth";
import { createAppError, err } from "@/shared/errors";
import type { AuditTaskReclaimReasonCode } from "../domain";
import {
  cancelCampaignBinCount,
  claimBlindRecountTask,
  launchCycleCountCampaign,
  reclaimBlindRecountTask,
  submitBlindCount,
} from "../service";

export async function launchCycleCountCampaignAction(warehouseId: string, input: unknown) {
  const session = await getSession();
  if (!session) {
    return err(createAppError("UNAUTHORIZED", "Authentication required."));
  }
  const result = await launchCycleCountCampaign({
    warehouseId,
    callerUserId: session.user.id,
    input,
  });
  if (result.ok) {
    revalidatePath(`/w/${warehouseId}/audit`);
  }
  return result;
}

export async function cancelCampaignBinCountAction(
  warehouseId: string,
  campaignId: string,
  campaignBinId: string,
) {
  const session = await getSession();
  if (!session) {
    return err(createAppError("UNAUTHORIZED", "Authentication required."));
  }
  const result = await cancelCampaignBinCount({
    warehouseId,
    callerUserId: session.user.id,
    campaignId,
    campaignBinId,
  });
  if (result.ok) {
    revalidatePath(`/w/${warehouseId}/audit`);
  }
  return result;
}

export async function claimBlindRecountTaskAction(warehouseId: string, taskId: string) {
  const session = await getSession();
  if (!session) {
    return err(createAppError("UNAUTHORIZED", "Authentication required."));
  }
  const result = await claimBlindRecountTask({
    warehouseId,
    callerUserId: session.user.id,
    taskId,
  });
  if (result.ok) {
    revalidatePath(`/w/${warehouseId}/audit`);
  }
  return result;
}

export async function submitBlindCountAction(warehouseId: string, taskId: string, input: unknown) {
  const session = await getSession();
  if (!session) {
    return err(createAppError("UNAUTHORIZED", "Authentication required."));
  }
  const result = await submitBlindCount({
    warehouseId,
    callerUserId: session.user.id,
    taskId,
    input,
  });
  if (result.ok) {
    revalidatePath(`/w/${warehouseId}/audit`);
  }
  return result;
}

export async function reclaimBlindRecountTaskAction(
  warehouseId: string,
  taskId: string,
  input: {
    readonly reasonCode: AuditTaskReclaimReasonCode;
    readonly reasonExplanation?: string | null;
  },
) {
  const session = await getSession();
  if (!session) {
    return err(createAppError("UNAUTHORIZED", "Authentication required."));
  }
  const result = await reclaimBlindRecountTask({
    warehouseId,
    callerUserId: session.user.id,
    taskId,
    input,
  });
  if (result.ok) {
    revalidatePath(`/w/${warehouseId}/audit`);
  }
  return result;
}
