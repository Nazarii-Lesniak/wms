import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/modules/auth";
import {
  createOutboundOrder,
  createOutboundOrderSchema,
  listOutboundOrders,
  mapOutboundErrorToHttpStatus,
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
  const sp = request.nextUrl.searchParams;
  const status = (sp.get("status") ?? undefined) as OutboundOrderStatus | undefined;
  const partnerId = sp.get("partnerId") ?? undefined;
  const skuId = sp.get("skuId") ?? undefined;
  const isVipParam = sp.get("isVip");
  const isVip = isVipParam === "true" ? true : isVipParam === "false" ? false : undefined;
  const isShortParam = sp.get("isShortShipped");
  const isShortShipped =
    isShortParam === "true" ? true : isShortParam === "false" ? false : undefined;
  const hasHoldParam = sp.get("hasHold");
  const hasHold = hasHoldParam === "true" ? true : undefined;
  const search = sp.get("search") ?? undefined;
  const cursor = sp.get("after") ?? sp.get("cursor") ?? undefined;
  const limitParam = sp.get("limit");
  const limit = limitParam ? Number(limitParam) : undefined;

  const result = await listOutboundOrders(session.user.id, warehouseId, {
    status,
    partnerId,
    skuId,
    isVip,
    isShortShipped,
    hasHold,
    search,
    cursor,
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
      pageInfo: {
        hasNext: result.value.hasNext,
        nextCursor: result.value.nextCursor,
      },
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

  return NextResponse.json(result.value, { status: 201 });
}
