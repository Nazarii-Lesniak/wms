import type { AppError } from "@/shared/errors";

const REASON_TO_MESSAGE_KEY: Readonly<Record<string, string>> = {
  "warehouses.owned_warehouse_limit_reached":
    "errors.reasons.warehouses_owned_warehouse_quota_reached",
  "warehouses.seat_limit_reached": "errors.reasons.warehouses_seat_quota_reached",
  "warehouses.direct_add_unavailable": "errors.reasons.warehouses_direct_add_unavailable",
  "warehouses.danger_zone_name_mismatch": "errors.reasons.warehouses_confirmation_name_mismatch",
  "warehouses.owner_cannot_leave": "errors.reasons.warehouses_owner_cannot_leave",
  "warehouses.cannot_edit_owner": "errors.reasons.warehouses_cannot_edit_owner",
  "warehouses.cannot_remove_owner": "errors.reasons.warehouses_cannot_remove_owner",
  "warehouses.zero_roles_forbidden": "errors.reasons.warehouses_zero_roles_forbidden",
  "warehouses.last_admin_protected": "errors.reasons.warehouses_last_admin_protected",
  "warehouses.invitation_invalid": "errors.reasons.warehouses_invitation_invalid",
  "warehouses.invitation_not_pending": "errors.reasons.warehouses_invitation_not_pending",
  "warehouses.already_member": "errors.reasons.warehouses_already_member",
  "warehouses.owner_required": "errors.reasons.warehouses_owner_required",
  "warehouses.ungranted_role": "errors.reasons.warehouses_ungranted_role",
  "auth.rate_limited": "errors.reasons.auth_rate_limited",
  "sandbox.invite_blocked": "errors.reasons.sandbox_invite_blocked",
  "sandbox.reset_in_progress": "errors.reasons.sandbox_reset_in_progress",
  "sandbox.owner_required": "errors.reasons.sandbox_owner_required",
  "sandbox.not_sandbox_warehouse": "errors.reasons.sandbox_not_sandbox_warehouse",
  "sandbox.reset_cooldown_active": "errors.reasons.sandbox_reset_cooldown_active",
};

export function resolveWarehouseErrorKey(error: AppError): string {
  const reason = typeof error.details?.reason === "string" ? error.details.reason : null;
  if (reason && REASON_TO_MESSAGE_KEY[reason]) {
    return REASON_TO_MESSAGE_KEY[reason];
  }
  return `errors.${error.code}`;
}

const WORKSPACE_NOTICE_KEYS: Readonly<Record<string, string>> = {
  warehouse_deleted: "notices.warehouseDeleted",
  warehouse_left: "notices.warehouseLeft",
  access_removed: "notices.accessRemoved",
  sandbox_reset: "sandbox.resetSuccess",
};

export function resolveWorkspaceNoticeKey(rawNotice: string | null | undefined): string | null {
  if (!rawNotice) {
    return null;
  }
  return WORKSPACE_NOTICE_KEYS[rawNotice] ?? null;
}
