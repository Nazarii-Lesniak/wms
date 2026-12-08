import { describe, expect, it } from "vitest";
import { buildBetterAuthOptions } from "./better-auth";

describe("better-auth configuration invariants (R2-01, R2-02)", () => {
  it("allows OAuth user creation before username hook runs and disables direct HTTP credential/profile routes", () => {
    const options = buildBetterAuthOptions({
      secret: "0123456789abcdef0123456789abcdef",
      baseURL: "http://localhost:3000",
    });

    expect(options.user?.additionalFields?.username?.required).toBe(false);
    expect(options.disabledPaths).toEqual(
      expect.arrayContaining([
        "/sign-in/email",
        "/sign-up/email",
        "/update-user",
        "/change-password",
      ]),
    );
  });
});
