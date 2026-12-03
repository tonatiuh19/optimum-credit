import { useState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { useFormik } from "formik";
import * as Yup from "yup";
import { useTranslation } from "react-i18next";
import type { CrcBlockReason } from "@shared/api";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { useAppDispatch } from "@/store/hooks";
import { markClientCrcBlockFixed } from "@/store/slices/adminSlice";
import { useToast } from "@/hooks/use-toast";

export const crcBlockFixSchema = Yup.object({
  note: Yup.string().trim().min(3, "min").max(500, "max").required("required"),
});

/** "Mark fixed" for one CRC block: a short note of what was done is required (kept as history). */
export function CrcBlockFixButton({ clientId, blockId, reason }: { clientId: number; blockId: number; reason: CrcBlockReason }) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const formik = useFormik({
    initialValues: { note: "" },
    validationSchema: crcBlockFixSchema,
    onSubmit: async (values, helpers) => {
      const res = await dispatch(markClientCrcBlockFixed({ clientId, blockId, note: values.note.trim() }));
      if (markClientCrcBlockFixed.fulfilled.match(res)) {
        toast({ title: t("clientBlock.fix.done", { reason: t(`clientBlock.reasons.${reason}.label`) }) });
        helpers.resetForm();
        setOpen(false);
      } else {
        toast({ title: t("clientBlock.fix.failed"), description: String(res.payload ?? ""), variant: "destructive" });
      }
    },
  });
  const err = formik.touched.note && formik.errors.note;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[10px] font-semibold text-muted-foreground transition-colors hover:border-accent hover:text-foreground"
          data-testid={`crc-block-fix-${blockId}`}
        >
          <CheckCircle2 className="h-3 w-3" aria-hidden />
          {t("clientBlock.fix.button")}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-3">
        <form onSubmit={formik.handleSubmit} className="space-y-2">
          <div className="text-sm font-semibold">{t("clientBlock.fix.title", { reason: t(`clientBlock.reasons.${reason}.label`) })}</div>
          <textarea
            name="note"
            rows={3}
            value={formik.values.note}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
            placeholder={t("clientBlock.fix.placeholder")}
            aria-label={t("clientBlock.fix.noteLabel")}
            className="w-full rounded-lg border border-input bg-background px-2.5 py-2 text-sm"
          />
          {err && <p className="text-xs text-destructive">{t(`clientBlock.fix.errors.${formik.errors.note}`)}</p>}
          <p className="text-[11px] text-muted-foreground">{t("clientBlock.fix.hint")}</p>
          <Button type="submit" size="sm" className="w-full" disabled={formik.isSubmitting}>
            {formik.isSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : t("clientBlock.fix.confirm")}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
