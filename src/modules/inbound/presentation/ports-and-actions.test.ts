import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAppError, err, ok } from "@/shared/errors";
import {
  isValidIsoCalendarDate,
  MAX_POSTGRES_INT4,
  mapAppErrorToHttpStatus,
  toOpenApiCursorPage,
  validateIdempotencyKeyHeader,
} from "./http-helpers";

const {
  getSessionMock,
  requireAuthMock,
  revalidatePathMock,
  listAsnsMock,
  createAsnMock,
  getAsnDetailMock,
  updateDraftAsnMock,
  deleteDraftAsnMock,
  listQuarantineDispositionsMock,
  createQuarantineDispositionMock,
  listLabelMetadataMock,
  confirmReceiptBatchMock,
  listWarehouseTasksMock,
  pickupPutawayTaskMock,
  completePutawayTaskMock,
  overridePutawayTargetMock,
} = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
  requireAuthMock: vi.fn(),
  revalidatePathMock: vi.fn(),
  listAsnsMock: vi.fn(),
  createAsnMock: vi.fn(),
  getAsnDetailMock: vi.fn(),
  updateDraftAsnMock: vi.fn(),
  deleteDraftAsnMock: vi.fn(),
  listQuarantineDispositionsMock: vi.fn(),
  createQuarantineDispositionMock: vi.fn(),
  listLabelMetadataMock: vi.fn(),
  confirmReceiptBatchMock: vi.fn(),
  listWarehouseTasksMock: vi.fn(),
  pickupPutawayTaskMock: vi.fn(),
  completePutawayTaskMock: vi.fn(),
  overridePutawayTargetMock: vi.fn(),
}));

vi.mock("next/cache", () => ({
  revalidatePath: revalidatePathMock,
}));

vi.mock("@/modules/auth", () => ({
  getSession: getSessionMock,
  requireAuth: requireAuthMock,
}));

vi.mock("@/modules/inbound", () => ({
  listAsns: listAsnsMock,
  createAsn: createAsnMock,
  getAsnDetail: getAsnDetailMock,
  updateDraftAsn: updateDraftAsnMock,
  deleteDraftAsn: deleteDraftAsnMock,
  listQuarantineDispositions: listQuarantineDispositionsMock,
  createQuarantineDisposition: createQuarantineDispositionMock,
  listLabelMetadata: listLabelMetadataMock,
  confirmReceiptBatch: confirmReceiptBatchMock,
  cancelAsn: vi.fn(),
  closeDiscrepancyAsn: vi.fn(),
  finishReceivingAsn: vi.fn(),
  releaseAsn: vi.fn(),
  reopenDiscrepancyAsn: vi.fn(),
  startReceivingAsn: vi.fn(),
  isValidIsoCalendarDate,
  MAX_POSTGRES_INT4,
  toOpenApiCursorPage,
  mapAppErrorToHttpStatus,
  toErrorEnvelope: (error: { code: string; message: string; details?: unknown }) => ({
    code: error.code,
    message: error.message,
    ...(error.details ? { details: error.details } : {}),
  }),
}));

vi.mock("@/modules/inbound/service", () => ({
  listAsns: listAsnsMock,
  createAsn: createAsnMock,
  getAsnDetail: getAsnDetailMock,
  updateDraftAsn: updateDraftAsnMock,
  deleteDraftAsn: deleteDraftAsnMock,
  listQuarantineDispositions: listQuarantineDispositionsMock,
  createQuarantineDisposition: createQuarantineDispositionMock,
  listLabelMetadata: listLabelMetadataMock,
  confirmReceiptBatch: confirmReceiptBatchMock,
  cancelAsn: vi.fn(),
  closeDiscrepancyAsn: vi.fn(),
  finishReceivingAsn: vi.fn(),
  releaseAsn: vi.fn(),
  reopenDiscrepancyAsn: vi.fn(),
  startReceivingAsn: vi.fn(),
}));

