import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import { users } from "@/shared/db/schema";
import { withTransaction } from "@/shared/db/transaction";
import { generateUuidV7 } from "@/shared/ids";
import { hashInvitationToken, InvitationRepository } from "./invitation-repository";
import { MembershipRepository } from "./membership-repository";
import { WarehouseRepository } from "./warehouse-repository";

describe("T8: PostgreSQL 18 row-locked warehouses, memberships, and invitations repositories", () => {
  const warehouseRepository = new WarehouseRepository();
  const membershipRepository = new MembershipRepository();
  const invitationRepository = new InvitationRepository();
  const createdUserIds: string[] = [];

  afterAll(async () => {
    const db = getDatabase();
    for (const userId of createdUserIds) {
      await db.delete(users).where(eq(users.id, userId));
    }
    await closeDatabase();
  });

  async function seedUser(prefix: string): Promise<string> {
    const userId = generateUuidV7();
    const short = userId.slice(-8);
    createdUserIds.push(userId);
    await getDatabase()
      .insert(users)
      .values({
        id: userId,
        email: `${prefix}_${short}@warehouse.ua`,
        emailVerified: false,
        username: `${prefix}_${short}`,
        displayName: `User ${prefix}`,
      });
    return userId;
  }

  it("creates warehouse with owner seat, counts unexpired invites only, redeems atomically, and cascades delete", async () => {
    const ownerId = await seedUser("owner");
    const joinerA = await seedUser("joinera");
    const joinerB = await seedUser("joinerb");

    const created = await withTransaction(async (tx) => {
      await warehouseRepository.lockUserRowForUpdate(tx, ownerId);
      expect(await warehouseRepository.countOwnedCustomWarehouses(tx, ownerId)).toBe(0);
      return warehouseRepository.createWarehouseWithOwnerSeat(tx, {
        ownerId,
        name: "Kyiv Central Hub",
        address: "Kyiv, Ukraine",
        timezone: "Europe/Kyiv",
      });
    });

    const activeTokenHash = hashInvitationToken(`active-${generateUuidV7()}`);
    const expiredTokenHash = hashInvitationToken(`expired-${generateUuidV7()}`);

    await withTransaction(async (tx) => {
      await warehouseRepository.lockWarehouseRowForUpdate(tx, created.warehouse.id);
      await invitationRepository.insertInvitation(tx, {
        warehouseId: created.warehouse.id,
        createdByUserId: ownerId,
        tokenHash: activeTokenHash,
        grantedRoles: ["picker", "packer"],
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });
      await invitationRepository.insertInvitation(tx, {
        warehouseId: created.warehouse.id,
        createdByUserId: ownerId,
        tokenHash: expiredTokenHash,
        grantedRoles: ["receiver"],
        createdAt: new Date(Date.now() - 48 * 60 * 60 * 1000),
        expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
      });

      const unexpired = await invitationRepository.countUnexpiredPending(tx, created.warehouse.id);
      expect(unexpired).toBe(1);
    });

    // Two concurrent atomic redemptions on the same token: exactly one succeeds.
    const [redeemA, redeemB] = await Promise.all([
      withTransaction((tx) => invitationRepository.redeemAtomically(tx, activeTokenHash, joinerA)),
      withTransaction((tx) => invitationRepository.redeemAtomically(tx, activeTokenHash, joinerB)),
    ]);
    const winners = [redeemA, redeemB].filter((row) => row !== null);
    expect(winners).toHaveLength(1);

    // Cascade delete removes warehouse, memberships, invitations and nulls last_visited_warehouse_id.
    await getDatabase()
      .update(users)
      .set({ lastVisitedWarehouseId: created.warehouse.id })
      .where(eq(users.id, ownerId));

    await withTransaction((tx) =>
      warehouseRepository.deleteWarehouseCascade(tx, created.warehouse.id),
    );

    const refreshedOwner = await getDatabase()
      .select({ lastVisitedWarehouseId: users.lastVisitedWarehouseId })
      .from(users)
      .where(eq(users.id, ownerId));
    expect(refreshedOwner[0]?.lastVisitedWarehouseId).toBeNull();

    const remainingMemberships = await membershipRepository.listWarehouseMembers(
      created.warehouse.id,
      { limit: 10 },
    );
    expect(remainingMemberships.items).toHaveLength(0);
  });
});
