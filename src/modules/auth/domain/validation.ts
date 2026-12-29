import { z } from "zod";

export const USERNAME_PATTERN = /^[A-Za-z0-9_-]{3,30}$/;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("auth.validation.emailInvalid")
  .max(255, "auth.validation.emailTooLong");

export const usernameSchema = z
  .string()
  .trim()
  .regex(USERNAME_PATTERN, "auth.validation.usernameFormat");

export const displayNameSchema = z
  .string()
  .trim()
  .min(1, "auth.validation.displayNameRequired")
  .max(80, "auth.validation.displayNameTooLong");

export const passwordSchema = z
  .string()
  .min(8, "auth.validation.passwordMinLength")
  .max(128, "auth.validation.passwordMaxLength");

export const signUpSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string().min(1, "auth.validation.confirmPasswordRequired").max(128),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "auth.validation.passwordsDoNotMatch",
    path: ["confirmPassword"],
  });

const ACCOUNT_CALLBACK_PATH_PATTERN = /^\/(uk|en)\/(account|w\/[0-9a-fA-F-]{36}\/account)$/;

export function isAllowedAccountCallbackPath(rawPath: string): boolean {
  return ACCOUNT_CALLBACK_PATH_PATTERN.test(rawPath);
}

export const CANONICAL_ACCOUNT_ERROR_CODES = [
  "account_already_linked_to_different_user",
  "access_denied",
  "unverified_email_collision",
  "account_not_linked",
  "state_mismatch",
  "email_doesn't_match",
  "oauth_failed",
] as const;

export type CanonicalAccountErrorCode = (typeof CANONICAL_ACCOUNT_ERROR_CODES)[number];

const CANONICAL_ACCOUNT_ERROR_SET: ReadonlySet<string> = new Set(CANONICAL_ACCOUNT_ERROR_CODES);

export function sanitizeCanonicalAccountError(
  rawError?: string | null,
): CanonicalAccountErrorCode | null {
  const normalized = rawError?.trim();
  if (!normalized || !CANONICAL_ACCOUNT_ERROR_SET.has(normalized)) {
    return null;
  }
  return normalized as CanonicalAccountErrorCode;
}

export const signInSchema = z.object({
  identifier: z.string().trim().min(1, "auth.validation.identifierRequired").max(255),
  password: z.string().min(1, "auth.validation.passwordRequired").max(128),
});

export const updateProfileSchema = z.object({
  displayName: displayNameSchema,
  username: usernameSchema,
});

export const setOrChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, "auth.validation.passwordRequired").max(128).optional(),
  newPassword: passwordSchema,
});

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type SetOrChangePasswordInput = z.infer<typeof setOrChangePasswordSchema>;
