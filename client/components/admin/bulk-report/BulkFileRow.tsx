import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CircleDashed,
  ClipboardCheck,
  Copy,
  FileText,
  Flag,
  Hourglass,
  Info,
  Link2,
  Loader2,
  RotateCcw,
  ShieldAlert,
  UserSearch,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AdminClientListItem } from "@shared/api";
import type { BulkReportRow } from "@/store/slices/reportBulkSlice";
import { bulkRoundFix, bulkRowCandidate, type BulkRowState } from "@/lib/bulkReportRow";
import type { BulkReason } from "@/lib/bulkReportGroups";
import { Button } from "@/components/ui/button";
import { ClientSearchPicker } from "@/components/ui/client-search-picker";
import { cn } from "@/lib/utils";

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
  lone_before: Link2,
  paired_before: Link2,
  to_confirm: CircleDashed,
  confirmed: CheckCircle2,
  starting: Loader2,
  preparing: Loader2,
  started: ClipboardCheck,
  published: CheckCircle2,
  start_failed: AlertTriangle,
};

const TONE: Record<BulkRowState, string> = {
  reading: "bg-muted text-muted-foreground",
  read_failed: "bg-destructive/10 text-destructive",
  needs_client: "bg-primary/10 text-primary",
  incomplete: "bg-destructive/10 text-destructive",
  duplicate: "bg-destructive/10 text-destructive",
  blocked: "bg-destructive/10 text-destructive",
  waiting_prior: "bg-muted text-muted-foreground",
  needs_before: "bg-primary/10 text-primary",
  pair_unclear: "bg-destructive/10 text-destructive",
  lone_before: "bg-primary/10 text-primary",
  paired_before: "bg-accent/15 text-foreground",
  to_confirm: "bg-primary/10 text-primary",
  confirmed: "bg-primary text-primary-foreground",
  starting: "bg-primary/10 text-primary",
  preparing: "bg-primary/10 text-primary",
  started: "bg-accent/15 text-foreground",
  published: "bg-accent text-accent-foreground",
  start_failed: "bg-destructive/10 text-destructive",
};

const NOTE: Record<BulkReason["tone"], string> = {
  bad: "bg-destructive/10 text-destructive",
  warn: "bg-muted text-foreground",
  info: "bg-primary/5 text-primary",
  ok: "bg-accent/10 text-foreground",
};

