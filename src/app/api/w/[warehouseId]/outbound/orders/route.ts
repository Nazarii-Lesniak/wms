import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/modules/auth";
import {
  createOutboundOrder,
  createOutboundOrderSchema,
  getOutboundOrderDetail,
  listOutboundOrders,
  mapOutboundErrorToHttpStatus,
  type OutboundHoldKind,
  type OutboundOrderStatus,
  toOutboundErrorEnvelope,
} from "@/modules/outbound";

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
  const status = (searchParams.get("status") ?? undefined) as OutboundOrderStatus | undefined;
  const partnerId = searchParams.get("partnerId") ?? undefined;
  const skuId = searchParams.get("skuId") ?? undefined;
  const isVipParam = searchParams.get("isVip");
  const isVip = isVipParam === "true" ? true : isVipParam === "false" ? false : undefined;
  const isShortParam = searchParams.get("isShortShipped");
  const isShortShipped =
    isShortParam === "true" ? true : isShortParam === "false" ? false : undefined;
  const hasHoldParam = searchParams.get("hasHold");
  const hasHold = hasHoldParam === "true" ? true : undefined;
  const holdKind = (searchParams.get("holdKind") ?? undefined) as OutboundHoldKind | undefined;
  const assigneeUserId = searchParams.get("assigneeUserId") ?? undefined;
  const search = searchParams.get("search") ?? undefined;
  const cursor = searchParams.get("after") ?? searchParams.get("cursor") ?? undefined;
  const before = searchParams.get("before") ?? undefined;
  const limitParam = searchParams.get("limit");
  const limit = limitParam ? Number(limitParam) : undefined;

  const result = await listOutboundOrders(session.user.id, warehouseId, {
    status,
    partnerId,
    skuId,
    isVip,
    isShortShipped,
    hasHold,
    holdKind,
    assigneeUserId,
    search,
    cursor,
    before,
    limit,
  });

  if (!result.ok) {
    return NextResponse.json(toOutboundErrorEnvelope(result.error), {
      status: mapOutboundErrorToHttpStatus(result.error.code),
    });
  }

  return NextResponse.json(
    {
      items: result.value.items,
      has_next: result.value.hasNext,
      has_prev: result.value.hasPrev ?? Boolean(cursor),
      next_cursor: result.value.nextCursor,
    },
    { status: 200 },
  );
}

export async function POST(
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { code: "VALIDATION_ERROR", message: "Malformed JSON request body." },
      { status: 400 },
    );
  }

  const parsed = createOutboundOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid outbound order payload.",
      },
      { status: 400 },
    );
  }

  const { warehouseId } = await context.params;
  const result = await createOutboundOrder(session.user.id, warehouseId, parsed.data);
  if (!result.ok) {
    return NextResponse.json(toOutboundErrorEnvelope(result.error), {
      status: mapOutboundErrorToHttpStatus(result.error.code),
    });
  }

  const detail = await getOutboundOrderDetail(session.user.id, warehouseId, result.value.order.id);
  return NextResponse.json(detail.ok ? detail.value : result.value, { status: 201 });
}
