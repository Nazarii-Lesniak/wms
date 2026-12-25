import type { NextRequest } from "next/server";
import {
  errorNoStore,
  jsonNoStore,
  readOptionalLocaleBody,
  unauthorizedNoStore,
} from "@/app/api/sandbox/_http";
import { getSession } from "@/modules/auth";
import { resetSandboxWarehouse } from "@/modules/sandbox";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ warehouseId: string }> },
) {
  const session = await getSession();
  if (!session) {
    return unauthorizedNoStore();
  }

  const parsedBody = await readOptionalLocaleBody(request);
  if (!parsedBody.ok) {
    return jsonNoStore({ code: "VALIDATION_ERROR", message: "Invalid JSON body." }, 400);
  }

  const { warehouseId } = await context.params;
  const result = await resetSandboxWarehouse(session.user.id, warehouseId, parsedBody.locale);
  if (!result.ok) {
    return errorNoStore(result.error);
  }
  return jsonNoStore(result.value, 200);
}
