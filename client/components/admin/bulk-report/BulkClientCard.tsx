import type { ReactNode } from "react";
import { CheckCheck, History, UserRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { BulkClientGroup } from "@/lib/bulkReportGroups";
import { Button } from "@/components/ui/button";
import { BulkTimeline } from "@/components/admin/bulk-report/BulkStepper";
import { cn } from "@/lib/utils";

/**
 * Every file of one client in one card: who, which round comes next, the round timeline, and a
 * single "Confirm all" for the client (a catch-up of 8 rounds is one decision, not 8).
 */
export function BulkClientCard({
  group,
  locked,
  onConfirmAll,
  children,
}: {
  group: BulkClientGroup;
  locked: boolean;
  onConfirmAll: (rowIds: string[]) => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <section
      className={cn(
        "overflow-hidden rounded-2xl border bg-card shadow-sm animate-in fade-in-0 slide-in-from-bottom-1 duration-200",
        group.needsAttention ? "border-destructive/40" : "border-border",
      )}
      data-testid="bulk-client-card"
      data-client={group.clientId}
    >
      <header className="space-y-2 border-b border-border bg-muted/30 px-3 py-2.5 sm:px-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10">
            <UserRound className="h-4 w-4 text-primary" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{group.name}</p>
            <p className="text-[11px] text-muted-foreground">
              {group.nextRound ? t("bulkReport.client.next", { round: group.nextRound }) : t("bulkReport.client.noNext")} ·{" "}
              {t("bulkReport.client.files", { count: group.rows.length })}
            </p>
          </div>
          {group.catchUp && (
            <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-secondary-foreground" title={t("bulkReport.client.catchUpHint")}>
              <History className="h-3 w-3" aria-hidden />
              {t("bulkReport.client.catchUp")}
            </span>
          )}
          {group.confirmable.length > 0 && !locked && (
            <Button type="button" size="sm" className="h-8 gap-1.5" onClick={() => onConfirmAll(group.confirmable)} data-testid="bulk-client-confirm-all">
              <CheckCheck className="h-4 w-4" />
              {group.confirmable.length > 1 ? t("bulkReport.client.confirmAll", { count: group.confirmable.length }) : t("bulkReport.confirm")}
            </Button>
          )}
        </div>
        {group.timeline.length > 0 && <BulkTimeline items={group.timeline} />}
        {group.catchUp && <p className="text-[11px] leading-snug text-muted-foreground">{t("bulkReport.client.catchUpHint")}</p>}
      </header>
      <ul className="space-y-2 p-2.5 sm:p-3">{children}</ul>
    </section>
  );
}
