import type { OperationalRole } from "./roles";

export const GLOSSARY_TERM_IDS = [
  "sku",
  "uom",
  "bin",
  "zone",
  "pick_sequence",
  "asn",
  "receiving",
  "putaway",
  "putaway_rule",
  "quarantine",
  "fefo",
  "fifo",
  "allocation",
  "short_pick",
  "freeze_hold",
  "putback",
  "stock_ledger",
  "recount_queue",
  "discrepancy_adjustment",
  "sandbox_warehouse",
  "utc_cutoff",
  "role_switcher",
] as const;

export type GlossaryTermId = (typeof GLOSSARY_TERM_IDS)[number];

export const GLOSSARY_TERM_ACRONYMS: Readonly<Record<GlossaryTermId, readonly string[]>> = {
  sku: ["SKU"],
  uom: ["UoM", "SKU"],
  bin: ["Bin"],
  zone: ["Zone"],
  pick_sequence: ["Pick Sequence"],
  asn: ["ASN"],
  receiving: ["ASN", "Receiving"],
  putaway: ["Putaway"],
  putaway_rule: ["Putaway", "SKU"],
  quarantine: ["Quarantine"],
  fefo: ["FEFO", "UTC"],
  fifo: ["FIFO"],
  allocation: ["FEFO", "FIFO", "Allocation"],
  short_pick: ["Short-Pick"],
  freeze_hold: ["Freeze Hold"],
  putback: ["Putback"],
  stock_ledger: ["Stock Ledger"],
  recount_queue: ["Recount Queue", "Stock Recount"],
  discrepancy_adjustment: ["Adjustment"],
  sandbox_warehouse: ["Sandbox", "Demo"],
  utc_cutoff: ["UTC"],
  role_switcher: ["RBAC"],
};

export const FULL_GUIDE_CHAPTER_IDS = [
  "getting_started",
  "topology_and_bins",
  "catalog_and_partners",
  "inventory_and_putaway",
  "inbound_receiving",
  "outbound_fulfillment",
  "audit_and_recounts",
  "analytics_and_admin",
] as const;

export const FLOOR_GUIDE_CHAPTER_IDS = [
  "role_receiver",
  "role_picker",
  "role_checker",
  "role_packer",
  "role_loader",
  "role_inventory_auditor",
] as const;

export type GuideChapterId =
  | (typeof FULL_GUIDE_CHAPTER_IDS)[number]
  | (typeof FLOOR_GUIDE_CHAPTER_IDS)[number];

export type SystemGuideScope = "full_a_to_z" | "role_specific";

const FULL_GUIDE_ROLES: ReadonlySet<OperationalRole> = new Set([
  "system_administrator",
  "warehouse_manager",
  "wms_operator",
]);

const FLOOR_ROLE_CHAPTER_MAP: Readonly<
  Record<
    Exclude<OperationalRole, "system_administrator" | "warehouse_manager" | "wms_operator">,
    GuideChapterId
  >
> = {
  receiver: "role_receiver",
  picker: "role_picker",
  checker: "role_checker",
  packer: "role_packer",
  loader: "role_loader",
  inventory_auditor: "role_inventory_auditor",
};

export function resolveSystemGuideScope(activeRole: OperationalRole): SystemGuideScope {
  return FULL_GUIDE_ROLES.has(activeRole) ? "full_a_to_z" : "role_specific";
}

export function getVisibleGuideChapterIds(activeRole: OperationalRole): readonly GuideChapterId[] {
  if (FULL_GUIDE_ROLES.has(activeRole)) {
    return FULL_GUIDE_CHAPTER_IDS;
  }
  const floorRole = activeRole as keyof typeof FLOOR_ROLE_CHAPTER_MAP;
  return [FLOOR_ROLE_CHAPTER_MAP[floorRole]];
}

export interface SearchableGlossaryEntry {
  readonly id: GlossaryTermId;
  readonly term: string;
  readonly definition: string;
  readonly acronyms: readonly string[];
}

export function filterGlossaryEntries(
  entries: readonly SearchableGlossaryEntry[],
  rawQuery: string,
): readonly SearchableGlossaryEntry[] {
  const normalized = rawQuery.trim().toLowerCase();
  if (!normalized) {
    return entries;
  }
  return entries.filter((entry) => {
    if (entry.term.toLowerCase().includes(normalized)) {
      return true;
    }
    if (entry.definition.toLowerCase().includes(normalized)) {
      return true;
    }
    return entry.acronyms.some((acronym) => acronym.toLowerCase().includes(normalized));
  });
}
