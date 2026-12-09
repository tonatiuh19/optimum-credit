import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "react-redux";
import { CheckCheck, ChevronDown, ClipboardCheck, FileStack, HelpCircle, Loader2, Minimize2, Plus, RefreshCw, ShieldCheck, Sparkles, Trash2, UploadCloud, UserSearch } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import type { RootState } from "@/store";
import {
  addBulkReportRows,
  clearBulkReportRows,
  closeBulkReview,
  openBulkReview,
  confirmBulkReports,
  identifyBulkReport,
  markBulkReportPublished,
  fetchBulkReads,
  removeBulkReportRow,
  setBulkReportClient,
  setBulkReportConfirmed,
  setBulkReportStartingPoint,
  startBulkReport,
  type BulkReportRow,
} from "@/store/slices/reportBulkSlice";
import { bulkBatchContext, bulkRowCandidate, bulkRowState, bulkRowsToStart } from "@/lib/bulkReportRow";
import { buildBulkGroups, bulkCurrentStep, bulkReviewProgress, bulkReviewQueue, bulkRowReasons } from "@/lib/bulkReportGroups";
import { runWithConcurrency } from "@/lib/runWithConcurrency";
import { VERCEL_SAFE_UPLOAD_MAX_BYTES } from "@/lib/uploadLimits";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import OfGReportWizard from "@/components/admin/OfgReportWizard";
import { BulkStepper, BulkTimelineLegend } from "@/components/admin/bulk-report/BulkStepper";
import { BulkClientCard } from "@/components/admin/bulk-report/BulkClientCard";
import { BulkFileRow } from "@/components/admin/bulk-report/BulkFileRow";

/**
 * Files per batch (Dec 2026: 25 = about 1.5 h of review, fits the largest real catch-up twice).
 * Vercel setting VITE_BULK_REPORT_MAX changes it without code (1–60).
 */
export const BULK_REPORT_MAX_FILES = (() => {
  const n = Number(import.meta.env.VITE_BULK_REPORT_MAX);
  return Number.isFinite(n) && n >= 1 && n <= 60 ? Math.floor(n) : 25;
})();
const MAX_FILES = BULK_REPORT_MAX_FILES;
/** Above this many files a short "keep this tab open" note shows (no blocking). */
const BIG_BATCH = 15;
/** Reading is light (text only); creating a draft runs the full read + Claude, so fewer at once. */
const IDENTIFY_LANES = 3;
const START_LANES = 2;
/** PDFs of the current batch (not serializable, so outside Redux). Survive moving around the CRM. */
const BULK_REPORT_FILES = new Map<string, File>();
/** Forget every PDF of the batch (sign-out, cleared batch). */
export function clearBulkReportFiles() {
  BULK_REPORT_FILES.clear();
}
/** After a Publish the next draft opens by itself only within this window (otherwise: toast). */
const QUEUE_AUTO_OPEN_MS = 20_000;

/**
 * Bulk upload of progress reports, as a 4-step guide:
 *  1 Upload — drop many After PDFs (any clients, any rounds).
 *  2 Check — files grouped by client with a round timeline; staff confirm each client once.
 *  3 Create drafts — every confirmed report becomes a normal draft (Before = previous round).
 *  4 Review & publish — a queue opens each draft in the usual wizard; after Publish the same
 *    client's next round (catch-up) is created automatically and joins the queue.
 * Nothing is sent to clients here: each report still goes through Approve & send.
 */
