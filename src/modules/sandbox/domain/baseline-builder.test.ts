import { describe, expect, it } from "vitest";
import {
  buildDeterministicSandboxBaseline,
  SANDBOX_ADVISORY_LOCK_NAMESPACE,
  SANDBOX_AGE_NUDGE_THRESHOLD_DAYS,
  SANDBOX_MAX_FOOTPRINT_BYTES,
  SANDBOX_RESET_DAILY_LIMIT,
  SANDBOX_RESET_SHORT_COOLDOWN_SECONDS,
  sandboxInviteBlockedError,
  sandboxNotSandboxWarehouseError,
  sandboxOwnerRequiredError,
  sandboxProvisionFailedError,
  sandboxResetCooldownActiveError,
  sandboxResetFailedError,
  sandboxResetInProgressError,
} from "./index";

describe("T4: sandbox deterministic ~95-day baseline builder, constants, and errors", () => {
  const warehouseId = "01950000-0000-7000-8000-000000000001";
  const ownerUserId = "01950000-0000-7000-8000-000000000002";
  const now = new Date("2026-12-25T12:00:00.000Z");

  it("exports locked cooldown constants, footprint ceiling, and sandbox.* error factories", () => {
    expect(SANDBOX_RESET_SHORT_COOLDOWN_SECONDS).toBe(60);
    expect(SANDBOX_RESET_DAILY_LIMIT).toBe(10);
    expect(SANDBOX_AGE_NUDGE_THRESHOLD_DAYS).toBe(14);
    expect(SANDBOX_MAX_FOOTPRINT_BYTES).toBe(512_000);
    expect(typeof SANDBOX_ADVISORY_LOCK_NAMESPACE).toBe("number");

    expect(sandboxProvisionFailedError().details?.reason).toBe("sandbox.provision_failed");
    expect(sandboxOwnerRequiredError().details?.reason).toBe("sandbox.owner_required");
    expect(sandboxNotSandboxWarehouseError().details?.reason).toBe("sandbox.not_sandbox_warehouse");
    expect(sandboxResetInProgressError().details?.reason).toBe("sandbox.reset_in_progress");
    expect(sandboxResetCooldownActiveError(42).details?.reason).toBe(
      "sandbox.reset_cooldown_active",
    );
    expect(sandboxResetFailedError().details?.reason).toBe("sandbox.reset_failed");
    expect(sandboxInviteBlockedError().details?.reason).toBe("sandbox.invite_blocked");
  });

  it("is deterministic for identical (warehouseId, ownerUserId, now)", () => {
    const first = buildDeterministicSandboxBaseline(warehouseId, ownerUserId, now);
    const second = buildDeterministicSandboxBaseline(warehouseId, ownerUserId, now);

    expect(first.summary).toEqual(second.summary);
    expect(first.skus.map((sku) => sku.skuCode)).toEqual(second.skus.map((sku) => sku.skuCode));
    expect(first.stockLedgerEntries.length).toBe(second.stockLedgerEntries.length);
  });

  it("generates disjoint deterministic entity UUIDs for distinct UUIDv7 warehouses created in the same millisecond", () => {
    const warehouseA = "01a2bbf5-79c0-773d-a53b-6681d8b990a0";
    const warehouseB = "01a2bbf5-79c0-7b4d-b59c-0ec13dd83d18";

    const baselineA = buildDeterministicSandboxBaseline(warehouseA, ownerUserId, now);
    const baselineB = buildDeterministicSandboxBaseline(warehouseB, ownerUserId, now);

    const collectIds = (baseline: ReturnType<typeof buildDeterministicSandboxBaseline>) => [
      ...baseline.zones.map((item) => item.id),
      ...baseline.bins.map((item) => item.id),
      ...baseline.categories.map((item) => item.id),
      ...baseline.skus.map((item) => item.id),
      ...baseline.skuPackaging.map((item) => item.id),
      ...baseline.batches.map((item) => item.id),
      ...baseline.partners.map((item) => item.id),
      ...baseline.putawayRules.map((item) => item.id),
      ...baseline.asns.map((item) => item.id),
      ...baseline.outboundOrders.map((item) => item.id),
      ...baseline.checkerDiscrepancies.map((item) => item.id),
      ...baseline.cycleCountCampaigns.map((item) => item.id),
      ...baseline.recountRecords.map((item) => item.id),
      ...baseline.binFreezeHolds.map((item) => item.id),
      ...baseline.tasks.map((item) => item.id),
      ...baseline.stockLedgerEntries.map((item) => item.id),
      ...baseline.stockQuants.map((item) => item.id),
    ];

    const idsA = new Set(collectIds(baselineA));
    const overlappingIds = collectIds(baselineB).filter((id) => idsA.has(id));
    expect(overlappingIds).toEqual([]);
  });

  it("satisfies AC-01 entity counts, UoM families, 0 external images, and <= 500 KB footprint", () => {
    const baseline = buildDeterministicSandboxBaseline(warehouseId, ownerUserId, now);

    expect(baseline.summary.zonesCount).toBe(5);
    expect(baseline.summary.activeBinsCount).toBe(35);
    expect(baseline.summary.skusCount).toBe(24);
    expect(baseline.summary.baseUomFamiliesCount).toBeGreaterThanOrEqual(2);
    expect(baseline.summary.partnersCount).toBe(6);
    expect(baseline.summary.putawayRulesCount).toBeGreaterThanOrEqual(15);
    expect(baseline.summary.putawayRulesCount).toBeLessThanOrEqual(20);
    expect(baseline.summary.frozenBinsCount).toBe(2);
    expect(baseline.summary.ledgerEntriesCount).toBeGreaterThanOrEqual(180);
    expect(baseline.summary.ledgerEntriesCount).toBeLessThanOrEqual(250);
    expect(baseline.summary.historySpanDays).toBeGreaterThanOrEqual(94);
    expect(baseline.summary.externalImageAssetsCount).toBe(0);
    expect(baseline.summary.logicalFootprintBytes).toBeLessThanOrEqual(512_000);

    for (const sku of baseline.skus) {
      expect(sku.thumbnailKey).toBeNull();
    }
    for (const partner of baseline.partners) {
      if (partner.email !== null) {
        expect(partner.email.endsWith(".example.test")).toBe(true);
      }
    }

    const zoneTypes = new Set(baseline.zones.map((zone) => zone.zoneType));
    expect(zoneTypes).toEqual(
      new Set(["receiving", "storage", "quarantine", "packing", "expedition"]),
    );

    const uoms = new Set(baseline.skus.map((sku) => sku.baseUom));
    expect(uoms.has("piece")).toBe(true);
    expect(uoms.has("gram")).toBe(true);

    expect(baseline.batches.some((batch) => batch.isHold)).toBe(true);
    expect(baseline.asns.map((asn) => asn.status).sort()).toEqual([
      "discrepancy",
      "expected",
      "in_receiving",
    ]);
    expect(baseline.outboundOrders.map((order) => order.status).sort()).toEqual([
      "allocated",
      "checked",
      "new",
      "packed",
      "shipped",
    ]);
    expect(
      baseline.outboundOrders.some((order) => order.status === "allocated" && order.isVip),
    ).toBe(true);
    expect(baseline.cycleCountCampaigns.length).toBeGreaterThanOrEqual(1);
    expect(baseline.binFreezeHolds.map((hold) => hold.holdOrigin).sort()).toEqual([
      "cycle_count",
      "short_pick",
    ]);
    for (const task of baseline.tasks) {
      expect(["open", "in_progress", "completed"]).toContain(task.status);
    }
  });

  it("satisfies AC-03 zero-sum ledger, <= 1 owner in-progress task, frozen holds, and expected commitments", () => {
    const baseline = buildDeterministicSandboxBaseline(warehouseId, ownerUserId, now);

    // 1. Every physical/virtual StockQuant matches posted StockLedger net balance
    const ledgerByBucket = new Map<string, number>();
    let totalPhysicalAndVirtualNet = 0;

    for (const entry of baseline.stockLedgerEntries) {
      expect(entry.quantity).toBeGreaterThan(0);
      if (entry.fromLocationId !== null && entry.fromLocationType !== null) {
        const fromKey = `${entry.fromLocationType}:${entry.fromLocationId}:${entry.skuId}:${entry.batchId ?? "none"}:${entry.fromQualityStatus ?? entry.qualityStatus}`;
        ledgerByBucket.set(fromKey, (ledgerByBucket.get(fromKey) ?? 0) - entry.quantity);
        totalPhysicalAndVirtualNet -= entry.quantity;
      }
      if (entry.toLocationId !== null && entry.toLocationType !== null) {
        const toKey = `${entry.toLocationType}:${entry.toLocationId}:${entry.skuId}:${entry.batchId ?? "none"}:${entry.toQualityStatus ?? entry.qualityStatus}`;
        ledgerByBucket.set(toKey, (ledgerByBucket.get(toKey) ?? 0) + entry.quantity);
        totalPhysicalAndVirtualNet += entry.quantity;
      }
    }

    expect(totalPhysicalAndVirtualNet).toBe(0);

    for (const quant of baseline.stockQuants) {
      const key = `${quant.locationType}:${quant.locationId}:${quant.skuId}:${quant.batchId ?? "none"}:${quant.qualityStatus}`;
      expect(quant.quantityOnHand).toBe(ledgerByBucket.get(key) ?? 0);
      if (quant.locationType === "bin") {
        expect(quant.quantityOnHand).toBeGreaterThanOrEqual(0);
      }
      expect(quant.quantityAllocated).toBeGreaterThanOrEqual(0);
      expect(quant.quantityExpected).toBeGreaterThanOrEqual(0);
    }

    // 2. At most 1 in-progress task assigned to ownerUserId
    const ownerInProgressTasks = baseline.tasks.filter(
      (task) => task.assignedToUserId === ownerUserId && task.status === "in_progress",
    );
    expect(ownerInProgressTasks.length).toBeLessThanOrEqual(1);

    // 3. Every frozen bin has an active Freeze Hold
    const frozenBinIds = new Set(baseline.bins.filter((bin) => bin.isFrozen).map((bin) => bin.id));
    const activeHoldBinIds = new Set(
      baseline.binFreezeHolds.filter((hold) => hold.releasedAt === null).map((hold) => hold.binId),
    );
    expect(frozenBinIds).toEqual(activeHoldBinIds);

    // 4. Every open Putaway Task with a targetBinId has matching quantityExpected > 0
    for (const task of baseline.tasks) {
      if (
        task.taskType === "putaway" &&
        (task.status === "open" || task.status === "in_progress") &&
        task.targetBinId !== null &&
        task.skuId !== null
      ) {
        const expectedOnTarget = baseline.stockQuants
          .filter(
            (quant) =>
              quant.locationType === "bin" &&
              quant.locationId === task.targetBinId &&
              quant.skuId === task.skuId,
          )
          .reduce((sum, quant) => sum + quant.quantityExpected, 0);
        expect(expectedOnTarget).toBeGreaterThan(0);
      }
    }
  });
});
