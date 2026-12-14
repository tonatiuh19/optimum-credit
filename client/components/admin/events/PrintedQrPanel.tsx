import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { ArrowRight, Home, Loader2, QrCode, ScanLine } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { fetchPrintedQrs, updatePrintedQr } from "@/store/slices/eventMarketingSlice";
import { formatSessionWhen } from "@/lib/eventSessionWhen";
import { cn } from "@/lib/utils";
import type { EventPrintedQr } from "@shared/api";

const NONE = "none";

/**
 * QRs already printed on banners/tents. Staff attach each one to a single
 * event session; while it is upcoming the QR leads there, then falls back on
 * its own. Re-pointing needs no reprint and no deploy.
 */
export function PrintedQrPanel() {
  const { t, i18n } = useTranslation();
  const langEs = i18n.language?.startsWith("es") ?? false;
  const dispatch = useAppDispatch();
  const { printedQrs, printedQrSessions, printedQrsLoading, printedQrsError, printedQrSavingId } =
    useAppSelector((s) => s.eventMarketing);

  useEffect(() => {
    void dispatch(fetchPrintedQrs());
  }, [dispatch]);

  if (printedQrsLoading && printedQrs.length === 0) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin" />
        {t("eventMarketing.printedQr.loading")}
      </div>
    );
  }
  if (printedQrs.length === 0) return null;

  return (
    <section
      className="bg-card border border-border rounded-2xl p-4 sm:p-5 space-y-4"
      data-testid="printed-qr-panel"
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
          <QrCode className="w-4 h-4 text-primary" />
        </div>
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-foreground">{t("eventMarketing.printedQr.title")}</h2>
          <p className="text-xs text-muted-foreground">{t("eventMarketing.printedQr.description")}</p>
        </div>
      </div>

      {printedQrsError && (
        <p className="text-sm text-destructive" role="alert">
          {printedQrsError}
        </p>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {printedQrs.map((qr) => (
          <PrintedQrCard
            key={qr.id}
            qr={qr}
            langEs={langEs}
            saving={printedQrSavingId === qr.id}
            sessions={printedQrSessions}
            onChange={(sessionId) => void dispatch(updatePrintedQr({ id: qr.id, sessionId }))}
          />
        ))}
      </div>
    </section>
  );
}

function PrintedQrCard({
  qr,
  langEs,
  saving,
  sessions,
  onChange,
}: {
  qr: EventPrintedQr;
  langEs: boolean;
  saving: boolean;
  sessions: { id: number; company_name: string; title_en: string; title_es: string; starts_at: string }[];
  onChange: (sessionId: number | null) => void;
}) {
  const { t } = useTranslation();
  const toEvent = qr.current_via === "session";
  const attachedOver = qr.session && !qr.session.is_live;
  const value = qr.session?.is_live ? String(qr.session.id) : NONE;
  const sessionTitle = (s: { title_en: string; title_es: string }) =>
    (langEs ? s.title_es : s.title_en) || s.title_en;

  return (
    <div
      className="rounded-xl border border-border bg-background p-3 sm:p-4 space-y-3 transition-colors hover:border-primary/30"
      data-testid={`printed-qr-${qr.id}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground flex items-center gap-1.5">
            {qr.is_home && <Home className="w-3.5 h-3.5 text-primary shrink-0" />}
            {qr.label}
          </p>
          <p className="text-xs font-mono text-muted-foreground truncate">ofgllc.com{qr.path === "/" ? "" : qr.path}</p>
        </div>
        {!qr.is_home && (
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground shrink-0">
            <ScanLine className="w-3.5 h-3.5" />
            {t("eventMarketing.printedQr.scans", { count: qr.scan_count })}
          </span>
        )}
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">{t("eventMarketing.printedQr.attachLabel")}</p>
        <div className="flex items-center gap-2">
          <Select
            value={value}
            disabled={saving}
            onValueChange={(v) => onChange(v === NONE ? null : Number(v))}
          >
            <SelectTrigger className="h-9" data-testid={`printed-qr-select-${qr.id}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t("eventMarketing.printedQr.noEvent")}</SelectItem>
              {sessions.map((s) => (
                <SelectItem key={s.id} value={String(s.id)}>
                  {sessionTitle(s)} · {formatSessionWhen(s.starts_at, langEs)} — {s.company_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {saving && <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />}
        </div>
        {sessions.length === 0 && (
          <p className="text-xs text-muted-foreground">{t("eventMarketing.printedQr.noSessions")}</p>
        )}
      </div>

      <div
        className={cn(
          "rounded-lg px-3 py-2 text-xs flex items-start gap-2",
          toEvent ? "bg-accent/10 text-foreground" : "bg-muted text-muted-foreground",
        )}
        data-testid={`printed-qr-target-${qr.id}`}
      >
        <ArrowRight className={cn("w-3.5 h-3.5 mt-0.5 shrink-0", toEvent && "text-accent")} />
        <span className="min-w-0 break-words">
          {toEvent && qr.session
            ? t(qr.is_home ? "eventMarketing.printedQr.nowHomeEvent" : "eventMarketing.printedQr.nowEvent", {
                title: sessionTitle(qr.session),
                path: qr.session.public_path,
              })
            : t(qr.is_home ? "eventMarketing.printedQr.nowHomeDefault" : "eventMarketing.printedQr.nowDefault", {
                url: qr.fallback_url,
              })}
          {attachedOver && (
            <span className="block mt-0.5">{t("eventMarketing.printedQr.eventOver", { title: sessionTitle(qr.session!) })}</span>
          )}
        </span>
      </div>
    </div>
  );
}
