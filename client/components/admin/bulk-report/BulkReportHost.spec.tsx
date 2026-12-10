/**
 * Minimize + keep working: the host (mounted in the admin layout) keeps the batch running with the
 * window closed, shows the floating pill, plays the key-moment sounds and the "ready to review"
 * toast, and "Review now" opens the wizard from anywhere.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import type { BulkReportIdentifyResult } from "@shared/api";
import { renderWithProviders } from "@/test/renderWithProviders";

const sounds: string[] = [];
vi.mock("@/lib/bulkReportSounds", () => ({ playBulkSound: (s: string, on: boolean) => (on ? sounds.push(s) : 0) }));

let releaseCreate: (() => void) | null = null;
const published = new Set<number>();
const apiPost = vi.fn(async (url: string, fd: FormData) => {
  if (url === "/admin/report-wizard/bulk/identify") {
    const name = (fd.get("pdf") as File).name;
    const round = Number(/^R(\d+)/.exec(name)?.[1]);
    const ok = round === published.size + 3;
    const data: BulkReportIdentifyResult = {
      file: { name, sha256: name, byte_size: 10, provider: "smartcredit", report_date: "2026-11-05", pages: 10, file_round: round, is_before: false },
      complete: true, incomplete_reason: null, duplicate: null, sure: true, picked_client_missing: false, possibly_incomplete: null, inactive_matches: [],
      candidates: [{
        client_id: 1, case_id: 10, name: "Ana Lopez", score: 90, reasons: ["name_in_pdf"], pipeline_stage: "round_3", max_rounds: 24,
        round_number: round, expected_round: published.size + 3, prior_session_id: ok ? 502 : null, needs_before: false,
        preferred_language: "en", compare_mode: "chain", prior_report_date: null, blocker: ok ? null : "x", blocker_code: ok ? null : "not_yet",
        open_draft_id: null, latest_report_date: null, warnings: [],
      }],
    };
    return { data };
  }
  if (/\/report-wizard\/sessions$/.test(url)) {
    await new Promise<void>((r) => (releaseCreate = r));
    return { data: { session: { id: 900 + Number(fd.get("round_number")) } } };
  }
  throw new Error(url);
});
/** Account reads of created drafts: ready unless a test says otherwise. */
const readsPending = new Set<string>();
const apiGet = vi.fn(async (url: string) => {
  const id = /sessions\/(\d+)\/reads/.exec(url)?.[1];
  if (!id) throw new Error(`unexpected GET ${url}`);
  const pending = readsPending.has(id);
  return {
    data: {
      ready: !pending,
      reads: { before: { status: pending ? "reading" : "ready", elapsedSec: pending ? 700 : null }, after: { status: pending ? "reading" : "ready", elapsedSec: pending ? 700 : null } },
    },
  };
});
vi.mock("@/lib/api", async (orig) => {
  const actual = await orig<typeof import("@/lib/api")>();
  return {
    ...actual,
    default: {
      ...actual.default,
      post: (...a: unknown[]) => apiPost(...(a as [string, FormData])),
      get: (url: string) => apiGet(url),
    },
  };
});
vi.mock("@/components/admin/OfgReportWizard", () => ({
  default: ({ suggestedRound, onPublished }: { suggestedRound: number; onPublished: () => void }) => (
    <div data-testid="wizard-stub">
      <button
        type="button"
        onClick={() => {
          published.add(suggestedRound);
          onPublished();
        }}
      >
        publish-R{suggestedRound}
      </button>
    </div>
  ),
}));

const { store } = await import("@/store");
const { clearBulkReportRows, setBulkReportOpen, setBulkReportSound } = await import("@/store/slices/reportBulkSlice");
const { BulkReportHost } = await import("@/components/admin/bulk-report/BulkReportHost");
const { Toaster } = await import("@/components/ui/toaster");
const { fetchAdminMe, adminLogout } = await import("@/store/slices/adminAuthSlice");

