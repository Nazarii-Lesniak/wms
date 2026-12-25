import { type NextRequest, NextResponse } from "next/server";
import {
  parseAuditJsonBody,
  releaseManualFreezeHoldService,
  toAuditErrorResponse,
  unauthorizedAuditResponse,
} from "@/modules/audit";
import { getSession } from "@/modules/auth";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ warehouseId: string; binId: string; holdId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return unauthorizedAuditResponse();
  }

  const parsed = await parseAuditJsonBody(request);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { warehouseId, binId, holdId } = await context.params;
  const result = await releaseManualFreezeHoldService({
    warehouseId,
    callerUserId: session.user.id,
    binId,
    holdId,
    input: parsed.data,
  });

  if (!result.ok) {
    return toAuditErrorResponse(result.error);
  }
  return NextResponse.json(result.value, { status: 200 });
}
