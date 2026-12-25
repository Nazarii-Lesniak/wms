export interface BlindCountDraftLine {
  readonly skuId: string;
  readonly skuPackagingId?: string | null;
  readonly batchId: string | null;
  readonly qualityStatus: "good";
  readonly quantity: number;
}

export interface BlindCountDraftUnmatchedFinding {
  readonly findingKind:
    | "defect_in_storage"
    | "quarantine_in_storage"
    | "unknown_batch"
    | "inactive_or_unlisted_sku";
  readonly scannedSkuCode: string | null;
  readonly scannedBatchCode: string | null;
  readonly linkedSkuId?: string | null;
  readonly linkedBatchId?: string | null;
  readonly quantity: number;
  readonly note: string | null;
}

export interface BlindCountDraftState {
  readonly confirmedEmptyBin: boolean;
  readonly countedLines: readonly BlindCountDraftLine[];
  readonly unmatchedFindings: readonly BlindCountDraftUnmatchedFinding[];
}

export interface DraftStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const EMPTY_DRAFT: BlindCountDraftState = {
  confirmedEmptyBin: false,
  countedLines: [],
  unmatchedFindings: [],
};

function getBrowserStorage(): DraftStorageAdapter | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function buildBlindCountDraftKey(
  warehouseId: string,
  taskId: string,
  claimToken: string,
): string {
  return `wms.audit.draft.${warehouseId}.${taskId}.${claimToken}`;
}

export function loadBlindCountDraft(
  warehouseId: string,
  taskId: string,
  claimToken: string,
  storage: DraftStorageAdapter | null = getBrowserStorage(),
): BlindCountDraftState {
  if (!storage || !claimToken) {
    return EMPTY_DRAFT;
  }
  try {
    const raw = storage.getItem(buildBlindCountDraftKey(warehouseId, taskId, claimToken));
    if (!raw) {
      return EMPTY_DRAFT;
    }
    const parsed = JSON.parse(raw) as Partial<BlindCountDraftState>;
    return {
      confirmedEmptyBin: Boolean(parsed.confirmedEmptyBin),
      countedLines: Array.isArray(parsed.countedLines) ? parsed.countedLines : [],
      unmatchedFindings: Array.isArray(parsed.unmatchedFindings) ? parsed.unmatchedFindings : [],
    };
  } catch {
    return EMPTY_DRAFT;
  }
}

export function saveBlindCountDraft(
  warehouseId: string,
  taskId: string,
  claimToken: string,
  draft: BlindCountDraftState,
  storage: DraftStorageAdapter | null = getBrowserStorage(),
): void {
  if (!storage || !claimToken) {
    return;
  }
  try {
    storage.setItem(
      buildBlindCountDraftKey(warehouseId, taskId, claimToken),
      JSON.stringify(draft),
    );
  } catch {
    // Ignore quota or private-mode errors so floor counting never crashes.
  }
}

export function clearBlindCountDraft(
  warehouseId: string,
  taskId: string,
  claimToken: string,
  storage: DraftStorageAdapter | null = getBrowserStorage(),
): void {
  if (!storage || !claimToken) {
    return;
  }
  try {
    storage.removeItem(buildBlindCountDraftKey(warehouseId, taskId, claimToken));
  } catch {
    // Ignore storage removal errors.
  }
}
