import type {
  BlindRecountSourceOrigin,
  CampaignBinLinkStatus,
  CycleCountCampaignStatus,
} from "./constants";

export function computeCampaignStatus(counts: {
  readonly totalBinsCount: number;
  readonly completedBinsCount: number;
  readonly cancelledBinsCount: number;
}): CycleCountCampaignStatus {
  const settled = counts.completedBinsCount + counts.cancelledBinsCount;
  if (settled < counts.totalBinsCount) {
    return "in_progress";
  }
  if (counts.completedBinsCount === 0 && counts.cancelledBinsCount === counts.totalBinsCount) {
    return "cancelled";
  }
  return "completed";
}

export function canCancelCampaignBin(input: {
  readonly linkStatus: CampaignBinLinkStatus;
  readonly taskStatus: string | null;
  readonly taskSourceOrigin: BlindRecountSourceOrigin | string | null;
  readonly isSharedLink: boolean;
}): { readonly allowed: true } | { readonly allowed: false; readonly reason: string } {
  if (input.linkStatus !== "active") {
    return {
      allowed: false,
      reason: "This campaign bin count has already been settled or cancelled.",
    };
  }
  if (input.taskStatus !== "open") {
    return {
      allowed: false,
      reason:
        "Only open campaign-origin counts can be cancelled; in-progress and pending-review counts cannot be cancelled.",
    };
  }
  if (!input.isSharedLink && input.taskSourceOrigin === "recount_rejection") {
    return {
      allowed: false,
      reason: "Mandatory rejected attempt+1 recounts cannot be cancelled.",
    };
  }
  return { allowed: true };
}
