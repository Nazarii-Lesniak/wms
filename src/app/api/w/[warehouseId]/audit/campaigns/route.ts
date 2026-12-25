import { type NextRequest, NextResponse } from "next/server";
import {
  launchCycleCountCampaign,
  listCycleCountCampaigns,
  parseAuditJsonBody,
  toAuditErrorResponse,
  toOpenApiAuditCursorPage,
  unauthorizedAuditResponse,
} from "@/modules/audit";
import { getSession } from "@/modules/auth";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ warehouseId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return unauthorizedAuditResponse();
  }

  const { warehouseId } = await context.params;
  const searchParams = request.nextUrl.searchParams;
  const limitParam = searchParams.get("limit");
  const parsedLimit = limitParam ? Number(limitParam) : undefined;

  const result = await listCycleCountCampaigns({
    warehouseId,
    callerUserId: session.user.id,
    status: searchParams.get("status"),
    skuId: searchParams.get("skuId"),
    search: searchParams.get("search"),
    after: searchParams.get("after"),
    limit: parsedLimit && Number.isFinite(parsedLimit) ? parsedLimit : undefined,
  });

  if (!result.ok) {
    return toAuditErrorResponse(result.error);
  }
  return NextResponse.json(toOpenApiAuditCursorPage(result.value), { status: 200 });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ warehouseId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return unauthorizedAuditResponse();
  }

  const parsed = await parseAuditJsonBody(request);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { warehouseId } = await context.params;
  const result = await launchCycleCountCampaign({
    warehouseId,
    callerUserId: session.user.id,
    input: parsed.data,
  });

  if (!result.ok) {
    return toAuditErrorResponse(result.error);
  }
  return NextResponse.json(result.value, { status: 201 });
}
