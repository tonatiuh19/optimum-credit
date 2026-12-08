import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCheck, FileStack, Loader2, Play, RefreshCw, ShieldCheck, UploadCloud } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import {
  addBulkReportRows,
  clearBulkReportRows,
  confirmBulkReports,
  identifyBulkReport,
  removeBulkReportRow,
  markBulkReportPublished,
  setBulkReportClient,
  setBulkReportConfirmed,
  setBulkReportStartingPoint,
  startBulkReport,
  type BulkReportRow,
} from "@/store/slices/reportBulkSlice";
import { BULK_PROBLEM_STATES, bulkBatchContext, bulkRowCandidate, bulkRowCounts, bulkRowState, bulkRowsToStart } from "@/lib/bulkReportRow";
import { runWithConcurrency } from "@/lib/runWithConcurrency";
import { VERCEL_SAFE_UPLOAD_MAX_BYTES } from "@/lib/uploadLimits";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import OfGReportWizard from "@/components/admin/OfgReportWizard";
import { BulkReportRowCard } from "@/components/admin/bulk-report/BulkReportRowCard";

const MAX_FILES = 40;
/** PDFs of the current batch (not serializable, so outside Redux). */
const BULK_REPORT_FILES = new Map<string, File>();
/** Reading is light (text only); starting runs the full extract + Claude, so fewer at once. */
const IDENTIFY_LANES = 3;
const START_LANES = 2;

/**
 * Bulk report upload: drop 20–40 After PDFs, the CRM works out each one's client and round,
 * flags incomplete / duplicate / wrong-round files, staff confirm, and every confirmed report
 * is started as a normal draft (Before = previous round). Nothing is sent to clients here —
 * each report still goes through review and Approve & send.
 */
