import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/modules/auth";
import { mapAppErrorToHttpStatus, toErrorEnvelope } from "@/modules/inbound";
import { listWarehouseTasks, type WarehouseTaskStatus } from "@/modules/tasks";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ warehouseId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { code: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 },
    );
  }

  const { warehouseId } = await context.params;
  const searchParams = request.nextUrl.searchParams;
  const status = (searchParams.get("status") ?? undefined) as WarehouseTaskStatus | undefined;
  const cursor = searchParams.get("cursor") ?? undefined;
  const limitParam = searchParams.get("limit");
  const limit = limitParam ? Number(limitParam) : undefined;

  const result = await listWarehouseTasks(session.user.id, warehouseId, {
    status,
    cursor,
    limit,
  });
  if (!result.ok) {
    return NextResponse.json(toErrorEnvelope(result.error), {
      status: mapAppErrorToHttpStatus(result.error.code),
    });
  }
  return NextResponse.json(result.value, { status: 200 });
}
