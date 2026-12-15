"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAuth } from "@/modules/auth";
import type { AppError } from "@/shared/errors";
import type { ReceivingQualityStatus } from "../domain";
import {
  cancelAsn,
  closeDiscrepancyAsn,
  confirmReceiptBatch,
  createAsn,
  createQuarantineDisposition,
  deleteDraftAsn,
  finishReceivingAsn,
  releaseAsn,
  reopenDiscrepancyAsn,
  startReceivingAsn,
  updateDraftAsn,
} from "../service";

export interface InboundActionResult<TData = undefined> {
  readonly ok: boolean;
  readonly data?: TData;
  readonly errorCode?: string;
  readonly errorMessage?: string;
}

function toFailure<TData>(error: AppError): InboundActionResult<TData> {
  return {
    ok: false,
    errorCode: error.code,
    errorMessage: error.message,
  };
}

const asnMutationSchema = z.object({
  warehouseId: z.string().uuid(),
  asnNumber: z.string().trim().min(1).max(40),
  partnerId: z.string().uuid(),
  expectedArrivalDate: z.string().nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
  lines: z
    .array(
      z.object({
        skuId: z.string().uuid(),
        skuPackagingId: z.string().uuid().nullable().optional(),
        expectedQuantity: z.number().int().positive(),
      }),
    )
    .min(1),
});

export async function createAsnAction(input: z.infer<typeof asnMutationSchema>) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const parsed = asnMutationSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid ASN input.",
    };
  }
  const result = await createAsn({
    warehouseId: parsed.data.warehouseId,
    actorUserId: auth.value.user.id,
    asnNumber: parsed.data.asnNumber,
    partnerId: parsed.data.partnerId,
    expectedArrivalDate: parsed.data.expectedArrivalDate ?? null,
    notes: parsed.data.notes ?? null,
    lines: parsed.data.lines,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${parsed.data.warehouseId}/inbound`);
  return { ok: true as const, data: result.value };
}

export async function updateDraftAsnAction(
  asnId: string,
  input: z.infer<typeof asnMutationSchema>,
) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const parsed = asnMutationSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false as const,
      errorCode: "VALIDATION_ERROR",
      errorMessage: parsed.error.issues[0]?.message ?? "Invalid ASN input.",
    };
  }
  const result = await updateDraftAsn(asnId, {
    warehouseId: parsed.data.warehouseId,
    actorUserId: auth.value.user.id,
    asnNumber: parsed.data.asnNumber,
    partnerId: parsed.data.partnerId,
    expectedArrivalDate: parsed.data.expectedArrivalDate ?? null,
    notes: parsed.data.notes ?? null,
    lines: parsed.data.lines,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${parsed.data.warehouseId}/inbound`);
  return { ok: true as const, data: result.value };
}

export async function deleteDraftAsnAction(warehouseId: string, asnId: string) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const result = await deleteDraftAsn({
    warehouseId,
    actorUserId: auth.value.user.id,
    asnId,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${warehouseId}/inbound`);
  return { ok: true as const, data: result.value };
}

export async function releaseAsnAction(warehouseId: string, asnId: string) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const result = await releaseAsn({ warehouseId, actorUserId: auth.value.user.id, asnId });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${warehouseId}/inbound`);
  return { ok: true as const, data: result.value };
}

export async function cancelAsnAction(warehouseId: string, asnId: string) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const result = await cancelAsn({ warehouseId, actorUserId: auth.value.user.id, asnId });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${warehouseId}/inbound`);
  return { ok: true as const, data: result.value };
}

export async function startReceivingAsnAction(warehouseId: string, asnId: string) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const result = await startReceivingAsn({ warehouseId, actorUserId: auth.value.user.id, asnId });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${warehouseId}/inbound`);
  return { ok: true as const, data: result.value };
}

export async function confirmReceiptBatchAction(input: {
  readonly warehouseId: string;
  readonly asnId: string;
  readonly asnLineId: string;
  readonly idempotencyKey: string;
  readonly skuPackagingId?: string | null;
  readonly batchCode?: string | null;
  readonly expiryDate?: string | null;
  readonly qualityStatus: ReceivingQualityStatus;
  readonly targetBinId: string;
  readonly quantity: number;
  readonly reasonCode?: string | null;
  readonly reasonExplanation?: string | null;
}) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const result = await confirmReceiptBatch({
    ...input,
    actorUserId: auth.value.user.id,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${input.warehouseId}/inbound`);
  revalidatePath(`/w/${input.warehouseId}/tasks`);
  return { ok: true as const, data: result.value };
}

export async function finishReceivingAsnAction(input: {
  readonly warehouseId: string;
  readonly asnId: string;
  readonly discrepancyReasonCode?: string | null;
  readonly discrepancyReasonExplanation?: string | null;
}) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const result = await finishReceivingAsn({
    ...input,
    actorUserId: auth.value.user.id,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${input.warehouseId}/inbound`);
  return { ok: true as const, data: result.value };
}

export async function reopenDiscrepancyAsnAction(warehouseId: string, asnId: string) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const result = await reopenDiscrepancyAsn({
    warehouseId,
    actorUserId: auth.value.user.id,
    asnId,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${warehouseId}/inbound`);
  return { ok: true as const, data: result.value };
}

export async function closeDiscrepancyAsnAction(input: {
  readonly warehouseId: string;
  readonly asnId: string;
  readonly closureReasonCode: string;
  readonly closureReasonExplanation?: string | null;
}) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const result = await closeDiscrepancyAsn({
    ...input,
    actorUserId: auth.value.user.id,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${input.warehouseId}/inbound`);
  return { ok: true as const, data: result.value };
}

export async function createQuarantineDispositionAction(input: {
  readonly warehouseId: string;
  readonly quarantineBinId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly sourceQualityStatus: "defect" | "quarantine";
  readonly action: string;
  readonly quantity: number;
  readonly reasonCode: string;
  readonly reasonExplanation?: string | null;
}) {
  const auth = await requireAuth();
  if (!auth.ok) {
    return toFailure(auth.error);
  }
  const result = await createQuarantineDisposition({
    ...input,
    actorUserId: auth.value.user.id,
  });
  if (!result.ok) {
    return toFailure(result.error);
  }
  revalidatePath(`/w/${input.warehouseId}/inbound`);
  revalidatePath(`/w/${input.warehouseId}/tasks`);
  return { ok: true as const, data: result.value };
}
