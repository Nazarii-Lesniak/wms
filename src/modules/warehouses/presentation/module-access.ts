import { type OperationalRole, WORKSPACE_NAVIGATION_GROUPS } from "../domain";

export const UPCOMING_MODULE_SEGMENTS = [
  "topology",
  "catalog",
  "inventory",
  "inbound",
  "outbound",
  "tasks",
  "audit",
  "analytics",
] as const;

export type UpcomingModuleSegment = (typeof UPCOMING_MODULE_SEGMENTS)[number];

export function isValidUpcomingModule(segment: string): segment is UpcomingModuleSegment {
  return (UPCOMING_MODULE_SEGMENTS as readonly string[]).includes(segment);
}

export function isUpcomingModuleAllowedForRole(
  activeRole: OperationalRole,
  segment: UpcomingModuleSegment,
): boolean {
  for (const group of WORKSPACE_NAVIGATION_GROUPS) {
    for (const item of group.items) {
      if (item.segment === segment) {
        return item.allowedRoles.includes(activeRole);
      }
    }
  }
  return false;
}
