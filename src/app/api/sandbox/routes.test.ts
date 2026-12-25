import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok } from "@/shared/errors";

const getSessionMock = vi.fn();
const getCurrentSandboxStatusMock = vi.fn();
const provisionSandboxWarehouseMock = vi.fn();
const getSandboxResetPreflightMock = vi.fn();
const resetSandboxWarehouseMock = vi.fn();
const getOperationalOverviewMock = vi.fn();
const getAnalyticalDashboardMock = vi.fn();

vi.mock("@/modules/auth", () => ({
  getSession: (...args: unknown[]) => getSessionMock(...args),
}));

vi.mock("@/modules/sandbox", () => ({
  getCurrentSandboxStatus: (...args: unknown[]) => getCurrentSandboxStatusMock(...args),
  provisionSandboxWarehouse: (...args: unknown[]) => provisionSandboxWarehouseMock(...args),
  getSandboxResetPreflight: (...args: unknown[]) => getSandboxResetPreflightMock(...args),
  resetSandboxWarehouse: (...args: unknown[]) => resetSandboxWarehouseMock(...args),
}));

vi.mock("@/modules/analytics", () => ({
  getOperationalOverview: (...args: unknown[]) => getOperationalOverviewMock(...args),
  getAnalyticalDashboard: (...args: unknown[]) => getAnalyticalDashboardMock(...args),
}));

import { GET as getDashboardRoute } from "../w/[warehouseId]/analytics/dashboard/route";
import { GET as getOverviewRoute } from "../w/[warehouseId]/analytics/overview/route";
import { POST as postResetRoute } from "../w/[warehouseId]/sandbox/reset/route";
import { GET as getPreflightRoute } from "../w/[warehouseId]/sandbox/reset-preflight/route";
import { GET as getSandboxRoute, POST as postSandboxRoute } from "./route";

describe("T13: sandbox and analytics Route Handlers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
  });

  it("handles GET and POST /api/sandbox with 401, 200, 201, and Cache-Control: no-store", async () => {
    getSessionMock.mockResolvedValueOnce(null);
    const unauth = await getSandboxRoute();
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get("Cache-Control")).toBe("no-store");

    getCurrentSandboxStatusMock.mockResolvedValueOnce(ok({ exists: false, warehouse: null }));
    const okGet = await getSandboxRoute();
    expect(okGet.status).toBe(200);
    expect(okGet.headers.get("Cache-Control")).toBe("no-store");

    provisionSandboxWarehouseMock.mockResolvedValueOnce(
      ok({ created: true, warehouse: { id: "wh-1" } }),
    );
    const createdPost = await postSandboxRoute(
      new NextRequest("http://localhost/api/sandbox", {
        method: "POST",
        body: JSON.stringify({ locale: "en" }),
      }),
    );
    expect(createdPost.status).toBe(201);

    provisionSandboxWarehouseMock.mockResolvedValueOnce(
      ok({ created: false, warehouse: { id: "wh-1" } }),
    );
    const existingPost = await postSandboxRoute(
      new NextRequest("http://localhost/api/sandbox", { method: "POST" }),
    );
    expect(existingPost.status).toBe(200);
  });

  it("handles preflight and reset with 409, 429 Retry-After, and 403", async () => {
    getSandboxResetPreflightMock.mockResolvedValueOnce(
      err(
        createAppError("FORBIDDEN", "Owner required", {
          reason: "sandbox.owner_required",
        }),
      ),
    );
    const preflightForbidden = await getPreflightRoute(
      new NextRequest("http://localhost/api/w/wh-1/sandbox/reset-preflight"),
      { params: Promise.resolve({ warehouseId: "wh-1" }) },
    );
    expect(preflightForbidden.status).toBe(403);

    resetSandboxWarehouseMock.mockResolvedValueOnce(
      err(
        createAppError("RATE_LIMITED", "Cooldown active", {
          reason: "sandbox.reset_cooldown_active",
          retryAfterSeconds: 42,
        }),
      ),
    );
    const rateLimited = await postResetRoute(
      new NextRequest("http://localhost/api/w/wh-1/sandbox/reset", { method: "POST" }),
      { params: Promise.resolve({ warehouseId: "wh-1" }) },
    );
    expect(rateLimited.status).toBe(429);
    expect(rateLimited.headers.get("Retry-After")).toBe("42");

    resetSandboxWarehouseMock.mockResolvedValueOnce(
      err(
        createAppError("CONFLICT", "Reset in progress", {
          reason: "sandbox.reset_in_progress",
        }),
      ),
    );
    const conflict = await postResetRoute(
      new NextRequest("http://localhost/api/w/wh-1/sandbox/reset", { method: "POST" }),
      { params: Promise.resolve({ warehouseId: "wh-1" }) },
    );
    expect(conflict.status).toBe(409);
  });

  it("handles analytics overview and dashboard with 400, 403, 429 Retry-After, and 200", async () => {
    getOperationalOverviewMock.mockResolvedValueOnce(ok({ viewKind: "auditor" }));
    const overview = await getOverviewRoute(
      new NextRequest("http://localhost/api/w/wh-1/analytics/overview"),
      { params: Promise.resolve({ warehouseId: "wh-1" }) },
    );
    expect(overview.status).toBe(200);
    expect(overview.headers.get("Cache-Control")).toBe("no-store");

    getAnalyticalDashboardMock.mockResolvedValueOnce(
      err(
        createAppError("VALIDATION_ERROR", "Bad filter", {
          reason: "analytics.unsupported_filter",
        }),
      ),
    );
    const badFilter = await getDashboardRoute(
      new NextRequest("http://localhost/api/w/wh-1/analytics/dashboard?periodDays=14"),
      { params: Promise.resolve({ warehouseId: "wh-1" }) },
    );
    expect(badFilter.status).toBe(400);

    getAnalyticalDashboardMock.mockResolvedValueOnce(
      err(
        createAppError("RATE_LIMITED", "Cooldown", {
          reason: "analytics.refresh_cooldown_active",
          retryAfterSeconds: 4,
        }),
      ),
    );
    const dashLimited = await getDashboardRoute(
      new NextRequest("http://localhost/api/w/wh-1/analytics/dashboard?refresh=true"),
      { params: Promise.resolve({ warehouseId: "wh-1" }) },
    );
    expect(dashLimited.status).toBe(429);
    expect(dashLimited.headers.get("Retry-After")).toBe("4");
  });
});
