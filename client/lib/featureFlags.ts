/**
 * Features that can be switched off for staff ("Coming soon") without a code change.
 *
 * Bulk report upload: on for everyone (Dec 2026, after the guided rebuild and testing on 918 real
 * reports). To pause it again, set VITE_BULK_REPORT_UPLOAD=false in Vercel and redeploy.
 */
export const BULK_REPORT_UPLOAD_ENABLED: boolean =
  String(import.meta.env.VITE_BULK_REPORT_UPLOAD ?? "").toLowerCase() !== "false";
