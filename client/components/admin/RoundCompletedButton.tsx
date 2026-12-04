import { useState } from "react";
import { CalendarCheck2, Loader2 } from "lucide-react";
import { useFormik } from "formik";
import * as Yup from "yup";
import { useTranslation } from "react-i18next";
import type { RoundCompletedResult } from "@shared/api";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { useAppDispatch } from "@/store/hooks";
import { markRoundCompleted } from "@/store/slices/adminSlice";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { DestructiveConfirmDialog } from "@/components/admin/DestructiveConfirmDialog";

export const roundCompletedSchema = Yup.object({
  round: Yup.number().integer().min(1, "round").max(24, "round").required("round"),
  completedOn: Yup.string().matches(/^\d{4}-\d{2}-\d{2}$/, "date").required("date"),
});

const todayYmd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const fmt = (ymd?: string | null) => (ymd ? new Date(`${ymd}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—");

/**
 * "Round completed": staff record the day Simula finished a round. Preview shows the new round
 * end dates (+30 days each) and the board move before anything is saved. Silent — no messages.
 */
export function RoundCompletedButton({ clientId, currentStage, onApplied }: { clientId: number; currentStage?: string | null; onApplied: () => void }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<RoundCompletedResult["preview"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [applying, setApplying] = useState(false);

  const apply = async () => {
    setApplying(true);
    const v = formik.values;
    const res = await dispatch(markRoundCompleted({ clientId, round: Number(v.round), completedOn: v.completedOn, apply: true }));
    setApplying(false);
    setConfirmOpen(false);
    if (markRoundCompleted.rejected.match(res)) {
      setError(String(res.payload ?? t("roundCompleted.failed")));
      return;
    }
    toast({ title: t("roundCompleted.done", { round: v.round }) });
    setPreview(null);
    setOpen(false);
    onApplied();
  };
  const stageRound = Number(/^round_(\d+)$/.exec(String(currentStage || ""))?.[1] || 1);

  const formik = useFormik({
    initialValues: { round: stageRound, completedOn: todayYmd() },
    enableReinitialize: true,
    validationSchema: roundCompletedSchema,
    onSubmit: async (v) => {
      setError(null);
      // With a preview on screen, the save goes through the destructive confirmation first.
      if (preview) {
        setConfirmOpen(true);
        return;
      }
      const res = await dispatch(markRoundCompleted({ clientId, round: Number(v.round), completedOn: v.completedOn, apply: false }));
      if (markRoundCompleted.rejected.match(res)) {
        setError(String(res.payload ?? t("roundCompleted.failed")));
        return;
      }
      setPreview(res.payload.preview);
    },
  });

  return (
    <Popover
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) {
          setPreview(null);
          setError(null);
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" size="sm" variant="outline" className="gap-1.5" data-testid="round-completed-open">
          <CalendarCheck2 className="h-4 w-4" />
          {t("roundCompleted.button")}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-3">
        <form onSubmit={formik.handleSubmit} className="space-y-3">
          <div className="text-sm font-semibold">{t("roundCompleted.title")}</div>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs">
              <span className="font-medium">{t("roundCompleted.round")}</span>
              <select
                name="round"
                value={formik.values.round}
                onChange={(e) => {
                  setPreview(null);
                  void formik.setFieldValue("round", Number(e.target.value));
                }}
                className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm"
              >
                {Array.from({ length: 24 }, (_, i) => i + 1).map((r) => (
                  <option key={r} value={r}>
                    {t("roundCompleted.roundN", { n: r })}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-xs">
              <span className="font-medium">{t("roundCompleted.date")}</span>
              <input
                type="date"
                name="completedOn"
                value={formik.values.completedOn}
                onChange={(e) => {
                  setPreview(null);
                  void formik.setFieldValue("completedOn", e.target.value);
                }}
                className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm"
              />
            </label>
          </div>
          {(formik.errors.round || formik.errors.completedOn) && <p className="text-xs text-destructive">{t("roundCompleted.invalid")}</p>}
          {error && <p className="text-xs text-destructive">{error}</p>}

          {preview && (
            <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-xl border border-border bg-muted/40 p-2.5 text-xs animate-in fade-in-0 duration-200" data-testid="round-completed-preview">
              <div className="font-semibold">
                {t("roundCompleted.move", { from: preview.from_stage.replace("round_", "R"), to: preview.to_stage.replace("round_", "R") })}
              </div>
              {Object.keys(preview.schedule_after)
                .map((key) => Number(/round_(\d+)_date/.exec(key)?.[1]))
                .sort((a, b) => a - b)
                .map((k) => {
                const key = `round_${k}_date`;
                const changed = preview.schedule_before[key] !== preview.schedule_after[key];
                return (
                  <div key={k} className={cn("flex justify-between", changed ? "font-semibold text-foreground" : "text-muted-foreground")}>
                    <span>{t("roundCompleted.roundN", { n: k })}</span>
                    <span>
                      {changed && preview.schedule_before[key] ? <s className="mr-1 opacity-60">{fmt(preview.schedule_before[key])}</s> : null}
                      {fmt(preview.schedule_after[key])}
                    </span>
                  </div>
                );
              })}
              {preview.note && <p className="text-muted-foreground">{preview.note}</p>}
              <p className="text-muted-foreground">{t("roundCompleted.silent")}</p>
            </div>
          )}

          <Button type="submit" size="sm" className="w-full" disabled={formik.isSubmitting}>
            {formik.isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : preview ? t("roundCompleted.confirm") : t("roundCompleted.preview")}
          </Button>
        </form>
      </PopoverContent>
      {preview && (
        <DestructiveConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          busy={applying}
          title={t("roundCompleted.confirmTitle", { name: preview.name })}
          description={t("roundCompleted.confirmBody", { round: preview.round, date: fmt(preview.completed_on) })}
          consequences={[
            t("roundCompleted.confirmStage", { from: preview.from_stage.replace("round_", "R"), to: preview.to_stage.replace("round_", "R") }),
            t("roundCompleted.confirmDates"),
            t("roundImport.confirm.silent"),
          ]}
          confirmLabel={t("roundCompleted.confirm")}
          onConfirm={() => void apply()}
        />
      )}
    </Popover>
  );
}
