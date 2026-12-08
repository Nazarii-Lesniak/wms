import type { RateLimitScope } from "../domain";
import type { AuthPorts, AuthUserRecord } from "./ports";

export function createAuthFacadeHelpers(ports: AuthPorts) {
  return {
    async findAccountByEmailOrUsername(rawIdentifier: string): Promise<AuthUserRecord | null> {
      return ports.users.findByEmailOrUsername(rawIdentifier);
    },

    async consumeRateLimit(input: { readonly scope: RateLimitScope; readonly rawKey: string }) {
      return ports.rateLimits.consumeAttempt(input);
    },

    async updateLastVisitedWarehouse(userId: string, warehouseId: string | null): Promise<void> {
      await ports.users.updateLastVisitedWarehouse(userId, warehouseId);
    },
  };
}
