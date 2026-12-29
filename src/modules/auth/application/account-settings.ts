import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  AUTH_ERROR_REASONS,
  type AuthProviderId,
  isAllowedAccountCallbackPath,
  setOrChangePasswordSchema,
  updateProfileSchema,
} from "../domain";
import type { AuthPorts, AuthUserRecord } from "./ports";

export interface CurrentAccountView {
  readonly user: AuthUserRecord;
  readonly linkedProviders: readonly AuthProviderId[];
}

function isUniqueViolationError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const candidate = error as { code?: unknown; cause?: { code?: unknown } };
  return candidate.code === "23505" || candidate.cause?.code === "23505";
}

export function createAccountSettingsUseCases(ports: AuthPorts) {
  return {
    async getCurrentAccount(userId: string): Promise<Result<CurrentAccountView, AppError>> {
      const user = await ports.users.findById(userId);
      if (!user) {
        return err(createAppError("UNAUTHORIZED", "Authentication is required."));
      }
      const linkedProviders = await ports.users.listProviderIds(userId);
      return ok({ user, linkedProviders });
    },

    async updateProfile(
      userId: string,
      input: { readonly displayName: string; readonly username: string },
    ): Promise<Result<AuthUserRecord, AppError>> {
      const parsed = updateProfileSchema.safeParse(input);
      if (!parsed.success) {
        return err(
          createAppError("VALIDATION_ERROR", "Please check your profile fields.", {
            fieldErrors: parsed.error.flatten().fieldErrors,
          }),
        );
      }

      const existing = await ports.users.findByUsername(parsed.data.username);
      if (existing && existing.id !== userId) {
        return err(
          createAppError("CONFLICT", "This username is already taken.", {
            reason: AUTH_ERROR_REASONS.USERNAME_TAKEN,
          }),
        );
      }

      let updated: AuthUserRecord | null;
      try {
        updated = await ports.users.updateProfile(userId, parsed.data);
      } catch (error) {
        if (isUniqueViolationError(error)) {
          return err(
            createAppError("CONFLICT", "This username is already taken.", {
              reason: AUTH_ERROR_REASONS.USERNAME_TAKEN,
            }),
          );
        }
        throw error;
      }
      if (!updated) {
        return err(createAppError("NOT_FOUND", "Account not found."));
      }
      return ok(updated);
    },

    async updatePassword(
      userId: string,
      input: { readonly currentPassword?: string; readonly newPassword: string },
    ): Promise<Result<void, AppError>> {
      const parsed = setOrChangePasswordSchema.safeParse(input);
      if (!parsed.success) {
        return err(
          createAppError("VALIDATION_ERROR", "Password must be at least 8 characters.", {
            fieldErrors: parsed.error.flatten().fieldErrors,
          }),
        );
      }

      const providers = await ports.users.listProviderIds(userId);
      const hasCredential = providers.includes("credential");

      if (hasCredential) {
        if (!parsed.data.currentPassword) {
          return err(
            createAppError("VALIDATION_ERROR", "Current password is required.", {
              fieldErrors: { currentPassword: ["auth.validation.passwordRequired"] },
            }),
          );
        }
        return ports.provider.changePassword({
          currentPassword: parsed.data.currentPassword,
          newPassword: parsed.data.newPassword,
        });
      }

      return ports.provider.setInitialPassword({ newPassword: parsed.data.newPassword });
    },

    async linkGoogleAccount(userId: string, callbackURL: string): Promise<Result<void, AppError>> {
      if (!isAllowedAccountCallbackPath(callbackURL)) {
        return err(
          createAppError(
            "VALIDATION_ERROR",
            "Callback URL must be an in-app Account Settings path.",
          ),
        );
      }
      const providers = await ports.users.listProviderIds(userId);
      if (providers.includes("google")) {
        return ok(undefined);
      }
      return ports.provider.linkGoogleAccount({ callbackURL });
    },
  };
}

export interface AuthHttpHandler {
  readonly GET: (request: Request) => Promise<Response>;
  readonly POST: (request: Request) => Promise<Response>;
}

function isLinkSocialRequest(request: Request): boolean {
  try {
    const pathname = new URL(request.url).pathname.replace(/\/+$/, "");
    return pathname === "/api/auth/link-social" || pathname.endsWith("/link-social");
  } catch {
    return false;
  }
}

export function wrapAuthHttpHandler(innerHandler: AuthHttpHandler): AuthHttpHandler {
  return {
    GET: (request) => innerHandler.GET(request),
    POST: async (request) => {
      if (isLinkSocialRequest(request)) {
        let body: unknown = null;
        try {
          body = await request.clone().json();
        } catch {
          body = null;
        }

        const payload =
          body !== null && typeof body === "object" ? (body as Record<string, unknown>) : null;
        const callbackUrl = payload?.callbackURL;
        const errorCallbackUrl = payload?.errorCallbackURL;

        if (typeof callbackUrl !== "string" || !isAllowedAccountCallbackPath(callbackUrl)) {
          return Response.json(
            {
              error: createAppError(
                "VALIDATION_ERROR",
                "Callback URL must be an in-app Account Settings path.",
              ),
            },
            { status: 400 },
          );
        }

        if (
          errorCallbackUrl !== undefined &&
          (typeof errorCallbackUrl !== "string" || !isAllowedAccountCallbackPath(errorCallbackUrl))
        ) {
          return Response.json(
            {
              error: createAppError(
                "VALIDATION_ERROR",
                "Error callback URL must be an in-app Account Settings path.",
              ),
            },
            { status: 400 },
          );
        }
      }

      return innerHandler.POST(request);
    },
  };
}
