import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { registerWorkspaceCrossModuleProviders } from "@/instrumentation";
import { createPartner, createSku } from "@/modules/catalog";
import {
  createCustomWarehouse,
  deleteWarehouseInDangerZone,
  directAddWarehouseMember,
  switchActiveRole,
} from "@/modules/warehouses";
import { closeDatabase, getDatabase } from "@/shared/db/client";
import { users } from "@/shared/db/schema";
import { generateUuidV7 } from "@/shared/ids";
import {
  allocateOutboundOrder,
  cancelOutboundOrder,
  confirmOrderShipment,
  createOutboundOrder,
  getOrderParcelLabelMetadata,
  getOutboundOrderDetail,
  packAndStageOrder,
  setOutboundOrderVip,
  verifyPickedOrder,
} from "../index";

const hasDatabase = Boolean(process.env.DATABASE_URL);

describe.skipIf(!hasDatabase)(
  "T16: outbound-fulfillment 9-role RBAC & cross-tenant 404 authz matrix (QG-3)",
  () => {
    beforeAll(() => {
      registerWorkspaceCrossModuleProviders();
    });

    afterAll(async () => {
      if (!hasDatabase) return;
      await closeDatabase();
    });

    async function seedUser(
      suffix: string,
    ): Promise<{ readonly id: string; readonly email: string }> {
      const db = getDatabase();
      const id = generateUuidV7();
      const email = `ob_authz_${suffix}_${id.slice(-6)}@example.test`;
      await db.insert(users).values({
        id,
        email,
        emailVerified: true,
        username: `oa_${id.slice(-10)}`,
        displayName: `Outbound Authz ${suffix}`,
      });
      return { id, email };
    }

    it("denies non-member cross-tenant reads with NOT_FOUND and enforces role boundaries", async () => {
      const owner = await seedUser("owner");
      const outsider = await seedUser("outsider");
      const picker = await seedUser("picker");
      const auditor = await seedUser("auditor");

      const warehouseResult = await createCustomWarehouse(owner.id, {
        name: `Outbound Authz ${Date.now()}`,
        address: "Kyiv",
        timezone: "Europe/Kyiv",
      });
      expect(warehouseResult.ok).toBe(true);
      if (!warehouseResult.ok) return;
      const warehouseId = warehouseResult.value.id;

      await directAddWarehouseMember(owner.id, warehouseId, {
        identifier: picker.email,
        grantedRoles: ["picker"],
      });
      await switchActiveRole(picker.id, warehouseId, { targetRole: "picker" });

      await directAddWarehouseMember(owner.id, warehouseId, {
        identifier: auditor.email,
        grantedRoles: ["inventory_auditor"],
      });
      await switchActiveRole(auditor.id, warehouseId, { targetRole: "inventory_auditor" });

      await switchActiveRole(owner.id, warehouseId, { targetRole: "wms_operator" });
      const partner = await createPartner(owner.id, warehouseId, {
        partnerCode: "CUST-AUTHZ-1",
        name: "Authz Customer",
        roleType: "customer",
      });
      const sku = await createSku(owner.id, warehouseId, {
        skuCode: "SKU-AUTHZ-1",
        name: "Authz Item",
        baseUom: "piece",
        trackBatches: false,
        requiresExpiry: false,
      });
      expect(partner.ok && sku.ok).toBe(true);
      if (!partner.ok || !sku.ok) return;

      const orderResult = await createOutboundOrder(owner.id, warehouseId, {
        orderNumber: "ORD-AUTHZ-01",
        partnerId: partner.value.id,
        lines: [{ skuId: sku.value.id, quantity: 2 }],
      });
      expect(orderResult.ok).toBe(true);
      if (!orderResult.ok) return;

      // Dispatcher cannot toggle VIP (Supervisor-only AC-03/AC-15)
      const dispatcherVip = await setOutboundOrderVip(
        owner.id,
        warehouseId,
        orderResult.value.order.id,
        { isVip: true },
      );
      expect(dispatcherVip.ok).toBe(false);
      if (!dispatcherVip.ok) expect(dispatcherVip.error.code).toBe("FORBIDDEN");

      // Non-packer/loader cannot fetch shipping parcel label metadata (AC-09/AC-15)
      const dispatcherLabels = await getOrderParcelLabelMetadata(
        owner.id,
        warehouseId,
        orderResult.value.order.id,
      );
      expect(dispatcherLabels.ok).toBe(false);
      if (!dispatcherLabels.ok) expect(dispatcherLabels.error.code).toBe("FORBIDDEN");

      const outsiderRead = await getOutboundOrderDetail(
        outsider.id,
        warehouseId,
        orderResult.value.order.id,
      );
      expect(outsiderRead.ok).toBe(false);
      if (!outsiderRead.ok) {
        expect(outsiderRead.error.code).toBe("NOT_FOUND");
      }

      const pickerAlloc = await allocateOutboundOrder(
        picker.id,
        warehouseId,
        orderResult.value.order.id,
      );
      expect(pickerAlloc.ok).toBe(false);
      if (!pickerAlloc.ok) {
        expect(pickerAlloc.error.code).toBe("FORBIDDEN");
      }

      const pickerVerify = await verifyPickedOrder(
        picker.id,
        warehouseId,
        orderResult.value.order.id,
        {
          verifiedItems: [
            {
              outboundOrderLineId: orderResult.value.lines[0]?.id ?? "",
              skuId: sku.value.id,
              batchId: null,
              quantity: 2,
            },
          ],
        },
      );
      expect(pickerVerify.ok).toBe(false);
      if (!pickerVerify.ok) expect(pickerVerify.error.code).toBe("FORBIDDEN");

      const pickerPack = await packAndStageOrder(
        picker.id,
        warehouseId,
        orderResult.value.order.id,
        {
          expeditionBinId: generateUuidV7(),
          parcels: [
            {
              items: [
                {
                  outboundOrderLineId: orderResult.value.lines[0]?.id ?? "",
                  skuId: sku.value.id,
                  batchId: null,
                  quantity: 2,
                },
              ],
            },
          ],
        },
      );
      expect(pickerPack.ok).toBe(false);
      if (!pickerPack.ok) expect(pickerPack.error.code).toBe("FORBIDDEN");

      const pickerShip = await confirmOrderShipment(
        picker.id,
        warehouseId,
        orderResult.value.order.id,
        { scannedParcelBarcodes: ["ORD-AUTHZ-01-P1"] },
      );
      expect(pickerShip.ok).toBe(false);
      if (!pickerShip.ok) expect(pickerShip.error.code).toBe("FORBIDDEN");

      const auditorVip = await setOutboundOrderVip(
        auditor.id,
        warehouseId,
        orderResult.value.order.id,
        { isVip: true },
      );
      expect(auditorVip.ok).toBe(false);
      if (!auditorVip.ok) {
        expect(auditorVip.error.code).toBe("FORBIDDEN");
      }

      // Exercise all remaining operational roles across the 9-role RBAC matrix (AC-15)
      const nonDispatcherRoles = [
        "system_administrator",
        "receiver",
        "checker",
        "packer",
        "loader",
      ] as const;
      for (const role of nonDispatcherRoles) {
        await switchActiveRole(owner.id, warehouseId, { targetRole: role });
        // None of these 5 roles may create outbound orders or toggle VIP
        const createDenied = await createOutboundOrder(owner.id, warehouseId, {
          orderNumber: `ORD-DENY-${role.slice(0, 4).toUpperCase()}`,
          partnerId: partner.value.id,
          lines: [{ skuId: sku.value.id, quantity: 1 }],
        });
        expect(createDenied.ok).toBe(false);
        if (!createDenied.ok) expect(createDenied.error.code).toBe("FORBIDDEN");

        const vipDenied = await setOutboundOrderVip(
          owner.id,
          warehouseId,
          orderResult.value.order.id,
          { isVip: true },
        );
        expect(vipDenied.ok).toBe(false);
        if (!vipDenied.ok) expect(vipDenied.error.code).toBe("FORBIDDEN");

        // Only packer and loader may fetch shipping parcel label metadata
        const labelRes = await getOrderParcelLabelMetadata(
          owner.id,
          warehouseId,
          orderResult.value.order.id,
        );
        if (role === "packer" || role === "loader") {
          expect(labelRes.ok || labelRes.error.code !== "FORBIDDEN").toBe(true);
        } else {
          expect(labelRes.ok).toBe(false);
          if (!labelRes.ok) expect(labelRes.error.code).toBe("FORBIDDEN");
        }
      }

      // Warehouse Manager / Supervisor can toggle VIP and cancel orders
      await switchActiveRole(owner.id, warehouseId, { targetRole: "warehouse_manager" });
      const managerVip = await setOutboundOrderVip(
        owner.id,
        warehouseId,
        orderResult.value.order.id,
        { isVip: true },
      );
      expect(managerVip.ok).toBe(true);

      // Stale-role mutation denial after switchActiveRole (AC-15): switching away from warehouse_manager immediately denies VIP toggle
      await switchActiveRole(owner.id, warehouseId, { targetRole: "wms_operator" });
      const staleVipDenied = await setOutboundOrderVip(
        owner.id,
        warehouseId,
        orderResult.value.order.id,
        { isVip: false },
      );
      expect(staleVipDenied.ok).toBe(false);
      if (!staleVipDenied.ok) expect(staleVipDenied.error.code).toBe("FORBIDDEN");

      // Cancel order cleanly
      const cancelNew = await cancelOutboundOrder(
        owner.id,
        warehouseId,
        orderResult.value.order.id,
        {
          reasonCode: "customer_cancelled",
        },
      );
      expect(cancelNew.ok).toBe(true);

      await switchActiveRole(owner.id, warehouseId, { targetRole: "system_administrator" });
      await deleteWarehouseInDangerZone(owner.id, warehouseId, {
        confirmationName: warehouseResult.value.name,
      });
    });
  },
);
