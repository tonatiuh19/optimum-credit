import { useCallback, useEffect, useState } from "react";
import { REPORT_EXTENSION_MESSAGE } from "@shared/api";

type ExtMessage = { source?: string; type?: string; version?: string };

/**
 * Talks to the "Send report to OFG" Chrome extension through its content script on this page
 * (window.postMessage, same origin only — no extension id needed).
 */
export function useReportExtension() {
  const [version, setVersion] = useState<string | null>(() => document.documentElement.dataset.ofgReportExtension ?? null);

  useEffect(() => {
    const onMessage = (e: MessageEvent<ExtMessage>) => {
      if (e.source !== window || e.origin !== window.location.origin || e.data?.source !== "ofg-report-extension") return;
      if (e.data.type === REPORT_EXTENSION_MESSAGE.ready) setVersion(e.data.version || "installed");
    };
    window.addEventListener("message", onMessage);
    window.postMessage({ source: "ofg-crm", type: REPORT_EXTENSION_MESSAGE.ping }, window.location.origin);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  /** Hand a token to the extension; resolves true when it confirms it was saved. */
  const sendToken = useCallback(
    (payload: { token: string; crmUrl: string; name: string }) =>
      new Promise<boolean>((resolve) => {
        const timer = window.setTimeout(() => {
          window.removeEventListener("message", onMessage);
          resolve(false);
        }, 3000);
        function onMessage(e: MessageEvent<ExtMessage>) {
          if (e.source !== window || e.origin !== window.location.origin) return;
          if (e.data?.source !== "ofg-report-extension" || e.data.type !== REPORT_EXTENSION_MESSAGE.connected) return;
          window.clearTimeout(timer);
          window.removeEventListener("message", onMessage);
          resolve(true);
        }
        window.addEventListener("message", onMessage);
        window.postMessage({ source: "ofg-crm", type: REPORT_EXTENSION_MESSAGE.connect, ...payload }, window.location.origin);
      }),
    [],
  );

  return { installed: !!version, version, sendToken };
}
