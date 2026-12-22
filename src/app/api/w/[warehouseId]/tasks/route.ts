import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/modules/auth";
import { mapAppErrorToHttpStatus, toErrorEnvelope, toOpenApiCursorPage } from "@/modules/inbound";
import {
  listWarehouseTasks,
  type WarehouseTaskStatus,
  type WarehouseTaskType,
} from "@/modules/tasks";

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
  const taskType = (searchParams.get("taskType") ?? undefined) as WarehouseTaskType | undefined;
  const skuId = searchParams.get("skuId") ?? undefined;
  const assignedToUserId = searchParams.get("assignedToUserId") ?? undefined;
  const needsTargetBinParam = searchParams.get("needsTargetBin");
  const needsTargetBin =
    needsTargetBinParam === "true" ? true : needsTargetBinParam === "false" ? false : undefined;
  const isVipParam = searchParams.get("isVip");
  const isVip = isVipParam === "true" ? true : isVipParam === "false" ? false : undefined;
  const outboundOrderId = searchParams.get("outboundOrderId") ?? undefined;
  const search = searchParams.get("search") ?? undefined;
  const cursor = searchParams.get("after") ?? searchParams.get("cursor") ?? undefined;
  const before = searchParams.get("before") ?? undefined;
  const limitParam = searchParams.get("limit");
  const limit = limitParam ? Number(limitParam) : undefined;

  const result = await listWarehouseTasks(session.user.id, warehouseId, {
    status,
    taskType,
    skuId,
    assignedToUserId,
    needsTargetBin,
    isVip,
    outboundOrderId,
    search,
    cursor,
    before,
    limit,
  });
  if (!result.ok) {
    return NextResponse.json(toErrorEnvelope(result.error), {
      status: mapAppErrorToHttpStatus(result.error.code),
    });
  }
  const openApiPage = toOpenApiCursorPage({
    ...result.value,
    items: result.value.items.map((item) => ({
      ...item,
      sourceBinId: item.sourceBinId || null,
      skuId: item.skuId || null,
      quantity: item.quantity > 0 ? item.quantity : null,
    })),
  });
  return NextResponse.json(openApiPage, { status: 200 });
}
