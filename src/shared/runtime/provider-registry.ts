const PROVIDER_REGISTRY_SYMBOL = Symbol.for("wms.crossModuleProviders.v1");

export const CROSS_MODULE_PROVIDER_KEYS = {
  WORKSPACE_REGISTERED: "workspace:registered",
  INVENTORY_REGISTERED: "inventory:registered",
  ANALYTICS_BALANCE_VIEW_LOGGER: "analytics:balanceViewLogger",
  CATALOG_USAGE: "catalog:usageProvider",
  INBOUND_TASK_CREATION: "inbound:taskCreationProvider",
  INBOUND_BALANCE_VIEW_LOGGER: "inbound:balanceViewLogger",
  INVENTORY_RESERVATION_RELOCATION: "inventory:reservationRelocationProvider",
  INVENTORY_STAGED_PUTAWAY_GUARD: "inventory:stagedPutawayGuardProvider",
  INVENTORY_BALANCE_VIEW_LOGGER: "inventory:balanceViewLogger",
  OUTBOUND_BALANCE_VIEW_LOGGER: "outbound:balanceViewLogger",
  TASKS_OUTBOUND_LIFECYCLE: "tasks:outboundTaskLifecycleProvider",
  TOPOLOGY_BIN_OCCUPANCY: "topology:binOccupancyProvider",
  TOPOLOGY_FREEZE_REDIRECT: "topology:inventoryFreezeRedirectProvider",
  WAREHOUSES_ACTIVE_WORK: "warehouses:activeWorkProvider",
} as const;

export type CrossModuleProviderKey =
  (typeof CROSS_MODULE_PROVIDER_KEYS)[keyof typeof CROSS_MODULE_PROVIDER_KEYS];

export const ALL_CROSS_MODULE_PROVIDER_KEYS: readonly CrossModuleProviderKey[] = [
  CROSS_MODULE_PROVIDER_KEYS.ANALYTICS_BALANCE_VIEW_LOGGER,
  CROSS_MODULE_PROVIDER_KEYS.CATALOG_USAGE,
  CROSS_MODULE_PROVIDER_KEYS.INBOUND_TASK_CREATION,
  CROSS_MODULE_PROVIDER_KEYS.INBOUND_BALANCE_VIEW_LOGGER,
  CROSS_MODULE_PROVIDER_KEYS.INVENTORY_RESERVATION_RELOCATION,
  CROSS_MODULE_PROVIDER_KEYS.INVENTORY_STAGED_PUTAWAY_GUARD,
  CROSS_MODULE_PROVIDER_KEYS.INVENTORY_BALANCE_VIEW_LOGGER,
  CROSS_MODULE_PROVIDER_KEYS.OUTBOUND_BALANCE_VIEW_LOGGER,
  CROSS_MODULE_PROVIDER_KEYS.TASKS_OUTBOUND_LIFECYCLE,
  CROSS_MODULE_PROVIDER_KEYS.TOPOLOGY_BIN_OCCUPANCY,
  CROSS_MODULE_PROVIDER_KEYS.TOPOLOGY_FREEZE_REDIRECT,
  CROSS_MODULE_PROVIDER_KEYS.WAREHOUSES_ACTIVE_WORK,
];

type GlobalWithProviderRegistry = typeof globalThis & {
  [PROVIDER_REGISTRY_SYMBOL]?: Map<CrossModuleProviderKey, unknown>;
};

// Turbopack creates isolated moduleCache Maps for instrumentation vs SSR/Server Actions chunks.
// Storing providers on globalThis via Symbol.for ensures all server runtimes in the same Node
// process share one registry and prevents dead-write tree-shaking of exported setters.
function getProviderRegistry(): Map<CrossModuleProviderKey, unknown> {
  const globalScope = globalThis as GlobalWithProviderRegistry;
  let registry = globalScope[PROVIDER_REGISTRY_SYMBOL];
  if (!registry) {
    registry = new Map<CrossModuleProviderKey, unknown>();
    globalScope[PROVIDER_REGISTRY_SYMBOL] = registry;
  }
  return registry;
}

export function setCrossModuleProvider<T>(key: CrossModuleProviderKey, provider: T): void {
  getProviderRegistry().set(key, provider);
}

export function getCrossModuleProvider<T>(key: CrossModuleProviderKey): T | undefined {
  return getProviderRegistry().get(key) as T | undefined;
}

export function getCrossModuleProviderOrDefault<T>(key: CrossModuleProviderKey, fallback: T): T {
  const registered = getProviderRegistry().get(key);
  return registered === undefined ? fallback : (registered as T);
}

export function hasCrossModuleProvider(key: CrossModuleProviderKey): boolean {
  return getProviderRegistry().has(key);
}

export function clearCrossModuleProviders(): void {
  getProviderRegistry().clear();
}

export function listRegisteredCrossModuleProviderKeys(): readonly CrossModuleProviderKey[] {
  return [...getProviderRegistry().keys()].sort();
}

export function isStrictRuntimeProviderMode(): boolean {
  return process.env.NODE_ENV !== "test" && !process.env.VITEST;
}
