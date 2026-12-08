import { getAuthHttpHandler } from "@/modules/auth";

export async function GET(request: Request): Promise<Response> {
  return getAuthHttpHandler().GET(request);
}

export async function POST(request: Request): Promise<Response> {
  return getAuthHttpHandler().POST(request);
}