const fmtSize = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const fmtDate = (ymd?: string | null) =>
  ymd ? new Date(`${ymd}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : null;

/**
 * One file inside a client card (or in "Needs a client"): round, file, what happens next and why,
 * in plain words, plus the one action that fixes it.
 */
export function BulkFileRow({
  row,
  state,
  reasons,
  locked,
  showClient,
  onToggleConfirm,
  onToggleStartingPoint,
  onUseRound,
  onPickCandidate,
  onPickClient,
  onRetry,
  onRemove,
  onReview,
}: {
  row: BulkReportRow;
  state: BulkRowState;
  reasons: BulkReason[];
  locked: boolean;
  /** Show the matched client name (only in the "Needs a client" list). */
  showClient?: boolean;
  onToggleConfirm: () => void;
  onToggleStartingPoint: () => void;
  onUseRound: (round: number) => void;
  onPickCandidate: (clientId: number) => void;
  onPickClient: (client: AdminClientListItem) => void;
  onRetry: () => void;
  onRemove: () => void;
  onReview: () => void;
}) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);
  const cand = bulkRowCandidate(row);
  const r = row.result;
  const Icon = ICON[state];
  const busy = state === "reading" || state === "starting" || state === "preparing";
  const canEdit = !locked && !busy && state !== "started" && state !== "published";
  // (a draft being prepared can't be edited either: it already exists in the CRM)
  const fix = bulkRoundFix(row);
  const others = (r?.candidates ?? []).filter((c) => c.client_id !== row.clientId);
  const confirmable = ["to_confirm", "confirmed", "duplicate", "waiting_prior"].includes(state);

  return (
    <li
      className={cn(
        "rounded-xl border bg-card p-2.5 transition-all duration-200 animate-in fade-in-0 sm:p-3",
        state === "published" || state === "started" || row.confirmed ? "border-accent/40" : "border-border",
      )}
      data-testid="bulk-file-row"
      data-state={state}
    >
      <div className="flex flex-wrap items-center gap-2">
        {cand && !showClient && (
          <span className="rounded-md bg-primary px-1.5 py-0.5 text-[11px] font-bold text-primary-foreground">
            {/* The enrollment report is Round 1's Before, never a round of its own. */}
            {state === "paired_before" || state === "lone_before" || r?.file.is_before ? t("bulkReport.beforeChip") : `R${cand.round_number}`}
          </span>
        )}
        <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-sm font-medium" title={row.fileName}>
          {showClient && cand ? `${cand.name} · ` : ""}
          {row.fileName}
        </span>
        <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold", TONE[state])}>
          <Icon className={cn("h-3 w-3", busy && "animate-spin")} aria-hidden />
          {row.confirmed && state === "waiting_prior" ? t("bulkReport.state.confirmedWaiting") : t(`bulkReport.state.${state}`)}
        </span>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        {[fmtSize(row.byteSize), r?.file.pages ? t("bulkReport.pages", { count: r.file.pages }) : null, fmtDate(r?.file.report_date)]
          .filter(Boolean)
          .join(" · ")}
        {cand && cand.score < 100 && !showClient ? ` · ${t("bulkReport.matchedBy", { reasons: cand.reasons.map((k) => t(`bulkReport.reason.${k}`)).join(", ") })}` : ""}
      </p>

      {reasons.length > 0 && (
        <ul className="mt-2 space-y-1">
          {reasons.map((x, i) => (
            <li key={`${x.key}-${i}`} className={cn("flex items-start gap-1.5 rounded-lg px-2 py-1.5 text-xs leading-snug", NOTE[x.tone])}>
              <Info className="mt-0.5 h-3 w-3 shrink-0 opacity-70" aria-hidden />
              <span>{t(`bulkReport.why.${x.key}`, x.vars)}</span>
            </li>
          ))}
        </ul>
      )}

      {canEdit && others.length > 0 && (state === "needs_client" || picking) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-muted-foreground">{t("bulkReport.isIt")}</span>
          {others.map((c) => (
            <button
              key={c.client_id}
              type="button"
              onClick={() => onPickCandidate(c.client_id)}
              className="rounded-full border border-border bg-background px-2.5 py-1 text-xs font-medium transition-colors hover:border-primary hover:bg-primary/5"
            >
              {c.name} · R{c.round_number}
            </button>
          ))}
        </div>
      )}
      {canEdit && (picking || state === "needs_client") && (
        <div className="mt-2 max-w-sm">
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

      <div className="mt-2 flex flex-wrap items-center justify-end gap-1.5">
        {canEdit && state !== "needs_client" && !picking && (
          <Button type="button" variant="ghost" size="sm" className="mr-auto h-7 gap-1 px-2 text-xs" onClick={() => setPicking(true)}>
            <UserSearch className="h-3.5 w-3.5" />
            {t("bulkReport.otherClient")}
          </Button>
        )}
        {canEdit && fix && (
          <Button type="button" variant="outline" size="sm" className="h-7 text-xs" onClick={() => onUseRound(fix)} data-testid="bulk-report-use-round">
            {t("bulkReport.useRound", { n: fix })}
          </Button>
        )}
        {canEdit && cand?.needs_before && (state === "needs_before" || row.startingPoint) && (
          <Button type="button" variant={row.startingPoint ? "secondary" : "outline"} size="sm" className="h-7 gap-1 text-xs" onClick={onToggleStartingPoint} data-testid="bulk-report-starting-point">
            <Flag className="h-3.5 w-3.5" />
            {row.startingPoint ? t("bulkReport.round1.undoStartingPoint") : t("bulkReport.round1.useStartingPoint")}
          </Button>
        )}
        {(state === "read_failed" || state === "start_failed") && !locked && (
          <Button type="button" variant="outline" size="sm" className="h-7 gap-1 text-xs" onClick={onRetry}>
            <RotateCcw className="h-3.5 w-3.5" />
            {t("bulkReport.retry")}
          </Button>
        )}
        {canEdit && (
          <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs text-muted-foreground" onClick={onRemove} aria-label={t("bulkReport.remove")}>
            <X className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t("bulkReport.remove")}</span>
          </Button>
        )}
        {canEdit && confirmable && (
          <Button
            type="button"
            size="sm"
            variant={row.confirmed ? "default" : "outline"}
            className={cn("h-7 gap-1 text-xs", row.confirmed && "bg-accent text-accent-foreground hover:bg-accent/90")}
            onClick={onToggleConfirm}
            data-testid="bulk-report-confirm"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            {row.confirmed ? t("bulkReport.confirmed") : t("bulkReport.confirm")}
          </Button>
        )}
        {state === "started" && (
          <Button type="button" size="sm" className="h-7 gap-1 text-xs" onClick={onReview} data-testid="bulk-report-open-review">
            <ClipboardCheck className="h-3.5 w-3.5" />
            {t("bulkReport.review")}
          </Button>
        )}
      </div>
    </li>
  );
}
