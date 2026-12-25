import type { StatusBadgeVariant } from "@/shared/ui/status-badge";

export function getCampaignStatusBadgeVariant(status: string): StatusBadgeVariant {
  switch (status) {
    case "in_progress":
      return "info";
    case "completed":
      return "success";
    case "cancelled":
      return "neutral";
    default:
      return "neutral";
  }
}

export function getRecountStatusBadgeVariant(status: string): StatusBadgeVariant {
  switch (status) {
    case "open":
      return "warning";
    case "in_progress":
      return "info";
    case "completed":
      return "success";
    case "cancelled":
      return "neutral";
    default:
      return "neutral";
  }
}

export function getAdjustmentStatusBadgeVariant(status: string): StatusBadgeVariant {
  switch (status) {
    case "pending_review":
      return "warning";
    case "approved":
      return "success";
    case "rejected":
      return "danger";
    default:
      return "neutral";
  }
}

export function getOutcomeTagBadgeVariant(tag: string): StatusBadgeVariant {
  switch (tag) {
    case "matched":
      return "success";
    case "shorted":
      return "warning";
    case "missing_in_full":
      return "danger";
    case "surplus":
      return "info";
    default:
      return "neutral";
  }
}

export function getFreezeHoldOriginBadgeVariant(origin: string): StatusBadgeVariant {
  switch (origin) {
    case "manual":
      return "danger";
    case "short_pick":
      return "warning";
    case "cycle_count":
      return "info";
    default:
      return "neutral";
  }
}
