/**
 * Bulk upload, end to end in the real dialog + store (API mocked like the server, report wizard
 * stubbed): a catch-up of Round 1 → 2 for one client goes upload → confirm once → create drafts →
 * review queue → publish → the next round unlocks and its draft is created by itself.
 */
import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import type { BulkReportCandidate, BulkReportIdentifyResult } from "@shared/api";
import { renderWithProviders } from "@/test/renderWithProviders";

/** Server state: which rounds of the client are published. */
const published = new Set<number>();
let nextSession = 100;
const created: Array<{ round: number; reuse: string | null; catchUp: string | null }> = [];

const candidate = (round: number): BulkReportCandidate => {
  const next = published.size + 1;
  const ok = round === next;
  return {
    client_id: 7, case_id: 70, name: "Ashley Makepeace", score: 90, reasons: ["name_in_pdf", "name_in_file"], pipeline_stage: `round_${next}`,
    max_rounds: 24, round_number: round, expected_round: next, prior_session_id: round > 1 && ok ? 500 + round - 1 : null,
    needs_before: round === 1, preferred_language: "en", compare_mode: "baseline", prior_report_date: null,
    blocker: ok ? null : `Round ${round} is not available yet`, blocker_code: ok ? null : "not_yet", open_draft_id: null, latest_report_date: null, warnings: [],
  };
};

const apiPost = vi.fn(async (url: string, fd: FormData) => {
  if (url === "/admin/report-wizard/bulk/identify") {
    const file = fd.get("pdf") as File;
    const round = Number(/^R(\d+)/.exec(file.name)?.[1]);
    const data: BulkReportIdentifyResult = {
      file: { name: file.name, sha256: file.name, byte_size: file.size, provider: "smartcredit", report_date: `2026-0${round}-05`, pages: 12, file_round: round, is_before: false },
      complete: true, incomplete_reason: null, duplicate: null, candidates: [candidate(round)], sure: true, picked_client_missing: false, possibly_incomplete: null, inactive_matches: [],
    };
    return { data };
  }
  if (/\/report-wizard\/sessions$/.test(url)) {
    const round = Number(fd.get("round_number"));
    created.push({ round, reuse: (fd.get("reuse_before_session_id") as string) ?? null, catchUp: (fd.get("catch_up_until") as string) ?? null });
    return { data: { session: { id: nextSession++ } } };
  }
  throw new Error(`unexpected ${url}`);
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
// The report wizard is tested on its own: here it only has to Publish.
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
        publish-round-{suggestedRound}
      </button>
    </div>
  ),
}));

const { store } = await import("@/store");
const { BulkReportUploadDialog } = await import("@/components/admin/bulk-report/BulkReportUploadDialog");

const pdf = (name: string) => new File(["%PDF-1.4 test"], name, { type: "application/pdf" });

describe("BulkReportUploadDialog — catch-up end to end", () => {
  it("upload → confirm client once → create → review → publish → next round created by itself", async () => {
    // Round 1 with no earlier report: starting point (the enrollment pairing is tested in the row logic).
    renderWithProviders(
      <Provider store={store}>
        <BulkReportUploadDialog open onOpenChange={() => undefined} />
      </Provider>,
    );
    expect(screen.getByTestId("bulk-stepper")).toHaveAttribute("data-step", "1");

    await act(async () => {
      fireEvent.change(screen.getByTestId("bulk-report-input"), { target: { files: [pdf("R2_Ashley Makepeace.pdf"), pdf("R1_Ashley Makepeace.pdf")] } });
    });
    const card = await screen.findByTestId("bulk-client-card");
    await waitFor(() => expect(within(card).getAllByTestId("bulk-file-row")).toHaveLength(2));
    // One client card, rounds in order, R2 waits for R1.
    const rows = within(card).getAllByTestId("bulk-file-row");
    expect(rows.map((r) => r.getAttribute("data-state"))).toEqual(["needs_before", "waiting_prior"]);
    expect(screen.getByTestId("bulk-stepper")).toHaveAttribute("data-step", "2");
    expect(within(card).getByText(/Waits for Round 1/)).toBeInTheDocument();

    // Round 1: starting point, then confirm the whole client once.
    fireEvent.click(within(card).getByTestId("bulk-report-starting-point"));
    // "Use as starting point" confirms Round 1 (its draft starts right away); confirm Round 2 too.
    fireEvent.click(within(card).getByTestId("bulk-client-confirm-all"));

    // Create drafts: only Round 1 can start now (silent: catch-up until Round 2).
    await waitFor(() => expect(created).toEqual([{ round: 1, reuse: null, catchUp: "2" }]));
    expect(screen.getByTestId("bulk-stepper")).toHaveAttribute("data-step", "4");

    // Review queue → Publish Round 1 → Round 2 unlocks and is created automatically (no click).
    fireEvent.click(await screen.findByTestId("bulk-review-next"));
    await act(async () => {
      fireEvent.click(await screen.findByText("publish-round-1"));
    });
    await waitFor(() => expect(created.map((c) => c.round)).toEqual([1, 2]));
    // Round 2 is the newest of the catch-up: no catch_up_until (it notifies normally), Before = Round 1.
    expect(created[1]).toEqual({ round: 2, reuse: "501", catchUp: null });

    // The queue opens Round 2 by itself; publishing it completes the batch.
    await act(async () => {
      fireEvent.click(await screen.findByText("publish-round-2"));
    });
    await waitFor(() => expect(screen.getByTestId("bulk-review-progress")).toHaveTextContent("2 of 2 published"));
    expect(screen.getAllByTestId("bulk-file-row").map((r) => r.getAttribute("data-state"))).toEqual(["published", "published"]);
  });
});
