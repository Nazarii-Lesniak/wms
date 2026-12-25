import type { AuthUserRecord, RateLimitScope } from "@/modules/auth";
import type { AppError, Result } from "@/shared/errors";
import type { ActiveWorkProviderPort, OperationalRole } from "../domain";

export interface WarehouseEntity {
  readonly id: string;
  readonly ownerId: string;
  readonly name: string;
  readonly address: string | null;
  readonly timezone: string;
  readonly isSandbox: boolean;
  readonly sandboxSeededAt?: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface MembershipEntity {
  readonly id: string;
  readonly warehouseId: string;
  readonly userId: string;
  readonly isOwner: boolean;
  readonly grantedRoles: readonly string[];
  readonly activeRole: string;
  readonly roleClampedNoticePending: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface InvitationEntity {
  readonly id: string;
  readonly warehouseId: string;
  readonly createdByUserId: string | null;
  readonly tokenHash: string;
  readonly grantedRoles: readonly string[];
  readonly status: string;
  readonly expiresAt: Date;
  readonly redeemedByUserId: string | null;
  readonly redeemedAt: Date | null;
  readonly revokedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface AccessibleWarehouseItem {
  readonly warehouse: WarehouseEntity;
  readonly membership: {
    readonly id: string;
    readonly isOwner: boolean;
    readonly grantedRoles: readonly OperationalRole[];
    readonly activeRole: OperationalRole;
  };
}

export interface MemberListItem {
  readonly id: string;
  readonly warehouseId: string;
  readonly userId: string;
  readonly email: string;
  readonly username: string;
  readonly displayName: string;
  readonly isOwner: boolean;
  readonly grantedRoles: readonly OperationalRole[];
  readonly activeRole: OperationalRole;
  readonly createdAt: Date;
}

export interface InvitationListItem {
  readonly id: string;
  readonly warehouseId: string;
  readonly grantedRoles: readonly OperationalRole[];
  readonly status: "pending" | "redeemed" | "revoked";
  readonly displayStatus: "pending" | "redeemed" | "revoked" | "expired";
  readonly expiresAt: Date;
  readonly createdAt: Date;
  readonly redeemedAt: Date | null;
  readonly revokedAt: Date | null;
}

export interface PageResult<TItem> {
  readonly items: readonly TItem[];
  readonly nextCursor: string | null;
}

export interface WarehousesPorts {
  runInTransaction<TResult>(work: (transaction: unknown) => Promise<TResult>): Promise<TResult>;
  readonly warehouses: {
    lockUserRowForUpdate(transaction: unknown, userId: string): Promise<void>;
    lockWarehouseRowForUpdate(
      transaction: unknown,
      warehouseId: string,
    ): Promise<WarehouseEntity | null>;
    findById(warehouseId: string): Promise<WarehouseEntity | null>;
    countOwnedCustomWarehouses(transaction: unknown, ownerId: string): Promise<number>;
    countOwnedCustomWarehousesReadOnly(ownerId: string): Promise<number>;
    listAccessibleWarehouses(
      userId: string,
      pagination: { readonly after?: string; readonly limit: number },
    ): Promise<PageResult<AccessibleWarehouseItem>>;
    createWarehouseWithOwnerSeat(
      transaction: unknown,
      input: {
        readonly ownerId: string;
        readonly name: string;
        readonly address: string | null;
        readonly timezone: string;
      },
    ): Promise<{ readonly warehouse: WarehouseEntity; readonly membership: MembershipEntity }>;
    updateWarehouseMetadata(
      transaction: unknown,
      warehouseId: string,
      input: { readonly name: string; readonly address: string | null; readonly timezone: string },
    ): Promise<WarehouseEntity | null>;
    deleteWarehouseCascade(transaction: unknown, warehouseId: string): Promise<boolean>;
    acquireSandboxMutationSharedLockInTx?(
      transaction: unknown,
      warehouseId: string,
      isSandbox: boolean,
    ): Promise<Result<void, AppError>>;
  };
  readonly memberships: {
    findByWarehouseAndUser(warehouseId: string, userId: string): Promise<MembershipEntity | null>;
    findByWarehouseAndUserInTx(
      transaction: unknown,
      warehouseId: string,
      userId: string,
    ): Promise<MembershipEntity | null>;
    findByIdInTx(
      transaction: unknown,
      warehouseId: string,
      membershipId: string,
    ): Promise<MembershipEntity | null>;
    countWarehouseMembers(transaction: unknown, warehouseId: string): Promise<number>;
    countWarehouseMembersReadOnly(warehouseId: string): Promise<number>;
    countSystemAdministrators(transaction: unknown, warehouseId: string): Promise<number>;
    listWarehouseMembers(
      warehouseId: string,
      pagination: { readonly after?: string; readonly limit: number },
    ): Promise<PageResult<MemberListItem>>;
    insertMembership(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly userId: string;
        readonly isOwner: boolean;
        readonly grantedRoles: readonly OperationalRole[];
        readonly activeRole: OperationalRole;
      },
    ): Promise<MembershipEntity>;
    updateActiveRole(
      warehouseId: string,
      userId: string,
      activeRole: OperationalRole,
    ): Promise<MembershipEntity | null>;
    updateActiveRoleInTx(
      transaction: unknown,
      warehouseId: string,
      userId: string,
      activeRole: OperationalRole,
    ): Promise<MembershipEntity | null>;
    clearRoleClampedNotice(warehouseId: string, userId: string): Promise<boolean>;
    updateGrantedRoles(
      transaction: unknown,
      warehouseId: string,
      membershipId: string,
      grantedRoles: readonly OperationalRole[],
      nextActiveRole: OperationalRole,
      roleClampedNoticePending: boolean,
    ): Promise<MembershipEntity | null>;
    deleteMembership(
      transaction: unknown,
      warehouseId: string,
      membershipId: string,
    ): Promise<boolean>;
  };
  readonly invitations: {
    countUnexpiredPending(transaction: unknown, warehouseId: string): Promise<number>;
    countUnexpiredPendingReadOnly(warehouseId: string): Promise<number>;
    listWarehouseInvitations(
      warehouseId: string,
      pagination: { readonly after?: string; readonly limit: number },
    ): Promise<PageResult<InvitationListItem>>;
    insertInvitation(
      transaction: unknown,
      input: {
        readonly warehouseId: string;
        readonly createdByUserId: string;
        readonly tokenHash: string;
        readonly grantedRoles: readonly OperationalRole[];
        readonly expiresAt: Date;
      },
    ): Promise<InvitationEntity>;
    findByTokenHash(tokenHash: string): Promise<{
      readonly invitation: InvitationEntity;
      readonly warehouseName: string;
    } | null>;
    redeemAtomically(
      transaction: unknown,
      tokenHash: string,
      redeemedByUserId: string,
    ): Promise<InvitationEntity | null>;
    revokePending(
      transaction: unknown,
      warehouseId: string,
      invitationId: string,
    ): Promise<InvitationEntity | null>;
  };
  readonly auth: {
    findAccountByEmailOrUsername(rawIdentifier: string): Promise<AuthUserRecord | null>;
    consumeRateLimit(input: { readonly scope: RateLimitScope; readonly rawKey: string }): Promise<{
      readonly allowed: boolean;
      readonly attemptCount: number;
      readonly maxAttempts: number;
      readonly retryAfterSeconds: number;
    }>;
    updateLastVisitedWarehouse(userId: string, warehouseId: string | null): Promise<void>;
  };
  readonly activeWorkProvider: ActiveWorkProviderPort;
}
