import { describe, expect, it } from "vitest";
import type { BulkReportCandidate, BulkReportIdentifyResult } from "@shared/api";
import type { BulkReportRow } from "@/store/slices/reportBulkSlice";
/** Account reads finished (a created draft is reviewable). */
const READY = { ready: true, pending: false, failed: false, elapsedSec: 60, checkedAt: 0 };
import { bulkBatchContext } from "./bulkReportRow";
import { buildBulkGroups, bulkCurrentStep, bulkReviewProgress, bulkReviewQueue, bulkRowReasons } from "./bulkReportGroups";
import { bulkRowState } from "./bulkReportRow";

const cand = (p: Partial<BulkReportCandidate> = {}): BulkReportCandidate => ({
  client_id: 1, case_id: 10, name: "Ashley Makepeace", score: 90, reasons: ["name_in_pdf"], pipeline_stage: "round_2", max_rounds: 24,
  round_number: 2, expected_round: 2, prior_session_id: 50, needs_before: false, preferred_language: "en", compare_mode: "baseline",
  prior_report_date: "2026-05-06", blocker: null, blocker_code: null, open_draft_id: null, latest_report_date: null, warnings: [], ...p,
});
const res = (c: BulkReportCandidate, p: Partial<BulkReportIdentifyResult["file"]> = {}): BulkReportIdentifyResult => ({
  file: { name: "f.pdf", sha256: "x", byte_size: 1, provider: "smartcredit", report_date: "2026-06-05", pages: 10, file_round: c.round_number, is_before: false, ...p },
  complete: true, incomplete_reason: null, duplicate: null, candidates: [c], sure: true, picked_client_missing: false, possibly_incomplete: null, inactive_matches: [],
});
let n = 0;
const row = (c: BulkReportCandidate | null, p: Partial<BulkReportRow> = {}): BulkReportRow => ({
  id: `r${++n}`, fileName: "f.pdf", byteSize: 1, status: "identified", result: c ? res(c) : null, clientId: c?.client_id ?? null,
  roundNumber: c?.round_number ?? null, confirmed: false, startingPoint: false, sessionId: null, error: null, reads: READY, ...p,
});
const notYet = (round: number) => cand({ round_number: round, prior_session_id: null, blocker: "x", blocker_code: "not_yet" });

describe("bulk report — client groups and timeline", () => {
  it("groups a catch-up as one client with an in-order timeline", () => {
    const rows = [row(notYet(4)), row(cand()), row(notYet(3)), row(cand({ client_id: 2, name: "Bea", round_number: 5, expected_round: 5 }))];
    const ctx = bulkBatchContext(rows);
    const { groups, unassigned } = buildBulkGroups(rows, ctx);
    expect(unassigned).toHaveLength(0);
    const ash = groups.find((g) => g.clientId === 1)!;
    expect(ash.rows.map((r) => r.result!.candidates[0].round_number)).toEqual([2, 3, 4]);
    expect(ash.catchUp).toBe(true);
    expect(ash.timeline).toEqual([
      { round: 1, status: "in_crm", label: "R1" },
      { round: 2, status: "ready" },
      { round: 3, status: "waiting" },
      { round: 4, status: "waiting" },
    ]);
    // "Confirm all" covers the ready round and the waiting ones.
    expect(ash.confirmable).toHaveLength(3);
  });

  it("marks a missing round on the timeline", () => {
    const rows = [row(cand()), row(notYet(4))];
    const g = buildBulkGroups(rows, bulkBatchContext(rows)).groups[0];
    expect(g.timeline.map((t) => t.status)).toEqual(["in_crm", "ready", "missing", "problem"]);
  });

  it("files with no client go to 'unassigned'", () => {
    const rows = [row(null, { status: "identified", result: { ...res(cand()), candidates: [], sure: false } })];
    expect(buildBulkGroups(rows, bulkBatchContext(rows)).unassigned).toHaveLength(1);
  });
});

describe("bulk report — plain-language reasons", () => {
  const why = (r: BulkReportRow, rows = [r]) => bulkRowReasons(r, bulkBatchContext(rows)).map((x) => x.key);
  it("explains each block with its own message", () => {
    expect(why(row(cand({ blocker: "x", blocker_code: "already_published" })))).toContain("alreadyPublished");
    expect(why(row(cand({ round_number: 30, blocker: "x", blocker_code: "over_max" })))).toContain("overMax");
    expect(why(row(notYet(7)))).toContain("notYet");
    const a = row(cand());
    const b = row(notYet(3));
    expect(why(b, [a, b])).toEqual(["waiting"]);
  });
  it("heads-ups: open draft, older report date, published waits for approval", () => {
    expect(why(row(cand({ open_draft_id: 9 })))).toContain("openDraft");
    const old = row(cand());
    old.result = res(cand(), { report_date: "2026-04-01" });
    expect(why(old)).toContain("olderDate");
    expect(why(row(cand(), { status: "published" }))).toEqual(["published"]);
  });
});

