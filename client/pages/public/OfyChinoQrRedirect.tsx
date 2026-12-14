/**
 * Printed OFY Chino signs (Groundwork banner, ADU night, communities) all
 * encode /e/ofy/s/ofy-chino-1001. Its destination is set in Admin → Event
 * Marketing → Printed QR codes (event_printed_qrs). Production routes this
 * path to the API in vercel.json before the SPA loads; this route covers
 * local dev and any client-side navigation by asking the same API.
 */
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";

export const OFY_CHINO_QR_URL = "/api/public/printed-qr/go?path=/e/ofy/s/ofy-chino-1001";

export default function OfyChinoQrRedirect() {
  const { t } = useTranslation();

  useEffect(() => {
    window.location.replace(OFY_CHINO_QR_URL);
  }, []);

  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center gap-3 px-4 text-center">
      <Loader2 className="w-8 h-8 animate-spin text-primary" />
      <p className="text-sm text-muted-foreground">
        {t("affiliates.redirect.redirecting")}
      </p>
    </div>
  );
}
