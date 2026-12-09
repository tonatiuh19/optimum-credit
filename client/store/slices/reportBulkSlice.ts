import { createAsyncThunk, createSlice, type PayloadAction } from "@reduxjs/toolkit";
import api from "@/lib/api";
import { adminLogout } from "@/store/slices/adminAuthSlice";
import type { BulkReportIdentifyResult } from "@shared/api";

/**
 * Bulk report upload (many After PDFs at once). Each row: identify (client + round + completeness,
 * read-only) → staff confirm → start the report through the normal wizard create route, so every
 * report lands in review exactly like a single upload. File objects live in the component (not
 * serializable); the store keeps everything else.
 */
export type BulkReportRowStatus =
  | "queued"
  | "identifying"
  | "identified"
  | "identify_failed"
  | "starting"
  | "started"
  | "published"
  | "start_failed";

export interface BulkReportRow {
  id: string;
  fileName: string;
  byteSize: number;
  status: BulkReportRowStatus;
  result: BulkReportIdentifyResult | null;
  /** Chosen candidate (client id) — pre-filled for sure matches. */
  clientId: number | null;
  roundNumber: number | null;
  confirmed: boolean;
  /** Round 1 with one report: use it as the starting point (Before = After). */
  startingPoint: boolean;
  sessionId: number | null;
  error: string | null;
  /**
   * Account-level reads of the created draft (from GET …/sessions/:id/reads). A draft is only
   * "ready to review" once they settle; null = not checked yet.
   */
  reads?: { ready: boolean; pending: boolean; failed: boolean; elapsedSec: number; checkedAt: number } | null;
}

interface ReportBulkState {
  rows: BulkReportRow[];
  /** The bulk window is open (closing only minimizes: work continues on any CRM page). */
  open: boolean;
  /** Row whose draft is open in the report wizard (review can run with the window minimized). */
  reviewRowId: string | null;
  /** "Review next" was used: after each Publish the next ready draft opens by itself. */
  queueMode: boolean;
  /** Bulk sounds on (the Profile notification mute also silences them). */
  soundOn: boolean;
}

const SOUND_KEY = "ofg.bulk_report_sound";
const readSound = () => {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
};

const initialState: ReportBulkState = { rows: [], open: false, reviewRowId: null, queueMode: false, soundOn: readSound() };

const errMsg = (e: any, fallback: string) => String(e?.response?.data?.error || e?.message || fallback);

export const identifyBulkReport = createAsyncThunk<
  BulkReportIdentifyResult,
  { rowId: string; file: File; clientId?: number | null; roundNumber?: number | null },
  { rejectValue: string }
