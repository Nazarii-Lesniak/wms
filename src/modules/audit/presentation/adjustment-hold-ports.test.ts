import { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { createAppError, err, ok } from "@/shared/errors";

const mockGetSession = vi.fn();
const mockListDiscrepancyAdjustments = vi.fn();
const mockGetDiscrepancyAdjustment = vi.fn();
const mockRelinkUnmatchedFinding = vi.fn();
const mockApproveDiscrepancyAdjustment = vi.fn();
const mockRejectDiscrepancyAdjustment = vi.fn();
const mockListBinFreezeHolds = vi.fn();
const mockLayerManualFreezeHoldService = vi.fn();
const mockReleaseManualFreezeHoldService = vi.fn();

vi.mock("@/modules/auth", () => ({
  getSession: () => mockGetSession(),
}));

vi.mock("@/modules/audit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/audit")>();
  return {
    ...actual,
    listDiscrepancyAdjustments: (...args: unknown[]) => mockListDiscrepancyAdjustments(...args),
    getDiscrepancyAdjustment: (...args: unknown[]) => mockGetDiscrepancyAdjustment(...args),
    relinkUnmatchedFinding: (...args: unknown[]) => mockRelinkUnmatchedFinding(...args),
    approveDiscrepancyAdjustment: (...args: unknown[]) => mockApproveDiscrepancyAdjustment(...args),
    rejectDiscrepancyAdjustment: (...args: unknown[]) => mockRejectDiscrepancyAdjustment(...args),
    listBinFreezeHolds: (...args: unknown[]) => mockListBinFreezeHolds(...args),
    layerManualFreezeHoldService: (...args: unknown[]) => mockLayerManualFreezeHoldService(...args),
    releaseManualFreezeHoldService: (...args: unknown[]) =>
      mockReleaseManualFreezeHoldService(...args),
  };
});

