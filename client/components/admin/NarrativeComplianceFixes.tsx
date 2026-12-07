import { ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ReportNarrativeFix } from "@shared/api";

/** Fixes stored on a report wizard session's extraction_meta (empty when none / malformed). */
export function narrativeComplianceFixes(meta: unknown): ReportNarrativeFix[] {
  const list = (meta as { claude_narrative_fixes?: unknown } | null | undefined)?.claude_narrative_fixes;
  if (!Array.isArray(list)) return [];
  return list.filter(
    (f): f is ReportNarrativeFix =>
      !!f && typeof f === "object" && typeof (f as ReportNarrativeFix).before === "string" && typeof (f as ReportNarrativeFix).field === "string",
  );
}

/**
 * What the compliance guard changed in Claude's draft: the blocked phrase, the old line
 * (struck through) and the new one. Staff still review everything before publishing.
 */
export function NarrativeComplianceFixes({ fixes }: { fixes: ReportNarrativeFix[] }) {
  const { t } = useTranslation();
  if (!fixes.length) return null;
  return (
    <div
      className="rounded-lg border border-accent/40 bg-accent/10 px-3 py-2 text-[11px] leading-snug animate-in fade-in-0 slide-in-from-top-1 duration-200"
      data-testid="report-wizard-compliance-fixes"
    >
      <p className="flex items-center gap-1.5 font-semibold text-foreground">
        <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden />
        {t("reportWizard.complianceFixes.title", { count: fixes.length })}
      </p>
      <p className="mt-0.5 text-muted-foreground">{t("reportWizard.complianceFixes.body")}</p>
      <ul className="mt-2 max-h-56 space-y-1.5 overflow-y-auto">
        {fixes.map((f, i) => (
          <li key={`${f.field}-${i}`} className="rounded-md border border-border bg-background/70 p-2">
            <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
              <span className="font-mono">{f.field}</span>
              <span className="rounded-full bg-destructive/10 px-1.5 py-0.5 font-semibold text-destructive">
                {t("reportWizard.complianceFixes.reason", { phrase: f.reason })}
              </span>
            </div>
            <p className="mt-1 break-words text-muted-foreground line-through decoration-destructive/60">{f.before}</p>
            <p className="mt-0.5 break-words font-medium text-foreground">
              {f.after ?? <span className="italic text-muted-foreground">{t("reportWizard.complianceFixes.removed")}</span>}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
