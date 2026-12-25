import type { NextRequest } from "next/server";
import { getSession } from "@/modules/auth";
import { getCurrentSandboxStatus, provisionSandboxWarehouse } from "@/modules/sandbox";
import { errorNoStore, jsonNoStore, readOptionalLocaleBody, unauthorizedNoStore } from "./_http";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return unauthorizedNoStore();
  }

  const result = await getCurrentSandboxStatus(session.user.id);
  if (!result.ok) {
    return errorNoStore(result.error);
  }
  return jsonNoStore(result.value, 200);
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return unauthorizedNoStore();
  }

  const parsedBody = await readOptionalLocaleBody(request);
  if (!parsedBody.ok) {
    return jsonNoStore({ code: "VALIDATION_ERROR", message: "Invalid JSON body." }, 400);
  }

  const result = await provisionSandboxWarehouse(session.user.id, parsedBody.locale);
  if (!result.ok) {
    return errorNoStore(result.error);
  }
  return jsonNoStore(result.value, result.value.created ? 201 : 200);
}
