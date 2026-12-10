import type { BulkReportRow } from "@/store/slices/reportBulkSlice";
import {
  BULK_PROBLEM_STATES,
  bulkRoundFix,
  bulkRowCandidate,
  bulkRowState,
  bulkRowsToStart,
  type BulkBatchContext,
  type BulkRowState,
} from "@/lib/bulkReportRow";

/** One plain-language line under a file: translation key (bulkReport.why.*) + values. */
export interface BulkReason {
  tone: "bad" | "warn" | "info" | "ok";
  key: string;
  vars?: Record<string, string | number>;
}

/**
 * Why a file is in its state, in staff words (translated on screen). Built from codes, never
 * from server English, so the same explanation shows in EN / ES.
 */
export function bulkRowReasons(row: BulkReportRow, ctx: BulkBatchContext, state: BulkRowState = bulkRowState(row, ctx)): BulkReason[] {
  const out: BulkReason[] = [];
  const r = row.result;
  const c = bulkRowCandidate(row);
  switch (state) {
    case "read_failed":
    case "start_failed":
      out.push({ tone: "bad", key: state === "read_failed" ? "readFailed" : "startFailed", vars: { error: row.error ?? "" } });
      break;
    case "incomplete":
      out.push({ tone: "bad", key: "incomplete" });
      break;
    case "needs_client": {
      const inactive = r?.inactive_matches?.[0];
      if (inactive && !r?.candidates.length && !r?.picked_client_missing) {
        out.push({ tone: "bad", key: "inactiveMatch", vars: { name: inactive.name, status: inactive.status } });
      } else {
        out.push({ tone: "info", key: r?.picked_client_missing ? "pickedNoCase" : r?.candidates.length ? "notSure" : "noMatch" });
      }
      break;
    }
    case "duplicate":
      out.push({ tone: "bad", key: "duplicate", vars: { name: r?.duplicate?.client_name ?? "—", round: r?.duplicate?.round_number ?? "?" } });
      break;
    case "waiting_prior":
      out.push({ tone: "info", key: "waiting", vars: { prev: ctx.waiting.get(row.id) ?? 0, round: c?.round_number ?? 0 } });
      break;
    case "needs_before":
      out.push({ tone: "info", key: "needsBefore" });
      break;
    case "pair_unclear": {
      const swapped = row.result?.file.is_before;
      out.push({ tone: "bad", key: swapped ? "beforeNewer" : "pairUnclear" });
      break;
    }
    case "lone_before":
      out.push({ tone: "info", key: "loneBefore" });
      break;
    case "paired_before":
      out.push({ tone: "ok", key: "isBefore" });
      break;
    case "preparing": {
      const sec = row.reads?.elapsedSec ?? 0;
      out.push(sec > 600 ? { tone: "warn", key: "preparingSlow", vars: { min: Math.round(sec / 60) } } : { tone: "info", key: "preparing" });
      break;
    }
    case "started":
      out.push(row.reads?.failed ? { tone: "warn", key: "readsFailed" } : { tone: "ok", key: "draftReady" });
      break;
    case "published":
      out.push({ tone: "ok", key: "published" });
      break;
    case "blocked": {
      const missing = ctx.missingRound.get(row.id);
      const code = c?.blocker_code;
      if (missing) out.push({ tone: "bad", key: "missing", vars: { missing, round: c?.round_number ?? 0 } });
      else if (code === "already_published" && r?.file.is_before) out.push({ tone: "info", key: "beforeNotNeeded" });
      else if (code === "already_published") out.push({ tone: "bad", key: "alreadyPublished", vars: { round: c?.round_number ?? 0 } });
      else if (code === "over_max") out.push({ tone: "bad", key: "overMax", vars: { round: c?.round_number ?? 0, max: c?.max_rounds ?? 0 } });
      else if (code === "prior_incomplete") out.push({ tone: "bad", key: "priorIncomplete" });
      else if (code === "not_yet")
        out.push({ tone: "bad", key: "notYet", vars: { round: c?.round_number ?? 0, next: c?.expected_round ?? 1 } });
      else out.push({ tone: "bad", key: "stage", vars: { stage: String(c?.pipeline_stage || "—").replace(/_/g, " ") } });
      break;
    }
    default:
      break;
  }
  if (c && ctx.sameClientTwice.has(c.client_id) && !c.needs_before && state !== "started" && state !== "published") {
    out.push({ tone: "bad", key: "sameRoundTwice", vars: { round: c.round_number } });
  }
  if (state === "blocked" && bulkRoundFix(row)) out.push({ tone: "info", key: "namingSlip", vars: { file: r?.file.file_round ?? 0, round: bulkRoundFix(row)! } });
  // Heads-ups that never block.
  if (c && !["started", "preparing", "published", "blocked", "incomplete"].includes(state)) {
    if (r?.possibly_incomplete) out.push({ tone: "warn", key: "possiblyIncomplete", vars: { detail: r.possibly_incomplete } });
    const namesake = r?.inactive_matches?.[0];
    if (namesake) out.push({ tone: "warn", key: "alsoInactive", vars: { name: namesake.name, status: namesake.status } });
    if (c.open_draft_id) out.push({ tone: "warn", key: "openDraft", vars: { round: c.round_number } });
    const date = r?.file.report_date;
    const prior = c.prior_report_date ? String(c.prior_report_date).slice(0, 10) : null;
    if (date && prior && date <= prior) out.push({ tone: "warn", key: "olderDate", vars: { date, prior } });
    if (r?.file.file_round && r.file.file_round !== c.round_number && state !== "waiting_prior")
      out.push({ tone: "warn", key: "fileRound", vars: { file: r.file.file_round, round: c.round_number } });
    if (c.needs_before && row.startingPoint) out.push({ tone: "info", key: "startingPoint" });
  }
  return out;
}

