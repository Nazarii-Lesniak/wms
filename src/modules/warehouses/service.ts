import {
  consumeRateLimit,
  findAccountByEmailOrUsername,
  updateLastVisitedWarehouse,
} from "@/modules/auth";
import {
  type DatabaseTransaction,
  ResultRollbackError,
  withTransaction,
} from "@/shared/db/transaction";
import type { AppError, Result } from "@/shared/errors";
import { isValidUuid } from "@/shared/ids";
import {
  type CreatedInvitationResult,
  createInvitationUseCases,
  type InspectedInvitationResult,
} from "./application/invitations";
import type {
  AccessibleWarehouseItem,
  InvitationEntity,
  InvitationListItem,
  MemberListItem,
  MembershipEntity,
  PageResult,
  WarehouseEntity,
  WarehousesPorts,
} from "./application/ports";
import {
  createShellContextUseCases,
  type WarehouseShellContext,
} from "./application/shell-context";
import {
  createStaffManagementUseCases,
  type OperationalMemberDirectoryItem,
} from "./application/staff-management";
import {
  createWarehouseLifecycleUseCases,
  type PostLoginLandingResult,
} from "./application/warehouse-lifecycle";
import {
  type ActiveWorkBannerPayload,
  type ActiveWorkProviderPort,
  FLOOR_GUIDE_CHAPTER_IDS,
  FREE_TIER_QUOTAS,
  FULL_GUIDE_CHAPTER_IDS,
  filterGlossaryEntries,
  GLOSSARY_TERM_ACRONYMS,
  GLOSSARY_TERM_IDS,
  type GlossaryTermId,
  type GuideChapterId,
  getVisibleCommandPaletteItems,
  getVisibleGuideChapterIds,
  getVisibleNavigationGroups,
  type NavigationGroup,
  type NavigationItem,
  noopActiveWorkProvider,
  OPERATIONAL_ROLES,
  type OperationalRole,
  resolveSystemGuideScope,
  type SearchableGlossaryEntry,
  type SystemGuideScope,
  WAREHOUSE_ERROR_REASONS,
} from "./domain";
import {
  generateRawInvitationToken,
  hashInvitationToken,
  InvitationRepository,
} from "./infrastructure/invitation-repository";
import { MembershipRepository } from "./infrastructure/membership-repository";
import { acquireSandboxMutationSharedLockInTx } from "./infrastructure/sandbox-lock";
import { WarehouseRepository } from "./infrastructure/warehouse-repository";

export type {
  AccessibleWarehouseItem,
  ActiveWorkBannerPayload,
  ActiveWorkProviderPort,
  GlossaryTermId,
  GuideChapterId,
  InvitationListItem,
  MemberListItem,
  NavigationGroup,
  NavigationItem,
  OperationalMemberDirectoryItem,
  OperationalRole,
  PageResult,
  PostLoginLandingResult,
  SearchableGlossaryEntry,
  SystemGuideScope,
  WarehouseEntity,
  WarehouseShellContext,
};

export {
  FLOOR_GUIDE_CHAPTER_IDS,
  FREE_TIER_QUOTAS,
  FULL_GUIDE_CHAPTER_IDS,
  filterGlossaryEntries,
  GLOSSARY_TERM_ACRONYMS,
  GLOSSARY_TERM_IDS,
  getVisibleCommandPaletteItems,
  getVisibleGuideChapterIds,
  getVisibleNavigationGroups,
  noopActiveWorkProvider,
  OPERATIONAL_ROLES,
  resolveSystemGuideScope,
  WAREHOUSE_ERROR_REASONS,
};

import {
  CROSS_MODULE_PROVIDER_KEYS,
  getCrossModuleProviderOrDefault,
  setCrossModuleProvider,
} from "@/shared/runtime";

export function setActiveWorkProvider(provider: ActiveWorkProviderPort): void {
  setCrossModuleProvider(CROSS_MODULE_PROVIDER_KEYS.WAREHOUSES_ACTIVE_WORK, provider);
}

