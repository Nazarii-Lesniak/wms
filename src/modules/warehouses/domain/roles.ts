export const OPERATIONAL_ROLES = [
  "system_administrator",
  "warehouse_manager",
  "wms_operator",
  "receiver",
  "picker",
  "checker",
  "packer",
  "loader",
  "inventory_auditor",
] as const;

export type OperationalRole = (typeof OPERATIONAL_ROLES)[number];

export interface NavigationItem {
  readonly key: string;
  readonly segment: string;
  readonly messageKey: string;
  readonly availableInStep2: boolean;
  readonly allowedRoles: readonly OperationalRole[];
}

export interface NavigationGroup {
  readonly key: "workspace" | "operations" | "inventory" | "administration";
  readonly messageKey: string;
  readonly items: readonly NavigationItem[];
}

const ALL_ROLES: readonly OperationalRole[] = OPERATIONAL_ROLES;

export const WORKSPACE_NAVIGATION_GROUPS: readonly NavigationGroup[] = [
  {
    key: "workspace",
    messageKey: "shell.nav.groups.workspace",
    items: [
      {
        key: "overview",
        segment: "",
        messageKey: "shell.nav.items.overview",
        availableInStep2: true,
        allowedRoles: ALL_ROLES,
      },
    ],
  },
  {
    key: "operations",
    messageKey: "shell.nav.groups.operations",
    items: [
      {
        key: "inbound",
        segment: "inbound",
        messageKey: "shell.nav.items.inbound",
        availableInStep2: true,
        allowedRoles: ALL_ROLES,
      },
      {
        key: "quarantine",
        segment: "inbound/quarantine",
        messageKey: "shell.nav.items.quarantine",
        availableInStep2: true,
        allowedRoles: ["warehouse_manager"],
      },
      {
        key: "outbound",
        segment: "outbound",
        messageKey: "shell.nav.items.outbound",
        availableInStep2: false,
        allowedRoles: [
          "system_administrator",
          "warehouse_manager",
          "wms_operator",
          "receiver",
          "picker",
          "checker",
          "packer",
          "loader",
          "inventory_auditor",
        ],
      },
      {
        key: "tasks",
        segment: "tasks",
        messageKey: "shell.nav.items.tasks",
        availableInStep2: true,
        allowedRoles: [
          "system_administrator",
          "warehouse_manager",
          "wms_operator",
          "receiver",
          "picker",
          "checker",
          "packer",
          "loader",
          "inventory_auditor",
        ],
      },
    ],
  },
  {
    key: "inventory",
    messageKey: "shell.nav.groups.inventory",
    items: [
      {
        key: "topology",
        segment: "topology",
        messageKey: "shell.nav.items.topology",
        availableInStep2: true,
        allowedRoles: ALL_ROLES,
      },
      {
        key: "catalog",
        segment: "catalog",
        messageKey: "shell.nav.items.catalog",
        availableInStep2: true,
        allowedRoles: ALL_ROLES,
      },
      {
        key: "partners",
        segment: "partners",
        messageKey: "shell.nav.items.partners",
        availableInStep2: true,
        allowedRoles: ALL_ROLES,
      },
      {
        key: "inventory",
        segment: "inventory",
        messageKey: "shell.nav.items.inventory",
        availableInStep2: true,
        allowedRoles: ALL_ROLES,
      },
      {
        key: "audit",
        segment: "audit",
        messageKey: "shell.nav.items.audit",
        availableInStep2: false,
        allowedRoles: ["system_administrator", "warehouse_manager", "inventory_auditor"],
      },
      {
        key: "analytics",
        segment: "analytics",
        messageKey: "shell.nav.items.analytics",
        availableInStep2: false,
        allowedRoles: ["system_administrator", "warehouse_manager"],
      },
    ],
  },
  {
    key: "administration",
    messageKey: "shell.nav.groups.administration",
    items: [
      {
        key: "staff",
        segment: "staff",
        messageKey: "shell.nav.items.staff",
        availableInStep2: true,
        allowedRoles: ["system_administrator"],
      },
      {
        key: "settings",
        segment: "settings",
        messageKey: "shell.nav.items.settings",
        availableInStep2: true,
        allowedRoles: ["system_administrator"],
      },
    ],
  },
];

export function isOperationalRole(candidate: string): candidate is OperationalRole {
  return (OPERATIONAL_ROLES as readonly string[]).includes(candidate);
}

/**
 * Returns the highest-priority role according to the canonical 9-role order (AC-10).
 */
export function resolveHighestPriorityRole(
  grantedRoles: readonly OperationalRole[],
): OperationalRole {
  for (const role of OPERATIONAL_ROLES) {
    if (grantedRoles.includes(role)) {
      return role;
    }
  }
  throw new Error("A warehouse membership must hold at least one operational role.");
}

export function resolveSwitchableRoles(params: {
  readonly isOwner: boolean;
  readonly grantedRoles: readonly OperationalRole[];
}): readonly OperationalRole[] {
  if (params.isOwner) {
    return OPERATIONAL_ROLES;
  }
  return OPERATIONAL_ROLES.filter((role) => params.grantedRoles.includes(role));
}

export function canActivateRole(params: {
  readonly isOwner: boolean;
  readonly grantedRoles: readonly OperationalRole[];
  readonly targetRole: OperationalRole;
}): boolean {
  if (params.isOwner) {
    return true;
  }
  return params.grantedRoles.includes(params.targetRole);
}

export function clampActiveRole(params: {
  readonly isOwner: boolean;
  readonly grantedRoles: readonly OperationalRole[];
  readonly currentActiveRole: OperationalRole;
}): { readonly activeRole: OperationalRole; readonly clamped: boolean } {
  if (params.isOwner || params.grantedRoles.includes(params.currentActiveRole)) {
    return { activeRole: params.currentActiveRole, clamped: false };
  }
  return {
    activeRole: resolveHighestPriorityRole(params.grantedRoles),
    clamped: true,
  };
}

export function getVisibleNavigationGroups(
  activeRole: OperationalRole,
): readonly NavigationGroup[] {
  const groups: NavigationGroup[] = [];
  for (const group of WORKSPACE_NAVIGATION_GROUPS) {
    const visibleItems = group.items.filter((item) => item.allowedRoles.includes(activeRole));
    if (visibleItems.length > 0) {
      groups.push({ ...group, items: visibleItems });
    }
  }
  return groups;
}
