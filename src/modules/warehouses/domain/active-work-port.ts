import type { OperationalRole } from "./roles";

export type ActiveWorkItem =
  | {
      readonly kind: "pick_task";
      readonly owningRole: "picker";
      readonly taskId: string;
      readonly orderNumber: string | null;
      readonly shortId: string;
      readonly resumePath: string;
    }
  | {
      readonly kind: "putback_task";
      readonly owningRole: "picker";
      readonly taskId: string;
      readonly binAddress: string | null;
      readonly quantity: number | null;
      readonly shortId: string;
      readonly resumePath: string;
    }
  | {
      readonly kind: "putaway_task";
      readonly owningRole: "picker";
      readonly taskId: string;
      readonly binAddress: string | null;
      readonly quantity: number | null;
      readonly shortId: string;
      readonly resumePath: string;
    }
  | {
      readonly kind: "recount_task";
      readonly owningRole: "inventory_auditor";
      readonly taskId: string;
      readonly binAddress: string | null;
      readonly shortId: string;
      readonly resumePath: string;
    }
  | {
      readonly kind: "virtual_cart";
      readonly owningRole: "picker";
      readonly itemCount?: number;
      readonly resumePath: string;
    };

/**
 * IoC read-only port owned by the warehouses module (ADR-0001 / ADR-0006).
 * Returns structured multi-role active-work items without pre-formatted English copy;
 * client presentation localizes each item via next-intl.
 */
export interface ActiveWorkProviderPort {
  getActiveWorkForMember(userId: string, warehouseId: string): Promise<readonly ActiveWorkItem[]>;
  hasActiveWorkInTx?(transaction: unknown, warehouseId: string, userId: string): Promise<boolean>;
}

export const noopActiveWorkProvider: ActiveWorkProviderPort = {
  async getActiveWorkForMember(): Promise<readonly ActiveWorkItem[]> {
    return [];
  },
};

export function resolveActiveWorkBanner(
  activeRole: OperationalRole,
  activeWork: readonly ActiveWorkItem[],
): readonly ActiveWorkItem[] {
  return activeWork.filter((item) => item.owningRole !== activeRole);
}
