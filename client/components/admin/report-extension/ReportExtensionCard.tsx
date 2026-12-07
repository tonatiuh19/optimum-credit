import { useEffect, useState } from "react";
import { CheckCircle2, Chrome, Copy, Download, Link2, Loader2, MousePointerClick, PlugZap, ShieldCheck, Unplug } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useAppDispatch, useAppSelector } from "@/store/hooks";
import { createReportExtensionToken, fetchReportExtensionTokens, revokeReportExtensionToken } from "@/store/slices/reportExtensionSlice";
import { useReportExtension } from "@/hooks/use-report-extension";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

/** Chrome Web Store listing (unlisted) once published; until then the zip from /downloads. */
const STORE_URL = (import.meta.env.VITE_REPORT_EXTENSION_STORE_URL as string | undefined) || "";
const ZIP_URL = "/downloads/ofg-report-extension.zip";

const browserLabel = () => {
  const ua = navigator.userAgent;
  const os = /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return `Chrome${os ? ` · ${os}` : ""}`;
};
const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—");

/**
 * Profile → "Send report to OFG" Chrome extension: install, connect (one click — the token goes
 * straight to the extension, or a one-time code to paste), and see / disconnect browsers.
 */
export function ReportExtensionCard() {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const { toast } = useToast();
  const user = useAppSelector((s) => s.adminAuth.user);
  const { tokens, loading, connecting, error } = useAppSelector((s) => s.reportExtension);
  const { installed, sendToken } = useReportExtension();
  const [code, setCode] = useState<string | null>(null);

  useEffect(() => {
    void dispatch(fetchReportExtensionTokens());
  }, [dispatch]);

  const connect = async () => {
    setCode(null);
    const res = await dispatch(createReportExtensionToken({ label: browserLabel() }));
    if (!createReportExtensionToken.fulfilled.match(res)) return;
    const name = [user?.first_name, user?.last_name].filter(Boolean).join(" ");
    const ok = installed && (await sendToken({ token: res.payload.token, crmUrl: window.location.origin, name }));
    if (ok) toast({ title: t("reportExtension.connectedToast"), description: t("reportExtension.connectedHint") });
    else setCode(`${window.location.origin}|${res.payload.token}`);
  };

  const steps = [
    { icon: Download, text: t("reportExtension.step1") },
    { icon: PlugZap, text: t("reportExtension.step2") },
    { icon: MousePointerClick, text: t("reportExtension.step3") },
  ];

  return (
    <section className="overflow-hidden rounded-xl border border-border bg-card" data-testid="report-extension-card">
      <div className="flex flex-col gap-3 border-b border-border px-4 py-4 sm:flex-row sm:items-center sm:px-5">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
            <Chrome className="h-5 w-5 text-primary" aria-hidden />
          </span>
          <div>
            <h2 className="text-sm font-semibold">{t("reportExtension.title")}</h2>
            <p className="text-xs text-muted-foreground">{t("reportExtension.description")}</p>
          </div>
        </div>
        <span
          className={cn(
            "inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold sm:ml-auto",
            installed ? "bg-accent/15 text-foreground" : "bg-muted text-muted-foreground",
          )}
        >
          {installed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Chrome className="h-3.5 w-3.5" />}
          {installed ? t("reportExtension.installed") : t("reportExtension.notInstalled")}
        </span>
      </div>

      <div className="space-y-4 px-4 py-4 sm:px-5">
        <ol className="grid gap-2 sm:grid-cols-3">
          {steps.map(({ icon: Icon, text }, i) => (
            <li key={i} className="flex items-start gap-2 rounded-lg bg-muted/40 p-2.5 text-xs">
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">{i + 1}</span>
              <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span>{text}</span>
            </li>
          ))}
        </ol>

        <div className="flex flex-wrap gap-2">
          {!installed && (
            <Button asChild variant="outline" size="sm" className="gap-1.5">
              <a href={STORE_URL || ZIP_URL} target={STORE_URL ? "_blank" : undefined} rel="noopener noreferrer" download={STORE_URL ? undefined : true}>
                <Download className="h-4 w-4" />
                {STORE_URL ? t("reportExtension.install") : t("reportExtension.download")}
              </a>
            </Button>
          )}
          <Button size="sm" className="gap-1.5" onClick={() => void connect()} disabled={connecting} data-testid="report-extension-connect">
            {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
            {t("reportExtension.connect")}
          </Button>
        </div>
        {!STORE_URL && !installed && <p className="text-[11px] text-muted-foreground">{t("reportExtension.unpackedHint")}</p>}

        {code && (
          <div className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3 animate-in fade-in-0 slide-in-from-top-1 duration-200">
            <p className="text-xs font-semibold">{t("reportExtension.codeTitle")}</p>
            <p className="text-xs text-muted-foreground">{t("reportExtension.codeBody")}</p>
            <div className="flex gap-2">
              <code className="min-w-0 flex-1 truncate rounded-lg border border-border bg-background px-2 py-1.5 text-[11px]">{code}</code>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => {
                  void navigator.clipboard.writeText(code);
                  toast({ title: t("reportExtension.copied") });
                }}
              >
                <Copy className="h-3.5 w-3.5" />
                {t("reportExtension.copy")}
              </Button>
            </div>
          </div>
        )}
        {error && <p className="text-xs text-destructive">{error}</p>}

        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-muted-foreground">{t("reportExtension.browsers")}</p>
          {loading && !tokens.length ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : tokens.length ? (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {tokens.map((tk) => (
                <li key={tk.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-xs">
                  <Chrome className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                  <span className="font-medium">{tk.label || "Chrome"}</span>
                  <span className="text-muted-foreground">
                    {t("reportExtension.lastUsed", { date: tk.last_used_at ? fmt(tk.last_used_at) : t("reportExtension.never") })} ·{" "}
                    {t("reportExtension.expires", { date: fmt(tk.expires_at) })}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="ml-auto h-7 gap-1 text-destructive hover:text-destructive"
                    onClick={() => void dispatch(revokeReportExtensionToken(tk.id))}
                  >
                    <Unplug className="h-3.5 w-3.5" />
                    {t("reportExtension.disconnect")}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">{t("reportExtension.none")}</p>
          )}
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-accent/40 bg-accent/10 p-3 text-xs">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{t("reportExtension.security")}</span>
        </div>
      </div>
    </section>
  );
}
