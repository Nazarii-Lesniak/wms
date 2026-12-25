import { type NextRequest, NextResponse } from "next/server";
import {
  type AuditTaskReclaimReasonCode,
  parseAuditJsonBody,
  reclaimBlindRecountTask,
  toAuditErrorResponse,
  unauthorizedAuditResponse,
} from "@/modules/audit";
import { getSession } from "@/modules/auth";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ warehouseId: string; taskId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return unauthorizedAuditResponse();
  }

  const parsed = await parseAuditJsonBody(request);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { warehouseId, taskId } = await context.params;
  const body = parsed.data as {
    readonly reasonCode: AuditTaskReclaimReasonCode;
    readonly reasonExplanation?: string | null;
  };
  const result = await reclaimBlindRecountTask({
    warehouseId,
    callerUserId: session.user.id,
    taskId,
    input: body,
  });

  if (!result.ok) {
    return toAuditErrorResponse(result.error);
  }
  return NextResponse.json(result.value, { status: 200 });
}
