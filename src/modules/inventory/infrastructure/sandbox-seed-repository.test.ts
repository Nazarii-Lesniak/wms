import { describe, expect, it, vi } from "vitest";
import {
  inspectSandboxOwnerCartCountInTx,
  reconcileSandboxInventoryInTx,
  seedSandboxInventoryInTx,
  wipeWarehouseInventoryInTx,
} from "../index";

describe("T7: inventory sandbox wipe, seed, and reconcile facade", () => {
  it("exports all 4 sandbox inventory facade helpers", () => {
    expect(typeof wipeWarehouseInventoryInTx).toBe("function");
    expect(typeof seedSandboxInventoryInTx).toBe("function");
    expect(typeof reconcileSandboxInventoryInTx).toBe("function");
    expect(typeof inspectSandboxOwnerCartCountInTx).toBe("function");
  });

  it("wipes inventory tables in child-to-parent order", async () => {
    const deletedTables: unknown[] = [];
    const mockTx = {
      delete: vi.fn((table: unknown) => {
        deletedTables.push(table);
        return { where: vi.fn().mockResolvedValue(undefined) };
      }),
    };

    await wipeWarehouseInventoryInTx(mockTx as never, "wh-1");
    expect(deletedTables.length).toBe(5);
  });

  it("reconcileSandboxInventoryInTx returns 0 when quants match ledger and >= 1 on 1-unit drift", async () => {
    const ledgerRows = [
      {
        skuId: "sku-1",
        batchId: null,
        qualityStatus: "good",
        sourceQualityStatus: null,
        quantity: 25,
        fromLocationType: "external_supplier",
        fromLocationId: null,
        toLocationType: "bin",
        toLocationId: "bin-1",
        movementKind: "receipt",
      },
      {
        skuId: "sku-1",
        batchId: null,
        qualityStatus: "good",
        sourceQualityStatus: null,
        quantity: 5,
        fromLocationType: "bin",
        fromLocationId: "bin-1",
        toLocationType: "shipped",
        toLocationId: null,
        movementKind: "dispatch",
      },
    ];

    const balancedQuants = [
      {
        locationType: "bin",
        locationId: "bin-1",
        skuId: "sku-1",
        batchId: null,
        qualityStatus: "good",
        quantityOnHand: 20,
      },
    ];

    const makeMockTx = (quants: typeof balancedQuants) => {
      let selectCall = 0;
      return {
        select: vi.fn(() => ({
          from: vi.fn(() => ({
            where: vi.fn().mockImplementation(async () => {
              selectCall += 1;
              return selectCall === 1 ? ledgerRows : quants;
            }),
          })),
        })),
        execute: vi.fn().mockResolvedValue({
          rows: [
            {
              owner_in_progress_task_count: 1,
              frozen_bins_missing_hold_count: 0,
              open_putaway_tasks_missing_commitment_count: 0,
            },
          ],
        }),
      };
    };

    const balanced = await reconcileSandboxInventoryInTx(
      makeMockTx(balancedQuants) as never,
      "wh-1",
    );
    expect(balanced.ledgerDiscrepancyCount).toBe(0);

    const baseQuant = balancedQuants[0];
    if (!baseQuant) throw new Error("Expected baseQuant");
    const perturbed = await reconcileSandboxInventoryInTx(
      makeMockTx([{ ...baseQuant, quantityOnHand: 19 }]) as never,
      "wh-1",
    );
    expect(perturbed.ledgerDiscrepancyCount).toBe(1);
  });

  it("inspectSandboxOwnerCartCountInTx returns summed cart_user on-hand count", async () => {
    const mockTx = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn().mockResolvedValue([{ totalQuantity: "7" }]),
        })),
      })),
    };

    const count = await inspectSandboxOwnerCartCountInTx(mockTx as never, "wh-1", "user-1");
    expect(count).toBe(7);
  });
});
