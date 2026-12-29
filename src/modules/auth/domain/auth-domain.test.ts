import { describe, expect, it } from "vitest";
import { APP_ERROR_CODES } from "@/shared/errors";
import { AUTH_ERROR_REASONS, evaluateEmailCollision, RATE_LIMIT_POLICIES } from "./policies";
import {
  deriveInitialDisplayName,
  generateAutoUsername,
  generateDeterministicUsername,
  normalizeIdentifier,
} from "./username";
import {
  isAllowedAccountCallbackPath,
  sanitizeCanonicalAccountError,
  signInSchema,
  signUpSchema,
  USERNAME_PATTERN,
  updateProfileSchema,
} from "./validation";

describe("T3: auth domain invariants, rate-limit policies, and error codes", () => {
  it("exposes UNAUTHORIZED, CONFLICT, and RATE_LIMITED in APP_ERROR_CODES", () => {
    expect(APP_ERROR_CODES).toContain("UNAUTHORIZED");
    expect(APP_ERROR_CODES).toContain("CONFLICT");
    expect(APP_ERROR_CODES).toContain("RATE_LIMITED");
  });

  it("validates 3-field sign-up (email, password, confirmPassword) and rejects mismatch or short password", () => {
    const valid = signUpSchema.safeParse({
      email: "  Admin@Warehouse.UA ",
      password: "Password123!",
      confirmPassword: "Password123!",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.email).toBe("admin@warehouse.ua");
      expect("username" in valid.data).toBe(false);
    }

    const mismatch = signUpSchema.safeParse({
      email: "admin@warehouse.ua",
      password: "Password123!",
      confirmPassword: "DifferentPassword!",
    });
    expect(mismatch.success).toBe(false);
    if (!mismatch.success) {
      expect(mismatch.error.flatten().fieldErrors.confirmPassword).toBeDefined();
    }

    expect(
      signUpSchema.safeParse({
        email: "bad-email",
        password: "short",
        confirmPassword: "short",
      }).success,
    ).toBe(false);

    expect(USERNAME_PATTERN.test("кирилиця")).toBe(false);
    expect(USERNAME_PATTERN.test("has space")).toBe(false);
    expect(USERNAME_PATTERN.test("a".repeat(31))).toBe(false);
    expect(USERNAME_PATTERN.test("valid_user-99")).toBe(true);
  });

  it("validates sign-in and profile update inputs and normalizes identifiers case-insensitively", () => {
    expect(normalizeIdentifier("  Admin@Test.UA  ")).toBe("admin@test.ua");
    expect(
      signInSchema.safeParse({ identifier: "Admin_01", password: "Password123" }).success,
    ).toBe(true);
    expect(signInSchema.safeParse({ identifier: " ", password: "" }).success).toBe(false);
    expect(
      updateProfileSchema.safeParse({ displayName: "New Name", username: "new_user-2" }).success,
    ).toBe(true);
  });

  it("generates sanitized unique auto-usernames matching ^[A-Za-z0-9_-]{3,30}$ even for non-ASCII inputs", () => {
    const fromEmail = generateAutoUsername({
      email: "Olena.Koval+test@gmail.com",
      displayName: "Олена Коваль",
      suffix: "ab12",
    });
    expect(USERNAME_PATTERN.test(fromEmail)).toBe(true);
    expect(fromEmail.length).toBeLessThanOrEqual(30);

    const fromNonAscii = generateAutoUsername({
      email: "+++@gmail.com",
      displayName: "Олена Коваль",
      suffix: "xy98",
    });
    expect(USERNAME_PATTERN.test(fromNonAscii)).toBe(true);
    expect(fromNonAscii.startsWith("user_")).toBe(true);

    expect(generateDeterministicUsername("Olena.Koval+test@gmail.com", 0)).toBe("olena_koval_test");
    expect(generateDeterministicUsername("Olena.Koval+test@gmail.com", 1)).toBe(
      "olena_koval_test_2",
    );
    expect(generateDeterministicUsername("+++@example.test", 0)).toBe("user");
    expect(generateDeterministicUsername("+++@example.test", 1)).toBe("user_2");
    expect(
      generateDeterministicUsername(`${"a".repeat(40)}@example.test`, 2).length,
    ).toBeLessThanOrEqual(30);
    expect(deriveInitialDisplayName("olena.koval+ops@example.test")).toBe("olena koval ops");
    expect(deriveInitialDisplayName("+++@example.test")).toBe("User");
    expect(deriveInitialDisplayName(`${"a".repeat(50)}@example.test`).length).toBeLessThanOrEqual(
      32,
    );
  });

  it("enforces same-origin Account Settings callback allowlist and canonical ?error= allowlist", () => {
    expect(isAllowedAccountCallbackPath("/uk/account")).toBe(true);
    expect(isAllowedAccountCallbackPath("/en/w/0194f6a0-0000-7000-8000-000000000001/account")).toBe(
      true,
    );
    expect(isAllowedAccountCallbackPath("https://evil.test/uk/account")).toBe(false);
    expect(isAllowedAccountCallbackPath("//evil.test/uk/account")).toBe(false);
    expect(isAllowedAccountCallbackPath("/uk/w/not-a-uuid/account")).toBe(false);

    expect(sanitizeCanonicalAccountError("access_denied")).toBe("access_denied");
    expect(sanitizeCanonicalAccountError("account_already_linked_to_different_user")).toBe(
      "account_already_linked_to_different_user",
    );
    expect(sanitizeCanonicalAccountError("<script>alert(1)</script>")).toBeNull();
    expect(sanitizeCanonicalAccountError("")).toBeNull();
  });

  it("enforces bidirectional unverified-email vs Google OAuth collision rules", () => {
    const googleHitsUnverifiedPassword = evaluateEmailCollision({
      incomingMethod: "google",
      existingUser: {
        emailVerified: false,
        providers: ["credential"],
      },
    });
    expect(googleHitsUnverifiedPassword.ok).toBe(false);
    if (!googleHitsUnverifiedPassword.ok) {
      expect(googleHitsUnverifiedPassword.error.code).toBe("CONFLICT");
      expect(googleHitsUnverifiedPassword.error.details?.reason).toBe(
        AUTH_ERROR_REASONS.UNVERIFIED_EMAIL_COLLISION,
      );
    }

    const passwordHitsGoogle = evaluateEmailCollision({
      incomingMethod: "credential",
      existingUser: {
        emailVerified: true,
        providers: ["google"],
      },
    });
    expect(passwordHitsGoogle.ok).toBe(false);
    if (!passwordHitsGoogle.ok) {
      expect(passwordHitsGoogle.error.code).toBe("CONFLICT");
      expect(passwordHitsGoogle.error.details?.reason).toBe(
        AUTH_ERROR_REASONS.GOOGLE_EMAIL_COLLISION,
      );
    }

    const googleHitsExistingGoogle = evaluateEmailCollision({
      incomingMethod: "google",
      existingUser: {
        emailVerified: true,
        providers: ["google"],
      },
    });
    expect(googleHitsExistingGoogle.ok).toBe(true);
  });

  it("defines canonical rate-limit policies matching spec §6.1", () => {
    expect(RATE_LIMIT_POLICIES.sign_in_pair).toEqual({
      scope: "sign_in_pair",
      maxAttempts: 10,
      windowSeconds: 900,
    });
    expect(RATE_LIMIT_POLICIES.sign_in_ip).toEqual({
      scope: "sign_in_ip",
      maxAttempts: 50,
      windowSeconds: 900,
    });
    expect(RATE_LIMIT_POLICIES.sign_up_ip).toEqual({
      scope: "sign_up_ip",
      maxAttempts: 10,
      windowSeconds: 900,
    });
    expect(RATE_LIMIT_POLICIES.direct_add_user).toEqual({
      scope: "direct_add_user",
      maxAttempts: 10,
      windowSeconds: 60,
    });
  });
});
