import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";

export const WAREHOUSE_TASK_TYPES = ["putaway", "pick", "putback", "blind_recount"] as const;
export type WarehouseTaskType = (typeof WAREHOUSE_TASK_TYPES)[number];

export const WAREHOUSE_TASK_STATUSES = [
  "open",
  "in_progress",
  "bound_pending",
  "completed",
  "cancelled",
] as const;
export type WarehouseTaskStatus = (typeof WAREHOUSE_TASK_STATUSES)[number];

export const WAREHOUSE_TASK_ORIGINS = [
  "inbound_receipt",
  "quarantine_release",
  "outbound_order",
  "outbound_cancel_cart",
  "outbound_cancel_staging",
  "short_pick_freeze",
  "cycle_count_campaign",
  "recount_rejection",
] as const;
export type WarehouseTaskOrigin = (typeof WAREHOUSE_TASK_ORIGINS)[number];

export const TASK_RECLAIM_REASON_CODES = [
  "worker_off_shift",
  "lost_device",
  "role_changed",
  "stalled_cart",
  "stalled_recount",
  "other",
] as const;
export type TaskReclaimReasonCode = (typeof TASK_RECLAIM_REASON_CODES)[number];

export function assertTaskCanClaim(input: {
  taskStatus: WarehouseTaskStatus;
  assignedToUserId: string | null;
  actorAlreadyHasActiveTask: boolean;
}): Result<void, AppError> {
  if (input.taskStatus !== "open" || input.assignedToUserId !== null) {
    return err(
      createAppError("TASK_ALREADY_CLAIMED", "This putaway task has already been claimed.", {
        taskStatus: input.taskStatus,
      }),
    );
  }
  if (input.actorAlreadyHasActiveTask) {
    return err(
      createAppError(
        "CONFLICT",
        "You already have an active in-progress putaway task in this warehouse.",
      ),
    );
  }
  return ok(undefined);
}

function assertActiveAssignee(input: {
  taskStatus: WarehouseTaskStatus;
  assignedToUserId: string | null;
  actorUserId: string;
}): Result<void, AppError> {
  if (input.taskStatus !== "in_progress") {
    return err(
      createAppError("CONFLICT", `Task is '${input.taskStatus}' and must be 'in_progress'.`, {
        taskStatus: input.taskStatus,
      }),
    );
  }
  if (input.assignedToUserId !== input.actorUserId) {
    return err(createAppError("FORBIDDEN", "Only the worker assigned to this task can modify it."));
  }
  return ok(undefined);
}

export function assertTaskCanPickup(input: {
  taskStatus: WarehouseTaskStatus;
  assignedToUserId: string | null;
  actorUserId: string;
  pickedUpAt: Date | null;
}): Result<void, AppError> {
  const ownership = assertActiveAssignee(input);
  if (!ownership.ok) {
    return ownership;
  }
  if (input.pickedUpAt !== null) {
    return err(createAppError("CONFLICT", "Task stock has already been picked up into cart."));
  }
  return ok(undefined);
}

export function assertTaskCanComplete(input: {
  taskStatus: WarehouseTaskStatus;
  assignedToUserId: string | null;
  actorUserId: string;
  pickedUpAt: Date | null;
  needsTargetBin: boolean;
  targetBinId: string | null;
}): Result<void, AppError> {
  const ownership = assertActiveAssignee(input);
  if (!ownership.ok) {
    return ownership;
  }
  if (input.pickedUpAt === null) {
    return err(
      createAppError(
        "CONFLICT",
        "Task stock must be picked up from the source bin before placement can be completed.",
      ),
    );
  }
  if (input.needsTargetBin || input.targetBinId === null) {
    return err(
      createAppError(
        "CONFLICT",
        "Task requires a valid target storage bin (select one via manual override or wait for rule suggestion).",
      ),
    );
  }
  return ok(undefined);
}

export function assertTaskCanOverrideTarget(input: {
  taskStatus: WarehouseTaskStatus;
  assignedToUserId: string | null;
  actorUserId: string;
}): Result<void, AppError> {
  return assertActiveAssignee(input);
}

