import { type NextRequest, NextResponse } from "next/server";
import {
  listBlindCountSimulateScanCatalog,
  toAuditErrorResponse,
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
  const result = await listBlindCountSimulateScanCatalog({
    warehouseId,
    callerUserId: session.user.id,
    search: request.nextUrl.searchParams.get("search"),
  });

  if (!result.ok) {
    return toAuditErrorResponse(result.error);
  }
  return NextResponse.json({ items: result.value }, { status: 200 });
}
