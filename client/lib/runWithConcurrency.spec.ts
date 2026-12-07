import { describe, expect, it } from "vitest";
import { runWithConcurrency } from "./runWithConcurrency";

describe("runWithConcurrency", () => {
  it("keeps order and never exceeds the limit", async () => {
    let inFlight = 0;
    let peak = 0;
    const out = await runWithConcurrency([30, 5, 20, 1, 10], 2, async (ms, i) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, ms));
      inFlight--;
      return i;
    });
    expect(out).toEqual([0, 1, 2, 3, 4]);
    expect(peak).toBe(2);
  });
  it("handles an empty list", async () => {
    expect(await runWithConcurrency([], 3, async () => 1)).toEqual([]);
  });
});