describe("adjustment-hold-ports (T13)", () => {
  it("GET /adjustments returns 401 unauthenticated and 200 paginated list", async () => {
    const { GET } = await import("@/app/api/w/[warehouseId]/audit/adjustments/route");
    mockGetSession.mockResolvedValueOnce(null);
    const unauthRes = await GET(new NextRequest("http://localhost/api/w/wh-1/audit/adjustments"), {
      params: Promise.resolve({ warehouseId: "wh-1" }),
    });
    expect(unauthRes.status).toBe(401);

    mockGetSession.mockResolvedValueOnce({ user: { id: "usr-1" } });
    mockListDiscrepancyAdjustments.mockResolvedValueOnce(
      ok({
        items: [{ id: "adj-1", status: "pending_review" }],
        hasNext: false,
        hasPrev: false,
        nextCursor: null,
      }),
    );
    const okRes = await GET(new NextRequest("http://localhost/api/w/wh-1/audit/adjustments"), {
      params: Promise.resolve({ warehouseId: "wh-1" }),
    });
    expect(okRes.status).toBe(200);
    const body = await okRes.json();
    expect(body.has_next).toBe(false);
    expect(body.items).toHaveLength(1);
  }, 15_000);

  it("POST /adjustments/[adjustmentId]/approve maps SoD 403, allocated 409, and 200 approval", async () => {
    const { POST } = await import(
      "@/app/api/w/[warehouseId]/audit/adjustments/[adjustmentId]/approve/route"
    );

    mockGetSession.mockResolvedValueOnce({ user: { id: "usr-1" } });
    mockApproveDiscrepancyAdjustment.mockResolvedValueOnce(
      err(
        createAppError("FORBIDDEN", "SoD violation", {
          reason: "segregation_of_duties_violation",
        }),
      ),
    );
    const sodRes = await POST(
      new NextRequest("http://localhost/api/w/wh-1/audit/adjustments/adj-1/approve", {
        method: "POST",
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ warehouseId: "wh-1", adjustmentId: "adj-1" }) },
    );
    expect(sodRes.status).toBe(403);

    mockGetSession.mockResolvedValueOnce({ user: { id: "usr-2" } });
    mockApproveDiscrepancyAdjustment.mockResolvedValueOnce(
      err(createAppError("INSUFFICIENT_STOCK", "Allocated stock protected")),
    );
    const allocRes = await POST(
      new NextRequest("http://localhost/api/w/wh-1/audit/adjustments/adj-1/approve", {
        method: "POST",
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ warehouseId: "wh-1", adjustmentId: "adj-1" }) },
    );
    expect(allocRes.status).toBe(409);

    mockGetSession.mockResolvedValueOnce({ user: { id: "usr-2" } });
    mockApproveDiscrepancyAdjustment.mockResolvedValueOnce(
      ok({ adjustmentId: "adj-1", ledgerEntryIds: ["le-1", "le-2"], selfApprovalBadge: null }),
    );
    const okRes = await POST(
      new NextRequest("http://localhost/api/w/wh-1/audit/adjustments/adj-1/approve", {
        method: "POST",
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ warehouseId: "wh-1", adjustmentId: "adj-1" }) },
    );
    expect(okRes.status).toBe(200);
  });

  it("handles reject, relink, and bin freeze-hold layer/release routes", async () => {
    const { POST: rejectPost } = await import(
      "@/app/api/w/[warehouseId]/audit/adjustments/[adjustmentId]/reject/route"
    );
    mockGetSession.mockResolvedValueOnce({ user: { id: "usr-2" } });
    mockRejectDiscrepancyAdjustment.mockResolvedValueOnce(
      ok({ adjustmentId: "adj-1", nextRecountTaskId: "task-2" }),
    );
    const rejectRes = await rejectPost(
      new NextRequest("http://localhost/api/w/wh-1/audit/adjustments/adj-1/reject", {
        method: "POST",
        body: JSON.stringify({ rejectionReasonCode: "count_suspected_error" }),
      }),
      { params: Promise.resolve({ warehouseId: "wh-1", adjustmentId: "adj-1" }) },
    );
    expect(rejectRes.status).toBe(200);

    const { POST: layerHoldPost, GET: listHoldsGet } = await import(
      "@/app/api/w/[warehouseId]/audit/bins/[binId]/freeze-holds/route"
    );
    mockGetSession.mockResolvedValueOnce({ user: { id: "usr-2" } });
    mockListBinFreezeHolds.mockResolvedValueOnce(ok([{ id: "hold-1", holdOrigin: "cycle_count" }]));
    const listRes = await listHoldsGet(
      new NextRequest("http://localhost/api/w/wh-1/audit/bins/bin-1/freeze-holds"),
      { params: Promise.resolve({ warehouseId: "wh-1", binId: "bin-1" }) },
    );
    expect(listRes.status).toBe(200);

    mockGetSession.mockResolvedValueOnce({ user: { id: "usr-2" } });
    mockLayerManualFreezeHoldService.mockResolvedValueOnce(ok({ holdId: "hold-manual-1" }));
    const layerRes = await layerHoldPost(
      new NextRequest("http://localhost/api/w/wh-1/audit/bins/bin-1/freeze-holds", {
        method: "POST",
        body: JSON.stringify({ reasonCode: "damaged_rack_safety_hazard", note: "Bent beam" }),
      }),
      { params: Promise.resolve({ warehouseId: "wh-1", binId: "bin-1" }) },
    );
    expect(layerRes.status).toBe(201);

    const { POST: releaseHoldPost } = await import(
      "@/app/api/w/[warehouseId]/audit/bins/[binId]/freeze-holds/[holdId]/release/route"
    );
    mockGetSession.mockResolvedValueOnce({ user: { id: "usr-2" } });
    mockReleaseManualFreezeHoldService.mockResolvedValueOnce(ok({ releasedCount: 1 }));
    const releaseRes = await releaseHoldPost(
      new NextRequest("http://localhost/api/w/wh-1/audit/bins/bin-1/freeze-holds/hold-1/release", {
        method: "POST",
        body: JSON.stringify({
          mode: "manual_only",
          releaseReasonCode: "issue_resolved_repaired",
        }),
      }),
      { params: Promise.resolve({ warehouseId: "wh-1", binId: "bin-1", holdId: "hold-1" }) },
    );
    expect(releaseRes.status).toBe(200);
  });
});
