import { type NextRequest, NextResponse } from "next/server";
import {
  layerManualFreezeHoldService,
  listBinFreezeHolds,
  parseAuditJsonBody,
  toAuditErrorResponse,
  unauthorizedAuditResponse,
} from "@/modules/audit";
import { getSession } from "@/modules/auth";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ warehouseId: string; binId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return unauthorizedAuditResponse();
  }

  const { warehouseId, binId } = await context.params;
  const result = await listBinFreezeHolds({
    warehouseId,
    callerUserId: session.user.id,
    binId,
  });

  if (!result.ok) {
    return toAuditErrorResponse(result.error);
  }
  return NextResponse.json({ items: result.value }, { status: 200 });
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ warehouseId: string; binId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return unauthorizedAuditResponse();
  }

  const parsed = await parseAuditJsonBody(request);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { warehouseId, binId } = await context.params;
  const result = await layerManualFreezeHoldService({
    warehouseId,
    callerUserId: session.user.id,
    binId,
    input: parsed.data,
  });

  if (!result.ok) {
    return toAuditErrorResponse(result.error);
  }
  return NextResponse.json(result.value, { status: 201 });
}
