import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import {
  normalizeZoneCode,
  TOPOLOGY_ERROR_REASONS,
  validateZoneDisplayName,
  validateZoneType,
} from "../domain";
import {
  assertSystemAdministrator,
  createResourceNotFoundError,
  type TopologyCorePorts,
  type ZoneDto,
} from "./queries";

export function createZonesUseCases(ports: TopologyCorePorts) {
  return {
    async createZone(
      userId: string,
      warehouseId: string,
      input: {
        readonly code: string;
        readonly displayName: string;
        readonly zoneType: string;
      },
    ): Promise<Result<ZoneDto, AppError>> {
      const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
      if (!memberResult.ok) return memberResult;

      const roleCheck = assertSystemAdministrator(memberResult.value.activeRole);
      if (!roleCheck.ok) return roleCheck;

      const codeResult = normalizeZoneCode(input.code);
      if (!codeResult.ok) return codeResult;

      const displayNameResult = validateZoneDisplayName(input.displayName);
      if (!displayNameResult.ok) return displayNameResult;

      const zoneTypeResult = validateZoneType(input.zoneType);
      if (!zoneTypeResult.ok) return zoneTypeResult;

      return ports.runInTransaction(async (transaction) => {
        const lockedWarehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
        if (!lockedWarehouse) {
          return err(createResourceNotFoundError());
        }

        const existing = await ports.zones.findByCodeInTx(
          transaction,
          warehouseId,
          codeResult.value,
        );
        if (existing) {
          return err(
            createAppError(
              "CONFLICT",
              `A Zone with code ${codeResult.value} already exists in this warehouse.`,
              {
                reason: TOPOLOGY_ERROR_REASONS.ZONE_CODE_DUPLICATE,
                field: "code",
              },
            ),
          );
        }

        const created = await ports.zones.insertZone(transaction, {
          id: ports.generateId(),
          warehouseId,
          code: codeResult.value,
          displayName: displayNameResult.value,
          zoneType: zoneTypeResult.value,
        });
        return ok(created);
      });
    },

    async updateZone(
      userId: string,
      warehouseId: string,
      zoneId: string,
      input: {
        readonly code?: string;
        readonly displayName: string;
        readonly zoneType?: string;
      },
    ): Promise<Result<ZoneDto, AppError>> {
      const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
      if (!memberResult.ok) return memberResult;

      const roleCheck = assertSystemAdministrator(memberResult.value.activeRole);
      if (!roleCheck.ok) return roleCheck;

      const displayNameResult = validateZoneDisplayName(input.displayName);
      if (!displayNameResult.ok) return displayNameResult;

      return ports.runInTransaction(async (transaction) => {
        const lockedWarehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
        if (!lockedWarehouse) {
          return err(createResourceNotFoundError());
        }

        const currentZone = await ports.zones.lockZoneForUpdate(transaction, warehouseId, zoneId);
        if (!currentZone) {
          return err(createResourceNotFoundError());
        }

        const nextCodeResult =
          input.code !== undefined ? normalizeZoneCode(input.code) : ok(currentZone.code);
        if (!nextCodeResult.ok) return nextCodeResult;

        const nextZoneTypeResult =
          input.zoneType !== undefined
            ? validateZoneType(input.zoneType)
            : ok(currentZone.zoneType);
        if (!nextZoneTypeResult.ok) return nextZoneTypeResult;

        const codeChanged = nextCodeResult.value !== currentZone.code;
        const typeChanged = nextZoneTypeResult.value !== currentZone.zoneType;

        if (codeChanged || typeChanged) {
          const { totalCount } = await ports.zones.countBinsInZoneInTx(
            transaction,
            warehouseId,
            zoneId,
          );
          if (totalCount > 0) {
            return err(
              createAppError(
                "CONFLICT",
                "A Zone containing active or inactive Bins cannot change its code or operational type.",
                {
                  reason: TOPOLOGY_ERROR_REASONS.ZONE_POPULATED_IMMUTABLE,
                  total_bin_count: totalCount,
                },
              ),
            );
          }
        }

        if (codeChanged) {
          const duplicate = await ports.zones.findByCodeInTx(
            transaction,
            warehouseId,
            nextCodeResult.value,
          );
          if (duplicate && duplicate.id !== zoneId) {
            return err(
              createAppError(
                "CONFLICT",
                `A Zone with code ${nextCodeResult.value} already exists in this warehouse.`,
                {
                  reason: TOPOLOGY_ERROR_REASONS.ZONE_CODE_DUPLICATE,
                  field: "code",
                },
              ),
            );
          }
        }

        const updated = await ports.zones.updateZone(transaction, warehouseId, zoneId, {
          code: nextCodeResult.value,
          displayName: displayNameResult.value,
          zoneType: nextZoneTypeResult.value,
        });
        if (!updated) {
          return err(createResourceNotFoundError());
        }
        return ok(updated);
      });
    },

    async deleteZone(
      userId: string,
      warehouseId: string,
      zoneId: string,
    ): Promise<Result<{ readonly deletedZoneId: string }, AppError>> {
      const memberResult = await ports.requireWarehouseMember(userId, warehouseId);
      if (!memberResult.ok) return memberResult;

      const roleCheck = assertSystemAdministrator(memberResult.value.activeRole);
      if (!roleCheck.ok) return roleCheck;

      return ports.runInTransaction(async (transaction) => {
        const lockedWarehouse = await ports.lockWarehouseForUpdate(transaction, warehouseId);
        if (!lockedWarehouse) {
          return err(createResourceNotFoundError());
        }

        const currentZone = await ports.zones.lockZoneForUpdate(transaction, warehouseId, zoneId);
        if (!currentZone) {
          return err(createResourceNotFoundError());
        }

        const { totalCount } = await ports.zones.countBinsInZoneInTx(
          transaction,
          warehouseId,
          zoneId,
        );
        if (totalCount > 0) {
          return err(
            createAppError(
              "CONFLICT",
              "A Zone must contain zero active and zero inactive Bins before it can be deleted.",
              {
                reason: TOPOLOGY_ERROR_REASONS.ZONE_POPULATED_DELETE_BLOCKED,
                total_bin_count: totalCount,
              },
            ),
          );
        }

        const deleted = await ports.zones.deleteZone(transaction, warehouseId, zoneId);
        if (!deleted) {
          return err(createResourceNotFoundError());
        }
        return ok({ deletedZoneId: zoneId });
      });
    },
  };
}