export function buildDefaultWarehousesPorts(): WarehousesPorts {
  const warehouseRepository = new WarehouseRepository();
  const membershipRepository = new MembershipRepository();
  const invitationRepository = new InvitationRepository();

  return {
    runInTransaction: (work) => withTransaction((transaction) => work(transaction)),
    warehouses: {
      lockUserRowForUpdate: (tx, userId) =>
        warehouseRepository.lockUserRowForUpdate(
          tx as Parameters<typeof warehouseRepository.lockUserRowForUpdate>[0],
          userId,
        ),
      lockWarehouseRowForUpdate: (tx, warehouseId) =>
        warehouseRepository.lockWarehouseRowForUpdate(
          tx as Parameters<typeof warehouseRepository.lockWarehouseRowForUpdate>[0],
          warehouseId,
        ),
      findById: (warehouseId) => warehouseRepository.findById(warehouseId),
      countOwnedCustomWarehouses: (tx, ownerId) =>
        warehouseRepository.countOwnedCustomWarehouses(
          tx as Parameters<typeof warehouseRepository.countOwnedCustomWarehouses>[0],
          ownerId,
        ),
      countOwnedCustomWarehousesReadOnly: (ownerId) =>
        warehouseRepository.countOwnedCustomWarehousesReadOnly(ownerId),
      listAccessibleWarehouses: (userId, pagination) =>
        warehouseRepository.listAccessibleWarehouses(userId, pagination),
      createWarehouseWithOwnerSeat: (tx, input) =>
        warehouseRepository.createWarehouseWithOwnerSeat(
          tx as Parameters<typeof warehouseRepository.createWarehouseWithOwnerSeat>[0],
          input,
        ),
      updateWarehouseMetadata: (tx, warehouseId, input) =>
        warehouseRepository.updateWarehouseMetadata(
          tx as Parameters<typeof warehouseRepository.updateWarehouseMetadata>[0],
          warehouseId,
          input,
        ),
      deleteWarehouseCascade: (tx, warehouseId) =>
        warehouseRepository.deleteWarehouseCascade(
          tx as Parameters<typeof warehouseRepository.deleteWarehouseCascade>[0],
          warehouseId,
        ),
      acquireSandboxMutationSharedLockInTx: (tx, warehouseId, isSandbox) =>
        acquireSandboxMutationSharedLockInTx(tx, warehouseId, isSandbox),
    },
    memberships: {
      findByWarehouseAndUser: (warehouseId, userId) =>
        membershipRepository.findByWarehouseAndUser(warehouseId, userId),
      findByWarehouseAndUserInTx: (tx, warehouseId, userId) =>
        membershipRepository.findByWarehouseAndUserInTx(
          tx as Parameters<typeof membershipRepository.findByWarehouseAndUserInTx>[0],
          warehouseId,
          userId,
        ),
      findByIdInTx: (tx, warehouseId, membershipId) =>
        membershipRepository.findByIdInTx(
          tx as Parameters<typeof membershipRepository.findByIdInTx>[0],
          warehouseId,
          membershipId,
        ),
      countWarehouseMembers: (tx, warehouseId) =>
        membershipRepository.countWarehouseMembers(
          tx as Parameters<typeof membershipRepository.countWarehouseMembers>[0],
          warehouseId,
        ),
      countWarehouseMembersReadOnly: (warehouseId) =>
        membershipRepository.countWarehouseMembersReadOnly(warehouseId),
      countSystemAdministrators: (tx, warehouseId) =>
        membershipRepository.countSystemAdministrators(
          tx as Parameters<typeof membershipRepository.countSystemAdministrators>[0],
          warehouseId,
        ),
      listWarehouseMembers: (warehouseId, pagination) =>
        membershipRepository.listWarehouseMembers(warehouseId, pagination),
      insertMembership: (tx, input) =>
        membershipRepository.insertMembership(
          tx as Parameters<typeof membershipRepository.insertMembership>[0],
          input,
        ),
      updateActiveRole: (warehouseId, userId, activeRole) =>
        membershipRepository.updateActiveRole(warehouseId, userId, activeRole),
      updateActiveRoleInTx: (tx, warehouseId, userId, activeRole) =>
        membershipRepository.updateActiveRoleInTx(
          tx as Parameters<typeof membershipRepository.updateActiveRoleInTx>[0],
          warehouseId,
          userId,
          activeRole,
        ),
      clearRoleClampedNotice: (warehouseId, userId) =>
        membershipRepository.clearRoleClampedNotice(warehouseId, userId),
      updateGrantedRoles: (
        tx,
        warehouseId,
        membershipId,
        grantedRoles,
        nextActiveRole,
        roleClampedNoticePending,
      ) =>
        membershipRepository.updateGrantedRoles(
          tx as Parameters<typeof membershipRepository.updateGrantedRoles>[0],
          warehouseId,
          membershipId,
          grantedRoles,
          nextActiveRole,
          roleClampedNoticePending,
        ),
      deleteMembership: (tx, warehouseId, membershipId) =>
        membershipRepository.deleteMembership(
          tx as Parameters<typeof membershipRepository.deleteMembership>[0],
          warehouseId,
          membershipId,
        ),
    },
    invitations: {
      countUnexpiredPending: (tx, warehouseId) =>
        invitationRepository.countUnexpiredPending(
          tx as Parameters<typeof invitationRepository.countUnexpiredPending>[0],
          warehouseId,
        ),
      countUnexpiredPendingReadOnly: (warehouseId) =>
        invitationRepository.countUnexpiredPendingReadOnly(warehouseId),
      listWarehouseInvitations: (warehouseId, pagination) =>
        invitationRepository.listWarehouseInvitations(warehouseId, pagination),
      insertInvitation: (tx, input) =>
        invitationRepository.insertInvitation(
          tx as Parameters<typeof invitationRepository.insertInvitation>[0],
          input,
        ),
      findByTokenHash: (tokenHash) => invitationRepository.findByTokenHash(tokenHash),
      redeemAtomically: (tx, tokenHash, redeemedByUserId) =>
        invitationRepository.redeemAtomically(
          tx as Parameters<typeof invitationRepository.redeemAtomically>[0],
          tokenHash,
          redeemedByUserId,
        ),
      revokePending: (tx, warehouseId, invitationId) =>
        invitationRepository.revokePending(
          tx as Parameters<typeof invitationRepository.revokePending>[0],
          warehouseId,
          invitationId,
        ),
    },
    auth: {
      findAccountByEmailOrUsername,
      consumeRateLimit,
      updateLastVisitedWarehouse,
    },
    activeWorkProvider: getCrossModuleProviderOrDefault<ActiveWorkProviderPort>(
      CROSS_MODULE_PROVIDER_KEYS.WAREHOUSES_ACTIVE_WORK,
      noopActiveWorkProvider,
    ),
  };
}

