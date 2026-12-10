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
  | "waiting_prior"
  | "needs_before"
  | "pair_unclear"
  | "lone_before"
  | "paired_before"
  | "to_confirm"
  | "confirmed"
  | "starting"
  | "preparing"
  | "started"
  | "published"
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
  /**
   * Catch-up: rows waiting for an earlier round of the same client in this batch to be published
   * (row id → that earlier round). They unlock in order after each publish.
   */
  waiting: Map<string, number>;
  /** Catch-up: newest round per client when the batch holds several rounds of that client. */
  catchUpUntil: Map<number, number>;
  /** Catch-up with a hole: row id → the round that is missing from the upload (blocked). */
  missingRound: Map<string, number>;
  /** A Before (enrollment) file with no Round 1 report of that client in the batch. */
  loneBefore: Set<string>;
}

export const EMPTY_BULK_CONTEXT: BulkBatchContext = {
  pairs: new Map(), beforeIds: new Set(), unclear: new Set(), sameClientTwice: new Set(), waiting: new Map(), catchUpUntil: new Map(), missingRound: new Map(), loneBefore: new Set(),
};

export function bulkRowCandidate(row: BulkReportRow): BulkReportCandidate | null {
  return row.result?.candidates.find((c) => c.client_id === row.clientId) ?? null;
}

const done = (r: BulkReportRow) => r.status === "started" || r.status === "published";
const live = (r: BulkReportRow) => !done(r) && r.status !== "identify_failed" && !!r.result?.complete;

export function bulkBatchContext(rows: BulkReportRow[]): BulkBatchContext {
  const ctx: BulkBatchContext = {
    pairs: new Map(), beforeIds: new Set(), unclear: new Set(), sameClientTwice: new Set(), waiting: new Map(), catchUpUntil: new Map(),
    missingRound: new Map(), loneBefore: new Set(),
  };
  const isBeforeFile = (r: BulkReportRow) => !!r.result?.file.is_before;
  const date = (r: BulkReportRow) => r.result?.file.report_date ?? "";

  // 1) Round 1 pairs, by role first ("Before_Jane Doe.pdf" + "R1_Jane Doe.pdf"), then by date.
  const perClient = new Map<number, BulkReportRow[]>();
  for (const r of rows) {
    const c = bulkRowCandidate(r);
    if (c && live(r)) perClient.set(c.client_id, [...(perClient.get(c.client_id) ?? []), r]);
  }
  for (const list of perClient.values()) {
    const befores = list.filter(isBeforeFile);
    const r1 = list.filter((r) => !isBeforeFile(r) && bulkRowCandidate(r)!.needs_before);
    const pair = (before: BulkReportRow, after: BulkReportRow) => {
      ctx.pairs.set(after.id, before.id);
      ctx.beforeIds.add(before.id);
    };
    if (befores.length > 1) {
      befores.forEach((r) => ctx.unclear.add(r.id));
      r1.forEach((r) => ctx.unclear.add(r.id));
      continue;
    }
    if (befores.length === 1) {
      const before = befores[0];
      if (r1.length === 1) {
        // Named roles win; dates only catch an obvious swap (Before newer than Round 1).
        if (date(before) && date(r1[0]) && date(before) > date(r1[0])) {
          ctx.unclear.add(before.id);
          ctx.unclear.add(r1[0].id);
        } else pair(before, r1[0]);
      } else if (r1.length > 1) {
        [before, ...r1].forEach((r) => ctx.unclear.add(r.id));
      } else if (!bulkRowCandidate(before)!.blocker) {
        ctx.loneBefore.add(before.id);
      }
      continue;
    }
    if (r1.length === 2) {
      // Both named "R1": the older report is the enrollment.
      const [x, y] = r1;
      if (!date(x) || !date(y) || date(x) === date(y)) r1.forEach((r) => ctx.unclear.add(r.id));
      else date(x) < date(y) ? pair(x, y) : pair(y, x);
      continue;
    }
    if (r1.length > 2) {
      r1.forEach((r) => ctx.unclear.add(r.id));
      continue;
    }
    if (r1.length === 1 && date(r1[0])) {
      // Safety net: a file with no round in its name, older than Round 1, is its Before.
      const older = list.filter((r) => r !== r1[0] && !r.result?.file.file_round && !isBeforeFile(r) && date(r) && date(r) < date(r1[0]));
      if (older.length === 1) pair(older[0], r1[0]);
    }
  }

  // 2) Catch-up chains over every round of a client in this batch (Before files excluded; started
  //    and published rows included — they are the rounds being published right now).
  const inChain = (r: BulkReportRow) => !ctx.beforeIds.has(r.id) && !isBeforeFile(r);
  const rounds = new Map<number, number[]>();
  for (const r of rows) {
    const c = bulkRowCandidate(r);
    if (c && (live(r) || done(r)) && inChain(r)) rounds.set(c.client_id, [...(rounds.get(c.client_id) ?? []), c.round_number]);
  }
  for (const [clientId, list] of rounds) if (new Set(list).size > 1) ctx.catchUpUntil.set(clientId, Math.max(...list));
  // A row waits only for the round right before it, and only when that round can progress
  // (started, startable or itself waiting). R1 + R3 without R2 → R3 names the missing round.
  const byClient = new Map<number, BulkReportRow[]>();
  for (const r of rows) {
    const c = bulkRowCandidate(r);
    if (c && (live(r) || done(r)) && inChain(r)) byClient.set(c.client_id, [...(byClient.get(c.client_id) ?? []), r]);
  }
  for (const list of byClient.values()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => bulkRowCandidate(a)!.round_number - bulkRowCandidate(b)!.round_number);
    const progressing = new Set<number>();
    for (const r of sorted) {
      const c = bulkRowCandidate(r)!;
      if (done(r) || !c.blocker) {
        progressing.add(c.round_number);
        continue;
      }
      if (c.blocker_code !== "not_yet") continue;
      if (progressing.has(c.round_number - 1)) {
        ctx.waiting.set(r.id, c.round_number - 1);
        progressing.add(c.round_number);
      } else if (sorted.some((x) => bulkRowCandidate(x)!.round_number < c.round_number)) {
        ctx.missingRound.set(r.id, c.round_number - 1);
      }
    }
  }

  // 3) Same client, same round twice (round 2+; Round 1 duplicates are handled by the pairing).
  const byRound = new Map<string, number>();
  for (const r of rows) {
    const c = bulkRowCandidate(r);
    if (!c || !live(r) || !inChain(r) || c.needs_before) continue;
    const key = `${c.client_id}:${c.round_number}`;
    byRound.set(key, (byRound.get(key) ?? 0) + 1);
    if ((byRound.get(key) ?? 0) > 1) ctx.sameClientTwice.add(c.client_id);
  }
  return ctx;
}

