import { describe, expect, it, vi } from "vitest";
import { createAppError } from "@/shared/errors";
import { AUTH_ERROR_REASONS, type AuthProviderId } from "../domain";
import { createAccountSettingsUseCases, wrapAuthHttpHandler } from "./account-settings";
import { createAuthSessionUseCases } from "./auth-session";
import type { AuthPorts, AuthUserRecord } from "./ports";

function buildMockPorts(overrides: Partial<AuthPorts> = {}): AuthPorts {
  const defaultUser: AuthUserRecord = {
    id: "0194f6a0-0000-7000-8000-000000000001",
    email: "olena@warehouse.ua",
    emailVerified: false,
    username: "olena_admin",
    displayName: "Olena Koval",
    image: null,
    lastVisitedWarehouseId: null,
  };

  return {
    users: {
      findById: vi.fn(async () => defaultUser),
      findByEmail: vi.fn(async () => null),
      findByUsername: vi.fn(async () => null),
      findByEmailOrUsername: vi.fn(async () => defaultUser),
      listProviderIds: vi.fn<() => Promise<AuthProviderId[]>>(async () => ["credential"]),
      updateProfile: vi.fn(async (_id, input) => ({ ...defaultUser, ...input })),
      updateLastVisitedWarehouse: vi.fn(async () => undefined),
    },
    rateLimits: {
      getAttemptStatus: vi.fn(async () => ({
        allowed: true,
        attemptCount: 0,
        maxAttempts: 10,
        retryAfterSeconds: 0,
      })),
      consumeAttempt: vi.fn(async () => ({
        allowed: true,
        attemptCount: 1,
        maxAttempts: 10,
        retryAfterSeconds: 900,
      })),
    },
    provider: {
      signUpEmail: vi.fn(async () => ({ ok: true as const, value: { userId: defaultUser.id } })),
      signInEmail: vi.fn(async () => ({ ok: true as const, value: { userId: defaultUser.id } })),
      signOut: vi.fn(async () => ({ ok: true as const, value: undefined })),
      changePassword: vi.fn(async () => ({ ok: true as const, value: undefined })),
      setInitialPassword: vi.fn(async () => ({ ok: true as const, value: undefined })),
      linkGoogleAccount: vi.fn(async () => ({ ok: true as const, value: undefined })),
    },
    ...overrides,
  };
}

