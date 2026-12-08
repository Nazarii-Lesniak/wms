import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import { accounts, authRateLimits, users } from "@/shared/db/schema";
import { generateUuidV7 } from "@/shared/ids";
import { AUTH_ERROR_REASONS, evaluateEmailCollision } from "./domain";
import { buildBetterAuthOptions } from "./infrastructure/better-auth";
import { AuthRateLimitRepository, hashRateLimitKey } from "./infrastructure/rate-limit-repository";
import { AuthUserRepository } from "./infrastructure/user-repository";

describe("T16: auth PostgreSQL 18 security & rate-limit integration suite", () => {
  const userRepository = new AuthUserRepository();
  const rateLimitRepository = new AuthRateLimitRepository();
  const createdUserIds: string[] = [];
  const createdKeyHashes: string[] = [];

  afterAll(async () => {
    const db = getDatabase();
    for (const userId of createdUserIds) {
      await db.delete(users).where(eq(users.id, userId));
    }
    for (const keyHash of createdKeyHashes) {
      await db.delete(authRateLimits).where(eq(authRateLimits.keyHash, keyHash));
    }
    await closeDatabase();
  });

  it("enforces bidirectional unverified-email vs Google OAuth collision against real PostgreSQL rows", async () => {
    const db = getDatabase();
    const passwordUserId = generateUuidV7();
    const googleUserId = generateUuidV7();
    createdUserIds.push(passwordUserId, googleUserId);

    const passwordEmail = `pw_${passwordUserId.slice(-8)}@example.test`;
    const googleEmail = `gg_${googleUserId.slice(-8)}@example.test`;

    await db.insert(users).values([
      {
        id: passwordUserId,
        email: passwordEmail,
        emailVerified: false,
        username: `pw_${passwordUserId.slice(-8)}`,
        displayName: "Password User",
      },
      {
        id: googleUserId,
        email: googleEmail,
        emailVerified: true,
        username: `gg_${googleUserId.slice(-8)}`,
        displayName: "Google User",
      },
    ]);

    await db.insert(accounts).values([
      {
        id: generateUuidV7(),
        userId: passwordUserId,
        accountId: passwordUserId,
        providerId: "credential",
        password: "hashed-password",
      },
      {
        id: generateUuidV7(),
        userId: googleUserId,
        accountId: `google-sub-${googleUserId.slice(-8)}`,
        providerId: "google",
      },
    ]);

    const existingPw = await userRepository.findByEmail(passwordEmail.toUpperCase());
    expect(existingPw).not.toBeNull();
    const pwProviders = await userRepository.listProviderIds(passwordUserId);
    const googleCollision = evaluateEmailCollision({
      incomingMethod: "google",
      existingUser: { emailVerified: existingPw?.emailVerified ?? false, providers: pwProviders },
    });
    expect(googleCollision.ok).toBe(false);
    if (!googleCollision.ok) {
      expect(googleCollision.error.details?.reason).toBe(
        AUTH_ERROR_REASONS.UNVERIFIED_EMAIL_COLLISION,
      );
    }

    // Exercise the actual Better Auth user.create.before databaseHook against the live PG row (F-13, AC-03).
    const authOptions = buildBetterAuthOptions({
      secret: "test-secret-at-least-32-characters-long",
      baseURL: "http://localhost:3000",
    });
    const beforeCreateHook = authOptions.databaseHooks?.user?.create?.before;
    expect(beforeCreateHook).toBeDefined();
    if (beforeCreateHook) {
      await expect(
        beforeCreateHook(
          {
            id: generateUuidV7(),
            email: passwordEmail,
            emailVerified: true,
            name: "Google Attacker",
            createdAt: new Date(),
            updatedAt: new Date(),
          },
          null,
        ),
      ).rejects.toThrow();
    }

    const existingGoogle = await userRepository.findByEmail(googleEmail.toUpperCase());
    expect(existingGoogle).not.toBeNull();
    const googleProviders = await userRepository.listProviderIds(googleUserId);
    const pwCollision = evaluateEmailCollision({
      incomingMethod: "credential",
      existingUser: {
        emailVerified: existingGoogle?.emailVerified ?? true,
        providers: googleProviders,
      },
    });
    expect(pwCollision.ok).toBe(false);
    if (!pwCollision.ok) {
      expect(pwCollision.error.details?.reason).toBe(AUTH_ERROR_REASONS.GOOGLE_EMAIL_COLLISION);
    }
  });

  it("enforces sign_in_pair (<=10) and sign_up_ip (<=10) rate limits durably in PostgreSQL", async () => {
    const pairKey = `203.0.113.55:user_${generateUuidV7().slice(-8)}@example.test`;
    const signUpIp = `198.51.100.${Math.floor(Math.random() * 200) + 1}:${generateUuidV7().slice(-6)}`;
    createdKeyHashes.push(
      hashRateLimitKey("sign_in_pair", pairKey),
      hashRateLimitKey("sign_up_ip", signUpIp),
    );

    const pairResults = await Promise.all(
      Array.from({ length: 12 }, () =>
        rateLimitRepository.consumeAttempt({ scope: "sign_in_pair", rawKey: pairKey }),
      ),
    );
    expect(pairResults.filter((r) => r.allowed)).toHaveLength(10);
    expect(pairResults.filter((r) => !r.allowed)).toHaveLength(2);

    // Pre-check getAttemptStatus must report allowed: false without incrementing (F-01, AC-02).
    const preCheck = await rateLimitRepository.getAttemptStatus({
      scope: "sign_in_pair",
      rawKey: pairKey,
    });
    expect(preCheck.allowed).toBe(false);
    expect(preCheck.attemptCount).toBe(12);

    const signUpResults = await Promise.all(
      Array.from({ length: 11 }, () =>
        rateLimitRepository.consumeAttempt({ scope: "sign_up_ip", rawKey: signUpIp }),
      ),
    );
    expect(signUpResults.filter((r) => r.allowed)).toHaveLength(10);
    expect(signUpResults.filter((r) => !r.allowed)).toHaveLength(1);
  });
});
