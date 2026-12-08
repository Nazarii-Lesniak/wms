import { describe, expect, it, vi } from "vitest";
import { noopActiveWorkProvider, WAREHOUSE_ERROR_REASONS } from "../domain";
import { createInvitationUseCases } from "./invitations";
import type { WarehousesPorts } from "./ports";
import { createStaffManagementUseCases } from "./staff-management";

function buildPorts(): WarehousesPorts {
  const warehouse = {
    id: "w1",
    ownerId: "owner-1",
    name: "Kyiv Hub",
    address: null,
    timezone: "Europe/Kyiv",
    isSandbox: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const ownerMembership = {
    id: "m-owner",
    warehouseId: "w1",
    userId: "owner-1",
    isOwner: true,
    grantedRoles: ["system_administrator"],
    activeRole: "system_administrator",
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  return {
    runInTransaction: async <T>(work: (tx: unknown) => Promise<T>) => work({}),
    warehouses: {
      lockUserRowForUpdate: vi.fn(async () => undefined),
      lockWarehouseRowForUpdate: vi.fn(async () => warehouse),
      findById: vi.fn(async () => warehouse),
      countOwnedCustomWarehouses: vi.fn(async () => 1),
      countOwnedCustomWarehousesReadOnly: vi.fn(async () => 1),
      listAccessibleWarehouses: vi.fn(async () => ({ items: [], nextCursor: null })),
      createWarehouseWithOwnerSeat: vi.fn(),
      updateWarehouseMetadata: vi.fn(async () => warehouse),
      deleteWarehouseCascade: vi.fn(async () => true),
    },
    memberships: {
      findByWarehouseAndUser: vi.fn(async () => ownerMembership),
      findByWarehouseAndUserInTx: vi.fn(async (_tx, _w, uid) =>
        uid === "owner-1" ? ownerMembership : null,
      ),
      findByIdInTx: vi.fn(async () => ownerMembership),
      countWarehouseMembers: vi.fn(async () => 3),
      countWarehouseMembersReadOnly: vi.fn(async () => 3),
      countSystemAdministrators: vi.fn(async () => 1),
      listWarehouseMembers: vi.fn(async () => ({ items: [], nextCursor: null })),
      insertMembership: vi.fn(async (_tx, input) => ({
        id: "m-new",
        warehouseId: input.warehouseId,
        userId: input.userId,
        isOwner: input.isOwner,
        grantedRoles: [...input.grantedRoles],
        activeRole: input.activeRole,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
      updateActiveRole: vi.fn(async () => ownerMembership),
      updateGrantedRoles: vi.fn(async () => ownerMembership),
      deleteMembership: vi.fn(async () => true),
    },
    invitations: {
      countUnexpiredPending: vi.fn(async () => 1),
      countUnexpiredPendingReadOnly: vi.fn(async () => 1),
      listWarehouseInvitations: vi.fn(async () => ({ items: [], nextCursor: null })),
      insertInvitation: vi.fn(async (_tx, input) => ({
        id: "inv-1",
        warehouseId: input.warehouseId,
        createdByUserId: input.createdByUserId,
        tokenHash: input.tokenHash,
        grantedRoles: [...input.grantedRoles],
        status: "pending",
        expiresAt: input.expiresAt,
        redeemedByUserId: null,
        redeemedAt: null,
        revokedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
      findByTokenHash: vi.fn(async () => ({
        warehouseName: "Kyiv Hub",
        invitation: {
          id: "inv-1",
          warehouseId: "w1",
          createdByUserId: "owner-1",
          tokenHash: "hashed",
          grantedRoles: ["packer", "receiver"],
          status: "pending",
          expiresAt: new Date(Date.now() + 3600_000),
          redeemedByUserId: null,
          redeemedAt: null,
          revokedAt: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      })),
      redeemAtomically: vi.fn(async () => ({
        id: "inv-1",
        warehouseId: "w1",
        createdByUserId: "owner-1",
        tokenHash: "hashed",
        grantedRoles: ["packer", "receiver"],
        status: "redeemed",
        expiresAt: new Date(Date.now() + 3600_000),
        redeemedByUserId: "joiner-1",
        redeemedAt: new Date(),
        revokedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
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
  };
}

describe("T10: staff management and invitations use cases", () => {
  it("enforces 5-Seat cap and returns uniform direct-add error for missing or self identifier", async () => {
    const ports = buildPorts();
    const staff = createStaffManagementUseCases(ports);

    // Self direct-add returns uniform NOT_FOUND (warehouses.direct_add_unavailable).
    vi.mocked(ports.auth.findAccountByEmailOrUsername).mockResolvedValueOnce({
      id: "owner-1",
      email: "owner@warehouse.ua",
      emailVerified: false,
      username: "owner",
      displayName: "Owner",
      image: null,
      lastVisitedWarehouseId: null,
    });
    const selfAdd = await staff.directAddWarehouseMember("owner-1", "w1", {
      identifier: "owner@warehouse.ua",
      grantedRoles: ["picker"],
    });
    expect(selfAdd.ok).toBe(false);
    if (!selfAdd.ok) {
      expect(selfAdd.error.code).toBe("NOT_FOUND");
      expect(selfAdd.error.details?.reason).toBe("warehouses.direct_add_unavailable");
    }

    // 5-Seat cap (3 members + 2 unexpired pending invites = 5) blocks direct-add.
    vi.mocked(ports.invitations.countUnexpiredPending).mockResolvedValueOnce(2);
    const quotaBlocked = await staff.directAddWarehouseMember("owner-1", "w1", {
      identifier: "someone@warehouse.ua",
      grantedRoles: ["picker"],
    });
    expect(quotaBlocked.ok).toBe(false);
    if (!quotaBlocked.ok) {
      expect(quotaBlocked.error.code).toBe("QUOTA_EXCEEDED");
      expect(quotaBlocked.error.details?.reason).toBe(WAREHOUSE_ERROR_REASONS.SEAT_LIMIT_REACHED);
    }
  });

  it("refuses invitation redemption without consuming token when caller is already a member", async () => {
    const ports = buildPorts();
    const invitations = createInvitationUseCases(ports, {
      generateRawToken: () => "raw-token",
      hashToken: () => "hashed",
    });

    const alreadyMember = await invitations.redeemPendingInvitation("owner-1", "raw-token");
    expect(alreadyMember.ok).toBe(false);
    if (!alreadyMember.ok) {
      expect(alreadyMember.error.code).toBe("CONFLICT");
      expect(alreadyMember.error.details?.reason).toBe(WAREHOUSE_ERROR_REASONS.ALREADY_MEMBER);
    }
    expect(ports.invitations.redeemAtomically).not.toHaveBeenCalled();

    const redeemed = await invitations.redeemPendingInvitation("joiner-1", "raw-token");
    expect(redeemed.ok).toBe(true);
    if (redeemed.ok) {
      expect(redeemed.value.activeRole).toBe("receiver");
    }
  });
});
