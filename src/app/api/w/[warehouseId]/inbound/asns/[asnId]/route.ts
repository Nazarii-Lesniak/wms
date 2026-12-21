import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/modules/auth";
import {
  deleteDraftAsn,
  getAsnDetail,
  isValidIsoCalendarDate,
  MAX_POSTGRES_INT4,
  mapAppErrorToHttpStatus,
  toErrorEnvelope,
  updateDraftAsn,
} from "@/modules/inbound";

const updateAsnBodySchema = z.object({
  asnNumber: z.string().trim().min(1).max(40).optional(),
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
  _request: NextRequest,
  context: { params: Promise<{ warehouseId: string; asnId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { code: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 },
    );
  }

  const { warehouseId, asnId } = await context.params;
  const result = await getAsnDetail(session.user.id, warehouseId, asnId);
  if (!result.ok) {
    return NextResponse.json(toErrorEnvelope(result.error), {
      status: mapAppErrorToHttpStatus(result.error.code),
    });
  }
  const detail = result.value;
  if ("asn" in detail && detail.asn) {
    return NextResponse.json(detail, { status: 200 });
  }
  const { lines, receiptBatches, ...asnFields } = detail;
  return NextResponse.json(
    {
      asn: asnFields,
      lines,
      receiptBatches,
    },
    { status: 200 },
  );
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ warehouseId: string; asnId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { code: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 },
    );
  }

  const { warehouseId, asnId } = await context.params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { code: "VALIDATION_ERROR", message: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const parsed = updateAsnBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        code: "VALIDATION_ERROR",
        message: parsed.error.issues[0]?.message ?? "Invalid ASN update payload.",
      },
      { status: 400 },
    );
  }

  let resolvedAsnNumber = parsed.data.asnNumber;
  if (!resolvedAsnNumber) {
    const existing = await getAsnDetail(session.user.id, warehouseId, asnId);
    if (!existing.ok) {
      return NextResponse.json(toErrorEnvelope(existing.error), {
        status: mapAppErrorToHttpStatus(existing.error.code),
      });
    }
    resolvedAsnNumber = existing.value.asnNumber;
  }

  const result = await updateDraftAsn(asnId, {
    warehouseId,
    actorUserId: session.user.id,
    asnNumber: resolvedAsnNumber,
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
    { status: 200 },
  );
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ warehouseId: string; asnId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { code: "UNAUTHORIZED", message: "Authentication required." },
      { status: 401 },
    );
  }

  const { warehouseId, asnId } = await context.params;
  const result = await deleteDraftAsn({
    warehouseId,
    actorUserId: session.user.id,
    asnId,
  });
  if (!result.ok) {
    return NextResponse.json(toErrorEnvelope(result.error), {
      status: mapAppErrorToHttpStatus(result.error.code),
    });
  }
  return new NextResponse(null, { status: 204 });
}
