import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  AUTH_ERROR_REASONS,
  evaluateEmailCollision,
  normalizeIdentifier,
  signInSchema,
  signUpSchema,
} from "../domain";
import type { AuthPorts } from "./ports";

export interface SignUpCommand {
  readonly email: string;
  readonly username: string;
  readonly displayName: string;
  readonly password: string;
  readonly sourceIp: string;
}

export interface SignInCommand {
  readonly identifier: string;
  readonly password: string;
  readonly sourceIp: string;
}

export function createAuthSessionUseCases(ports: AuthPorts) {
  return {
    async signUpWithPassword(
      command: SignUpCommand,
    ): Promise<Result<{ readonly userId: string }, AppError>> {
      const parsed = signUpSchema.safeParse(command);
      if (!parsed.success) {
        return err(
          createAppError("VALIDATION_ERROR", "Please check the registration fields.", {
            fieldErrors: parsed.error.flatten().fieldErrors,
          }),
        );
      }

      const rateLimit = await ports.rateLimits.consumeAttempt({
        scope: "sign_up_ip",
        rawKey: command.sourceIp,
      });
      if (!rateLimit.allowed) {
        return err(
          createAppError(
            "RATE_LIMITED",
            "Too many registration attempts. Please try again later.",
            {
              reason: AUTH_ERROR_REASONS.RATE_LIMITED,
              retryAfterSeconds: rateLimit.retryAfterSeconds,
            },
          ),
        );
      }

      const existingByEmail = await ports.users.findByEmail(parsed.data.email);
      if (existingByEmail) {
        const providers = await ports.users.listProviderIds(existingByEmail.id);
        const collision = evaluateEmailCollision({
          incomingMethod: "credential",
          existingUser: {
            emailVerified: existingByEmail.emailVerified,
            providers,
          },
        });
        if (!collision.ok) {
          return collision;
        }
      }

      const existingByUsername = await ports.users.findByUsername(parsed.data.username);
      if (existingByUsername) {
        return err(
          createAppError("CONFLICT", "This username is already taken.", {
            reason: AUTH_ERROR_REASONS.USERNAME_TAKEN,
          }),
        );
      }

      return ports.provider.signUpEmail({
        email: parsed.data.email,
        username: parsed.data.username,
        displayName: parsed.data.displayName,
        password: parsed.data.password,
      });
    },

    async signInWithCredentials(
      command: SignInCommand,
    ): Promise<Result<{ readonly userId: string }, AppError>> {
      const parsed = signInSchema.safeParse(command);
      if (!parsed.success) {
        return err(
          createAppError("VALIDATION_ERROR", "Please enter your email or username and password.", {
            fieldErrors: parsed.error.flatten().fieldErrors,
          }),
        );
      }

      const normalizedIdentifier = normalizeIdentifier(parsed.data.identifier);
      const pairKey = `${command.sourceIp}:${normalizedIdentifier}`;

      // Fail closed before credential lookup or password verification if either bucket is exhausted (AC-02).
      const [pairStatus, ipStatus] = await Promise.all([
        ports.rateLimits.getAttemptStatus({ scope: "sign_in_pair", rawKey: pairKey }),
        ports.rateLimits.getAttemptStatus({ scope: "sign_in_ip", rawKey: command.sourceIp }),
      ]);
      if (!pairStatus.allowed || !ipStatus.allowed) {
        return err(
          createAppError("RATE_LIMITED", "Too many sign-in attempts. Please wait a few minutes.", {
            reason: AUTH_ERROR_REASONS.RATE_LIMITED,
            retryAfterSeconds: Math.max(pairStatus.retryAfterSeconds, ipStatus.retryAfterSeconds),
          }),
        );
      }

      const matchedUser = await ports.users.findByEmailOrUsername(normalizedIdentifier);
      if (!matchedUser) {
        const pairLimit = await ports.rateLimits.consumeAttempt({
          scope: "sign_in_pair",
          rawKey: pairKey,
        });
        const ipLimit = await ports.rateLimits.consumeAttempt({
          scope: "sign_in_ip",
          rawKey: command.sourceIp,
        });
        if (!pairLimit.allowed || !ipLimit.allowed) {
          return err(
            createAppError(
              "RATE_LIMITED",
              "Too many sign-in attempts. Please wait a few minutes.",
              {
                reason: AUTH_ERROR_REASONS.RATE_LIMITED,
                retryAfterSeconds: Math.max(pairLimit.retryAfterSeconds, ipLimit.retryAfterSeconds),
              },
            ),
          );
        }
        return err(
          createAppError("UNAUTHORIZED", "Invalid email, username, or password.", {
            reason: AUTH_ERROR_REASONS.INVALID_CREDENTIALS,
          }),
        );
      }

      const signInOutcome = await ports.provider.signInEmail({
        email: matchedUser.email,
        password: parsed.data.password,
      });

      if (!signInOutcome.ok) {
        const pairLimit = await ports.rateLimits.consumeAttempt({
          scope: "sign_in_pair",
          rawKey: pairKey,
        });
        const ipLimit = await ports.rateLimits.consumeAttempt({
          scope: "sign_in_ip",
          rawKey: command.sourceIp,
        });
        if (!pairLimit.allowed || !ipLimit.allowed) {
          return err(
            createAppError(
              "RATE_LIMITED",
              "Too many sign-in attempts. Please wait a few minutes.",
              {
                reason: AUTH_ERROR_REASONS.RATE_LIMITED,
                retryAfterSeconds: Math.max(pairLimit.retryAfterSeconds, ipLimit.retryAfterSeconds),
              },
            ),
          );
        }
        return err(
          createAppError("UNAUTHORIZED", "Invalid email, username, or password.", {
            reason: AUTH_ERROR_REASONS.INVALID_CREDENTIALS,
          }),
        );
      }

      return ok({ userId: matchedUser.id });
    },

    async signOutCurrentSession(): Promise<Result<void, AppError>> {
      return ports.provider.signOut();
    },
  };
}
