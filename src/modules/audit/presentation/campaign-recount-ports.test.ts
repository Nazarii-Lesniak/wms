import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { createAppError, err, ok } from "@/shared/errors";
import { resolveAuditError } from "./error-mapping";
import { mapAuditErrorToHttpStatus, toOpenApiAuditCursorPage } from "./http";

const mockGetSession = vi.fn();
const mockListCycleCountCampaigns = vi.fn();
const mockLaunchCycleCountCampaign = vi.fn();
const mockSubmitBlindCount = vi.fn();
const mockCancelCampaignBinCount = vi.fn();
const mockListBlindCountSimulateScanCatalog = vi.fn();

vi.mock("@/modules/auth", () => ({
  getSession: () => mockGetSession(),
}));

vi.mock("@/modules/audit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/audit")>();
  return {
    ...actual,
    listCycleCountCampaigns: (...args: unknown[]) => mockListCycleCountCampaigns(...args),
    launchCycleCountCampaign: (...args: unknown[]) => mockLaunchCycleCountCampaign(...args),
    submitBlindCount: (...args: unknown[]) => mockSubmitBlindCount(...args),
    cancelCampaignBinCount: (...args: unknown[]) => mockCancelCampaignBinCount(...args),
    listBlindCountSimulateScanCatalog: (...args: unknown[]) =>
      mockListBlindCountSimulateScanCatalog(...args),
  };
});

