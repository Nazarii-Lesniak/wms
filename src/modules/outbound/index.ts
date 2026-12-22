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
  CheckerTerminal,
  type CheckerTerminalProps,
} from "./presentation/checker-terminal";
export {
  mapOutboundErrorToHttpStatus,
  toOutboundErrorEnvelope,
} from "./presentation/http-helpers";
export {
  LoaderTerminal,
  type LoaderTerminalProps,
} from "./presentation/loader-terminal";
export {
  OutboundOrderFormDialog,
  type OutboundOrderFormDialogProps,
  type OutboundPartnerOption,
  type OutboundSkuOption,
} from "./presentation/outbound-order-form-dialog";
export {
  OutboundOrdersDirectory,
  type OutboundOrdersDirectoryProps,
} from "./presentation/outbound-orders-directory";
export {
  type ExpeditionBinOption,
  PackerTerminal,
  type PackerTerminalProps,
} from "./presentation/packer-terminal";
export {
  type PackingBinOption,
  PickingTerminal,
  type PickingTerminalProps,
} from "./presentation/picking-terminal";
export {
  SupervisorExceptionDialog,
  type SupervisorExceptionDialogProps,
} from "./presentation/supervisor-exception-dialog";
export * from "./service";

export const OUTBOUND_MODULE_NAME = "outbound" as const;
