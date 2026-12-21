import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/modules/auth";
import {
  createQuarantineDisposition,
  listQuarantineDispositions,
  MAX_POSTGRES_INT4,
  mapAppErrorToHttpStatus,
  toErrorEnvelope,
  toOpenApiCursorPage,
} from "@/modules/inbound";

const createDispositionSchema = z.object({
  quarantineBinId: z.string().uuid(),
  skuId: z.string().uuid(),
  batchId: z.string().uuid().nullable().optional(),
  sourceQualityStatus: z.enum(["defect", "quarantine"]),
  action: z.enum(["release_to_good", "write_off_scrap", "return_to_supplier"]),
  quantity: z.number().int().positive().max(MAX_POSTGRES_INT4),
  reasonCode: z.string().min(1),
  reasonExplanation: z.string().nullable().optional(),
});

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
  const skuId = searchParams.get("skuId") ?? undefined;
  const quarantineBinId = searchParams.get("quarantineBinId") ?? undefined;
  const cursor = searchParams.get("after") ?? searchParams.get("cursor") ?? undefined;
  const limitParam = searchParams.get("limit");
  const limit = limitParam ? Number(limitParam) : undefined;

  const result = await listQuarantineDispositions(session.user.id, warehouseId, {
    skuId,
    quarantineBinId,
    cursor,
    limit,
  });
  if (!result.ok) {
    return NextResponse.json(toErrorEnvelope(result.error), {
      status: mapAppErrorToHttpStatus(result.error.code),
    });
  }
  return NextResponse.json(toOpenApiCursorPage(result.value), { status: 200 });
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

  const { warehouseId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { code: "VALIDATION_ERROR", message: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const parsed = createDispositionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid quarantine disposition payload.",
      },
      { status: 400 },
    );
  }

  const result = await createQuarantineDisposition({
    ...parsed.data,
    batchId: parsed.data.batchId ?? null,
    warehouseId,
    actorUserId: session.user.id,
  });
  if (!result.ok) {
    return NextResponse.json(toErrorEnvelope(result.error), {
      status: mapAppErrorToHttpStatus(result.error.code),
    });
  }
  return NextResponse.json(
    {
      disposition: result.value.disposition,
      spawnedTask: result.value.spawnedTaskId
        ? {
            id: result.value.spawnedTaskId,
            status: "open" as const,
            needsTargetBin: result.value.needsTargetBin,
            targetBinId: result.value.spawnedTargetBinId,
          }
        : null,
    },
    { status: 201 },
  );
}