export function BulkReportUploadDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  // Closing never stops the work: it minimizes to the floating pill (BulkReportHost keeps this mounted).
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const store = useStore<RootState>();
  const { toast } = useToast();
  const rows = useAppSelector((s) => s.reportBulk.rows);
  const files = useRef(BULK_REPORT_FILES);
  const [dragging, setDragging] = useState(false);
  const [starting, setStarting] = useState(false);
  const reviewRowId = useAppSelector((s) => s.reportBulk.reviewRowId);
  const queueMode = useAppSelector((s) => s.reportBulk.queueMode);
  const review = rows.find((r) => r.id === reviewRowId) ?? null;
  const setReview = (row: BulkReportRow | null, queue?: boolean) =>
    dispatch(row ? openBulkReview({ rowId: row.id, queue }) : closeBulkReview({ keepQueue: true }));
  const [showHow, setShowHow] = useState(false);
  const inFlight = useRef(new Set<string>());

  const ctx = useMemo(() => bulkBatchContext(rows), [rows]);
  const step = useMemo(() => bulkCurrentStep(rows, ctx), [rows, ctx]);
  const { unassigned, groups } = useMemo(() => buildBulkGroups(rows, ctx), [rows, ctx]);
  const toStart = useMemo(() => bulkRowsToStart(rows, ctx), [rows, ctx]);
  const queue = useMemo(() => bulkReviewQueue(rows, ctx), [rows, ctx]);
  const progress = useMemo(() => bulkReviewProgress(rows, ctx), [rows, ctx]);
  const reading = rows.filter((r) => r.status === "queued" || r.status === "identifying").length;
  const creating = rows.filter((r) => r.status === "starting").length;
  const busy = reading > 0 || starting;
  // Warn on reload / closing the tab only when work would be lost (not for leftover blocked files).
  const pending = rows.some((r) => ["to_confirm", "confirmed", "waiting_prior", "needs_before", "starting", "reading", "duplicate"].includes(bulkRowState(r, ctx)));
  const sureIds = rows
    .filter((r) => {
      const c = bulkRowCandidate(r);
      const st = bulkRowState(r, ctx);
      return r.result?.sure && !r.confirmed && (st === "to_confirm" || st === "waiting_prior") && !!c;
    })
    .map((r) => r.id);

  // After a reload the PDFs are gone: rows not started yet cannot continue.
  useEffect(() => {
    if (!open) return;
    for (const r of rows) if (r.status !== "started" && r.status !== "published" && !files.current.has(r.id)) dispatch(removeBulkReportRow(r.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Closing / reloading the tab would lose the PDFs of rows not started yet.
  useEffect(() => {
    if (!busy && !pending) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy, pending]);

  // Review queue: after a Publish, open the next ready draft by itself.
  // (Only right after a Publish, or with the window open — never out of the blue over other work.)
  const lastPublishAt = useRef(0);
  useEffect(() => {
    if (!queueMode || review || !queue.length) return;
    if (open || Date.now() - lastPublishAt.current < QUEUE_AUTO_OPEN_MS) setReview(queue[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueMode, review, queue, open]);

  const identify = (ids: string[], clientId?: number, roundNumber?: number) =>
    runWithConcurrency(ids, IDENTIFY_LANES, async (id) => {
      const file = files.current.get(id);
      if (file) await dispatch(identifyBulkReport({ rowId: id, file, clientId, roundNumber }));
    });

  const addFiles = (list: FileList | File[] | null) => {
    if (!list) return;
    const incoming = Array.from(list);
    const room = MAX_FILES - rows.length;
    const pdfs = incoming.filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    const known = new Set(rows.map((r) => `${r.fileName}:${r.byteSize}`));
    const fresh = pdfs.filter((f) => !known.has(`${f.name}:${f.size}`));
    const tooBig = fresh.filter((f) => f.size > VERCEL_SAFE_UPLOAD_MAX_BYTES);
    const accepted = fresh.filter((f) => f.size <= VERCEL_SAFE_UPLOAD_MAX_BYTES).slice(0, Math.max(0, room));
    const skipped = incoming.length - accepted.length;
    if (skipped > 0) {
      toast({
        title: t("bulkReport.skippedTitle", { count: skipped }),
        description: [
          incoming.length - pdfs.length ? t("bulkReport.skippedNotPdf", { count: incoming.length - pdfs.length }) : null,
          pdfs.length - fresh.length ? t("bulkReport.skippedAlready", { count: pdfs.length - fresh.length }) : null,
          tooBig.length ? t("bulkReport.skippedTooBig", { names: tooBig.map((f) => f.name).join(", ") }) : null,
          fresh.length - tooBig.length > room ? t("bulkReport.skippedLimit", { max: MAX_FILES }) : null,
        ]
          .filter(Boolean)
          .join(" "),
      });
    }
    if (!accepted.length) return;
    const newRows = accepted.map((f) => {
      const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      files.current.set(id, f);
      return { id, fileName: f.name, byteSize: f.size };
    });
    dispatch(addBulkReportRows(newRows));
    void identify(newRows.map((r) => r.id));
  };

  /** Create drafts for the given rows (normal create route; Before = previous round / pair / starting point). */
  const startRows = async (input: BulkReportRow[]) => {
    // Never create the same draft twice (auto-create, catch-up and a manual retry can overlap).
    const batch = input.filter((r) => !inFlight.current.has(r.id));
    if (!batch.length) return 0;
    batch.forEach((r) => inFlight.current.add(r.id));
    const live = bulkBatchContext(store.getState().reportBulk.rows);
    const results = await runWithConcurrency(batch, START_LANES, async (row) => {
      const c = bulkRowCandidate(row);
      const file = files.current.get(row.id);
      const beforeId = live.pairs.get(row.id);
      const beforeFile = beforeId ? files.current.get(beforeId) ?? null : null;
      if (!c || !file || (beforeId && !beforeFile)) return false;
      const res = await dispatch(
        startBulkReport({
          rowId: row.id,
          file,
          caseId: c.case_id,
          roundNumber: c.round_number,
          spanish: c.preferred_language === "es",
          priorSessionId: c.prior_session_id,
          beforeFile,
          startingPoint: c.needs_before && !beforeFile && row.startingPoint,
          catchUpUntil: live.catchUpUntil.get(c.client_id) ?? null,
        }),
      );
      if (startBulkReport.fulfilled.match(res)) {
        // The file is in the CRM now; the enrollment Before of a Round 1 pair is no longer needed.
        if (beforeId) {
          files.current.delete(beforeId);
          dispatch(removeBulkReportRow(beforeId));
        }
        return true;
      }
      return false;
    });
    batch.forEach((r) => inFlight.current.delete(r.id));
    return results.filter(Boolean).length;
  };

  // Drafts being prepared: check their account reads (now, then every 20 s) so a draft only counts
  // as "ready to review" when the wizard can really preview it.
  const preparing = rows.filter((r) => r.status === "started" && r.sessionId && !(r.reads && (r.reads.ready || !r.reads.pending)));
  const preparingKey = preparing.map((r) => r.id).join(",");
  useEffect(() => {
    if (!preparingKey) return;
    const check = () =>
      void runWithConcurrency(
        store.getState().reportBulk.rows.filter((r) => preparingKey.split(",").includes(r.id) && r.status === "started" && r.sessionId),
        3,
        async (r) => {
          await dispatch(fetchBulkReads({ rowId: r.id, sessionId: r.sessionId! }));
        },
      );
    check();
    const timer = window.setInterval(check, 20_000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preparingKey]);

  // Drafts are created as soon as a report is confirmed (PDFs leave the browser sooner, so a reload
  // loses less). Re-runs whenever new confirmed reports become startable.
  useEffect(() => {
    if (!toStart.length || starting) return;
    void createDrafts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toStart.map((r) => r.id).join(","), starting]);

  const createDrafts = async () => {
    const batch = toStart;
    setStarting(true);
    const ok = await startRows(batch);
    setStarting(false);
    // Minimized meanwhile: the host's "ready to review" toast (with Review now) says it instead.
    if (!store.getState().reportBulk.open && ok === batch.length) return;
    toast({
      title: t("bulkReport.startedToast", { count: ok }),
      description: ok < batch.length ? t("bulkReport.startFailedToast", { count: batch.length - ok }) : t("bulkReport.startedHint"),
      variant: ok < batch.length ? "destructive" : undefined,
    });
  };

  /**
   * After a round is published: re-check that client's other files (the next round unlocks) and
   * create the drafts staff already confirmed, so a catch-up keeps going without new clicks.
   */
  const continueClient = async (clientId?: number) => {
    const all = store.getState().reportBulk.rows;
    const before = bulkBatchContext(all);
    const ids = all
      .filter((r) => {
        const st = bulkRowState(r, before);
        return ["blocked", "waiting_prior", "to_confirm", "confirmed"].includes(st) && (!clientId || bulkRowCandidate(r)?.client_id === clientId);
      })
      .map((r) => r.id);
    if (!ids.length) return;
    await runWithConcurrency(ids, IDENTIFY_LANES, async (id) => {
      const r = store.getState().reportBulk.rows.find((x) => x.id === id);
      const file = files.current.get(id);
      if (r && file) await dispatch(identifyBulkReport({ rowId: id, file, clientId: r.clientId ?? undefined }));
    });
    const after = store.getState().reportBulk.rows;
    const ready = bulkRowsToStart(after, bulkBatchContext(after)).filter((r) => !clientId || bulkRowCandidate(r)?.client_id === clientId);
    if (ready.length) await startRows(ready);
  };

  // Close = minimize (work keeps going on any CRM page; the pill brings it back).
  const close = (v: boolean) => onOpenChange(v);
  const finished = rows.length > 0 && rows.every((r) => r.status === "published") && !busy;
  const clearBatch = () => {
    dispatch(clearBulkReportRows());
    files.current.clear();
  };

  const rowProps = (row: BulkReportRow) => {
    const state = bulkRowState(row, ctx);
    return {
      row,
      state,
      reasons: bulkRowReasons(row, ctx, state),
      // Never lock the screen while drafts are created in the background (staff keep confirming
      // other clients); rows being created are busy on their own and the in-flight guard dedupes.
      locked: false,
      onToggleConfirm: () => dispatch(setBulkReportConfirmed({ id: row.id, confirmed: !row.confirmed })),
      onToggleStartingPoint: () => dispatch(setBulkReportStartingPoint({ id: row.id, on: !row.startingPoint })),
      onUseRound: (n: number) => void identify([row.id], row.clientId ?? undefined, n),
      onPickCandidate: (clientId: number) => dispatch(setBulkReportClient({ id: row.id, clientId })),
      onPickClient: (c: { id: number }) => void identify([row.id], c.id),
      onRetry: () => void identify([row.id], row.clientId ?? undefined),
      onRemove: () => {
        files.current.delete(row.id);
        dispatch(removeBulkReportRow(row.id));
      },
      onReview: () => setReview(row, false),
    };
  };

  const reviewCand = review ? bulkRowCandidate(review) : null;
  const pct = progress.total ? Math.round((progress.published / progress.total) * 100) : 0;

  return (
    <>
      <Dialog open={open} onOpenChange={close}>
        <DialogContent className="flex max-h-[94vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl">
          <DialogHeader className="space-y-3 border-b border-border px-4 pb-3 pt-5 sm:px-6">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10">
                <FileStack className="h-4 w-4 text-primary" aria-hidden />
              </span>
              <div className="min-w-0 flex-1">
                <DialogTitle>{t("bulkReport.title")}</DialogTitle>
                <DialogDescription className="mt-0.5 flex items-center gap-1.5 text-xs">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden />
                  {t("bulkReport.safeShort")}
                </DialogDescription>
              </div>
              {rows.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="mr-6 hidden gap-1.5 text-xs sm:inline-flex"
                  onClick={() => onOpenChange(false)}
                  title={t("bulkReport.minimizeHint")}
                  data-testid="bulk-minimize"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                  {t("bulkReport.minimize")}
                </Button>
              )}
            </div>
            <BulkStepper step={step} />
          </DialogHeader>

          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
            {/* Upload (big when empty, compact afterwards) */}
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                addFiles(e.dataTransfer.files);
              }}
              className={cn(
                "flex cursor-pointer items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-4 text-center transition-all duration-200",
                rows.length ? "flex-row py-3" : "flex-col py-10",
                dragging ? "scale-[1.01] border-primary bg-primary/5" : "border-border hover:border-primary/60 hover:bg-muted/40",
              )}
              data-testid="bulk-report-dropzone"
            >
              {rows.length ? <Plus className="h-4 w-4 text-primary" aria-hidden /> : <UploadCloud className="h-9 w-9 text-primary" aria-hidden />}
              <span className="flex flex-col">
                <span className="text-sm font-semibold">{rows.length ? t("bulkReport.addMore", { left: MAX_FILES - rows.length }) : t("bulkReport.drop", { max: MAX_FILES })}</span>
                {!rows.length && <span className="mt-1 text-xs text-muted-foreground">{t("bulkReport.dropHint")}</span>}
                {!rows.length && <span className="mt-1 text-[11px] text-muted-foreground">{t("bulkReport.limitHint", { max: MAX_FILES })}</span>}
              </span>
              <input
                type="file"
                multiple
                accept="application/pdf,.pdf"
                className="sr-only"
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = "";
                }}
                data-testid="bulk-report-input"
              />
            </label>

            <Collapsible open={showHow || !rows.length} onOpenChange={setShowHow}>
              {rows.length > 0 && (
                <CollapsibleTrigger className="flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">
                  <HelpCircle className="h-3.5 w-3.5" />
                  {t("bulkReport.how.title")}
                  <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", showHow && "rotate-180")} />
                </CollapsibleTrigger>
              )}
              <CollapsibleContent>
                <ul className="mt-2 grid gap-2 sm:grid-cols-2" data-testid="bulk-how">
                  {(["match", "order", "round1", "safe"] as const).map((k) => (
                    <li key={k} className="rounded-xl border border-border bg-card p-3 text-xs leading-relaxed">
                      <p className="font-semibold">{t(`bulkReport.how.${k}.title`)}</p>
                      <p className="mt-0.5 text-muted-foreground">{t(`bulkReport.how.${k}.body`)}</p>
                    </li>
                  ))}
                </ul>
              </CollapsibleContent>
            </Collapsible>

            {rows.length > BIG_BATCH && (
              <p className="flex items-start gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-2 text-xs leading-snug" data-testid="bulk-big-batch">
                <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
                {t("bulkReport.bigBatch", { count: rows.length })}
              </p>
            )}

            {reading > 0 && (
              <div className="space-y-1">
                <Progress value={rows.length ? ((rows.length - reading) / rows.length) * 100 : 0} className="h-1.5" />
                <p className="text-[11px] text-muted-foreground">{t("bulkReport.readingProgress", { done: rows.length - reading, total: rows.length })}</p>
              </div>
            )}

            {unassigned.length > 0 && (
              <section className="overflow-hidden rounded-2xl border border-primary/40 bg-card" data-testid="bulk-unassigned">
                <header className="flex items-center gap-2 border-b border-border bg-primary/5 px-3 py-2.5 sm:px-4">
                  <UserSearch className="h-4 w-4 text-primary" aria-hidden />
                  <p className="text-sm font-semibold">{t("bulkReport.unassigned.title", { count: unassigned.length })}</p>
                  <p className="hidden text-[11px] text-muted-foreground sm:block">{t("bulkReport.unassigned.hint")}</p>
                </header>
                <ul className="space-y-2 p-2.5 sm:p-3">
                  {unassigned.map((row) => (
                    <BulkFileRow key={row.id} showClient {...rowProps(row)} />
                  ))}
                </ul>
              </section>
            )}

            {groups.length > 0 && (
              <div className="space-y-3">
                <BulkTimelineLegend />
                {groups.map((g) => (
                  <BulkClientCard key={g.clientId} group={g} locked={false} onConfirmAll={(ids) => dispatch(confirmBulkReports(ids))}>
                    {g.rows.map((row) => (
                      <BulkFileRow key={row.id} {...rowProps(row)} />
                    ))}
                  </BulkClientCard>
                ))}
              </div>
            )}
          </div>

          {rows.length > 0 && (
            <footer className="space-y-2 border-t border-border bg-card px-4 py-3 sm:px-6">
              {(step === 4 || progress.published > 0) && (
                <div className="flex items-center gap-2" data-testid="bulk-review-progress">
                  <Progress value={pct} className="h-2 flex-1" />
                  <span className="whitespace-nowrap text-xs font-medium tabular-nums">{t("bulkReport.queue.progress", { done: progress.published, total: progress.total })}</span>
                </div>
              )}
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <p className="text-xs text-muted-foreground sm:mr-auto">
                  {creating > 0
                    ? t("bulkReport.queue.creating", { count: creating })
                    : step === 4
                      ? queue.length
                        ? t("bulkReport.queue.ready", { count: queue.length })
                        : t("bulkReport.queue.empty")
                      : t(`bulkReport.footer.step${step}`)}
                </p>
                {finished && (
                  <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={clearBatch} data-testid="bulk-clear">
                    <Trash2 className="h-4 w-4" />
                    {t("bulkReport.clearBatch")}
                  </Button>
                )}
                <Button type="button" variant="ghost" size="sm" className="gap-1.5" disabled={busy} onClick={() => void continueClient()} data-testid="bulk-report-recheck" title={t("bulkReport.recheckHint")}>
                  <RefreshCw className="h-4 w-4" />
                  {t("bulkReport.recheck")}
                </Button>
                {sureIds.length > 0 && (
                  <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={busy} onClick={() => dispatch(confirmBulkReports(sureIds))} data-testid="bulk-report-confirm-all">
                    <CheckCheck className="h-4 w-4" />
                    {t("bulkReport.confirmAllSure", { count: sureIds.length })}
                  </Button>
                )}
                {queue.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    className="gap-1.5 bg-accent text-accent-foreground hover:bg-accent/90"
                    onClick={() => setReview(queue[0], true)}
                    data-testid="bulk-review-next"
                  >
                    <ClipboardCheck className="h-4 w-4" />
                    {t("bulkReport.queue.next", { name: bulkRowCandidate(queue[0])?.name ?? "", round: bulkRowCandidate(queue[0])?.round_number ?? "" })}
                  </Button>
                )}
              </div>
            </footer>
          )}
        </DialogContent>
      </Dialog>

      {review && reviewCand && (
        <OfGReportWizard
          key={review.id}
          open
          onOpenChange={(v) => {
            if (v) return;
            // Closed without publishing: leave the queue (staff can press "Review next" again).
            dispatch(closeBulkReview({ keepQueue: false }));
          }}
          caseId={reviewCand.case_id}
          clientFirstName={reviewCand.name.split(" ")[0] || reviewCand.name}
          clientPreferredLanguage={reviewCand.preferred_language}
          suggestedRound={reviewCand.round_number}
          maxRounds={reviewCand.max_rounds}
          compareMode={reviewCand.compare_mode}
          initialSessionId={review.sessionId}
          onPublished={() => {
            const cid = reviewCand.client_id;
            lastPublishAt.current = Date.now();
            dispatch(markBulkReportPublished(review.id));
            setReview(null);
            // Last report of the batch: the host's "Bulk upload complete" toast says it instead.
            const left = store.getState().reportBulk.rows.some((r) => r.status !== "published" && !bulkBatchContext(store.getState().reportBulk.rows).beforeIds.has(r.id));
            if (left) toast({ title: t("bulkReport.queue.publishedToast", { name: reviewCand.name, round: reviewCand.round_number }), description: t("bulkReport.queue.publishedHint") });
            // The next round of this client unlocks: create its draft (if confirmed) so the queue continues.
            void continueClient(cid);
          }}
        />
      )}
    </>
  );
}
