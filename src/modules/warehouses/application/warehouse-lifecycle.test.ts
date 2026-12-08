import { describe, expect, it, vi } from "vitest";
import { noopActiveWorkProvider, WAREHOUSE_ERROR_REASONS } from "../domain";
import type { WarehousesPorts } from "./ports";
import { createShellContextUseCases } from "./shell-context";
import { createWarehouseLifecycleUseCases } from "./warehouse-lifecycle";

function buildPorts(overrides: Partial<WarehousesPorts> = {}): WarehousesPorts {
  const warehouse = {
    id: "w1",
    ownerId: "u1",
    name: "Kyiv Hub",
    address: "Kyiv",
    timezone: "Europe/Kyiv",
    isSandbox: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const membership = {
    id: "m1",
    warehouseId: "w1",
    userId: "u1",
    isOwner: true,
    grantedRoles: ["system_administrator"] as const,
    activeRole: "system_administrator" as const,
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

    const created = await lifecycle.createCustomWarehouse("u1", {
      name: "Kyiv Hub",
      address: "Kyiv",
      timezone: "Europe/Kyiv",
    });
    expect(created.ok).toBe(true);

    vi.mocked(ports.warehouses.countOwnedCustomWarehouses).mockResolvedValueOnce(1);
    const blocked = await lifecycle.createCustomWarehouse("u1", {
      name: "Second Hub",
      address: null,
      timezone: "Europe/Kyiv",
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

    const mismatch = await lifecycle.deleteWarehouseInDangerZone("u1", "w1", {
      confirmationName: "kyiv hub",
    });
    expect(mismatch.ok).toBe(false);
    if (!mismatch.ok) {
      expect(mismatch.error.code).toBe("VALIDATION_ERROR");
      expect(mismatch.error.details?.reason).toBe(WAREHOUSE_ERROR_REASONS.DANGER_ZONE_MISMATCH);
    }

    const ownerLeave = await lifecycle.leaveWarehouse("u1", "w1");
    expect(ownerLeave.ok).toBe(false);
    if (!ownerLeave.ok) {
      expect(ownerLeave.error.code).toBe("FORBIDDEN");
      expect(ownerLeave.error.details?.reason).toBe(WAREHOUSE_ERROR_REASONS.OWNER_CANNOT_LEAVE);
    }
  });

  it("clamps revoked active role and surfaces Active Task/Cart Banner on role mismatch", async () => {
    const ports = buildPorts({
      activeWorkProvider: {
        getActiveWorkForMember: vi.fn(async () => ({
          kind: "cart" as const,
          owningRole: "picker" as const,
          summary: "2 items in cart",
          resumePath: "/uk/w/w1/outbound",
        })),
      },
    });
    vi.mocked(ports.memberships.findByWarehouseAndUser).mockResolvedValueOnce({
      id: "m2",
      warehouseId: "w1",
      userId: "u2",
      isOwner: false,
      grantedRoles: ["receiver", "packer"],
      activeRole: "picker",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const shell = createShellContextUseCases(ports);
    const context = await shell.getWarehouseShellContext("u2", "w1");
    expect(context.ok).toBe(true);
    if (context.ok) {
      expect(context.value.activeRole).toBe("receiver");
      expect(context.value.roleClamped).toBe(true);
      expect(context.value.activeWorkBanner?.owningRole).toBe("picker");
    }
  });
});
