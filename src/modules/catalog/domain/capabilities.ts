const READ_CAPABLE_ROLES = new Set<string>([
  "system_administrator",
  "warehouse_manager",
  "wms_operator",
  "receiver",
  "picker",
  "checker",
  "packer",
  "loader",
  "inventory_auditor",
]);

export interface CatalogCapabilities {
  readonly canRead: boolean;
  readonly canWriteCatalog: boolean;
  readonly canManageBatchHold: boolean;
}

export function canReadCatalog(role: string): boolean {
  return READ_CAPABLE_ROLES.has(role);
}

export function canWriteCatalog(role: string): boolean {
  return role === "wms_operator";
}

export function canManageBatchHold(role: string): boolean {
  return role === "warehouse_manager";
}

export function resolveCatalogCapabilities(role: string): CatalogCapabilities {
  return {
    canRead: canReadCatalog(role),
    canWriteCatalog: canWriteCatalog(role),
    canManageBatchHold: canManageBatchHold(role),
  };
}
