import { randomBytes } from "node:crypto";
import { type BetterAuthOptions, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import {
  evaluateEmailCollision,
  generateAutoUsername,
  USERNAME_PATTERN,
} from "@/modules/auth/domain";
import { getDatabase } from "@/shared/db/client";
import { accounts, sessions, users, verifications } from "@/shared/db/schema";
import { generateUuidV7 } from "@/shared/ids";
import { AuthUserRepository } from "./user-repository";

export interface BetterAuthRuntimeConfig {
  readonly secret?: string;
  readonly baseURL?: string;
  readonly googleClientId?: string;
  readonly googleClientSecret?: string;
}

export function buildBetterAuthOptions(config: BetterAuthRuntimeConfig = {}): BetterAuthOptions {
  const configuredSecret = config.secret ?? process.env.BETTER_AUTH_SECRET;
  if (
    process.env.NODE_ENV === "production" &&
    (!configuredSecret || configuredSecret.length < 32)
  ) {
    throw new Error(
      "BETTER_AUTH_SECRET must be set to a value of at least 32 characters in production.",
    );
  }
  const secret = configuredSecret ?? "wms-dev-secret-change-in-production-32ch";
  const baseURL = config.baseURL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const googleClientId = config.googleClientId ?? process.env.GOOGLE_CLIENT_ID;
  const googleClientSecret = config.googleClientSecret ?? process.env.GOOGLE_CLIENT_SECRET;

  const userRepository = new AuthUserRepository();

  return {
    secret,
    baseURL,
    // Block direct HTTP access to credential/profile routes so all password/profile mutations
    // pass through rate-limited, Zod-validated Server Actions while internal auth.api.* stays active.
    disabledPaths: ["/sign-in/email", "/sign-up/email", "/update-user", "/change-password"],
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      minPasswordLength: 8,
      maxPasswordLength: 128,
    },
    socialProviders:
      googleClientId && googleClientSecret
        ? {
            google: {
              clientId: googleClientId,
              clientSecret: googleClientSecret,
            },
          }
        : undefined,
    account: {
      modelName: "accounts",
      // Implicit OAuth linking on unauthenticated sign-in is forbidden (ADR-0002, AC-03),
      // while explicit authenticated linking from Account Settings (SCR-09) stays enabled.
      accountLinking: {
        enabled: true,
        disableImplicitLinking: true,
      },
    },
    user: {
      modelName: "users",
      fields: {
        name: "displayName",
      },
      additionalFields: {
        // Optional at Better Auth input parsing so Google OAuth user creation reaches
        // databaseHooks.user.create.before to auto-generate a unique username; DB NOT NULL +
        // chk_users_username_format and signUpSchema still enforce non-empty usernames.
        username: {
          type: "string",
          required: false,
          input: true,
        },
        lastVisitedWarehouseId: {
          type: "string",
          required: false,
          input: false,
        },
      },
    },
    session: {
      modelName: "sessions",
    },
    verification: {
      modelName: "verifications",
    },
    advanced: {
      database: {
        generateId: () => generateUuidV7(),
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const candidateEmail =
              typeof user.email === "string" ? user.email.trim().toLowerCase() : "";
            const rawUsername =
              typeof (user as Record<string, unknown>).username === "string"
                ? ((user as Record<string, unknown>).username as string).trim()
                : "";

            const existing = candidateEmail
              ? await userRepository.findByEmail(candidateEmail)
              : null;
            if (existing) {
              const providers = await userRepository.listProviderIds(existing.id);
              const incomingMethod = rawUsername ? "credential" : "google";
              const collision = evaluateEmailCollision({
                incomingMethod,
                existingUser: {
                  emailVerified: existing.emailVerified,
                  providers,
                },
              });
              if (!collision.ok) {
                throw new Error(collision.error.message);
              }
            }

            let resolvedUsername = rawUsername;
            if (!USERNAME_PATTERN.test(resolvedUsername)) {
              for (let attempt = 0; attempt < 5; attempt += 1) {
                const candidate = generateAutoUsername({
                  email: candidateEmail,
                  displayName: typeof user.name === "string" ? user.name : null,
                });
                const existingUsername = await userRepository.findByUsername(candidate);
                if (!existingUsername) {
                  resolvedUsername = candidate;
                  break;
                }
              }
              if (!USERNAME_PATTERN.test(resolvedUsername)) {
                resolvedUsername = `user_${randomBytes(4).toString("hex")}`;
              }
            }

            return {
              data: {
                ...user,
                email: candidateEmail,
                username: resolvedUsername,
              },
            };
          },
        },
      },
    },
    plugins: [nextCookies()],
  };
}

function createBetterAuthInstance() {
  const options = buildBetterAuthOptions();
  return betterAuth({
    ...options,
    database: drizzleAdapter(getDatabase(), {
      provider: "pg",
      schema: {
        users,
        sessions,
        accounts,
        verifications,
      },
    }),
  });
}

export type BetterAuthInstance = ReturnType<typeof createBetterAuthInstance>;

let cachedAuthInstance: BetterAuthInstance | null = null;

export function getBetterAuth(): BetterAuthInstance {
  if (!cachedAuthInstance) {
    cachedAuthInstance = createBetterAuthInstance();
  }
  return cachedAuthInstance;
}
