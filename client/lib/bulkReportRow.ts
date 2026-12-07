import type { BulkReportCandidate } from "@shared/api";
import type { BulkReportRow } from "@/store/slices/reportBulkSlice";

/** What a bulk report row needs next (drives the badge, colors and whether it can start). */
export type BulkRowState =
  | "reading"
  | "read_failed"
  | "needs_client"
  | "incomplete"
  | "duplicate"
  | "blocked"
  | "needs_before"
  | "pair_unclear"
  | "paired_before"
  | "to_confirm"
  | "confirmed"
  | "starting"
  | "started"
  | "start_failed";

/**
 * Batch-level facts a row's state depends on. Round 1 needs the enrollment report as Before:
 * two files for the same Round 1 client pair up (older report date = Before, newer = After).
 */
export interface BulkBatchContext {
  /** After row id → Before row id. */
  pairs: Map<string, string>;
  /** Rows used as another row's Before (never started on their own). */
  beforeIds: Set<string>;
  /** Round 1 rows whose pairing cannot be decided (same / missing dates, 3+ files). */
  unclear: Set<string>;
  /** client_id with two files for the same round (round 2+). */
  sameClientTwice: Set<number>;
}

export const EMPTY_BULK_CONTEXT: BulkBatchContext = { pairs: new Map(), beforeIds: new Set(), unclear: new Set(), sameClientTwice: new Set() };

export function bulkRowCandidate(row: BulkReportRow): BulkReportCandidate | null {
  return row.result?.candidates.find((c) => c.client_id === row.clientId) ?? null;
}

const live = (r: BulkReportRow) => r.status !== "started" && r.status !== "identify_failed" && !!r.result?.complete;

export function bulkBatchContext(rows: BulkReportRow[]): BulkBatchContext {
  const ctx: BulkBatchContext = { pairs: new Map(), beforeIds: new Set(), unclear: new Set(), sameClientTwice: new Set() };
  const round1 = new Map<number, BulkReportRow[]>();
  const byRound = new Map<string, number>();
  for (const r of rows) {
    const c = bulkRowCandidate(r);
    if (!c || !live(r)) continue;
    if (c.needs_before) {
      round1.set(c.client_id, [...(round1.get(c.client_id) ?? []), r]);
      continue;
    }
    const key = `${c.client_id}:${c.round_number}`;
    byRound.set(key, (byRound.get(key) ?? 0) + 1);
    if ((byRound.get(key) ?? 0) > 1) ctx.sameClientTwice.add(c.client_id);
  }
  for (const group of round1.values()) {
    if (group.length < 2) continue;
    const [a, b] = group;
    const da = a.result?.file.report_date ?? "";
    const db = b.result?.file.report_date ?? "";
    if (group.length > 2 || !da || !db || da === db) {
      group.forEach((r) => ctx.unclear.add(r.id));
      continue;
    }
    const [before, after] = da < db ? [a, b] : [b, a];
    ctx.pairs.set(after.id, before.id);
    ctx.beforeIds.add(before.id);
  }
  return ctx;
}

export function bulkRowState(row: BulkReportRow, ctx: BulkBatchContext = EMPTY_BULK_CONTEXT): BulkRowState {
  if (row.status === "queued" || row.status === "identifying") return "reading";
  if (row.status === "identify_failed") return "read_failed";
  if (row.status === "starting") return "starting";
  if (row.status === "started") return "started";
  if (row.status === "start_failed") return "start_failed";
  const r = row.result;
  if (!r) return "reading";
  if (!r.complete) return "incomplete";
  const cand = bulkRowCandidate(row);
  if (!cand) return "needs_client";
  if (cand.blocker) return "blocked";
  if (ctx.beforeIds.has(row.id)) return "paired_before";
  if (ctx.unclear.has(row.id)) return "pair_unclear";
  if (cand.needs_before && !ctx.pairs.has(row.id) && !row.startingPoint) return "needs_before";
  // A file already used for a report: staff must confirm on purpose (never auto).
  if (r.duplicate && !row.confirmed) return "duplicate";
  return row.confirmed ? "confirmed" : "to_confirm";
}

/** Rows that will be started by "Start reports" (confirmed + a Before source). */
export function bulkRowsToStart(rows: BulkReportRow[], ctx: BulkBatchContext = bulkBatchContext(rows)): BulkReportRow[] {
  return rows.filter((r) => {
    const c = bulkRowCandidate(r);
    if (bulkRowState(r, ctx) !== "confirmed" || !c || ctx.sameClientTwice.has(c.client_id)) return false;
    return !!c.prior_session_id || ctx.pairs.has(r.id) || (c.needs_before && r.startingPoint);
  });
}

export function bulkRowCounts(rows: BulkReportRow[], ctx: BulkBatchContext = bulkBatchContext(rows)): Record<BulkRowState, number> {
  const out = {
    reading: 0, read_failed: 0, needs_client: 0, incomplete: 0, duplicate: 0, blocked: 0, needs_before: 0,
    pair_unclear: 0, paired_before: 0, to_confirm: 0, confirmed: 0, starting: 0, started: 0, start_failed: 0,
  } as Record<BulkRowState, number>;
  for (const r of rows) out[bulkRowState(r, ctx)]++;
  return out;
}

/** States that need staff attention (shown first, counted as problems). */
export const BULK_PROBLEM_STATES = new Set<BulkRowState>([
  "read_failed", "start_failed", "incomplete", "duplicate", "blocked", "needs_client", "needs_before", "pair_unclear",
]);
