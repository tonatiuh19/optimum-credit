import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { renderWithProviders } from "@/test/renderWithProviders";
import { BulkReportRowCard } from "@/components/admin/bulk-report/BulkReportRowCard";
import type { BulkReportCandidate, BulkReportIdentifyResult } from "@shared/api";
import type { BulkReportRow } from "@/store/slices/reportBulkSlice";
import type { BulkRowState } from "@/lib/bulkReportRow";

const store = configureStore({ reducer: { admin: () => ({ clientSearchResults: [], clientSearchLoading: false }) } });

const cand = (p: Partial<BulkReportCandidate> = {}): BulkReportCandidate => ({
  client_id: 1, case_id: 10, name: "Ashley Makepeace", score: 90, reasons: ["name_in_pdf", "name_in_file"], pipeline_stage: "round_1",
  max_rounds: 24, round_number: 7, expected_round: 1, prior_session_id: null, needs_before: false, preferred_language: "en",
  compare_mode: "baseline", prior_report_date: null, blocker: "Round 7 is not available yet — client is at round 1", blocker_code: "not_yet",
  warnings: ["File name says Round 7; the client's next report is Round 1."], ...p,
});
const result = (c: BulkReportCandidate, fileRound = 7): BulkReportIdentifyResult => ({
  file: { name: `R${fileRound}_Ashley Makepeace.pdf`, sha256: "x", byte_size: 1_100_000, provider: "smartcredit", report_date: "2026-11-04", pages: 15, file_round: fileRound },
  complete: true, incomplete_reason: null, duplicate: null, candidates: [c], sure: true, picked_client_missing: false,
});
const row = (c: BulkReportCandidate, p: Partial<BulkReportRow> = {}): BulkReportRow => ({
  id: "a", fileName: "R7_Ashley Makepeace_Ultra 4K 3B Report.pdf", byteSize: 1_100_000, status: "identified", result: result(c),
  clientId: 1, roundNumber: c.round_number, confirmed: false, startingPoint: false, sessionId: null, error: null, ...p,
});

function show(r: BulkReportRow, state: BulkRowState, extra: { waitingFor?: number | null; missingRound?: number | null } = {}) {
  const noop = vi.fn();
  return renderWithProviders(
    <Provider store={store}>
      <ul>
        <BulkReportRowCard
          row={r} state={state} locked={false} sameClientTwice={false} pairedFileName={null}
          waitingFor={extra.waitingFor ?? null} missingRound={extra.missingRound ?? null}
          onToggleConfirm={noop} onToggleStartingPoint={noop} onUseRound={noop} onPickCandidate={noop}
          onPickClient={noop} onRetry={noop} onRemove={noop} onOpenReview={noop}
        />
      </ul>
    </Provider>,
  );
}

describe("BulkReportRowCard — catch-up", () => {
  it("waiting row: explains the order, no red blocker, no 'Use Round 1', no file-name warning", () => {
    show(row(cand()), "waiting_prior", { waitingFor: 6 });
    expect(screen.getByText(/publish Round 6 first/i)).toBeInTheDocument();
    expect(screen.queryByText(/not available yet/i)).not.toBeInTheDocument();
    expect(screen.queryByTestId("bulk-report-use-round")).not.toBeInTheDocument();
    expect(screen.queryByText(/File name says Round 7/)).not.toBeInTheDocument();
    expect(screen.queryByTestId("bulk-report-confirm")).not.toBeInTheDocument();
  });

  it("hole in the chain names the missing round", () => {
    show(row(cand()), "blocked", { missingRound: 6 });
    expect(screen.getByText(/Round 6 is missing from this upload/)).toBeInTheDocument();
  });

  it("future-round file blocked alone never offers 'Use Round 1'", () => {
    show(row(cand()), "blocked");
    expect(screen.getByText(/not available yet/)).toBeInTheDocument();
    expect(screen.queryByTestId("bulk-report-use-round")).not.toBeInTheDocument();
  });

  it("naming slip (R1 file, newer report, client at Round 2) offers 'Use Round 2'", () => {
    const c = cand({ round_number: 1, expected_round: 2, prior_report_date: "2026-10-01", blocker: "Round 1 already has a published report", blocker_code: "already_published" });
    const r = row(c, { result: { ...result(c, 1), file: { ...result(c, 1).file, report_date: "2026-11-04" } } });
    show(r, "blocked");
    expect(screen.getByTestId("bulk-report-use-round")).toHaveTextContent("Use Round 2");
  });

  it("published row: no remove / confirm / edit actions", () => {
    show(row(cand({ blocker: null, blocker_code: null, round_number: 1 }), { status: "published", sessionId: 5 }), "published");
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.queryByText("Remove")).not.toBeInTheDocument();
    expect(screen.queryByTestId("bulk-report-confirm")).not.toBeInTheDocument();
  });
});