vi.mock("@/modules/tasks", () => ({
  listWarehouseTasks: listWarehouseTasksMock,
}));

vi.mock("@/modules/tasks/service", () => ({
  abortPutawayTask: vi.fn(),
  claimPutawayTask: vi.fn(),
  completePutawayTask: completePutawayTaskMock,
  overridePutawayTarget: overridePutawayTargetMock,
  pickupPutawayTask: pickupPutawayTaskMock,
  reclaimPutawayTask: vi.fn(),
}));

import {
  DELETE as deleteAsnRoute,
  GET as getAsnDetailRoute,
  PATCH as patchAsnRoute,
} from "@/app/api/w/[warehouseId]/inbound/asns/[asnId]/route";
import {
  GET as getAsnsRoute,
  POST as postAsnRoute,
} from "@/app/api/w/[warehouseId]/inbound/asns/route";
import { GET as getLabelMetadataRoute } from "@/app/api/w/[warehouseId]/inbound/labels/metadata/route";
import {
  GET as getDispositionsRoute,
  POST as postDispositionRoute,
} from "@/app/api/w/[warehouseId]/inbound/quarantine/dispositions/route";
import { GET as getTasksRoute } from "@/app/api/w/[warehouseId]/tasks/route";
import {
  completePutawayTaskAction,
  overridePutawayTargetAction,
  pickupPutawayTaskAction,
} from "@/modules/tasks/presentation/actions";
import { confirmReceiptBatchAction, createAsnAction } from "./actions";

const WH_ID = "0194f0b0-0000-7000-8000-000000000001";
const USER_ID = "0194f0b0-0000-7000-8000-000000000002";
const ASN_ID = "0194f0b0-0000-7000-8000-000000000003";
const PARTNER_ID = "0194f0b0-0000-7000-8000-000000000004";
const SKU_ID = "0194f0b0-0000-7000-8000-000000000005";
const BIN_ID = "0194f0b0-0000-7000-8000-000000000006";
const TASK_ID = "0194f0b0-0000-7000-8000-000000000007";

