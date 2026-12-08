import "dotenv/config";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closeDatabase } from "./client";
import { systemFoundationMarkers } from "./schema";
import { withTransaction } from "./transaction";

describe("PostgreSQL dual-driver transaction smoke test", () => {
  afterAll(async () => {
    await closeDatabase();
  });

  it("reads the initialized foundation marker inside withTransaction()", async () => {
    const marker = await withTransaction(async (transaction) => {
      const rows = await transaction
        .select()
        .from(systemFoundationMarkers)
        .where(eq(systemFoundationMarkers.markerKey, "schema_foundation"));
      return rows[0];
    });

    expect(marker).toBeDefined();
    expect(marker?.markerValue).toBe("initialized");
  });
});
