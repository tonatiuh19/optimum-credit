import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFormik } from "formik";
import * as Yup from "yup";
import { Ban, Loader2, NotebookPen, PauseCircle, StickyNote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { useAppDispatch } from "@/store/hooks";
import {
  addAdminClientNote,
  fetchPanelClient,
} from "@/store/slices/adminSlice";
import { ClientHoldControls } from "@/components/admin/ClientHoldDialog";
import { cn } from "@/lib/utils";

const noteSchema = Yup.object({
  note: Yup.string().trim().required("required").max(1500, "tooLong"),
});

/** Newest-first lines from clients.admin_notes (one entry per line). */
function splitNotes(raw: unknown): string[] {
  return String(raw || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .reverse();
}

/**
 * Client file status (pause / block / resume with a reason) + append-only
 * staff notes. paused + blocked stop automations; blocked also locks portal.
 * Used in the pipeline client panel Overview tab.
 */
export function ClientStatusNotesCard({
  clientId,
  status,
  adminNotes,
}: {
  clientId: number;
  status: string;
  adminNotes: string | null | undefined;
}) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { toast } = useToast();
  const [showAll, setShowAll] = useState(false);
  const isPaused = status === "paused";
  const isBlocked = status === "blocked";
  const isHeld = isPaused || isBlocked;
  const notes = useMemo(() => splitNotes(adminNotes), [adminNotes]);
  const visibleNotes = showAll ? notes : notes.slice(0, 4);

  const fieldError = (code: string | undefined) =>
    code ? t(`adminPipeline.notesValidation.${code}`) : null;

  const noteForm = useFormik({
    initialValues: { note: "" },
    validationSchema: noteSchema,
    onSubmit: async (values, helpers) => {
      const res = await dispatch(
        addAdminClientNote({ id: clientId, note: values.note.trim() }),
      );
      if (!addAdminClientNote.fulfilled.match(res)) {
        toast({
          title: t("adminPipeline.noteSaveError"),
          description: String(res.payload || ""),
          variant: "destructive",
        });
        return;
      }
      helpers.resetForm();
      toast({ title: t("adminPipeline.noteSaved") });
      void dispatch(fetchPanelClient(clientId));
    },
  });

  return (
    <div
      className={cn(
        "rounded-xl p-4 space-y-3 transition-colors duration-300",
        isBlocked
          ? "bg-destructive/5 ring-1 ring-destructive/30"
          : isPaused
            ? "bg-secondary/60 ring-1 ring-border"
            : "bg-muted/40",
      )}
      data-testid="client-status-notes-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            {t("adminPipeline.statusNotesHeading")}
          </h3>
          {isHeld && (
            <Badge
              variant="outline"
              className={cn(
                "gap-1 text-[10px] animate-in fade-in zoom-in-95",
                isBlocked && "border-destructive/30 text-destructive",
              )}
            >
              {isBlocked ? (
                <Ban className="w-3 h-3" />
              ) : (
                <PauseCircle className="w-3 h-3" />
              )}
              {t(`adminPipeline.clientStatus.${status}`)}
            </Badge>
          )}
        </div>
        <ClientHoldControls
          clientId={clientId}
          status={status}
          onChanged={() => void dispatch(fetchPanelClient(clientId))}
        />
      </div>

      <form onSubmit={noteForm.handleSubmit} className="space-y-2">
        <Textarea
          {...noteForm.getFieldProps("note")}
          rows={2}
          placeholder={t("adminPipeline.notePlaceholder")}
          disabled={noteForm.isSubmitting}
          className="text-sm resize-none"
          data-testid="panel-note-input"
        />
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-destructive min-h-[1rem]">
            {noteForm.submitCount > 0 && fieldError(noteForm.errors.note)}
          </p>
          <Button
            type="submit"
            size="sm"
            className="h-8 px-2.5 text-xs gap-1.5"
            disabled={noteForm.isSubmitting || !noteForm.values.note.trim()}
            data-testid="panel-add-note"
          >
            {noteForm.isSubmitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <NotebookPen className="w-3.5 h-3.5" />
            )}
            {t("adminPipeline.addNote")}
          </Button>
        </div>
      </form>

      {notes.length === 0 ? (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <StickyNote className="w-3.5 h-3.5" />
          {t("adminPipeline.notesEmpty")}
        </p>
      ) : (
        <ul className="space-y-1.5">
          {visibleNotes.map((line, i) => (
            <li
              key={`${i}-${line.slice(0, 24)}`}
              className="text-xs leading-relaxed text-foreground bg-background/70 rounded-lg px-2.5 py-1.5 break-words animate-in fade-in slide-in-from-top-1"
            >
              {line}
            </li>
          ))}
          {notes.length > 4 && (
            <li>
              <button
                type="button"
                className="text-xs text-primary hover:underline"
                onClick={() => setShowAll((v) => !v)}
              >
                {showAll
                  ? t("adminPipeline.notesShowLess")
                  : t("adminPipeline.notesShowAll", { count: notes.length })}
              </button>
            </li>
          )}
        </ul>
      )}

    </div>
  );
}
