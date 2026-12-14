import { beforeEach, describe, expect, it, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { renderWithProviders } from "@/test/renderWithProviders";
import type { EventPrintedQr, EventPrintedQrsResponse } from "@shared/api";

const apiGet = vi.fn();
const apiPatch = vi.fn();
vi.mock("@/lib/api", async (orig) => {
  const actual = await orig<typeof import("@/lib/api")>();
  return {
    ...actual,
    default: {
      ...actual.default,
      get: (...a: unknown[]) => apiGet(...a),
      patch: (...a: unknown[]) => apiPatch(...a),
    },
  };
});

const { store } = await import("@/store");
const { updatePrintedQr } = await import("@/store/slices/eventMarketingSlice");
const { PrintedQrPanel } = await import("@/components/admin/events/PrintedQrPanel");

const banner: EventPrintedQr = {
  id: 1,
  path: "/e/ofy/s/ofy-chino-1001",
  label: "Groundwork banner (OFY Chino)",
  is_home: false,
  fallback_url: "https://www.ofgllc.com/get-credit-report",
  session: null,
  current_target: "https://www.ofgllc.com/get-credit-report",
  current_via: "fallback",
  scan_count: 3,
  last_scan_at: null,
  updated_at: null,
};
const tent: EventPrintedQr = {
  ...banner,
  id: 2,
  path: "/",
  label: "Tent (ofgllc.com homepage)",
  is_home: true,
  fallback_url: "/",
  current_target: "/e/golf/s/golf-1215",
  current_via: "session",
  session: {
    id: 9,
    title_en: "Golf Tournament",
    title_es: "Torneo de golf",
    starts_at: "2026-12-15T08:00:00",
    ends_at: null,
    status: "scheduled",
    company_name: "Golf",
    public_path: "/e/golf/s/golf-1215",
    is_live: true,
  },
};
const payload: EventPrintedQrsResponse = { qrs: [banner, tent], sessions: [] };

beforeEach(() => {
  apiGet.mockReset().mockResolvedValue({ data: payload });
  apiPatch.mockReset();
});

describe("PrintedQrPanel", () => {
  it("shows each printed QR and where scans go right now", async () => {
    renderWithProviders(
      <Provider store={store}>
        <PrintedQrPanel />
      </Provider>,
    );
    await waitFor(() => expect(screen.getByTestId("printed-qr-1")).toBeTruthy());
    expect(apiGet).toHaveBeenCalledWith("/admin/event-marketing/printed-qrs");
    expect(screen.getByTestId("printed-qr-target-1").textContent).toContain("get-credit-report");
    expect(screen.getByTestId("printed-qr-target-2").textContent).toContain("Golf Tournament");
    expect(screen.getByText("ofgllc.com/e/ofy/s/ofy-chino-1001")).toBeTruthy();
  });

  it("attaches a session with PATCH and updates the card", async () => {
    const updated = { ...banner, current_via: "session" as const, current_target: "/e/golf/s/golf-1215", session: tent.session };
    apiPatch.mockResolvedValue({ data: { qr: updated } });
    await store.dispatch(updatePrintedQr({ id: 1, sessionId: 9 }));
    expect(apiPatch).toHaveBeenCalledWith("/admin/event-marketing/printed-qrs/1", { session_id: 9 });
    expect(store.getState().eventMarketing.printedQrs.find((q) => q.id === 1)?.current_via).toBe("session");
  });
});
