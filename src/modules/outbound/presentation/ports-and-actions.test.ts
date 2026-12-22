import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok } from "@/shared/errors";

const {
  getSessionMock,
  requireAuthMock,
  revalidatePathMock,
  listOutboundOrdersMock,
  createOutboundOrderMock,
  getOutboundOrderDetailMock,
  updateNewOutboundOrderMock,
  deleteNewOutboundOrderMock,
  getOrderParcelLabelMetadataMock,
  allocateOutboundOrderMock,
  cancelOutboundOrderMock,
  setOutboundOrderVipMock,
  recordPickTransferMock,
  reportShortPickMock,
  confirmPickShortShipMock,
  dropoffOrderToPackingMock,
  verifyPickedOrderMock,
  reportCheckerDiscrepancyMock,
  resolveOutboundSupervisorHoldMock,
  packAndStageOrderMock,
  confirmOrderShipmentMock,
} = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
  requireAuthMock: vi.fn(),
  revalidatePathMock: vi.fn(),
  listOutboundOrdersMock: vi.fn(),
  createOutboundOrderMock: vi.fn(),
  getOutboundOrderDetailMock: vi.fn(),
  updateNewOutboundOrderMock: vi.fn(),
  deleteNewOutboundOrderMock: vi.fn(),
  getOrderParcelLabelMetadataMock: vi.fn(),
  allocateOutboundOrderMock: vi.fn(),
  cancelOutboundOrderMock: vi.fn(),
  setOutboundOrderVipMock: vi.fn(),
  recordPickTransferMock: vi.fn(),
  reportShortPickMock: vi.fn(),
  confirmPickShortShipMock: vi.fn(),
  dropoffOrderToPackingMock: vi.fn(),
  verifyPickedOrderMock: vi.fn(),
  reportCheckerDiscrepancyMock: vi.fn(),
  resolveOutboundSupervisorHoldMock: vi.fn(),
  packAndStageOrderMock: vi.fn(),
  confirmOrderShipmentMock: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock("@/modules/auth", () => ({
  getSession: getSessionMock,
  requireAuth: requireAuthMock,
}));

vi.mock("@/modules/outbound", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/modules/outbound")>();
  return {
    ...actual,
    listOutboundOrders: listOutboundOrdersMock,
    createOutboundOrder: createOutboundOrderMock,
    getOutboundOrderDetail: getOutboundOrderDetailMock,
    updateNewOutboundOrder: updateNewOutboundOrderMock,
    deleteNewOutboundOrder: deleteNewOutboundOrderMock,
    getOrderParcelLabelMetadata: getOrderParcelLabelMetadataMock,
    allocateOutboundOrder: allocateOutboundOrderMock,
    cancelOutboundOrder: cancelOutboundOrderMock,
    setOutboundOrderVip: setOutboundOrderVipMock,
    recordPickTransfer: recordPickTransferMock,
    reportShortPick: reportShortPickMock,
    confirmPickShortShip: confirmPickShortShipMock,
    dropoffOrderToPacking: dropoffOrderToPackingMock,
    verifyPickedOrder: verifyPickedOrderMock,
    reportCheckerDiscrepancy: reportCheckerDiscrepancyMock,
    resolveOutboundSupervisorHold: resolveOutboundSupervisorHoldMock,
    packAndStageOrder: packAndStageOrderMock,
    confirmOrderShipment: confirmOrderShipmentMock,
  };
});

vi.mock("../service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../service")>();
  return {
    ...actual,
    allocateOutboundOrder: allocateOutboundOrderMock,
    cancelOutboundOrder: cancelOutboundOrderMock,
    setOutboundOrderVip: setOutboundOrderVipMock,
    recordPickTransfer: recordPickTransferMock,
    reportShortPick: reportShortPickMock,
    confirmPickShortShip: confirmPickShortShipMock,
    dropoffOrderToPacking: dropoffOrderToPackingMock,
    verifyPickedOrder: verifyPickedOrderMock,
    reportCheckerDiscrepancy: reportCheckerDiscrepancyMock,
    resolveOutboundSupervisorHold: resolveOutboundSupervisorHoldMock,
    packAndStageOrder: packAndStageOrderMock,
    confirmOrderShipment: confirmOrderShipmentMock,
  };
});

import { GET as getParcelLabelsRoute } from "@/app/api/w/[warehouseId]/outbound/orders/[orderId]/parcel-labels/route";
import {
  DELETE as deleteOrderRoute,
  GET as getOrderRoute,
  PATCH as patchOrderRoute,
} from "@/app/api/w/[warehouseId]/outbound/orders/[orderId]/route";
import {
  POST as createOrderRoute,
  GET as listOrdersRoute,
} from "@/app/api/w/[warehouseId]/outbound/orders/route";
import {
  allocateOutboundOrderAction,
  confirmOrderShipmentAction,
  packAndStageOrderAction,
} from "./actions";