function setUser(role: string) {
  // Same action the app uses after GET /auth/admin/me.
  store.dispatch({ type: fetchAdminMe.fulfilled.type, payload: { user: { id: 1, role, first_name: "Lika", last_name: "B", email: "l@x.test" } } });
}
function mount() {
  return renderWithProviders(
    <Provider store={store}>
      <BulkReportHost sidebarWidth={220} />
      <Toaster />
    </Provider>,
  );
}
const pdf = (n: string) => new File(["%PDF"], n, { type: "application/pdf" });

beforeEach(() => {
  store.dispatch(clearBulkReportRows());
  store.dispatch(setBulkReportOpen(false));
  store.dispatch(setBulkReportSound(true));
  published.clear();
  sounds.length = 0;
  releaseCreate = null;
});

describe("BulkReportHost — minimize and keep working", () => {
  it("runs minimized: pill progress, ready sound + toast, Review now from anywhere, publish + done sounds", async () => {
    setUser("admin");
    mount();
    // Nothing to show until there is a batch.
    expect(screen.queryByTestId("bulk-pill")).not.toBeInTheDocument();
    await act(async () => {
      store.dispatch(setBulkReportOpen(true));
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId("bulk-report-input"), { target: { files: [pdf("R3_Ana Lopez.pdf")] } });
    });
    await waitFor(() => expect(screen.getAllByTestId("bulk-file-row")[0].getAttribute("data-state")).toBe("to_confirm"));
    fireEvent.click(screen.getByTestId("bulk-client-confirm-all"));
    // Minimize while the draft is still being created (allowed any time).
    await act(async () => {
      fireEvent.click(screen.getByTestId("bulk-minimize"));
    });
    const pill = await screen.findByTestId("bulk-pill");
    expect(pill.getAttribute("data-kind")).toBe("creating");
    expect(pill.getAttribute("data-corner")).toBe("bl");

    // The draft finishes in the background → pop sound, toast, pill glows with "Review now".
    await act(async () => {
      releaseCreate!();
    });
    await waitFor(() => expect(screen.getByTestId("bulk-pill").getAttribute("data-kind")).toBe("ready"));
    expect(sounds).toContain("ready");
    expect(await screen.findByText("Ana Lopez · R3 is ready to review")).toBeInTheDocument();
    expect(screen.getByTestId("bulk-pill-status")).toHaveTextContent("1 ready to review");

    // "Review now" from the toast opens the wizard with the window still minimized.
    await act(async () => {
      fireEvent.click(screen.getAllByText("Review now").find((el) => el.closest("li, [role=status], ol"))!);
    });
    expect(store.getState().reportBulk.open).toBe(false);
    await act(async () => {
      fireEvent.click(await screen.findByText("publish-R3"));
    });
    await waitFor(() => expect(sounds).toContain("done"));
    expect(await screen.findByText(/Bulk upload complete: 1 report published/)).toBeInTheDocument();
    expect(screen.getByTestId("bulk-pill").getAttribute("data-kind")).toBe("done");

    // Pill click reopens the window; "Clear batch" ends it.
    await act(async () => {
      const p = within(screen.getByTestId("bulk-pill")).getByRole("button", { name: "Open bulk upload" });
      fireEvent.pointerDown(p, { clientX: 10, clientY: 10, pointerId: 1 });
      fireEvent.pointerUp(p, { clientX: 10, clientY: 10, pointerId: 1 });
    });
    expect(store.getState().reportBulk.open).toBe(true);
    fireEvent.click(screen.getByTestId("bulk-clear"));
    expect(store.getState().reportBulk.rows).toHaveLength(0);
  });

  it("sound switch on the pill turns the sounds off", async () => {
    setUser("admin");
    mount();
    await act(async () => {
      store.dispatch(setBulkReportOpen(true));
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId("bulk-report-input"), { target: { files: [pdf("R5_Ana Lopez.pdf")] } });
    });
    await act(async () => {
      store.dispatch(setBulkReportOpen(false));
    });
    fireEvent.click(await screen.findByTestId("bulk-pill-sound"));
    expect(store.getState().reportBulk.soundOn).toBe(false);
    expect(localStorage.getItem("ofg.bulk_report_sound")).toBe("off");
  });

  it("never shown to underwriters", () => {
    setUser("underwriter");
    store.dispatch(setBulkReportOpen(true));
    mount();
    expect(screen.queryByTestId("bulk-report-dropzone")).not.toBeInTheDocument();
  });

  it("a catch-up draft that finishes long after the last publish shows a toast instead of opening over other work", async () => {
    setUser("admin");
    mount();
    await act(async () => {
      store.dispatch(setBulkReportOpen(true));
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId("bulk-report-input"), { target: { files: [pdf("R3_Ana Lopez.pdf"), pdf("R4_Ana Lopez.pdf")] } });
    });
    await waitFor(() => expect(screen.getAllByTestId("bulk-file-row").map((r) => r.getAttribute("data-state"))).toEqual(["to_confirm", "waiting_prior"]));
    fireEvent.click(screen.getByTestId("bulk-client-confirm-all"));
    await act(async () => {
      releaseCreate!();
    });
    await act(async () => {
      fireEvent.click(await screen.findByTestId("bulk-review-next"));
    });
    await act(async () => {
      fireEvent.click(screen.getByTestId("bulk-minimize"));
    });
    // Publish R3 (queue mode, minimized) → R4 starts being created…
    await act(async () => {
      fireEvent.click(await screen.findByText("publish-R3"));
    });
    await waitFor(() => expect(releaseCreate).not.toBeNull());
    // …and only finishes 30 s later, while staff are doing something else.
    const realNow = Date.now;
    vi.spyOn(Date, "now").mockImplementation(() => realNow() + 30_000);
    try {
      await act(async () => {
        releaseCreate!();
      });
      await waitFor(() => expect(screen.getByTestId("bulk-pill").getAttribute("data-kind")).toBe("ready"));
      expect(screen.queryByText("publish-R4")).not.toBeInTheDocument();
      expect(await screen.findByText("Ana Lopez · R4 is ready to review")).toBeInTheDocument();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("the pill hides while a review is open and never covers dialogs", async () => {
    setUser("admin");
    mount();
    await act(async () => {
      store.dispatch(setBulkReportOpen(true));
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId("bulk-report-input"), { target: { files: [pdf("R3_Ana Lopez.pdf")] } });
    });
    await waitFor(() => expect(screen.getAllByTestId("bulk-file-row")[0].getAttribute("data-state")).toBe("to_confirm"));
    fireEvent.click(screen.getByTestId("bulk-client-confirm-all"));
    await act(async () => {
      releaseCreate!();
    });
    await act(async () => {
      store.dispatch(setBulkReportOpen(false));
    });
    const pill = await screen.findByTestId("bulk-pill");
    expect(pill.className).toMatch(/\bz-40\b/); // dialogs are z-50
    await act(async () => {
      fireEvent.click(screen.getByTestId("bulk-pill-review"));
    });
    expect(await screen.findByTestId("wizard-stub")).toBeInTheDocument();
    expect(screen.queryByTestId("bulk-pill")).not.toBeInTheDocument();
  });

  it("signing out ends the batch for the next person on this browser", async () => {
    setUser("admin");
    mount();
    await act(async () => {
      store.dispatch(setBulkReportOpen(true));
    });
    await act(async () => {
      fireEvent.change(screen.getByTestId("bulk-report-input"), { target: { files: [pdf("R3_Ana Lopez.pdf")] } });
    });
    await waitFor(() => expect(store.getState().reportBulk.rows).toHaveLength(1));
    await act(async () => {
      store.dispatch({ type: adminLogout.fulfilled.type });
    });
    expect(store.getState().reportBulk).toMatchObject({ rows: [], open: false, reviewRowId: null, queueMode: false });
  });
});
