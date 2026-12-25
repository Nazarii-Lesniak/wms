import { type NextRequest, NextResponse } from "next/server";
import {
  parseAuditJsonBody,
  submitBlindCount,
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
  const result = await submitBlindCount({
    warehouseId,
    callerUserId: session.user.id,
    taskId,
    input: parsed.data,
  });

  if (!result.ok) {
    return toAuditErrorResponse(result.error);
  }
  return NextResponse.json(result.value, { status: 200 });
}
