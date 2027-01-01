import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  DataTable,
  FilterBar,
  FormDialog,
  formatFormDialogTitle,
  isFormDialogSubmitDisabled,
  LocalTimestamp,
  SelectField,
  TextAreaField,
  TextField,
} from "./index";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

describe("T1: LocalTimestamp and Block A shared UI primitives (AC-01, AC-02)", () => {
  it("renders LocalTimestamp as two-line dd.mm.yyyy + HH:mm with UTC tooltip and em-dash fallback", () => {
    const html = renderToStaticMarkup(
      <LocalTimestamp value="2027-01-05T14:09:30.000Z" timeZone="Europe/Kyiv" />,
    );
    expect(html).toContain("05.01.2027");
    expect(html).toContain("16:09");
    expect(html).toContain('dateTime="2027-01-05T14:09:30.000Z"');
    expect(html).toContain("2027-01-05T14:09:30.000Z");
    expect(html).toContain("UTC");

    const invalidHtml = renderToStaticMarkup(<LocalTimestamp value="not-a-date" />);
    expect(invalidHtml).toContain("—");

    const nullHtml = renderToStaticMarkup(<LocalTimestamp value={null} />);
    expect(nullHtml).toContain("—");
  });

  it("registers LocalTimestamp in docs/design-system.md", () => {
    const designSystem = readFileSync(path.join(REPO_ROOT, "docs/design-system.md"), "utf8");
    expect(designSystem).toContain("`LocalTimestamp`");
  });

  it("renders FilterBar on a single desktop row and hides Reset when no filters or search are active", () => {
    const inactiveHtml = renderToStaticMarkup(
      <FilterBar
        searchValue=""
        searchPlaceholder="Search..."
        searchAriaLabel="Search"
        onSearchChange={() => undefined}
        filtersLabel="Filters"
        activeFilterCount={0}
        resetLabel="Reset"
        onReset={() => undefined}
        filters={
          <SelectField
            label="Status"
            value=""
            options={[{ value: "active", label: "Active" }]}
            onChange={() => undefined}
          />
        }
      />,
    );
    expect(inactiveHtml).not.toContain(">Reset<");
    expect(inactiveHtml).toContain("md:flex-row");

    const activeHtml = renderToStaticMarkup(
      <FilterBar
        searchValue="SKU-01"
        searchPlaceholder="Search..."
        searchAriaLabel="Search"
        onSearchChange={() => undefined}
        filtersLabel="Filters"
        activeFilterCount={2}
        resetLabel="Reset"
        onReset={() => undefined}
        filters={
          <SelectField
            label="Status"
            value="active"
            options={[{ value: "active", label: "Active" }]}
            onChange={() => undefined}
          />
        }
      />,
    );
    expect(activeHtml).toContain(">Reset<");
    expect(activeHtml).toContain("(2)");
  });

  it("renders SelectField with ellipsis + pr-8 and unified disabled lock styling without active chevron", () => {
    const enabledHtml = renderToStaticMarkup(
      <SelectField
        label="Zone"
        value="z1"
        options={[{ value: "z1", label: "Very Long Zone Name That Truncates Properly" }]}
        onChange={() => undefined}
      />,
    );
    expect(enabledHtml).toContain("truncate");
    expect(enabledHtml).toContain("pr-8");
    expect(enabledHtml).toContain("appearance-none");
    expect(enabledHtml).toContain('data-select-chevron="true"');

    const disabledHtml = renderToStaticMarkup(
      <SelectField
        label="Zone"
        value="z1"
        disabled
        options={[{ value: "z1", label: "Locked Zone" }]}
        onChange={() => undefined}
      />,
    );
    expect(disabledHtml).toContain("disabled:opacity-50");
    expect(disabledHtml).toContain("disabled:cursor-not-allowed");
    expect(disabledHtml).not.toContain('data-select-chevron="true"');
    expect(disabledHtml).toContain('data-disabled-lock="true"');
  });

  it("renders TextField with numeric unitSuffix, unified disabled style, and TextAreaField with resize-none", () => {
    const numericHtml = renderToStaticMarkup(
      <TextField
        label="Weight"
        type="number"
        unitSuffix="kg"
        required
        value="12.5"
        onChange={() => undefined}
      />,
    );
    expect(numericHtml).toContain("kg");
    expect(numericHtml).toContain('data-unit-suffix="true"');
    expect(numericHtml).toContain("disabled:opacity-50");

    const textareaHtml = renderToStaticMarkup(
      <TextAreaField label="Note" value="Hello" onChange={() => undefined} />,
    );
    expect(textareaHtml).toContain("resize-none");
  });

  it("supports FormDialog entityCode in title and isDirty=false Save disabling (AC-02)", () => {
    expect(formatFormDialogTitle("Edit SKU", "SKU-001")).toBe("Edit SKU — SKU-001");
    expect(formatFormDialogTitle("Edit SKU — SKU-001", "SKU-001")).toBe("Edit SKU — SKU-001");
    expect(formatFormDialogTitle("Edit SKU")).toBe("Edit SKU");
    expect(isFormDialogSubmitDisabled(false, false)).toBe(true);
    expect(isFormDialogSubmitDisabled(false, true)).toBe(false);
    expect(isFormDialogSubmitDisabled(true, true)).toBe(true);
    expect(isFormDialogSubmitDisabled(false, undefined)).toBe(false);

    const html = renderToStaticMarkup(
      <FormDialog
        open={true}
        onOpenChange={() => undefined}
        title="Edit SKU"
        entityCode="SKU-001"
        isDirty={false}
        cancelLabel="Cancel"
        submitLabel="Save"
        onSubmit={() => undefined}
      >
        <div>Fields</div>
      </FormDialog>,
    );
    expect(typeof html).toBe("string");
  });

  it("renders DataTable compact action column and globals.css defines thin scrollbars and hidden number spinners", () => {
    const tableHtml = renderToStaticMarkup(
      <DataTable
        rows={[{ id: "1", code: "ORD-01", closed: true }]}
        getRowKey={(row) => row.id}
        columns={[
          { key: "code", header: "Code", renderCell: (row) => row.code },
          {
            key: "actions",
            header: "Actions",
            compactActions: true,
            renderCell: (row) => (row.closed ? "—" : "Edit"),
          },
        ]}
        renderMobileCard={(row) => <div>{row.code}</div>}
      />,
    );
    expect(tableHtml).toContain("whitespace-nowrap");
    expect(tableHtml).toContain("—");

    const globalsCss = readFileSync(path.join(REPO_ROOT, "src/app/globals.css"), "utf8");
    expect(globalsCss).toContain("scrollbar-width: thin");
    expect(globalsCss).toContain("-webkit-inner-spin-button");
  });
});
