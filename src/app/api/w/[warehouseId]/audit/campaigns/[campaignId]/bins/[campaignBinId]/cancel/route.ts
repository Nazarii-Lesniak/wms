import { type NextRequest, NextResponse } from "next/server";
import {
  cancelCampaignBinCount,
  toAuditErrorResponse,
  unauthorizedAuditResponse,
} from "@/modules/audit";
import { getSession } from "@/modules/auth";

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ warehouseId: string; campaignId: string; campaignBinId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return unauthorizedAuditResponse();
  }

  const { warehouseId, campaignId, campaignBinId } = await context.params;
  const result = await cancelCampaignBinCount({
    warehouseId,
    callerUserId: session.user.id,
    campaignId,
    binId: campaignBinId,
  });

  if (!result.ok) {
    return toAuditErrorResponse(result.error);
  }
  return NextResponse.json(result.value, { status: 200 });
}
