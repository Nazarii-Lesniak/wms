import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/modules/auth";
import {
  type AsnStatus,
  createAsn,
  isValidIsoCalendarDate,
  listAsns,
  MAX_POSTGRES_INT4,
  mapAppErrorToHttpStatus,
  toErrorEnvelope,
  toOpenApiCursorPage,
} from "@/modules/inbound";

const createAsnBodySchema = z.object({
  asnNumber: z.string().trim().min(1).max(40),
  partnerId: z.string().uuid(),
  expectedArrivalDate: z
    .string()
    .refine(isValidIsoCalendarDate, "expectedArrivalDate must be a valid YYYY-MM-DD calendar date.")
    .nullable()
    .optional(),
  notes: z.string().max(1000).nullable().optional(),
  lines: z
    .array(
      z.object({
        skuId: z.string().uuid(),
        skuPackagingId: z.string().uuid().nullable().optional(),
        expectedQuantity: z.number().int().positive().max(MAX_POSTGRES_INT4),
      }),
    )
    .min(1),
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
  const status = (searchParams.get("status") ?? undefined) as AsnStatus | undefined;
  const partnerId = searchParams.get("partnerId") ?? undefined;
  const skuId = searchParams.get("skuId") ?? undefined;
  const search = searchParams.get("search") ?? undefined;
  const cursor = searchParams.get("after") ?? searchParams.get("cursor") ?? undefined;
  const limitParam = searchParams.get("limit");
  const limit = limitParam ? Number(limitParam) : undefined;

  const result = await listAsns(session.user.id, warehouseId, {
    status,
    partnerId,
    skuId,
    search,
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

  const parsed = createAsnBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid ASN payload.",
      },
      { status: 400 },
    );
  }

  const result = await createAsn({
    warehouseId,
    actorUserId: session.user.id,
    asnNumber: parsed.data.asnNumber,
    partnerId: parsed.data.partnerId,
    expectedArrivalDate: parsed.data.expectedArrivalDate ?? null,
    notes: parsed.data.notes ?? null,
    lines: parsed.data.lines,
  });

  if (!result.ok) {
    return NextResponse.json(toErrorEnvelope(result.error), {
      status: mapAppErrorToHttpStatus(result.error.code),
    });
  }
  return NextResponse.json(
    {
      asn: result.value.asn,
      lines: result.value.lines,
      receiptBatches: [],
    },
    { status: 201 },
  );
}
