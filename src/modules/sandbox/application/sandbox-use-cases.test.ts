import { describe, expect, it, vi } from "vitest";
import type { SandboxPorts } from "./ports";
import { createSandboxUseCases } from "./sandbox-use-cases";

function makeMockPorts(overrides: Partial<SandboxPorts> = {}): SandboxPorts {
  const now = new Date("2026-12-25T12:00:00.000Z");
  const warehouse = {
    id: "01950000-0000-7000-8000-000000000010",
    ownerId: "01950000-0000-7000-8000-000000000002",
    name: "Sandbox Warehouse",
    timezone: "Europe/Kyiv",
    isSandbox: true,
    sandboxSeededAt: new Date("2026-12-01T12:00:00.000Z"),
    createdAt: new Date("2026-12-01T12:00:00.000Z"),
    updatedAt: new Date("2026-12-01T12:00:00.000Z"),
  };

  return {
    now: () => now,
    generateId: () => "01950000-0000-7000-8000-000000000099",
    withTransaction: async (fn) => fn({}),
    findSandboxByOwner: vi.fn().mockResolvedValue(null),
    findWarehouseAndMembershipInTx: vi.fn().mockResolvedValue({
      warehouse,
      membership: { isOwner: true, activeRole: "warehouse_manager" },
    }),
    createSandboxWarehouseRowInTx: vi.fn().mockResolvedValue({ created: true, warehouse }),
    tryAcquireExclusiveLockInTx: vi.fn().mockResolvedValue(true),
    isResetLockedInTx: vi.fn().mockResolvedValue(false),
    wipeOperationalDataInTx: vi.fn().mockResolvedValue(undefined),
    seedBaselineInTx: vi.fn().mockResolvedValue({
      ledgerDiscrepancyCount: 0,
      ownerInProgressTaskCount: 1,
      frozenBinsMissingHoldCount: 0,
      openPutawayTasksMissingCommitmentCount: 0,
    }),
    inspectOwnerActiveWorkInTx: vi.fn().mockResolvedValue({
      hasActiveInProgressTask: false,
      activeTaskId: null,
      activeTaskType: null,
      hasNonEmptyCart: false,
      cartItemCount: 0,
    }),
    checkResetCooldown: vi.fn().mockResolvedValue({
      canResetNow: true,
      shortCooldownSeconds: 60,
      shortCooldownRemainingSeconds: 0,
      dailyResetsLimit: 10,
      dailyResetsUsed: 0,
      dailyResetsRemaining: 10,
      retryAfterSeconds: 0,
      triggeringScope: null,
    }),
    recordResetCommitInTx: vi.fn().mockResolvedValue(undefined),
    updateLastVisitedWarehouse: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe("T11: sandbox status, provision, preflight, and reset use-cases", () => {
  const userId = "01950000-0000-7000-8000-000000000002";
  const warehouseId = "01950000-0000-7000-8000-000000000010";

  it("getCurrentSandboxStatus returns exists false/true", async () => {
    const useCases = createSandboxUseCases(makeMockPorts());
    const empty = await useCases.getCurrentSandboxStatus(userId);
    expect(empty.ok).toBe(true);
    if (empty.ok) {
      expect(empty.value).toEqual({ exists: false, warehouse: null });
    }
  });

  it("provisionSandboxWarehouse creates solo sandbox once and recovers idempotently on duplicate", async () => {
    const ports = makeMockPorts();
    const useCases = createSandboxUseCases(ports);
    const created = await useCases.provisionSandboxWarehouse(userId, "uk");
    expect(created.ok).toBe(true);
    if (created.ok) {
      expect(created.value.created).toBe(true);
      expect(created.value.initialActiveRole).toBe("warehouse_manager");
      expect(created.value.unrestrictedRoleSwitcher).toBe(true);
      expect(created.value.baselineSummary?.externalImageAssetsCount).toBe(0);
    }
    expect(ports.recordResetCommitInTx).not.toHaveBeenCalled();

    const existingWarehouse = {
      id: warehouseId,
      ownerId: userId,
      name: "Sandbox Warehouse",
      timezone: "Europe/Kyiv",
      isSandbox: true,
      sandboxSeededAt: new Date("2026-12-20T12:00:00.000Z"),
      createdAt: new Date("2026-12-20T12:00:00.000Z"),
      updatedAt: new Date("2026-12-20T12:00:00.000Z"),
    };
    const duplicateUseCases = createSandboxUseCases(
      makeMockPorts({
        createSandboxWarehouseRowInTx: vi
          .fn()
          .mockResolvedValue({ created: false, warehouse: existingWarehouse }),
      }),
    );
    const dup = await duplicateUseCases.provisionSandboxWarehouse(userId, "en");
    expect(dup.ok).toBe(true);
    if (dup.ok) {
      expect(dup.value.created).toBe(false);
      expect(dup.value.baselineSummary).toBeNull();
      expect(dup.value.reconciliation).toBeNull();
    }
  });

  it("getSandboxResetPreflight enforces 404/403 and returns age nudge + active work summary", async () => {
    const nonMember = await createSandboxUseCases(
      makeMockPorts({ findWarehouseAndMembershipInTx: vi.fn().mockResolvedValue(null) }),
    ).getSandboxResetPreflight(userId, warehouseId);
    expect(nonMember.ok).toBe(false);
    if (!nonMember.ok) expect(nonMember.error.code).toBe("NOT_FOUND");

    const nonOwner = await createSandboxUseCases(
      makeMockPorts({
        findWarehouseAndMembershipInTx: vi.fn().mockResolvedValue({
          warehouse: {
            id: warehouseId,
            ownerId: "01950000-0000-7000-8000-000000000999",
            name: "Sandbox",
            timezone: "Europe/Kyiv",
            isSandbox: true,
            sandboxSeededAt: null,
            createdAt: new Date("2026-12-01T12:00:00.000Z"),
          },
          membership: { isOwner: false, activeRole: "system_administrator" },
        }),
      }),
    ).getSandboxResetPreflight(userId, warehouseId);
    expect(nonOwner.ok).toBe(false);
    if (!nonOwner.ok) expect(nonOwner.error.details?.reason).toBe("sandbox.owner_required");

    const customTarget = await createSandboxUseCases(
      makeMockPorts({
        findWarehouseAndMembershipInTx: vi.fn().mockResolvedValue({
          warehouse: {
            id: warehouseId,
            ownerId: userId,
            name: "Custom",
            timezone: "Europe/Kyiv",
            isSandbox: false,
            sandboxSeededAt: null,
            createdAt: new Date("2026-12-01T12:00:00.000Z"),
          },
          membership: { isOwner: true, activeRole: "warehouse_manager" },
        }),
      }),
    ).getSandboxResetPreflight(userId, warehouseId);
    expect(customTarget.ok).toBe(false);
    if (!customTarget.ok)
      expect(customTarget.error.details?.reason).toBe("sandbox.not_sandbox_warehouse");

    const preflight = await createSandboxUseCases(
      makeMockPorts({
        inspectOwnerActiveWorkInTx: vi.fn().mockResolvedValue({
          hasActiveInProgressTask: true,
          activeTaskId: "01950000-0000-7000-8000-000000000777",
          activeTaskType: "blind_recount",
          hasNonEmptyCart: true,
          cartItemCount: 3,
        }),
      }),
    ).getSandboxResetPreflight(userId, warehouseId);
    expect(preflight.ok).toBe(true);
    if (preflight.ok) {
      expect(preflight.value.requiresVerbatimName).toBe(false);
      expect(preflight.value.ageDays).toBe(24);
      expect(preflight.value.activeWorkWarning.hasActiveInProgressTask).toBe(true);
      expect(preflight.value.activeWorkWarning.cartItemCount).toBe(3);
      expect(preflight.value.cooldown.canResetNow).toBe(true);
      expect(preflight.value.cooldown.dailyResetsLimit).toBe(10);
    }
  });

  it("resetSandboxWarehouse enforces membership/ownership/isSandbox before cooldown, handles 429 scope, 409 lock, reconciliation, and happy path", async () => {
    const blockedCooldownMock = vi.fn().mockResolvedValue({
      canResetNow: false,
      shortCooldownSeconds: 60,
      shortCooldownRemainingSeconds: 42,
      dailyResetsLimit: 10,
      dailyResetsUsed: 1,
      dailyResetsRemaining: 9,
      retryAfterSeconds: 42,
      triggeringScope: "sandbox_reset_short",
    });

    const nonMemberOnCooldown = await createSandboxUseCases(
      makeMockPorts({
        findWarehouseAndMembershipInTx: vi.fn().mockResolvedValue(null),
        checkResetCooldown: blockedCooldownMock,
      }),
    ).resetSandboxWarehouse(userId, warehouseId, "uk");
    expect(nonMemberOnCooldown.ok).toBe(false);
    if (!nonMemberOnCooldown.ok) expect(nonMemberOnCooldown.error.code).toBe("NOT_FOUND");
    expect(blockedCooldownMock).not.toHaveBeenCalled();

    const customOnCooldown = await createSandboxUseCases(
      makeMockPorts({
        findWarehouseAndMembershipInTx: vi.fn().mockResolvedValue({
          warehouse: {
            id: warehouseId,
            ownerId: userId,
            name: "Custom",
            timezone: "Europe/Kyiv",
            isSandbox: false,
            sandboxSeededAt: null,
            createdAt: new Date("2026-12-01T12:00:00.000Z"),
            updatedAt: new Date("2026-12-01T12:00:00.000Z"),
          },
          membership: { isOwner: true, activeRole: "warehouse_manager" },
        }),
        checkResetCooldown: blockedCooldownMock,
      }),
    ).resetSandboxWarehouse(userId, warehouseId, "uk");
    expect(customOnCooldown.ok).toBe(false);
    if (!customOnCooldown.ok) {
      expect(customOnCooldown.error.details?.reason).toBe("sandbox.not_sandbox_warehouse");
    }
    expect(blockedCooldownMock).not.toHaveBeenCalled();

    const cooldownPorts = makeMockPorts({
      checkResetCooldown: blockedCooldownMock,
    });
    const cooldownRes = await createSandboxUseCases(cooldownPorts).resetSandboxWarehouse(
      userId,
      warehouseId,
      "uk",
    );
    expect(cooldownRes.ok).toBe(false);
    if (!cooldownRes.ok) {
      expect(cooldownRes.error.code).toBe("RATE_LIMITED");
      expect(cooldownRes.error.details?.reason).toBe("sandbox.reset_cooldown_active");
      expect(cooldownRes.error.details?.scope).toBe("sandbox_reset_short");
    }
    expect(cooldownPorts.recordResetCommitInTx).not.toHaveBeenCalled();

    const lockPorts = makeMockPorts({
      tryAcquireExclusiveLockInTx: vi.fn().mockResolvedValue(false),
    });
    const lockRes = await createSandboxUseCases(lockPorts).resetSandboxWarehouse(
      userId,
      warehouseId,
      "uk",
    );
    expect(lockRes.ok).toBe(false);
    if (!lockRes.ok) {
      expect(lockRes.error.code).toBe("CONFLICT");
      expect(lockRes.error.details?.reason).toBe("sandbox.reset_in_progress");
    }
    expect(lockPorts.recordResetCommitInTx).not.toHaveBeenCalled();

    const driftPorts = makeMockPorts({
      seedBaselineInTx: vi.fn().mockResolvedValue({
        ledgerDiscrepancyCount: 2,
        ownerInProgressTaskCount: 1,
        frozenBinsMissingHoldCount: 0,
        openPutawayTasksMissingCommitmentCount: 0,
      }),
    });
    const driftRes = await createSandboxUseCases(driftPorts).resetSandboxWarehouse(
      userId,
      warehouseId,
      "uk",
    );
    expect(driftRes.ok).toBe(false);
    if (!driftRes.ok) {
      expect(driftRes.error.code).toBe("INTERNAL_ERROR");
      expect(driftRes.error.details?.reason).toBe("sandbox.reset_failed");
    }
    expect(driftPorts.recordResetCommitInTx).not.toHaveBeenCalled();

    const happyPorts = makeMockPorts();
    const happyRes = await createSandboxUseCases(happyPorts).resetSandboxWarehouse(
      userId,
      warehouseId,
      "uk",
    );
    expect(happyRes.ok).toBe(true);
    if (happyRes.ok) {
      expect(happyRes.value.activeRole).toBe("warehouse_manager");
      expect(happyRes.value.clearActiveWorkBanner).toBe(true);
      expect(happyRes.value.clearClientCache).toBe(true);
      expect(happyRes.value.redirectPath).toBe(`/uk/w/${warehouseId}?notice=sandbox_reset`);
      expect(happyRes.value.reconciliation.ledgerDiscrepancyCount).toBe(0);
      expect(happyRes.value.reconciliation.ownerInProgressTaskCount).toBe(1);
      expect(happyRes.value.cooldown.shortCooldownRemainingSeconds).toBe(60);
      expect(happyRes.value.cooldown.dailyResetsUsed).toBe(1);
    }
    expect(happyPorts.recordResetCommitInTx).toHaveBeenCalledTimes(1);
    expect(happyPorts.checkResetCooldown).toHaveBeenCalledWith(
      expect.anything(),
      userId,
      expect.any(Date),
    );

    const holdDriftRes = await createSandboxUseCases(
      makeMockPorts({
        seedBaselineInTx: vi.fn().mockResolvedValue({
          ledgerDiscrepancyCount: 0,
          ownerInProgressTaskCount: 1,
          frozenBinsMissingHoldCount: 1,
          openPutawayTasksMissingCommitmentCount: 0,
        }),
      }),
    ).resetSandboxWarehouse(userId, warehouseId, "uk");
    expect(holdDriftRes.ok).toBe(false);

    const lockedPreflight = await createSandboxUseCases(
      makeMockPorts({
        isResetLockedInTx: vi.fn().mockResolvedValue(true),
      }),
    ).getSandboxResetPreflight(userId, warehouseId);
    expect(lockedPreflight.ok).toBe(true);
    if (lockedPreflight.ok) {
      expect(lockedPreflight.value.isResetInProgress).toBe(true);
    }
  });
});
