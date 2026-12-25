import { type NextRequest, NextResponse } from "next/server";
import {
  getDiscrepancyAdjustment,
  toAuditErrorResponse,
  unauthorizedAuditResponse,
} from "@/modules/audit";
import { getSession } from "@/modules/auth";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ warehouseId: string; adjustmentId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return unauthorizedAuditResponse();
  }

  const { warehouseId, adjustmentId } = await context.params;
  const result = await getDiscrepancyAdjustment({
    warehouseId,
    callerUserId: session.user.id,
    adjustmentId,
  });

  if (!result.ok) {
    return toAuditErrorResponse(result.error);
  }
  return NextResponse.json(result.value, { status: 200 });
}
