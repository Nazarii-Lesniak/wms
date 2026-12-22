import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/modules/auth";
import {
  deleteNewOutboundOrder,
  getOutboundOrderDetail,
  mapOutboundErrorToHttpStatus,
  toOutboundErrorEnvelope,
  updateNewOutboundOrder,
  updateNewOutboundOrderSchema,
} from "@/modules/outbound";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ warehouseId: string; orderId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { code: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 },
    );
  }

  const { warehouseId, orderId } = await context.params;
  const result = await getOutboundOrderDetail(session.user.id, warehouseId, orderId);
  if (!result.ok) {
    return NextResponse.json(toOutboundErrorEnvelope(result.error), {
      status: mapOutboundErrorToHttpStatus(result.error.code),
    });
  }
  return NextResponse.json(result.value, { status: 200 });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ warehouseId: string; orderId: string }> },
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

  const parsed = updateNewOutboundOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid outbound order payload.",
      },
      { status: 400 },
    );
  }

  const { warehouseId, orderId } = await context.params;
  const result = await updateNewOutboundOrder(session.user.id, warehouseId, orderId, parsed.data);
  if (!result.ok) {
    return NextResponse.json(toOutboundErrorEnvelope(result.error), {
      status: mapOutboundErrorToHttpStatus(result.error.code),
    });
  }
  const detail = await getOutboundOrderDetail(session.user.id, warehouseId, orderId);
  return NextResponse.json(detail.ok ? detail.value : result.value, { status: 200 });
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ warehouseId: string; orderId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { code: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 },
    );
  }

  const { warehouseId, orderId } = await context.params;
  const result = await deleteNewOutboundOrder(session.user.id, warehouseId, orderId);
  if (!result.ok) {
    return NextResponse.json(toOutboundErrorEnvelope(result.error), {
      status: mapOutboundErrorToHttpStatus(result.error.code),
    });
  }
  return new NextResponse(null, { status: 204 });
}