describe("T11: outbound Route Handlers and Server Actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSessionMock.mockResolvedValue({ user: { id: "user-1" } });
    requireAuthMock.mockResolvedValue(ok({ user: { id: "user-1" } }));
  });

  it("enforces auth, 404 hide-existence, and OpenAPI HTTP error mappings on Route Handlers (AC-14, AC-15)", async () => {
    getSessionMock.mockResolvedValueOnce(null);
    const unauthRes = await listOrdersRoute(
      new NextRequest("http://localhost/api/w/wh-1/outbound/orders"),
      { params: Promise.resolve({ warehouseId: "wh-1" }) },
    );
    expect(unauthRes.status).toBe(401);

    listOutboundOrdersMock.mockResolvedValueOnce(
      err(createAppError("NOT_FOUND", "Warehouse not found.")),
    );
    const notMemberRes = await listOrdersRoute(
      new NextRequest("http://localhost/api/w/wh-2/outbound/orders"),
      { params: Promise.resolve({ warehouseId: "wh-2" }) },
    );
    expect(notMemberRes.status).toBe(404);

    createOutboundOrderMock.mockResolvedValueOnce(
      err(createAppError("RATE_LIMITED", "Too many requests.")),
    );
    const rateRes = await createOrderRoute(
      new NextRequest("http://localhost/api/w/wh-1/outbound/orders", {
        method: "POST",
        body: JSON.stringify({
          orderNumber: "ORD-1",
          partnerId: "p-1",
          lines: [{ skuId: "s-1", quantity: 2 }],
        }),
      }),
      { params: Promise.resolve({ warehouseId: "wh-1" }) },
    );
    expect(rateRes.status).toBe(429);

    getOutboundOrderDetailMock.mockResolvedValueOnce(ok({ order: { id: "ord-1" } }));
    const getRes = await getOrderRoute(
      new NextRequest("http://localhost/api/w/wh-1/outbound/orders/ord-1"),
      { params: Promise.resolve({ warehouseId: "wh-1", orderId: "ord-1" }) },
    );
    expect(getRes.status).toBe(200);

    updateNewOutboundOrderMock.mockResolvedValueOnce(ok({ order: { id: "ord-1" }, lines: [] }));
    getOutboundOrderDetailMock.mockResolvedValueOnce(ok({ order: { id: "ord-1" }, lines: [], allocations: [], parcels: [], discrepancies: [], tasks: [] }));
    const patchRes = await patchOrderRoute(
      new NextRequest("http://localhost/api/w/wh-1/outbound/orders/ord-1", {
        method: "PATCH",
        body: JSON.stringify({
          partnerId: "p-1",
          lines: [{ skuId: "s-1", requestedQuantity: 3 }],
        }),
      }),
      { params: Promise.resolve({ warehouseId: "wh-1", orderId: "ord-1" }) },
    );
    expect(patchRes.status).toBe(200);

    deleteNewOutboundOrderMock.mockResolvedValueOnce(ok({ deleted: true }));
    const deleteRes = await deleteOrderRoute(
      new NextRequest("http://localhost/api/w/wh-1/outbound/orders/ord-1", { method: "DELETE" }),
      { params: Promise.resolve({ warehouseId: "wh-1", orderId: "ord-1" }) },
    );
    expect(deleteRes.status).toBe(204);

    getOrderParcelLabelMetadataMock.mockResolvedValueOnce(
      ok({ orderId: "ord-1", orderNumber: "ORD-1", partnerName: "P", expeditionBinCode: "EXP-1", parcels: [] }),
    );
    const labelsRes = await getParcelLabelsRoute(
      new NextRequest("http://localhost/api/w/wh-1/outbound/orders/ord-1/parcel-labels"),
      { params: Promise.resolve({ warehouseId: "wh-1", orderId: "ord-1" }) },
    );
    expect(labelsRes.status).toBe(200);
  });

  it("executes outbound Server Actions and revalidates outbound/tasks paths", async () => {
    allocateOutboundOrderMock.mockResolvedValueOnce(ok({ id: "ord-1", status: "allocated" }));
    const allocRes = await allocateOutboundOrderAction("wh-1", "ord-1");
    expect(allocRes.ok).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalled();

    packAndStageOrderMock.mockResolvedValueOnce(
      err(createAppError("FORBIDDEN", "Active role Packer is required.")),
    );
    const forbiddenPack = await packAndStageOrderAction("wh-1", "ord-1", {
      expeditionBinId: "bin-exp-1",
      parcels: [
        { items: [{ outboundOrderLineId: "l-1", skuId: "s-1", batchId: null, quantity: 1 }] },
      ],
    });
    expect(forbiddenPack.ok).toBe(false);
    if (!forbiddenPack.ok) expect(forbiddenPack.errorCode).toBe("FORBIDDEN");

    confirmOrderShipmentMock.mockResolvedValueOnce(ok({ id: "ord-1", status: "shipped" }));
    const shipRes = await confirmOrderShipmentAction("wh-1", "ord-1", {
      scannedParcelBarcodes: ["ORD1-P1"],
    });
    expect(shipRes.ok).toBe(true);
  });
});