export function assertTaskCanAbort(input: {
  taskType?: WarehouseTaskType;
  sourceOrigin?: WarehouseTaskOrigin;
  taskStatus: WarehouseTaskStatus;
  assignedToUserId: string | null;
  actorUserId: string;
}): Result<void, AppError> {
  if (input.taskType === "pick" || input.taskType === "blind_recount") {
    return err(
      createAppError(
        "CONFLICT",
        `Task type '${input.taskType}' cannot be aborted via putaway/putback abort.`,
        {
          taskType: input.taskType,
        },
      ),
    );
  }
  if (input.sourceOrigin === "outbound_cancel_cart") {
    return err(
      createAppError(
        "CONFLICT",
        "Cart-origin Putback tasks cannot be aborted; complete placement or ask a supervisor to reassign after physical handoff.",
      ),
    );
  }
  return assertActiveAssignee(input);
}

export function assertTaskCanReclaim(input: {
  taskStatus: WarehouseTaskStatus;
}): Result<void, AppError> {
  if (input.taskStatus !== "in_progress") {
    return err(
      createAppError("CONFLICT", "Only an in-progress task can be reclaimed by a supervisor.", {
        taskStatus: input.taskStatus,
      }),
    );
  }
  return ok(undefined);
}

function unwrapPgError(error: unknown): { code?: string; constraint?: string } | null {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === "object"; depth += 1) {
    const candidate = current as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (typeof candidate.code === "string") {
      return {
        code: candidate.code,
        constraint: typeof candidate.constraint === "string" ? candidate.constraint : undefined,
      };
    }
    current = candidate.cause;
  }
  return null;
}

export function assertBlindRecountCanComplete(input: {
  readonly taskType: WarehouseTaskType;
  readonly status: WarehouseTaskStatus;
  readonly assignedToUserId: string | null;
  readonly actorUserId: string;
  readonly expectedClaimToken: string | null;
  readonly providedClaimToken: string;
}): Result<void, AppError> {
  if (input.taskType !== "blind_recount") {
    return err(createAppError("CONFLICT", "Task is not a Blind Recount Task."));
  }
  if (input.status !== "in_progress") {
    return err(
      createAppError(
        "CONFLICT",
        "This count session is no longer active. Refresh the queue to continue.",
        {
          rule: "stale_claim_token",
        },
      ),
    );
  }
  if (input.assignedToUserId !== input.actorUserId) {
    return err(
      createAppError("FORBIDDEN", "Only the assigned Inventory Auditor can submit this count."),
    );
  }
  if (!input.expectedClaimToken || input.expectedClaimToken !== input.providedClaimToken) {
    return err(
      createAppError(
        "CONFLICT",
        "This count session is no longer active. Refresh the queue to continue.",
        {
          rule: "stale_claim_token",
        },
      ),
    );
  }
  return ok(undefined);
}

export function assertBlindRecountCanCancel(input: {
  readonly taskType: WarehouseTaskType;
  readonly status: WarehouseTaskStatus;
  readonly sourceOrigin: WarehouseTaskOrigin;
}): Result<void, AppError> {
  if (input.taskType !== "blind_recount" || input.status !== "open") {
    return err(
      createAppError(
        "CONFLICT",
        "Only open campaign-origin counts can be cancelled; in-progress and pending-review counts cannot be cancelled.",
        { rule: "invalid_cancel_lifecycle" },
      ),
    );
  }
  if (input.sourceOrigin !== "cycle_count_campaign") {
    return err(
      createAppError(
        "CONFLICT",
        "Mandatory rejected attempt+1 or Short-Pick recounts cannot be cancelled.",
        { rule: "invalid_cancel_lifecycle" },
      ),
    );
  }
  return ok(undefined);
}

export function assertBlindRecountCanReclaim(input: {
  readonly taskType: WarehouseTaskType;
  readonly status: WarehouseTaskStatus;
}): Result<void, AppError> {
  if (input.taskType !== "blind_recount" || input.status !== "in_progress") {
    return err(
      createAppError("CONFLICT", "Only in-progress Blind Recount Tasks can be reclaimed."),
    );
  }
  return ok(undefined);
}

export function isSingleActiveTaskViolation(error: unknown): boolean {
  const pgError = unwrapPgError(error);
  if (!pgError) {
    return false;
  }
  return (
    pgError.code === "23505" &&
    (!pgError.constraint || pgError.constraint === "uq_warehouse_tasks_single_active_per_worker")
  );
}
