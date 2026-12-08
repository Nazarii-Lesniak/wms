import type { OperationalRole } from "../domain";

export interface WarehouseSettingsPosture {
  readonly canEditMetadata: boolean;
  readonly canSeeDangerZone: boolean;
  readonly canLeaveWarehouse: boolean;
}

export function resolveSettingsPosture(input: {
  readonly isOwner: boolean;
  readonly activeRole: OperationalRole;
}): WarehouseSettingsPosture {
  const isActiveAdmin = input.activeRole === "system_administrator";
  return {
    canEditMetadata: isActiveAdmin,
    canSeeDangerZone: input.isOwner && isActiveAdmin,
    canLeaveWarehouse: !input.isOwner,
  };
}

export function buildInvitationSharePath(locale: string, rawToken: string): string {
  return `/${locale}/invite/${encodeURIComponent(rawToken)}`;
}
