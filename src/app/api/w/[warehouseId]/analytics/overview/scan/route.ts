import type { NextRequest } from "next/server";
import { errorNoStore, jsonNoStore, unauthorizedNoStore } from "@/app/api/sandbox/_http";
import { resolveOverviewScanTarget } from "@/modules/analytics";
import { getSession } from "@/modules/auth";
import { createAppError } from "@/shared/errors";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ warehouseId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return unauthorizedNoStore();
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorNoStore(createAppError("VALIDATION_ERROR", "Invalid JSON payload."));
  }

  const code =
    typeof body === "object" && body !== null ? (body as { code?: unknown }).code : undefined;

  const { warehouseId } = await context.params;
  const result = await resolveOverviewScanTarget(warehouseId, session.user.id, code);
  if (!result.ok) {
    return errorNoStore(result.error);
  }
  return jsonNoStore(result.value, 200);
}
