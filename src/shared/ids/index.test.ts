import { describe, expect, it } from "vitest";
import { generateUuidV7, isValidUuidV7 } from "@/shared/ids";

describe("generateUuidV7", () => {
  it("produces RFC 9562 valid UUIDv7 strings", () => {
    const identifier = generateUuidV7();
    expect(isValidUuidV7(identifier)).toBe(true);
    expect(identifier).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("maintains strict lexicographic monotonicity for sequential calls", () => {
    const fixedTimestamp = 1_765_000_000_000;
    const generated = Array.from({ length: 64 }, () => generateUuidV7(fixedTimestamp));
    const uniqueCount = new Set(generated).size;

    expect(uniqueCount).toBe(generated.length);
    for (let index = 1; index < generated.length; index += 1) {
      const previous = generated[index - 1];
      const current = generated[index];
      expect(previous !== undefined && current !== undefined && previous < current).toBe(true);
    }
  });

  it("rejects non-v7 UUIDs", () => {
    expect(isValidUuidV7("550e8400-e29b-41d4-a716-446655440000")).toBe(false);
    expect(isValidUuidV7("not-a-uuid")).toBe(false);
  });
});
