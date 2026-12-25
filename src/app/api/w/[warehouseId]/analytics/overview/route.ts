import type { NextRequest } from "next/server";
import { errorNoStore, jsonNoStore, unauthorizedNoStore } from "@/app/api/sandbox/_http";
import { getOperationalOverview } from "@/modules/analytics";
import { getSession } from "@/modules/auth";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ warehouseId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return unauthorizedNoStore();
  }

  const { warehouseId } = await context.params;
  const result = await getOperationalOverview(warehouseId, session.user.id);
  if (!result.ok) {
    return errorNoStore(result.error);
  }
  return jsonNoStore(result.value, 200);
}
