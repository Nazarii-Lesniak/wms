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
    wipeOperationalDataInTx: vi.fn().mockResolvedValue(undefined),
    seedBaselineInTx: vi.fn().mockResolvedValue({ ledgerDiscrepancyCount: 0 }),
    inspectOwnerActiveWorkInTx: vi.fn().mockResolvedValue({
      hasActiveTask: false,
      activeCartItemCount: 0,
    }),
    checkResetCooldown: vi.fn().mockResolvedValue({ allowed: true, retryAfterSeconds: 0 }),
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
          hasActiveTask: true,
          activeCartItemCount: 3,
        }),
      }),
    ).getSandboxResetPreflight(userId, warehouseId);
    expect(preflight.ok).toBe(true);
    if (preflight.ok) {
      expect(preflight.value.requiresVerbatimName).toBe(false);
      expect(preflight.value.ageDays).toBe(24);
      expect(preflight.value.activeWorkWarning.hasActiveTask).toBe(true);
      expect(preflight.value.activeWorkWarning.activeCartItemCount).toBe(3);
    }
  });

  it("resetSandboxWarehouse handles 429 cooldown, 409 lock contention, reconciliation failure, and happy path", async () => {
    const cooldownPorts = makeMockPorts({
      checkResetCooldown: vi.fn().mockResolvedValue({ allowed: false, retryAfterSeconds: 42 }),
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
      seedBaselineInTx: vi.fn().mockResolvedValue({ ledgerDiscrepancyCount: 2 }),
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
      expect(happyRes.value.reconciliation.ledgerDiscrepancyCount).toBe(0);
    }
    expect(happyPorts.recordResetCommitInTx).toHaveBeenCalledTimes(1);
  });
});
