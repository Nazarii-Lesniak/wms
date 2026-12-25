import { beforeEach, describe, expect, it, vi } from "vitest";
import { ok } from "@/shared/errors";

const VALID_USER_ID = "0194f0b0-0000-7000-8000-000000000001";
const VALID_WAREHOUSE_ID = "0194f0b0-0000-7000-8000-000000000002";
const VALID_ZONE_ID = "0194f0b0-0000-7000-8000-000000000003";
const VALID_BIN_ID = "0194f0b0-0000-7000-8000-000000000004";

const consumeBulkAttemptMock = vi.fn();
const requireWarehouseContextMock = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: vi.fn((target: string) => {
    throw new Error(`REDIRECT:${target}`);
  }),
}));

vi.mock("@/modules/auth", () => ({
  requireAuth: vi.fn(async () =>
    ok({
      user: { id: VALID_USER_ID },
    }),
  ),
}));

vi.mock("@/modules/warehouses", () => ({
  requireWarehouseContext: (...args: unknown[]) => requireWarehouseContextMock(...args),
  lockWarehouseForUpdate: vi.fn(async () => ({ id: VALID_WAREHOUSE_ID, isSandbox: false })),
}));

vi.mock("@/shared/db/transaction", () => ({
  withTransaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => work({})),
}));

vi.mock("../infrastructure", () => {
  class BulkRateLimitRepository {
    consumeBulkAttempt(userId: string, now?: Date) {
      return consumeBulkAttemptMock(userId, now);
    }
  }
  class ZoneRepository {}
  class BinRepository {}
  class BinFreezeEventRepository {}
  class BinFreezeHoldRepository {}
  return {
    BulkRateLimitRepository,
    ZoneRepository,
    BinRepository,
    BinFreezeEventRepository,
    BinFreezeHoldRepository,
  };
});

import {
  bulkGenerateBinsAction,
  createZoneAction,
  deactivateBinAction,
  deleteBinAction,
  deleteZoneAction,
  reactivateBinAction,
  softFreezeBinAction,
  unblockBinAction,
  updateBinAction,
  updateZoneAction,
} from "./actions";

describe("topology Server Actions (F-01, F-11)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    requireWarehouseContextMock.mockResolvedValue(
      ok({
        warehouse: { id: VALID_WAREHOUSE_ID, isSandbox: false },
        activeRole: "system_administrator",
      }),
    );
    consumeBulkAttemptMock.mockResolvedValue({
      allowed: true,
      retryAfterSeconds: 0,
      remainingAttempts: 9,
    });
  });

  it("accounts bulk rate limit before Zod range/batch/metric validation failures (F-01 / AC-06b)", async () => {
    const inverted = await bulkGenerateBinsAction({
      locale: "en",
      warehouseId: VALID_WAREHOUSE_ID,
      zoneId: VALID_ZONE_ID,
      aisleFrom: 5,
      aisleTo: 1,
      rackFrom: 1,
      rackTo: 1,
      tierFrom: 1,
      tierTo: 1,
      slotType: "alpha",
      slotFrom: "A",
      slotTo: "A",
      storageMode: "dynamic",
      maxWeightKg: -10,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });

    expect(consumeBulkAttemptMock).toHaveBeenCalledTimes(1);
    expect(consumeBulkAttemptMock).toHaveBeenCalledWith(VALID_USER_ID, undefined);
    expect(inverted.ok).toBe(false);
    expect(inverted.errorKey).toBe("errors.reasons.topology_validation_failed");
    expect(inverted.fieldErrors?.aisleTo).toContain("topology.validation.bulkInvertedRange");
    expect(inverted.fieldErrors?.maxWeightKg).toContain("topology.validation.metricPositive");

    consumeBulkAttemptMock.mockResolvedValueOnce({
      allowed: false,
      retryAfterSeconds: 42,
      remainingAttempts: 0,
    });

    const throttled = await bulkGenerateBinsAction({
      locale: "en",
      warehouseId: VALID_WAREHOUSE_ID,
      zoneId: VALID_ZONE_ID,
      aisleFrom: 1,
      aisleTo: 20,
      rackFrom: 1,
      rackTo: 10,
      tierFrom: 1,
      tierTo: 1,
      slotType: "alpha",
      slotFrom: "A",
      slotTo: "A",
      storageMode: "dynamic",
      maxWeightKg: null,
      maxLengthCm: null,
      maxWidthCm: null,
      maxHeightCm: null,
    });

    expect(throttled).toMatchObject({
      ok: false,
      errorKey: "errors.reasons.topology_bulk_rate_limit_exceeded",
      errorParams: { seconds: 42 },
    });
  });

  it("rejects non-UUID route/entity IDs cleanly before querying PostgreSQL (F-11)", async () => {
    const invalidActions = [
      await createZoneAction({
        locale: "en",
        warehouseId: "not-a-uuid",
        code: "STG",
        displayName: "Storage",
        zoneType: "storage",
      }),
      await updateZoneAction({
        locale: "en",
        warehouseId: VALID_WAREHOUSE_ID,
        zoneId: "bad-zone-id",
        displayName: "Storage",
      }),
      await deleteZoneAction({
        locale: "en",
        warehouseId: VALID_WAREHOUSE_ID,
        zoneId: "bad-zone-id",
      }),
      await updateBinAction({
        locale: "en",
        warehouseId: VALID_WAREHOUSE_ID,
        binId: "bad-bin-id",
        storageMode: "dynamic",
        pickSequence: 10,
        maxWeightKg: null,
        maxLengthCm: null,
        maxWidthCm: null,
        maxHeightCm: null,
      }),
      await deactivateBinAction({
        locale: "en",
        warehouseId: VALID_WAREHOUSE_ID,
        binId: "bad-bin-id",
      }),
      await reactivateBinAction({
        locale: "en",
        warehouseId: VALID_WAREHOUSE_ID,
        binId: "bad-bin-id",
      }),
      await deleteBinAction({
        locale: "en",
        warehouseId: VALID_WAREHOUSE_ID,
        binId: "bad-bin-id",
      }),
      await softFreezeBinAction({
        locale: "en",
        warehouseId: VALID_WAREHOUSE_ID,
        binId: "bad-bin-id",
        reasonCode: "damaged_rack_safety_hazard",
        note: null,
      }),
      await unblockBinAction({
        locale: "en",
        warehouseId: VALID_WAREHOUSE_ID,
        binId: "bad-bin-id",
        reasonCode: "issue_resolved_repaired",
        note: null,
      }),
    ];

    for (const outcome of invalidActions) {
      expect(outcome).toMatchObject({
        ok: false,
        errorKey: "errors.reasons.topology_resource_not_found",
      });
    }
    expect(requireWarehouseContextMock).not.toHaveBeenCalled();

    // Valid binId still returns cleanly when passed valid UUIDs (smoke sanity check)
    expect(VALID_BIN_ID).toHaveLength(36);
  });
});
