import { describe, expect, it } from "vitest";
import { isValidUpcomingModule } from "./module-access";

describe("T3: upcoming module segments excludes catalog and partners", () => {
  it("marks catalog and partners as active implemented modules", () => {
    expect(isValidUpcomingModule("catalog")).toBe(false);
    expect(isValidUpcomingModule("partners")).toBe(false);
    expect(isValidUpcomingModule("inventory")).toBe(true);
  });
});
