import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import { accounts, authRateLimits, users } from "@/shared/db/schema";
import { generateUuidV7 } from "@/shared/ids";
import { AuthRateLimitRepository, hashRateLimitKey } from "./rate-limit-repository";
import { AuthUserRepository } from "./user-repository";

describe("T6: PostgreSQL 18 AuthRateLimitRepository and AuthUserRepository integration", () => {
  const rateLimitRepository = new AuthRateLimitRepository();
  const userRepository = new AuthUserRepository();
  const createdUserIds: string[] = [];

  afterAll(async () => {
    const db = getDatabase();
    for (const userId of createdUserIds) {
      await db.delete(users).where(eq(users.id, userId));
    }
    await closeDatabase();
  });

  it("atomically increments concurrent rate-limit attempts and purges expired rows", async () => {
    const uniqueKey = `t6-race-${generateUuidV7()}`;
    const keyHash = hashRateLimitKey("direct_add_user", uniqueKey);
    const db = getDatabase();

    // Insert an already-expired bucket to verify opportunistic cleanup on write.
    const expiredStart = new Date(Date.now() - 120_000);
    const expiredEnd = new Date(Date.now() - 60_000);
    await db.insert(authRateLimits).values({
      scope: "direct_add_user",
      keyHash,
      windowStart: expiredStart,
      attemptCount: 1,
      expiresAt: expiredEnd,
    });

    const results = await Promise.all(
      Array.from({ length: 12 }, () =>
        rateLimitRepository.consumeAttempt({
          scope: "direct_add_user",
          rawKey: uniqueKey,
        }),
      ),
    );

    const allowedCount = results.filter((result) => result.allowed).length;
    const blockedCount = results.filter((result) => !result.allowed).length;
    expect(allowedCount).toBe(10);
    expect(blockedCount).toBe(2);

    const remainingRows = await db
      .select()
      .from(authRateLimits)
      .where(eq(authRateLimits.keyHash, keyHash));
    expect(remainingRows).toHaveLength(1);
    expect(remainingRows[0]?.attemptCount).toBe(12);

    await db.delete(authRateLimits).where(eq(authRateLimits.keyHash, keyHash));
  });

  it("finds users case-insensitively by email or username and lists linked providers", async () => {
    const db = getDatabase();
    const userId = generateUuidV7();
    const suffix = userId.slice(-8);
    const email = `MixedCase_${suffix}@Warehouse.UA`;
    const username = `User_${suffix}`;
    createdUserIds.push(userId);

    await db.insert(users).values({
      id: userId,
      email,
      emailVerified: false,
      username,
      displayName: "Olena Koval",
    });

    await db.insert(accounts).values({
      id: generateUuidV7(),
      userId,
      accountId: userId,
      providerId: "credential",
      password: "hashed-password",
    });

    const byEmail = await userRepository.findByEmailOrUsername(email.toLowerCase());
    expect(byEmail?.id).toBe(userId);

    const byUsername = await userRepository.findByEmailOrUsername(username.toUpperCase());
    expect(byUsername?.id).toBe(userId);

    const providers = await userRepository.listProviderIds(userId);
    expect(providers).toEqual(["credential"]);

    const updated = await userRepository.updateProfile(userId, {
      displayName: "Olena Updated",
      username: `Updated_${suffix}`,
    });
    expect(updated?.displayName).toBe("Olena Updated");
    expect(updated?.username).toBe(`Updated_${suffix}`);
  });
});
