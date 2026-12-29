import { toNextJsHandler } from "better-auth/next-js";
import { headers } from "next/headers";
import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  type CurrentAccountView,
  createAccountSettingsUseCases,
  wrapAuthHttpHandler,
} from "./application/account-settings";
import {
  createAuthSessionUseCases,
  type SignInCommand,
  type SignUpCommand,
} from "./application/auth-session";
import { createAuthFacadeHelpers } from "./application/facade-helpers";
import type { AuthPorts, AuthProviderPort, AuthUserRecord } from "./application/ports";
import { AUTH_ERROR_REASONS, type RateLimitScope } from "./domain";
import { getBetterAuth } from "./infrastructure/better-auth";
import { AuthRateLimitRepository } from "./infrastructure/rate-limit-repository";
import { AuthUserRepository } from "./infrastructure/user-repository";

export type { AuthProviderId, RateLimitScope } from "./domain";
export { AUTH_ERROR_REASONS, RATE_LIMIT_POLICIES, USERNAME_PATTERN } from "./domain";
export type { AuthUserRecord, CurrentAccountView, SignInCommand, SignUpCommand };

export interface AuthenticatedSession {
  readonly user: AuthUserRecord;
  readonly sessionId: string;
}

function createBetterAuthProviderAdapter(): AuthProviderPort {
  return {
    async signUpEmail(input) {
      try {
        const auth = getBetterAuth();
        const requestHeaders = await headers();
        const response = await auth.api.signUpEmail({
          body: {
            email: input.email,
            name: input.displayName,
            password: input.password,
            ...({ username: input.username } as Record<string, string>),
          },
          headers: requestHeaders,
        });
        if (!response?.user?.id) {
          return err(createAppError("INTERNAL_ERROR", "Failed to create account."));
        }
        return ok({ userId: response.user.id });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Failed to create account.";
        return err(createAppError("CONFLICT", message));
      }
    },

    async signInEmail(input) {
      try {
        const auth = getBetterAuth();
        const requestHeaders = await headers();
        const response = await auth.api.signInEmail({
          body: {
            email: input.email,
            password: input.password,
          },
          headers: requestHeaders,
        });
        if (!response?.user?.id) {
          return err(
            createAppError("UNAUTHORIZED", "Invalid email, username, or password.", {
              reason: AUTH_ERROR_REASONS.INVALID_CREDENTIALS,
            }),
          );
        }
        return ok({ userId: response.user.id });
      } catch {
        return err(
          createAppError("UNAUTHORIZED", "Invalid email, username, or password.", {
            reason: AUTH_ERROR_REASONS.INVALID_CREDENTIALS,
          }),
        );
      }
    },

    async signOut() {
      try {
        const auth = getBetterAuth();
        const requestHeaders = await headers();
        await auth.api.signOut({ headers: requestHeaders });
        return ok(undefined);
      } catch {
        return err(createAppError("INTERNAL_ERROR", "Failed to sign out."));
      }
    },

    async changePassword(input) {
      try {
        const auth = getBetterAuth();
        const requestHeaders = await headers();
        await auth.api.changePassword({
          body: {
            currentPassword: input.currentPassword,
            newPassword: input.newPassword,
            revokeOtherSessions: false,
          },
          headers: requestHeaders,
        });
        return ok(undefined);
      } catch {
        return err(
          createAppError("VALIDATION_ERROR", "Current password is incorrect.", {
            reason: AUTH_ERROR_REASONS.INVALID_CREDENTIALS,
          }),
        );
      }
    },

    async setInitialPassword(input) {
      try {
        const auth = getBetterAuth();
        const requestHeaders = await headers();
        await auth.api.setPassword({
          body: {
            newPassword: input.newPassword,
          },
          headers: requestHeaders,
        });
        return ok(undefined);
      } catch {
        return err(createAppError("INTERNAL_ERROR", "Failed to set initial password."));
      }
    },

    async linkGoogleAccount(input) {
      try {
        const auth = getBetterAuth();
        const requestHeaders = await headers();
        await auth.api.linkSocialAccount({
          body: {
            provider: "google",
            callbackURL: input.callbackURL,
          },
          headers: requestHeaders,
        });
        return ok(undefined);
      } catch {
        return err(
          createAppError("CONFLICT", "This Google account is already linked to another user.", {
            reason: AUTH_ERROR_REASONS.EXTERNAL_ACCOUNT_ALREADY_LINKED,
          }),
        );
      }
    },
  };
}

