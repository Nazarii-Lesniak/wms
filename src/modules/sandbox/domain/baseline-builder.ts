export interface SandboxBaselineSummary {
  readonly activeBinsCount: number;
  readonly zonesCount: number;
  readonly skusCount: number;
  readonly baseUomFamiliesCount: number;
  readonly partnersCount: number;
  readonly putawayRulesCount: number;
  readonly frozenBinsCount: number;
  readonly ledgerEntriesCount: number;
  readonly historySpanDays: number;
  readonly externalImageAssetsCount: 0;
  readonly logicalFootprintBytes: number;
}

export interface SandboxZoneSeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly code: string;
  readonly displayName: string;
  readonly zoneType: "receiving" | "storage" | "quarantine" | "packing" | "expedition";
}

export interface SandboxBinSeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly zoneId: string;
  readonly aisle: string;
  readonly rack: string;
  readonly tier: number;
  readonly slot: string;
  readonly canonicalAddress: string;
  readonly tierLevel: number;
  readonly storageMode: "static" | "dynamic";
  readonly pickSequence: number | null;
  readonly isActive: true;
  readonly isFrozen: boolean;
}

export interface SandboxCategorySeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly name: string;
}

export interface SandboxSkuSeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly categoryId: string;
  readonly skuCode: string;
  readonly name: string;
  readonly baseUom: "piece" | "gram";
  readonly barcode: string;
  readonly trackBatches: boolean;
  readonly requiresExpiry: boolean;
  readonly thumbnailKey: null;
  readonly isActive: true;
}

export interface SandboxPackagingSeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly tierName: string;
  readonly baseUomMultiplier: number;
  readonly barcode: string;
}

export interface SandboxBatchSeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly skuId: string;
  readonly batchCode: string;
  readonly expiryDate: string | null;
  readonly isHold: boolean;
}

export interface SandboxPartnerSeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly partnerType: "supplier" | "client";
  readonly name: string;
  readonly email: string | null;
  readonly phone: string | null;
}

export interface SandboxPutawayRuleSeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly ruleKind: "static_bin" | "dynamic";
  readonly staticBinId: string | null;
  readonly skuId: string | null;
  readonly skuCategoryId: string | null;
  readonly targetZoneId: string | null;
  readonly minTierLevel: number | null;
  readonly maxTierLevel: number | null;
  readonly allowMixedSku: boolean;
  readonly allowMixedBatch: boolean;
  readonly priorityRank: number;
}

export interface SandboxAsnSeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly asnNumber: string;
  readonly supplierId: string;
  readonly status: "expected" | "in_receiving" | "discrepancy";
  readonly expectedArrivalAt: Date;
  readonly createdAt: Date;
  readonly lines: readonly {
    readonly id: string;
    readonly skuId: string;
    readonly quantityExpected: number;
    readonly quantityReceived: number;
    readonly reasonCode: string | null;
  }[];
}

export interface SandboxOutboundOrderSeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly orderNumber: string;
  readonly clientId: string;
  readonly status: "new" | "allocated" | "checked" | "packed" | "shipped";
  readonly isVip: boolean;
  readonly createdAt: Date;
  readonly lines: readonly {
    readonly id: string;
    readonly skuId: string;
    readonly quantityOrdered: number;
    readonly quantityAllocated: number;
    readonly quantityPicked: number;
    readonly quantityChecked: number;
    readonly quantityPacked: number;
  }[];
}

export interface SandboxCheckerDiscrepancySeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly outboundOrderId: string;
  readonly skuId: string;
  readonly reasonCode: string;
  readonly quantityDiscrepancy: number;
  readonly createdAt: Date;
}

export interface SandboxCycleCountCampaignSeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly name: string;
  readonly status: "active" | "completed";
  readonly createdByUserId: string;
  readonly createdAt: Date;
}

export interface SandboxRecountRecordSeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly campaignId: string;
  readonly binId: string;
  readonly status: "accurate" | "variance" | "rejected_superseded" | "pending_review";
  readonly isSelfApproved: boolean;
  readonly createdAt: Date;
}

export interface SandboxBinFreezeHoldSeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly binId: string;
  readonly holdOrigin: "cycle_count" | "short_pick";
  readonly reason: string;
  readonly placedAt: Date;
  readonly releasedAt: Date | null;
}

export interface SandboxTaskSeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly taskType: "putaway" | "pick" | "blind_recount";
  readonly status: "open" | "in_progress" | "completed";
  readonly assignedToUserId: string | null;
  readonly sourceBinId: string | null;
  readonly targetBinId: string | null;
  readonly skuId: string | null;
  readonly batchId: string | null;
  readonly quantity: number | null;
  readonly claimToken?: string | null;
  readonly createdAt: Date;
}

export interface SandboxStockLedgerEntrySeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly movementKind:
    | "opening_balance"
    | "inbound_receipt"
    | "putaway"
    | "outbound_pick"
    | "outbound_ship"
    | "quarantine_transfer"
    | "quarantine_scrap"
    | "return_to_supplier"
    | "audit_adjustment";
  readonly reasonCode: string | null;
  readonly fromLocationType: "bin" | "virtual" | null;
  readonly fromLocationId: string | null;
  readonly toLocationType: "bin" | "virtual" | null;
  readonly toLocationId: string | null;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: "good" | "quarantine";
  readonly fromQualityStatus?: "good" | "quarantine";
  readonly toQualityStatus?: "good" | "quarantine";
  readonly quantity: number;
  readonly isSelfApproved: boolean;
  readonly createdAt: Date;
}

export interface SandboxStockQuantSeed {
  readonly id: string;
  readonly warehouseId: string;
  readonly locationType: "bin" | "virtual";
  readonly locationId: string;
  readonly skuId: string;
  readonly batchId: string | null;
  readonly qualityStatus: "good" | "quarantine";
  readonly quantityOnHand: number;
  readonly quantityAllocated: number;
  readonly quantityExpected: number;
  readonly earliestReceiptAt: Date | null;
}

export interface SandboxBaselinePlan {
  readonly warehouseId: string;
  readonly ownerUserId: string;
  readonly generatedAt: Date;
  readonly zones: readonly SandboxZoneSeed[];
  readonly bins: readonly SandboxBinSeed[];
  readonly categories: readonly SandboxCategorySeed[];
  readonly skus: readonly SandboxSkuSeed[];
  readonly skuPackaging: readonly SandboxPackagingSeed[];
  readonly batches: readonly SandboxBatchSeed[];
  readonly partners: readonly SandboxPartnerSeed[];
  readonly putawayRules: readonly SandboxPutawayRuleSeed[];
  readonly asns: readonly SandboxAsnSeed[];
  readonly outboundOrders: readonly SandboxOutboundOrderSeed[];
  readonly checkerDiscrepancies: readonly SandboxCheckerDiscrepancySeed[];
  readonly cycleCountCampaigns: readonly SandboxCycleCountCampaignSeed[];
  readonly recountRecords: readonly SandboxRecountRecordSeed[];
  readonly binFreezeHolds: readonly SandboxBinFreezeHoldSeed[];
  readonly tasks: readonly SandboxTaskSeed[];
  readonly stockLedgerEntries: readonly SandboxStockLedgerEntrySeed[];
  readonly stockQuants: readonly SandboxStockQuantSeed[];
  readonly summary: SandboxBaselineSummary;
}

const DAY_MS = 86_400_000;

function daysAgo(now: Date, days: number): Date {
  return new Date(now.getTime() - days * DAY_MS);
}

function daysFromNow(now: Date, days: number): string {
  return new Date(now.getTime() + days * DAY_MS).toISOString().slice(0, 10);
}

function mustAt<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) {
    throw new Error(`Missing seeded item at index ${index}`);
  }
  return item;
}