/** Status of one round on a client's timeline. */
export type BulkTimelineStatus = "in_crm" | "published" | "draft" | "ready" | "confirmed" | "waiting" | "missing" | "problem" | "reading";

export interface BulkTimelineItem {
  round: number;
  status: BulkTimelineStatus;
  /** "R1–R3" when several rounds already in the CRM are folded into one chip. */
  label?: string;
}

export interface BulkClientGroup {
  clientId: number;
  name: string;
  caseId: number;
  /** The client's next report round by the round rules. */
  nextRound: number | null;
  maxRounds: number;
  rows: BulkReportRow[];
  timeline: BulkTimelineItem[];
  /** Rows the "Confirm all" button would confirm. */
  confirmable: string[];
  needsAttention: number;
  catchUp: boolean;
}

const STATUS_OF: Partial<Record<BulkRowState, BulkTimelineStatus>> = {
  published: "published",
  started: "draft",
  starting: "draft",
  preparing: "draft",
  confirmed: "confirmed",
  to_confirm: "ready",
  waiting_prior: "waiting",
  reading: "reading",
  paired_before: "confirmed",
};

/** Files grouped by client (sorted by round) + the files that still need a client. */
export function buildBulkGroups(rows: BulkReportRow[], ctx: BulkBatchContext): { unassigned: BulkReportRow[]; groups: BulkClientGroup[] } {
  const unassigned: BulkReportRow[] = [];
  const map = new Map<number, BulkClientGroup>();
  for (const row of rows) {
    const c = bulkRowCandidate(row);
    if (!c) {
      unassigned.push(row);
      continue;
    }
    const g =
      map.get(c.client_id) ??
      ({
        clientId: c.client_id,
        name: c.name,
        caseId: c.case_id,
        nextRound: c.expected_round,
        maxRounds: c.max_rounds,
        rows: [],
        timeline: [],
        confirmable: [],
        needsAttention: 0,
        catchUp: false,
      } as BulkClientGroup);
    g.rows.push(row);
    map.set(c.client_id, g);
  }
  const groups = [...map.values()];
  for (const g of groups) {
    // Round 1 pair: the enrollment report (Before) first, then by round.
    g.rows.sort((a, b) => {
      const ra = ctx.beforeIds.has(a.id) || a.result?.file.is_before ? 0.5 : bulkRowCandidate(a)!.round_number;
      const rb = ctx.beforeIds.has(b.id) || b.result?.file.is_before ? 0.5 : bulkRowCandidate(b)!.round_number;
      return ra - rb;
    });
    const states = g.rows.map((r) => bulkRowState(r, ctx));
    g.needsAttention = states.filter((st) => BULK_PROBLEM_STATES.has(st)).length;
    g.confirmable = g.rows.filter((r, i) => (states[i] === "to_confirm" || states[i] === "waiting_prior") && !r.confirmed).map((r) => r.id);
    // Catch-up only when there is something to run (not a pile of already-published files).
    g.catchUp =
      ctx.catchUpUntil.has(g.clientId) &&
      states.filter((st) => ["to_confirm", "confirmed", "waiting_prior", "started", "starting", "published", "needs_before"].includes(st)).length > 1;
    // Timeline: rounds already in the CRM folded into one chip, then every round up to the newest file.
    const byRound = new Map<number, BulkTimelineStatus>();
    g.rows.forEach((r, i) => {
      if (ctx.beforeIds.has(r.id) || r.result?.file.is_before) return;
      const round = bulkRowCandidate(r)!.round_number;
      const st = STATUS_OF[states[i]] ?? "problem";
      // A confirmed waiting row still reads as "waiting" on the timeline.
      byRound.set(round, states[i] === "waiting_prior" ? "waiting" : st);
    });
    const rounds = [...byRound.keys()];
    if (!rounds.length) continue;
    const next = g.nextRound ?? 1;
    const top = Math.max(...rounds);
    if (next > 1) g.timeline.push({ round: 1, status: "in_crm", label: next - 1 > 1 ? `R1–R${next - 1}` : "R1" });
    for (let n = Math.min(next, ...rounds); n <= top; n++) {
      if (n < next && !byRound.has(n)) continue;
      g.timeline.push({ round: n, status: byRound.get(n) ?? "missing" });
    }
  }
  groups.sort((a, b) => b.needsAttention - a.needsAttention || a.name.localeCompare(b.name));
  return { unassigned, groups };
}

