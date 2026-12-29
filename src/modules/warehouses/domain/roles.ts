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
  readonly aliasKey?: string;
  readonly showInSidebar?: boolean;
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
        aliasKey: "commandPalette.aliases.overview",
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
        aliasKey: "commandPalette.aliases.inbound",
        availableInStep2: true,
        allowedRoles: ALL_ROLES,
      },
      {
        key: "quarantine",
        segment: "inbound/quarantine",
        messageKey: "shell.nav.items.quarantine",
        aliasKey: "commandPalette.aliases.quarantine",
        availableInStep2: true,
        allowedRoles: ["warehouse_manager"],
      },
      {
        key: "outbound",
        segment: "outbound",
        messageKey: "shell.nav.items.outbound",
        aliasKey: "commandPalette.aliases.outbound",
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
      {
        key: "tasks",
        segment: "tasks",
        messageKey: "shell.nav.items.tasks",
        aliasKey: "commandPalette.aliases.tasks",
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
        aliasKey: "commandPalette.aliases.topology",
        availableInStep2: true,
        allowedRoles: ALL_ROLES,
      },
      {
        key: "catalog",
        segment: "catalog",
        messageKey: "shell.nav.items.catalog",
        aliasKey: "commandPalette.aliases.catalog",
        availableInStep2: true,
        allowedRoles: ALL_ROLES,
      },
      {
        key: "partners",
        segment: "partners",
        messageKey: "shell.nav.items.partners",
        aliasKey: "commandPalette.aliases.partners",
        availableInStep2: true,
        allowedRoles: ALL_ROLES,
      },
      {
        key: "inventory",
        segment: "inventory",
        messageKey: "shell.nav.items.inventory",
        aliasKey: "commandPalette.aliases.inventory",
        availableInStep2: true,
        allowedRoles: ALL_ROLES,
      },
      {
        key: "inventoryLedger",
        segment: "inventory/ledger",
        messageKey: "commandPalette.items.inventoryLedger",
        aliasKey: "commandPalette.aliases.inventoryLedger",
        showInSidebar: false,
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
        ],
      },
      {
        key: "putawayRules",
        segment: "inventory/putaway-rules",
        messageKey: "commandPalette.items.putawayRules",
        aliasKey: "commandPalette.aliases.putawayRules",
        showInSidebar: false,
        availableInStep2: true,
        allowedRoles: ["system_administrator", "warehouse_manager", "wms_operator", "picker"],
      },
      {
        key: "audit",
        segment: "audit",
        messageKey: "shell.nav.items.audit",
        aliasKey: "commandPalette.aliases.audit",
        availableInStep2: true,
        allowedRoles: ALL_ROLES,
      },
      {
        key: "auditRecounts",
        segment: "audit/recounts",
        messageKey: "commandPalette.items.auditRecounts",
        aliasKey: "commandPalette.aliases.auditRecounts",
        showInSidebar: false,
        availableInStep2: true,
        allowedRoles: ["inventory_auditor", "warehouse_manager"],
      },
      {
        key: "auditAdjustments",
        segment: "audit/adjustments",
        messageKey: "commandPalette.items.auditAdjustments",
        aliasKey: "commandPalette.aliases.auditAdjustments",
        showInSidebar: false,
        availableInStep2: true,
        allowedRoles: ["warehouse_manager"],
      },
      {
        key: "analytics",
        segment: "analytics",
        messageKey: "shell.nav.items.analytics",
        aliasKey: "commandPalette.aliases.analytics",
        availableInStep2: true,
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
        aliasKey: "commandPalette.aliases.staff",
        availableInStep2: true,
        allowedRoles: ["system_administrator"],
      },
      {
        key: "settings",
        segment: "settings",
        messageKey: "shell.nav.items.settings",
        aliasKey: "commandPalette.aliases.settings",
        availableInStep2: true,
        allowedRoles: ALL_ROLES,
      },
      {
        key: "glossary",
        segment: "glossary",
        messageKey: "shell.nav.items.glossary",
        aliasKey: "commandPalette.aliases.glossary",
        showInSidebar: true,
        availableInStep2: true,
        allowedRoles: ALL_ROLES,
      },
      {
        key: "guide",
        segment: "glossary/guide",
        messageKey: "commandPalette.items.systemGuide",
        aliasKey: "commandPalette.aliases.systemGuide",
        showInSidebar: false,
        availableInStep2: true,
        allowedRoles: ALL_ROLES,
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
    const visibleItems = group.items.filter(
      (item) => item.showInSidebar !== false && item.allowedRoles.includes(activeRole),
    );
    if (visibleItems.length > 0) {
      groups.push({ ...group, items: visibleItems });
    }
  }
  return groups;
}

export function getVisibleCommandPaletteItems(
  activeRole: OperationalRole,
): readonly NavigationItem[] {
  const items: NavigationItem[] = [];
  for (const group of WORKSPACE_NAVIGATION_GROUPS) {
    for (const item of group.items) {
      if (item.allowedRoles.includes(activeRole)) {
        items.push(item);
      }
    }
  }
  return items;
}
