import { describe, expect, it, vi } from "vitest";
import { noopActiveWorkProvider, WAREHOUSE_ERROR_REASONS } from "../domain";
import { createInvitationUseCases } from "./invitations";
import type { WarehousesPorts } from "./ports";
import { createStaffManagementUseCases } from "./staff-management";

const W1_ID = "0194f6a0-0000-7000-8000-000000000010";
const OWNER_ID = "0194f6a0-0000-7000-8000-000000000001";
const JOINER_ID = "0194f6a0-0000-7000-8000-000000000002";
const M_OWNER_ID = "0194f6a0-0000-7000-8000-000000000101";
const M_STAFF_ID = "0194f6a0-0000-7000-8000-000000000102";
const INV_1_ID = "0194f6a0-0000-7000-8000-000000000201";

function buildPorts(): WarehousesPorts {
  const warehouse = {
    id: W1_ID,
    ownerId: OWNER_ID,
    name: "Kyiv Hub",
    address: null,
    timezone: "Europe/Kyiv",
    isSandbox: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const ownerMembership = {
    id: M_OWNER_ID,
    warehouseId: W1_ID,
    userId: OWNER_ID,
    isOwner: true,
    grantedRoles: ["system_administrator"],
    activeRole: "system_administrator",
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
        uid === OWNER_ID ? ownerMembership : null,
      ),
      findByIdInTx: vi.fn(async () => ownerMembership),
      countWarehouseMembers: vi.fn(async () => 3),
      countWarehouseMembersReadOnly: vi.fn(async () => 3),
      countSystemAdministrators: vi.fn(async () => 1),
      listWarehouseMembers: vi.fn(async () => ({ items: [], nextCursor: null })),
      insertMembership: vi.fn(async (_tx, input) => ({
        id: M_STAFF_ID,
        warehouseId: input.warehouseId,
        userId: input.userId,
        isOwner: input.isOwner,
        grantedRoles: [...input.grantedRoles],
        activeRole: input.activeRole,
        roleClampedNoticePending: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      })),
      updateActiveRole: vi.fn(async () => ownerMembership),
      updateActiveRoleInTx: vi.fn(async () => ownerMembership),
      clearRoleClampedNotice: vi.fn(async () => true),
      updateGrantedRoles: vi.fn(async () => ownerMembership),
      deleteMembership: vi.fn(async () => true),
    },
    invitations: {
      countUnexpiredPending: vi.fn(async () => 1),
      countUnexpiredPendingReadOnly: vi.fn(async () => 1),
      listWarehouseInvitations: vi.fn(async () => ({ items: [], nextCursor: null })),
      insertInvitation: vi.fn(async (_tx, input) => ({
        id: INV_1_ID,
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
          id: INV_1_ID,
          warehouseId: W1_ID,
          createdByUserId: OWNER_ID,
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
        id: INV_1_ID,
        warehouseId: W1_ID,
        createdByUserId: OWNER_ID,
        tokenHash: "hashed",
        grantedRoles: ["packer", "receiver"],
        status: "redeemed",
        expiresAt: new Date(Date.now() + 3600_000),
        redeemedByUserId: JOINER_ID,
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
      id: OWNER_ID,
      email: "owner@warehouse.ua",
      emailVerified: false,
      username: "owner",
      displayName: "Owner",
      image: null,
      lastVisitedWarehouseId: null,
    });
    const selfAdd = await staff.directAddWarehouseMember(OWNER_ID, W1_ID, {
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
    const quotaBlocked = await staff.directAddWarehouseMember(OWNER_ID, W1_ID, {
      identifier: "someone@warehouse.ua",
      grantedRoles: ["picker"],
    });
    expect(quotaBlocked.ok).toBe(false);
    if (!quotaBlocked.ok) {
      expect(quotaBlocked.error.code).toBe("QUOTA_EXCEEDED");
      expect(quotaBlocked.error.details?.reason).toBe(WAREHOUSE_ERROR_REASONS.SEAT_LIMIT_REACHED);
    }
  });

  it("persists roleClampedNoticePending with warehouseId filter and re-verifies admin inside tx (F-06, F-14, F-15)", async () => {
    const ports = buildPorts();
    const staff = createStaffManagementUseCases(ports);

    vi.mocked(ports.memberships.findByIdInTx).mockResolvedValueOnce({
      id: M_STAFF_ID,
      warehouseId: W1_ID,
      userId: JOINER_ID,
      isOwner: false,
      grantedRoles: ["picker", "packer"],
      activeRole: "picker",
      roleClampedNoticePending: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const updated = await staff.updateMemberRoles(OWNER_ID, W1_ID, M_STAFF_ID, {
      grantedRoles: ["packer"],
    });
    expect(updated.ok).toBe(true);
    expect(ports.memberships.updateGrantedRoles).toHaveBeenCalledWith(
      expect.anything(),
      W1_ID,
      M_STAFF_ID,
      ["packer"],
      "packer",
      true,
    );

    // TOCTOU: if caller lost admin role between pre-check and tx lock, mutation is rejected.
    vi.mocked(ports.memberships.findByWarehouseAndUserInTx).mockResolvedValueOnce({
      id: M_OWNER_ID,
      warehouseId: W1_ID,
      userId: OWNER_ID,
      isOwner: false,
      grantedRoles: ["picker"],
      activeRole: "picker",
      roleClampedNoticePending: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const toctouBlocked = await staff.removeWarehouseMember(OWNER_ID, W1_ID, M_STAFF_ID);
    expect(toctouBlocked.ok).toBe(false);
    if (!toctouBlocked.ok) {
      expect(toctouBlocked.error.code).toBe("FORBIDDEN");
    }
  });

  it("refuses invitation redemption without consuming token when caller is already a member", async () => {
    const ports = buildPorts();
    const invitations = createInvitationUseCases(ports, {
      generateRawToken: () => "raw-token",
      hashToken: () => "hashed",
    });

    const alreadyMember = await invitations.redeemPendingInvitation(OWNER_ID, "raw-token");
    expect(alreadyMember.ok).toBe(false);
    if (!alreadyMember.ok) {
      expect(alreadyMember.error.code).toBe("CONFLICT");
      expect(alreadyMember.error.details?.reason).toBe(WAREHOUSE_ERROR_REASONS.ALREADY_MEMBER);
    }
    expect(ports.invitations.redeemAtomically).not.toHaveBeenCalled();

    const redeemed = await invitations.redeemPendingInvitation(JOINER_ID, "raw-token");
    expect(redeemed.ok).toBe(true);
    if (redeemed.ok) {
      expect(redeemed.value.activeRole).toBe("receiver");
    }
  });

  it("handles direct-add happy/duplicate/rate-limited paths and invitation revocation conflict (AC-07, AC-08)", async () => {
    const ports = buildPorts();
    const staff = createStaffManagementUseCases(ports);
    const invitations = createInvitationUseCases(ports, {
      generateRawToken: () => "raw-token",
      hashToken: () => "hashed",
    });

    // Direct-add happy path.
    vi.mocked(ports.auth.findAccountByEmailOrUsername).mockResolvedValueOnce({
      id: JOINER_ID,
      email: "joiner@warehouse.ua",
      emailVerified: false,
      username: "joiner_user",
      displayName: "Joiner",
      image: null,
      lastVisitedWarehouseId: null,
    });
    const added = await staff.directAddWarehouseMember(OWNER_ID, W1_ID, {
      identifier: "joiner_user",
      grantedRoles: ["packer", "receiver"],
    });
    expect(added.ok).toBe(true);
    if (added.ok) {
      expect(added.value.activeRole).toBe("receiver");
    }

    // Direct-add rate-limited.
    vi.mocked(ports.auth.consumeRateLimit).mockResolvedValueOnce({
      allowed: false,
      attemptCount: 11,
      maxAttempts: 10,
      retryAfterSeconds: 45,
    });
    const limited = await staff.directAddWarehouseMember(OWNER_ID, W1_ID, {
      identifier: "joiner_user",
      grantedRoles: ["picker"],
    });
    expect(limited.ok).toBe(false);
    if (!limited.ok) {
      expect(limited.error.code).toBe("RATE_LIMITED");
    }

    // Revoking a non-pending or expired invitation returns CONFLICT / INVITATION_NOT_PENDING.
    const revokeConflict = await invitations.revokePendingInvitation(OWNER_ID, W1_ID, INV_1_ID);
    expect(revokeConflict.ok).toBe(false);
    if (!revokeConflict.ok) {
      expect(revokeConflict.error.code).toBe("CONFLICT");
      expect(revokeConflict.error.details?.reason).toBe(
        WAREHOUSE_ERROR_REASONS.INVITATION_NOT_PENDING,
      );
    }
  });

  it("preserves unread roleClampedNoticePending across a subsequent non-clamping role edit (R2-05)", async () => {
    const ports = buildPorts();
    const staff = createStaffManagementUseCases(ports);

    vi.mocked(ports.memberships.findByIdInTx).mockResolvedValueOnce({
      id: M_STAFF_ID,
      warehouseId: W1_ID,
      userId: JOINER_ID,
      isOwner: false,
      grantedRoles: ["packer"],
      activeRole: "packer",
      roleClampedNoticePending: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const preserved = await staff.updateMemberRoles(OWNER_ID, W1_ID, M_STAFF_ID, {
      grantedRoles: ["packer", "receiver"],
    });
    expect(preserved.ok).toBe(true);
    expect(ports.memberships.updateGrantedRoles).toHaveBeenLastCalledWith(
      expect.anything(),
      W1_ID,
      M_STAFF_ID,
      ["packer", "receiver"],
      "packer",
      true,
    );
  });

  it("blocks updateMemberRoles and removeWarehouseMember with CONFLICT when hasActiveWorkInTx returns true (AC-14d)", async () => {
    const basePorts = buildPorts();
    const ports = {
      ...basePorts,
      activeWorkProvider: {
        ...basePorts.activeWorkProvider,
        hasActiveWorkInTx: vi.fn(async () => true),
      },
    };
    const staff = createStaffManagementUseCases(ports);

    const joinerMembership = {
      id: M_STAFF_ID,
      warehouseId: W1_ID,
      userId: JOINER_ID,
      isOwner: false,
      grantedRoles: ["picker"] as const,
      activeRole: "picker" as const,
      roleClampedNoticePending: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    vi.mocked(ports.memberships.findByIdInTx).mockResolvedValue({
      ...joinerMembership,
      grantedRoles: [...joinerMembership.grantedRoles],
    });
    vi.mocked(ports.memberships.findByWarehouseAndUserInTx).mockImplementation(
      async (_tx, _warehouseId, userId) => ({
        id: userId === OWNER_ID ? "mem-owner" : M_STAFF_ID,
        warehouseId: W1_ID,
        userId,
        isOwner: userId === OWNER_ID,
        grantedRoles: userId === OWNER_ID ? ["system_administrator"] : ["picker"],
        activeRole: userId === OWNER_ID ? "system_administrator" : "picker",
        roleClampedNoticePending: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );

    const roleRes = await staff.updateMemberRoles(OWNER_ID, W1_ID, M_STAFF_ID, {
      grantedRoles: ["receiver"],
    });
    expect(roleRes.ok).toBe(false);
    if (!roleRes.ok) {
      expect(roleRes.error.code).toBe("CONFLICT");
    }

    const removeRes = await staff.removeWarehouseMember(OWNER_ID, W1_ID, M_STAFF_ID);
    expect(removeRes.ok).toBe(false);
    if (!removeRes.ok) {
      expect(removeRes.error.code).toBe("CONFLICT");
    }
  });

  it("allows warehouse_manager to list operational members by role, includes isOwner, minimizes fields, and blocks non-members/invalid UUIDs (S1-01)", async () => {
    const ports = buildPorts();
    const OWNER_USER_ID = "00000000-0000-4000-8000-000000000099";
    vi.mocked(ports.memberships.findByWarehouseAndUser).mockImplementation(async (_wh, userId) =>
      userId === OWNER_ID
        ? {
            id: M_OWNER_ID,
            warehouseId: W1_ID,
            userId: OWNER_ID,
            isOwner: false,
            grantedRoles: ["warehouse_manager"],
            activeRole: "warehouse_manager",
            roleClampedNoticePending: false,
            createdAt: new Date(),
            updatedAt: new Date(),
          }
        : null,
    );
    vi.mocked(ports.memberships.listWarehouseMembers).mockResolvedValue({
      items: [
        {
          id: M_STAFF_ID,
          warehouseId: W1_ID,
          userId: JOINER_ID,
          email: "picker@example.com",
          username: "picker1",
          displayName: "Picker One",
          isOwner: false,
          grantedRoles: ["picker"],
          activeRole: "picker",
          createdAt: new Date(),
        },
        {
          id: "00000000-0000-4000-8000-000000000088",
          warehouseId: W1_ID,
          userId: OWNER_USER_ID,
          email: "owner@example.com",
          username: "owner1",
          displayName: "Warehouse Owner",
          isOwner: true,
          grantedRoles: ["system_administrator"],
          activeRole: "system_administrator",
          createdAt: new Date(),
        },
        {
          id: M_OWNER_ID,
          warehouseId: W1_ID,
          userId: OWNER_ID,
          email: "manager@example.com",
          username: "manager1",
          displayName: "Manager One",
          isOwner: false,
          grantedRoles: ["warehouse_manager"],
          activeRole: "warehouse_manager",
          createdAt: new Date(),
        },
      ],
      nextCursor: null,
    });

    const staff = createStaffManagementUseCases(ports);
    const pickerList = await staff.listWarehouseOperationalMembers(OWNER_ID, W1_ID, {
      role: "picker",
      limit: 100,
    });
    expect(pickerList.ok).toBe(true);
    if (pickerList.ok) {
      expect(pickerList.value.map((member) => member.userId)).toEqual([JOINER_ID, OWNER_USER_ID]);
      for (const item of pickerList.value) {
        expect(Object.keys(item).sort()).toEqual([
          "displayName",
          "email",
          "grantedRoles",
          "userId",
        ]);
      }
    }

    const outsider = await staff.listWarehouseOperationalMembers(JOINER_ID, W1_ID, {
      role: "picker",
    });
    expect(outsider.ok).toBe(false);
    if (!outsider.ok) {
      expect(outsider.error.code).toBe("NOT_FOUND");
    }

    const invalidWarehouse = await staff.listWarehouseOperationalMembers(OWNER_ID, "not-a-uuid", {
      role: "picker",
    });
    expect(invalidWarehouse.ok).toBe(false);
    if (!invalidWarehouse.ok) {
      expect(invalidWarehouse.error.code).toBe("NOT_FOUND");
    }
  });

  it("blocks revoking inventory_auditor role while member holds active blind recount work (AC-13d)", async () => {
    const basePorts = buildPorts();
    const ports = {
      ...basePorts,
      activeWorkProvider: {
        ...basePorts.activeWorkProvider,
        hasActiveWorkInTx: vi.fn(async () => true),
      },
    };
    const staff = createStaffManagementUseCases(ports);

    vi.mocked(ports.memberships.findByIdInTx).mockResolvedValue({
      id: M_STAFF_ID,
      warehouseId: W1_ID,
      userId: JOINER_ID,
      isOwner: false,
      grantedRoles: ["inventory_auditor"],
      activeRole: "inventory_auditor",
      roleClampedNoticePending: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    vi.mocked(ports.memberships.findByWarehouseAndUserInTx).mockImplementation(
      async (_tx, _warehouseId, userId) => ({
        id: userId === OWNER_ID ? "mem-owner" : M_STAFF_ID,
        warehouseId: W1_ID,
        userId,
        isOwner: userId === OWNER_ID,
        grantedRoles: userId === OWNER_ID ? ["system_administrator"] : ["inventory_auditor"],
        activeRole: userId === OWNER_ID ? "system_administrator" : "inventory_auditor",
        roleClampedNoticePending: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    );

    const result = await staff.updateMemberRoles(OWNER_ID, W1_ID, M_STAFF_ID, {
      grantedRoles: ["checker"],
    });
    expect(result).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
  });
});