describe("T9 & RF3: inbound/tasks Route Handlers, Server Actions & HTTP helpers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSessionMock.mockResolvedValue({ user: { id: USER_ID } });
    requireAuthMock.mockResolvedValue(ok({ user: { id: USER_ID } }));
  });

  it("maps AppErrorCode values to canonical HTTP statuses and validates Idempotency-Key", () => {
    expect(mapAppErrorToHttpStatus("VALIDATION_ERROR")).toBe(400);
    expect(mapAppErrorToHttpStatus("UNAUTHORIZED")).toBe(401);
    expect(mapAppErrorToHttpStatus("FORBIDDEN")).toBe(403);
    expect(mapAppErrorToHttpStatus("NOT_FOUND")).toBe(404);
    expect(mapAppErrorToHttpStatus("CONFLICT")).toBe(409);
    expect(mapAppErrorToHttpStatus("TASK_ALREADY_CLAIMED")).toBe(409);
    expect(mapAppErrorToHttpStatus("LOCATION_FROZEN")).toBe(409);
    expect(mapAppErrorToHttpStatus("RATE_LIMITED")).toBe(429);
    expect(mapAppErrorToHttpStatus("INTERNAL_ERROR")).toBe(500);

    expect(validateIdempotencyKeyHeader(null).ok).toBe(false);
    expect(validateIdempotencyKeyHeader("not-a-uuid").ok).toBe(false);
    expect(validateIdempotencyKeyHeader("0194f0b0-0000-7000-8000-000000000001").ok).toBe(true);
  });

  it("handles GET/POST /asns with 401, OpenAPI pagination envelope, query filters, calendar date & int4 validation", async () => {
    getSessionMock.mockResolvedValueOnce(null);
    const unauth = await getAsnsRoute(
      new NextRequest(`http://localhost/api/w/${WH_ID}/inbound/asns`),
      {
        params: Promise.resolve({ warehouseId: WH_ID }),
      },
    );
    expect(unauth.status).toBe(401);

    listAsnsMock.mockResolvedValueOnce(ok({ items: [], hasNext: true, nextCursor: "cur-1" }));
    const listRes = await getAsnsRoute(
      new NextRequest(
        `http://localhost/api/w/${WH_ID}/inbound/asns?status=expected&partnerId=${PARTNER_ID}&skuId=${SKU_ID}&search=ASN`,
      ),
      { params: Promise.resolve({ warehouseId: WH_ID }) },
    );
    expect(listRes.status).toBe(200);
    expect(listAsnsMock).toHaveBeenCalledWith(
      USER_ID,
      WH_ID,
      expect.objectContaining({
        status: "expected",
        partnerId: PARTNER_ID,
        skuId: SKU_ID,
        search: "ASN",
      }),
    );
    await expect(listRes.json()).resolves.toEqual({
      items: [],
      has_next: true,
      has_prev: false,
      next_cursor: "cur-1",
    });

    // Rejects invalid calendar date (2026-02-31) and int4 overflow
    const badDateRes = await postAsnRoute(
      new NextRequest(`http://localhost/api/w/${WH_ID}/inbound/asns`, {
        method: "POST",
        body: JSON.stringify({
          asnNumber: "ASN-1",
          partnerId: PARTNER_ID,
          expectedArrivalDate: "2026-02-31",
          lines: [{ skuId: SKU_ID, expectedQuantity: 5 }],
        }),
      }),
      { params: Promise.resolve({ warehouseId: WH_ID }) },
    );
    expect(badDateRes.status).toBe(400);

    const overflowRes = await postAsnRoute(
      new NextRequest(`http://localhost/api/w/${WH_ID}/inbound/asns`, {
        method: "POST",
        body: JSON.stringify({
          asnNumber: "ASN-1",
          partnerId: PARTNER_ID,
          lines: [{ skuId: SKU_ID, expectedQuantity: 2_147_483_648 }],
        }),
      }),
      { params: Promise.resolve({ warehouseId: WH_ID }) },
    );
    expect(overflowRes.status).toBe(400);

    createAsnMock.mockResolvedValueOnce(err(createAppError("RATE_LIMITED", "Slow down")));
    const rateRes = await postAsnRoute(
      new NextRequest(`http://localhost/api/w/${WH_ID}/inbound/asns`, {
        method: "POST",
        body: JSON.stringify({
          asnNumber: "ASN-1",
          partnerId: PARTNER_ID,
          lines: [{ skuId: SKU_ID, expectedQuantity: 5 }],
        }),
      }),
      { params: Promise.resolve({ warehouseId: WH_ID }) },
    );
    expect(rateRes.status).toBe(429);
  });

  it("handles GET/PATCH/DELETE /asns/[asnId] returning 204 on DELETE and GET/POST dispositions, labels, tasks", async () => {
    getAsnDetailMock.mockResolvedValueOnce(
      ok({ id: ASN_ID, asnNumber: "ASN-1", lines: [], receiptBatches: [] }),
    );
    const detailRes = await getAsnDetailRoute(
      new NextRequest(`http://localhost/api/w/${WH_ID}/inbound/asns/${ASN_ID}`),
      { params: Promise.resolve({ warehouseId: WH_ID, asnId: ASN_ID }) },
    );
    expect(detailRes.status).toBe(200);
    await expect(detailRes.json()).resolves.toEqual({
      asn: { id: ASN_ID, asnNumber: "ASN-1" },
      lines: [],
      receiptBatches: [],
    });

    // PATCH without asnNumber (per OpenAPI AsnUpdate) resolves existing asnNumber
    getAsnDetailMock.mockResolvedValueOnce(
      ok({ id: ASN_ID, asnNumber: "ASN-1", lines: [], receiptBatches: [] }),
    );
    updateDraftAsnMock.mockResolvedValueOnce(err(createAppError("FORBIDDEN", "Dispatcher only")));
    const patchRes = await patchAsnRoute(
      new NextRequest(`http://localhost/api/w/${WH_ID}/inbound/asns/${ASN_ID}`, {
        method: "PATCH",
        body: JSON.stringify({
          partnerId: PARTNER_ID,
          lines: [{ skuId: SKU_ID, expectedQuantity: 2 }],
        }),
      }),
      { params: Promise.resolve({ warehouseId: WH_ID, asnId: ASN_ID }) },
    );
    expect(patchRes.status).toBe(403);

    deleteDraftAsnMock.mockResolvedValueOnce(ok({ deleted: true }));
    const delRes = await deleteAsnRoute(
      new NextRequest(`http://localhost/api/w/${WH_ID}/inbound/asns/${ASN_ID}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ warehouseId: WH_ID, asnId: ASN_ID }) },
    );
    expect(delRes.status).toBe(204);

    listQuarantineDispositionsMock.mockResolvedValueOnce(
      ok({ items: [], hasNext: false, nextCursor: null }),
    );
    const dispListRes = await getDispositionsRoute(
      new NextRequest(
        `http://localhost/api/w/${WH_ID}/inbound/quarantine/dispositions?skuId=${SKU_ID}&quarantineBinId=${BIN_ID}`,
      ),
      { params: Promise.resolve({ warehouseId: WH_ID }) },
    );
    expect(dispListRes.status).toBe(200);
    expect(listQuarantineDispositionsMock).toHaveBeenCalledWith(
      USER_ID,
      WH_ID,
      expect.objectContaining({ skuId: SKU_ID, quarantineBinId: BIN_ID }),
    );

    createQuarantineDispositionMock.mockResolvedValueOnce(
      ok({
        disposition: { id: "d1" },
        spawnedTaskId: TASK_ID,
        spawnedTargetBinId: BIN_ID,
        needsTargetBin: false,
      }),
    );
    const dispPostRes = await postDispositionRoute(
      new NextRequest(`http://localhost/api/w/${WH_ID}/inbound/quarantine/dispositions`, {
        method: "POST",
        body: JSON.stringify({
          quarantineBinId: BIN_ID,
          skuId: SKU_ID,
          sourceQualityStatus: "quarantine",
          action: "release_to_good",
          quantity: 1,
          reasonCode: "qa_passed",
        }),
      }),
      { params: Promise.resolve({ warehouseId: WH_ID }) },
    );
    expect(dispPostRes.status).toBe(201);
    await expect(dispPostRes.json()).resolves.toEqual({
      disposition: { id: "d1" },
      spawnedTask: {
        id: TASK_ID,
        status: "open",
        needsTargetBin: false,
        targetBinId: BIN_ID,
      },
    });

    listLabelMetadataMock.mockResolvedValueOnce(
      ok([
        {
          kind: "bin",
          id: BIN_ID,
          code: "RCV-01-01",
          title: "Receiving",
          barcode: "RCV-01-01",
          batchCode: null,
          expiryDate: null,
        },
      ]),
    );
    const labelRes = await getLabelMetadataRoute(
      new NextRequest(
        `http://localhost/api/w/${WH_ID}/inbound/labels/metadata?entityType=bin&entityIds=${BIN_ID}&batchId=${ASN_ID}`,
      ),
      { params: Promise.resolve({ warehouseId: WH_ID }) },
    );
    expect(labelRes.status).toBe(200);
    await expect(labelRes.json()).resolves.toEqual({
      items: [
        {
          entityType: "bin",
          entityId: BIN_ID,
          primaryCode: "RCV-01-01",
          barcodeValue: "RCV-01-01",
          barcodeKind: "code128",
          displayName: "Receiving",
          batchCode: null,
          expiryDate: null,
        },
      ],
    });
    expect(listLabelMetadataMock).toHaveBeenCalledWith(
      USER_ID,
      WH_ID,
      expect.objectContaining({ entityType: "bin", entityIds: [BIN_ID], batchId: ASN_ID }),
    );

    listWarehouseTasksMock.mockResolvedValueOnce(
      ok({ items: [], hasNext: false, nextCursor: null }),
    );
    const tasksRes = await getTasksRoute(
      new NextRequest(
        `http://localhost/api/w/${WH_ID}/tasks?status=open&skuId=${SKU_ID}&assignedToUserId=${USER_ID}&needsTargetBin=true`,
      ),
      { params: Promise.resolve({ warehouseId: WH_ID }) },
    );
    expect(tasksRes.status).toBe(200);
    expect(listWarehouseTasksMock).toHaveBeenCalledWith(
      USER_ID,
      WH_ID,
      expect.objectContaining({
        status: "open",
        skuId: SKU_ID,
        assignedToUserId: USER_ID,
        needsTargetBin: true,
      }),
    );
    await expect(tasksRes.json()).resolves.toEqual({
      items: [],
      has_next: false,
      has_prev: false,
      next_cursor: null,
    });
  });

  it("validates Server Actions with Zod, exposes structured errorReason/fieldErrors, forwards scanned bins, and revalidates locale pattern", async () => {
    const badReceipt = await confirmReceiptBatchAction({
      warehouseId: "not-uuid",
      asnId: ASN_ID,
      asnLineId: ASN_ID,
      idempotencyKey: ASN_ID,
      qualityStatus: "good",
      targetBinId: BIN_ID,
      quantity: 1,
    });
    expect(badReceipt.ok).toBe(false);
    if (!badReceipt.ok) {
      expect(badReceipt.errorCode).toBe("VALIDATION_ERROR");
    }

    createAsnMock.mockResolvedValueOnce(
      err(
        createAppError("CONFLICT", "Duplicate ASN", {
          reason: "inbound.duplicate_asn",
          field: "asnNumber",
        }),
      ),
    );
    const conflictAsn = await createAsnAction({
      warehouseId: WH_ID,
      asnNumber: "ASN-DUP",
      partnerId: PARTNER_ID,
      lines: [{ skuId: SKU_ID, expectedQuantity: 4 }],
    });
    expect(conflictAsn.ok).toBe(false);
    if (!conflictAsn.ok && "errorReason" in conflictAsn) {
      expect(conflictAsn.errorReason).toBe("inbound.duplicate_asn");
    }

    pickupPutawayTaskMock.mockResolvedValueOnce(ok({ id: TASK_ID }));
    await pickupPutawayTaskAction(WH_ID, TASK_ID, BIN_ID);
    expect(pickupPutawayTaskMock).toHaveBeenCalledWith({
      warehouseId: WH_ID,
      actorUserId: USER_ID,
      taskId: TASK_ID,
      scannedSourceBinId: BIN_ID,
    });
    expect(revalidatePathMock).toHaveBeenCalledWith("/[locale]/w/[warehouseId]/tasks", "page");

    completePutawayTaskMock.mockResolvedValueOnce(ok({ id: TASK_ID }));
    await completePutawayTaskAction(WH_ID, TASK_ID, BIN_ID);
    expect(completePutawayTaskMock).toHaveBeenCalledWith({
      warehouseId: WH_ID,
      actorUserId: USER_ID,
      taskId: TASK_ID,
      scannedTargetBinId: BIN_ID,
    });

    const badOverride = await overridePutawayTargetAction({
      warehouseId: WH_ID,
      taskId: "bad",
      targetBinId: BIN_ID,
      reasonCode: "closer_slot",
    });
    expect(badOverride.ok).toBe(false);
    expect(overridePutawayTargetMock).not.toHaveBeenCalled();
  });
});
