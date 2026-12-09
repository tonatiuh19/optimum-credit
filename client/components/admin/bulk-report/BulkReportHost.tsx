import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { openBulkReview, setBulkReportOpen, setBulkReportSound } from "@/store/slices/reportBulkSlice";
import { bulkBatchContext, bulkRowCandidate, bulkRowState, BULK_PROBLEM_STATES } from "@/lib/bulkReportRow";
import { bulkPillSummary, bulkReviewQueue } from "@/lib/bulkReportGroups";
import { playBulkSound } from "@/lib/bulkReportSounds";
import { BULK_REPORT_UPLOAD_ENABLED } from "@/lib/featureFlags";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { BulkReportUploadDialog, clearBulkReportFiles } from "@/components/admin/bulk-report/BulkReportUploadDialog";
import { BulkReportPill } from "@/components/admin/bulk-report/BulkReportPill";

/**
 * Lives in the admin layout (every CRM page): keeps the bulk upload window, its background work and
 * the review wizard alive while staff do other things, shows the floating pill when minimized, and
 * turns progress into sounds + a "ready to review" toast.
 */
export function BulkReportHost({ sidebarWidth }: { sidebarWidth: number }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { toast } = useToast();
  const user = useAppSelector((s) => s.adminAuth.user);
  const { rows, open, soundOn, reviewRowId } = useAppSelector((s) => s.reportBulk);
  const ctx = useMemo(() => bulkBatchContext(rows), [rows]);
  const summary = useMemo(() => bulkPillSummary(rows, ctx), [rows, ctx]);
  const queue = useMemo(() => bulkReviewQueue(rows, ctx), [rows, ctx]);

  // Signed out (or batch cleared): drop the PDFs held in memory too.
  useEffect(() => {
    if (!user || !rows.length) clearBulkReportFiles();
  }, [user, rows.length]);

  // Progress → sounds and toasts (compared with the previous snapshot; nothing on first render).
  const prev = useRef<{ ready: Set<string>; published: number; problems: number; done: boolean } | null>(null);
  useEffect(() => {
    const states = rows.map((r) => [r, bulkRowState(r, ctx)] as const);
    const ready = new Set(states.filter(([, s]) => s === "started").map(([r]) => r.id));
    const published = states.filter(([, s]) => s === "published").length;
    const problems = states.filter(([, s]) => BULK_PROBLEM_STATES.has(s)).length;
    const done = summary.kind === "done";
    const p = prev.current;
    prev.current = { ready, published, problems, done };
    if (!p) return;
    const newlyReady = [...ready].filter((id) => !p.ready.has(id));
    if (done && !p.done) {
      playBulkSound("done", soundOn);
      toast({ title: t("bulkReport.toast.doneTitle", { count: published }), description: t("bulkReport.toast.doneBody") });
      return;
    }
    if (published > p.published) playBulkSound("published", soundOn);
    if (newlyReady.length) {
      playBulkSound("ready", soundOn);
      // Window minimized and nothing open in the wizard: tell staff without interrupting them.
      if (!open && !reviewRowId) {
        const row = rows.find((r) => r.id === newlyReady[0])!;
        const c = bulkRowCandidate(row);
        toast({
          title:
            newlyReady.length > 1
              ? t("bulkReport.toast.readyMany", { count: newlyReady.length })
              : t("bulkReport.toast.readyOne", { name: c?.name ?? "", round: c?.round_number ?? "" }),
          description: t("bulkReport.toast.readyBody"),
          action: (
            <ToastAction altText={t("bulkReport.pill.review")} onClick={() => dispatch(openBulkReview({ rowId: row.id, queue: true }))}>
              {t("bulkReport.pill.review")}
            </ToastAction>
          ),
        });
      }
    }
    if (problems > p.problems) playBulkSound("attention", soundOn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, ctx]);

  if (!BULK_REPORT_UPLOAD_ENABLED || !user || user.role === "affiliate" || user.role === "underwriter") return null;

  return (
    <>
      <BulkReportUploadDialog open={open} onOpenChange={(v) => dispatch(setBulkReportOpen(v))} />
      {!open && !reviewRowId && rows.length > 0 && (
        <BulkReportPill
          status={{
            kind: summary.kind,
            count: summary.count,
            published: summary.published,
            total: summary.total,
            lines: summary.lines.map((l) => ({ name: l.name === "—" ? t("bulkReport.pill.noClient") : l.name, text: t(`bulkReport.pill.line.${l.key}`, l.vars), tone: l.tone })),
          }}
          sidebarWidth={sidebarWidth}
          glow={summary.kind === "ready" && !reviewRowId}
          soundOn={soundOn}
          onOpen={() => dispatch(setBulkReportOpen(true))}
          onReviewNext={() => queue[0] && dispatch(openBulkReview({ rowId: queue[0].id, queue: true }))}
          onToggleSound={() => {
            const next = !soundOn;
            dispatch(setBulkReportSound(next));
            // Preview so staff hear what they turned on.
            if (next) playBulkSound("ready", true);
          }}
        />
      )}
    </>
  );
}
