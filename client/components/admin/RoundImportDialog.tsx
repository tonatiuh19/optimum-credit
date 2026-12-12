import { useState } from "react";
import { CheckCircle2, Download, FileUp, Loader2, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { RoundImportResult, RoundImportRow } from "@shared/api";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAppDispatch } from "@/store/hooks";
import { runClientRoundImport } from "@/store/slices/adminSlice";
import { useToast } from "@/hooks/use-toast";
import { downloadTextFile } from "@shared/bulkImport";
import { cn } from "@/lib/utils";
import { DestructiveConfirmDialog } from "@/components/admin/DestructiveConfirmDialog";

const TEMPLATE = "email,phone,round,start_date\njane@example.com,(562) 555-0100,3,07/15/2026\n";
const STATUS_ORDER: RoundImportRow["status"][] = ["change", "unmatched", "invalid", "skipped", "same"];

const stageLabel = (s?: string) => (s ? s.replace(/^round_(\d+)$/, "R$1").replace(/_/g, " ") : "—");

/**
 * Bulk-correct client rounds + round schedules from CRC: upload CSV → preview → apply.
 * Silent: never texts/emails clients or referrers and never sends calendar invites.
 */
export function RoundImportDialog({ open, onOpenChange, onApplied }: { open: boolean; onOpenChange: (v: boolean) => void; onApplied: () => void }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { toast } = useToast();
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<RoundImportResult | null>(null);
  const [busy, setBusy] = useState<"preview" | "apply" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const reset = () => {
    setCsv("");
    setFileName("");
    setPreview(null);
    setError(null);
  };

  const run = async (apply: boolean, text = csv) => {
    setBusy(apply ? "apply" : "preview");
    setError(null);
    const res = await dispatch(runClientRoundImport({ csv: text, apply }));
    setBusy(null);
    if (runClientRoundImport.rejected.match(res)) {
      setError(String(res.payload ?? t("roundImport.failed")));
      return;
    }
    const data = res.payload as RoundImportResult;
    if (apply) {
      setConfirmOpen(false);
      toast({ title: t("roundImport.appliedToast", { count: data.summary.applied }), description: data.summary.failed ? t("roundImport.failedRows", { count: data.summary.failed }) : undefined });
      onApplied();
      onOpenChange(false);
      reset();
    } else setPreview(data);
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    const text = await f.text();
    setFileName(f.name);
    setCsv(text);
    await run(false, text);
  };

  const rows = preview ? [...preview.rows].sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status)) : [];
  const chip = (k: keyof RoundImportResult["summary"], tone: string) =>
    preview ? (
      <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", tone)}>
        {t(`roundImport.summary.${k}`)} {preview.summary[k]}
      </span>
    ) : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) reset();
        onOpenChange(v);
      }}
    >
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("roundImport.title")}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{t("roundImport.intro")}</p>
          <div className="flex items-start gap-2 rounded-xl border border-accent/40 bg-accent/10 p-3 text-xs">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <span>{t("roundImport.silent")}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm font-medium hover:bg-muted">
              <FileUp className="h-4 w-4" aria-hidden />
              {fileName || t("roundImport.choose")}
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} data-testid="round-import-file" />
            </label>
            <Button type="button" variant="ghost" size="sm" onClick={() => downloadTextFile("ofg-round-import-template.csv", TEMPLATE)} className="gap-1.5">
              <Download className="h-3.5 w-3.5" />
              {t("roundImport.template")}
            </Button>
            {busy === "preview" && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}

          {preview && (
            <div className="space-y-3 animate-in fade-in-0 duration-200" data-testid="round-import-preview">
              <div className="flex flex-wrap gap-1.5">
                {chip("change", "bg-primary text-primary-foreground")}
                {chip("same", "bg-muted text-muted-foreground")}
                {chip("unmatched", "bg-destructive/10 text-destructive")}
                {chip("invalid", "bg-destructive/10 text-destructive")}
                {chip("skipped", "bg-secondary text-secondary-foreground")}
              </div>
              <p className="text-xs text-muted-foreground">{t("roundImport.interval", { days: preview.interval_days })}</p>
              <div className="max-h-[40vh] overflow-y-auto rounded-xl border border-border">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-muted text-left">
                    <tr>
                      <th className="px-2 py-1.5">#</th>
                      <th className="px-2 py-1.5">{t("roundImport.col.client")}</th>
                      <th className="px-2 py-1.5">{t("roundImport.col.change")}</th>
                      <th className="px-2 py-1.5">{t("roundImport.col.start")}</th>
                      <th className="px-2 py-1.5">{t("roundImport.col.next")}</th>
                      <th className="px-2 py-1.5">{t("roundImport.col.status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.line} className="border-t border-border/60">
                        <td className="px-2 py-1.5 text-muted-foreground">{r.line}</td>
                        <td className="px-2 py-1.5">{r.name || r.input.email || r.input.phone || "—"}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          {r.to_stage ? `${stageLabel(r.from_stage)} → ${stageLabel(r.to_stage)}` : "—"}
                        </td>
                        <td className="px-2 py-1.5 whitespace-nowrap">{r.start_date ?? "—"}</td>
                        <td className="px-2 py-1.5 whitespace-nowrap" data-testid={`round-import-next-${r.line}`}>
                          {r.next_round ? (
                            <span className={cn(r.next_round.round > 5 && "font-semibold text-primary")}>
                              {t("roundImport.nextRound", { round: r.next_round.round, date: r.next_round.date })}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td className="px-2 py-1.5">
                          <span className={cn("font-semibold", r.status === "change" ? "text-primary" : r.status === "same" ? "text-muted-foreground" : "text-destructive")}>
                            {t(`roundImport.summary.${r.status}`)}
                          </span>
                          {r.reason ? <span className="block text-muted-foreground">{r.reason}</span> : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Button
                type="button"
                className="w-full gap-1.5"
                disabled={!preview.summary.change || busy !== null}
                onClick={() => setConfirmOpen(true)}
                data-testid="round-import-apply"
              >
                {busy === "apply" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                {t("roundImport.apply", { count: preview.summary.change })}
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
      {preview && (
        <DestructiveConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          busy={busy === "apply"}
          title={t("roundImport.confirm.title", { count: preview.summary.change })}
          description={t("roundImport.confirm.body", { count: preview.summary.change })}
          consequences={[t("roundImport.confirm.stage"), t("roundImport.confirm.dates"), t("roundImport.confirm.silent")]}
          confirmLabel={t("roundImport.confirm.go", { count: preview.summary.change })}
          onConfirm={() => void run(true)}
        />
      )}
    </Dialog>
  );
}
