import { describe, expect, it } from "vitest";
import {
  PRINTED_QR_REDIRECT_PATHS,
  normalizePrintedQrPath,
  printedQrSessionIsLive,
  printedQrTarget,
  type PrintedQrSessionInfo,
} from "./index";
import vercel from "../vercel.json";

const session = (o: Partial<PrintedQrSessionInfo> = {}): PrintedQrSessionInfo => ({
  status: "scheduled",
  starts_at: "2026-12-15T08:00:00",
  ends_at: "2026-12-15T14:00:00",
  company_slug: "golf",
  company_active: true,
  short_code: "golf-1215",
  ...o,
});
const FALLBACK = "https://www.ofgllc.com/get-credit-report";

describe("printed event QRs", () => {
  it("normalizes the scanned path", () => {
    expect(normalizePrintedQrPath("/e/OFY/s/ofy-chino-1001/")).toBe("/e/ofy/s/ofy-chino-1001");
    expect(normalizePrintedQrPath("e/ofy/s/ofy-chino-1001?x=1")).toBe("/e/ofy/s/ofy-chino-1001");
    expect(normalizePrintedQrPath("/")).toBe("/");
  });

  it("sends scans to the attached event while it is upcoming or running", () => {
    expect(printedQrTarget(FALLBACK, session(), "2026-12-14T17:00:00")).toEqual({
      url: "/e/golf/s/golf-1215",
      via: "session",
    });
    expect(printedQrTarget(FALLBACK, session(), "2026-12-15T13:59:59").via).toBe("session");
  });

  it("falls back once the event is over, cancelled, or its company inactive", () => {
    expect(printedQrTarget(FALLBACK, session(), "2026-12-15T14:00:01")).toEqual({ url: FALLBACK, via: "fallback" });
    expect(printedQrSessionIsLive(session({ status: "cancelled" }), "2026-12-14T00:00:00")).toBe(false);
    expect(printedQrSessionIsLive(session({ status: "completed" }), "2026-12-14T00:00:00")).toBe(false);
    expect(printedQrSessionIsLive(session({ company_active: false }), "2026-12-14T00:00:00")).toBe(false);
    expect(printedQrTarget(FALLBACK, null, "2026-12-14T00:00:00").url).toBe(FALLBACK);
  });

  it("keeps a session without an end time live for 6 hours after it starts", () => {
    const s = session({ ends_at: null });
    expect(printedQrSessionIsLive(s, "2026-12-15T13:59:00")).toBe(true);
    expect(printedQrSessionIsLive(s, "2026-12-15T14:01:00")).toBe(false);
  });

  it("routes every printed path to the API in vercel.json (no hard-coded 302)", () => {
    const routes = (vercel as { routes: { src: string; dest?: string; status?: number }[] }).routes;
    for (const p of PRINTED_QR_REDIRECT_PATHS) {
      const r = routes.find((x) => new RegExp(x.src).test(p));
      expect(r?.dest).toBe("/api/index.ts");
      expect(r?.status).toBeUndefined();
    }
  });
});
