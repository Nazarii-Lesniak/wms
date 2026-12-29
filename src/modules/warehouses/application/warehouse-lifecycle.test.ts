import { describe, expect, it, vi } from "vitest";
import { noopActiveWorkProvider, WAREHOUSE_ERROR_REASONS } from "../domain";
import type { WarehousesPorts } from "./ports";
import { createShellContextUseCases } from "./shell-context";
import { createWarehouseLifecycleUseCases } from "./warehouse-lifecycle";

const W1_ID = "0194f6a0-0000-7000-8000-000000000010";
const U1_ID = "0194f6a0-0000-7000-8000-000000000001";
const U2_ID = "0194f6a0-0000-7000-8000-000000000002";
const M1_ID = "0194f6a0-0000-7000-8000-000000000101";
const M2_ID = "0194f6a0-0000-7000-8000-000000000102";

function buildPorts(overrides: Partial<WarehousesPorts> = {}): WarehousesPorts {
  const warehouse = {
    id: W1_ID,
    ownerId: U1_ID,
    name: "Kyiv Hub",
    address: "Kyiv",
    isSandbox: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const membership = {
    id: M1_ID,
    warehouseId: W1_ID,
    userId: U1_ID,
    isOwner: true,
    grantedRoles: ["system_administrator"] as const,
    activeRole: "system_administrator" as const,
    roleClampedNoticePending: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  return {
    runInTransaction: async <T>(work: (tx: unknown) => Promise<T>) => work({}),
    warehouses: {
      lockUserRowForUpdate: vi.fn(async () => undefined),
      lockWarehouseRowForUpdate: vi.fn(async () => warehouse),
      findById: vi.fn(async () => warehouse),
      countOwnedCustomWarehouses: vi.fn(async () => 0),
      countOwnedCustomWarehousesReadOnly: vi.fn(async () => 0),
      listAccessibleWarehouses: vi.fn(async () => ({
        items: [
          {
            warehouse,
            membership: {
              id: membership.id,
              isOwner: membership.isOwner,
              grantedRoles: [...membership.grantedRoles],
              activeRole: membership.activeRole,
            },
          },
        ],
        nextCursor: null,
      })),
      createWarehouseWithOwnerSeat: vi.fn(async () => ({ warehouse, membership })),
      updateWarehouseMetadata: vi.fn(async () => warehouse),
      deleteWarehouseCascade: vi.fn(async () => true),
    },
    memberships: {
      findByWarehouseAndUser: vi.fn(async () => membership),
      findByWarehouseAndUserInTx: vi.fn(async () => membership),
      findByIdInTx: vi.fn(async () => membership),
      countWarehouseMembers: vi.fn(async () => 1),
      countWarehouseMembersReadOnly: vi.fn(async () => 1),
      countSystemAdministrators: vi.fn(async () => 1),
      listWarehouseMembers: vi.fn(async () => ({ items: [], nextCursor: null })),
      insertMembership: vi.fn(async () => membership),
      updateActiveRole: vi.fn(async (_w, _u, role) => ({ ...membership, activeRole: role })),
      updateActiveRoleInTx: vi.fn(async (_tx, _w, _u, role) => ({
        ...membership,
        activeRole: role,
      })),
      clearRoleClampedNotice: vi.fn(async () => true),
      updateGrantedRoles: vi.fn(async () => membership),
      deleteMembership: vi.fn(async () => true),
    },
    invitations: {
      countUnexpiredPending: vi.fn(async () => 0),
      countUnexpiredPendingReadOnly: vi.fn(async () => 0),
      listWarehouseInvitations: vi.fn(async () => ({ items: [], nextCursor: null })),
      insertInvitation: vi.fn(),
      findByTokenHash: vi.fn(async () => null),
      redeemAtomically: vi.fn(async () => null),
      revokePending: vi.fn(async () => null),
    },
    auth: {
      findAccountByEmailOrUsername: vi.fn(async () => null),
      consumeRateLimit: vi.fn(async () => ({
        allowed: true,
        attemptCount: 1,
        maxAttempts: 10,
        retryAfterSeconds: 60,
      })),
      updateLastVisitedWarehouse: vi.fn(async () => undefined),
    },
    activeWorkProvider: noopActiveWorkProvider,
    ...overrides,
  };
}

describe("T9: warehouse lifecycle and shell context use cases", () => {
  it("enforces 1 owned Custom Warehouse Free quota and allows creation when owned=0", async () => {
    const ports = buildPorts();
    const lifecycle = createWarehouseLifecycleUseCases(ports);

    const created = await lifecycle.createCustomWarehouse(U1_ID, {
      name: "Kyiv Hub",
      address: "Kyiv",
    });
    expect(created.ok).toBe(true);

    vi.mocked(ports.warehouses.countOwnedCustomWarehouses).mockResolvedValueOnce(1);
    const blocked = await lifecycle.createCustomWarehouse(U1_ID, {
      name: "Second Hub",
      address: null,
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.code).toBe("QUOTA_EXCEEDED");
      expect(blocked.error.details?.reason).toBe(
        WAREHOUSE_ERROR_REASONS.OWNED_WAREHOUSE_LIMIT_REACHED,
      );
    }
  });

  it("enforces owner-only verbatim Danger Zone deletion and blocks owner from leaving", async () => {
    const ports = buildPorts();
    const lifecycle = createWarehouseLifecycleUseCases(ports);

    const mismatch = await lifecycle.deleteWarehouseInDangerZone(U1_ID, W1_ID, {
      confirmationName: "kyiv hub",
    });
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.error.code).toBe("VALIDATION_ERROR");
      expect(mismatch.error.details?.reason).toBe(WAREHOUSE_ERROR_REASONS.DANGER_ZONE_MISMATCH);
    }

    const ownerLeave = await lifecycle.leaveWarehouse(U1_ID, W1_ID);
    expect(ownerLeave.ok).toBe(false);
    if (!ownerLeave.ok) {
      expect(ownerLeave.error.code).toBe("FORBIDDEN");
      expect(ownerLeave.error.details?.reason).toBe(WAREHOUSE_ERROR_REASONS.OWNER_CANNOT_LEAVE);
    }
  });

  it("enforces active-role precedence for Warehouse Owner metadata edits and rejects malformed UUIDs (F-05, F-17)", async () => {
    const ports = buildPorts();
    const lifecycle = createWarehouseLifecycleUseCases(ports);

    vi.mocked(ports.memberships.findByWarehouseAndUser).mockResolvedValueOnce({
      id: M1_ID,
      warehouseId: W1_ID,
      userId: U1_ID,
      isOwner: true,
      grantedRoles: ["system_administrator"],
      activeRole: "picker",
      roleClampedNoticePending: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const denied = await lifecycle.updateWarehouseMetadata(U1_ID, W1_ID, {
      name: "Renamed Hub",
      address: "Kyiv",
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) {
      expect(denied.error.code).toBe("FORBIDDEN");
    }

    const badUuid = await lifecycle.updateWarehouseMetadata(U1_ID, "not-a-uuid", {
      name: "Renamed Hub",
      address: "Kyiv",
    });
    expect(badUuid.ok).toBe(false);
    if (!badUuid.ok) {
      expect(badUuid.error.code).toBe("NOT_FOUND");
    }
  });

  it("surfaces pending role-clamped notice and clears it on next shell load (F-06)", async () => {
    const ports = buildPorts({
      activeWorkProvider: {
        getActiveWorkForMember: vi.fn(async () => ({
          kind: "cart" as const,
          owningRole: "picker" as const,
          summary: "2 items in cart",
          resumePath: `/uk/w/${W1_ID}/outbound`,
        })),
      },
    });
    vi.mocked(ports.memberships.findByWarehouseAndUser).mockResolvedValueOnce({
      id: M2_ID,
      warehouseId: W1_ID,
      userId: U2_ID,
      isOwner: false,
      grantedRoles: ["receiver", "packer"],
      activeRole: "receiver",
      roleClampedNoticePending: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const shell = createShellContextUseCases(ports);
    const context = await shell.getWarehouseShellContext(U2_ID, W1_ID);
    expect(context.ok).toBe(true);
    if (context.ok) {
      expect(context.value.activeRole).toBe("receiver");
      expect(context.value.roleClamped).toBe(true);
      expect(context.value.activeWorkBanner?.owningRole).toBe("picker");
    }
    expect(ports.memberships.clearRoleClampedNotice).toHaveBeenCalledWith(W1_ID, U2_ID);

    // Ungranted role switch is rejected with FORBIDDEN / UNGRANTED_ROLE (AC-10).
    vi.mocked(ports.memberships.findByWarehouseAndUserInTx).mockResolvedValueOnce({
      id: M2_ID,
      warehouseId: W1_ID,
      userId: U2_ID,
      isOwner: false,
      grantedRoles: ["receiver"],
      activeRole: "receiver",
      roleClampedNoticePending: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const ungranted = await shell.switchActiveRole(U2_ID, W1_ID, {
      targetRole: "system_administrator",
    });
    expect(ungranted.ok).toBe(false);
    if (!ungranted.ok) {
      expect(ungranted.error.code).toBe("FORBIDDEN");
      expect(ungranted.error.details?.reason).toBe(WAREHOUSE_ERROR_REASONS.UNGRANTED_ROLE);
    }
  });

  it("resolves all 4 post-login landing branches and denies non-owner Danger Zone deletion (AC-01, AC-13)", async () => {
    const ports = buildPorts();
    const lifecycle = createWarehouseLifecycleUseCases(ports);
    const W2_ID = "0194f6a0-0000-7000-8000-000000000020";

    // Branch 1: 0 accessible warehouses -> null (onboarding).
    vi.mocked(ports.warehouses.listAccessibleWarehouses).mockResolvedValueOnce({
      items: [],
      nextCursor: null,
    });
    expect(await lifecycle.resolvePostLoginLanding(U1_ID, W1_ID)).toEqual({
      nextWarehouseId: null,
    });

    // Branch 2: valid lastVisitedWarehouseId -> returns it.
    expect(await lifecycle.resolvePostLoginLanding(U1_ID, W1_ID)).toEqual({
      nextWarehouseId: W1_ID,
    });

    // Branch 3: stale lastVisitedWarehouseId -> falls back to owned custom warehouse.
    expect(await lifecycle.resolvePostLoginLanding(U1_ID, W2_ID)).toEqual({
      nextWarehouseId: W1_ID,
    });

    // Branch 4: active invited Seat takes priority over Sandbox Warehouse (AC-05).
    vi.mocked(ports.warehouses.listAccessibleWarehouses).mockResolvedValueOnce({
      items: [
        {
          warehouse: {
            id: W1_ID,
            ownerId: U1_ID,
            name: "Sandbox Warehouse",
            address: null,
            isSandbox: true,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          membership: {
            id: M1_ID,
            isOwner: true,
            grantedRoles: ["system_administrator"],
            activeRole: "warehouse_manager",
          },
        },
        {
          warehouse: {
            id: W2_ID,
            ownerId: U2_ID,
            name: "Invited Hub",
            address: null,
            isSandbox: false,
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          membership: {
            id: M2_ID,
            isOwner: false,
            grantedRoles: ["picker"],
            activeRole: "picker",
          },
        },
      ],
      nextCursor: null,
    });
    expect(await lifecycle.resolvePostLoginLanding(U1_ID, null)).toEqual({
      nextWarehouseId: W2_ID,
    });

    // Non-owner Danger Zone delete is rejected with FORBIDDEN / OWNER_REQUIRED.
    vi.mocked(ports.memberships.findByWarehouseAndUserInTx).mockResolvedValueOnce({
      id: M2_ID,
      warehouseId: W1_ID,
      userId: U2_ID,
      isOwner: false,
      grantedRoles: ["system_administrator"],
      activeRole: "system_administrator",
      roleClampedNoticePending: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const nonOwnerDelete = await lifecycle.deleteWarehouseInDangerZone(U2_ID, W1_ID, {
      confirmationName: "Kyiv Hub",
    });
    expect(nonOwnerDelete.ok).toBe(false);
    if (!nonOwnerDelete.ok) {
      expect(nonOwnerDelete.error.code).toBe("FORBIDDEN");
      expect(nonOwnerDelete.error.details?.reason).toBe(WAREHOUSE_ERROR_REASONS.OWNER_REQUIRED);
    }
  });

  it("runs switchActiveRole transactionally and avoids clearing roleClampedNoticePending on read-only checks (R2-05, R2-10)", async () => {
    const ports = buildPorts();
    const shell = createShellContextUseCases(ports);

    vi.mocked(ports.memberships.findByWarehouseAndUserInTx).mockResolvedValueOnce({
      id: M2_ID,
      warehouseId: W1_ID,
      userId: U2_ID,
      isOwner: false,
      grantedRoles: ["picker", "packer"],
      activeRole: "picker",
      roleClampedNoticePending: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    vi.mocked(ports.memberships.updateActiveRoleInTx).mockResolvedValueOnce(null);
    const racedSwitch = await shell.switchActiveRole(U2_ID, W1_ID, { targetRole: "packer" });
    expect(racedSwitch.ok).toBe(false);
    if (!racedSwitch.ok) {
      expect(racedSwitch.error.code).toBe("FORBIDDEN");
      expect(racedSwitch.error.details?.reason).toBe(WAREHOUSE_ERROR_REASONS.UNGRANTED_ROLE);
    }
    expect(ports.warehouses.lockWarehouseRowForUpdate).toHaveBeenCalled();

    vi.mocked(ports.memberships.findByWarehouseAndUser).mockResolvedValueOnce({
      id: M2_ID,
      warehouseId: W1_ID,
      userId: U2_ID,
      isOwner: false,
      grantedRoles: ["packer"],
      activeRole: "packer",
      roleClampedNoticePending: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const readOnlyContext = await shell.getWarehouseShellContext(U2_ID, W1_ID, {
      consumeClampedNotice: false,
    });
    expect(readOnlyContext.ok).toBe(true);
    if (readOnlyContext.ok) {
      expect(readOnlyContext.value.roleClamped).toBe(true);
    }
    expect(ports.memberships.clearRoleClampedNotice).not.toHaveBeenCalled();
  });

  it("blocks leaveWarehouse with CONFLICT when hasActiveWorkInTx returns true (AC-14d)", async () => {
    const ports = buildPorts({
      activeWorkProvider: {
        ...noopActiveWorkProvider,
        hasActiveWorkInTx: vi.fn(async () => true),
      },
    });
    vi.mocked(ports.memberships.findByWarehouseAndUserInTx).mockResolvedValueOnce({
      id: "mem-1",
      warehouseId: W1_ID,
      userId: U1_ID,
      isOwner: false,
      grantedRoles: ["picker"],
      activeRole: "picker",
      roleClampedNoticePending: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const lifecycle = createWarehouseLifecycleUseCases(ports);
    const result = await lifecycle.leaveWarehouse(U1_ID, W1_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("CONFLICT");
    }
  });
});
