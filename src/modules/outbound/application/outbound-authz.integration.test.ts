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
  createOutboundOrder,
  getOutboundOrderDetail,
  setOutboundOrderVip,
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

      const partner = await createPartner(owner.id, warehouseId, {
        partnerCode: "CUST-AUTHZ-1",
        name: "Authz Customer",
        roleType: "customer",
      });
      const sku = await createSku(owner.id, warehouseId, {
        skuCode: "SKU-AUTHZ-1",
        name: "Authz Item",
        baseUom: "pcs",
        trackBatches: false,
        requiresExpiry: false,
      });
      expect(partner.ok && sku.ok).toBe(true);
      if (!partner.ok || !sku.ok) return;

      const orderResult = await createOutboundOrder(owner.id, warehouseId, {
        orderNumber: "ORD-AUTHZ-01",
        partnerId: partner.value.id,
        isVip: false,
        lines: [{ skuId: sku.value.id, quantity: 2 }],
      });
      expect(orderResult.ok).toBe(true);
      if (!orderResult.ok) return;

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

      await deleteWarehouseInDangerZone(owner.id, warehouseId, {
        confirmationName: warehouseResult.value.name,
      });
    });
  },
);