export function BulkReportUploadDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { toast } = useToast();
  const rows = useAppSelector((s) => s.reportBulk.rows);
  // Module-level: files survive moving around the CRM (a catch-up can take an hour of reviews);
  // only a full page reload drops them.
  const files = useRef(BULK_REPORT_FILES);
  const [dragging, setDragging] = useState(false);
  const [starting, setStarting] = useState(false);
  const [review, setReview] = useState<BulkReportRow | null>(null);

  const ctx = useMemo(() => bulkBatchContext(rows), [rows]);
  const counts = useMemo(() => bulkRowCounts(rows, ctx), [rows, ctx]);
  const toStart = useMemo(() => bulkRowsToStart(rows, ctx), [rows, ctx]);
  const twice = ctx.sameClientTwice;
  // Sure + startable (a Before source exists): round 2+ prior round, or a round 1 pair.
  const sureIds = rows
    .filter((r) => {
      const c = bulkRowCandidate(r);
      return r.result?.sure && bulkRowState(r, ctx) === "to_confirm" && !twice.has(r.clientId ?? -1) && (!!c?.prior_session_id || ctx.pairs.has(r.id));
    })
    .map((r) => r.id);
  const sureReady = sureIds.length;
  const pairName = (id: string) => {
    const other = ctx.pairs.get(id) ?? [...ctx.pairs.entries()].find(([, b]) => b === id)?.[0];
    return other ? rows.find((r) => r.id === other)?.fileName ?? null : null;
  };
  const problems = [...BULK_PROBLEM_STATES].reduce((n, k) => n + counts[k], 0);
  const reading = counts.reading;
  const readPct = rows.length ? Math.round(((rows.length - reading) / rows.length) * 100) : 0;
  const busy = reading > 0 || starting;

  const identify = (ids: string[], clientId?: number, roundNumber?: number) =>
    runWithConcurrency(ids, IDENTIFY_LANES, async (id) => {
      const file = files.current.get(id);
      if (file) await dispatch(identifyBulkReport({ rowId: id, file, clientId, roundNumber }));
    });

  // Files live in this component: after leaving the page and coming back, rows whose PDF is gone
  // cannot be started — drop them (started rows stay so their review links remain).
  useEffect(() => {
    if (!open) return;
    for (const r of rows) if (r.status !== "started" && r.status !== "published" && !files.current.has(r.id)) dispatch(removeBulkReportRow(r.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Reloading / closing the tab loses the PDFs of rows not started yet (and any work in progress).
  const pending = rows.some((r) => r.status !== "started" && r.status !== "published");
  useEffect(() => {
    if (!busy && !pending) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy, pending]);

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

  const startAll = async () => {
    const batch = toStart;
    if (!batch.length) return;
    setStarting(true);
    const results = await runWithConcurrency(batch, START_LANES, async (row) => {
      const c = bulkRowCandidate(row);
      const file = files.current.get(row.id);
      const beforeId = ctx.pairs.get(row.id);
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
          catchUpUntil: ctx.catchUpUntil.get(c.client_id) ?? null,
        }),
      );
      // The enrollment file of a Round 1 pair was used as Before: drop it from the list.
      if (startBulkReport.fulfilled.match(res) && beforeId) {
        files.current.delete(beforeId);
        dispatch(removeBulkReportRow(beforeId));
      }
      return startBulkReport.fulfilled.match(res);
    });
    setStarting(false);
    const ok = results.filter(Boolean).length;
    toast({
      title: t("bulkReport.startedToast", { count: ok }),
      description: ok < batch.length ? t("bulkReport.startFailedToast", { count: batch.length - ok }) : t("bulkReport.startedHint"),
      variant: ok < batch.length ? "destructive" : undefined,
    });
  };

  const close = (v: boolean) => {
    if (!v && busy) {
      toast({ title: t("bulkReport.waitTitle"), description: t("bulkReport.waitBody") });
      return;
    }
    if (!v && rows.every((r) => r.status === "started" || r.status === "published")) {
      dispatch(clearBulkReportRows());
      files.current.clear();
    }
    onOpenChange(v);
  };

  const reviewCand = review ? bulkRowCandidate(review) : null;

  /** Re-read rows that may have changed (a round was published): blocked / waiting / to confirm. */
  const recheck = (clientId?: number) => {
    const ids = rows
      .filter((r) => {
        const st = bulkRowState(r, ctx);
        const c = bulkRowCandidate(r);
        return (["blocked", "waiting_prior", "to_confirm"] as string[]).includes(st) && (!clientId || c?.client_id === clientId);
      })
      .map((r) => r.id);
    if (ids.length) void runWithConcurrency(ids, IDENTIFY_LANES, async (id) => {
      const r = rows.find((x) => x.id === id);
      const file = files.current.get(id);
      if (r && file) await dispatch(identifyBulkReport({ rowId: id, file, clientId: r.clientId ?? undefined }));
    });
  };
  const recheckable = counts.blocked + counts.waiting_prior;

  return (
    <>
      <Dialog open={open} onOpenChange={close}>
        <DialogContent className="flex max-h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
          <DialogHeader className="space-y-1 border-b border-border px-4 pb-3 pt-5 sm:px-6">
            <DialogTitle className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10">
                <FileStack className="h-4 w-4 text-primary" aria-hidden />
              </span>
              {t("bulkReport.title")}
            </DialogTitle>
            <DialogDescription>{t("bulkReport.intro")}</DialogDescription>
          </DialogHeader>

          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
            {/* Drop zone */}
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (!starting) addFiles(e.dataTransfer.files);
              }}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 text-center transition-all duration-200",
                rows.length ? "py-4" : "py-10",
                dragging ? "scale-[1.01] border-primary bg-primary/5" : "border-border hover:border-primary/60 hover:bg-muted/40",
                starting && "pointer-events-none opacity-60",
              )}
              data-testid="bulk-report-dropzone"
            >
              <UploadCloud className={cn("h-8 w-8 text-primary transition-transform", dragging && "-translate-y-1")} aria-hidden />
              <span className="text-sm font-semibold">{t("bulkReport.drop", { max: MAX_FILES })}</span>
              <span className="text-xs text-muted-foreground">{t("bulkReport.dropHint")}</span>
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

            <div className="flex items-start gap-2 rounded-xl border border-accent/40 bg-accent/10 p-3 text-xs">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>{t("bulkReport.safe")}</span>
            </div>

            {rows.length > 0 && (
              <>
                {/* Summary */}
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    <Chip tone="bg-muted text-foreground">{t("bulkReport.summary.files", { count: rows.length })}</Chip>
                    {counts.confirmed > 0 && <Chip tone="bg-accent/20 text-foreground">{t("bulkReport.summary.confirmed", { count: counts.confirmed })}</Chip>}
                    {counts.to_confirm > 0 && <Chip tone="bg-primary/10 text-primary">{t("bulkReport.summary.toConfirm", { count: counts.to_confirm })}</Chip>}
                    {counts.needs_client > 0 && <Chip tone="bg-primary/10 text-primary">{t("bulkReport.summary.needsClient", { count: counts.needs_client })}</Chip>}
                    {counts.waiting_prior > 0 && <Chip tone="bg-muted text-muted-foreground">{t("bulkReport.summary.waiting", { count: counts.waiting_prior })}</Chip>}
                    {counts.paired_before > 0 && <Chip tone="bg-accent/20 text-foreground">{t("bulkReport.summary.paired", { count: counts.paired_before })}</Chip>}
                    {problems > 0 && <Chip tone="bg-destructive/10 text-destructive">{t("bulkReport.summary.problems", { count: problems })}</Chip>}
                    {counts.published > 0 && <Chip tone="bg-accent text-accent-foreground">{t("bulkReport.summary.published", { count: counts.published })}</Chip>}
                    {counts.started > 0 && <Chip tone="bg-accent text-accent-foreground">{t("bulkReport.summary.started", { count: counts.started })}</Chip>}
                  </div>
                  {reading > 0 && (
                    <div className="space-y-1">
                      <Progress value={readPct} className="h-1.5" />
                      <p className="text-[11px] text-muted-foreground">{t("bulkReport.readingProgress", { done: rows.length - reading, total: rows.length })}</p>
                    </div>
                  )}
                </div>

                {/* Problems float to the top; everything else keeps upload order (no jumping on confirm). */}
                <ul className="space-y-2.5">
                  {[...rows]
                    .sort((a, b) => Number(!BULK_PROBLEM_STATES.has(bulkRowState(a, ctx))) - Number(!BULK_PROBLEM_STATES.has(bulkRowState(b, ctx))))
                    .map((row) => (
                      <BulkReportRowCard
                        key={row.id}
                        row={row}
                        state={bulkRowState(row, ctx)}
                        pairedFileName={pairName(row.id)}
                        waitingFor={ctx.waiting.get(row.id) ?? null}
                        missingRound={ctx.missingRound.get(row.id) ?? null}
                        locked={starting}
                        sameClientTwice={!!row.clientId && twice.has(row.clientId) && row.status !== "started" && !bulkRowCandidate(row)?.needs_before}
                        onToggleConfirm={() => dispatch(setBulkReportConfirmed({ id: row.id, confirmed: !row.confirmed }))}
                        onToggleStartingPoint={() => dispatch(setBulkReportStartingPoint({ id: row.id, on: !row.startingPoint }))}
                        onPickCandidate={(clientId) => dispatch(setBulkReportClient({ id: row.id, clientId }))}
                        onPickClient={(c) => void identify([row.id], c.id)}
                        onUseRound={(n) => void identify([row.id], row.clientId ?? undefined, n)}
                        onRetry={() => void identify([row.id], row.clientId ?? undefined)}
                        onRemove={() => {
                          files.current.delete(row.id);
                          dispatch(removeBulkReportRow(row.id));
                        }}
                        onOpenReview={() => setReview(row)}
                      />
                    ))}
                </ul>
              </>
            )}
          </div>

          {rows.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:px-6">
              <p className="text-xs text-muted-foreground sm:mr-auto">{t("bulkReport.footerHint")}</p>
              {recheckable > 0 && (
                <Button type="button" variant="ghost" size="sm" className="gap-1.5" disabled={busy} onClick={() => recheck()} data-testid="bulk-report-recheck">
                  <RefreshCw className="h-4 w-4" />
                  {t("bulkReport.recheck")}
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                disabled={!sureReady || busy}
                onClick={() => dispatch(confirmBulkReports(sureIds))}
                data-testid="bulk-report-confirm-all"
              >
                <CheckCheck className="h-4 w-4" />
                {t("bulkReport.confirmAllSure", { count: sureReady })}
              </Button>
              <Button type="button" size="sm" className="gap-1.5" disabled={!toStart.length || busy} onClick={() => void startAll()} data-testid="bulk-report-start">
                {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                {starting ? t("bulkReport.starting") : t("bulkReport.start", { count: toStart.length })}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {review && reviewCand && (
        <OfGReportWizard
          open
          onOpenChange={(v) => !v && setReview(null)}
          caseId={reviewCand.case_id}
          clientFirstName={reviewCand.name.split(" ")[0] || reviewCand.name}
          clientPreferredLanguage={reviewCand.preferred_language}
          suggestedRound={reviewCand.round_number}
          maxRounds={reviewCand.max_rounds}
          compareMode={reviewCand.compare_mode}
          initialSessionId={review.sessionId}
          onPublished={() => {
            // Publishing a round unlocks the next one of a catch-up: re-check that client's rows.
            const cid = reviewCand.client_id;
            dispatch(markBulkReportPublished(review.id));
            setReview(null);
            recheck(cid);
          }}
        />
      )}
    </>
  );
}


function Chip({ tone, children }: { tone: string; children: React.ReactNode }) {
  return <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold transition-all", tone)}>{children}</span>;
}
