import "dotenv/config";
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import { users, warehouseInvitations } from "@/shared/db/schema";
import { generateUuidV7 } from "@/shared/ids";
import {
  createCustomWarehouse,
  createPendingInvitation,
  deleteWarehouseInDangerZone,
  directAddWarehouseMember,
  getWarehouseShellContext,
  inspectPendingInvitation,
  leaveWarehouse,
  listWarehouseMembers,
  redeemPendingInvitation,
  removeWarehouseMember,
  revokePendingInvitation,
  switchActiveRole,
  updateMemberRoles,
  WAREHOUSE_ERROR_REASONS,
} from "./service";

describe("T16: warehouses PostgreSQL 18 concurrency, quota, and lifecycle integration suite", () => {
  const createdUserIds: string[] = [];

  afterAll(async () => {
    const db = getDatabase();
    for (const userId of createdUserIds) {
      await db.delete(users).where(eq(users.id, userId));
    }
    await closeDatabase();
  });

  async function seedUser(prefix: string): Promise<string> {
    const id = generateUuidV7();
    const short = id.slice(-8);
    createdUserIds.push(id);
    await getDatabase()
      .insert(users)
      .values({
        id,
        email: `${prefix}_${short}@example.test`,
        emailVerified: false,
        username: `${prefix}_${short}`,
        displayName: `Test ${prefix}`,
      });
    return id;
  }

  it("proves 0 quota overcommits across 5 concurrent createCustomWarehouse calls", async () => {
    const ownerId = await seedUser("raceowner");

    const results = await Promise.all(
      Array.from({ length: 5 }, (_, index) =>
        createCustomWarehouse(ownerId, {
          name: `Concurrent Hub ${index + 1}`,
          timezone: "Europe/Kyiv",
        }),
      ),
    );

    const successes = results.filter((r) => r.ok);
    const quotaErrors = results.filter(
      (r) =>
        !r.ok &&
        r.error.code === "QUOTA_EXCEEDED" &&
        r.error.details?.reason === WAREHOUSE_ERROR_REASONS.OWNED_WAREHOUSE_LIMIT_REACHED,
    );

    expect(successes).toHaveLength(1);
    expect(quotaErrors).toHaveLength(4);

    // Cleanup warehouse via verbatim Danger Zone delete and confirm quota immediately releases.
    const warehouse = successes[0]?.ok ? successes[0].value : null;
    expect(warehouse).not.toBeNull();
    if (warehouse) {
      const deleted = await deleteWarehouseInDangerZone(ownerId, warehouse.id, {
        confirmationName: warehouse.name,
      });
      expect(deleted.ok).toBe(true);

      const recreated = await createCustomWarehouse(ownerId, {
        name: "Recreated Hub",
        timezone: "Europe/Kyiv",
      });
      expect(recreated.ok).toBe(true);
      if (recreated.ok) {
        await deleteWarehouseInDangerZone(ownerId, recreated.value.id, {
          confirmationName: recreated.value.name,
        });
      }
    }
  });

  it("proves 0 Seat overcommits at 4/5 and 0 duplicate redemptions across 5 concurrent invite races", async () => {
    const ownerId = await seedUser("seatowner");
    const joiners = await Promise.all([
      seedUser("j1"),
      seedUser("j2"),
      seedUser("j3"),
      seedUser("j4"),
      seedUser("j5"),
    ]);

    const created = await createCustomWarehouse(ownerId, {
      name: "Seat Race Hub",
      timezone: "Europe/Kyiv",
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const warehouseId = created.value.id;

    // Owner occupies Seat #1. Create 3 invites -> 4/5 Seats occupied.
    const invite1 = await createPendingInvitation(ownerId, warehouseId, {
      grantedRoles: ["picker", "packer"],
    });
    const invite2 = await createPendingInvitation(ownerId, warehouseId, {
      grantedRoles: ["receiver"],
    });
    const invite3 = await createPendingInvitation(ownerId, warehouseId, {
      grantedRoles: ["loader"],
    });
    expect(invite1.ok && invite2.ok && invite3.ok).toBe(true);

    // 5 concurrent invitation creations at 4/5 Seats: exactly 1 succeeds, 4 hit QUOTA_EXCEEDED.
    const fifthSlotRace = await Promise.all(
      Array.from({ length: 5 }, () =>
        createPendingInvitation(ownerId, warehouseId, { grantedRoles: ["checker"] }),
      ),
    );
    expect(fifthSlotRace.filter((r) => r.ok)).toHaveLength(1);
    expect(fifthSlotRace.filter((r) => !r.ok && r.error.code === "QUOTA_EXCEEDED")).toHaveLength(4);

    // Owner attempting to redeem invite1 returns already_member WITHOUT consuming token.
    if (invite1.ok) {
      const ownerRedeem = await redeemPendingInvitation(ownerId, invite1.value.rawToken);
      expect(ownerRedeem.ok).toBe(false);
      if (!ownerRedeem.ok) {
        expect(ownerRedeem.error.code).toBe("CONFLICT");
        expect(ownerRedeem.error.details?.reason).toBe(WAREHOUSE_ERROR_REASONS.ALREADY_MEMBER);
      }

      // 5 concurrent distinct users racing to redeem invite1: exactly 1 succeeds, 4 fail.
      const redeemRace = await Promise.all(
        joiners.map((uid) => redeemPendingInvitation(uid, invite1.value.rawToken)),
      );
      const winners = redeemRace.filter((r) => r.ok);
      expect(winners).toHaveLength(1);
      expect(redeemRace.filter((r) => !r.ok)).toHaveLength(4);

      const winnerMembership = winners[0]?.ok ? winners[0].value : null;
      if (winnerMembership) {
        // Active-role clamping when picker is revoked leaving packer; one-shot roleClamped flag fires once (F-06, AC-09).
        const updated = await updateMemberRoles(ownerId, warehouseId, winnerMembership.id, {
          grantedRoles: ["packer"],
        });
        expect(updated.ok).toBe(true);
        const firstCtx = await getWarehouseShellContext(winnerMembership.userId, warehouseId);
        expect(firstCtx.ok).toBe(true);
        if (firstCtx.ok) {
          expect(firstCtx.value.activeRole).toBe("packer");
          expect(firstCtx.value.roleClamped).toBe(true);
        }
        const secondCtx = await getWarehouseShellContext(winnerMembership.userId, warehouseId);
        expect(secondCtx.ok).toBe(true);
        if (secondCtx.ok) {
          expect(secondCtx.value.roleClamped).toBe(false);
        }

        // Invited-only member can still create their own 1st Custom Warehouse (AC-06).
        const ownWarehouse = await createCustomWarehouse(winnerMembership.userId, {
          name: "Joiner Own Hub",
          timezone: "Europe/Kyiv",
        });
        expect(ownWarehouse.ok).toBe(true);
        if (ownWarehouse.ok) {
          await deleteWarehouseInDangerZone(winnerMembership.userId, ownWarehouse.value.id, {
            confirmationName: "Joiner Own Hub",
          });
        }

        // Switching to ungranted role is denied (AC-10).
        const ungrantedSwitch = await switchActiveRole(winnerMembership.userId, warehouseId, {
          targetRole: "system_administrator",
        });
        expect(ungrantedSwitch.ok).toBe(false);
        if (!ungrantedSwitch.ok) {
          expect(ungrantedSwitch.error.code).toBe("FORBIDDEN");
        }

        // Invited non-owner can leave warehouse cleanly and immediately frees Seat (AC-14).
        const left = await leaveWarehouse(winnerMembership.userId, warehouseId);
        expect(left.ok).toBe(true);

        // Freed Seat allows a new direct-add + duplicate check + removal (AC-07).
        const directTargetId = await seedUser("directuser");
        const directTargetRow = await getDatabase()
          .select({ username: users.username })
          .from(users)
          .where(eq(users.id, directTargetId))
          .limit(1);
        const directUsername = directTargetRow[0]?.username ?? "";

        const directAdded = await directAddWarehouseMember(ownerId, warehouseId, {
          identifier: directUsername,
          grantedRoles: ["checker"],
        });
        expect(directAdded.ok).toBe(true);

        const duplicateAdd = await directAddWarehouseMember(ownerId, warehouseId, {
          identifier: directUsername,
          grantedRoles: ["checker"],
        });
        expect(duplicateAdd.ok).toBe(false);
        if (!duplicateAdd.ok) {
          expect([
            WAREHOUSE_ERROR_REASONS.ALREADY_MEMBER,
            WAREHOUSE_ERROR_REASONS.SEAT_LIMIT_REACHED,
          ]).toContain(duplicateAdd.error.details?.reason);
        }

        if (directAdded.ok) {
          const removed = await removeWarehouseMember(ownerId, warehouseId, directAdded.value.id);
          expect(removed.ok).toBe(true);
        }
      }
    }

    // Revoking an unexpired pending invitation frees its Seat and blocks redemption (AC-07, AC-08).
    if (invite2.ok) {
      const revoked = await revokePendingInvitation(
        ownerId,
        warehouseId,
        invite2.value.invitation.id,
      );
      expect(revoked.ok).toBe(true);
      const redeemRevoked = await redeemPendingInvitation(
        joiners[0] ?? ownerId,
        invite2.value.rawToken,
      );
      expect(redeemRevoked.ok).toBe(false);
      if (!redeemRevoked.ok) {
        expect(redeemRevoked.error.details?.reason).toBe(
          WAREHOUSE_ERROR_REASONS.INVITATION_INVALID,
        );
      }
    }

    await deleteWarehouseInDangerZone(ownerId, warehouseId, {
      confirmationName: "Seat Race Hub",
    });
  });

  it("enforces expired-invite rejection, staff guards, cross-tenant denial, and per-warehouse active-role isolation (AC-08, AC-09, AC-10)", async () => {
    const ownerA = await seedUser("ownerA");
    const ownerB = await seedUser("ownerB");
    const staffUser = await seedUser("staffU");
    const outsider = await seedUser("outU");

    const whA = await createCustomWarehouse(ownerA, { name: "Alpha Hub", timezone: "Europe/Kyiv" });
    const whB = await createCustomWarehouse(ownerB, { name: "Beta Hub", timezone: "Europe/Kyiv" });
    expect(whA.ok && whB.ok).toBe(true);
    if (!whA.ok || !whB.ok) return;

    const db = getDatabase();
    const staffRow = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, staffUser))
      .limit(1);
    const staffUsername = staffRow[0]?.username ?? "";

    // Expired invitation rejection on inspect + redeem (AC-08).
    const expiredInvite = await createPendingInvitation(ownerA, whA.value.id, {
      grantedRoles: ["picker"],
    });
    expect(expiredInvite.ok).toBe(true);
    if (expiredInvite.ok) {
      await db
        .update(warehouseInvitations)
        .set({
          createdAt: sql`NOW() - INTERVAL '2 hours'`,
          expiresAt: sql`NOW() - INTERVAL '1 hour'`,
        })
        .where(eq(warehouseInvitations.id, expiredInvite.value.invitation.id));

      const inspected = await inspectPendingInvitation(expiredInvite.value.rawToken, outsider);
      expect(inspected.ok).toBe(false);
      if (!inspected.ok) {
        expect(inspected.error.code).toBe("NOT_FOUND");
        expect(inspected.error.details?.reason).toBe(WAREHOUSE_ERROR_REASONS.INVITATION_INVALID);
      }
      const redeemed = await redeemPendingInvitation(outsider, expiredInvite.value.rawToken);
      expect(redeemed.ok).toBe(false);
      if (!redeemed.ok) {
        expect(redeemed.error.details?.reason).toBe(WAREHOUSE_ERROR_REASONS.INVITATION_INVALID);
      }
    }

    // Add staffUser to both Alpha Hub and Beta Hub with distinct role sets.
    const addedA = await directAddWarehouseMember(ownerA, whA.value.id, {
      identifier: staffUsername,
      grantedRoles: ["picker", "packer"],
    });
    const addedB = await directAddWarehouseMember(ownerB, whB.value.id, {
      identifier: staffUsername,
      grantedRoles: ["receiver", "checker"],
    });
    expect(addedA.ok && addedB.ok).toBe(true);
    if (!addedA.ok || !addedB.ok) return;

    // Per-(user, warehouse) activeRole isolation (AC-10).
    const switchA = await switchActiveRole(staffUser, whA.value.id, { targetRole: "packer" });
    const switchB = await switchActiveRole(staffUser, whB.value.id, { targetRole: "checker" });
    expect(switchA.ok && switchB.ok).toBe(true);
    const ctxA = await getWarehouseShellContext(staffUser, whA.value.id, {
      consumeClampedNotice: false,
    });
    const ctxB = await getWarehouseShellContext(staffUser, whB.value.id, {
      consumeClampedNotice: false,
    });
    expect(ctxA.ok && ctxB.ok).toBe(true);
    if (ctxA.ok && ctxB.ok) {
      expect(ctxA.value.activeRole).toBe("packer");
      expect(ctxB.value.activeRole).toBe("checker");
    }

    // Cross-tenant denial returns NOT_FOUND (AC-10).
    const outsiderCtx = await getWarehouseShellContext(outsider, whA.value.id);
    expect(outsiderCtx.ok).toBe(false);
    if (!outsiderCtx.ok) {
      expect(outsiderCtx.error.code).toBe("NOT_FOUND");
    }

    // Staff management guards: non-admin denied, owner protected, zero-roles rejected (AC-09).
    const nonAdminEdit = await updateMemberRoles(staffUser, whA.value.id, addedA.value.id, {
      grantedRoles: ["picker"],
    });
    expect(nonAdminEdit.ok).toBe(false);
    if (!nonAdminEdit.ok) {
      expect(nonAdminEdit.error.code).toBe("FORBIDDEN");
    }

    const membersA = await listWarehouseMembers(ownerA, whA.value.id);
    expect(membersA.ok).toBe(true);
    const ownerSeat = membersA.ok ? membersA.value.items.find((m) => m.isOwner) : undefined;
    if (ownerSeat) {
      const editOwner = await updateMemberRoles(ownerA, whA.value.id, ownerSeat.id, {
        grantedRoles: ["picker"],
      });
      expect(editOwner.ok).toBe(false);
      if (!editOwner.ok) {
        expect(editOwner.error.details?.reason).toBe(WAREHOUSE_ERROR_REASONS.CANNOT_EDIT_OWNER);
      }

      const removeOwner = await removeWarehouseMember(ownerA, whA.value.id, ownerSeat.id);
      expect(removeOwner.ok).toBe(false);
      if (!removeOwner.ok) {
        expect(removeOwner.error.details?.reason).toBe(WAREHOUSE_ERROR_REASONS.CANNOT_REMOVE_OWNER);
      }
    }

    const zeroRoles = await updateMemberRoles(ownerA, whA.value.id, addedA.value.id, {
      grantedRoles: [],
    });
    expect(zeroRoles.ok).toBe(false);
    if (!zeroRoles.ok) {
      expect(zeroRoles.error.code).toBe("VALIDATION_ERROR");
    }

    await deleteWarehouseInDangerZone(ownerA, whA.value.id, { confirmationName: "Alpha Hub" });
    await deleteWarehouseInDangerZone(ownerB, whB.value.id, { confirmationName: "Beta Hub" });
  });
});
