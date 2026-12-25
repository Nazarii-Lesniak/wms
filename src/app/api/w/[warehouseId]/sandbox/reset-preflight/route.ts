import type { NextRequest } from "next/server";
import { errorNoStore, jsonNoStore, unauthorizedNoStore } from "@/app/api/sandbox/_http";
import { getSession } from "@/modules/auth";
import { getSandboxResetPreflight } from "@/modules/sandbox";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ warehouseId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return unauthorizedNoStore();
  }

  const { warehouseId } = await context.params;
  const result = await getSandboxResetPreflight(session.user.id, warehouseId);
  if (!result.ok) {
    return errorNoStore(result.error);
  }
  return jsonNoStore(result.value, 200);
}
