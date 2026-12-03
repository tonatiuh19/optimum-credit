import { AlertOctagon, CreditCard, FileWarning, FileX, Hourglass, KeyRound, RefreshCw } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ClientBlockStatus, CrcBlockReason } from "@shared/api";
import { cn } from "@/lib/utils";
import { CrcBlockFixButton } from "@/components/admin/CrcBlockFixButton";

const ICONS: Record<CrcBlockReason, LucideIcon> = {
  invalid_login: KeyRound,
  monitoring_error: AlertOctagon,
  billing_lapsed: CreditCard,
  new_report: RefreshCw,
  missing_documents: FileX,
};

/** True when the client has anything to show (blocked in CRC or stalled 35+ days). */
export function hasClientBlock(s?: ClientBlockStatus | null): boolean {
  return !!s && (s.crc_blocks.length > 0 || s.stalled_days != null);
}

/**
 * "Blocked in CRC" badges (one per reason) and a "Stalled Nd" badge, for client rows, pipeline
 * cards and the client panel. Renders nothing for a client with no issue.
 */
export function ClientBlockBadges({
  status,
  className,
  size = "sm",
  fixForClientId,
}: {
  status?: ClientBlockStatus | null;
  className?: string;
  size?: "sm" | "md";
  /** Shows "Mark fixed" next to each CRC badge (client panel). */
  fixForClientId?: number;
}) {
  const { t } = useTranslation();
  if (!hasClientBlock(status)) return null;
  const base = cn(
    "inline-flex items-center gap-1 rounded-full border font-semibold leading-none animate-in fade-in-0 zoom-in-95 duration-200",
    size === "md" ? "px-2.5 py-1 text-xs" : "px-2 py-0.5 text-[10px]",
  );
  const icon = size === "md" ? "h-3.5 w-3.5" : "h-3 w-3";
  return (
    <div className={cn("flex flex-wrap gap-1", className)} data-testid="client-block-badges">
      {status!.crc_blocks.map((b) => {
        const Icon = ICONS[b.reason] ?? FileWarning;
        return (
          <span key={b.id} className="inline-flex items-center gap-1">
            <span
              className={cn(base, "border-destructive/30 bg-destructive/10 text-destructive")}
              title={`${t("clientBlock.blockedInCrc")} · ${t(`clientBlock.reasons.${b.reason}.hint`)}${b.note ? ` · ${b.note}` : ""}`}
            >
              <Icon className={icon} aria-hidden />
              {t(`clientBlock.reasons.${b.reason}.label`)}
            </span>
            {fixForClientId ? <CrcBlockFixButton clientId={fixForClientId} blockId={b.id} reason={b.reason} /> : null}
          </span>
        );
      })}
      {status!.stalled_days != null && (
        <span
          className={cn(base, "border-accent/40 bg-accent/15 text-foreground")}
          title={t("clientBlock.stalledHint", { days: status!.stalled_days })}
        >
          <Hourglass className={icon} aria-hidden />
          {t("clientBlock.stalled", { days: status!.stalled_days })}
        </span>
      )}
    </div>
  );
}
