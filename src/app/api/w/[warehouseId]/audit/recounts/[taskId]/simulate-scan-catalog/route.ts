import { type NextRequest, NextResponse } from "next/server";
import {
  listBlindCountSimulateScanCatalog,
  toAuditErrorResponse,
  unauthorizedAuditResponse,
} from "@/modules/audit";
import { getSession } from "@/modules/auth";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ warehouseId: string; taskId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return unauthorizedAuditResponse();
  }

  const { warehouseId, taskId } = await context.params;
  const limitParam = request.nextUrl.searchParams.get("limit");
  const parsedLimit = limitParam ? Number(limitParam) : undefined;
  const result = await listBlindCountSimulateScanCatalog({
    warehouseId,
    callerUserId: session.user.id,
    taskId,
    search: request.nextUrl.searchParams.get("search"),
    after: request.nextUrl.searchParams.get("after"),
    limit: parsedLimit && Number.isFinite(parsedLimit) ? parsedLimit : undefined,
  });

  if (!result.ok) {
    return toAuditErrorResponse(result.error);
  }
  return NextResponse.json(
    {
      assignedBinId: result.value.assignedBinId,
      assignedBinBarcode: result.value.assignedBinBarcode,
      items: result.value.items,
      has_next: result.value.hasNext,
      has_prev: result.value.hasPrev,
      next_cursor: result.value.nextCursor,
    },
    { status: 200 },
  );
}
