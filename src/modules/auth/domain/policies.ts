import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";

export const AUTH_ERROR_REASONS = {
  INVALID_CREDENTIALS: "auth.invalid_credentials",
  UNVERIFIED_EMAIL_COLLISION: "auth.unverified_email_collision",
  GOOGLE_EMAIL_COLLISION: "auth.google_email_collision",
  USERNAME_TAKEN: "auth.username_taken",
  EMAIL_TAKEN: "auth.email_taken",
  EXTERNAL_ACCOUNT_ALREADY_LINKED: "auth.external_account_already_linked",
  RATE_LIMITED: "auth.rate_limited",
} as const;

export type AuthErrorReason = (typeof AUTH_ERROR_REASONS)[keyof typeof AUTH_ERROR_REASONS];

export type AuthProviderId = "credential" | "google";

export interface ExistingEmailIdentity {
  readonly emailVerified: boolean;
  readonly providers: readonly AuthProviderId[];
}

export interface EmailCollisionInput {
  readonly incomingMethod: AuthProviderId;
  readonly existingUser: ExistingEmailIdentity | null;
}

/**
 * Enforces bidirectional identity isolation (AC-03):
 * - Google sign-in must never silently merge into an unverified password account.
 * - Password registration must never create a duplicate account on a Google-owned email.
 */
export function evaluateEmailCollision(input: EmailCollisionInput): Result<void, AppError> {
  if (!input.existingUser) {
    return ok(undefined);
  }

  const hasCredential = input.existingUser.providers.includes("credential");
  const hasGoogle = input.existingUser.providers.includes("google");

  if (input.incomingMethod === "google") {
    if (hasGoogle) {
      return ok(undefined);
    }
    if (hasCredential && !input.existingUser.emailVerified) {
      return err(
        createAppError(
          "CONFLICT",
          "An account with this email already exists. Sign in with your password and link Google in Account Settings.",
          { reason: AUTH_ERROR_REASONS.UNVERIFIED_EMAIL_COLLISION },
        ),
      );
    }
    return err(
      createAppError(
        "CONFLICT",
        "An account with this email already exists. Sign in with your password and link Google in Account Settings.",
        { reason: AUTH_ERROR_REASONS.UNVERIFIED_EMAIL_COLLISION },
      ),
    );
  }

  if (hasGoogle && !hasCredential) {
    return err(
      createAppError(
        "CONFLICT",
        "This email is already registered with Google. Sign in with Google instead.",
        { reason: AUTH_ERROR_REASONS.GOOGLE_EMAIL_COLLISION },
      ),
    );
  }

  return err(
    createAppError("CONFLICT", "An account with this email already exists.", {
      reason: AUTH_ERROR_REASONS.EMAIL_TAKEN,
    }),
  );
}

export type RateLimitScope =
  | "sign_in_pair"
  | "sign_in_ip"
  | "sign_up_ip"
  | "direct_add_user"
  | "inbound_tasks_write"
  | "outbound_write";

export interface RateLimitPolicy {
  readonly scope: RateLimitScope;
  readonly maxAttempts: number;
  readonly windowSeconds: number;
}

export const RATE_LIMIT_POLICIES: Readonly<Record<RateLimitScope, RateLimitPolicy>> = {
  sign_in_pair: {
    scope: "sign_in_pair",
    maxAttempts: 10,
    windowSeconds: 900,
  },
  sign_in_ip: {
    scope: "sign_in_ip",
    maxAttempts: 50,
    windowSeconds: 900,
  },
  sign_up_ip: {
    scope: "sign_up_ip",
    maxAttempts: 10,
    windowSeconds: 900,
  },
  direct_add_user: {
    scope: "direct_add_user",
    maxAttempts: 10,
    windowSeconds: 60,
  },
  inbound_tasks_write: {
    scope: "inbound_tasks_write",
    maxAttempts: 60,
    windowSeconds: 60,
  },
  outbound_write: {
    scope: "outbound_write",
    maxAttempts: 60,
    windowSeconds: 60,
  },
};
