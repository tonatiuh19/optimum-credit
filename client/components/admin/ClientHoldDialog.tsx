import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFormik } from "formik";
import * as Yup from "yup";
import { Ban, Loader2, PauseCircle, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAppDispatch } from "@/store/hooks";
import { setAdminClientPaused } from "@/store/slices/adminSlice";
import { cn } from "@/lib/utils";

/** Hold statuses staff can apply: paused (automations off) or blocked (also locks portal). */
export type ClientHoldMode = "paused" | "blocked";

/** Quick reasons Lecca uses most (i18n keys under adminPipeline.pauseReasons). */
const PAUSE_REASON_KEYS = ["payment", "login", "monitoring"] as const;

export const clientHoldReasonSchema = Yup.object({
  reason: Yup.string().trim().required("required").max(1000, "tooLong"),
});

export function isClientHoldStatus(status: string | null | undefined): status is ClientHoldMode {
  return status === "paused" || status === "blocked";
}

/**
 * Reason dialog for pausing / blocking a client (reason required, saved to admin notes).
 * Shared by the pipeline panel, the client detail page and the Clients list row menu.
 */
export function ClientHoldDialog({
  clientId,
  clientName,
  mode,
  onClose,
  onApplied,
}: {
  clientId: number | null;
  /** Shown in the description so staff can confirm who they are holding (row menu). */
  clientName?: string;
  mode: ClientHoldMode | null;
  onClose: () => void;
  onApplied?: (status: string) => void;
}) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { toast } = useToast();
  const open = mode !== null && clientId !== null;
  const isBlock = mode === "blocked";

  const form = useFormik({
    initialValues: { reason: "" },
    validationSchema: clientHoldReasonSchema,
    onSubmit: async (values, helpers) => {
      if (!clientId || !mode) return;
      const res = await dispatch(
        setAdminClientPaused({
          id: clientId,
          paused: true,
          reason: values.reason.trim(),
          holdStatus: mode,
        }),
      );
      if (!setAdminClientPaused.fulfilled.match(res)) {
        toast({
          title: t("adminPipeline.pauseError"),
          description: String(res.payload || ""),
          variant: "destructive",
        });
        return;
      }
      helpers.resetForm();
      toast({
        title: isBlock ? t("adminPipeline.blockedToast") : t("adminPipeline.pausedToast"),
      });
      onApplied?.(res.payload.status);
      onClose();
    },
  });

  const fieldError = (code: string | undefined) =>
    code ? t(`adminPipeline.notesValidation.${code}`) : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          form.resetForm();
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-md" onClick={(e) => e.stopPropagation()}>
        <form onSubmit={form.handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {isBlock ? (
                <Ban className="w-4 h-4 text-destructive" />
              ) : (
                <PauseCircle className="w-4 h-4 text-primary" />
              )}
              {isBlock ? t("adminPipeline.blockDialogTitle") : t("adminPipeline.pauseDialogTitle")}
            </DialogTitle>
            <DialogDescription>
              {clientName && (
                <span className="block font-medium text-foreground mb-1" data-testid="hold-dialog-client-name">
                  {clientName}
                </span>
              )}
              {isBlock
                ? t("adminPipeline.blockDialogDescription")
                : t("adminPipeline.pauseDialogDescription")}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-1.5">
            {PAUSE_REASON_KEYS.map((key) => {
              const label = t(`adminPipeline.pauseReasons.${key}`);
              const active = form.values.reason === label;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => form.setFieldValue("reason", label)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs transition-all duration-200",
                    active
                      ? "border-primary bg-primary/10 text-primary scale-[1.02]"
                      : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <div className="space-y-1">
            <Textarea
              {...form.getFieldProps("reason")}
              rows={3}
              placeholder={t("adminPipeline.pauseReasonPlaceholder")}
              disabled={form.isSubmitting}
              className="text-sm resize-none"
              data-testid="panel-pause-reason"
            />
            <p className="text-xs text-destructive min-h-[1rem]">
              {form.submitCount > 0 && fieldError(form.errors.reason)}
            </p>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                form.resetForm();
                onClose();
              }}
              disabled={form.isSubmitting}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              variant={isBlock ? "destructive" : "default"}
              disabled={form.isSubmitting}
              data-testid="panel-confirm-pause"
            >
              {form.isSubmitting && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              {isBlock ? t("adminPipeline.blockConfirm") : t("adminPipeline.pauseConfirm")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Resume a paused / blocked client (server picks prospect / onboarding / active). */
export function useResumeClient() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { toast } = useToast();
  const [resumingId, setResumingId] = useState<number | null>(null);

  const resume = async (clientId: number, onApplied?: (status: string) => void) => {
    setResumingId(clientId);
    try {
      const res = await dispatch(setAdminClientPaused({ id: clientId, paused: false }));
      if (!setAdminClientPaused.fulfilled.match(res)) {
        toast({
          title: t("adminPipeline.pauseError"),
          description: String(res.payload || ""),
          variant: "destructive",
        });
        return;
      }
      toast({
        title: t("adminPipeline.resumedToast", {
          status: t(`adminPipeline.clientStatus.${res.payload.status}`, {
            defaultValue: res.payload.status,
          }),
        }),
      });
      onApplied?.(res.payload.status);
    } finally {
      setResumingId(null);
    }
  };

  return { resume, resumingId };
}

/**
 * Pause / Block / Resume button group + its reason dialog for one client.
 * Used in the pipeline panel status card and the client detail page header.
 */
export function ClientHoldControls({
  clientId,
  status,
  onChanged,
  className,
}: {
  clientId: number;
  status: string;
  onChanged?: (status: string) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<ClientHoldMode | null>(null);
  const { resume, resumingId } = useResumeClient();
  const isPaused = status === "paused";
  const isHeld = isClientHoldStatus(status);
  const resuming = resumingId === clientId;
  const blockBtnCls =
    "h-8 px-2.5 text-xs gap-1.5 text-destructive border-destructive/30 hover:bg-destructive/10";

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {isPaused && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={blockBtnCls}
          onClick={() => setMode("blocked")}
          data-testid="panel-block-client"
        >
          <Ban className="w-3.5 h-3.5" />
          {t("adminPipeline.blockClient")}
        </Button>
      )}
      {isHeld ? (
        <Button
          type="button"
          size="sm"
          className="h-8 px-2.5 text-xs gap-1.5"
          disabled={resuming}
          onClick={() => void resume(clientId, onChanged)}
          data-testid="panel-resume-client"
        >
          {resuming ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <PlayCircle className="w-3.5 h-3.5" />
          )}
          {t("adminPipeline.resumeClient")}
        </Button>
      ) : (
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 px-2.5 text-xs gap-1.5"
            disabled={status === "cancelled"}
            onClick={() => setMode("paused")}
            data-testid="panel-pause-client"
          >
            <PauseCircle className="w-3.5 h-3.5" />
            {t("adminPipeline.pauseClient")}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={blockBtnCls}
            disabled={status === "cancelled"}
            onClick={() => setMode("blocked")}
            data-testid="panel-block-client"
          >
            <Ban className="w-3.5 h-3.5" />
            {t("adminPipeline.blockClient")}
          </Button>
        </>
      )}
      <ClientHoldDialog
        clientId={clientId}
        mode={mode}
        onClose={() => setMode(null)}
        onApplied={onChanged}
      />
    </div>
  );
}
