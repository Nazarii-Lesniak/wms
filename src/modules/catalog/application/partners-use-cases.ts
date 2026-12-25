import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  CATALOG_ERROR_REASONS,
  canWriteCatalog,
  createCatalogConflictError,
  createCatalogNotFoundError,
  isPartnerRoleCompatibleWithUsage,
  normalizeDisplayName,
  normalizeOptionalText,
  normalizeOptionalWorkEmail,
  normalizePartnerCode,
  validatePartnerRoleType,
} from "../domain";
import type { CatalogAppPorts, PartnerDto } from "./ports";

export interface CreatePartnerInput {
  readonly partnerCode: string;
  readonly name: string;
  readonly roleType: string;
  readonly contactName?: string | null;
  readonly workEmail?: string | null;
  readonly businessPhone?: string | null;
}

export interface UpdatePartnerInput {
  readonly name: string;
  readonly roleType: string;
  readonly contactName?: string | null;
  readonly workEmail?: string | null;
  readonly businessPhone?: string | null;
}

export function createPartnerUseCases(ports: CatalogAppPorts) {
  async function requireOperator(
    userId: string,
    warehouseId: string,
  ): Promise<Result<void, AppError>> {
    const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
    if (!memberResult.ok) {
      return memberResult;
    }
    if (!canWriteCatalog(memberResult.value.activeRole)) {
      return err(
        createAppError("FORBIDDEN", "WMS Operator role is required for partner modifications.", {
          reason: CATALOG_ERROR_REASONS.OPERATOR_REQUIRED,
        }),
      );
    }
    return ok(undefined);
  }

  return {
    async createPartner(
      userId: string,
      warehouseId: string,
      input: CreatePartnerInput,
    ): Promise<Result<PartnerDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      const codeResult = normalizePartnerCode(input.partnerCode);
      if (!codeResult.ok) {
        return codeResult;
      }
      const nameResult = normalizeDisplayName(input.name, {
        field: "name",
        maxLength: 120,
        label: "Partner name",
      });
      if (!nameResult.ok) {
        return nameResult;
      }
      const roleResult = validatePartnerRoleType(input.roleType);
      if (!roleResult.ok) {
        return roleResult;
      }
      const contactNameResult = normalizeOptionalText(input.contactName, {
        field: "contact_name",
        maxLength: 120,
        label: "Contact name",
      });
      if (!contactNameResult.ok) {
        return contactNameResult;
      }
      const workEmailResult = normalizeOptionalWorkEmail(input.workEmail);
      if (!workEmailResult.ok) {
        return workEmailResult;
      }
      const phoneResult = normalizeOptionalText(input.businessPhone, {
        field: "business_phone",
        maxLength: 40,
        label: "Business phone",
      });
      if (!phoneResult.ok) {
        return phoneResult;
      }

      return ports.runInTransaction(async (transaction) => {
        await ports.lockWarehouseForUpdate(transaction, warehouseId);
        const duplicate = await ports.partners.existsByPartnerCodeInTx(
          transaction,
          warehouseId,
          codeResult.value,
        );
        if (duplicate) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.PARTNER_CODE_DUPLICATE,
              "A Partner with this code already exists in the warehouse.",
            ),
          );
        }

        const created = await ports.partners.insertPartner(transaction, {
          id: ports.generateId(),
          warehouseId,
          partnerCode: codeResult.value,
          name: nameResult.value,
          roleType: roleResult.value,
          contactName: contactNameResult.value,
          workEmail: workEmailResult.value,
          businessPhone: phoneResult.value,
        });
        return ok(created);
      });
    },

    async updatePartner(
      userId: string,
      warehouseId: string,
      partnerId: string,
      input: UpdatePartnerInput,
    ): Promise<Result<PartnerDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      const nameResult = normalizeDisplayName(input.name, {
        field: "name",
        maxLength: 120,
        label: "Partner name",
      });
      if (!nameResult.ok) {
        return nameResult;
      }
      const roleResult = validatePartnerRoleType(input.roleType);
      if (!roleResult.ok) {
        return roleResult;
      }
      const contactNameResult = normalizeOptionalText(input.contactName, {
        field: "contact_name",
        maxLength: 120,
        label: "Contact name",
      });
      if (!contactNameResult.ok) {
        return contactNameResult;
      }
      const workEmailResult = normalizeOptionalWorkEmail(input.workEmail);
      if (!workEmailResult.ok) {
        return workEmailResult;
      }
      const phoneResult = normalizeOptionalText(input.businessPhone, {
        field: "business_phone",
        maxLength: 40,
        label: "Business phone",
      });
      if (!phoneResult.ok) {
        return phoneResult;
      }

      return ports.runInTransaction(async (transaction) => {
        await ports.lockWarehouseForUpdate(transaction, warehouseId);
        const existing = await ports.partners.findByIdInTxForUpdate(
          transaction,
          warehouseId,
          partnerId,
        );
        if (!existing) {
          return err(createCatalogNotFoundError("Partner"));
        }

        const usage = await ports.usageProvider.inspectPartnerUsage(
          transaction,
          warehouseId,
          partnerId,
        );
        if (
          !isPartnerRoleCompatibleWithUsage({
            newRoleType: roleResult.value,
            hasInboundAsnReferences: usage.hasInboundAsnReferences,
            hasOutboundOrderReferences: usage.hasOutboundOrderReferences,
          })
        ) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.PARTNER_ROLE_NARROWING_BLOCKED,
              "Cannot remove a partner role referenced by existing inbound or outbound documents.",
            ),
          );
        }

        const updated = await ports.partners.updatePartner(transaction, warehouseId, partnerId, {
          name: nameResult.value,
          roleType: roleResult.value,
          contactName: contactNameResult.value,
          workEmail: workEmailResult.value,
          businessPhone: phoneResult.value,
        });
        return updated ? ok(updated) : err(createCatalogNotFoundError("Partner"));
      });
    },

    async deactivatePartner(
      userId: string,
      warehouseId: string,
      partnerId: string,
    ): Promise<Result<PartnerDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      return ports.runInTransaction(async (transaction) => {
        await ports.lockWarehouseForUpdate(transaction, warehouseId);
        const existing = await ports.partners.findByIdInTxForUpdate(
          transaction,
          warehouseId,
          partnerId,
        );
        if (!existing) {
          return err(createCatalogNotFoundError("Partner"));
        }

        const updated = await ports.partners.updatePartnerActiveState(
          transaction,
          warehouseId,
          partnerId,
          false,
        );
        return updated ? ok(updated) : err(createCatalogNotFoundError("Partner"));
      });
    },

    async reactivatePartner(
      userId: string,
      warehouseId: string,
      partnerId: string,
    ): Promise<Result<PartnerDto, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      return ports.runInTransaction(async (transaction) => {
        await ports.lockWarehouseForUpdate(transaction, warehouseId);
        const existing = await ports.partners.findByIdInTxForUpdate(
          transaction,
          warehouseId,
          partnerId,
        );
        if (!existing) {
          return err(createCatalogNotFoundError("Partner"));
        }

        const updated = await ports.partners.updatePartnerActiveState(
          transaction,
          warehouseId,
          partnerId,
          true,
        );
        return updated ? ok(updated) : err(createCatalogNotFoundError("Partner"));
      });
    },

    async deletePartner(
      userId: string,
      warehouseId: string,
      partnerId: string,
    ): Promise<Result<{ readonly deleted: true }, AppError>> {
      const authResult = await requireOperator(userId, warehouseId);
      if (!authResult.ok) {
        return authResult;
      }

      return ports.runInTransaction(async (transaction) => {
        await ports.lockWarehouseForUpdate(transaction, warehouseId);
        const existing = await ports.partners.findByIdInTxForUpdate(
          transaction,
          warehouseId,
          partnerId,
        );
        if (!existing) {
          return err(createCatalogNotFoundError("Partner"));
        }

        const usage = await ports.usageProvider.inspectPartnerUsage(
          transaction,
          warehouseId,
          partnerId,
        );
        if (usage.hasInboundAsnReferences || usage.hasOutboundOrderReferences) {
          return err(
            createCatalogConflictError(
              CATALOG_ERROR_REASONS.PARTNER_REFERENCED,
              "Referenced partners cannot be hard-deleted. Softly deactivate instead.",
            ),
          );
        }

        await ports.partners.deletePartner(transaction, warehouseId, partnerId);
        return ok({ deleted: true });
      });
    },
  };
}
