import analyticsEn from "../../../messages/en/analytics.json";
import auditEn from "../../../messages/en/audit.json";
import authEn from "../../../messages/en/auth.json";
import catalogEn from "../../../messages/en/catalog.json";
import commonEn from "../../../messages/en/common.json";
import guideEn from "../../../messages/en/guide.json";
import inboundEn from "../../../messages/en/inbound.json";
import inventoryEn from "../../../messages/en/inventory.json";
import outboundEn from "../../../messages/en/outbound.json";
import publicEn from "../../../messages/en/public.json";
import tasksEn from "../../../messages/en/tasks.json";
import topologyEn from "../../../messages/en/topology.json";
import workspaceEn from "../../../messages/en/workspace.json";
import analyticsUk from "../../../messages/uk/analytics.json";
import auditUk from "../../../messages/uk/audit.json";
import authUk from "../../../messages/uk/auth.json";
import catalogUk from "../../../messages/uk/catalog.json";
import commonUk from "../../../messages/uk/common.json";
import guideUk from "../../../messages/uk/guide.json";
import inboundUk from "../../../messages/uk/inbound.json";
import inventoryUk from "../../../messages/uk/inventory.json";
import outboundUk from "../../../messages/uk/outbound.json";
import publicUk from "../../../messages/uk/public.json";
import tasksUk from "../../../messages/uk/tasks.json";
import topologyUk from "../../../messages/uk/topology.json";
import workspaceUk from "../../../messages/uk/workspace.json";
import type { AppLocale } from "./routing";

export const LOCALE_DOMAINS = [
  "common",
  "public",
  "auth",
  "workspace",
  "topology",
  "catalog",
  "inventory",
  "inbound",
  "outbound",
  "tasks",
  "audit",
  "analytics",
  "guide",
] as const;

export type LocaleDomain = (typeof LOCALE_DOMAINS)[number];

export type LocaleMessages = Record<string, unknown>;

export interface DomainCatalogEntry {
  domain: string;
  messages: LocaleMessages;
}

const DOMAIN_CATALOGS_BY_LOCALE: Record<AppLocale, Record<LocaleDomain, LocaleMessages>> = {
  en: {
    common: commonEn,
    public: publicEn,
    auth: authEn,
    workspace: workspaceEn,
    topology: topologyEn,
    catalog: catalogEn,
    inventory: inventoryEn,
    inbound: inboundEn,
    outbound: outboundEn,
    tasks: tasksEn,
    audit: auditEn,
    analytics: analyticsEn,
    guide: guideEn,
  },
  uk: {
    common: commonUk,
    public: publicUk,
    auth: authUk,
    workspace: workspaceUk,
    topology: topologyUk,
    catalog: catalogUk,
    inventory: inventoryUk,
    inbound: inboundUk,
    outbound: outboundUk,
    tasks: tasksUk,
    audit: auditUk,
    analytics: analyticsUk,
    guide: guideUk,
  },
};

export function mergeLocaleDomainCatalogs(entries: readonly DomainCatalogEntry[]): LocaleMessages {
  const merged: LocaleMessages = {};
  const ownerByNamespace = new Map<string, string>();

  for (const entry of entries) {
    for (const [namespace, value] of Object.entries(entry.messages)) {
      const existingOwner = ownerByNamespace.get(namespace);
      if (existingOwner !== undefined) {
        throw new Error(
          `Duplicate top-level locale namespace "${namespace}" found in domains "${existingOwner}" and "${entry.domain}".`,
        );
      }
      ownerByNamespace.set(namespace, entry.domain);
      merged[namespace] = value;
    }
  }

  return merged;
}

export function loadLocaleDomainCatalogs(locale: AppLocale): Record<LocaleDomain, LocaleMessages> {
  return DOMAIN_CATALOGS_BY_LOCALE[locale];
}

export function loadLocaleMessages(locale: AppLocale): LocaleMessages {
  const domainCatalogs = loadLocaleDomainCatalogs(locale);
  return mergeLocaleDomainCatalogs(
    LOCALE_DOMAINS.map((domain) => ({
      domain,
      messages: domainCatalogs[domain],
    })),
  );
}

const PLACEHOLDER_PATTERN = /\{([a-zA-Z0-9_]+)(?:,[^}]*)?\}/g;

export function extractMessagePlaceholders(template: string): string[] {
  const placeholders = new Set<string>();
  for (const match of template.matchAll(PLACEHOLDER_PATTERN)) {
    const placeholderName = match[1];
    if (placeholderName !== undefined) {
      placeholders.add(placeholderName);
    }
  }
  return Array.from(placeholders).sort();
}
