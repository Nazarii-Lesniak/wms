import { type NextRequest, NextResponse } from "next/server";
import {
  claimBlindRecountTask,
  toAuditErrorResponse,
  unauthorizedAuditResponse,
} from "@/modules/audit";
import { getSession } from "@/modules/auth";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ warehouseId: string; taskId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return unauthorizedAuditResponse();
  }

  const { warehouseId, taskId } = await context.params;
  const result = await claimBlindRecountTask({
    warehouseId,
    callerUserId: session.user.id,
    taskId,
  });

  if (!result.ok) {
    return toAuditErrorResponse(result.error);
  }
  return NextResponse.json(result.value, { status: 200 });
}
