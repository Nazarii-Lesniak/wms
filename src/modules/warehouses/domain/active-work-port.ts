import type { OperationalRole } from "./roles";

export interface ActiveWorkBannerPayload {
  readonly kind: "task" | "cart";
  readonly owningRole: OperationalRole;
  readonly summary: string;
  readonly resumePath: string;
}

/**
 * IoC read-only port owned by the warehouses module (ADR-0006).
 * Future inbound/outbound/tasks modules implement this port to surface
 * in-progress floor tasks or non-empty virtual carts across role switches.
 */
export interface ActiveWorkProviderPort {
  getActiveWorkForMember(
    userId: string,
    warehouseId: string,
  ): Promise<ActiveWorkBannerPayload | null>;
  hasActiveWorkInTx?(transaction: unknown, warehouseId: string, userId: string): Promise<boolean>;
}

export const noopActiveWorkProvider: ActiveWorkProviderPort = {
  async getActiveWorkForMember(): Promise<ActiveWorkBannerPayload | null> {
    return null;
  },
};

export function resolveActiveWorkBanner(
  activeRole: OperationalRole,
  activeWork: ActiveWorkBannerPayload | null,
): ActiveWorkBannerPayload | null {
  if (!activeWork) {
    return null;
  }
  if (activeWork.owningRole === activeRole) {
    return null;
  }
  return activeWork;
}