function fnv1a32(input: string, seed: number): number {
  let hash = seed >>> 0;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function createDeterministicUuidFactory(warehouseId: string) {
  const normalized = warehouseId.replaceAll("-", "").toLowerCase();
  const prefix = normalized.slice(0, 12).padEnd(12, "0");
  // Mix the full warehouseId (not just the 48-bit UUIDv7 timestamp prefix) so concurrent
  // sandboxes provisioned in the same millisecond never collide on deterministic entity PKs.
  const hashA = fnv1a32(normalized, 0x811c9dc5);
  const hashB = fnv1a32(`${normalized}:sandbox`, 0x01000193);
  const randA = (hashA & 0x0fff).toString(16).padStart(3, "0");
  const randB = ((hashA >>> 12) & 0x0fff).toString(16).padStart(3, "0");
  const nodePrefix = hashB.toString(16).padStart(8, "0");
  let sequence = 1;
  return (): string => {
    const sequenceHex = (sequence++).toString(16).padStart(4, "0");
    return `${prefix.slice(0, 8)}-${prefix.slice(8, 12)}-7${randA}-8${randB}-${nodePrefix}${sequenceHex}`;
  };
}

export function buildDeterministicSandboxBaseline(
  warehouseId: string,
  ownerUserId: string,
  now: Date = new Date(),
): SandboxBaselinePlan {
  const nextId = createDeterministicUuidFactory(warehouseId);

  const virtualLocations = {
    externalSupplier: nextId(),
    shipped: nextId(),
    lostAndFound: nextId(),
    packStation: nextId(),
  };

  // 5 Zones
  const rcvZone: SandboxZoneSeed = {
    id: nextId(),
    warehouseId,
    code: "RCV",
    displayName: "Receiving",
    zoneType: "receiving",
  };
  const stgZone: SandboxZoneSeed = {
    id: nextId(),
    warehouseId,
    code: "STG",
    displayName: "Storage",
    zoneType: "storage",
  };
  const qrnZone: SandboxZoneSeed = {
    id: nextId(),
    warehouseId,
    code: "QRN",
    displayName: "Quarantine",
    zoneType: "quarantine",
  };
  const pckZone: SandboxZoneSeed = {
    id: nextId(),
    warehouseId,
    code: "PCK",
    displayName: "Packing",
    zoneType: "packing",
  };
  const expZone: SandboxZoneSeed = {
    id: nextId(),
    warehouseId,
    code: "EXP",
    displayName: "Expedition",
    zoneType: "expedition",
  };
  const zones: SandboxZoneSeed[] = [rcvZone, stgZone, qrnZone, pckZone, expZone];

  // 35 Active Bins across 5 Zones (3 RCV + 24 STG + 2 QRN + 3 PCK + 3 EXP)
  const bins: SandboxBinSeed[] = [];
  for (let i = 1; i <= 3; i++) {
    const slot = String.fromCharCode(64 + i);
    bins.push({
      id: nextId(),
      warehouseId,
      zoneId: rcvZone.id,
      aisle: "01",
      rack: "01",
      tier: 1,
      slot,
      canonicalAddress: `RCV-01-01-1-${slot}`,
      tierLevel: 1,
      storageMode: "dynamic",
      pickSequence: null,
      isActive: true,
      isFrozen: false,
    });
  }

  const storageBins: SandboxBinSeed[] = [];
  let pickSeq = 10;
  for (let aisleNum = 1; aisleNum <= 4; aisleNum++) {
    const aisle = String(aisleNum).padStart(2, "0");
    for (let rackNum = 1; rackNum <= 2; rackNum++) {
      const rack = String(rackNum).padStart(2, "0");
      for (let tier = 1; tier <= 3; tier++) {
        const index = storageBins.length;
        const bin: SandboxBinSeed = {
          id: nextId(),
          warehouseId,
          zoneId: stgZone.id,
          aisle,
          rack,
          tier,
          slot: "A",
          canonicalAddress: `STG-${aisle}-${rack}-${tier}-A`,
          tierLevel: tier,
          storageMode: index < 8 ? "static" : "dynamic",
          pickSequence: pickSeq,
          isActive: true,
          isFrozen: index === 4 || index === 5,
        };
        pickSeq += 10;
        storageBins.push(bin);
        bins.push(bin);
      }
    }
  }

  const qrnBins: SandboxBinSeed[] = [];
  for (let i = 1; i <= 2; i++) {
    const slot = String.fromCharCode(64 + i);
    const bin: SandboxBinSeed = {
      id: nextId(),
      warehouseId,
      zoneId: qrnZone.id,
      aisle: "01",
      rack: "01",
      tier: 1,
      slot,
      canonicalAddress: `QRN-01-01-1-${slot}`,
      tierLevel: 1,
      storageMode: "dynamic",
      pickSequence: null,
      isActive: true,
      isFrozen: false,
    };
    qrnBins.push(bin);
    bins.push(bin);
  }

  for (let i = 1; i <= 3; i++) {
    const slot = String.fromCharCode(64 + i);
    bins.push({
      id: nextId(),
      warehouseId,
      zoneId: pckZone.id,
      aisle: "01",
      rack: "01",
      tier: 1,
      slot,
      canonicalAddress: `PCK-01-01-1-${slot}`,
      tierLevel: 1,
      storageMode: "dynamic",
      pickSequence: null,
      isActive: true,
      isFrozen: false,
    });
  }

  for (let i = 1; i <= 3; i++) {
    const slot = String.fromCharCode(64 + i);
    bins.push({
      id: nextId(),
      warehouseId,
      zoneId: expZone.id,
      aisle: "01",
      rack: "01",
      tier: 1,
      slot,
      canonicalAddress: `EXP-01-01-1-${slot}`,
      tierLevel: 1,
      storageMode: "dynamic",
      pickSequence: null,
      isActive: true,
      isFrozen: false,
    });
  }

  const rcvBin = mustAt(bins, 0);
  const qrnBin = mustAt(qrnBins, 0);
  const auditFrozenBin = mustAt(storageBins, 4);
  const shortPickFrozenBin = mustAt(storageBins, 5);

  const categories: SandboxCategorySeed[] = [
    { id: nextId(), warehouseId, name: "Home & Kitchen" },
    { id: nextId(), warehouseId, name: "Dry Pantry & Tea" },
    { id: nextId(), warehouseId, name: "Hardware & Fasteners" },
  ];

  // 24 SKUs (18 piece, 6 gram), 0 external images
  const skus: SandboxSkuSeed[] = [];
  const skuPackaging: SandboxPackagingSeed[] = [];
  const batches: SandboxBatchSeed[] = [];

  for (let i = 1; i <= 24; i++) {
    const isGram = i > 18;
    const category = mustAt(categories, (i - 1) % categories.length);
    const padded = String(i).padStart(3, "0");
    const sku: SandboxSkuSeed = {
      id: nextId(),
      warehouseId,
      categoryId: category.id,
      skuCode: `SBX-${padded}`,
      name: isGram ? `Sandbox Loose Item ${padded}` : `Sandbox Retail Unit ${padded}`,
      baseUom: isGram ? "gram" : "piece",
      barcode: `48200000${padded}`,
      trackBatches: i <= 6 || i >= 22,
      requiresExpiry: i <= 4 || i >= 22,
      thumbnailKey: null,
      isActive: true,
    };
    skus.push(sku);

    if (i <= 10) {
      skuPackaging.push({
        id: nextId(),
        warehouseId,
        skuId: sku.id,
        tierName: isGram ? "Pack 500g" : "Case 12",
        baseUomMultiplier: isGram ? 500 : 12,
        barcode: `48210000${padded}`,
      });
    }

    if (sku.trackBatches) {
      const isHold = i === 2;
      const expiryDate =
        i === 3 ? daysFromNow(now, -10) : sku.requiresExpiry ? daysFromNow(now, 120 + i * 5) : null;
      batches.push({
        id: nextId(),
        warehouseId,
        skuId: sku.id,
        batchCode: `LOT-${padded}-A`,
        expiryDate,
        isHold,
      });
    }
  }

  const partners: SandboxPartnerSeed[] = [
    {
      id: nextId(),
      warehouseId,
      partnerType: "supplier",
      name: "Dnipro Supply Co",
      email: "supply-dnipro@sandbox.example.test",
      phone: "+380440000101",
    },
    {
      id: nextId(),
      warehouseId,
      partnerType: "supplier",
      name: "Carpathian Wholesale",
      email: "supply-carpathian@sandbox.example.test",
      phone: "+380440000102",
    },
    {
      id: nextId(),
      warehouseId,
      partnerType: "supplier",
      name: "Odesa Packaging Hub",
      email: "supply-odesa@sandbox.example.test",
      phone: "+380440000103",
    },
    {
      id: nextId(),
      warehouseId,
      partnerType: "client",
      name: "Kyiv Retail Market",
      email: "client-kyiv@sandbox.example.test",
      phone: "+380440000201",
    },
    {
      id: nextId(),
      warehouseId,
      partnerType: "client",
      name: "Lviv Corner Store",
      email: "client-lviv@sandbox.example.test",
      phone: "+380440000202",
    },
    {
      id: nextId(),
      warehouseId,
      partnerType: "client",
      name: "Kharkiv Direct",
      email: "client-kharkiv@sandbox.example.test",
      phone: "+380440000203",
    },
  ];

  // 16 Putaway Rules (8 static_bin + 8 dynamic)
  const putawayRules: SandboxPutawayRuleSeed[] = [];
  for (let i = 0; i < 8; i++) {
    putawayRules.push({
      id: nextId(),
      warehouseId,
      ruleKind: "static_bin",
      staticBinId: mustAt(storageBins, i).id,
      skuId: mustAt(skus, i).id,
      skuCategoryId: null,
      targetZoneId: null,
      minTierLevel: null,
      maxTierLevel: null,
      allowMixedSku: false,
      allowMixedBatch: true,
      priorityRank: i + 1,
    });
  }
  for (let i = 0; i < 8; i++) {
    putawayRules.push({
      id: nextId(),
      warehouseId,
      ruleKind: "dynamic",
      staticBinId: null,
      skuId: i < 4 ? mustAt(skus, i + 8).id : null,
      skuCategoryId: i >= 4 ? mustAt(categories, i % categories.length).id : null,
      targetZoneId: stgZone.id,
      minTierLevel: 1,
      maxTierLevel: 3,
      allowMixedSku: true,
      allowMixedBatch: true,
      priorityRank: 20 + i,
    });
  }

  const stockLedgerEntries: SandboxStockLedgerEntrySeed[] = [];
  const batchBySkuId = new Map(batches.map((b) => [b.skuId, b]));

  const pushEntry = (entry: Omit<SandboxStockLedgerEntrySeed, "id" | "warehouseId">): void => {
    stockLedgerEntries.push({ id: nextId(), warehouseId, ...entry });
  };

  // 1. Opening balance seeds at 95 days ago for 16 SKUs
  for (let i = 0; i < 16; i++) {
    const sku = mustAt(skus, i);
    const batch = batchBySkuId.get(sku.id) ?? null;
    const bin = mustAt(storageBins, i % storageBins.length);
    const baseQty = sku.baseUom === "gram" ? 4000 : 120;
    pushEntry({
      movementKind: "opening_balance",
      reasonCode: "opening_balance",
      fromLocationType: "virtual",
      fromLocationId: virtualLocations.lostAndFound,
      toLocationType: "bin",
      toLocationId: bin.id,
      skuId: sku.id,
      batchId: batch?.id ?? null,
      qualityStatus: "good",
      quantity: baseQty,
      isSelfApproved: false,
      createdAt: daysAgo(now, 95),
    });
  }

  // 2. Slow-moving + expired good Storage lots aged > 90 days
  for (const idx of [16, 17]) {
    const sku = mustAt(skus, idx);
    pushEntry({
      movementKind: "inbound_receipt",
      reasonCode: null,
      fromLocationType: "virtual",
      fromLocationId: virtualLocations.externalSupplier,
      toLocationType: "bin",
      toLocationId: mustAt(storageBins, idx).id,
      skuId: sku.id,
      batchId: null,
      qualityStatus: "good",
      quantity: 35,
      isSelfApproved: false,
      createdAt: daysAgo(now, 92),
    });
  }

  // 3. Quarantine lot inside Quarantine Zone + Quarantine Write-off + Return to Supplier
  const qrnSku = mustAt(skus, 4);
  const qrnBatch = batchBySkuId.get(qrnSku.id) ?? null;
  pushEntry({
    movementKind: "inbound_receipt",
    reasonCode: "defect",
    fromLocationType: "virtual",
    fromLocationId: virtualLocations.externalSupplier,
    toLocationType: "bin",
    toLocationId: qrnBin.id,
    skuId: qrnSku.id,
    batchId: qrnBatch?.id ?? null,
    qualityStatus: "quarantine",
    quantity: 20,
    isSelfApproved: false,
    createdAt: daysAgo(now, 15),
  });
  pushEntry({
    movementKind: "quarantine_scrap",
    reasonCode: "write_off_scrap",
    fromLocationType: "bin",
    fromLocationId: qrnBin.id,
    toLocationType: "virtual",
    toLocationId: virtualLocations.lostAndFound,
    skuId: qrnSku.id,
    batchId: qrnBatch?.id ?? null,
    qualityStatus: "quarantine",
    quantity: 5,
    isSelfApproved: true,
    createdAt: daysAgo(now, 8),
  });
  pushEntry({
    movementKind: "return_to_supplier",
    reasonCode: "return_to_supplier",
    fromLocationType: "bin",
    fromLocationId: qrnBin.id,
    toLocationType: "virtual",
    toLocationId: virtualLocations.externalSupplier,
    skuId: qrnSku.id,
    batchId: qrnBatch?.id ?? null,
    qualityStatus: "quarantine",
    quantity: 6,
    isSelfApproved: false,
    createdAt: daysAgo(now, 5),
  });

  // 4. Audit lost_and_found write-off and surplus entries (un-netted shrinkage)
  const sku0 = mustAt(skus, 0);
  const sku6 = mustAt(skus, 6);
  pushEntry({
    movementKind: "audit_adjustment",
    reasonCode: "cycle_count_loss",
    fromLocationType: "bin",
    fromLocationId: mustAt(storageBins, 0).id,
    toLocationType: "virtual",
    toLocationId: virtualLocations.lostAndFound,
    skuId: sku0.id,
    batchId: batchBySkuId.get(sku0.id)?.id ?? null,
    qualityStatus: "good",
    quantity: 4,
    isSelfApproved: true,
    createdAt: daysAgo(now, 12),
  });
  pushEntry({
    movementKind: "audit_adjustment",
    reasonCode: "cycle_count_surplus",
    fromLocationType: "virtual",
    fromLocationId: virtualLocations.lostAndFound,
    toLocationType: "bin",
    toLocationId: mustAt(storageBins, 6).id,
    skuId: sku6.id,
    batchId: null,
    qualityStatus: "good",
    quantity: 7,
    isSelfApproved: true,
    createdAt: daysAgo(now, 11),
  });

  // 5. Periodic inbound receipts, putaways, and outbound dispatches across 90, 30, and 7-day windows
  const flowDays = [88, 80, 72, 64, 56, 48, 40, 34, 28, 22, 16, 12, 8, 5, 3, 1];
  for (let d = 0; d < flowDays.length; d++) {
    const day = mustAt(flowDays, d);
    for (const skuIdx of [0, 7, 8, 18]) {
      const sku = mustAt(skus, skuIdx);
      const batch = batchBySkuId.get(sku.id) ?? null;
      const stgBin = mustAt(storageBins, skuIdx % storageBins.length);
      const inQty = sku.baseUom === "gram" ? 1500 : 30 + (d % 4) * 10;
      const outQty = sku.baseUom === "gram" ? 900 : 12 + (d % 3) * 5;

      pushEntry({
        movementKind: "inbound_receipt",
        reasonCode: null,
        fromLocationType: "virtual",
        fromLocationId: virtualLocations.externalSupplier,
        toLocationType: "bin",
        toLocationId: rcvBin.id,
        skuId: sku.id,
        batchId: batch?.id ?? null,
        qualityStatus: "good",
        quantity: inQty,
        isSelfApproved: false,
        createdAt: daysAgo(now, day),
      });
      pushEntry({
        movementKind: "putaway",
        reasonCode: null,
        fromLocationType: "bin",
        fromLocationId: rcvBin.id,
        toLocationType: "bin",
        toLocationId: stgBin.id,
        skuId: sku.id,
        batchId: batch?.id ?? null,
        qualityStatus: "good",
        quantity: inQty,
        isSelfApproved: false,
        createdAt: daysAgo(now, day - 0.1),
      });
      pushEntry({
        movementKind: "outbound_ship",
        reasonCode: null,
        fromLocationType: "bin",
        fromLocationId: stgBin.id,
        toLocationType: "virtual",
        toLocationId: virtualLocations.shipped,
        skuId: sku.id,
        batchId: batch?.id ?? null,
        qualityStatus: "good",
        quantity: outQty,
        isSelfApproved: false,
        createdAt: daysAgo(now, day - 0.2),
      });
    }
  }

  // 6. Seed remaining SKUs (19..23)
  for (let i = 19; i < 24; i++) {
    const sku = mustAt(skus, i);
    const batch = batchBySkuId.get(sku.id) ?? null;
    pushEntry({
      movementKind: "inbound_receipt",
      reasonCode: null,
      fromLocationType: "virtual",
      fromLocationId: virtualLocations.externalSupplier,
      toLocationType: "bin",
      toLocationId: mustAt(storageBins, i % storageBins.length).id,
      skuId: sku.id,
      batchId: batch?.id ?? null,
      qualityStatus: "good",
      quantity: sku.baseUom === "gram" ? 2000 : 40,
      isSelfApproved: false,
      createdAt: daysAgo(now, 20),
    });
  }

  const putawaySku = mustAt(skus, 9);
  pushEntry({
    movementKind: "inbound_receipt",
    reasonCode: null,
    fromLocationType: "virtual",
    fromLocationId: virtualLocations.externalSupplier,
    toLocationType: "bin",
    toLocationId: rcvBin.id,
    skuId: putawaySku.id,
    batchId: null,
    qualityStatus: "good",
    quantity: 15,
    isSelfApproved: false,
    createdAt: daysAgo(now, 1),
  });

  // Compute StockQuants directly from StockLedgerEntries (guaranteed zero-sum)
  const quantMap = new Map<string, SandboxStockQuantSeed>();
  const applyDelta = (
    locationType: "bin" | "virtual",
    locationId: string,
    skuId: string,
    batchId: string | null,
    qualityStatus: "good" | "quarantine",
    delta: number,
    createdAt: Date,
  ): void => {
    const key = `${locationType}:${locationId}:${skuId}:${batchId ?? "none"}:${qualityStatus}`;
    const existing = quantMap.get(key);
    if (!existing) {
      quantMap.set(key, {
        id: nextId(),
        warehouseId,
        locationType,
        locationId,
        skuId,
        batchId,
        qualityStatus,
        quantityOnHand: delta,
        quantityAllocated: 0,
        quantityExpected: 0,
        earliestReceiptAt: delta > 0 ? createdAt : null,
      });
      return;
    }
    const nextEarliest =
      delta > 0 && (existing.earliestReceiptAt === null || createdAt < existing.earliestReceiptAt)
        ? createdAt
        : existing.earliestReceiptAt;
    quantMap.set(key, {
      ...existing,
      quantityOnHand: existing.quantityOnHand + delta,
      earliestReceiptAt: nextEarliest,
    });
  };

  for (const entry of stockLedgerEntries) {
    if (entry.fromLocationType !== null && entry.fromLocationId !== null) {
      applyDelta(
        entry.fromLocationType,
        entry.fromLocationId,
        entry.skuId,
        entry.batchId,
        entry.fromQualityStatus ?? entry.qualityStatus,
        -entry.quantity,
        entry.createdAt,
      );
    }
    if (entry.toLocationType !== null && entry.toLocationId !== null) {
      applyDelta(
        entry.toLocationType,
        entry.toLocationId,
        entry.skuId,
        entry.batchId,
        entry.toQualityStatus ?? entry.qualityStatus,
        entry.quantity,
        entry.createdAt,
      );
    }
  }

  const putawayTargetBin = mustAt(storageBins, 9);
  const expectedKey = `bin:${putawayTargetBin.id}:${putawaySku.id}:none:good`;
  const existingTargetQuant = quantMap.get(expectedKey);
  if (existingTargetQuant) {
    quantMap.set(expectedKey, {
      ...existingTargetQuant,
      quantityExpected: existingTargetQuant.quantityExpected + 15,
    });
  } else {
    quantMap.set(expectedKey, {
      id: nextId(),
      warehouseId,
      locationType: "bin",
      locationId: putawayTargetBin.id,
      skuId: putawaySku.id,
      batchId: null,
      qualityStatus: "good",
      quantityOnHand: 0,
      quantityAllocated: 0,
      quantityExpected: 15,
      earliestReceiptAt: null,
    });
  }

  const vipQuantKey = `bin:${mustAt(storageBins, 0).id}:${sku0.id}:${batchBySkuId.get(sku0.id)?.id ?? "none"}:good`;
  const vipQuant = quantMap.get(vipQuantKey);
  if (vipQuant && vipQuant.quantityOnHand >= 10) {
    quantMap.set(vipQuantKey, { ...vipQuant, quantityAllocated: 10 });
  }

  const stockQuants = Array.from(quantMap.values());

  const asns: SandboxAsnSeed[] = [
    {
      id: nextId(),
      warehouseId,
      asnNumber: "ASN-SBX-001",
      supplierId: mustAt(partners, 0).id,
      status: "expected",
      expectedArrivalAt: daysAgo(now, -2),
      createdAt: daysAgo(now, 3),
      lines: [
        {
          id: nextId(),
          skuId: mustAt(skus, 10).id,
          quantityExpected: 24,
          quantityReceived: 0,
          reasonCode: null,
        },
      ],
    },
    {
      id: nextId(),
      warehouseId,
      asnNumber: "ASN-SBX-002",
      supplierId: mustAt(partners, 1).id,
      status: "in_receiving",
      expectedArrivalAt: daysAgo(now, 0),
      createdAt: daysAgo(now, 2),
      lines: [
        {
          id: nextId(),
          skuId: mustAt(skus, 11).id,
          quantityExpected: 30,
          quantityReceived: 15,
          reasonCode: null,
        },
      ],
    },
    {
      id: nextId(),
      warehouseId,
      asnNumber: "ASN-SBX-003",
      supplierId: mustAt(partners, 2).id,
      status: "discrepancy",
      expectedArrivalAt: daysAgo(now, 4),
      createdAt: daysAgo(now, 6),
      lines: [
        {
          id: nextId(),
          skuId: qrnSku.id,
          quantityExpected: 25,
          quantityReceived: 20,
          reasonCode: "shortage",
        },
      ],
    },
  ];

  const outboundOrders: SandboxOutboundOrderSeed[] = [
    {
      id: nextId(),
      warehouseId,
      orderNumber: "OUT-SBX-001",
      clientId: mustAt(partners, 3).id,
      status: "new",
      isVip: false,
      createdAt: daysAgo(now, 1),
      lines: [
        {
          id: nextId(),
          skuId: mustAt(skus, 7).id,
          quantityOrdered: 8,
          quantityAllocated: 0,
          quantityPicked: 0,
          quantityChecked: 0,
          quantityPacked: 0,
        },
      ],
    },
    {
      id: nextId(),
      warehouseId,
      orderNumber: "OUT-SBX-002",
      clientId: mustAt(partners, 4).id,
      status: "allocated",
      isVip: true,
      createdAt: daysAgo(now, 2),
      lines: [
        {
          id: nextId(),
          skuId: sku0.id,
          quantityOrdered: 10,
          quantityAllocated: 10,
          quantityPicked: 0,
          quantityChecked: 0,
          quantityPacked: 0,
        },
      ],
    },
    {
      id: nextId(),
      warehouseId,
      orderNumber: "OUT-SBX-003",
      clientId: mustAt(partners, 5).id,
      status: "checked",
      isVip: false,
      createdAt: daysAgo(now, 3),
      lines: [
        {
          id: nextId(),
          skuId: mustAt(skus, 8).id,
          quantityOrdered: 6,
          quantityAllocated: 6,
          quantityPicked: 6,
          quantityChecked: 6,
          quantityPacked: 0,
        },
      ],
    },
    {
      id: nextId(),
      warehouseId,
      orderNumber: "OUT-SBX-004",
      clientId: mustAt(partners, 3).id,
      status: "packed",
      isVip: false,
      createdAt: daysAgo(now, 4),
      lines: [
        {
          id: nextId(),
          skuId: mustAt(skus, 12).id,
          quantityOrdered: 5,
          quantityAllocated: 5,
          quantityPicked: 5,
          quantityChecked: 5,
          quantityPacked: 5,
        },
      ],
    },
    {
      id: nextId(),
      warehouseId,
      orderNumber: "OUT-SBX-005",
      clientId: mustAt(partners, 4).id,
      status: "shipped",
      isVip: false,
      createdAt: daysAgo(now, 15),
      lines: [
        {
          id: nextId(),
          skuId: sku0.id,
          quantityOrdered: 12,
          quantityAllocated: 12,
          quantityPicked: 12,
          quantityChecked: 12,
          quantityPacked: 12,
        },
      ],
    },
  ];

  const checkerDiscrepancies: SandboxCheckerDiscrepancySeed[] = [
    {
      id: nextId(),
      warehouseId,
      outboundOrderId: mustAt(outboundOrders, 2).id,
      skuId: mustAt(skus, 8).id,
      reasonCode: "damaged_during_picking",
      quantityDiscrepancy: 1,
      createdAt: daysAgo(now, 3),
    },
  ];

  const activeCampaignId = nextId();
  const cycleCountCampaigns: SandboxCycleCountCampaignSeed[] = [
    {
      id: activeCampaignId,
      warehouseId,
      name: "Sandbox Weekly Blind Cycle Count",
      status: "active",
      createdByUserId: ownerUserId,
      createdAt: daysAgo(now, 2),
    },
  ];

  const recountRecords: SandboxRecountRecordSeed[] = [
    {
      id: nextId(),
      warehouseId,
      campaignId: activeCampaignId,
      binId: mustAt(storageBins, 0).id,
      status: "accurate",
      isSelfApproved: true,
      createdAt: daysAgo(now, 10),
    },
    {
      id: nextId(),
      warehouseId,
      campaignId: activeCampaignId,
      binId: mustAt(storageBins, 1).id,
      status: "variance",
      isSelfApproved: true,
      createdAt: daysAgo(now, 9),
    },
    {
      id: nextId(),
      warehouseId,
      campaignId: activeCampaignId,
      binId: mustAt(storageBins, 2).id,
      status: "rejected_superseded",
      isSelfApproved: false,
      createdAt: daysAgo(now, 8),
    },
    {
      id: nextId(),
      warehouseId,
      campaignId: activeCampaignId,
      binId: mustAt(storageBins, 3).id,
      status: "pending_review",
      isSelfApproved: false,
      createdAt: daysAgo(now, 2),
    },
  ];

  const binFreezeHolds: SandboxBinFreezeHoldSeed[] = [
    {
      id: nextId(),
      warehouseId,
      binId: auditFrozenBin.id,
      holdOrigin: "cycle_count",
      reason: "Blind recount in progress",
      placedAt: daysAgo(now, 2),
      releasedAt: null,
    },
    {
      id: nextId(),
      warehouseId,
      binId: shortPickFrozenBin.id,
      holdOrigin: "short_pick",
      reason: "Short-pick discrepancy detected",
      placedAt: daysAgo(now, 1),
      releasedAt: null,
    },
  ];

  const tasks: SandboxTaskSeed[] = [
    {
      id: nextId(),
      warehouseId,
      taskType: "putaway",
      status: "open",
      assignedToUserId: null,
      sourceBinId: rcvBin.id,
      targetBinId: putawayTargetBin.id,
      skuId: putawaySku.id,
      batchId: null,
      quantity: 15,
      claimToken: null,
      createdAt: daysAgo(now, 1),
    },
    {
      id: nextId(),
      warehouseId,
      taskType: "blind_recount",
      status: "in_progress",
      assignedToUserId: ownerUserId,
      sourceBinId: auditFrozenBin.id,
      targetBinId: null,
      skuId: null,
      batchId: null,
      quantity: null,
      claimToken: nextId(),
      createdAt: daysAgo(now, 2),
    },
  ];

  const logicalFootprintBytes =
    zones.length * 160 +
    bins.length * 240 +
    skus.length * 320 +
    partners.length * 200 +
    putawayRules.length * 180 +
    stockQuants.length * 220 +
    stockLedgerEntries.length * 260;

  const summary: SandboxBaselineSummary = {
    activeBinsCount: bins.length,
    zonesCount: zones.length,
    skusCount: skus.length,
    baseUomFamiliesCount: new Set(skus.map((sku) => sku.baseUom)).size,
    partnersCount: partners.length,
    putawayRulesCount: putawayRules.length,
    frozenBinsCount: bins.filter((bin) => bin.isFrozen).length,
    ledgerEntriesCount: stockLedgerEntries.length,
    historySpanDays: 95,
    externalImageAssetsCount: 0,
    logicalFootprintBytes,
  };

  return {
    warehouseId,
    ownerUserId,
    generatedAt: now,
    zones,
    bins,
    categories,
    skus,
    skuPackaging,
    batches,
    partners,
    putawayRules,
    asns,
    outboundOrders,
    checkerDiscrepancies,
    cycleCountCampaigns,
    recountRecords,
    binFreezeHolds,
    tasks,
    stockLedgerEntries,
    stockQuants,
    summary,
  };
}
