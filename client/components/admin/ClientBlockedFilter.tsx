import { Hourglass, ShieldAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ClientBlockedCounts, CrcBlockReason } from "@shared/api";
import { cn } from "@/lib/utils";

const REASONS: CrcBlockReason[] = ["invalid_login", "monitoring_error", "billing_lapsed", "new_report", "missing_documents"];

export type ClientBlockedValue = null | "any" | "stalled" | CrcBlockReason;

/**
 * Clients page "Blocked in CRC" view (work flags, NOT the portal lock — that is clients.status = 'blocked'): All | Blocked (count). When on, chips narrow it to one CRC reason
 * or to stalled 35+ days, each with its own count. Nothing for clients is hidden — it only filters.
 */
export function ClientBlockedFilter({
  value,
  onChange,
  counts,
}: {
  value: ClientBlockedValue;
  onChange: (v: ClientBlockedValue) => void;
  counts: ClientBlockedCounts | null;
}) {
  const { t } = useTranslation();
  const on = value !== null;
  const chip = (active: boolean) =>
    cn(
      "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors",
      active ? "bg-destructive text-destructive-foreground" : "bg-muted text-muted-foreground hover:text-foreground",
    );
  const n = (k: number | undefined) => (k == null ? "" : ` ${k}`);
  return (
    <div className="space-y-2" data-testid="client-blocked-filter">
      <div role="tablist" aria-label={t("clientBlock.viewAria")} className="inline-flex rounded-xl bg-muted p-0.5">
        <button
          type="button"
          role="tab"
          aria-selected={!on}
          onClick={() => onChange(null)}
          className={cn("h-8 rounded-[10px] px-3 text-xs font-semibold transition-all", !on ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
        >
          {t("clientBlock.allClients")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={on}
          title={t("clientBlock.blockedTabHint")}
          onClick={() => onChange(on ? value : "any")}
          className={cn(
            "h-8 inline-flex items-center gap-1.5 rounded-[10px] px-3 text-xs font-semibold transition-all",
            on ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <ShieldAlert className="h-3.5 w-3.5 text-destructive" aria-hidden />
          {t("clientBlock.blockedTab")}
          {counts && counts.total > 0 && (
            <span className="min-w-[1.25rem] h-5 px-1.5 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold inline-flex items-center justify-center">
              {counts.total}
            </span>
          )}
        </button>
      </div>
      {on && (
        <div className="flex flex-wrap gap-1.5 animate-in fade-in-0 slide-in-from-top-1 duration-200">
          <button type="button" aria-pressed={value === "any"} onClick={() => onChange("any")} className={chip(value === "any")}>
            {t("clientBlock.everything")}
            {n(counts?.total)}
          </button>
          {REASONS.map((r) => (
            <button key={r} type="button" aria-pressed={value === r} onClick={() => onChange(r)} className={chip(value === r)}>
              {t(`clientBlock.reasons.${r}.label`)}
              {n(counts?.reasons[r])}
            </button>
          ))}
          <button type="button" aria-pressed={value === "stalled"} onClick={() => onChange("stalled")} className={chip(value === "stalled")}>
            <Hourglass className="h-3 w-3" aria-hidden />
            {t("clientBlock.stalledChip")}
            {n(counts?.stalled)}
          </button>
        </div>
      )}
    </div>
  );
}
