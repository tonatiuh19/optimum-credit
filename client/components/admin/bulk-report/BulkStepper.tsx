import { Check, ClipboardCheck, FileUp, ListChecks, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { BulkStep } from "@/lib/bulkReportGroups";
import type { BulkTimelineItem } from "@/lib/bulkReportGroups";
import { cn } from "@/lib/utils";

const STEPS: Array<{ n: BulkStep; icon: typeof FileUp; key: string }> = [
  { n: 1, icon: FileUp, key: "upload" },
  { n: 2, icon: ListChecks, key: "check" },
  { n: 3, icon: Sparkles, key: "create" },
  { n: 4, icon: ClipboardCheck, key: "review" },
];

/** The 4-step guide at the top of the bulk upload, with what to do now in plain words. */
export function BulkStepper({ step }: { step: BulkStep }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2" data-testid="bulk-stepper" data-step={step}>
      <ol className="grid grid-cols-4 gap-1.5">
        {STEPS.map(({ n, icon: Icon, key }) => {
          const done = n < step;
          const now = n === step;
          return (
            <li key={n} className="min-w-0">
              <div
                className={cn(
                  "flex items-center gap-1.5 rounded-xl border px-2 py-1.5 text-xs transition-all duration-300 sm:px-3 sm:py-2",
                  now && "border-primary bg-primary text-primary-foreground shadow-sm",
                  done && "border-accent/40 bg-accent/10 text-foreground",
                  !now && !done && "border-border bg-card text-muted-foreground",
                )}
              >
                <span
                  className={cn(
                    "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
                    now ? "bg-primary-foreground text-primary" : done ? "bg-accent text-accent-foreground" : "bg-muted",
                  )}
                >
                  {done ? <Check className="h-3 w-3" /> : n}
                </span>
                <Icon className="hidden h-3.5 w-3.5 shrink-0 sm:block" aria-hidden />
                <span className="truncate font-semibold">{t(`bulkReport.steps.${key}.title`)}</span>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="rounded-xl bg-muted/50 px-3 py-2 text-xs leading-relaxed text-foreground animate-in fade-in-0 duration-300" key={step}>
        {t(`bulkReport.steps.${STEPS[step - 1].key}.help`)}
      </p>
    </div>
  );
}

const DOT: Record<BulkTimelineItem["status"], string> = {
  in_crm: "border-border bg-muted text-muted-foreground",
  published: "border-accent bg-accent text-accent-foreground",
  draft: "border-accent/60 bg-accent/15 text-foreground",
  confirmed: "border-primary bg-primary text-primary-foreground",
  ready: "border-primary/50 bg-primary/10 text-primary",
  waiting: "border-dashed border-border bg-background text-muted-foreground",
  missing: "border-dashed border-destructive/60 bg-destructive/5 text-destructive",
  problem: "border-destructive bg-destructive/10 text-destructive",
  reading: "border-border bg-muted text-muted-foreground animate-pulse",
};

/** A client's rounds at a glance: R1–R3 in CRM → R4 ready → R5 waiting → R6 missing … */
export function BulkTimeline({ items }: { items: BulkTimelineItem[] }) {
  const { t } = useTranslation();
  return (
    <ol className="flex flex-wrap items-center gap-1" aria-label={t("bulkReport.timeline.label")} data-testid="bulk-timeline">
      {items.map((it, i) => (
        <li key={`${it.round}-${it.status}-${i}`} className="flex items-center gap-1">
          {i > 0 && <span className="h-px w-2 bg-border" aria-hidden />}
          <span
            className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors", DOT[it.status])}
            title={t(`bulkReport.timeline.${it.status}`)}
            data-status={it.status}
          >
            {it.label ?? `R${it.round}`}
            <span className="sr-only"> {t(`bulkReport.timeline.${it.status}`)}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Legend for the timeline colors (shown once above the client cards). */
export function BulkTimelineLegend() {
  const { t } = useTranslation();
  const keys: BulkTimelineItem["status"][] = ["in_crm", "ready", "confirmed", "waiting", "draft", "published", "missing", "problem"];
  return (
    <div className="flex flex-wrap gap-1.5 text-[10px] text-muted-foreground">
      {keys.map((k) => (
        <span key={k} className="inline-flex items-center gap-1">
          <span className={cn("h-2.5 w-2.5 rounded-full border", DOT[k])} aria-hidden />
          {t(`bulkReport.timeline.${k}`)}
        </span>
      ))}
    </div>
  );
}