export function bulkRowState(row: BulkReportRow, ctx: BulkBatchContext = EMPTY_BULK_CONTEXT): BulkRowState {
  if (row.status === "queued" || row.status === "identifying") return "reading";
  if (row.status === "identify_failed") return "read_failed";
  if (row.status === "starting") return "starting";
  // Draft created: reviewable once its account reads settle (ready, failed or blocked — the wizard
  // explains those); still reading = "preparing" (not in the queue, no "ready" sound / toast).
  if (row.status === "started") return row.reads && (row.reads.ready || !row.reads.pending) ? "started" : "preparing";
  if (row.status === "published") return "published";
  if (row.status === "start_failed") return "start_failed";
  const r = row.result;
  if (!r) return "reading";
  if (!r.complete) return "incomplete";
  const cand = bulkRowCandidate(row);
  if (!cand) return "needs_client";
  // Used as a Round 1 Before: that role wins over whatever its own round would be (an unnamed older
  // file reads as the client's next round, e.g. a blocked "Round 5").
  if (ctx.beforeIds.has(row.id)) return "paired_before";
  if (cand.blocker) return ctx.waiting.has(row.id) ? "waiting_prior" : "blocked";
  if (ctx.unclear.has(row.id)) return "pair_unclear";
  if (ctx.loneBefore.has(row.id)) return "lone_before";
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
    reading: 0, read_failed: 0, needs_client: 0, incomplete: 0, duplicate: 0, blocked: 0, waiting_prior: 0, needs_before: 0,
    pair_unclear: 0, lone_before: 0, paired_before: 0, to_confirm: 0, confirmed: 0, starting: 0, preparing: 0, started: 0, published: 0, start_failed: 0,
  } as Record<BulkRowState, number>;
  for (const r of rows) out[bulkRowState(r, ctx)]++;
  return out;
}

/** States that need staff attention (shown first, counted as problems). */
export const BULK_PROBLEM_STATES = new Set<BulkRowState>([
  "read_failed", "start_failed", "incomplete", "duplicate", "blocked", "needs_client", "needs_before", "pair_unclear", "lone_before",
]);

/**
 * "Use Round N" is only offered for a naming slip: the file says an older round that the client
 * already has, but the report itself is newer than that round's report. Never for a future round
 * (a catch-up file such as R7 must stay Round 7).
 */
export function bulkRoundFix(row: BulkReportRow): number | null {
  const c = bulkRowCandidate(row);
  const f = row.result?.file;
  if (!c || !f?.file_round || !c.expected_round || f.file_round >= c.expected_round) return null;
  // Never offer a round the case can't take (all rounds already used).
  if (c.expected_round > c.max_rounds) return null;
  // Newer than the client's latest published report = a new pull with a wrong round in the name.
  const latest = c.latest_report_date ?? (c.prior_report_date ? String(c.prior_report_date).slice(0, 10) : null);
  if (!f.report_date || !latest || f.report_date <= latest) return null;
  return c.expected_round;
}
