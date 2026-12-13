import { type AppError, createAppError, err, ok, type Result } from "@/shared/errors";

export const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024;

export interface ValidatedRasterThumbnail {
  readonly format: "jpeg" | "png" | "webp";
  readonly mimeType: "image/jpeg" | "image/png" | "image/webp";
  readonly extension: "jpg" | "png" | "webp";
  readonly byteLength: number;
}

export interface StorageUploadInput {
  readonly warehouseId: string;
  readonly objectId: string;
  readonly bytes: Uint8Array;
  readonly mimeType: string;
}

export interface StorageUploadResult {
  readonly key: string;
  readonly url: string;
}

export interface StoragePort {
  uploadObject(input: StorageUploadInput): Promise<Result<StorageUploadResult, AppError>>;
  deleteObject(key: string): Promise<void>;
  getPublicUrl(key: string): string | null;
}

function hasJpegMagicBytes(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function hasPngMagicBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}

function hasWebpMagicBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

/**
 * Inspects actual file header bytes rather than trusting client MIME hints or filenames,
 * preventing spoofed SVG, HTML, or executable uploads (`AC-06b`).
 */
export function inspectAndValidateRasterThumbnail(
  bytes: Uint8Array,
  mimeHint?: string,
): Result<ValidatedRasterThumbnail, AppError> {
  if (bytes.byteLength === 0) {
    return err(
      createAppError("VALIDATION_ERROR", "Thumbnail file cannot be empty.", {
        reason: "catalog.thumbnail_invalid_type",
        field: "thumbnail",
      }),
    );
  }

  if (bytes.byteLength > MAX_THUMBNAIL_BYTES) {
    return err(
      createAppError("VALIDATION_ERROR", "Thumbnail file must not exceed 2 MB.", {
        reason: "catalog.thumbnail_too_large",
        field: "thumbnail",
        maxBytes: MAX_THUMBNAIL_BYTES,
        actualBytes: bytes.byteLength,
      }),
    );
  }

  if (mimeHint?.toLowerCase().includes("svg")) {
    return err(
      createAppError(
        "VALIDATION_ERROR",
        "Only JPEG, PNG, or WebP raster thumbnails up to 2 MB are allowed.",
        {
          reason: "catalog.thumbnail_invalid_type",
          field: "thumbnail",
        },
      ),
    );
  }

  if (hasJpegMagicBytes(bytes)) {
    return ok({
      format: "jpeg",
      mimeType: "image/jpeg",
      extension: "jpg",
      byteLength: bytes.byteLength,
    });
  }

  if (hasPngMagicBytes(bytes)) {
    return ok({
      format: "png",
      mimeType: "image/png",
      extension: "png",
      byteLength: bytes.byteLength,
    });
  }

  if (hasWebpMagicBytes(bytes)) {
    return ok({
      format: "webp",
      mimeType: "image/webp",
      extension: "webp",
      byteLength: bytes.byteLength,
    });
  }

  return err(
    createAppError(
      "VALIDATION_ERROR",
      "Only JPEG, PNG, or WebP raster thumbnails up to 2 MB are allowed.",
      {
        reason: "catalog.thumbnail_invalid_type",
        field: "thumbnail",
      },
    ),
  );
}

export function createInMemoryStoragePort(): StoragePort & {
  readonly storedObjects: Map<string, Uint8Array>;
} {
  const storedObjects = new Map<string, Uint8Array>();

  return {
    storedObjects,
    async uploadObject(input) {
      const inspected = inspectAndValidateRasterThumbnail(input.bytes, input.mimeType);
      if (!inspected.ok) {
        return inspected;
      }
      const key = `${input.warehouseId}/${input.objectId}.${inspected.value.extension}`;
      storedObjects.set(key, input.bytes);
      return ok({
        key,
        url: `https://in-memory.storage.test/${key}`,
      });
    },
    async deleteObject(key) {
      storedObjects.delete(key);
    },
    getPublicUrl(key) {
      if (!storedObjects.has(key)) {
        return null;
      }
      return `https://in-memory.storage.test/${key}`;
    },
  };
}
