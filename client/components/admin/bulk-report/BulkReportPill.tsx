import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, FileStack, Loader2, Maximize2, Volume2, VolumeX } from "lucide-react";
import { useTranslation } from "react-i18next";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { cn } from "@/lib/utils";

export type PillCorner = "bl" | "br" | "tl" | "tr";
const CORNER_KEY = "ofg.bulk_report_pill_corner";

export interface BulkPillStatus {
  /** What the batch is doing right now (drives icon, color and text). */
  kind: "reading" | "creating" | "preparing" | "ready" | "attention" | "waiting" | "done" | "idle";
  count: number;
  published: number;
  total: number;
  /** One line per client for the hover list. */
  lines: Array<{ name: string; text: string; tone: "ok" | "bad" | "info" }>;
}

const readCorner = (): PillCorner => {
  try {
    const v = localStorage.getItem(CORNER_KEY);
    return v === "br" || v === "tl" || v === "tr" ? v : "bl";
  } catch {
    return "bl";
  }
};

/**
 * Minimized bulk upload: a floating pill on every CRM page with a progress ring and live status.
 * Click to reopen; hover for the per-client list; drag to snap it to another corner.
 */
export function BulkReportPill({
  status,
  sidebarWidth,
  glow,
  soundOn,
  onOpen,
  onReviewNext,
  onToggleSound,
}: {
  status: BulkPillStatus;
  /** Desktop sidebar width (px) so the bottom-left pill sits beside it, not on it. */
  sidebarWidth: number;
  glow: boolean;
  soundOn: boolean;
  onOpen: () => void;
  onReviewNext: () => void;
  onToggleSound: () => void;
}) {
  const { t } = useTranslation();
  const [corner, setCorner] = useState<PillCorner>(readCorner);
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(CORNER_KEY, corner);
    } catch {
      /* per-session only */
    }
  }, [corner]);

  const pct = status.total ? Math.round((status.published / status.total) * 100) : 0;
  const R = 15;
  const C = 2 * Math.PI * R;
  const Icon =
    status.kind === "reading" || status.kind === "creating" || status.kind === "preparing"
      ? Loader2
      : status.kind === "ready"
        ? ClipboardCheck
        : status.kind === "attention"
          ? AlertTriangle
          : status.kind === "done"
            ? CheckCircle2
            : FileStack;

  const pos: React.CSSProperties = drag
    ? { left: drag.x, top: drag.y }
    : {
        ...(corner[0] === "b" ? { bottom: "var(--bulk-pill-bottom)" } : { top: 16 }),
        ...(corner[1] === "l" ? { left: "var(--bulk-pill-left)" } : { right: 16 }),
      };

  return (
    <div
      className="fixed z-40 touch-none select-none [--bulk-pill-bottom:calc(5rem+env(safe-area-inset-bottom))] [--bulk-pill-left:16px] md:[--bulk-pill-bottom:20px] md:[--bulk-pill-left:var(--bulk-pill-sidebar)] animate-in fade-in-0 slide-in-from-bottom-2 duration-300"
      style={{ ...pos, ["--bulk-pill-sidebar" as string]: `${sidebarWidth + 16}px` }}
      data-testid="bulk-pill"
      data-corner={corner}
      data-kind={status.kind}
    >
      <HoverCard openDelay={250} closeDelay={120}>
        <HoverCardTrigger asChild>
          <div
            role="button"
            tabIndex={0}
            aria-label={t("bulkReport.pill.open")}
            onPointerDown={(e) => {
              start.current = { x: e.clientX, y: e.clientY, moved: false };
              // Keep the drag going outside the pill (not every browser / test DOM has it).
              const el = e.currentTarget as HTMLElement;
              if (typeof el.setPointerCapture === "function") {
                try {
                  el.setPointerCapture(e.pointerId);
                } catch {
                  /* pointer already released */
                }
              }
            }}
            onPointerMove={(e) => {
              const s = start.current;
              if (!s) return;
              if (!s.moved && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 6) return;
              s.moved = true;
              setDrag({ x: e.clientX - 110, y: e.clientY - 24 });
            }}
            onPointerUp={(e) => {
              const s = start.current;
              start.current = null;
              if (s?.moved) {
                // Snap to the nearest corner.
                const right = e.clientX > window.innerWidth / 2;
                const bottom = e.clientY > window.innerHeight / 2;
                setCorner(`${bottom ? "b" : "t"}${right ? "r" : "l"}` as PillCorner);
                setDrag(null);
                return;
              }
              onOpen();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onOpen();
              }
            }}
            className={cn(
              "group flex cursor-pointer items-center gap-2.5 rounded-full border bg-card py-1.5 pl-1.5 pr-2 shadow-lg transition-all duration-300 hover:shadow-xl",
              drag && "cursor-grabbing opacity-90 shadow-2xl",
              glow ? "border-accent ring-4 ring-accent/30 animate-pulse" : status.kind === "attention" ? "border-destructive/50" : "border-border",
            )}
          >
            <span className="relative flex h-9 w-9 items-center justify-center">
              <svg className="absolute inset-0 -rotate-90" viewBox="0 0 36 36" aria-hidden>
                <circle cx="18" cy="18" r={R} fill="none" strokeWidth="3" className="stroke-muted" />
                <circle
                  cx="18"
                  cy="18"
                  r={R}
                  fill="none"
                  strokeWidth="3"
                  strokeLinecap="round"
                  className={cn("transition-[stroke-dashoffset] duration-700", status.kind === "done" ? "stroke-accent" : "stroke-primary")}
                  strokeDasharray={C}
                  strokeDashoffset={C - (C * pct) / 100}
                />
              </svg>
              <Icon
                className={cn(
                  "h-4 w-4",
                  (status.kind === "reading" || status.kind === "creating" || status.kind === "preparing") && "animate-spin",
                  status.kind === "attention" ? "text-destructive" : status.kind === "done" || status.kind === "ready" ? "text-accent" : "text-primary",
                )}
                aria-hidden
              />
            </span>
            <span className="flex min-w-0 flex-col leading-tight">
              <span className="text-xs font-semibold">{t("bulkReport.pill.title")}</span>
              <span className="text-[11px] text-muted-foreground" data-testid="bulk-pill-status">
                {t(`bulkReport.pill.${status.kind}`, { count: status.count, done: status.published, total: status.total })}
              </span>
            </span>
            {status.kind === "ready" && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onReviewNext();
                }}
                className="rounded-full bg-accent px-2.5 py-1 text-[11px] font-semibold text-accent-foreground transition-transform hover:scale-105"
                data-testid="bulk-pill-review"
              >
                {t("bulkReport.pill.review")}
              </button>
            )}
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onToggleSound();
              }}
              className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label={soundOn ? t("bulkReport.pill.soundOff") : t("bulkReport.pill.soundOn")}
              title={soundOn ? t("bulkReport.pill.soundOff") : t("bulkReport.pill.soundOn")}
              data-testid="bulk-pill-sound"
            >
              {soundOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
            <Maximize2 className="h-3.5 w-3.5 text-muted-foreground transition-transform group-hover:scale-110" aria-hidden />
          </div>
        </HoverCardTrigger>
        {status.lines.length > 0 && (
          <HoverCardContent side={corner[0] === "b" ? "top" : "bottom"} align={corner[1] === "l" ? "start" : "end"} className="w-72 p-2">
            <p className="px-1 pb-1.5 text-[11px] font-semibold text-muted-foreground">{t("bulkReport.pill.listTitle")}</p>
            <ul className="space-y-1" data-testid="bulk-pill-list">
              {status.lines.slice(0, 8).map((l) => (
                <li key={l.name} className="flex items-center justify-between gap-2 rounded-md px-1.5 py-1 text-xs hover:bg-muted/60">
                  <span className="truncate font-medium">{l.name}</span>
                  <span className={cn("shrink-0 text-[11px]", l.tone === "bad" ? "text-destructive" : l.tone === "ok" ? "text-accent" : "text-muted-foreground")}>{l.text}</span>
                </li>
              ))}
            </ul>
            {status.lines.length > 8 && <p className="px-1.5 pt-1 text-[11px] text-muted-foreground">{t("bulkReport.pill.more", { count: status.lines.length - 8 })}</p>}
            <p className="px-1.5 pt-1.5 text-[10px] text-muted-foreground">{t("bulkReport.pill.dragHint")}</p>
          </HoverCardContent>
        )}
      </HoverCard>
    </div>
  );
}
