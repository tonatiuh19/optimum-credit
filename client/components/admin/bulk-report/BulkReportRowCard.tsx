import { AlertTriangle, CheckCircle2, CircleDashed, Copy, ExternalLink, FileText, Flag, Hourglass, Link2, Loader2, RotateCcw, ShieldAlert, Sparkles, UserSearch, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { AdminClientListItem } from "@shared/api";
import type { BulkReportRow } from "@/store/slices/reportBulkSlice";
import { bulkRoundFix, bulkRowCandidate, type BulkRowState } from "@/lib/bulkReportRow";
import { Button } from "@/components/ui/button";
import { ClientSearchPicker } from "@/components/ui/client-search-picker";
import { cn } from "@/lib/utils";

const TONE: Record<BulkRowState, string> = {
  reading: "border-border bg-muted/40 text-muted-foreground",
  read_failed: "border-destructive/40 bg-destructive/10 text-destructive",
  needs_client: "border-primary/40 bg-primary/10 text-primary",
  incomplete: "border-destructive/40 bg-destructive/10 text-destructive",
  duplicate: "border-destructive/40 bg-destructive/10 text-destructive",
  blocked: "border-destructive/40 bg-destructive/10 text-destructive",
  waiting_prior: "border-border bg-muted text-muted-foreground",
  needs_before: "border-primary/40 bg-primary/10 text-primary",
  pair_unclear: "border-destructive/40 bg-destructive/10 text-destructive",
  paired_before: "border-accent/50 bg-accent/15 text-foreground",
  to_confirm: "border-primary/40 bg-primary/10 text-primary",
  confirmed: "border-accent/50 bg-accent/15 text-foreground",
  starting: "border-primary/40 bg-primary/10 text-primary",
  started: "border-accent/50 bg-accent/15 text-foreground",
  published: "border-accent/50 bg-accent text-accent-foreground",
  start_failed: "border-destructive/40 bg-destructive/10 text-destructive",
};

const ICON: Record<BulkRowState, typeof CheckCircle2> = {
  reading: Loader2,
  read_failed: AlertTriangle,
  needs_client: UserSearch,
  incomplete: ShieldAlert,
  duplicate: Copy,
  blocked: AlertTriangle,
  waiting_prior: Hourglass,
  needs_before: Flag,
  pair_unclear: AlertTriangle,
  paired_before: Link2,
  to_confirm: CircleDashed,
  confirmed: CheckCircle2,
  starting: Loader2,
  started: Sparkles,
  published: CheckCircle2,
  start_failed: AlertTriangle,
};

const fmtSize = (b: number) => (b >= 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const fmtDate = (ymd?: string | null) =>
  ymd ? new Date(`${ymd}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : null;

/**
 * One uploaded report in the bulk upload: what file it is, which client / round it matched and
 * why, and what staff must do next (confirm, pick a client, or fix the PDF).
 */
export function BulkReportRowCard({
  row,
  state,
  locked,
  sameClientTwice,
  pairedFileName,
  waitingFor,
  missingRound,
  onToggleConfirm,
  onToggleStartingPoint,
  onUseRound,
  onPickCandidate,
  onPickClient,
  onRetry,
  onRemove,
  onOpenReview,
}: {
  row: BulkReportRow;
  state: BulkRowState;
  /** Round 1 pair: the other file (Before for this row, or the After this row is the Before of). */
  pairedFileName: string | null;
  /** Catch-up: the earlier round (same client, this batch) that must be published first. */
  waitingFor: number | null;
  /** Catch-up with a hole: the round missing from this upload. */
  missingRound: number | null;
  onToggleStartingPoint: () => void;
  /** Re-check this file as another round (file name had the wrong round). */
  onUseRound: (round: number) => void;
  /** Starting is in progress: no edits. */
  locked: boolean;
  /** Another file in this batch matched the same client and round. */
  sameClientTwice: boolean;
  onToggleConfirm: () => void;
  onPickCandidate: (clientId: number) => void;
  onPickClient: (client: AdminClientListItem) => void;
  onRetry: () => void;
  onRemove: () => void;
  onOpenReview: () => void;
}) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);
  const cand = bulkRowCandidate(row);
  const r = row.result;
  const Icon = ICON[state];
  const others = (r?.candidates ?? []).filter((c) => c.client_id !== row.clientId);
  const canEdit = !locked && !["starting", "started", "published", "reading"].includes(state);
  const confirmable = ["to_confirm", "confirmed", "duplicate"].includes(state) && !sameClientTwice;

  return (
    <li
      className={cn(
        "group rounded-2xl border bg-card p-3 sm:p-4 shadow-sm transition-all duration-200 animate-in fade-in-0 slide-in-from-bottom-1",
        state === "confirmed" || state === "started" || state === "published" ? "border-accent/50" : "border-border",
      )}
      data-testid="bulk-report-row"
      data-state={state}
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-muted">
          <FileText className="h-4 w-4 text-muted-foreground" aria-hidden />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          {/* File line */}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="truncate text-sm font-semibold" title={row.fileName}>
              {row.fileName}
            </span>
            <span className="text-xs text-muted-foreground">
              {[fmtSize(row.byteSize), r?.file.pages ? t("bulkReport.pages", { count: r.file.pages }) : null, fmtDate(r?.file.report_date)]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <span className={cn("ml-auto inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold", TONE[state])}>
              <Icon className={cn("h-3 w-3", (state === "reading" || state === "starting") && "animate-spin")} aria-hidden />
              {t(`bulkReport.state.${state}`)}
            </span>
          </div>

          {/* Match */}
          {cand && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{cand.name}</span>
              <span className="rounded-md bg-primary px-1.5 py-0.5 text-[11px] font-bold text-primary-foreground">
                {t("bulkReport.roundN", { n: cand.round_number })}
              </span>
              <div className="flex items-center gap-1.5" title={t("bulkReport.confidence", { score: cand.score })}>
                <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
                  <div
                    className={cn("h-full rounded-full transition-all duration-500", cand.score >= 60 ? "bg-accent" : "bg-primary/60")}
                    style={{ width: `${cand.score}%` }}
                  />
                </div>
                <span className="text-[11px] tabular-nums text-muted-foreground">{cand.score}%</span>
              </div>
              {cand.reasons.map((k) => (
                <span key={k} className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-secondary-foreground">
                  {t(`bulkReport.reason.${k}`)}
                </span>
              ))}
            </div>
          )}

          {/* Why it cannot go / what to check */}
          {state === "incomplete" && r?.incomplete_reason && <Note tone="bad">{r.incomplete_reason}</Note>}
          {r?.duplicate && (
            <Note tone="bad">
              {t("bulkReport.duplicate", {
                name: r.duplicate.client_name ?? "—",
                round: r.duplicate.round_number ?? "?",
              })}
            </Note>
          )}
          {state === "waiting_prior" && waitingFor ? (
            <Note tone="info">
              {t("bulkReport.catchUp.waiting", { prev: waitingFor, round: cand?.round_number })} {t("bulkReport.catchUp.silent")}
            </Note>
          ) : missingRound ? (
            <Note tone="bad">{t("bulkReport.catchUp.missing", { missing: missingRound, round: cand?.round_number })}</Note>
          ) : (
            cand?.blocker && <Note tone="bad">{cand.blocker}</Note>
          )}
          {sameClientTwice && <Note tone="bad">{t("bulkReport.sameClientTwice")}</Note>}
          {state === "paired_before" && <Note tone="info">{t("bulkReport.round1.isBefore", { file: pairedFileName ?? "" })}</Note>}
          {cand?.needs_before && pairedFileName && state !== "paired_before" && (
            <Note tone="info">{t("bulkReport.round1.hasBefore", { file: pairedFileName })}</Note>
          )}
          {state === "pair_unclear" && <Note tone="bad">{t("bulkReport.round1.unclear")}</Note>}
          {state === "needs_before" && <Note tone="info">{t("bulkReport.round1.needsBefore")}</Note>}
          {cand?.needs_before && row.startingPoint && <Note tone="info">{t("bulkReport.round1.startingPointOn")}</Note>}
          {r?.picked_client_missing && <Note tone="bad">{t("bulkReport.pickedNoCase")}</Note>}
          {state === "needs_client" && !r?.picked_client_missing && (
            <Note tone="info">{r?.candidates.length ? t("bulkReport.notSure") : t("bulkReport.noMatch")}</Note>
          )}
          {row.error && <Note tone="bad">{row.error}</Note>}
          {cand?.warnings.filter((w) => state !== "waiting_prior" || !/^File name says Round/.test(w)).map((w) => (
            <Note key={w} tone="warn">
              {w}
            </Note>
          ))}

          {/* Suggestions + manual pick */}
          {canEdit && others.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground">{t(cand ? "bulkReport.orIsIt" : "bulkReport.isIt")}</span>
              {others.map((c) => (
                <button
                  key={c.client_id}
                  type="button"
                  onClick={() => onPickCandidate(c.client_id)}
                  className="rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium transition-colors hover:border-primary hover:bg-primary/5"
                >
                  {c.name} · {t("bulkReport.roundShort", { n: c.round_number })} · {c.score}%
                </button>
              ))}
            </div>
          )}
          {canEdit && (picking || state === "needs_client") && (
            <div className="max-w-sm animate-in fade-in-0 duration-150">
              <ClientSearchPicker
                value={null}
                excludeProspects
                placeholder={t("bulkReport.searchClient")}
                onChange={(c) => {
                  if (!c) return;
                  setPicking(false);
                  onPickClient(c);
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-border/60 pt-3">
        {canEdit && !picking && state !== "needs_client" && (
          <Button type="button" variant="ghost" size="sm" className="mr-auto gap-1.5 text-xs" onClick={() => setPicking(true)}>
            <UserSearch className="h-3.5 w-3.5" />
            {t("bulkReport.otherClient")}
          </Button>
        )}
        {canEdit && bulkRoundFix(row) && (
          <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={() => onUseRound(bulkRoundFix(row)!)} data-testid="bulk-report-use-round">
            {t("bulkReport.useRound", { n: bulkRoundFix(row) })}
          </Button>
        )}
        {(state === "read_failed" || state === "start_failed") && !locked && (
          <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={onRetry}>
            <RotateCcw className="h-3.5 w-3.5" />
            {t("bulkReport.retry")}
          </Button>
        )}
        {state !== "started" && state !== "published" && state !== "starting" && !locked && (
          <Button type="button" variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" onClick={onRemove} aria-label={t("bulkReport.remove")}>
            <X className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t("bulkReport.remove")}</span>
          </Button>
        )}
        {canEdit && cand?.needs_before && !pairedFileName && (state === "needs_before" || row.startingPoint) && (
          <Button
            type="button"
            size="sm"
            variant={row.startingPoint ? "secondary" : "outline"}
            className="gap-1.5"
            onClick={onToggleStartingPoint}
            data-testid="bulk-report-starting-point"
          >
            <Flag className="h-3.5 w-3.5" />
            {row.startingPoint ? t("bulkReport.round1.undoStartingPoint") : t("bulkReport.round1.useStartingPoint")}
          </Button>
        )}
        {confirmable && canEdit && (
          <Button
            type="button"
            size="sm"
            variant={row.confirmed ? "default" : "outline"}
            className={cn("gap-1.5 transition-all", row.confirmed && "bg-accent text-accent-foreground hover:bg-accent/90")}
            onClick={onToggleConfirm}
            data-testid="bulk-report-confirm"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {row.confirmed ? t("bulkReport.confirmed") : t("bulkReport.confirm")}
          </Button>
        )}
        {state === "started" && (
          <Button type="button" size="sm" className="gap-1.5" onClick={onOpenReview} data-testid="bulk-report-open-review">
            <ExternalLink className="h-3.5 w-3.5" />
            {t("bulkReport.openReview")}
          </Button>
        )}
      </div>
    </li>
  );
}

function Note({ tone, children }: { tone: "bad" | "warn" | "info"; children: React.ReactNode }) {
  return (
    <p
      className={cn(
        "rounded-lg px-2.5 py-1.5 text-xs leading-snug",
        tone === "bad" && "bg-destructive/10 text-destructive",
        tone === "warn" && "bg-muted text-foreground",
        tone === "info" && "bg-primary/5 text-primary",
      )}
    >
      {children}
    </p>
  );
}
