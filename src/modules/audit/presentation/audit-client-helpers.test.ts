import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  getAdjustmentStatusBadgeVariant,
  getCampaignStatusBadgeVariant,
  getFreezeHoldOriginBadgeVariant,
  getOutcomeTagBadgeVariant,
  getRecountStatusBadgeVariant,
} from "./audit-badges";
import {
  buildBlindCountDraftKey,
  clearBlindCountDraft,
  loadBlindCountDraft,
  saveBlindCountDraft,
} from "./blind-count-draft-store";
import { AUDIT_POLL_INTERVAL_MS, shouldAuditPoll } from "./use-audit-polling";

function collectKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [key, value] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      keys.push(...collectKeys(value as Record<string, unknown>, full));
    } else {
      keys.push(full);
    }
  }
  return keys.sort();
}

describe("audit-client-helpers (T14)", () => {
  it("gates polling at 9s interval and pauses when hidden or idle > 90s", () => {
    expect(AUDIT_POLL_INTERVAL_MS).toBe(9_000);
    expect(shouldAuditPoll({ isVisible: true, lastActivityAtMs: 1000, nowMs: 50_000 })).toBe(true);
    expect(shouldAuditPoll({ isVisible: false, lastActivityAtMs: 1000, nowMs: 5_000 })).toBe(false);
    expect(shouldAuditPoll({ isVisible: true, lastActivityAtMs: 1000, nowMs: 92_000 })).toBe(false);
  });

  it("isolates, persists, clears, and safely falls back on corrupted localStorage drafts", () => {
    const store = new Map<string, string>();
    const fakeStorage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    };

    const key1 = buildBlindCountDraftKey("wh-1", "task-1", "token-1");
    const key2 = buildBlindCountDraftKey("wh-1", "task-1", "token-2");
    expect(key1).not.toBe(key2);

    saveBlindCountDraft(
      "wh-1",
      "task-1",
      "token-1",
      {
        confirmedEmptyBin: false,
        countedLines: [{ skuId: "sku-1", batchId: null, qualityStatus: "good", quantity: 4 }],
        unmatchedFindings: [],
      },
      fakeStorage,
    );

    expect(loadBlindCountDraft("wh-1", "task-1", "token-1", fakeStorage).countedLines).toHaveLength(
      1,
    );
    expect(loadBlindCountDraft("wh-1", "task-1", "token-2", fakeStorage).countedLines).toHaveLength(
      0,
    );

    store.set(key1, "{broken-json");
    expect(loadBlindCountDraft("wh-1", "task-1", "token-1", fakeStorage)).toEqual({
      confirmedEmptyBin: false,
      countedLines: [],
      unmatchedFindings: [],
    });

    clearBlindCountDraft("wh-1", "task-1", "token-1", fakeStorage);
    expect(store.has(key1)).toBe(false);
  });

  it("maps audit statuses and origins to StatusBadge variants", () => {
    expect(getCampaignStatusBadgeVariant("in_progress")).toBe("info");
    expect(getCampaignStatusBadgeVariant("completed")).toBe("success");
    expect(getCampaignStatusBadgeVariant("cancelled")).toBe("neutral");

    expect(getRecountStatusBadgeVariant("open")).toBe("warning");
    expect(getRecountStatusBadgeVariant("in_progress")).toBe("info");
    expect(getRecountStatusBadgeVariant("completed")).toBe("success");

    expect(getAdjustmentStatusBadgeVariant("pending_review")).toBe("warning");
    expect(getAdjustmentStatusBadgeVariant("approved")).toBe("success");
    expect(getAdjustmentStatusBadgeVariant("rejected")).toBe("danger");

    expect(getOutcomeTagBadgeVariant("matched")).toBe("success");
    expect(getOutcomeTagBadgeVariant("shorted")).toBe("warning");
    expect(getOutcomeTagBadgeVariant("missing_in_full")).toBe("danger");
    expect(getOutcomeTagBadgeVariant("surplus")).toBe("info");

    expect(getFreezeHoldOriginBadgeVariant("manual")).toBe("danger");
    expect(getFreezeHoldOriginBadgeVariant("short_pick")).toBe("warning");
    expect(getFreezeHoldOriginBadgeVariant("cycle_count")).toBe("info");
  });

  it("maintains exact uk/en translation key parity under audit.*", () => {
    const ukMessages = JSON.parse(
      readFileSync(resolve(process.cwd(), "messages/uk.json"), "utf8"),
    ) as Record<string, unknown>;
    const enMessages = JSON.parse(
      readFileSync(resolve(process.cwd(), "messages/en.json"), "utf8"),
    ) as Record<string, unknown>;
    const ukAudit = ukMessages.audit as Record<string, unknown> | undefined;
    const enAudit = enMessages.audit as Record<string, unknown> | undefined;
    expect(ukAudit).toBeDefined();
    expect(enAudit).toBeDefined();
    expect(collectKeys(ukAudit ?? {})).toEqual(collectKeys(enAudit ?? {}));
  });
});
