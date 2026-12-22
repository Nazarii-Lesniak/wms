import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";
import type { OutboundHoldKind, OutboundOrderStatus } from "../domain";
import type { OutboundAppPorts } from "./ports";
import type {
  OutboundCursorPage,
  OutboundOrderDetailDto,
  OutboundOrderDirectoryItem,
} from "./types";

export async function listOutboundOrdersUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  filters: {
    readonly status?: OutboundOrderStatus;
    readonly partnerId?: string;
    readonly skuId?: string;
    readonly isVip?: boolean;
    readonly isShortShipped?: boolean;
    readonly hasHold?: boolean;
    readonly holdKind?: OutboundHoldKind;
    readonly assigneeUserId?: string;
    readonly search?: string;
    readonly cursor?: string;
    readonly before?: string;
    readonly limit?: number;
  },
): Promise<Result<OutboundCursorPage<OutboundOrderDirectoryItem>, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  const page = await ports.queries.listOutboundOrders(warehouseId, filters);
  return ok(page);
}

export async function getOutboundOrderUseCase(
  ports: OutboundAppPorts,
  actorUserId: string,
  warehouseId: string,
  orderId: string,
): Promise<Result<OutboundOrderDetailDto, AppError>> {
  const member = await ports.requireWarehouseMember(actorUserId, warehouseId);
  if (!member.ok) {
    return err(createAppError("NOT_FOUND", "Warehouse not found."));
  }
  const detail = await ports.queries.getOutboundOrderDetail(warehouseId, orderId);
  if (!detail) {
    return err(createAppError("NOT_FOUND", "Outbound order not found."));
  }
  return ok(detail);
}
