import { describe, expect, it } from "vitest";
import { roundCompletedSchema } from "@/components/admin/RoundCompletedButton";

describe("roundCompletedSchema", () => {
  it("needs a round 1–24 and an ISO date", async () => {
    await expect(roundCompletedSchema.isValid({ round: 3, completedOn: "2026-12-03" })).resolves.toBe(true);
    await expect(roundCompletedSchema.isValid({ round: 0, completedOn: "2026-12-03" })).resolves.toBe(false);
    await expect(roundCompletedSchema.isValid({ round: 11, completedOn: "2026-12-03" })).resolves.toBe(true);
    await expect(roundCompletedSchema.isValid({ round: 25, completedOn: "2026-12-03" })).resolves.toBe(false);
    await expect(roundCompletedSchema.isValid({ round: 2, completedOn: "12/03/2026" })).resolves.toBe(false);
  });
});
