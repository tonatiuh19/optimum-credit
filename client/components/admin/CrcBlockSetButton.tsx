import { useState } from "react";
import { Loader2, ShieldAlert } from "lucide-react";
import { useFormik } from "formik";
import * as Yup from "yup";
import { useTranslation } from "react-i18next";
import type { CrcBlockReason } from "@shared/api";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { useAppDispatch } from "@/store/hooks";
import { setClientCrcBlock } from "@/store/slices/adminSlice";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export const CRC_BLOCK_REASON_OPTIONS: CrcBlockReason[] = ["invalid_login", "monitoring_error", "billing_lapsed", "new_report", "missing_documents"];

export const crcBlockSetSchema = Yup.object({
  reason: Yup.string().oneOf(CRC_BLOCK_REASON_OPTIONS, "required").required("required"),
  note: Yup.string().trim().max(500, "max"),
});

/** "Block in CRC" for the client panel: pick a reason (+ optional note). Reasons already open are disabled. */
export function CrcBlockSetButton({ clientId, openReasons }: { clientId: number; openReasons: CrcBlockReason[] }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const formik = useFormik({
    initialValues: { reason: "" as CrcBlockReason | "", note: "" },
    validationSchema: crcBlockSetSchema,
    onSubmit: async (values, helpers) => {
      const reason = values.reason as CrcBlockReason;
      const res = await dispatch(setClientCrcBlock({ clientId, reason, note: values.note.trim() }));
      if (setClientCrcBlock.fulfilled.match(res)) {
        toast({ title: t("clientBlock.set.done", { reason: t(`clientBlock.reasons.${reason}.label`) }) });
        helpers.resetForm();
        setOpen(false);
      } else {
        toast({ title: t("clientBlock.set.failed"), description: String(res.payload ?? ""), variant: "destructive" });
      }
    },
  });
  const available = CRC_BLOCK_REASON_OPTIONS.filter((r) => !openReasons.includes(r));
  if (!available.length) return null;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-full border border-dashed border-destructive/40 px-2.5 py-1 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/10"
          data-testid="crc-block-set"
        >
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden />
          {t("clientBlock.set.button")}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-3">
        <form onSubmit={formik.handleSubmit} className="space-y-2.5">
          <div className="text-sm font-semibold">{t("clientBlock.set.title")}</div>
          <div role="radiogroup" aria-label={t("clientBlock.set.reasonLabel")} className="grid gap-1">
            {CRC_BLOCK_REASON_OPTIONS.map((r) => {
              const taken = openReasons.includes(r);
              const active = formik.values.reason === r;
              return (
                <button
                  key={r}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={taken}
                  onClick={() => formik.setFieldValue("reason", r)}
                  className={cn(
                    "rounded-lg border px-2.5 py-1.5 text-left text-xs transition-colors disabled:opacity-40",
                    active ? "border-destructive bg-destructive/10 text-destructive" : "border-border hover:bg-muted",
                  )}
                >
                  <span className="font-semibold">{t(`clientBlock.reasons.${r}.label`)}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {taken ? t("clientBlock.set.alreadyOpen") : t(`clientBlock.reasons.${r}.hint`)}
                  </span>
                </button>
              );
            })}
          </div>
          {formik.submitCount > 0 && formik.errors.reason && <p className="text-xs text-destructive">{t("clientBlock.set.errors.reason")}</p>}
          <textarea
            name="note"
            rows={2}
            value={formik.values.note}
            onChange={formik.handleChange}
            placeholder={t("clientBlock.set.notePlaceholder")}
            aria-label={t("clientBlock.set.noteLabel")}
            className="w-full rounded-lg border border-input bg-background px-2.5 py-2 text-sm"
          />
          {formik.errors.note && <p className="text-xs text-destructive">{t("clientBlock.fix.errors.max")}</p>}
          <Button type="submit" size="sm" variant="destructive" className="w-full" disabled={formik.isSubmitting}>
            {formik.isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("clientBlock.set.confirm")}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
