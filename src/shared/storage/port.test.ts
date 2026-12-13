import { describe, expect, it } from "vitest";
import {
  createInMemoryStoragePort,
  inspectAndValidateRasterThumbnail,
  MAX_THUMBNAIL_BYTES,
} from "./index";

describe("T4: shared StoragePort and raster header-byte validator", () => {
  it("accepts valid JPEG, PNG, and WebP headers up to 2 MB", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);

    const jpegResult = inspectAndValidateRasterThumbnail(jpeg, "image/jpeg");
    expect(jpegResult.ok).toBe(true);
    if (jpegResult.ok) {
      expect(jpegResult.value.format).toBe("jpeg");
      expect(jpegResult.value.mimeType).toBe("image/jpeg");
      expect(jpegResult.value.extension).toBe("jpg");
    }

    const pngResult = inspectAndValidateRasterThumbnail(png, "image/png");
    expect(pngResult.ok).toBe(true);
    if (pngResult.ok) {
      expect(pngResult.value.format).toBe("png");
      expect(pngResult.value.mimeType).toBe("image/png");
      expect(pngResult.value.extension).toBe("png");
    }

    const webpResult = inspectAndValidateRasterThumbnail(webp, "image/webp");
    expect(webpResult.ok).toBe(true);
    if (webpResult.ok) {
      expect(webpResult.value.format).toBe("webp");
      expect(webpResult.value.mimeType).toBe("image/webp");
      expect(webpResult.value.extension).toBe("webp");
    }
  });

  it("rejects empty, oversized (> 2 MB), SVG, and spoofed-header files", () => {
    expect(inspectAndValidateRasterThumbnail(new Uint8Array(0)).ok).toBe(false);

    const oversized = new Uint8Array(MAX_THUMBNAIL_BYTES + 1);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;
    const oversizedResult = inspectAndValidateRasterThumbnail(oversized, "image/jpeg");
    expect(oversizedResult.ok).toBe(false);
    if (!oversizedResult.ok) {
      expect(oversizedResult.error.code).toBe("VALIDATION_ERROR");
      expect(oversizedResult.error.details?.reason).toBe("catalog.thumbnail_too_large");
    }

    const svgBytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const spoofedSvg = inspectAndValidateRasterThumbnail(svgBytes, "image/png");
    expect(spoofedSvg.ok).toBe(false);
    if (!spoofedSvg.ok) {
      expect(spoofedSvg.error.code).toBe("VALIDATION_ERROR");
      expect(spoofedSvg.error.details?.reason).toBe("catalog.thumbnail_invalid_type");
    }
  });

  it("uploads, resolves public URLs, and deletes objects via in-memory StoragePort", async () => {
    const port = createInMemoryStoragePort();
    const uploadResult = await port.uploadObject({
      warehouseId: "0194f0b0-0000-7000-8000-000000000001",
      objectId: "0194f0b0-0000-7000-8000-000000000002",
      bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
      mimeType: "image/jpeg",
    });

    expect(uploadResult.ok).toBe(true);
    if (uploadResult.ok) {
      expect(uploadResult.value.key).toContain("0194f0b0-0000-7000-8000-000000000001/");
      expect(port.getPublicUrl(uploadResult.value.key)).toBe(uploadResult.value.url);
      await port.deleteObject(uploadResult.value.key);
      expect(port.getPublicUrl(uploadResult.value.key)).toBeNull();
    }
  });
});
