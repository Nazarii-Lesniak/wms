import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/modules/auth";
import {
  getOrderParcelLabelMetadata,
  mapOutboundErrorToHttpStatus,
  toOutboundErrorEnvelope,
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
  const result = await getOrderParcelLabelMetadata(session.user.id, warehouseId, orderId);
  if (!result.ok) {
    return NextResponse.json(toOutboundErrorEnvelope(result.error), {
      status: mapOutboundErrorToHttpStatus(result.error.code),
    });
  }
  return NextResponse.json(result.value, { status: 200 });
}