export async function lockWarehouseForUpdate(
  transaction: DatabaseTransaction,
  warehouseId: string,
): Promise<{ readonly id: string; readonly isSandbox: boolean } | null> {
  const repository = new WarehouseRepository();
  const existing = await repository.findWarehouseIsSandboxInTx(transaction, warehouseId);
  if (!existing) {
    return null;
  }
  if (existing.isSandbox) {
    const lockResult = await acquireSandboxMutationSharedLockInTx(transaction, warehouseId, true);
    if (!lockResult.ok) {
      throw new ResultRollbackError(lockResult);
    }
  }
  const warehouse = await repository.lockWarehouseRowForUpdate(transaction, warehouseId);
  if (!warehouse) {
    return null;
  }
  return {
    id: warehouse.id,
    isSandbox: warehouse.isSandbox,
  };
}

export async function listAccessibleWarehouses(
  userId: string,
  pagination?: { readonly after?: string; readonly limit?: number },
): Promise<Result<PageResult<AccessibleWarehouseItem>, AppError>> {
  return createWarehouseLifecycleUseCases(buildDefaultWarehousesPorts()).listAccessibleWarehouses(
    userId,
    pagination,
  );
}

export async function countOwnedCustomWarehouses(userId: string): Promise<number> {
  return createWarehouseLifecycleUseCases(buildDefaultWarehousesPorts()).countOwnedCustomWarehouses(
    userId,
  );
}

