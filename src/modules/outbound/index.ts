export * from "./application";
export * from "./domain";
export type {
  OutboundCursorPage,
  OutboundDiscrepancyEntity,
  OutboundOrderAllocationEntity,
  OutboundOrderDetailAllocation,
  OutboundOrderDetailDto,
  OutboundOrderDetailLine,
  OutboundOrderDetailParcel,
  OutboundOrderDirectoryItem,
  OutboundOrderEntity,
  OutboundOrderLineEntity,
  OutboundShippingParcelEntity,
  OutboundShippingParcelItemEntity,
} from "./infrastructure";
export {
  hasOutboundReferencesForBatchInTx,
  hasOutboundReferencesForPackagingInTx,
  hasOutboundReferencesForPartnerInTx,
  hasOutboundReferencesForSkuInTx,
  inspectOutboundBinOccupancyInTx,
  inspectOutboundZoneTypeLastBinGuardInTx,
  outboundTaskLifecycleProvider,
  relocateOutboundAllocatedStockInTx,
} from "./infrastructure/cross-module-adapters";
export {
  mapOutboundErrorToHttpStatus,
  toOutboundErrorEnvelope,
} from "./presentation/http-helpers";
export * from "./service";

export const OUTBOUND_MODULE_NAME = "outbound" as const;
