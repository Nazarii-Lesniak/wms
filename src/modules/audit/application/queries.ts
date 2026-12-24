import { type AppError, err, ok, type Result } from "@/shared/errors";
import type { AuditPorts } from "./ports";

export function createAuditQueries(ports: AuditPorts) {
  return {
    async listCycleCountCampaigns(input: {
      readonly warehouseId: string;
      readonly callerUserId: string;
      readonly status?: string | null;
      readonly skuId?: string | null;
      readonly search?: string | null;
      readonly after?: string | null;
      readonly limit?: number;
    }): Promise<Result<Awaited<ReturnType<AuditPorts["queries"]["listCampaigns"]>>, AppError>> {
      const membershipResult = await ports.warehouses.requireActiveMembership(
        input.warehouseId,
        input.callerUserId,
      );
      if (!membershipResult.ok) {
        return membershipResult;
      }

      const page = await ports.queries.listCampaigns({
        warehouseId: input.warehouseId,
        activeRole: membershipResult.value.activeRole,
        status: input.status,
        skuId: input.skuId,
        search: input.search,
        after: input.after,
        limit: input.limit,
      });

      return ok(page);
    },

    async getCycleCountCampaign(input: {
      readonly warehouseId: string;
      readonly callerUserId: string;
      readonly campaignId: string;
    }): Promise<
      Result<NonNullable<Awaited<ReturnType<AuditPorts["queries"]["getCampaignDetail"]>>>, AppError>
    > {
      const membershipResult = await ports.warehouses.requireActiveMembership(
        input.warehouseId,
        input.callerUserId,
      );
      if (!membershipResult.ok) {
        return membershipResult;
      }

      const detail = await ports.queries.getCampaignDetail({
        warehouseId: input.warehouseId,
        campaignId: input.campaignId,
        activeRole: membershipResult.value.activeRole,
      });
      if (!detail) {
        return err({ code: "NOT_FOUND", message: "Cycle Count Campaign not found." });
      }

      if (membershipResult.value.activeRole !== "inventory_auditor") {
        await ports.balanceViewLogs.upsertLastViewedAt(
          input.warehouseId,
          input.callerUserId,
          ports.now(),
        );
      }

      return ok(detail);
    },

    async listBlindRecountTasks(input: {
      readonly warehouseId: string;
      readonly callerUserId: string;
      readonly status?: string | null;
      readonly after?: string | null;
      readonly limit?: number;
    }): Promise<
      Result<Awaited<ReturnType<AuditPorts["tasks"]["listBlindRecountQueue"]>>, AppError>
    > {
      const membershipResult = await ports.warehouses.requireActiveMembership(
        input.warehouseId,
        input.callerUserId,
      );
      if (!membershipResult.ok) {
        return membershipResult;
      }

      const page = await ports.tasks.listBlindRecountQueue({
        warehouseId: input.warehouseId,
        status: input.status,
        after: input.after,
        limit: input.limit,
      });

      return ok(page);
    },

    async listBlindCountSimulateScanCatalog(input: {
      readonly warehouseId: string;
      readonly callerUserId: string;
      readonly search?: string | null;
    }): Promise<
      Result<Awaited<ReturnType<AuditPorts["queries"]["listSimulateScanCatalog"]>>, AppError>
    > {
      const membershipResult = await ports.warehouses.requireActiveMembership(
        input.warehouseId,
        input.callerUserId,
      );
      if (!membershipResult.ok) {
        return membershipResult;
      }

      const items = await ports.queries.listSimulateScanCatalog(input.warehouseId, input.search);
      return ok(items);
    },

    async listDiscrepancyAdjustments(input: {
      readonly warehouseId: string;
      readonly callerUserId: string;
      readonly status?: string | null;
      readonly binId?: string | null;
      readonly after?: string | null;
      readonly limit?: number;
    }): Promise<Result<Awaited<ReturnType<AuditPorts["queries"]["listAdjustments"]>>, AppError>> {
      const membershipResult = await ports.warehouses.requireActiveMembership(
        input.warehouseId,
        input.callerUserId,
      );
      if (!membershipResult.ok) {
        return membershipResult;
      }

      if (membershipResult.value.activeRole !== "inventory_auditor") {
        await ports.balanceViewLogs.upsertLastViewedAt(
          input.warehouseId,
          input.callerUserId,
          ports.now(),
        );
      }

      const page = await ports.queries.listAdjustments({
        warehouseId: input.warehouseId,
        activeRole: membershipResult.value.activeRole,
        status: input.status,
        binId: input.binId,
        after: input.after,
        limit: input.limit,
      });

      return ok(page);
    },

    async getDiscrepancyAdjustment(input: {
      readonly warehouseId: string;
      readonly callerUserId: string;
      readonly adjustmentId: string;
    }): Promise<
      Result<
        NonNullable<Awaited<ReturnType<AuditPorts["queries"]["getAdjustmentDetail"]>>>,
        AppError
      >
    > {
      const membershipResult = await ports.warehouses.requireActiveMembership(
        input.warehouseId,
        input.callerUserId,
      );
      if (!membershipResult.ok) {
        return membershipResult;
      }

      const detail = await ports.queries.getAdjustmentDetail({
        warehouseId: input.warehouseId,
        adjustmentId: input.adjustmentId,
        activeRole: membershipResult.value.activeRole,
      });
      if (!detail) {
        return err({ code: "NOT_FOUND", message: "Discrepancy Adjustment not found." });
      }

      if (membershipResult.value.activeRole !== "inventory_auditor") {
        await ports.balanceViewLogs.upsertLastViewedAt(
          input.warehouseId,
          input.callerUserId,
          ports.now(),
        );
      }

      return ok(detail);
    },
  };
}