>("reportBulk/identify", async ({ file, clientId, roundNumber }, { rejectWithValue }) => {
  const fd = new FormData();
  fd.append("pdf", file);
  if (clientId) fd.append("client_id", String(clientId));
  if (roundNumber) fd.append("round_number", String(roundNumber));
  try {
    const { data } = await api.post<BulkReportIdentifyResult>("/admin/report-wizard/bulk/identify", fd, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  } catch (e: any) {
    return rejectWithValue(errMsg(e, "Could not read this PDF"));
  }
});

/** Same route and options as the single-report wizard (Claude narrative on, Before = previous round). */
/** Read status of a created draft (the wizard can only preview once both reads settle). */
export const fetchBulkReads = createAsyncThunk<
  NonNullable<BulkReportRow["reads"]>,
  { rowId: string; sessionId: number },
  { rejectValue: string }
>("reportBulk/reads", async ({ sessionId }, { rejectWithValue }) => {
  try {
    const { data } = await api.get<{
      ready: boolean;
      reads?: Record<"before" | "after", { status: string; elapsedSec?: number | null }>;
    }>(`/admin/report-wizard/sessions/${sessionId}/reads`);
    const sides = Object.values(data.reads ?? {});
    const pending = sides.some((x) => x.status === "missing" || x.status === "queued" || x.status === "reading");
    const failed = sides.some((x) => x.status === "failed");
    const elapsedSec = Math.max(0, ...sides.map((x) => Number(x.elapsedSec) || 0));
    return { ready: !!data.ready, pending, failed, elapsedSec, checkedAt: Date.now() };
  } catch (e: any) {
    return rejectWithValue(errMsg(e, "Could not check the report reads"));
  }
});

export const startBulkReport = createAsyncThunk<
  { sessionId: number },
  {
    rowId: string;
    file: File;
    caseId: number;
    roundNumber: number;
    spanish: boolean;
    /** Round 2+: the published session whose PDF is the Before. */
    priorSessionId?: number | null;
    /** Round 1 pair: the enrollment report (staged first — Vercel body limit). */
    beforeFile?: File | null;
    /** Round 1 with one report. */
    startingPoint?: boolean;
    /** Catch-up: newest round of this client in the batch (earlier rounds publish silently). */
    catchUpUntil?: number | null;
  },
  { rejectValue: string }
>("reportBulk/start", async (args, { rejectWithValue }) => {
  const fd = new FormData();
  if (args.beforeFile) {
    try {
      const stage = new FormData();
      stage.append("pdf", args.beforeFile);
      const { data } = await api.post<{ staged_id: number }>(`/admin/cases/${args.caseId}/report-wizard/stage-pdf`, stage, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      fd.append("staged_before_id", String(data.staged_id));
    } catch (e: any) {
      return rejectWithValue(errMsg(e, "Could not upload the Before report"));
    }
  } else if (args.startingPoint) {
    fd.append("starting_point", "true");
  } else if (args.priorSessionId) {
    fd.append("reuse_before_session_id", String(args.priorSessionId));
  } else {
    return rejectWithValue("No Before report for this round");
  }
  fd.append("after_pdf", args.file);
  fd.append("round_number", String(args.roundNumber));
  if (args.catchUpUntil && args.catchUpUntil > args.roundNumber) fd.append("catch_up_until", String(args.catchUpUntil));
  fd.append("enhance_with_claude", "true");
  if (args.spanish) fd.append("spanish", "true");
  try {
    const { data } = await api.post<{ session: { id: number } | null }>(
      `/admin/cases/${args.caseId}/report-wizard/sessions`,
      fd,
      { headers: { "Content-Type": "multipart/form-data" }, timeout: 300_000 },
    );
    if (!data.session?.id) return rejectWithValue("The report was not created");
    return { sessionId: data.session.id };
  } catch (e: any) {
    return rejectWithValue(errMsg(e, "Could not start this report"));
  }
});

const patch = (state: ReportBulkState, id: string, p: Partial<BulkReportRow>) => {
  const row = state.rows.find((r) => r.id === id);
  if (row) Object.assign(row, p);
};

const reportBulkSlice = createSlice({
  name: "reportBulk",
  initialState,
  reducers: {
    addBulkReportRows(state, action: PayloadAction<Array<Pick<BulkReportRow, "id" | "fileName" | "byteSize">>>) {
      for (const r of action.payload) {
        state.rows.push({ ...r, status: "queued", result: null, clientId: null, roundNumber: null, confirmed: false, startingPoint: false, sessionId: null, error: null, reads: null });
      }
    },
    /** The draft started from this row was published from the bulk dialog. */
    markBulkReportPublished(state, action: PayloadAction<string>) {
      patch(state, action.payload, { status: "published" });
    },
    removeBulkReportRow(state, action: PayloadAction<string>) {
      state.rows = state.rows.filter((r) => r.id !== action.payload);
    },
    clearBulkReportRows(state) {
      state.rows = [];
      state.reviewRowId = null;
      state.queueMode = false;
    },
    setBulkReportOpen(state, action: PayloadAction<boolean>) {
      state.open = action.payload;
    },
    /** Open one draft in the wizard (queue = keep going with the next one after Publish). */
    openBulkReview(state, action: PayloadAction<{ rowId: string; queue?: boolean }>) {
      state.reviewRowId = action.payload.rowId;
      if (action.payload.queue !== undefined) state.queueMode = action.payload.queue;
    },
    closeBulkReview(state, action: PayloadAction<{ keepQueue: boolean }>) {
      state.reviewRowId = null;
      if (!action.payload.keepQueue) state.queueMode = false;
    },
    setBulkReportSound(state, action: PayloadAction<boolean>) {
      state.soundOn = action.payload;
      try {
        localStorage.setItem(SOUND_KEY, action.payload ? "on" : "off");
      } catch {
        /* private mode: per-session only */
      }
    },
    setBulkReportRowStatus(state, action: PayloadAction<{ id: string; status: BulkReportRowStatus; error?: string | null }>) {
      patch(state, action.payload.id, { status: action.payload.status, error: action.payload.error ?? null });
    },
    setBulkReportConfirmed(state, action: PayloadAction<{ id: string; confirmed: boolean }>) {
      patch(state, action.payload.id, { confirmed: action.payload.confirmed });
    },
    setBulkReportStartingPoint(state, action: PayloadAction<{ id: string; on: boolean }>) {
      patch(state, action.payload.id, { startingPoint: action.payload.on, confirmed: action.payload.on });
    },
    setBulkReportClient(state, action: PayloadAction<{ id: string; clientId: number }>) {
      const row = state.rows.find((r) => r.id === action.payload.id);
      const cand = row?.result?.candidates.find((c) => c.client_id === action.payload.clientId);
      if (row && cand) Object.assign(row, { clientId: cand.client_id, roundNumber: cand.round_number, confirmed: false });
    },
    /** Confirm the given rows in one click (the dialog passes the sure, startable ones). */
    confirmBulkReports(state, action: PayloadAction<string[]>) {
      const ids = new Set(action.payload);
      for (const r of state.rows) if (ids.has(r.id)) r.confirmed = true;
    },
  },
  extraReducers: (b) => {
    // Signing out ends the batch: the next person on this browser never sees (or creates) it.
    b.addCase(adminLogout.fulfilled, (s) => {
      s.rows = [];
      s.open = false;
      s.reviewRowId = null;
      s.queueMode = false;
    });
    b.addCase(identifyBulkReport.pending, (s, a) => patch(s, a.meta.arg.rowId, { status: "identifying", error: null }))
      .addCase(identifyBulkReport.fulfilled, (s, a) => {
        const best = a.payload.candidates[0] ?? null;
        // Pre-fill only a sure match, or the client staff picked; anything else waits for a choice.
        const pick = a.payload.sure || (a.meta.arg.clientId && best?.client_id === a.meta.arg.clientId) ? best : null;
        const prev = s.rows.find((r) => r.id === a.meta.arg.rowId);
        // A re-check (e.g. after the previous round was published) keeps staff's confirmation
        // when it is still the same client and round, so a catch-up continues on its own.
        const same = !!prev && !!pick && prev.clientId === pick.client_id && prev.roundNumber === pick.round_number;
        patch(s, a.meta.arg.rowId, {
          status: "identified",
          result: a.payload,
          clientId: pick?.client_id ?? null,
          roundNumber: pick?.round_number ?? null,
          confirmed: same ? prev!.confirmed : false,
          startingPoint: same ? prev!.startingPoint : false,
        });
      })
      .addCase(identifyBulkReport.rejected, (s, a) => patch(s, a.meta.arg.rowId, { status: "identify_failed", error: a.payload ?? "Error" }))
      .addCase(startBulkReport.pending, (s, a) => patch(s, a.meta.arg.rowId, { status: "starting", error: null }))
      .addCase(startBulkReport.fulfilled, (s, a) => patch(s, a.meta.arg.rowId, { status: "started", sessionId: a.payload.sessionId }))
      .addCase(fetchBulkReads.fulfilled, (s, a) => patch(s, a.meta.arg.rowId, { reads: a.payload }))
      // Can't check (network): never leave the draft stuck as "preparing" — let staff open it.
      .addCase(fetchBulkReads.rejected, (s, a) =>
        patch(s, a.meta.arg.rowId, { reads: { ready: true, pending: false, failed: false, elapsedSec: 0, checkedAt: Date.now() } }),
      )
      .addCase(startBulkReport.rejected, (s, a) => patch(s, a.meta.arg.rowId, { status: "start_failed", error: a.payload ?? "Error" }));
  },
});

export const {
  addBulkReportRows,
  removeBulkReportRow,
  markBulkReportPublished,
  clearBulkReportRows,
  setBulkReportOpen,
  openBulkReview,
  closeBulkReview,
  setBulkReportSound,
  setBulkReportRowStatus,
  setBulkReportConfirmed,
  setBulkReportClient,
  setBulkReportStartingPoint,
  confirmBulkReports,
} = reportBulkSlice.actions;
export default reportBulkSlice.reducer;