describe("bulk report — step, review queue, progress", () => {
  it("walks 1 → 2 → 3 → 4", () => {
    expect(bulkCurrentStep([], bulkBatchContext([]))).toBe(1);
    const r = row(cand());
    expect(bulkCurrentStep([r], bulkBatchContext([r]))).toBe(2);
    const c = { ...r, confirmed: true };
    expect(bulkCurrentStep([c], bulkBatchContext([c]))).toBe(3);
    const s = { ...r, status: "started" as const, sessionId: 5 };
    expect(bulkCurrentStep([s], bulkBatchContext([s]))).toBe(4);
  });
  it("queue is client by client, rounds in order; progress counts what will be published", () => {
    const rows = [
      row(cand({ round_number: 3, expected_round: 3 }), { status: "started", sessionId: 3 }),
      row(cand({ client_id: 2, name: "Bea" }), { status: "started", sessionId: 4 }),
      row(cand(), { status: "published", sessionId: 2 }),
      row(notYet(4)),
    ];
    const ctx = bulkBatchContext(rows);
    expect(bulkReviewQueue(rows, ctx).map((r) => r.sessionId)).toEqual([3, 4]);
    expect(bulkReviewProgress(rows, ctx)).toEqual({ published: 1, total: 4 });
  });
});

import { bulkPillSummary } from "./bulkReportGroups";
describe("bulk report — minimized pill summary", () => {
  it("reading → creating → ready → done", () => {
    const reading = [row(null, { status: "identifying" })];
    expect(bulkPillSummary(reading, bulkBatchContext(reading)).kind).toBe("reading");
    const creating = [row(cand(), { status: "starting", confirmed: true })];
    expect(bulkPillSummary(creating, bulkBatchContext(creating)).kind).toBe("creating");
    const ready = [row(cand(), { status: "started", sessionId: 1 }), row(cand({ client_id: 2, name: "Bea" }), { status: "published", sessionId: 2 })];
    const s = bulkPillSummary(ready, bulkBatchContext(ready));
    expect(s).toMatchObject({ kind: "ready", count: 1, published: 1, total: 2 });
    expect(s.lines.find((l) => l.name === "Ashley Makepeace")).toMatchObject({ key: "ready", tone: "ok" });
    const done = [row(cand(), { status: "published", sessionId: 1 })];
    expect(bulkPillSummary(done, bulkBatchContext(done))).toMatchObject({ kind: "done", published: 1, total: 1 });
  });
  it("problems and files to confirm show as 'needs you'; unassigned files listed first", () => {
    const rows = [row(cand({ blocker: "x", blocker_code: "already_published" })), row(null, { result: { ...res(cand()), candidates: [], sure: false } })];
    const s = bulkPillSummary(rows, bulkBatchContext(rows));
    expect(s.kind).toBe("attention");
    expect(s.lines[0]).toMatchObject({ key: "unassigned", tone: "bad" });
  });
});

describe("bulk report — real-corpus notes", () => {
  const why = (r: BulkReportRow) => bulkRowReasons(r, bulkBatchContext([r])).map((x) => x.key);
  it("report for a client without an active case says who it is", () => {
    const r = row(null, { result: { ...res(cand()), candidates: [], sure: false, inactive_matches: [{ client_id: 9, name: "Jane Doe", status: "cancelled" }] } });
    expect(why(r)).toEqual(["inactiveMatch"]);
  });
  it("a cancelled namesake and a maybe-incomplete print are heads-ups, not blocks", () => {
    const r = row(cand(), { result: { ...res(cand()), possibly_incomplete: "TU 5 of 24, EX 4 of 20", inactive_matches: [{ client_id: 9, name: "Ana Lopez Diaz", status: "cancelled" }] } });
    expect(why(r)).toEqual(expect.arrayContaining(["possiblyIncomplete", "alsoInactive"]));
    expect(bulkRowReasons(r, bulkBatchContext([r])).every((x) => x.tone !== "bad")).toBe(true);
  });
  it("a draft still reading is 'preparing'; after 10 minutes it says it's slow", () => {
    const prep = row(cand(), { status: "started", sessionId: 5, reads: { ready: false, pending: true, failed: false, elapsedSec: 90, checkedAt: 0 } });
    expect(bulkRowState(prep, bulkBatchContext([prep]))).toBe("preparing");
    expect(why(prep)).toEqual(["preparing"]);
    const slow = { ...prep, reads: { ...prep.reads!, elapsedSec: 900 } };
    expect(why(slow)).toEqual(["preparingSlow"]);
    const failed = { ...prep, reads: { ready: false, pending: false, failed: true, elapsedSec: 0, checkedAt: 0 } };
    expect(bulkRowState(failed, bulkBatchContext([failed]))).toBe("started");
    expect(why(failed)).toEqual(["readsFailed"]);
    const unchecked = { ...prep, reads: null };
    expect(bulkRowState(unchecked, bulkBatchContext([unchecked]))).toBe("preparing");
  });
});
