import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";

/**
 * Last step before a change that overwrites data and cannot be undone from the UI. Lists what will
 * change, and the confirm button stays disabled until the person ticks "I understand".
 */
export function DestructiveConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  consequences,
  confirmLabel,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description: ReactNode;
  consequences: string[];
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const [understood, setUnderstood] = useState(false);
  useEffect(() => {
    if (!open) setUnderstood(false);
  }, [open]);
  return (
    <AlertDialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <AlertDialogContent className="border-destructive/40" data-testid="destructive-confirm">
        <AlertDialogHeader>
          <div className="mx-auto sm:mx-0 mb-1 flex h-11 w-11 items-center justify-center rounded-full bg-destructive/10">
            <AlertTriangle className="h-5 w-5 text-destructive" aria-hidden />
          </div>
          <AlertDialogTitle className="text-destructive">{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-3 text-sm text-foreground">
              <div>{description}</div>
              <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
                {consequences.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
              <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
                {t("destructiveConfirm.cannotUndo")}
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <label className="flex items-start gap-2 text-sm">
          <Checkbox checked={understood} onCheckedChange={(v) => setUnderstood(v === true)} data-testid="destructive-confirm-check" />
          <span>{t("destructiveConfirm.understand")}</span>
        </label>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>{t("destructiveConfirm.cancel")}</AlertDialogCancel>
          <Button type="button" variant="destructive" disabled={!understood || busy} onClick={onConfirm} data-testid="destructive-confirm-go">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
