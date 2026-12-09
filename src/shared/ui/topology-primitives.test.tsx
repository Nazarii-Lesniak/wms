import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FilterBar, FormDialog, SelectField, TextAreaField } from "./index";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

describe("T4: 4 topology shared UI primitives, design-system registration, and uk/en catalog", () => {
  it("renders touch-safe SelectField and TextAreaField with aria-invalid, counter, and error", () => {
    const selectHtml = renderToStaticMarkup(
      <SelectField
        label="Zone type"
        value="storage"
        options={[
          { value: "storage", label: "Storage" },
          { value: "receiving", label: "Receiving" },
        ]}
        error="Invalid zone type"
        onChange={() => undefined}
      />,
    );
    expect(selectHtml).toContain("min-h-11");
    expect(selectHtml).toContain('aria-invalid="true"');
    expect(selectHtml).toContain('role="alert"');
    expect(selectHtml).toContain("Invalid zone type");

    const textAreaHtml = renderToStaticMarkup(
      <TextAreaField
        label="Explanation / Note"
        value="Blocked beam"
        maxLength={500}
        required
        error="Note is required"
        onChange={() => undefined}
      />,
    );
    expect(textAreaHtml).toContain("12 / 500");
    expect(textAreaHtml).toContain('aria-invalid="true"');
    expect(textAreaHtml).toContain("Note is required");
  });

  it("renders FilterBar with touch-safe Controls, active badge count, and Reset action", () => {
    const html = renderToStaticMarkup(
      <FilterBar
        searchValue="STG-01"
        searchPlaceholder="Search barcode..."
        searchAriaLabel="Search barcode"
        onSearchChange={() => undefined}
        filtersLabel="Filters"
        activeFilterCount={2}
        resetLabel="Reset"
        onReset={() => undefined}
        filters={
          <SelectField
            label="Zone"
            value="all"
            options={[{ value: "all", label: "All Zones" }]}
            onChange={() => undefined}
          />
        }
      />,
    );
    expect(html).toContain("Search barcode...");
    expect(html).toContain("Filters (2)");
    expect(html).toContain("Reset");
    expect(html).toContain("min-h-11");
  });

  it("exports FormDialog", () => {
    expect(FormDialog).toBeDefined();
    const closedHtml = renderToStaticMarkup(
      <FormDialog
        open={false}
        onOpenChange={() => undefined}
        title="Create Zone"
        cancelLabel="Cancel"
        submitLabel="Save Zone"
        onSubmit={() => undefined}
      >
        <div>Body</div>
      </FormDialog>,
    );
    expect(typeof closedHtml).toBe("string");
  });

  it("registers FilterBar, FormDialog, SelectField, and TextAreaField in docs/design-system.md", () => {
    const designSystem = readFileSync(path.join(REPO_ROOT, "docs/design-system.md"), "utf8");
    for (const name of ["FilterBar", "FormDialog", "SelectField", "TextAreaField"]) {
      expect(designSystem, `Missing ${name} in docs/design-system.md`).toContain(`\`${name}\``);
    }
  });

  it("defines topology namespaces and error reasons in messages/uk.json and messages/en.json", () => {
    const uk = JSON.parse(readFileSync(path.join(REPO_ROOT, "messages/uk.json"), "utf8")) as Record<
      string,
      unknown
    >;
    const en = JSON.parse(readFileSync(path.join(REPO_ROOT, "messages/en.json"), "utf8")) as Record<
      string,
      unknown
    >;

    expect(uk.topology).toBeDefined();
    expect(en.topology).toBeDefined();
    const ukReasons = (uk.errors as { reasons: Record<string, string> }).reasons;
    const enReasons = (en.errors as { reasons: Record<string, string> }).reasons;
    expect(ukReasons.topology_bulk_rate_limit_exceeded).toBeDefined();
    expect(enReasons.topology_bulk_rate_limit_exceeded).toBeDefined();
    expect(ukReasons.topology_bin_frozen_blocked).toBeDefined();
    expect(enReasons.topology_bin_frozen_blocked).toBeDefined();
  });
});
