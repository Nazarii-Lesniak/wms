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
        callerUserId: input.callerUserId,
        status: input.status,
        after: input.after,
        limit: input.limit,
      });

      return ok(page);
    },

    async listBlindCountSimulateScanCatalog(input: {
      readonly warehouseId: string;
      readonly callerUserId: string;
      readonly taskId: string;
      readonly search?: string | null;
      readonly after?: string | null;
      readonly limit?: number;
    }): Promise<
      Result<
        {
          readonly assignedBinId: string;
          readonly assignedBinBarcode: string;
        } & Awaited<ReturnType<AuditPorts["queries"]["listSimulateScanCatalog"]>>,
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
      if (membershipResult.value.activeRole !== "inventory_auditor") {
        return err({
          code: "FORBIDDEN",
          message: "Only Inventory Auditor may access the blind count scan catalog.",
        });
      }

      const assignedBin = await ports.queries.getBlindRecountAssignedBin(
        input.warehouseId,
        input.taskId,
      );
      if (!assignedBin) {
        return err({ code: "NOT_FOUND", message: "Blind Recount Task not found." });
      }

      const page = await ports.queries.listSimulateScanCatalog(input.warehouseId, {
        search: input.search,
        after: input.after,
        limit: input.limit,
      });
      return ok({
        assignedBinId: assignedBin.binId,
        assignedBinBarcode: assignedBin.canonicalAddress,
        ...page,
      });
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

        const fullDetail = detail as {
          readonly binId?: string;
          readonly lines?: readonly { readonly skuId: string; readonly countedQuantity: number }[];
          readonly unmatchedFindings?: readonly {
            readonly linkedSkuId?: string | null;
            readonly quantity: number;
          }[];
        };
        if (fullDetail.binId) {
          const countedQuantities: { readonly skuId: string; readonly quantity: number }[] = [];
          for (const line of fullDetail.lines ?? []) {
            if (line.countedQuantity > 0) {
              countedQuantities.push({ skuId: line.skuId, quantity: line.countedQuantity });
            }
          }
          for (const finding of fullDetail.unmatchedFindings ?? []) {
            if (finding.linkedSkuId && finding.quantity > 0) {
              countedQuantities.push({ skuId: finding.linkedSkuId, quantity: finding.quantity });
            }
          }
          const advisories = await ports.withTransaction((transaction) =>
            ports.inventory.evaluateAuditAdvisoryWarningsInTx(
              transaction,
              input.warehouseId,
              fullDetail.binId as string,
              countedQuantities,
            ),
          );
          return ok({
            ...(detail as Record<string, unknown>),
            staticBinWarning: advisories.staticBinWarning,
            weightLimitWarning: advisories.weightLimitWarning,
          });
        }
      }

      return ok(detail);
    },
  };
}
