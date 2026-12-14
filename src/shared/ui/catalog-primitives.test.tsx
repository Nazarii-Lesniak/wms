import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CheckboxField, ImageUploadField, MediaThumbnail } from "./index";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

describe("T5: 3 catalog shared UI primitives, design-system registration, and uk/en microcopy", () => {
  it("renders MediaThumbnail with fixed aspect box and accessible fallback when src is null", () => {
    const withImageHtml = renderToStaticMarkup(
      <MediaThumbnail src="https://utfs.io/f/test-key" alt="Test Widget thumbnail" size="md" />,
    );
    expect(withImageHtml).toContain('src="https://utfs.io/f/test-key"');
    expect(withImageHtml).toContain('alt="Test Widget thumbnail"');

    const fallbackHtml = renderToStaticMarkup(
      <MediaThumbnail src={null} alt="Missing thumbnail" size="sm" />,
    );
    expect(fallbackHtml).toContain('aria-label="Missing thumbnail"');
    expect(fallbackHtml).not.toContain("<img");
  });

  it("renders ImageUploadField with touch-safe controls, accept attribute, and aria-invalid error", () => {
    const html = renderToStaticMarkup(
      <ImageUploadField
        label="SKU Thumbnail"
        hint="JPEG, PNG, or WebP up to 2 MB"
        chooseLabel="Choose image"
        replaceLabel="Replace image"
        removeLabel="Remove thumbnail"
        currentUrl="https://utfs.io/f/existing"
        removeChecked={false}
        onFileChange={() => undefined}
        onRemoveToggle={() => undefined}
        error="Only JPEG, PNG, or WebP raster thumbnails up to 2 MB are allowed."
      />,
    );
    expect(html).toContain("min-h-11");
    expect(html).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('role="alert"');
    expect(html).toContain("Remove thumbnail");
  });

  it("renders CheckboxField with touch-safe min-h-11 row, helper hint, and disabled lock support", () => {
    const html = renderToStaticMarkup(
      <CheckboxField
        label="Track Batches"
        description="Enable lot tracking for FEFO and recalls"
        checked={true}
        disabled={true}
        onCheckedChange={() => undefined}
      />,
    );
    expect(html).toContain("min-h-11");
    expect(html).toContain("Track Batches");
    expect(html).toContain("Enable lot tracking for FEFO and recalls");
    expect(html).toContain('role="checkbox"');
  });

  it("registers MediaThumbnail, ImageUploadField, and CheckboxField in docs/design-system.md", () => {
    const designSystem = readFileSync(path.join(REPO_ROOT, "docs/design-system.md"), "utf8");
    expect(designSystem).toContain("MediaThumbnail");
    expect(designSystem).toContain("ImageUploadField");
    expect(designSystem).toContain("CheckboxField");
    expect(designSystem).toContain("src/shared/ui/media-thumbnail.tsx");
    expect(designSystem).toContain("src/shared/ui/image-upload-field.tsx");
    expect(designSystem).toContain("src/shared/ui/checkbox-field.tsx");
  });
});