function buildDefaultAuthPorts(): AuthPorts {
  return {
    users: new AuthUserRepository(),
    rateLimits: new AuthRateLimitRepository(),
    provider: createBetterAuthProviderAdapter(),
  };
}

/**
 * Never opt authenticated session reads into Next.js `use cache` (AGENTS.md).
 */
export async function getSession(): Promise<AuthenticatedSession | null> {
  const auth = getBetterAuth();
  const requestHeaders = await headers();
  const sessionResult = await auth.api.getSession({ headers: requestHeaders });
  if (!sessionResult?.user?.id || !sessionResult.session?.id) {
    return null;
  }
  const userRepository = new AuthUserRepository();
  const user = await userRepository.findById(sessionResult.user.id);
  if (!user) {
    return null;
  }
  return {
    user,
    sessionId: sessionResult.session.id,
  };
}

export async function requireAuth(): Promise<Result<AuthenticatedSession, AppError>> {
  const session = await getSession();
  if (!session) {
    return err(createAppError("UNAUTHORIZED", "Authentication is required."));
  }
  return ok(session);
}

export async function signUpWithPassword(
  command: SignUpCommand,
): Promise<Result<{ readonly userId: string }, AppError>> {
  return createAuthSessionUseCases(buildDefaultAuthPorts()).signUpWithPassword(command);
}

export async function signInWithCredentials(
  command: SignInCommand,
): Promise<Result<{ readonly userId: string }, AppError>> {
  return createAuthSessionUseCases(buildDefaultAuthPorts()).signInWithCredentials(command);
}

export async function signOutCurrentSession(): Promise<Result<void, AppError>> {
  return createAuthSessionUseCases(buildDefaultAuthPorts()).signOutCurrentSession();
}

export async function getCurrentAccount(
  userId: string,
): Promise<Result<CurrentAccountView, AppError>> {
  return createAccountSettingsUseCases(buildDefaultAuthPorts()).getCurrentAccount(userId);
}

export async function updateCurrentAccountProfile(
  userId: string,
  input: { readonly displayName: string; readonly username: string },
): Promise<Result<AuthUserRecord, AppError>> {
  return createAccountSettingsUseCases(buildDefaultAuthPorts()).updateProfile(userId, input);
}

export async function updateCurrentAccountPassword(
  userId: string,
  input: { readonly currentPassword?: string; readonly newPassword: string },
): Promise<Result<void, AppError>> {
  return createAccountSettingsUseCases(buildDefaultAuthPorts()).updatePassword(userId, input);
}

export async function linkCurrentAccountGoogle(
  userId: string,
  callbackURL: string,
): Promise<Result<void, AppError>> {
  return createAccountSettingsUseCases(buildDefaultAuthPorts()).linkGoogleAccount(
    userId,
    callbackURL,
  );
}

export async function findAccountByEmailOrUsername(
  rawIdentifier: string,
): Promise<AuthUserRecord | null> {
  return createAuthFacadeHelpers(buildDefaultAuthPorts()).findAccountByEmailOrUsername(
    rawIdentifier,
  );
}

export async function consumeRateLimit(input: {
  readonly scope: RateLimitScope;
  readonly rawKey: string;
}) {
  return createAuthFacadeHelpers(buildDefaultAuthPorts()).consumeRateLimit(input);
}

export async function updateLastVisitedWarehouse(
  userId: string,
  warehouseId: string | null,
): Promise<void> {
  return createAuthFacadeHelpers(buildDefaultAuthPorts()).updateLastVisitedWarehouse(
    userId,
    warehouseId,
  );
}

export function getAuthHttpHandler() {
  return wrapAuthHttpHandler(toNextJsHandler(getBetterAuth()));
}
