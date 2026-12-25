import { type NextRequest, NextResponse } from "next/server";
import {
  listBlindRecountTasks,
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

  const result = await listBlindRecountTasks({
    warehouseId,
    callerUserId: session.user.id,
    status: searchParams.get("status"),
    after: searchParams.get("after"),
    limit: parsedLimit && Number.isFinite(parsedLimit) ? parsedLimit : undefined,
  });

  if (!result.ok) {
    return toAuditErrorResponse(result.error);
  }
  return NextResponse.json(toOpenApiAuditCursorPage(result.value), { status: 200 });
}
