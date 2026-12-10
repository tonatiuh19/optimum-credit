import { describe, expect, it } from "vitest";
import type { BulkReportIdentifyResult, BulkReportCandidate } from "@shared/api";
import type { BulkReportRow } from "@/store/slices/reportBulkSlice";
/** Account reads finished (a created draft is reviewable). */
const READY = { ready: true, pending: false, failed: false, elapsedSec: 60, checkedAt: 0 };
import { bulkBatchContext, bulkRoundFix, bulkRowState, bulkRowsToStart } from "./bulkReportRow";

const cand = (p: Partial<BulkReportCandidate> = {}): BulkReportCandidate => ({
  client_id: 1, case_id: 10, name: "Jane Doe", score: 90, reasons: ["name_in_pdf"], pipeline_stage: "round_3",
  max_rounds: 5, round_number: 3, expected_round: 3, prior_session_id: 99, needs_before: false, preferred_language: "en", compare_mode: "chain",
  prior_report_date: null, blocker: null, blocker_code: null, open_draft_id: null, latest_report_date: null, warnings: [], ...p,
});
const result = (p: Partial<BulkReportIdentifyResult> = {}): BulkReportIdentifyResult => ({
  file: { name: "R3_Jane Doe.pdf", sha256: "x", byte_size: 1, provider: "smartcredit", report_date: null, pages: 10, file_round: 3, is_before: false },
  complete: true, incomplete_reason: null, duplicate: null, candidates: [cand()], sure: true, picked_client_missing: false, possibly_incomplete: null, inactive_matches: [], ...p,
});
const row = (p: Partial<BulkReportRow> = {}): BulkReportRow => ({
  id: "a", fileName: "R3_Jane Doe.pdf", byteSize: 1, status: "identified", result: result(), clientId: 1,
  roundNumber: 3, confirmed: false, startingPoint: false, sessionId: null, error: null, reads: READY, ...p,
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
          file: { name: id, sha256: id, byte_size: 1, provider: "smartcredit", report_date: date, pages: 9, file_round: 1, is_before: false },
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

describe("catch-up (several past rounds of one client)", () => {
  const rn = (id: string, round: number, p: Partial<BulkReportCandidate> = {}, rowP: Partial<BulkReportRow> = {}) =>
    row({ id, result: result({ candidates: [cand({ round_number: round, ...p })] }), ...rowP });
  const notYet = { blocker: "Round 7 is not available yet", blocker_code: "not_yet" as const, prior_session_id: null };

  it("later rounds wait for the earlier one instead of showing as a problem", () => {
    const rows = [rn("r6", 6), rn("r7", 7, notYet), rn("r8", 8, notYet)];
    const ctx = bulkBatchContext(rows);
    expect(bulkRowState(rows[1], ctx)).toBe("waiting_prior");
    expect(ctx.waiting.get("r8")).toBe(7);
    expect(ctx.catchUpUntil.get(1)).toBe(8);
    expect(bulkRowsToStart(rows.map((r) => ({ ...r, confirmed: true })), ctx).map((r) => r.id)).toEqual(["r6"]);
  });

  it("a published round keeps the chain going and is not pending", () => {
    const rows = [rn("r1", 1, {}, { status: "published" }), rn("r2", 2, notYet)];
    const ctx = bulkBatchContext(rows);
    expect(bulkRowState(rows[0], ctx)).toBe("published");
    expect(bulkRowState(rows[1], ctx)).toBe("waiting_prior");
  });

  it("a started round still holds the chain (it is being published)", () => {
    const rows = [rn("r1", 1, {}, { status: "started" }), rn("r2", 2, notYet)];
    expect(bulkRowState(rows[1], bulkBatchContext(rows))).toBe("waiting_prior");
  });

  it("a hole in the chain blocks the next round and names the missing one", () => {
    const rows = [rn("r1", 1), rn("r3", 3, notYet), rn("r4", 4, notYet)];
    const ctx = bulkBatchContext(rows);
    expect(bulkRowState(rows[1], ctx)).toBe("blocked");
    expect(ctx.missingRound.get("r3")).toBe(2);
    // R4 cannot progress either: R3 is stuck.
    expect(bulkRowState(rows[2], ctx)).toBe("blocked");
    expect(ctx.missingRound.get("r4")).toBe(3);
  });

  it("an earlier row blocked for a real reason does not make later rows wait", () => {
    const rows = [rn("r6", 6, { blocker: "Round 6 already has a published report", blocker_code: "already_published" }), rn("r7", 7, notYet)];
    const ctx = bulkBatchContext(rows);
    expect(bulkRowState(rows[1], ctx)).toBe("blocked");
  });

  it("a not-yet round with no earlier file in the batch is a real block", () => {
    const rows = [rn("r7", 7, notYet)];
    expect(bulkRowState(rows[0], bulkBatchContext(rows))).toBe("blocked");
  });

  it("old files of a client already past them never offer 'Use Round N' (Kacey: R5 from May, latest Dec)", () => {
    const old = row({
      result: result({
        file: { name: "R5_Kacey.pdf", sha256: "x", byte_size: 1, provider: "smartcredit", report_date: "2026-05-08", pages: 9, file_round: 5, is_before: false },
        candidates: [cand({ max_rounds: 24, round_number: 5, expected_round: 12, prior_report_date: "2026-04-08", latest_report_date: "2026-11-03", blocker: "x", blocker_code: "already_published" })],
      }),
    });
    expect(bulkRoundFix(old)).toBeNull();
    const fresh = row({
      result: result({
        file: { name: "R11_Kacey.pdf", sha256: "x", byte_size: 1, provider: "smartcredit", report_date: "2026-12-05", pages: 9, file_round: 11, is_before: false },
        candidates: [cand({ max_rounds: 24, round_number: 11, expected_round: 12, prior_report_date: "2026-10-03", latest_report_date: "2026-11-03", blocker: "x", blocker_code: "already_published" })],
      }),
    });
    expect(bulkRoundFix(fresh)).toBe(12);
  });

  it("'Use Round N' only for a naming slip, never for a future round", () => {
    const slip = row({
      result: result({
        file: { name: "R1_Jane.pdf", sha256: "x", byte_size: 1, provider: "smartcredit", report_date: "2026-12-03", pages: 9, file_round: 1, is_before: false },
        candidates: [cand({ round_number: 1, expected_round: 2, prior_report_date: "2026-11-01" })],
      }),
    });
    expect(bulkRoundFix(slip)).toBe(2);
    const future = row({
      result: result({
        file: { name: "R7_Ashley.pdf", sha256: "x", byte_size: 1, provider: "smartcredit", report_date: "2026-11-04", pages: 9, file_round: 7, is_before: false },
        candidates: [cand({ round_number: 7, expected_round: 1, prior_report_date: null, ...notYet })],
      }),
    });
    expect(bulkRoundFix(future)).toBeNull();
    const oldPull = row({
      result: result({
        file: { name: "R1_Jane.pdf", sha256: "x", byte_size: 1, provider: "smartcredit", report_date: "2026-10-01", pages: 9, file_round: 1, is_before: false },
        candidates: [cand({ round_number: 1, expected_round: 2, prior_report_date: "2026-11-01" })],
      }),
    });
    expect(bulkRoundFix(oldPull)).toBeNull();
  });
});
