import { describe, expect, it } from "vitest";
import * as topology from "./index";

describe("T3: topology Bin canonical address lookup export", () => {
  it("exports hasBinCanonicalAddressInTx on the topology public facade", () => {
    expect(typeof topology.hasBinCanonicalAddressInTx).toBe("function");
  });
});
