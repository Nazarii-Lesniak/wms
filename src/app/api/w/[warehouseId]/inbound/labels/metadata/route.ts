import { type NextRequest, NextResponse } from "next/server";
import { getSession } from "@/modules/auth";
import { listLabelMetadata, mapAppErrorToHttpStatus, toErrorEnvelope } from "@/modules/inbound";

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
  const kindParam = searchParams.get("kind");
  const kind = kindParam === "bin" || kindParam === "sku" ? kindParam : undefined;
  const entityTypeParam = searchParams.get("entityType");
  const entityType =
    entityTypeParam === "sku" || entityTypeParam === "bin" || entityTypeParam === "batch"
      ? entityTypeParam
      : undefined;
  const entityIdsParam = searchParams.get("entityIds");
  const entityIds = entityIdsParam
    ? entityIdsParam
        .split(",")
        .map((id) => id.trim())
        .filter(Boolean)
    : undefined;
  const batchId = searchParams.get("batchId") ?? undefined;
  const search = searchParams.get("search") ?? undefined;
  const limitParam = searchParams.get("limit");
  const limit = limitParam ? Number(limitParam) : undefined;

  const result = await listLabelMetadata(session.user.id, warehouseId, {
    kind,
    entityType,
    entityIds,
    batchId,
    search,
    limit,
  });
  if (!result.ok) {
    return NextResponse.json(toErrorEnvelope(result.error), {
      status: mapAppErrorToHttpStatus(result.error.code),
    });
  }
  const items = result.value.map((item) => ({
    entityType: item.kind,
    entityId: item.id,
    primaryCode: item.code,
    barcodeValue: item.barcode ?? item.code,
    barcodeKind: item.batchCode ? ("qr" as const) : ("code128" as const),
    displayName: item.title,
    batchCode: item.batchCode,
    expiryDate: item.expiryDate,
  }));
  return NextResponse.json({ items }, { status: 200 });
}
