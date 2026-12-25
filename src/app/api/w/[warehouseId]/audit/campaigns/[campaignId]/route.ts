import { type NextRequest, NextResponse } from "next/server";
import {
  getCycleCountCampaign,
  toAuditErrorResponse,
  unauthorizedAuditResponse,
} from "@/modules/audit";
import { getSession } from "@/modules/auth";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ warehouseId: string; campaignId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return unauthorizedAuditResponse();
  }

  const { warehouseId, campaignId } = await context.params;
  const result = await getCycleCountCampaign({
    warehouseId,
    callerUserId: session.user.id,
    campaignId,
  });

  if (!result.ok) {
    return toAuditErrorResponse(result.error);
  }
  return NextResponse.json(result.value, { status: 200 });
}