export type BulkStep = 1 | 2 | 3 | 4;

/** Which guide step the batch is on (drives the stepper and the main action). */
export function bulkCurrentStep(rows: BulkReportRow[], ctx: BulkBatchContext): BulkStep {
  if (!rows.length) return 1;
  const states = rows.map((r) => bulkRowState(r, ctx));
  if (states.some((s) => s === "started" || s === "starting" || s === "preparing" || s === "published")) {
    // Back to checking if new files were added that still need a decision.
    return states.some((s) => s === "to_confirm" || s === "reading") ? 2 : 4;
  }
  return bulkRowsToStart(rows, ctx).length && !states.some((s) => s === "to_confirm" || s === "reading") ? 3 : 2;
}

/** Drafts ready for review, in order: client by client, rounds ascending (catch-ups in order). */
export function bulkReviewQueue(rows: BulkReportRow[], ctx: BulkBatchContext): BulkReportRow[] {
  return rows
    .filter((r) => bulkRowState(r, ctx) === "started" && r.sessionId)
    .sort((a, b) => {
      const ca = bulkRowCandidate(a)!;
      const cb = bulkRowCandidate(b)!;
      return ca.name.localeCompare(cb.name) || ca.round_number - cb.round_number;
    });
}

/** Overall review progress: published out of every report this batch will publish. */
export function bulkReviewProgress(rows: BulkReportRow[], ctx: BulkBatchContext): { published: number; total: number } {
  let published = 0;
  let total = 0;
  for (const r of rows) {
    const st = bulkRowState(r, ctx);
    if (st === "published") published++;
    if (["published", "started", "starting", "preparing", "confirmed", "waiting_prior"].includes(st) && !ctx.beforeIds.has(r.id)) total++;
  }
  return { published, total };
}

/** Minimized pill: what the batch is doing now, plus one line per client (keys under bulkReport.pill.line). */
export function bulkPillSummary(rows: BulkReportRow[], ctx: BulkBatchContext) {
  const states = rows.map((r) => bulkRowState(r, ctx));
  const n = (...ks: BulkRowState[]) => states.filter((s) => ks.includes(s)).length;
  const { published, total } = bulkReviewProgress(rows, ctx);
  const problems = states.filter((s) => BULK_PROBLEM_STATES.has(s)).length;
  let kind: "reading" | "creating" | "preparing" | "ready" | "attention" | "waiting" | "done" | "idle" = "idle";
  let count = 0;
  if (n("reading")) [kind, count] = ["reading", n("reading")];
  else if (n("starting")) [kind, count] = ["creating", n("starting")];
  else if (n("started")) [kind, count] = ["ready", n("started")];
  else if (n("preparing")) [kind, count] = ["preparing", n("preparing")];
  else if (problems || n("to_confirm")) [kind, count] = ["attention", problems + n("to_confirm")];
  else if (n("confirmed", "waiting_prior")) [kind, count] = ["waiting", n("confirmed", "waiting_prior")];
  else if (rows.length && published === total && total > 0) [kind, count] = ["done", published];
  const { groups, unassigned } = buildBulkGroups(rows, ctx);
  const lines: Array<{ name: string; key: string; vars: Record<string, number>; tone: "ok" | "bad" | "info" }> = groups.map((g) => {
    const st = g.rows.map((r) => bulkRowState(r, ctx));
    const pub = st.filter((s) => s === "published").length;
    const ready = st.filter((s) => s === "started").length;
    if (g.needsAttention) return { name: g.name, key: "attention", vars: { count: g.needsAttention }, tone: "bad" };
    if (ready) return { name: g.name, key: "ready", vars: { count: ready }, tone: "ok" };
    if (pub === g.rows.length) return { name: g.name, key: "done", vars: { count: pub }, tone: "ok" };
    return { name: g.name, key: "progress", vars: { done: pub, total: g.rows.length }, tone: "info" };
  });
  if (unassigned.length) lines.unshift({ name: "—", key: "unassigned", vars: { count: unassigned.length }, tone: "bad" });
  return { kind, count, published, total, lines };
}