describe("T7: auth application use cases", () => {
  it("blocks sign-up when rate limited or when email collides with an existing Google account", async () => {
    const rateLimitedPorts = buildMockPorts({
      rateLimits: {
        getAttemptStatus: vi.fn(async () => ({
          allowed: true,
          attemptCount: 0,
          maxAttempts: 10,
          retryAfterSeconds: 0,
        })),
        consumeAttempt: vi.fn(async () => ({
          allowed: false,
          attemptCount: 11,
          maxAttempts: 10,
          retryAfterSeconds: 600,
        })),
      },
    });
    const rateLimitedUseCases = createAuthSessionUseCases(rateLimitedPorts);
    const rateLimited = await rateLimitedUseCases.signUpWithPassword({
      email: "new@warehouse.ua",
      password: "Password123!",
      confirmPassword: "Password123!",
      sourceIp: "203.0.113.10",
    });
    expect(rateLimited.ok).toBe(false);
    if (!rateLimited.ok) {
      expect(rateLimited.error.code).toBe("RATE_LIMITED");
    }

    const googleCollisionPorts = buildMockPorts();
    vi.mocked(googleCollisionPorts.users.findByEmail).mockResolvedValueOnce({
      id: "0194f6a0-0000-7000-8000-000000000002",
      email: "google@warehouse.ua",
      emailVerified: true,
      username: "google_user",
      displayName: "Google User",
      image: null,
      lastVisitedWarehouseId: null,
    });
    vi.mocked(googleCollisionPorts.users.listProviderIds).mockResolvedValueOnce(["google"]);

    const collisionUseCases = createAuthSessionUseCases(googleCollisionPorts);
    const collision = await collisionUseCases.signUpWithPassword({
      email: "google@warehouse.ua",
      password: "Password123!",
      confirmPassword: "Password123!",
      sourceIp: "203.0.113.10",
    });
    expect(collision.ok).toBe(false);
    if (!collision.ok) {
      expect(collision.error.code).toBe("CONFLICT");
      expect(collision.error.details?.reason).toBe(AUTH_ERROR_REASONS.GOOGLE_EMAIL_COLLISION);
    }

    // Deterministic pre-Better-Auth auto-username retries on prefix collision (AC-03, ADR-0004).
    const retryPorts = buildMockPorts();
    vi.mocked(retryPorts.users.findByUsername)
      .mockResolvedValueOnce({
        id: "0194f6a0-0000-7000-8000-000000000010",
        email: "olena@first.ua",
        emailVerified: false,
        username: "olena",
        displayName: "Olena",
        image: null,
        lastVisitedWarehouseId: null,
      })
      .mockResolvedValueOnce(null);

    const retryOutcome = await createAuthSessionUseCases(retryPorts).signUpWithPassword({
      email: "olena@second.ua",
      password: "Password123!",
      confirmPassword: "Password123!",
      sourceIp: "203.0.113.10",
    });
    expect(retryOutcome.ok).toBe(true);
    expect(retryPorts.provider.signUpEmail).toHaveBeenCalledWith({
      email: "olena@second.ua",
      username: "olena_2",
      displayName: "olena",
      password: "Password123!",
    });
  });

  it("signs in case-insensitively by username and rejects already-rate-limited buckets before checking credentials", async () => {
    const ports = buildMockPorts();
    const useCases = createAuthSessionUseCases(ports);

    const outcome = await useCases.signInWithCredentials({
      identifier: "OLENA_ADMIN",
      password: "Password123!",
      sourceIp: "203.0.113.10",
    });
    expect(outcome.ok).toBe(true);
    expect(ports.provider.signInEmail).toHaveBeenCalledWith({
      email: "olena@warehouse.ua",
      password: "Password123!",
    });

    // Exhausted sign_in_pair bucket must fail-closed BEFORE looking up credentials or verifying password (F-01 / AC-02).
    const exhaustedPorts = buildMockPorts({
      rateLimits: {
        getAttemptStatus: vi.fn(async (input) =>
          input.scope === "sign_in_pair"
            ? { allowed: false, attemptCount: 10, maxAttempts: 10, retryAfterSeconds: 420 }
            : { allowed: true, attemptCount: 3, maxAttempts: 50, retryAfterSeconds: 0 },
        ),
        consumeAttempt: vi.fn(async () => ({
          allowed: false,
          attemptCount: 11,
          maxAttempts: 10,
          retryAfterSeconds: 420,
        })),
      },
    });
    const exhaustedUseCases = createAuthSessionUseCases(exhaustedPorts);
    const blocked = await exhaustedUseCases.signInWithCredentials({
      identifier: "OLENA_ADMIN",
      password: "Password123!",
      sourceIp: "203.0.113.10",
    });
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.error.code).toBe("RATE_LIMITED");
      expect(blocked.error.details?.reason).toBe(AUTH_ERROR_REASONS.RATE_LIMITED);
    }
    expect(exhaustedPorts.users.findByEmailOrUsername).not.toHaveBeenCalled();
    expect(exhaustedPorts.provider.signInEmail).not.toHaveBeenCalled();

    // Failed credential sign-in increments both sign_in_pair and sign_in_ip buckets and returns INVALID_CREDENTIALS.
    const failedPorts = buildMockPorts();
    vi.mocked(failedPorts.provider.signInEmail).mockResolvedValueOnce({
      ok: false,
      error: {
        code: "UNAUTHORIZED",
        message: "Invalid credentials",
        details: { reason: AUTH_ERROR_REASONS.INVALID_CREDENTIALS },
      },
    });
    const failedOutcome = await createAuthSessionUseCases(failedPorts).signInWithCredentials({
      identifier: "olena_admin",
      password: "WrongPassword1!",
      sourceIp: "203.0.113.10",
    });
    expect(failedOutcome.ok).toBe(false);
    if (!failedOutcome.ok) {
      expect(failedOutcome.error.code).toBe("UNAUTHORIZED");
      expect(failedOutcome.error.details?.reason).toBe(AUTH_ERROR_REASONS.INVALID_CREDENTIALS);
    }
    expect(failedPorts.rateLimits.consumeAttempt).toHaveBeenCalledTimes(2);
  });

  it("updates profile with unique username check and allows Google-only users to set initial password", async () => {
    const ports = buildMockPorts();
    const settings = createAccountSettingsUseCases(ports);

    vi.mocked(ports.users.findByUsername).mockResolvedValueOnce({
      id: "0194f6a0-0000-7000-8000-000000000099",
      email: "other@warehouse.ua",
      emailVerified: false,
      username: "taken_name",
      displayName: "Other",
      image: null,
      lastVisitedWarehouseId: null,
    });
    const taken = await settings.updateProfile("0194f6a0-0000-7000-8000-000000000001", {
      displayName: "Olena",
      username: "taken_name",
    });
    expect(taken.ok).toBe(false);
    if (!taken.ok) {
      expect(taken.error.code).toBe("CONFLICT");
      expect(taken.error.details?.reason).toBe(AUTH_ERROR_REASONS.USERNAME_TAKEN);
    }

    vi.mocked(ports.users.listProviderIds).mockResolvedValueOnce(["google"]);
    const setInitial = await settings.updatePassword("0194f6a0-0000-7000-8000-000000000001", {
      newPassword: "NewPassword123!",
    });
    expect(setInitial.ok).toBe(true);
    expect(ports.provider.setInitialPassword).toHaveBeenCalled();

    // Concurrent PostgreSQL 23505 unique violation on username update must map to CONFLICT (R2-12).
    vi.mocked(ports.users.updateProfile).mockRejectedValueOnce(
      Object.assign(new Error("duplicate key value violates unique constraint"), {
        code: "23505",
        constraint: "uq_users_username_lower",
      }),
    );
    const raceTaken = await settings.updateProfile("0194f6a0-0000-7000-8000-000000000001", {
      displayName: "Olena",
      username: "raced_name",
    });
    expect(raceTaken.ok).toBe(false);
    if (!raceTaken.ok) {
      expect(raceTaken.error.code).toBe("CONFLICT");
      expect(raceTaken.error.details?.reason).toBe(AUTH_ERROR_REASONS.USERNAME_TAKEN);
    }

    // Reject untrusted external OAuth callback URLs (spec §6.1).
    const badCallback = await settings.linkGoogleAccount(
      "0194f6a0-0000-7000-8000-000000000001",
      "https://evil.test/steal",
    );
    expect(badCallback.ok).toBe(false);
    if (!badCallback.ok) {
      expect(badCallback.error.code).toBe("VALIDATION_ERROR");
    }
  });

  it("retries signUpEmail on concurrent USERNAME_TAKEN conflict and falls back to generateAutoUsername after 20 collisions (F9 / AC-01)", async () => {
    const racePorts = buildMockPorts();
    vi.mocked(racePorts.provider.signUpEmail)
      .mockResolvedValueOnce({
        ok: false,
        error: createAppError("CONFLICT", "Username already exists", {
          reason: AUTH_ERROR_REASONS.USERNAME_TAKEN,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        value: { userId: "0194f6a0-0000-7000-8000-000000000021" },
      });

    const raceOutcome = await createAuthSessionUseCases(racePorts).signUpWithPassword({
      email: "taras@warehouse.ua",
      password: "Password123!",
      confirmPassword: "Password123!",
      sourceIp: "203.0.113.10",
    });
    expect(raceOutcome.ok).toBe(true);
    expect(racePorts.provider.signUpEmail).toHaveBeenCalledTimes(2);
    expect(racePorts.provider.signUpEmail).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ username: "taras_2" }),
    );

    const exhaustedPorts = buildMockPorts();
    for (let attempt = 0; attempt < 20; attempt += 1) {
      vi.mocked(exhaustedPorts.provider.signUpEmail).mockResolvedValueOnce({
        ok: false,
        error: createAppError("CONFLICT", "Username already exists", {
          reason: AUTH_ERROR_REASONS.USERNAME_TAKEN,
        }),
      });
    }
    vi.mocked(exhaustedPorts.provider.signUpEmail).mockResolvedValueOnce({
      ok: true,
      value: { userId: "0194f6a0-0000-7000-8000-000000000022" },
    });

    const fallbackOutcome = await createAuthSessionUseCases(exhaustedPorts).signUpWithPassword({
      email: "taras@warehouse.ua",
      password: "Password123!",
      confirmPassword: "Password123!",
      sourceIp: "203.0.113.10",
    });
    expect(fallbackOutcome.ok).toBe(true);
    expect(exhaustedPorts.provider.signUpEmail).toHaveBeenCalledTimes(21);
    const fallbackCall = vi.mocked(exhaustedPorts.provider.signUpEmail).mock.calls[20]?.[0];
    expect(fallbackCall?.username).toMatch(/^taras_[a-z0-9]{4,}$/);
    expect(fallbackCall?.username).not.toBe("taras_21");
  });

  it("enforces isAllowedAccountCallbackPath on POST /api/auth/link-social for callbackURL and errorCallbackURL (F2 / AC-05, AC-06)", async () => {
    const innerPost = vi.fn(
      async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    const innerGet = vi.fn(async () => new Response("ok", { status: 200 }));
    const handler = wrapAuthHttpHandler({ GET: innerGet, POST: innerPost });

    const badCallbackResponse = await handler.POST(
      new Request("https://rackloop.vercel.app/api/auth/link-social", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: "google",
          callbackURL: "https://evil.example/steal",
          errorCallbackURL: "/uk/account",
        }),
      }),
    );
    expect(badCallbackResponse.status).toBe(400);
    const badCallbackBody = (await badCallbackResponse.json()) as Record<string, unknown>;
    expect(badCallbackBody).toMatchObject({ code: "VALIDATION_ERROR" });
    expect(badCallbackBody).not.toHaveProperty("error");
    expect(innerPost).not.toHaveBeenCalled();

    const badErrorCallbackResponse = await handler.POST(
      new Request("https://rackloop.vercel.app/api/auth/link-social", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: "google",
          callbackURL: "/uk/account",
          errorCallbackURL: "//evil.example/phish",
        }),
      }),
    );
    expect(badErrorCallbackResponse.status).toBe(400);
    const badErrorCallbackBody = (await badErrorCallbackResponse.json()) as Record<string, unknown>;
    expect(badErrorCallbackBody).toMatchObject({ code: "VALIDATION_ERROR" });
    expect(badErrorCallbackBody).not.toHaveProperty("error");
    expect(innerPost).not.toHaveBeenCalled();

    const validResponse = await handler.POST(
      new Request("https://rackloop.vercel.app/api/auth/link-social", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          provider: "google",
          callbackURL: "/en/w/0194f6a0-0000-7000-8000-000000000001/account",
          errorCallbackURL: "/en/w/0194f6a0-0000-7000-8000-000000000001/account",
        }),
      }),
    );
    expect(validResponse.status).toBe(200);
    expect(innerPost).toHaveBeenCalledTimes(1);
  });
});
