import { beforeEach, describe, expect, it, vi } from "vitest";

const onConflictDoUpdateMock = vi.fn().mockResolvedValue(undefined);
const valuesMock = vi.fn(() => ({ onConflictDoUpdate: onConflictDoUpdateMock }));
const insertMock = vi.fn(() => ({ values: valuesMock }));

vi.mock("@/shared/db/client", () => ({
  getDatabase: () => ({
    insert: insertMock,
  }),
}));

import { recordManagementDashboardBalanceView } from "../service";
import { BalanceViewLogRepository } from "./balance-view-log-repository";

describe("T6: audit balance-view 10-minute conditional upsert", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("adds setWhere conditional update when minIntervalMinutes is provided", async () => {
    const repo = new BalanceViewLogRepository();
    const now = new Date("2026-12-25T12:00:00.000Z");

    await repo.upsertLastViewedAt("wh-1", "user-1", now, { minIntervalMinutes: 10 });
    expect(onConflictDoUpdateMock).toHaveBeenCalledTimes(1);
    const firstArg = onConflictDoUpdateMock.mock.calls[0]?.[0] as {
      setWhere?: unknown;
    };
    expect(firstArg.setWhere).toBeDefined();

    await repo.upsertLastViewedAt("wh-1", "user-1", now);
    expect(onConflictDoUpdateMock).toHaveBeenCalledTimes(2);
    const secondArg = onConflictDoUpdateMock.mock.calls[1]?.[0] as {
      setWhere?: unknown;
    };
    expect(secondArg.setWhere).toBeUndefined();
  });

  it("records balance views exclusively for warehouse_manager and system_administrator", async () => {
    await recordManagementDashboardBalanceView({
      warehouseId: "wh-1",
      userId: "user-1",
      activeRole: "inventory_auditor",
    });
    await recordManagementDashboardBalanceView({
      warehouseId: "wh-1",
      userId: "user-1",
      activeRole: "picker",
    });
    await recordManagementDashboardBalanceView({
      warehouseId: "wh-1",
      userId: "user-1",
      activeRole: "wms_operator",
    });
    expect(insertMock).not.toHaveBeenCalled();

    await recordManagementDashboardBalanceView({
      warehouseId: "wh-1",
      userId: "user-1",
      activeRole: "warehouse_manager",
    });
    await recordManagementDashboardBalanceView({
      warehouseId: "wh-1",
      userId: "user-1",
      activeRole: "system_administrator",
    });
    expect(insertMock).toHaveBeenCalledTimes(2);
  });
});
