import type { NextRequest } from "next/server";
import { errorNoStore, jsonNoStore, unauthorizedNoStore } from "@/app/api/sandbox/_http";
import { getAnalyticalDashboard } from "@/modules/analytics";
import { getSession } from "@/modules/auth";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ warehouseId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return unauthorizedNoStore();
  }

  const { warehouseId } = await context.params;
  const searchParams = request.nextUrl.searchParams;
  const result = await getAnalyticalDashboard(warehouseId, session.user.id, {
    periodDays: searchParams.get("periodDays") ?? undefined,
    deadStockDays: searchParams.get("deadStockDays") ?? undefined,
    baseUom: searchParams.get("baseUom") ?? undefined,
    refresh: searchParams.get("refresh") === "true",
  });
  if (!result.ok) {
    return errorNoStore(result.error);
  }
  return jsonNoStore(result.value, 200);
}
