import { describe, expect, it } from "vitest";
import type { BulkReportIdentifyResult, BulkReportCandidate } from "@shared/api";
import type { BulkReportRow } from "@/store/slices/reportBulkSlice";
import { bulkBatchContext, bulkRowState, bulkRowsToStart } from "./bulkReportRow";

const cand = (p: Partial<BulkReportCandidate> = {}): BulkReportCandidate => ({
  client_id: 1, case_id: 10, name: "Jane Doe", score: 90, reasons: ["name_in_pdf"], pipeline_stage: "round_3",
  max_rounds: 5, round_number: 3, expected_round: 3, prior_session_id: 99, needs_before: false, preferred_language: "en", compare_mode: "chain",
  prior_report_date: null, blocker: null, warnings: [], ...p,
});
const result = (p: Partial<BulkReportIdentifyResult> = {}): BulkReportIdentifyResult => ({
  file: { name: "R3_Jane Doe.pdf", sha256: "x", byte_size: 1, provider: "smartcredit", report_date: null, pages: 10, file_round: 3 },
  complete: true, incomplete_reason: null, duplicate: null, candidates: [cand()], sure: true, picked_client_missing: false, ...p,
});
const row = (p: Partial<BulkReportRow> = {}): BulkReportRow => ({
  id: "a", fileName: "R3_Jane Doe.pdf", byteSize: 1, status: "identified", result: result(), clientId: 1,
  roundNumber: 3, confirmed: false, startingPoint: false, sessionId: null, error: null, ...p,
});

describe("bulk report row state", () => {
  it("a sure match still waits for staff to confirm", () => {
    expect(bulkRowState(row())).toBe("to_confirm");
    expect(bulkRowsToStart([row()])).toHaveLength(0);
    expect(bulkRowsToStart([row({ confirmed: true })])).toHaveLength(1);
  });
  it("no chosen client → needs a client", () => {
    expect(bulkRowState(row({ clientId: null }))).toBe("needs_client");
  });
  it("incomplete PDF wins over everything", () => {
    expect(bulkRowState(row({ result: result({ complete: false }), confirmed: true }))).toBe("incomplete");
  });
  it("a blocker (wrong round, round 1, published) can never start", () => {
    const r = row({ result: result({ candidates: [cand({ blocker: "Round 3 already has a published report" })] }), confirmed: true });
    expect(bulkRowState(r)).toBe("blocked");
    expect(bulkRowsToStart([r])).toHaveLength(0);
  });
  it("a duplicate file needs an explicit confirm", () => {
    const dup = { client_id: 1, client_name: "Jane Doe", session_id: 5, round_number: 2 };
    expect(bulkRowState(row({ result: result({ duplicate: dup }) }))).toBe("duplicate");
    expect(bulkRowState(row({ result: result({ duplicate: dup }), confirmed: true }))).toBe("confirmed");
  });
  it("flags two files for the same client and round (round 2+) and starts neither", () => {
    const rows = [row({ id: "a", confirmed: true }), row({ id: "b", confirmed: true })];
    expect([...bulkBatchContext(rows).sameClientTwice]).toEqual([1]);
    expect(bulkRowsToStart(rows)).toHaveLength(0);
  });

  describe("round 1 (enrollment Before)", () => {
    const r1 = (id: string, date: string | null, p: Partial<BulkReportRow> = {}) =>
      row({
        id,
        result: result({
          file: { name: id, sha256: id, byte_size: 1, provider: "smartcredit", report_date: date, pages: 9, file_round: 1 },
          candidates: [cand({ round_number: 1, prior_session_id: null, needs_before: true })],
        }),
        ...p,
      });

    it("one file alone needs a Before or the starting-point choice", () => {
      expect(bulkRowState(r1("a", "2026-11-01"))).toBe("needs_before");
      const sp = r1("a", "2026-11-01", { startingPoint: true, confirmed: true });
      expect(bulkRowState(sp)).toBe("confirmed");
      expect(bulkRowsToStart([sp])).toHaveLength(1);
    });

    it("two files pair up: older = Before (not started), newer = After", () => {
      const rows = [r1("new", "2026-12-01", { confirmed: true }), r1("old", "2026-09-15")];
      const ctx = bulkBatchContext(rows);
      expect(ctx.pairs.get("new")).toBe("old");
      expect(bulkRowState(rows[1], ctx)).toBe("paired_before");
      expect(bulkRowsToStart(rows, ctx).map((r) => r.id)).toEqual(["new"]);
    });

    it("same or missing dates cannot be paired", () => {
      const rows = [r1("a", "2026-12-01"), r1("b", "2026-12-01")];
      const ctx = bulkBatchContext(rows);
      expect(bulkRowState(rows[0], ctx)).toBe("pair_unclear");
      expect(bulkRowState(rows[1], ctx)).toBe("pair_unclear");
    });
  });
});