export async function resolvePostLoginLanding(
  userId: string,
  lastVisitedWarehouseId: string | null,
): Promise<PostLoginLandingResult> {
  return createWarehouseLifecycleUseCases(buildDefaultWarehousesPorts()).resolvePostLoginLanding(
    userId,
    lastVisitedWarehouseId,
  );
}

export async function createCustomWarehouse(
  userId: string,
  input: { readonly name: string; readonly address?: string | null },
): Promise<Result<WarehouseEntity, AppError>> {
  return createWarehouseLifecycleUseCases(buildDefaultWarehousesPorts()).createCustomWarehouse(
    userId,
    input,
  );
}

export async function updateWarehouseMetadata(
  userId: string,
  warehouseId: string,
  input: { readonly name: string; readonly address?: string | null },
): Promise<Result<WarehouseEntity, AppError>> {
  return createWarehouseLifecycleUseCases(buildDefaultWarehousesPorts()).updateWarehouseMetadata(
    userId,
    warehouseId,
    input,
  );
}

export async function deleteWarehouseInDangerZone(
  userId: string,
  warehouseId: string,
  input: { readonly confirmationName: string },
): Promise<Result<PostLoginLandingResult, AppError>> {
  return createWarehouseLifecycleUseCases(
    buildDefaultWarehousesPorts(),
  ).deleteWarehouseInDangerZone(userId, warehouseId, input);
}

export async function leaveWarehouse(
  userId: string,
  warehouseId: string,
): Promise<Result<PostLoginLandingResult, AppError>> {
  return createWarehouseLifecycleUseCases(buildDefaultWarehousesPorts()).leaveWarehouse(
    userId,
    warehouseId,
  );
}

export async function getWarehouseShellContext(
  userId: string,
  warehouseId: string,
  options?: { readonly consumeClampedNotice?: boolean },
): Promise<Result<WarehouseShellContext, AppError>> {
  return createShellContextUseCases(buildDefaultWarehousesPorts()).getWarehouseShellContext(
    userId,
    warehouseId,
    options,
  );
}

export async function requireWarehouseContext(
  userId: string,
  warehouseId: string,
): Promise<Result<WarehouseShellContext, AppError>> {
  return getWarehouseShellContext(userId, warehouseId, { consumeClampedNotice: false });
}

export async function switchActiveRole(
  userId: string,
  warehouseId: string,
  input: { readonly targetRole: OperationalRole },
): Promise<Result<WarehouseShellContext, AppError>> {
  return createShellContextUseCases(buildDefaultWarehousesPorts()).switchActiveRole(
    userId,
    warehouseId,
    input,
  );
}

export function assertRole(
  context: WarehouseShellContext,
  allowedRoles: readonly OperationalRole[],
): Result<void, AppError> {
  return createShellContextUseCases(buildDefaultWarehousesPorts()).assertRole(
    context,
    allowedRoles,
  );
}

const defaultTokenHelpers = {
  generateRawToken: generateRawInvitationToken,
  hashToken: hashInvitationToken,
};

export async function listWarehouseMembers(
  callerUserId: string,
  warehouseId: string,
  pagination?: { readonly after?: string; readonly limit?: number },
): Promise<Result<PageResult<MemberListItem>, AppError>> {
  return createStaffManagementUseCases(buildDefaultWarehousesPorts()).listWarehouseMembers(
    callerUserId,
    warehouseId,
    pagination,
  );
}