describe("campaign-recount-ports (T12)", () => {
  it("maps AppError codes to OpenAPI HTTP statuses and resolves audit error keys", () => {
    expect(mapAuditErrorToHttpStatus("VALIDATION_ERROR")).toBe(400);
    expect(mapAuditErrorToHttpStatus("UNAUTHORIZED")).toBe(401);
    expect(mapAuditErrorToHttpStatus("FORBIDDEN")).toBe(403);
    expect(mapAuditErrorToHttpStatus("NOT_FOUND")).toBe(404);
    expect(mapAuditErrorToHttpStatus("CONFLICT")).toBe(409);
    expect(mapAuditErrorToHttpStatus("TASK_ALREADY_CLAIMED")).toBe(409);
    expect(mapAuditErrorToHttpStatus("LOCATION_FROZEN")).toBe(409);
    expect(mapAuditErrorToHttpStatus("INSUFFICIENT_STOCK")).toBe(409);
    expect(mapAuditErrorToHttpStatus("RATE_LIMITED")).toBe(429);

    expect(
      resolveAuditError(createAppError("CONFLICT", "Stale token", { reason: "stale_claim_token" }))
        .errorKey,
    ).toBe("audit.errors.staleClaimToken");
    expect(
      resolveAuditError(
        createAppError("FORBIDDEN", "Excluded", { reason: "prior_auditor_excluded" }),
      ).errorKey,
    ).toBe("audit.errors.priorAuditorExcluded");
  });

  it("formats cursor pages in snake_case for OpenAPI contracts", () => {
    const page = toOpenApiAuditCursorPage({
      items: [{ id: "camp-1" }],
      hasNext: true,
      hasPrev: false,
      nextCursor: "cursor-2",
    });
    expect(page).toEqual({
      items: [{ id: "camp-1" }],
      has_next: true,
      has_prev: false,
      next_cursor: "cursor-2",
    });
  });

  it("GET /campaigns returns 401 when unauthenticated and 200 when authenticated", async () => {
    const { GET } = await import("@/app/api/w/[warehouseId]/audit/campaigns/route");
    mockGetSession.mockResolvedValueOnce(null);
    const unauthRes = await GET(new NextRequest("http://localhost/api/w/wh-1/audit/campaigns"), {
      params: Promise.resolve({ warehouseId: "wh-1" }),
    });
    expect(unauthRes.status).toBe(401);

    mockGetSession.mockResolvedValueOnce({ user: { id: "usr-1" } });
    mockListCycleCountCampaigns.mockResolvedValueOnce(
      ok({
        items: [{ id: "camp-1", displayLabel: null }],
        hasNext: false,
        hasPrev: false,
        nextCursor: null,
      }),
    );
    const okRes = await GET(new NextRequest("http://localhost/api/w/wh-1/audit/campaigns"), {
      params: Promise.resolve({ warehouseId: "wh-1" }),
    });
    expect(okRes.status).toBe(200);
    const body = await okRes.json();
    expect(body.has_next).toBe(false);
    expect(body.items).toHaveLength(1);
  }, 15_000);

  it("POST /campaigns returns 201 on valid launch and POST /recounts/[taskId]/submit maps stale_claim_token to 409", async () => {
    const { POST: launchPost } = await import("@/app/api/w/[warehouseId]/audit/campaigns/route");
    mockGetSession.mockResolvedValueOnce({ user: { id: "usr-1" } });
    mockLaunchCycleCountCampaign.mockResolvedValueOnce(
      ok({
        campaignId: "camp-1",
        totalBinsCount: 2,
        skippedInactiveBinsCount: 0,
        allocatedWarningBinIds: [],
        expectedWarningBinIds: [],
      }),
    );
    const launchRes = await launchPost(
      new NextRequest("http://localhost/api/w/[warehouseId]/audit/campaigns", {
        method: "POST",
        body: JSON.stringify({ title: "Test", selectionMode: "bins", binIds: ["bin-1"] }),
      }),
      { params: Promise.resolve({ warehouseId: "wh-1" }) },
    );
    expect(launchRes.status).toBe(201);

    const { POST: submitPost } = await import(
      "@/app/api/w/[warehouseId]/audit/recounts/[taskId]/submit/route"
    );
    mockGetSession.mockResolvedValueOnce({ user: { id: "usr-2" } });
    mockSubmitBlindCount.mockResolvedValueOnce(
      err(createAppError("CONFLICT", "Stale claim token", { reason: "stale_claim_token" })),
    );
    const submitRes = await submitPost(
      new NextRequest("http://localhost/api/w/[warehouseId]/audit/recounts/task-1/submit", {
        method: "POST",
        body: JSON.stringify({
          claimToken: "tok",
          confirmedEmptyBin: true,
          countedLines: [],
          unmatchedFindings: [],
        }),
      }),
      { params: Promise.resolve({ warehouseId: "wh-1", taskId: "task-1" }) },
    );
    expect(submitRes.status).toBe(409);
  });

  it("POST /campaigns/[campaignId]/bins/[campaignBinId]/cancel forwards campaignBinId (F-04)", async () => {
    const { POST: cancelPost } = await import(
      "@/app/api/w/[warehouseId]/audit/campaigns/[campaignId]/bins/[campaignBinId]/cancel/route"
    );
    mockGetSession.mockResolvedValueOnce({ user: { id: "usr-1" } });
    mockCancelCampaignBinCount.mockResolvedValueOnce(
      ok({ campaignStatus: "in_progress", linkStatus: "cancelled" }),
    );
    const res = await cancelPost(
      new NextRequest("http://localhost/api/w/wh-1/audit/campaigns/camp-1/bins/cb-99/cancel", {
        method: "POST",
      }),
      {
        params: Promise.resolve({
          warehouseId: "wh-1",
          campaignId: "camp-1",
          campaignBinId: "cb-99",
        }),
      },
    );
    expect(res.status).toBe(200);
    expect(mockCancelCampaignBinCount).toHaveBeenCalledWith(
      expect.objectContaining({
        warehouseId: "wh-1",
        callerUserId: "usr-1",
        campaignId: "camp-1",
        campaignBinId: "cb-99",
      }),
    );
  });

  it("GET /recounts/[taskId]/simulate-scan-catalog passes taskId and returns OpenAPI contract shape (F-05)", async () => {
    const { GET: catalogGet } = await import(
      "@/app/api/w/[warehouseId]/audit/recounts/[taskId]/simulate-scan-catalog/route"
    );
    mockGetSession.mockResolvedValueOnce({ user: { id: "usr-auditor" } });
    mockListBlindCountSimulateScanCatalog.mockResolvedValueOnce(
      ok({
        assignedBinId: "bin-1",
        assignedBinBarcode: "STG-A-01-1-A",
        items: [{ id: "sku-1", skuCode: "SKU-001" }],
        hasNext: false,
        hasPrev: false,
        nextCursor: null,
      }),
    );
    const res = await catalogGet(
      new NextRequest(
        "http://localhost/api/w/wh-1/audit/recounts/task-7/simulate-scan-catalog?search=SKU",
      ),
      { params: Promise.resolve({ warehouseId: "wh-1", taskId: "task-7" }) },
    );
    expect(res.status).toBe(200);
    expect(mockListBlindCountSimulateScanCatalog).toHaveBeenCalledWith(
      expect.objectContaining({
        warehouseId: "wh-1",
        callerUserId: "usr-auditor",
        taskId: "task-7",
        search: "SKU",
      }),
    );
    const body = await res.json();
    expect(body).toMatchObject({
      assignedBinId: "bin-1",
      assignedBinBarcode: "STG-A-01-1-A",
      has_next: false,
      has_prev: false,
      next_cursor: null,
    });
  });
});
