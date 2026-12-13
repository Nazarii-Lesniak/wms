import { UTApi } from "uploadthing/server";
import { createAppError, err, ok } from "@/shared/errors";
import { inspectAndValidateRasterThumbnail, type StoragePort } from "./port";

export function createUploadThingStoragePort(token?: string): StoragePort {
  const resolvedToken = token ?? process.env.UPLOADTHING_TOKEN;

  return {
    async uploadObject(input) {
      const inspected = inspectAndValidateRasterThumbnail(input.bytes, input.mimeType);
      if (!inspected.ok) {
        return inspected;
      }

      if (!resolvedToken || resolvedToken.trim().length === 0) {
        return err(
          createAppError("INTERNAL_ERROR", "Media storage is not configured.", {
            reason: "storage.not_configured",
          }),
        );
      }

      try {
        const utApi = new UTApi({ token: resolvedToken });
        const copiedBytes = new Uint8Array(input.bytes.byteLength);
        copiedBytes.set(input.bytes);
        const file = new File(
          [copiedBytes.buffer],
          `${input.warehouseId}_${input.objectId}.${inspected.value.extension}`,
          { type: inspected.value.mimeType },
        );
        const response = await utApi.uploadFiles(file);
        if (response.error || !response.data) {
          return err(
            createAppError("INTERNAL_ERROR", "Failed to store thumbnail media.", {
              reason: "storage.upload_failed",
            }),
          );
        }

        return ok({
          key: response.data.key,
          url: response.data.ufsUrl,
        });
      } catch (error) {
        console.error(
          JSON.stringify({
            module: "storage",
            operation: "uploadObject",
            warehouseId: input.warehouseId,
            outcome: "error",
            errorMessage: error instanceof Error ? error.message : String(error),
          }),
        );
        return err(
          createAppError("INTERNAL_ERROR", "Failed to store thumbnail media.", {
            reason: "storage.upload_failed",
          }),
        );
      }
    },

    async deleteObject(key) {
      if (!resolvedToken || resolvedToken.trim().length === 0 || key.trim().length === 0) {
        return;
      }

      try {
        const utApi = new UTApi({ token: resolvedToken });
        await utApi.deleteFiles(key);
      } catch (error) {
        console.warn(
          JSON.stringify({
            module: "storage",
            operation: "deleteObject",
            mediaKey: key,
            outcome: "cleanup_failed",
            errorMessage: error instanceof Error ? error.message : String(error),
          }),
        );
      }
    },

    getPublicUrl(key) {
      if (key.trim().length === 0) {
        return null;
      }
      if (key.startsWith("http://") || key.startsWith("https://")) {
        return key;
      }
      return `https://utfs.io/f/${encodeURIComponent(key)}`;
    },
  };
}