export async function listWarehouseOperationalMembers(
  callerUserId: string,
  warehouseId: string,
  options?: { readonly role?: OperationalRole; readonly limit?: number },
): Promise<Result<readonly OperationalMemberDirectoryItem[], AppError>> {
  return createStaffManagementUseCases(
    buildDefaultWarehousesPorts(),
  ).listWarehouseOperationalMembers(callerUserId, warehouseId, options);
}

export async function directAddWarehouseMember(
  callerUserId: string,
  warehouseId: string,
  input: { readonly identifier: string; readonly grantedRoles: readonly OperationalRole[] },
): Promise<Result<MembershipEntity, AppError>> {
  return createStaffManagementUseCases(buildDefaultWarehousesPorts()).directAddWarehouseMember(
    callerUserId,
    warehouseId,
    input,
  );
}

export async function updateMemberRoles(
  callerUserId: string,
  warehouseId: string,
  membershipId: string,
  input: { readonly grantedRoles: readonly OperationalRole[] },
): Promise<Result<MembershipEntity, AppError>> {
  return createStaffManagementUseCases(buildDefaultWarehousesPorts()).updateMemberRoles(
    callerUserId,
    warehouseId,
    membershipId,
    input,
  );
}

export async function removeWarehouseMember(
  callerUserId: string,
  warehouseId: string,
  membershipId: string,
): Promise<Result<void, AppError>> {
  return createStaffManagementUseCases(buildDefaultWarehousesPorts()).removeWarehouseMember(
    callerUserId,
    warehouseId,
    membershipId,
  );
}

export async function listWarehouseInvitations(
  callerUserId: string,
  warehouseId: string,
  pagination?: { readonly after?: string; readonly limit?: number },
): Promise<Result<PageResult<InvitationListItem>, AppError>> {
  return createInvitationUseCases(
    buildDefaultWarehousesPorts(),
    defaultTokenHelpers,
  ).listWarehouseInvitations(callerUserId, warehouseId, pagination);
}

export async function createPendingInvitation(
  callerUserId: string,
  warehouseId: string,
  input: { readonly grantedRoles: readonly OperationalRole[] },
): Promise<Result<CreatedInvitationResult, AppError>> {
  return createInvitationUseCases(
    buildDefaultWarehousesPorts(),
    defaultTokenHelpers,
  ).createPendingInvitation(callerUserId, warehouseId, input);
}

export async function revokePendingInvitation(
  callerUserId: string,
  warehouseId: string,
  invitationId: string,
): Promise<Result<InvitationEntity, AppError>> {
  return createInvitationUseCases(
    buildDefaultWarehousesPorts(),
    defaultTokenHelpers,
  ).revokePendingInvitation(callerUserId, warehouseId, invitationId);
}

export async function inspectPendingInvitation(
  rawToken: string,
  viewerUserId: string | null,
): Promise<Result<InspectedInvitationResult, AppError>> {
  return createInvitationUseCases(
    buildDefaultWarehousesPorts(),
    defaultTokenHelpers,
  ).inspectPendingInvitation(rawToken, viewerUserId);
}

export async function redeemPendingInvitation(
  callerUserId: string,
  rawToken: string,
): Promise<Result<MembershipEntity, AppError>> {
  return createInvitationUseCases(
    buildDefaultWarehousesPorts(),
    defaultTokenHelpers,
  ).redeemPendingInvitation(callerUserId, rawToken);
}

export async function countOtherActiveRoleHoldersInTx(
  transaction: DatabaseTransaction,
  warehouseId: string,
  excludedUserId: string,
  targetRole: OperationalRole,
): Promise<number> {
  if (!isValidUuid(warehouseId) || !isValidUuid(excludedUserId)) {
    return 0;
  }
  return new MembershipRepository().countOtherActiveRoleHoldersInTx(
    transaction,
    warehouseId,
    excludedUserId,
    targetRole,
  );
}

export type {
  CreatedInvitationResult,
  InspectedInvitationResult,
  InvitationEntity,
  MembershipEntity,
};
