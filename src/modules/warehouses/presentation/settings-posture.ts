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
  return {
    canEditMetadata: input.isOwner || input.activeRole === "system_administrator",
    canSeeDangerZone: input.isOwner,
    canLeaveWarehouse: !input.isOwner,
  };
}

export function buildInvitationSharePath(locale: string, rawToken: string): string {
  return `/${locale}/invite/${encodeURIComponent(rawToken)}`;
}
